// Test tự cập nhật StudyApp desktop.
// - Server: installed -> Setup (mode upgrade /S), portable -> Setup (mode
//   install), portable -> portable (release không có Setup), dùng lại file
//   đã tải, pending thất bại -> banner state + retryUpdateInstall.
// - update-launch.cjs: spawn trực tiếp installer giả (đường dẫn có khoảng
//   trắng), sống sót sau khi tiến trình cha thoát, spawn lỗi thì reject,
//   decidePendingOutcome đủ trạng thái.
// Mock GitHub Releases API + asset server tại localhost.
// Chạy: node desktop/test-update.mjs
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import {
  mkdtempSync, readFileSync, existsSync, writeFileSync, mkdirSync, chmodSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  validateUpdateRequest, buildLaunchArgs, decidePendingOutcome,
  spawnDetachedVerified, appendUpdateLog,
} = require("./update-launch.cjs");

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const setupBytes = Buffer.from("FAKE-SETUP-EXE-".repeat(5000));
const portableBytes = Buffer.from("FAKE-PORTABLE-EXE-".repeat(4000));
const sha = (b) => "sha256:" + createHash("sha256").update(b).digest("hex");
let mockPort;
let releaseAssets = "both"; // both | portable-only
let downloadHits = { setup: 0, portable: 0 };
const mock = createServer((req, res) => {
  if (req.url === "/api") {
    const assets = [];
    if (releaseAssets === "both") {
      assets.push({ name: "StudyApp-Setup-v1.4.1.exe", size: setupBytes.length,
        digest: sha(setupBytes),
        browser_download_url: `http://127.0.0.1:${mockPort}/dl/setup` });
    }
    assets.push({ name: "StudyApp-v1.4.1-win-portable.exe", size: portableBytes.length,
      digest: sha(portableBytes),
      browser_download_url: `http://127.0.0.1:${mockPort}/dl/portable` });
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ tag_name: "v1.4.1", body: "Bản mới test", assets }));
  } else if (req.url === "/dl/setup") { downloadHits.setup++; res.end(setupBytes); }
  else if (req.url === "/dl/portable") { downloadHits.portable++; res.end(portableBytes); }
  else { res.statusCode = 404; res.end(); }
});
await new Promise((r) => mock.listen(0, "127.0.0.1", r));
mockPort = mock.address().port;

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`);
  cond ? pass++ : fail++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startServer(kind, { version = "1.4.0", seedPending = null } = {}) {
  const root = mkdtempSync(join(tmpdir(), "sa-upd-"));
  const dataDir = join(root, "data");
  mkdirSync(dataDir, { recursive: true });
  if (seedPending) {
    const updatesDir = join(root, "updates");
    mkdirSync(updatesDir, { recursive: true });
    const exePath = join(updatesDir, "StudyApp-Setup-v1.4.1.exe");
    writeFileSync(exePath, setupBytes);
    writeFileSync(join(root, "update-pending.json"), JSON.stringify({
      targetVersion: "1.4.1", fromVersion: version, exePath,
      kind: "setup", mode: "upgrade", attempts: 1,
      requestedAt: new Date(Date.now() - 10 * 60_000).toISOString(),
      launchedAt: new Date(Date.now() - 10 * 60_000).toISOString(),
      installerPid: 999999, ...seedPending,
    }, null, 2));
  }
  const port = 4600 + Math.floor(Math.random() * 600);
  const env = { ...process.env, PORT: String(port), STUDYAPP_DATA_DIR: dataDir,
    STUDYAPP_DESKTOP: "1", STUDYAPP_VERSION: version,
    STUDYAPP_INSTALL_KIND: kind,
    STUDYAPP_PORTABLE_EXE: kind === "portable" ? "C:\\Users\\x\\StudyApp-portable.exe" : "",
    STUDYAPP_UPDATE_API_URL: `http://127.0.0.1:${mockPort}/api` };
  const child = spawn("node", [join(APP, "server.mjs")], { env, stdio: "ignore" });
  const call = async (action, args = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}/actions`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, args }) });
    return (await r.json()).data;
  };
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/`); if (r.ok) break; } catch {}
    await sleep(200);
  }
  return { root, dataDir, child, call };
}

async function downloadAndWait(call) {
  const dl = await call("downloadUpdate");
  let st;
  for (let i = 0; i < 60; i++) {
    st = await call("getUpdateStatus");
    if (st.state === "ready" || st.state === "error") break;
    await sleep(250);
  }
  return { dl, st };
}

