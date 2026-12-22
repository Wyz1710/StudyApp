// Logic tự cập nhật dùng chung cho main process (Electron) và test harness.
// Thuần Node, không phụ thuộc Electron, để test được ngoài app.
//
// Bài học từ lỗi v1.3.0 -> v1.4.0 ("bấm Cập nhật ngay xong app tự tắt và
// vẫn bản cũ"): bản cũ chạy installer qua
//   cmd.exe /c 'timeout /t 2 & start "" "<exe>" /S'
// với dấu ngoặc kép lồng nhau. Node escape dấu ngoặc kép trong argument
// kiểu \" mà cmd.exe không hiểu, nên lệnh start hỏng im lặng (windowsHide +
// stdio ignore nên không thấy lỗi), trong khi main vẫn xóa flag và
// app.quit() vô điều kiện. Không log, không dấu vết, không retry.
// Bản này: spawn TRỰC TIẾP file installer, chờ xác nhận tiến trình đã khởi
// động thật rồi mới đóng app; ghi log + pending để lần mở sau biết cập nhật
// thành công hay thất bại.
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

function parseSemver(v) {
  const m = String(v ?? "").trim().replace(/^v/i, "")
    .match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ?? "" };
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (const k of ["major", "minor", "patch"]) {
    if (pa[k] !== pb[k]) return pa[k] - pb[k];
  }
  if (pa.pre === pb.pre) return 0;
  if (!pa.pre) return 1;
  if (!pb.pre) return -1;
  return pa.pre < pb.pre ? -1 : 1;
}

function appendUpdateLog(logPath, source, message) {
  try {
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(logPath,
      `${new Date().toISOString()} [${source}] ${message}\n`, "utf8");
  } catch { /* log hỏng không được làm hỏng cập nhật */ }
}

function readJsonSafe(filePath) {
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return data && typeof data === "object" ? data : null;
  } catch { return null; }
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
}

// Kiểm tra yêu cầu cài đặt do server ghi (update-install.json): file đích
// phải nằm trong thư mục updates của chính app, đuôi .exe, tồn tại thật.
function validateUpdateRequest(info, updatesDir) {
  if (!info || typeof info !== "object") return null;
  const exePath = path.resolve(String(info.exePath ?? ""));
  const base = path.resolve(updatesDir);
  if (!exePath.startsWith(base + path.sep)) return null;
  if (!/\.exe$/i.test(exePath)) return null;
  let stat;
  try { stat = fs.statSync(exePath); } catch { return null; }
  if (!stat.isFile() || stat.size <= 0) return null;
  const kind = info.kind === "setup" ? "setup" : "portable";
  const mode = kind === "setup"
    ? (info.mode === "upgrade" ? "upgrade" : "install") : "";
  const version = String(info.version ?? "").replace(/^v/i, "");
  return {
    exePath,
    kind,
    mode,
    version: parseSemver(version) ? version : "",
    attempt: Number.isInteger(info.attempt) && info.attempt > 0 ? info.attempt : 1,
    requestedAt: typeof info.requestedAt === "string" ? info.requestedAt : "",
  };
}

// setup+upgrade (đã cài đặt): installer im lặng /S nâng cấp tại chỗ.
// setup+install (từ portable): mở giao diện installer.
// portable: mở thẳng file portable mới.
function buildLaunchArgs(kind, mode) {
  return kind === "setup" && mode === "upgrade" ? ["/S"] : [];
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (err) { return err?.code === "EPERM"; }
}

// Quyết định trạng thái của một lần cập nhật đang chờ (update-pending.json)
// khi app mở lại: đã lên bản đích chưa, đang cài dở, hay đã thất bại.
function decidePendingOutcome(pending, currentVersion, opts = {}) {
  if (!pending || !parseSemver(pending.targetVersion)) return null;
  const now = opts.now ?? Date.now();
  const isAlive = opts.pidAlive ?? pidAlive;
  if (compareSemver(currentVersion, pending.targetVersion) >= 0) {
    return { state: "succeeded" };
  }
  if (pending.state === "spawn-failed") return { state: "failed", reason: "spawn-failed" };
  const launchedAt = Date.parse(pending.launchedAt ?? "");
  const requestedAt = Date.parse(pending.requestedAt ?? "");
  const sinceLaunch = Number.isFinite(launchedAt) ? now - launchedAt : null;
  // Installer còn đang chạy (pid sống, chưa quá 30 phút): đang cài dở,
  // chưa kết luận thất bại.
  if (sinceLaunch !== null && sinceLaunch < 30 * 60_000
    && isAlive(pending.installerPid)) {
    return { state: "in-progress" };
  }
  // Vừa mới yêu cầu/tung installer vài giây: cho nó thời gian khởi động.
  const sinceRequest = Number.isFinite(requestedAt) ? now - requestedAt : null;
  if ((sinceLaunch !== null && sinceLaunch < 15_000)
    || (sinceLaunch === null && sinceRequest !== null && sinceRequest < 15_000)) {
    return { state: "in-progress" };
  }
  return { state: "failed", reason: "still-old-version" };
}

// Spawn trực tiếp file đích (không qua cmd.exe/sh, không quoting thủ công)
// và chỉ coi là thành công khi tiến trình đã khởi động thật:
// - sự kiện 'error' (không chạy được file) -> reject, app cũ giữ nguyên.
// - thoát ngay với mã lỗi trong thời gian ân hạn -> reject.
// - không có tín hiệu khởi động sau timeout -> reject.
// Caller chỉ đóng app sau khi promise này resolve.
function spawnDetachedVerified(exePath, args = [], opts = {}) {
  const spawnFn = opts.spawnFn ?? spawn;
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const graceMs = opts.graceMs ?? 1_200;
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawnFn(exePath, args, {
        detached: true,
        stdio: "ignore",
        windowsHide: opts.windowsHide ?? false,
        env: opts.env ?? process.env,
        cwd: opts.cwd ?? path.dirname(exePath),
      });
    } catch (err) {
      reject(err);
      return;
    }
    let settled = false;
    const timers = [];
    const cleanup = () => { for (const t of timers) clearTimeout(t); };
    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };
    const succeed = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try { child.unref?.(); } catch { /* ignore */ }
      resolve({ pid: child.pid ?? null });
    };
    child.once?.("error", (err) => fail(err));
    child.once?.("exit", (code, signal) => {
      if (code && code !== 0) {
        fail(new Error(`Tiến trình cập nhật thoát ngay với mã ${code}${signal ? ` (${signal})` : ""}.`));
      } else if (settled === false && child.pid) {
        // Thoát nhanh với mã 0: installer có thể đã xong việc của nó
        // (vd chuyển giao cho tiến trình con) — coi như đã khởi động.
        succeed();
      }
    });
    const onSpawned = () => {
      // Đã khởi động; chờ thêm ân hạn ngắn để bắt trường hợp thoát lỗi ngay.
      timers.push(setTimeout(succeed, graceMs));
    };
    if (typeof child.once === "function") child.once("spawn", onSpawned);
    else if (child.pid) onSpawned();
    timers.push(setTimeout(() => {
      if (!child.pid) {
        fail(new Error("Không khởi động được tiến trình cập nhật (quá thời gian chờ)."));
      } else {
        succeed();
      }
    }, timeoutMs));
  });
}

module.exports = {
  parseSemver,
  compareSemver,
  appendUpdateLog,
  readJsonSafe,
  writeJsonAtomic,
  validateUpdateRequest,
  buildLaunchArgs,
  pidAlive,
  decidePendingOutcome,
  spawnDetachedVerified,
};
