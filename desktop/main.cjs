// StudyApp — app desktop (Electron).
// Main process khởi động server nội bộ (server.mjs) bằng chính Electron
// binary ở chế độ Node (ELECTRON_RUN_AS_NODE), nên máy người dùng KHÔNG
// cần cài Node.js. Dữ liệu nằm trong userData của hệ điều hành, bền qua
// các bản cập nhật app. Cửa sổ app tải localhost nội bộ, không mở
// trình duyệt ngoài.
const { app, BrowserWindow, Menu, shell, dialog, screen } = require("electron");
const { spawn } = require("node:child_process");
const net = require("node:net");
const fs = require("node:fs");
const path = require("node:path");
const {
  appendUpdateLog, readJsonSafe, writeJsonAtomic, validateUpdateRequest,
  buildLaunchArgs, pidAlive, decidePendingOutcome, spawnDetachedVerified,
} = require("./update-launch.cjs");

const APP_NAME = "StudyApp";
let mainWindow = null;
let serverProcess = null;
let serverUrl = null;
let quitting = false;

// Bản portable mới được bản cũ mở khi cập nhật: chờ bản cũ thoát hẳn rồi
// mới xin single-instance lock, nếu không bản mới bị coi là "mở lần 2" và
// tự thoát (bản cũ nhận second-instance rồi cũng đóng -> không còn app nào).
const waitForPid = Number(process.env.STUDYAPP_UPDATE_WAIT_PID) || 0;
delete process.env.STUDYAPP_UPDATE_WAIT_PID;

