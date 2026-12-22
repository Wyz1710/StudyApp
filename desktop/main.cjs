// StudyApp — app desktop (Electron).
// Main process khởi động server nội bộ (server.mjs) bằng chính Electron
// binary ở chế độ Node (ELECTRON_RUN_AS_NODE), nên máy người dùng KHÔNG
// cần cài Node.js. Dữ liệu nằm trong userData của hệ điều hành, bền qua
// các bản cập nhật app. Cửa sổ app tải localhost nội bộ, không mở
// trình duyệt ngoài.
const { app, BrowserWindow, Menu, shell, dialog } = require("electron");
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
    child.stderr.on("data", (d) => { childError += d.toString(); });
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
    if (s && s.width >= 800 && s.height >= 500) return s;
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

async function start() {
  Menu.setApplicationMenu(null); // menu tối thiểu: không menu, giao diện app tự chứa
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
    await new Promise((r) => setTimeout(r, 1500));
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