async function runCase(kind, assets, expectKind, expectMode) {
  releaseAssets = assets;
  const { root, dataDir, child, call } = await startServer(kind);
  try {
    const info = await call("getAppInfo");
    ok(`${kind}/${assets}: getAppInfo`, info.installKind === kind && info.canSelfUpdate === true
      && info.pendingUpdate === null);
    const chk = await call("checkUpdate");
    ok(`${kind}/${assets}: chọn asset ${expectKind}`, chk.hasUpdate
      && chk.asset?.kind === expectKind, chk.asset?.name ?? "");
    const { dl, st } = await downloadAndWait(call);
    ok(`${kind}/${assets}: tải xong ready`, dl.started === true && st.state === "ready",
      st.message ?? "");
    const flag = JSON.parse(readFileSync(join(root, "update-install.json"), "utf8"));
    ok(`${kind}/${assets}: flag kind/mode/attempt`, flag.kind === expectKind
      && flag.mode === expectMode && flag.attempt === 1 && flag.version === "1.4.1",
      JSON.stringify(flag));
    const pending = JSON.parse(readFileSync(join(root, "update-pending.json"), "utf8"));
    ok(`${kind}/${assets}: pending requested`, pending.state === "requested"
      && pending.targetVersion === "1.4.1" && pending.exePath === flag.exePath);
    const expectBytes = expectKind === "setup" ? setupBytes : portableBytes;
    ok(`${kind}/${assets}: file đúng bytes`, existsSync(flag.exePath)
      && readFileSync(flag.exePath).equals(expectBytes));
    ok(`${kind}/${assets}: update.log có ghi`, existsSync(join(root, "update.log"))
      && readFileSync(join(root, "update.log"), "utf8").includes("[server]"));
    const state = await call("getState");
    ok(`${kind}/${assets}: getState hồi quy`, Array.isArray(state.courses));
    return { root, dataDir, child, call, flag };
  } catch (e) {
    ok(`${kind}/${assets}: không ngoại lệ`, false, e.message);
    child.kill();
    return null;
  }
}

// 1) installed -> Setup upgrade; tải lần 2 dùng lại file, không tải mạng lại.
{
  const r = await runCase("installed", "both", "setup", "upgrade");
  if (r) {
    const hitsBefore = downloadHits.setup;
    const { st } = await downloadAndWait(r.call);
    ok("installed: lần 2 dùng lại file đã tải (không tải mạng)",
      st.state === "ready" && downloadHits.setup === hitsBefore);
    const flag2 = JSON.parse(readFileSync(join(r.root, "update-install.json"), "utf8"));
    ok("installed: attempt tăng", flag2.attempt === 2);
    r.child.kill();
  }
}
// 2) portable -> Setup install (giao diện).
{
  const r = await runCase("portable", "both", "setup", "install");
  r?.child.kill();
}
// 3) portable -> portable (release không có Setup).
{
  const r = await runCase("portable", "portable-only", "portable", "");
  r?.child.kill();
}
// 4) Pending thất bại (vẫn bản cũ, installer đã chết): banner state + retry.
{
  releaseAssets = "both";
  const { root, child, call } = await startServer("installed", { seedPending: {} });
  try {
    const info = await call("getAppInfo");
    ok("pending-failed: getAppInfo báo failed + exeExists",
      info.pendingUpdate?.state === "failed" && info.pendingUpdate?.exeExists === true
      && info.pendingUpdate?.message.includes("Cập nhật chưa thành công"),
      JSON.stringify(info.pendingUpdate));
    const retry = await call("retryUpdateInstall");
    ok("pending-failed: retryUpdateInstall started", retry.started === true);
    const flag = JSON.parse(readFileSync(join(root, "update-install.json"), "utf8"));
    ok("pending-failed: flag attempt 2 đúng file", flag.attempt === 2
      && flag.exePath.endsWith("StudyApp-Setup-v1.4.1.exe") && flag.mode === "upgrade");
    const pending = JSON.parse(readFileSync(join(root, "update-pending.json"), "utf8"));
    ok("pending-failed: pending requested lại", pending.state === "requested"
      && pending.attempts === 2 && pending.installerPid === null);
    ok("pending-failed: log có retry",
      readFileSync(join(root, "update.log"), "utf8").includes("chạy lại bộ cài"));
  } finally { child.kill(); }
}
// 5) Pending nhưng đã lên bản đích: không báo thất bại.
{
  const { child, call } = await startServer("installed",
    { version: "1.4.1", seedPending: {} });
  try {
    const info = await call("getAppInfo");
    ok("pending-succeeded: không banner", info.pendingUpdate === null);
    const retry = await call("retryUpdateInstall");
    ok("pending-succeeded: retry bị từ chối", retry.started === false);
  } finally { child.kill(); }
}
// 6) Pending spawn-failed: báo failed ngay.
{
  const { child, call } = await startServer("installed",
    { seedPending: { state: "spawn-failed", launchedAt: null, installerPid: null,
        requestedAt: new Date().toISOString() } });
  try {
    const info = await call("getAppInfo");
    ok("pending-spawn-failed: báo failed ngay", info.pendingUpdate?.state === "failed");
  } finally { child.kill(); }
}

