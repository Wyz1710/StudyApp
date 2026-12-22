// Test tự cập nhật: installed -> Setup (mode upgrade, chạy /S);
// portable -> Setup (mode install, mở giao diện cài đặt).
// Mock GitHub Releases API + asset server tại localhost.
// Chạy: node desktop/test-update.mjs
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const setupBytes = Buffer.from("FAKE-SETUP-EXE-".repeat(5000));
const portableBytes = Buffer.from("FAKE-PORTABLE-EXE-".repeat(4000));
const sha = (b) => "sha256:" + createHash("sha256").update(b).digest("hex");
let mockPort;
const mock = createServer((req, res) => {
  if (req.url === "/api") {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({
      tag_name: "v1.4.0", body: "Bản mới test",
      assets: [
        { name: "StudyApp-v1.4.0-win-portable.exe", size: portableBytes.length,
          digest: sha(portableBytes),
          browser_download_url: `http://127.0.0.1:${mockPort}/dl/portable` },
        { name: "StudyApp-Setup-v1.4.0.exe", size: setupBytes.length,
          digest: sha(setupBytes),
          browser_download_url: `http://127.0.0.1:${mockPort}/dl/setup` },
      ],
    }));
  } else if (req.url === "/dl/setup") res.end(setupBytes);
  else if (req.url === "/dl/portable") res.end(portableBytes);
  else { res.statusCode = 404; res.end(); }
});
await new Promise((r) => mock.listen(0, "127.0.0.1", r));
mockPort = mock.address().port;

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`);
  cond ? pass++ : fail++;
};

async function runCase(kind) {
  const dataDir = join(mkdtempSync(join(tmpdir(), "sa-upd-")), "data");
  const port = 4600 + Math.floor(Math.random() * 300);
  const env = { ...process.env, PORT: String(port), STUDYAPP_DATA_DIR: dataDir,
    STUDYAPP_DESKTOP: "1", STUDYAPP_VERSION: "1.3.0",
    STUDYAPP_INSTALL_KIND: kind,
    STUDYAPP_PORTABLE_EXE: kind === "portable" ? "C:\\Users\\x\\StudyApp-portable.exe" : "",
    STUDYAPP_UPDATE_API_URL: `http://127.0.0.1:${mockPort}/api` };
  const child = spawn("node", [join(APP, "server.mjs")], { env, stdio: "ignore" });
  const call = async (action) => {
    const r = await fetch(`http://127.0.0.1:${port}/actions`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, args: {} }) });
    return (await r.json()).data;
  };
  try {
    for (let i = 0; i < 50; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}/`); if (r.ok) break; } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
    const info = await call("getAppInfo");
    ok(`${kind}: getAppInfo`, info.installKind === kind && info.canSelfUpdate === true);
    const chk = await call("checkUpdate");
    ok(`${kind}: chọn asset Setup`, chk.hasUpdate && chk.asset?.kind === "setup"
      && chk.asset?.name === "StudyApp-Setup-v1.4.0.exe");
    const dl = await call("downloadUpdate");
    ok(`${kind}: downloadUpdate started`, dl.started === true);
    let st;
    for (let i = 0; i < 60; i++) {
      st = await call("getUpdateStatus");
      if (st.state === "ready" || st.state === "error") break;
      await new Promise((r) => setTimeout(r, 250));
    }
    ok(`${kind}: tải xong ready`, st.state === "ready", st.message ?? "");
    const flag = JSON.parse(readFileSync(join(dataDir, "..", "update-install.json"), "utf8"));
    const expectMode = kind === "installed" ? "upgrade" : "install";
    ok(`${kind}: flag kind/mode`, flag.kind === "setup" && flag.mode === expectMode
      && flag.exePath.endsWith("StudyApp-Setup-v1.4.0.exe"), JSON.stringify(flag));
    ok(`${kind}: file setup đúng bytes + sha256`, existsSync(flag.exePath)
      && readFileSync(flag.exePath).equals(setupBytes));
    const state = await call("getState");
    ok(`${kind}: getState hồi quy`, Array.isArray(state.courses));
  } finally {
    child.kill();
  }
}

await runCase("installed");
await runCase("portable");
mock.close();
console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
