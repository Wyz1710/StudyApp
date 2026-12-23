// Tải yt-dlp.exe chính thức (ghim version + verify sha256) vào tools-bin/
// để đóng gói kèm app. Binary không commit vào source; chạy script này
// trước khi build desktop. ffmpeg tải lần đầu trong app (xem music.mjs)
// vì gói essentials Windows ~119MB, quá nặng để nhét vào installer.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "2026.12.12";
const SHA256 = "4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6";
const URL = `https://github.com/yt-dlp/yt-dlp/releases/download/${VERSION}/yt-dlp.exe`;
const outDir = join(dirname(fileURLToPath(import.meta.url)), "tools-bin");
const out = join(outDir, "yt-dlp.exe");
mkdirSync(outDir, { recursive: true });

if (existsSync(out)
  && createHash("sha256").update(readFileSync(out)).digest("hex") === SHA256) {
  console.log(`yt-dlp ${VERSION} đã có và khớp sha256: ${out}`);
  process.exit(0);
}
console.log(`Đang tải yt-dlp ${VERSION} từ ${URL}`);
const res = await fetch(URL);
if (!res.ok) throw new Error(`Tải yt-dlp thất bại: HTTP ${res.status}`);
const bytes = Buffer.from(await res.arrayBuffer());
const sha = createHash("sha256").update(bytes).digest("hex");
if (sha !== SHA256) throw new Error(`yt-dlp.exe sai sha256 (${sha}), đã hủy.`);
writeFileSync(out, bytes);
console.log(`Đã tải và verify yt-dlp ${VERSION}: ${out} (${bytes.length} bytes)`);