/* ----- update-launch.cjs unit ----- */
{
  const dir = mkdtempSync(join(tmpdir(), "sa-launch-"));
  const updatesDir = join(dir, "updates");
  mkdirSync(updatesDir, { recursive: true });
  const exe = join(updatesDir, "StudyApp-Setup-v1.4.1.exe");
  writeFileSync(exe, setupBytes);
  ok("validate: hợp lệ", validateUpdateRequest(
    { exePath: exe, kind: "setup", mode: "upgrade", version: "1.4.1", attempt: 1 },
    updatesDir)?.mode === "upgrade");
  ok("validate: ngoài updates bị chặn", validateUpdateRequest(
    { exePath: "/etc/passwd.exe", kind: "setup", mode: "upgrade" }, updatesDir) === null);
  ok("validate: file không tồn tại bị chặn", validateUpdateRequest(
    { exePath: join(updatesDir, "nope.exe"), kind: "setup" }, updatesDir) === null);
  ok("args: setup upgrade /S", JSON.stringify(buildLaunchArgs("setup", "upgrade")) === '["/S"]');
  ok("args: setup install GUI", buildLaunchArgs("setup", "install").length === 0);
  ok("args: portable không args", buildLaunchArgs("portable", "").length === 0);

  const now = Date.now();
  const base = { targetVersion: "1.4.1", state: "launched",
    requestedAt: new Date(now - 600_000).toISOString(),
    launchedAt: new Date(now - 600_000).toISOString(), installerPid: 4242 };
  ok("outcome: đã lên bản đích",
    decidePendingOutcome(base, "1.4.1", { now })?.state === "succeeded");
  ok("outcome: installer còn sống = in-progress",
    decidePendingOutcome(base, "1.4.0", { now, pidAlive: () => true })?.state === "in-progress");
  ok("outcome: installer chết + vẫn cũ = failed",
    decidePendingOutcome(base, "1.4.0", { now, pidAlive: () => false })?.state === "failed");
  ok("outcome: spawn-failed = failed ngay",
    decidePendingOutcome({ ...base, state: "spawn-failed" }, "1.4.0", { now })?.state === "failed");
  ok("outcome: vừa launch = in-progress",
    decidePendingOutcome({ ...base, launchedAt: new Date(now - 2000).toISOString() },
      "1.4.0", { now, pidAlive: () => false })?.state === "in-progress");

  // Installer giả: script ghi marker + args, đường dẫn có khoảng trắng
  // (trường hợp quoting làm hỏng bản cũ qua cmd.exe).
  const spaceDir = join(dir, "thư mục có khoảng trắng");
  mkdirSync(spaceDir, { recursive: true });
  const marker = join(spaceDir, "marker.txt");
  const fakeExe = join(spaceDir, "StudyApp-Setup-v1.4.1.exe");
  writeFileSync(fakeExe,
    `#!/bin/sh\nsleep 0.3\nprintf 'args=%s' "$*" > "${marker}"\n`);
  chmodSync(fakeExe, 0o755);
  const launched = await spawnDetachedVerified(fakeExe, ["/S"], { graceMs: 100 });
  ok("spawn trực tiếp: có pid", Number.isInteger(launched.pid) && launched.pid > 0);
  await sleep(800);
  ok("spawn trực tiếp: installer giả chạy, nhận đúng /S (path có khoảng trắng)",
    existsSync(marker) && readFileSync(marker, "utf8") === "args=/S");

  // Sống sót sau khi cha thoát: cha spawn installer giả (ngủ 0.5s rồi ghi
  // marker) rồi thoát ngay — mô phỏng app.quit() sau khi spawn.
  const marker2 = join(spaceDir, "marker2.txt");
  const fakeExe2 = join(spaceDir, "fake2.exe");
  writeFileSync(fakeExe2, `#!/bin/sh\nsleep 0.5\necho ok > "${marker2}"\n`);
  chmodSync(fakeExe2, 0o755);
  const parentScript = join(dir, "parent.cjs");
  writeFileSync(parentScript, `
    const { spawnDetachedVerified } = require(${JSON.stringify(join(APP, "desktop", "update-launch.cjs"))});
    spawnDetachedVerified(${JSON.stringify(fakeExe2)}, [], { graceMs: 50 })
      .then(() => process.exit(0))
      .catch((e) => { console.error(e.message); process.exit(1); });
  `);
  const parentExit = await new Promise((resolve) => {
    const p = spawn("node", [parentScript], { stdio: "ignore" });
    p.once("exit", resolve);
  });
  await sleep(1200);
  ok("spawn trực tiếp: installer sống sót sau khi app cha thoát",
    parentExit === 0 && existsSync(marker2));

  // Spawn lỗi (file không chạy được): reject để app giữ nguyên, không tắt.
  let rejected = false;
  try {
    await spawnDetachedVerified(join(spaceDir, "khong-ton-tai.exe"), [], { graceMs: 50 });
  } catch { rejected = true; }
  ok("spawn lỗi: reject (app không đóng)", rejected);

  // Installer thoát ngay mã lỗi: reject.
  const fakeBad = join(spaceDir, "bad.exe");
  writeFileSync(fakeBad, "#!/bin/sh\nexit 3\n");
  chmodSync(fakeBad, 0o755);
  rejected = false;
  try {
    await spawnDetachedVerified(fakeBad, ["/S"], { graceMs: 800 });
  } catch { rejected = true; }
  ok("installer thoát mã lỗi ngay: reject", rejected);

  const logPath = join(dir, "update.log");
  appendUpdateLog(logPath, "main", "dòng test");
  ok("appendUpdateLog ghi được", readFileSync(logPath, "utf8").includes("[main] dòng test"));
}

mock.close();
console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
