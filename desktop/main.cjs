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

const APP_NAME = "StudyApp";
let mainWindow = null;
let serverProcess = null;
let serverUrl = null;
let quitting = false;

// Một bản app duy nhất: mở lần 2 thì đưa cửa sổ cũ lên trước.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(start).catch((err) => {
    dialog.showErrorBox(APP_NAME, `Không khởi động được app:\n${err?.message || err}`);
    app.quit();
  });
}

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

// Tự cập nhật: server tải bản portable mới vào userData/updates rồi ghi
// update-install.json. Main kiểm tra đường dẫn, hẹn chạy bản mới sau khi
// bản cũ đóng hẳn (tránh single-instance lock chặn bản mới), rồi thoát.
let updateWatcher = null;
function watchForUpdateInstall() {
  const flagPath = path.join(app.getPath("userData"), "update-install.json");
  const updatesDir = path.join(app.getPath("userData"), "updates");
  const check = () => {
    let info;
    try {
      info = JSON.parse(fs.readFileSync(flagPath, "utf8"));
    } catch { return; }
    const exePath = String(info?.exePath ?? "");
    const resolved = path.resolve(exePath);
    if (!resolved.startsWith(path.resolve(updatesDir) + path.sep)
      || !/\.exe$/i.test(resolved) || !fs.existsSync(resolved)) {
      try { fs.unlinkSync(flagPath); } catch { /* ignore */ }
      return;
    }
    try { fs.unlinkSync(flagPath); } catch { /* ignore */ }
    launchUpdatedApp(resolved, String(info?.kind ?? "portable"), String(info?.mode ?? ""));
  };
  check(); // còn sót từ lần trước (vd app bị đóng giữa chừng)
  try {
    updateWatcher = fs.watch(app.getPath("userData"), (_event, name) => {
      if (name === "update-install.json") setTimeout(check, 300);
    });
  } catch { /* không watch được thì lần mở sau vẫn xử lý ở check() đầu */ }
}

function launchUpdatedApp(exePath, kind = "portable", mode = "") {
  const { spawn: spawnChild } = require("node:child_process");
  // kind=setup + mode=upgrade (đã cài đặt): chạy installer im lặng /S để
  // nâng cấp tại chỗ. kind=setup + mode=install (từ portable): mở giao
  // diện installer để người dùng chọn thư mục/shortcut như cài mới.
  const silent = kind === "setup" && mode === "upgrade";
  try {
    if (process.platform === "win32") {
      // Chờ 2 giây cho bản cũ thoát + nhả single-instance lock rồi mở bản mới.
      spawnChild("cmd.exe", ["/c",
        `timeout /t 2 /nobreak >nul & start "" "${exePath}"${silent ? " /S" : ""}`],
        { detached: true, stdio: "ignore", windowsHide: true }).unref();
    } else {
      spawnChild("/bin/sh", ["-c", `sleep 2; exec "${exePath}"${silent ? " /S" : ""}`],
        { detached: true, stdio: "ignore" }).unref();
    }
  } catch (err) {
    dialog.showErrorBox(APP_NAME,
      `Đã tải bản mới tại:\n${exePath}\nnhưng không tự mở được (${err?.message || err}). Hãy đóng app và chạy file đó thủ công.`);
    return;
  }
  quitting = true;
  app.quit();
}

async function start() {
  Menu.setApplicationMenu(null); // menu tối thiểu: không menu, giao diện app tự chứa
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
    },
  });
  if (state.maximized) mainWindow.maximize();
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("close", saveWindowState);
  mainWindow.on("closed", () => { mainWindow = null; });

  // Link ngoài (http/https khác origin nội bộ) mở bằng trình duyệt hệ thống.
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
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