async function bootstrap() {
  if (waitForPid && waitForPid !== process.pid) {
    const deadline = Date.now() + 60_000;
    while (pidAlive(waitForPid) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  // Một bản app duy nhất: mở lần 2 thì đưa cửa sổ cũ lên trước.
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  await app.whenReady();
  await start();
}

bootstrap().catch((err) => {
  dialog.showErrorBox(APP_NAME, `Không khởi động được app:\n${err?.message || err}`);
  app.quit();
});

// Phân biệt bản cài đặt (installer ghi installed.json cạnh StudyApp.exe)
// với bản portable (electron-builder đặt PORTABLE_EXECUTABLE_FILE) và
// bản thư mục/dev. Tự cập nhật dựa vào đây để chọn asset Setup/portable.
function installKind() {
  if (!app.isPackaged) return "dev";
  if (process.env.PORTABLE_EXECUTABLE_FILE) return "portable";
  try {
    const marker = JSON.parse(fs.readFileSync(
      path.join(path.dirname(process.execPath), "installed.json"), "utf8"));
    if (marker && marker.installed === true) return "installed";
  } catch { /* không có marker: bản thư mục giải nén */ }
  return "folder";
}

function serverDir() {
  // Bản đóng gói: server + public + node_modules nằm ở resources/server
  // (extraResources, ngoài asar để tiến trình Node con đọc được).
  // Chạy dev từ source: thư mục gốc StudyApp (cha của desktop/).
  return app.isPackaged
    ? path.join(process.resourcesPath, "server")
    : path.join(__dirname, "..");
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function waitForServer(url, child, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    let childError = "";
    child.stderr.on("data", (d) => { childError = (childError + d.toString()).slice(-4000); });
    child.once("exit", (code) => {
      reject(new Error(`Server nội bộ dừng sớm (mã ${code}). ${childError.trim()}`));
    });
    const tick = async () => {
      try {
        const res = await fetch(url);
        if (res.ok) return resolve();
      } catch { /* chưa lên, thử lại */ }
      if (Date.now() > deadline) {
        return reject(new Error(`Server nội bộ không phản hồi sau ${timeoutMs / 1000}s. ${childError.trim()}`));
      }
      setTimeout(tick, 200);
    };
    tick();
  });
}

async function startServer() {
  const dir = serverDir();
  const dataDir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  // Thử tối đa 3 cổng trống (phòng trường hợp cổng vừa bị chiếm).
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const port = await freePort();
    const child = spawn(process.execPath, [path.join(dir, "server.mjs")], {
      cwd: dir,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        PORT: String(port),
        STUDYAPP_DATA_DIR: dataDir,
        STUDYAPP_DESKTOP: "1",
        STUDYAPP_VERSION: app.getVersion(),
        // electron-builder portable đặt biến này = đường dẫn file .exe đang chạy.
        STUDYAPP_PORTABLE_EXE: process.env.PORTABLE_EXECUTABLE_FILE || "",
        STUDYAPP_INSTALL_KIND: installKind(),
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    child.stdout.on("data", (d) => process.stdout.write(`[server] ${d}`));
    try {
      await waitForServer(`http://127.0.0.1:${port}/`, child);
      serverProcess = child;
      serverUrl = `http://127.0.0.1:${port}/`;
      child.once("exit", (code) => {
        if (!quitting) {
          dialog.showErrorBox(APP_NAME,
            `Server nội bộ đã dừng (mã ${code}). Hãy đóng app và mở lại.`);
        }
      });
      return serverUrl;
    } catch (err) {
      lastError = err;
      try { child.kill(); } catch { /* đã dừng */ }
    }
  }
  throw lastError || new Error("Không khởi động được server nội bộ.");
}

function windowStatePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function loadWindowState() {
  try {
    const s = JSON.parse(fs.readFileSync(windowStatePath(), "utf8"));
    if (s && s.width >= 800 && s.height >= 500) {
      // Màn hình có thể đã đổi (rút màn phụ): kẹp cửa sổ vào vùng nhìn thấy.
      const areas = screen.getAllDisplays().map((d) => d.workArea);
      const visible = areas.some((a) =>
        s.x + 120 > a.x && s.x < a.x + a.width - 120
        && s.y >= a.y - 10 && s.y < a.y + a.height - 80);
      if (!visible) { delete s.x; delete s.y; }
      const primary = screen.getPrimaryDisplay().workArea;
      s.width = Math.min(s.width, primary.width);
      s.height = Math.min(s.height, primary.height);
      return s;
    }
  } catch { /* lần đầu mở */ }
  return { width: 1280, height: 840 };
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const b = mainWindow.getBounds();
    fs.writeFileSync(windowStatePath(), JSON.stringify({
      ...b, maximized: mainWindow.isMaximized(),
    }));
  } catch { /* không lưu được cũng không sao */ }
}

// Tự cập nhật: server tải bản mới vào userData/updates, ghi
// update-pending.json (dấu vết lần cập nhật) + update-install.json (yêu cầu
// chạy). Main spawn TRỰC TIẾP file installer/bản portable mới, xác nhận
// tiến trình đã khởi động thật rồi mới đóng bản cũ. Mọi bước ghi vào
// userData/update.log. Lần mở sau, pending được đối chiếu với version thực
// tế: lên bản mới thì dọn dấu vết, vẫn bản cũ thì giữ lại để giao diện báo
// "Cập nhật chưa thành công" + nút chạy lại bộ cài đã tải.
function updatePaths() {
  const userData = app.getPath("userData");
  return {
    userData,
    flagPath: path.join(userData, "update-install.json"),
    pendingPath: path.join(userData, "update-pending.json"),
    logPath: path.join(userData, "update.log"),
    updatesDir: path.join(userData, "updates"),
  };
}

function updateLog(message) {
  appendUpdateLog(updatePaths().logPath, "main", message);
}

// Đối chiếu lần cập nhật trước với version đang chạy. Gọi 1 lần lúc khởi
// động, trước khi server lên (server đọc pending để hiện banner thất bại).
function reconcilePendingUpdate() {
  const { pendingPath } = updatePaths();
  const pending = readJsonSafe(pendingPath);
  if (!pending) return;
  const outcome = decidePendingOutcome(pending, app.getVersion());
  if (!outcome) return;
  if (outcome.state === "succeeded") {
    updateLog(`cập nhật thành công: đang chạy v${app.getVersion()} `
      + `(đích v${pending.targetVersion}, lần thử ${pending.attempts ?? 1}).`);
    try { fs.unlinkSync(pendingPath); } catch { /* ignore */ }
    // Bộ cài đã dùng xong thì xóa cho nhẹ máy; file portable là chính app
    // đang chạy nên tuyệt đối không xóa.
    if (pending.kind === "setup" && pending.exePath) {
      try { fs.unlinkSync(pending.exePath); } catch { /* ignore */ }
    }
  } else if (outcome.state === "failed" && pending.state !== "failed") {
    updateLog(`cập nhật CHƯA thành công: vẫn đang chạy v${app.getVersion()}, `
      + `đích v${pending.targetVersion} (${outcome.reason}). `
      + `Giữ bộ cài tại ${pending.exePath} để chạy lại.`);
    try {
      writeJsonAtomic(pendingPath, {
        ...pending, state: "failed", failedAt: new Date().toISOString(),
        failReason: outcome.reason,
      });
    } catch { /* ignore */ }
  } else if (outcome.state === "in-progress") {
    updateLog(`lần cập nhật lên v${pending.targetVersion} có vẻ đang cài dở `
      + `(installer pid ${pending.installerPid ?? "?"}), chưa kết luận.`);
  }
}

let updateWatcher = null;
let launchingUpdate = false;
function watchForUpdateInstall() {
  const { userData, flagPath, pendingPath, updatesDir } = updatePaths();
  const check = () => {
    if (launchingUpdate || quitting) return;
    const raw = readJsonSafe(flagPath);
    if (!raw) return;
    const info = validateUpdateRequest(raw, updatesDir);
    if (!info) {
      updateLog(`bỏ qua yêu cầu cập nhật không hợp lệ: ${JSON.stringify(raw).slice(0, 300)}`);
      try { fs.unlinkSync(flagPath); } catch { /* ignore */ }
      return;
    }
    // Yêu cầu cũ đã xử lý và thất bại thì không tự chạy lại vòng lặp khi mở
    // app; người dùng bấm "Chạy lại bộ cài" mới tạo attempt mới.
    const pending = readJsonSafe(pendingPath);
    if (pending && ["failed", "spawn-failed"].includes(pending.state)
      && info.attempt <= (pending.attempts ?? 1)
      && pending.targetVersion === info.version) {
      updateLog(`bỏ qua yêu cầu cập nhật cũ (attempt ${info.attempt}) đã thất bại trước đó.`);
      try { fs.unlinkSync(flagPath); } catch { /* ignore */ }
      return;
    }
    void launchUpdatedApp(info);
  };
  check(); // còn sót từ lần trước (vd app bị đóng giữa chừng)
  try {
    updateWatcher = fs.watch(userData, (_event, name) => {
      if (name === "update-install.json") setTimeout(check, 300);
    });
  } catch { /* không watch được thì lần mở sau vẫn xử lý ở check() đầu */ }
}

async function launchUpdatedApp(info) {
  if (launchingUpdate) return;
  launchingUpdate = true;
  const { flagPath, pendingPath } = updatePaths();
  const silent = info.kind === "setup" && info.mode === "upgrade";
  const pending = {
    targetVersion: info.version,
    fromVersion: app.getVersion(),
    exePath: info.exePath,
    kind: info.kind,
    mode: info.mode,
    attempts: info.attempt,
    state: "launching",
    requestedAt: info.requestedAt || new Date().toISOString(),
    launchedAt: null,
    installerPid: null,
  };
  try { writeJsonAtomic(pendingPath, pending); } catch { /* vẫn thử chạy */ }
  updateLog(`yêu cầu cập nhật v${info.fromVersion ?? app.getVersion()} -> `
    + `v${info.version || "?"} (${info.kind}/${info.mode || "-"}, attempt ${info.attempt}): ${info.exePath}`);
  try {
    const { pid } = await spawnDetachedVerified(info.exePath,
      buildLaunchArgs(info.kind, info.mode), {
        windowsHide: silent,
        env: {
          ...process.env,
          // Bản portable mới chờ bản cũ thoát rồi mới xin single-instance lock.
          ...(info.kind === "portable"
            ? { STUDYAPP_UPDATE_WAIT_PID: String(process.pid) } : {}),
        },
      });
    // Installer/bản mới đã khởi động thật: ghi dấu vết, xóa yêu cầu, đóng
    // bản cũ để nhả file + lock cho quá trình cài đặt.
    try {
      writeJsonAtomic(pendingPath, {
        ...pending, state: "launched",
        launchedAt: new Date().toISOString(), installerPid: pid,
      });
    } catch { /* ignore */ }
    try { fs.unlinkSync(flagPath); } catch { /* ignore */ }
    updateLog(`đã khởi động ${silent ? "installer im lặng" : "bản mới"} (pid ${pid ?? "?"}), đóng bản cũ v${app.getVersion()}.`);
    quitting = true;
    app.quit();
  } catch (err) {
    // Không khởi động được: GIỮ app mở, giữ bộ cài + pending để giao diện
    // hiện "Cập nhật chưa thành công" và nút chạy lại.
    const message = err?.message || String(err);
    try {
      writeJsonAtomic(pendingPath, {
        ...pending, state: "spawn-failed",
        failedAt: new Date().toISOString(), failReason: message,
      });
    } catch { /* ignore */ }
    try { fs.unlinkSync(flagPath); } catch { /* ignore */ }
    updateLog(`KHÔNG khởi động được bộ cài: ${message}. App vẫn mở, bộ cài giữ tại ${info.exePath}.`);
    launchingUpdate = false;
    dialog.showErrorBox(APP_NAME,
      `Cập nhật chưa thành công: không mở được bộ cài bản mới (${message}).\n\n`
      + `App vẫn đang chạy bản cũ v${app.getVersion()} và dữ liệu không bị ảnh hưởng. `
      + `Hãy bấm "Chạy lại bộ cài" trong app, hoặc đóng app rồi chạy file này thủ công:\n${info.exePath}`);
  }
}

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
async function start() {
  Menu.setApplicationMenu(null); // menu tối thiểu: không menu, giao diện app tự chứa
  reconcilePendingUpdate();
  watchForUpdateInstall();
  const url = await startServer();
  const state = loadWindowState();
  mainWindow = new BrowserWindow({
    title: APP_NAME,
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: "#f7f5ef",
    icon: path.join(__dirname, "assets", "icon.png"),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Phiên bền: đăng nhập Spotify trong app được giữ lại để embed phát đủ bài (Premium).
      partition: "persist:studyapp",
    },
  });
  if (state.maximized) mainWindow.maximize();
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("close", saveWindowState);
  mainWindow.on("closed", () => { mainWindow = null; });

  // Link ngoài (http/https khác origin nội bộ) mở bằng trình duyệt hệ thống.
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    // Đăng nhập Spotify mở trong cửa sổ app, cùng partition để giữ phiên cho embed.
    if (/^https:\/\/(accounts\.spotify\.com|open\.spotify\.com)\//i.test(target)
        && /accounts\.spotify\.com\/login/i.test(target)) {
      return { action: "allow", overrideBrowserWindowOptions: {
        width: 520, height: 720, title: "Đăng nhập Spotify",
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: "persist:studyapp" },
      } };
    }
    if (/^https?:\/\//i.test(target)) shell.openExternal(target);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, target) => {
    if (!target.startsWith(serverUrl)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(target)) shell.openExternal(target);
    }
  });

  await mainWindow.loadURL(url);
  // Hỗ trợ chẩn đoán/kiểm thử: STUDYAPP_SCREENSHOT=/path.png chụp cửa sổ sau khi tải.
  if (process.env.STUDYAPP_SCREENSHOT) {
    await new Promise((r) => setTimeout(r, Number(process.env.STUDYAPP_SCREENSHOT_DELAY) || 1500));
    const image = await mainWindow.webContents.capturePage();
    fs.writeFileSync(process.env.STUDYAPP_SCREENSHOT, image.toPNG());
  }
}

app.on("window-all-closed", () => app.quit());

app.on("before-quit", () => {
  quitting = true;
  saveWindowState();
  if (serverProcess && !serverProcess.killed) {
    try { serverProcess.kill(); } catch { /* đã dừng */ }
    serverProcess = null;
  }
});
