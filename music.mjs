// Nhạc cozy: nhập bằng yt-dlp + chuyển đổi bằng ffmpeg, thư viện local.
// Cả yt-dlp.exe (~23MB, không nén được) lẫn ffmpeg essentials (~119MB zip)
// đều tải lần đầu vào thư mục dữ liệu để bộ cài nhẹ, verify sha256 theo
// bản ghim dưới đây rồi mới dùng/giải nén.
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync,
  unlinkSync, createWriteStream, createReadStream, statSync, readdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { basename, dirname, extname, join } from "node:path";
import { unzipSync } from "fflate";

export const YTDLP_VERSION = "2026.12.12";
export const YTDLP_EXE_SHA256 = "4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6";
export const YTDLP_EXE_URL = `https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/yt-dlp.exe`;
export const FFMPEG_VERSION = "9.1";
export const FFMPEG_ZIP_URL = "https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.1-essentials_build.zip";
export const FFMPEG_ZIP_SHA256 = "b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd";

const AUDIO_EXTS = new Set([".mp3", ".m4a", ".aac", ".ogg", ".opus", ".wav", ".flac", ".webm"]);
const MIME = { ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac",
  ".ogg": "audio/ogg", ".opus": "audio/ogg", ".wav": "audio/wav",
  ".flac": "audio/flac", ".webm": "audio/webm" };
const MAX_PLAYLIST_PREVIEW = 100;
const MAX_IMPORT_TRACKS = 50;
const MAX_LOCAL_BYTES = 200 * 1024 * 1024;

export function createMusic({ DATA_DIR, ROOT, nowIso }) {
  const MUSIC_DIR = join(DATA_DIR, "music");
  const FILES_DIR = join(MUSIC_DIR, "files");
  const TOOLS_DIR = join(MUSIC_DIR, "tools");
  const LIB_PATH = join(MUSIC_DIR, "library.json");
  mkdirSync(FILES_DIR, { recursive: true });
  mkdirSync(TOOLS_DIR, { recursive: true });

  let library = { tracks: [], playlists: [], history: [] };
  try {
    const raw = JSON.parse(readFileSync(LIB_PATH, "utf8"));
    if (Array.isArray(raw.tracks)) library.tracks = raw.tracks;
    if (Array.isArray(raw.playlists)) library.playlists = raw.playlists;
    if (Array.isArray(raw.history)) library.history = raw.history;
  } catch { /* lần đầu */ }
  const saveLibrary = () => {
    const tmp = `${LIB_PATH}.tmp-${process.pid}`;
    writeFileSync(tmp, JSON.stringify(library, null, 2));
    renameSync(tmp, LIB_PATH);
  };

  // Migrate: playlist dạng chuỗi cũ -> playlist object; track cũ có favorite=false
  (function migrate(){
    let changed=false;
    library.playlists = library.playlists.filter(x=>x&&typeof x==="object"&&x.id).map(x=>({id:String(x.id),name:String(x.name||"Playlist").slice(0,120),trackIds:Array.isArray(x.trackIds)?x.trackIds.map(String):[],createdAt:x.createdAt||nowIso()}));
    for(const t of library.tracks){ if(t.favorite==null){t.favorite=false;changed=true;} if(!t.kind){t.kind=t.file?"file":"link";changed=true;} }
    const byName=new Map(library.playlists.map(x=>[x.name,x]));
    for(const t of library.tracks){ if(t.playlist){ let pl=byName.get(t.playlist); if(!pl){pl={id:randomUUID(),name:String(t.playlist).slice(0,120),trackIds:[],createdAt:nowIso()};library.playlists.push(pl);byName.set(pl.name,pl);} if(!pl.trackIds.includes(t.id))pl.trackIds.push(t.id); changed=true; } }
    if(changed) saveLibrary();
  })();
  const isWin = process.platform === "win32";
  function toolCandidates(name) {
    const exe = isWin ? `${name}.exe` : name;
    const env = process.env[name === "yt-dlp" ? "STUDYAPP_YTDLP" : "STUDYAPP_FFMPEG"];
    return [env, join(ROOT, "tools", exe), join(TOOLS_DIR, exe),
      join(ROOT, "..", "desktop", "tools-bin", exe), exe].filter(Boolean);
  }
  function findTool(name) {
    for (const c of toolCandidates(name)) {
      if (c.includes("/") || c.includes("\\")) { if (existsSync(c)) return c; }
      else return c; // tên trần: để hệ điều hành tìm trong PATH
    }
    return name;
  }
  function toolPresent(name) {
    const p = findTool(name);
    if (p.includes("/") || p.includes("\\")) return existsSync(p);
    return null; // chưa chắc, phải chạy thử mới biết
  }

  function run(cmd, args, { timeoutMs = 120000, onLine = null } = {}) {
    return new Promise((resolve, reject) => {
      let child;
      try {
        child = spawn(cmd, args, { shell: false, windowsHide: true });
      } catch (e) { reject(e); return; }
      let out = "", err = "", settled = false;
      const timer = setTimeout(() => {
        if (!settled) { try { child.kill("SIGKILL"); } catch { /* ignore */ } }
      }, timeoutMs);
      const feed = (buf, isErr) => {
        const text = buf.toString("utf8");
        if (isErr) err = (err + text).slice(-20000); else out = (out + text).slice(-4000000);
        if (onLine) for (const line of text.split(/\r?\n/)) if (line.trim()) onLine(line.trim());
      };
      child.stdout?.on("data", (b) => feed(b, false));
      child.stderr?.on("data", (b) => feed(b, true));
      child.on("error", (e) => {
        if (settled) return; settled = true; clearTimeout(timer);
        const err2 = new Error(e.code === "ENOENT"
          ? `Không tìm thấy ${basename(cmd)} trên máy. Hãy bấm "Tải công cụ nhạc" trong app rồi thử lại.`
          : `Không chạy được ${basename(cmd)}: ${e.message}`);
        err2.code = e.code; reject(err2);
      });
      child.on("close", (code) => {
        if (settled) return; settled = true; clearTimeout(timer);
        resolve({ code: code ?? -1, out, err, child });
      });
      run.currentChild = child;
    });
  }

  async function toolVersion(name) {
    try {
      const r = await run(findTool(name), name === "yt-dlp" ? ["--version"] : ["-version"],
        { timeoutMs: 20000 });
      if (r.code !== 0) return null;
      return (r.out || r.err).split(/\r?\n/)[0].trim().slice(0, 120) || null;
    } catch { return null; }
  }

  /* ---------- tải yt-dlp / ffmpeg lần đầu (verify sha256) ---------- */
  let toolsJob = { state: "idle", percent: 0, message: "" };
  let ytdlpDownload = null;
  async function ensureYtDlp() {
    const present = toolPresent("yt-dlp");
    if (present === true) return { ok: true, message: "yt-dlp đã sẵn sàng." };
    if (present === null && await toolVersion("yt-dlp")) {
      return { ok: true, message: "yt-dlp đã có trên máy." };
    }
    if (!isWin) {
      return { ok: false, message: "Chưa có yt-dlp trên máy. Hãy cài yt-dlp rồi mở lại app (bản Windows app tự tải giúp bạn)." };
    }
    if (!ytdlpDownload) {
      toolsJob = { state: "downloading", percent: 0, message: "Đang tải yt-dlp (lần đầu, khoảng 23MB)…" };
      ytdlpDownload = (async () => {
        const res = await fetch(YTDLP_EXE_URL);
        if (!res.ok || !res.body) throw new Error(`Máy chủ yt-dlp trả lỗi ${res.status}.`);
        const total = Number(res.headers.get("content-length")) || 0;
        const chunks = []; let got = 0;
        for await (const chunk of res.body) {
          chunks.push(Buffer.from(chunk)); got += chunk.length;
          if (total) toolsJob.percent = Math.min(99, Math.round((got / total) * 100));
        }
        const bytes = Buffer.concat(chunks);
        if (createHash("sha256").update(bytes).digest("hex") !== YTDLP_EXE_SHA256) {
          throw new Error("File yt-dlp tải về sai mã kiểm tra sha256, đã hủy để an toàn. Hãy thử lại.");
        }
        const tmp = join(TOOLS_DIR, `yt-dlp.exe.tmp-${process.pid}`);
        writeFileSync(tmp, bytes);
        renameSync(tmp, join(TOOLS_DIR, "yt-dlp.exe"));
        toolsJob = { state: "ready", percent: 100, message: `yt-dlp ${YTDLP_VERSION} đã sẵn sàng.` };
      })().catch((e) => {
        toolsJob = { state: "error", percent: 0, message: `Tải yt-dlp thất bại: ${e?.message ?? e}` };
        throw e;
      }).finally(() => { ytdlpDownload = null; });
    }
    try { await ytdlpDownload; } catch (e) { return { ok: false, message: e?.message ?? String(e) }; }
    return { ok: true, message: toolsJob.message };
  }
  async function ensureFfmpeg() {
    const present = toolPresent("ffmpeg");
    if (present === true) return { ok: true, message: "ffmpeg đã sẵn sàng." };
    if (present === null && await toolVersion("ffmpeg")) {
      return { ok: true, message: "ffmpeg đã có trên máy." };
    }
    if (!isWin) {
      return { ok: false, message: "Chưa có ffmpeg trên máy. Hãy cài ffmpeg rồi mở lại app (bản Windows app tự tải giúp bạn)." };
    }
    if (toolsJob.state === "downloading") return { ok: true, started: true, message: toolsJob.message };
    toolsJob = { state: "downloading", percent: 0, message: "Đang tải ffmpeg (lần đầu, khoảng 119MB)…" };
    (async () => {
      try {
        const res = await fetch(FFMPEG_ZIP_URL);
        if (!res.ok || !res.body) throw new Error(`Máy chủ ffmpeg trả lỗi ${res.status}.`);
        const total = Number(res.headers.get("content-length")) || 0;
        const chunks = []; let got = 0;
        for await (const chunk of res.body) {
          chunks.push(Buffer.from(chunk)); got += chunk.length;
          if (total) toolsJob.percent = Math.min(99, Math.round((got / total) * 100));
        }
        const zip = Buffer.concat(chunks);
        const sha = createHash("sha256").update(zip).digest("hex");
        if (sha !== FFMPEG_ZIP_SHA256) {
          throw new Error("File ffmpeg tải về sai mã kiểm tra sha256, đã hủy để an toàn. Hãy thử lại.");
        }
        toolsJob.message = "Đã tải xong, đang giải nén ffmpeg…";
        const files = unzipSync(new Uint8Array(zip), {
          filter: (f) => /(^|\/)bin\/(ffmpeg|ffprobe)\.exe$/i.test(f.name),
        });
        let extracted = 0;
        for (const [name, bytes] of Object.entries(files)) {
          writeFileSync(join(TOOLS_DIR, basename(name)), bytes);
          extracted++;
        }
        if (!extracted || !existsSync(join(TOOLS_DIR, "ffmpeg.exe"))) {
          throw new Error("Gói ffmpeg không chứa ffmpeg.exe như mong đợi.");
        }
        toolsJob = { state: "ready", percent: 100, message: `ffmpeg ${FFMPEG_VERSION} đã sẵn sàng.` };
      } catch (e) {
        toolsJob = { state: "error", percent: 0,
          message: `Tải ffmpeg thất bại: ${e?.message ?? e}` };
      }
    })();
    return { ok: true, started: true, message: toolsJob.message };
  }

  /* ---------- metadata / preview ---------- */
  function cleanUrl(raw) {
    let u;
    try { u = new URL(String(raw ?? "").trim()); } catch {
      throw new Error("Link không hợp lệ. Hãy dán link video hoặc playlist (YouTube, SoundCloud, …).");
    }
    if (!["http:", "https:"].includes(u.protocol)) {
      throw new Error("Chỉ nhận link http/https.");
    }
    return u.toString();
  }
  const thumbOf = (e) => {
    if (typeof e?.thumbnail === "string") return e.thumbnail;
    const thumbs = Array.isArray(e?.thumbnails) ? e.thumbnails : [];
    return thumbs.length ? String(thumbs[thumbs.length - 1].url ?? "") : "";
  };
  const entryView = (e, fallbackUrl) => ({
    id: String(e?.id ?? ""),
    title: String(e?.title ?? "Không có tiêu đề").slice(0, 300),
    artist: String(e?.artist ?? e?.uploader ?? e?.channel ?? "").slice(0, 200),
    duration: Number.isFinite(e?.duration) ? Math.round(e.duration) : null,
    thumbnail: thumbOf(e),
    url: String(e?.webpage_url ?? e?.url ?? fallbackUrl ?? ""),
    source: String(e?.extractor_key ?? e?.extractor ?? ""),
  });


  /* Spotify: chỉ lấy metadata công khai (embed page), không đăng nhập/embed phát.
     Khớp sang YouTube bằng yt-dlp search rồi stream/tải bản khớp (nguyên lý riff). */
  async function spotifyMetadata(det){
    const res=await fetch(`https://open.spotify.com/embed/${det.type}/${det.id}`,{
      headers:{"User-Agent":"Mozilla/5.0"},signal:AbortSignal.timeout(20000)});
    if(!res.ok) throw new Error(`Không đọc được metadata Spotify (HTTP ${res.status}). Playlist/album cần ở chế độ công khai.`);
    const html=await res.text();
    const m=html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if(!m) throw new Error("Không đọc được metadata Spotify. Hãy kiểm tra link công khai.");
    let entity; try{entity=JSON.parse(m[1])?.props?.pageProps?.state?.data?.entity;}catch{}
    if(!entity) throw new Error("Metadata Spotify không có dữ liệu bài hát.");
    const cover=entity.coverArt?.sources?.[0]?.url||entity.visualIdentity?.image?.[0]?.url||"";
    const norm=(title,artist,durationMs,uri,thumb)=>({
      spotifyId:String(uri||"").split(":").pop()||det.id,
      title:String(title||"Không có tiêu đề").slice(0,300),
      artist:String(artist||"").slice(0,200),
      duration:durationMs?Math.round(durationMs/1000):null,
      thumbnail:String(thumb||cover||""),
      spotifyUrl:`https://open.spotify.com/track/${String(uri||"").split(":").pop()||det.id}`,
    });
    if(det.type==="track"||det.type==="episode"){
      return {kind:"single",title:String(entity.title||entity.name||"Spotify").slice(0,300),
        items:[norm(entity.title||entity.name,(entity.artists||[]).map(a=>a.name).join(", "),entity.duration,entity.uri)]};
    }
    const list=Array.isArray(entity.trackList)?entity.trackList:[];
    if(!list.length) throw new Error("Playlist/album Spotify này không công khai danh sách bài.");
    return {kind:"playlist",title:String(entity.title||entity.name||"Spotify playlist").slice(0,300),
      total:list.length,
      items:list.slice(0,MAX_IMPORT_TRACKS).map(t=>norm(t.title,t.subtitle,t.duration,t.uri))};
  }
  const normText=(x)=>String(x||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
  async function matchYouTube(meta){
    const yd=await ensureYtDlp(); if(!yd.ok) throw new Error(yd.message);
    const query=`ytsearch6:${meta.artist} ${meta.title} official audio`;
    const r=await run(findTool("yt-dlp"),
      ["--dump-single-json","--flat-playlist","--no-warnings","--skip-download",query],
      {timeoutMs:90000});
    if(r.code!==0) throw new Error(`Không tìm được bản khớp trên YouTube cho "${meta.title}".`);
    let data; try{data=JSON.parse(r.out);}catch{throw new Error("Kết quả tìm YouTube không đọc được.");}
    const entries=(data.entries||[]).filter(e=>e&&e.id);
    if(!entries.length) throw new Error(`Không tìm thấy "${meta.title}" trên YouTube.`);
    const titleN=normText(meta.title), artistN=normText(meta.artist.split(",")[0]);
    const bad=/\b(live|cover|karaoke|remix|sped up|slowed|nightcore|instrumental|reaction)\b/;
    const scored=entries.map(e=>{
      const t=normText(e.title), ch=normText(e.channel||e.uploader);
      let score=0;
      if(t.includes(titleN))score+=50;
      for(const w of titleN.split(" ")) if(w.length>2&&t.includes(w))score+=4;
      if(artistN&&(t.includes(artistN)||ch.includes(artistN)))score+=30;
      if(/official audio|official music video|topic/.test(t+" "+ch))score+=12;
      if(bad.test(t)&&!bad.test(titleN))score-=35;
      if(meta.duration&&e.duration){const d=Math.abs(e.duration-meta.duration);score+=d<=3?30:d<=8?20:d<=20?8:-Math.min(30,d/4);}
      return {e,score};
    }).sort((a,b)=>b.score-a.score);
    const best=scored[0].e;
    return {id:String(best.id),title:meta.title,artist:meta.artist,duration:meta.duration||best.duration||null,
      thumbnail:meta.thumbnail||thumbOf(best),url:`https://www.youtube.com/watch?v=${best.id}`,
      source:"youtube",spotifyUrl:meta.spotifyUrl,matchedTitle:String(best.title||"").slice(0,300)};
  }
  async function matchMany(items,concurrency=4,onItem=null){
    const out=new Array(items.length); let i=0;
    await Promise.all(Array.from({length:Math.min(concurrency,items.length)},async()=>{
      while(i<items.length){const idx=i++;try{out[idx]=await matchYouTube(items[idx]);if(onItem)onItem(out[idx],idx);}catch{out[idx]=null;}}
    }));
    return out.filter(Boolean);
  }

  async function preview(rawUrl) {
    let det=null; try{det=detectSource(rawUrl);}catch{}
    if(det && det.source==="spotify"){
      const meta=await spotifyMetadata(det);
      if(meta.kind==="playlist"){
        return {kind:"playlist",title:meta.title,url:det.url,total:meta.total||meta.items.length,
          items:meta.items.map(it=>({...it,id:it.spotifyId,url:it.spotifyUrl,source:"spotify"}))};
      }
      const matched=await matchMany(meta.items);
      if(!matched.length) throw new Error("Không khớp được bài nào sang YouTube.");
      return {kind:meta.kind,title:meta.title,url:det.url,total:1,items:matched};
    }
    // Link video đơn (kể cả kèm list/mix/radio/index) -> chỉ đúng 1 bài:
    // chuẩn hoá bỏ list, ép --no-playlist. Chỉ playlist thật (list không có
    // video, /playlist, SoundCloud /sets/) mới đọc dạng danh sách.
    const isPlaylist = det && (det.type === "playlist" || det.type === "album");
    const url = det && det.source !== "link" ? det.url : cleanUrl(rawUrl);
    const yd = await ensureYtDlp();
    if (!yd.ok) throw new Error(yd.message);
    const ytdlp = findTool("yt-dlp");
    const args = isPlaylist
      ? ["--dump-single-json", "--flat-playlist", "--no-warnings",
        "--skip-download", "--playlist-end", String(MAX_PLAYLIST_PREVIEW), url]
      : ["--dump-single-json", "--no-playlist", "--no-warnings",
        "--skip-download", "-f", "bestaudio[ext=m4a]/bestaudio/best", url];
    const r = await run(ytdlp, args, { timeoutMs: 90000 });
    if (r.code !== 0) {
      const tail = r.err.split(/\r?\n/).filter(Boolean).slice(-2).join(" ");
      throw new Error(`Không đọc được link này bằng yt-dlp. ${tail}`.slice(0, 500));
    }
    let data;
    try { data = JSON.parse(r.out); } catch {
      throw new Error("yt-dlp trả dữ liệu không đọc được. Hãy thử link khác.");
    }
    const entries = Array.isArray(data.entries) ? data.entries.filter(Boolean) : null;
    if (entries && isPlaylist) {
      return { kind: "playlist", title: String(data.title ?? "Playlist").slice(0, 300),
        url, total: entries.length,
        items: entries.map((e) => entryView(e, e?.url)).filter((e) => e.url) };
    }
    // Đơn: nếu extractor vẫn trả entries (mix/radio) chỉ lấy đúng video đã dán.
    const one = entries
      ? (entries.find((e) => det && String(e.id) === String(det.id)) ?? entries[0] ?? data)
      : data;
    const item = entryView(one, url);
    if (det && det.source !== "link") { item.url = url; item.source = det.source; item.id = item.id || det.id; }
    // Mồi cache stream từ chính lần resolve này để phát ngay, khỏi resolve lại.
    const direct = typeof one?.url === "string" && /^https?:/.test(one.url) && one.url !== url
      ? one.url : (typeof data?.url === "string" && /^https?:/.test(data.url) && data.url !== url ? data.url : "");
    if (direct) cacheStreamUrl(item.url, direct);
    return { kind: "single", title: item.title, url, total: 1, items: [item] };
  }

  /* ---------- stream: resolve + cache + proxy (phát ngay, không chờ tải) ----------
     Nguyên lý học từ kiến trúc riff (AGPL, chỉ học nguyên lý, không copy code):
     internal proxy tách khỏi renderer, cache URL stream có TTL + dedupe
     inflight, proxy forward Range để seek, hết hạn thì resolve lại, file
     local luôn ưu tiên hơn stream. */
  const streamCache = new Map(); // sourceUrl -> {url, expiresAt}
  const streamInflight = new Map(); // sourceUrl -> Promise<string>
  function streamTtlMs(directUrl) {
    try {
      const exp = Number(new URL(directUrl).searchParams.get("expire"));
      if (Number.isFinite(exp) && exp > 0) {
        return Math.max(60_000, Math.min(exp * 1000 - Date.now() - 120_000, 5 * 3600_000));
      }
    } catch { /* không parse được thì dùng mặc định */ }
    return 4 * 3600_000;
  }
  function cacheStreamUrl(sourceUrl, directUrl) {
    if (!sourceUrl || !directUrl) return;
    streamCache.set(sourceUrl, { url: directUrl, expiresAt: Date.now() + streamTtlMs(directUrl) });
    if (streamCache.size > 200) { // dọn entry hết hạn / cũ nhất
      for (const [k, v] of streamCache) if (v.expiresAt < Date.now()) streamCache.delete(k);
      while (streamCache.size > 200) streamCache.delete(streamCache.keys().next().value);
    }
  }
  async function resolveStreamUrl(sourceUrl, { fresh = false } = {}) {
    if (!fresh) {
      const hit = streamCache.get(sourceUrl);
      if (hit && hit.expiresAt > Date.now()) return hit.url;
      if (hit) streamCache.delete(sourceUrl);
      if (streamInflight.has(sourceUrl)) return streamInflight.get(sourceUrl);
    }
    const job = (async () => {
      const yd = await ensureYtDlp();
      if (!yd.ok) throw new Error(yd.message);
      const r = await run(findTool("yt-dlp"),
        ["-g", "--no-playlist", "--no-warnings",
         "-f", "bestaudio[ext=m4a]/bestaudio/best", cleanUrl(sourceUrl)],
        { timeoutMs: 90000 });
      const direct = r.out.split(/\r?\n/).map((x) => x.trim()).find((x) => /^https?:/.test(x));
      if (r.code !== 0 || !direct) {
        const tail = r.err.split(/\r?\n/).filter(Boolean).slice(-2).join(" ");
        throw new Error(`Không lấy được stream. ${tail}`.slice(0, 400));
      }
      cacheStreamUrl(sourceUrl, direct);
      return direct;
    })();
    if (!fresh) {
      streamInflight.set(sourceUrl, job);
      job.finally(() => { if (streamInflight.get(sourceUrl) === job) streamInflight.delete(sourceUrl); }).catch(() => {});
    }
    return job;
  }

  /* ---------- import job ---------- */
  let importJob = { state: "idle", percent: 0, currentPercent: 0, message: "", current: "", done: 0, total: 0, errors: [], failedItems: [], importedIds: [] };
  let importChild = null;
  let importCancelled = false;

  async function probeDuration(file) {
    const ff = findTool("ffmpeg");
    try {
      const r = await run(ff, ["-hide_banner", "-i", file], { timeoutMs: 30000 });
      const m = `${r.err}\n${r.out}`.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (m) return Math.round(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
    } catch { /* không có ffmpeg thì bỏ qua */ }
    return null;
  }

  function addTrackToPlaylist(track, playlistTitle, playlistId) {
    let pl = playlistId ? library.playlists.find((x) => x.id === playlistId) : null;
    if (!pl && playlistTitle) {
      pl = library.playlists.find((x) => x.name === playlistTitle);
      if (!pl) { pl = { id: randomUUID(), name: String(playlistTitle).slice(0, 120), trackIds: [], createdAt: nowIso() }; library.playlists.push(pl); }
    }
    if (pl && !pl.trackIds.includes(track.id)) pl.trackIds.push(track.id);
    return pl;
  }
  async function importOne(item, format, playlistTitle, playlistId) {
    const existing = library.tracks.find((t) => t.file && t.sourceUrl && item.url &&
      (t.sourceUrl === item.url || (item.id && t.sourceId && String(t.sourceId) === String(item.id) && t.source === item.source)));
    if (existing) {
      addTrackToPlaylist(existing, playlistTitle, playlistId); saveLibrary(); return existing;
    }
    const ytdlp = findTool("yt-dlp");
    const ffmpeg = findTool("ffmpeg");
    // Bài stream đang phát dở: tải nền xong nâng cấp tại chỗ, giữ nguyên id
    // để không đứt phát / mất yêu thích / playlist.
    const placeholder = library.tracks.find((t) => !t.file && item.url &&
      (t.sourceUrl === item.url || (item.id && t.sourceId && String(t.sourceId) === String(item.id))));
    const id = placeholder ? placeholder.id : randomUUID();
    const template = join(FILES_DIR, `${id}.%(ext)s`);
    const args = ["--no-playlist", "--no-warnings", "--newline",
      "-f", "bestaudio/best", "--extract-audio", "--audio-format", format,
      "--audio-quality", "0", "--embed-thumbnail", "--add-metadata",
      "-o", template];
    const ffDir = dirname(ffmpeg);
    if (ffDir && ffDir !== ".") args.push("--ffmpeg-location", ffDir);
    args.push(cleanUrl(item.url));
    const r = await new Promise((resolve, reject) => {
      const child = spawn(ytdlp, args, { shell: false, windowsHide: true });
      importChild = child;
      let err = "";
      const onData = (b) => {
        const text = b.toString("utf8");
        err = (err + text).slice(-20000);
        for (const line of text.split(/\r?\n/)) {
          const m = line.match(/\[download\]\s+([\d.]+)%/);
          if (m) { importJob.currentPercent = Math.min(99, Math.round(Number(m[1])));
            importJob.percent = Math.round(((importJob.done + importJob.currentPercent / 100) / Math.max(1, importJob.total)) * 100); }
          if (/\[ExtractAudio\]|\[ffmpeg\]/.test(line)) {
            importJob.message = `Đang chuyển đổi bằng ffmpeg: ${item.title}`;
          }
        }
      };
      child.stdout?.on("data", onData);
      child.stderr?.on("data", onData);
      child.on("error", reject);
      child.on("close", (code) => resolve({ code: code ?? -1, err }));
    });
    importChild = null;
    const produced = readdirSync(FILES_DIR)
      .filter((f) => f.startsWith(`${id}.`) && AUDIO_EXTS.has(extname(f).toLowerCase()));
    if (r.code !== 0 || !produced.length) {
      for (const f of produced) { try { unlinkSync(join(FILES_DIR, f)); } catch { /* ignore */ } }
      const tail = r.err.split(/\r?\n/).filter(Boolean).slice(-2).join(" ");
      throw new Error(tail || "yt-dlp không tải được bài này.");
    }
    const file = produced.sort((a, b) => statSync(join(FILES_DIR, b)).size - statSync(join(FILES_DIR, a)).size)[0];
    const fields = {
      kind: "file", title: item.title || basename(file), artist: item.artist ?? "",
      duration: item.duration ?? await probeDuration(join(FILES_DIR, file)),
      thumbnail: item.thumbnail ?? "", sourceUrl: item.url, source: item.source ?? "",
      sourceId: item.id ?? "", spotifyUrl: item.spotifyUrl ?? "", matchedTitle: item.matchedTitle ?? "", playlist: playlistTitle ?? "", file, format: extname(file).slice(1),
      size: statSync(join(FILES_DIR, file)).size, downloading: false,
    };
    let track;
    if (placeholder) {
      Object.assign(placeholder, fields);
      track = placeholder;
    } else {
      track = { id, ...fields, favorite: false, addedAt: nowIso() };
      // Nâng cấp bài link cũ (embed) thành file local, giữ yêu thích/playlist.
      const oldLink = library.tracks.find((t) => !t.file && t.sourceUrl === item.url);
      if (oldLink) {
        track.favorite = !!oldLink.favorite;
        for (const pl of library.playlists) {
          pl.trackIds = pl.trackIds.map((x) => x === oldLink.id ? id : x);
        }
        library.tracks = library.tracks.filter((t) => t.id !== oldLink.id);
      }
      library.tracks.push(track);
    }
    addTrackToPlaylist(track, playlistTitle, playlistId);
    saveLibrary();
    return track;
  }

  /* Hàng đợi tải nền dùng chung: bài đơn phát stream ngay rồi tải nền,
     playlist đã chọn cũng vào hàng đợi này, không chặn phát nhạc. */
  const bgQueue = []; // {item, format, playlistTitle, playlistId}
  let bgRunning = false;
  async function waitToolsReady() {
    const yd = await ensureYtDlp();
    if (!yd.ok) throw new Error(yd.message);
    const ff = await ensureFfmpeg();
    if (!ff.ok) throw new Error(ff.message);
    const deadline = Date.now() + 15 * 60_000;
    while (toolsJob.state === "downloading" && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (toolsJob.state === "downloading") throw new Error("Công cụ nhạc tải quá lâu, thử lại sau.");
  }
  function enqueueBackground(entries) {
    let added = 0;
    for (const e of entries) {
      if (bgQueue.some((q) => q.item.url === e.item.url)) continue;
      bgQueue.push(e); added++;
    }
    if (added && !bgRunning) processQueue();
    return added;
  }
  async function processQueue() {
    bgRunning = true;
    importCancelled = false;
    const batchTotal = bgQueue.length;
    let batchDone = 0, batchOk = 0;
    importJob = { state: "running", percent: 0, currentPercent: 0, done: 0,
      total: batchTotal, current: "", message: "Đang tải nền về thư viện…",
      errors: [], failedItems: [], importedIds: [] };
    try { await waitToolsReady(); } catch (e) {
      importJob.state = "done"; importJob.percent = 100;
      importJob.message = String(e?.message ?? e);
      importJob.failedItems = bgQueue.map((q) => q.item);
      bgQueue.length = 0; bgRunning = false; return;
    }
    while (bgQueue.length && !importCancelled) {
      const { item, format, playlistTitle, playlistId } = bgQueue.shift();
      importJob.total = batchDone + bgQueue.length + 1;
      importJob.current = item.title ?? "";
      importJob.currentPercent = 0;
      importJob.percent = Math.round((batchDone / Math.max(1, importJob.total)) * 100);
      importJob.message = `Đang tải nền (${batchDone + 1}/${importJob.total}): ${item.title ?? item.url}`;
      try {
        const track = await importOne(item, format, playlistTitle, playlistId);
        importJob.importedIds.push(track.id); batchOk++;
      } catch (e) {
        if (!importCancelled) {
          importJob.errors.push(`${item.title ?? item.url}: ${String(e?.message ?? e).slice(0, 300)}`);
          importJob.failedItems.push(item);
          const ph = library.tracks.find((t) => !t.file && t.sourceUrl === item.url);
          if (ph) { ph.downloading = false; saveLibrary(); }
        }
      }
      batchDone++;
      importJob.done = batchDone;
      importJob.percent = Math.round((batchDone / Math.max(1, importJob.total)) * 100);
    }
    if (importCancelled) bgQueue.length = 0;
    importJob.state = importCancelled ? "cancelled" : "done";
    importJob.percent = 100;
    importJob.message = importCancelled
      ? `Đã hủy tải nền. Đã thêm ${batchOk} bài vào thư viện.`
      : `Đã tải xong ${batchOk}/${batchDone} bài về thư viện${importJob.errors.length ? `, ${importJob.errors.length} bài lỗi (vẫn nghe stream được)` : ""}.`;
    bgRunning = false;
  }

  async function startImport({ items, format, playlistTitle, playlistId }) {
    const list = (Array.isArray(items) ? items : []).filter(i=>!/open\.spotify\.com/.test(i?.url||"")).slice(0, MAX_IMPORT_TRACKS)
      .filter((i) => i && typeof i.url === "string" && i.url);
    if (!list.length) throw new Error("Chưa chọn bài nào để nhập.");
    const fmt = format === "m4a" ? "m4a" : "mp3";
    const yd = await ensureYtDlp();
    if (!yd.ok) throw new Error(yd.message);
    const ff = await ensureFfmpeg();
    if (!ff.ok) throw new Error(ff.message);
    if (toolsJob.state === "downloading") {
      return { started: false, needTools: true,
        message: "Đang tải ffmpeg lần đầu. Chờ tải xong rồi bấm nhập lại nhé." };
    }
    const added = enqueueBackground(list.map((item) => ({ item, format: fmt, playlistTitle, playlistId })));
    return { started: true, queued: added,
      message: `Đã xếp ${added} bài vào hàng đợi tải nền — nghe stream ngay, không phải chờ tải.` };
  }

  // Tạo/lấy bài stream để phát ngay; file local (nếu đã có) luôn thắng.
  function ensureStreamTrack(item, playlistId) {
    let track = library.tracks.find((t) => item.url &&
      (t.sourceUrl === item.url || (item.id && t.sourceId && String(t.sourceId) === String(item.id) && t.source === item.source)));
    if (!track) {
      track = { id: randomUUID(), kind: "stream", title: item.title || "Không có tiêu đề",
        artist: item.artist ?? "", duration: item.duration ?? null,
        thumbnail: item.thumbnail ?? "", sourceUrl: item.url, source: item.source ?? "",
        sourceId: item.id ?? "", spotifyUrl: item.spotifyUrl ?? "", matchedTitle: item.matchedTitle ?? "", playlist: "", file: "", format: "stream", size: 0,
        favorite: false, downloading: false, addedAt: nowIso() };
      library.tracks.push(track);
    }
    if (playlistId) addTrackToPlaylist(track, "", playlistId);
    saveLibrary();
    return track;
  }

  async function importLocalFile(name, filePath) {
    const ext = extname(name).toLowerCase();
    if (!AUDIO_EXTS.has(ext)) {
      throw new Error("File không phải audio hỗ trợ (mp3, m4a, ogg, opus, wav, flac, webm).");
    }
    const id = randomUUID();
    let finalName = `${id}${ext}`;
    let finalPath = join(FILES_DIR, finalName);
    renameSync(filePath, finalPath);
    // Không phải mp3/m4a thì chuyển bằng ffmpeg cho nhẹ và phát ổn định.
    if (![".mp3", ".m4a"].includes(ext) && toolPresent("ffmpeg") !== false) {
      const outName = `${id}.mp3`;
      const outPath = join(FILES_DIR, outName);
      try {
        const r = await run(findTool("ffmpeg"),
          ["-y", "-hide_banner", "-loglevel", "error", "-i", finalPath,
           "-vn", "-codec:a", "libmp3lame", "-q:a", "2", outPath],
          { timeoutMs: 300000 });
        if (r.code === 0 && existsSync(outPath)) {
          try { unlinkSync(finalPath); } catch { /* ignore */ }
          finalName = outName; finalPath = outPath;
        }
      } catch { /* giữ file gốc */ }
    }
    const track = {
      id, title: basename(name, ext) || "Bài nhạc", artist: "",
      duration: await probeDuration(finalPath), thumbnail: "",
      sourceUrl: "", source: "local", playlist: "", file: finalName,
      format: extname(finalName).slice(1), size: statSync(finalPath).size,
      addedAt: nowIso(),
    };
    library.tracks.push(track);
    saveLibrary();
    return track;
  }

  const trackView = (t) => ({ ...t,
    url: t.file ? `/music/files/${t.id}`
      : (t.sourceUrl && t.source !== "spotify" ? `/music/stream/${t.id}` : "") });
  /* ---------- link Spotify (phát embed trong app)  / YouTube / SoundCloud (tải local) ---------- */
  function detectSource(raw){
    let u; try{u=new URL(String(raw??"").trim());}catch{throw new Error("Link không hợp lệ.");}
    const host=u.hostname.replace(/^www\.|^m\./,"");
    if(host==="open.spotify.com"||host==="spotify.com"){
      const m=u.pathname.match(/\/(?:intl-[a-z-]+\/)?(track|playlist|album|episode|show)\/([A-Za-z0-9]+)/);
      if(!m) throw new Error("Link Spotify cần dạng track/playlist/album.");
      return {source:"spotify",type:m[1],id:m[2],url:`https://open.spotify.com/${m[1]}/${m[2]}`};
    }
    if(String(raw).startsWith("spotify:")){
      const m=String(raw).match(/^spotify:(track|playlist|album):([A-Za-z0-9]+)$/);
      if(m) return {source:"spotify",type:m[1],id:m[2],url:`https://open.spotify.com/${m[1]}/${m[2]}`};
    }
    if(host==="soundcloud.com"||host==="on.soundcloud.com"||host==="soundcloud.app.goo.gl"){
      const isPlaylist=/\/sets\//.test(u.pathname);
      return {source:"soundcloud",type:isPlaylist?"playlist":"track",id:u.pathname,url:u.toString()};
    }
    if(host==="youtube.com"||host==="youtu.be"||host==="music.youtube.com"){
      const list=u.searchParams.get("list");
      const vid=host==="youtu.be"?u.pathname.slice(1):(u.searchParams.get("v")||(u.pathname.match(/\/(?:shorts|live)\/([\w-]+)/)||[])[1]);
      if(list && !vid) return {source:"youtube",type:"playlist",id:list,url:`https://www.youtube.com/playlist?list=${list}`};
      if(vid) return {source:"youtube",type:"track",id:vid,url:`https://www.youtube.com/watch?v=${vid}`};
      throw new Error("Link YouTube cần video hoặc playlist.");
    }
    return {source:"link",type:"track",id:u.toString(),url:u.toString()};
  }
  async function oembed(url, source){
    const all={
      spotify:`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`,
      soundcloud:`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(url)}`,
      youtube:`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`};
    const endpoints=source&&all[source]?[all[source]]:Object.values(all);
    for(const ep of endpoints){
      try{ const r=await fetch(ep,{signal:AbortSignal.timeout(12000)});
        if(r.ok){ const d=await r.json(); if(d&&(d.title||d.thumbnail_url)) return d; } }catch{}
    }
    return null;
  }
  async function saveLink(rawUrl, playlistId){
    const det=detectSource(rawUrl);
    if(det.source!=="spotify") throw new Error("YouTube/SoundCloud được tải về máy bằng yt-dlp + ffmpeg, không lưu link phát nhúng. Hãy bấm Tải về & phát.");
    let track=library.tracks.find(t=>t.sourceUrl===det.url);
    if(!track){
      const meta=await oembed(det.url,det.source);
      track={id:randomUUID(),kind:"link",title:String(meta?.title||`${det.source} ${det.type}`).slice(0,300),
        artist:String(meta?.author_name||det.source).slice(0,200),duration:null,
        thumbnail:String(meta?.thumbnail_url||(det.source==="youtube"&&det.type==="track"?`https://i.ytimg.com/vi/${det.id}/hqdefault.jpg`:"")),sourceUrl:det.url,source:det.source,
        embedUrl:"",linkType:det.type,playlist:"",file:"",format:"link",size:0,
        favorite:false,addedAt:nowIso()};
      library.tracks.push(track);
    }
    let pl=null;
    if(playlistId){ pl=library.playlists.find(x=>x.id===playlistId); }
    else if(det.type==="playlist"||det.type==="album"){
      pl=library.playlists.find(x=>x.name===track.title);
      if(!pl){ pl={id:randomUUID(),name:track.title.slice(0,120),trackIds:[],createdAt:nowIso()}; library.playlists.push(pl); }
    }
    if(pl && !pl.trackIds.includes(track.id)) pl.trackIds.push(track.id);
    saveLibrary();
    return {track,playlist:pl};
  }
  const stateView=()=>({tracks:library.tracks.map(trackView),playlists:library.playlists,
    history:library.history.slice(0,50)});


  const actions = {
    async musicState() {
      const [ytdlpVersion, ffmpegVersion] = await Promise.all([
        toolVersion("yt-dlp"), toolVersion("ffmpeg")]);
      return {
        ...stateView(),
        tools: { ytdlp: ytdlpVersion, ffmpeg: ffmpegVersion,
          ytdlpBundledVersion: YTDLP_VERSION, ffmpegBundledVersion: FFMPEG_VERSION,
          job: toolsJob },
        importJob,
        note: "Dán link video đơn là phát stream ngay (proxy local), không tự tải file; chỉ tải về thư viện khi bật tùy chọn tải hoặc bấm nút tải ở từng bài; playlist thật sẽ hỏi chọn số bài. Link Spotify được khớp sang YouTube để phát ngay, không cần đăng nhập Spotify. Chỉ nhập nội dung bạn có quyền sử dụng.",
      };
    },
    async musicEnsureTools() {
      const yd = await ensureYtDlp();
      if (!yd.ok) return { ...yd, ytdlp: null, job: toolsJob };
      const ff = await ensureFfmpeg();
      const ytdlpVersion = await toolVersion("yt-dlp");
      return { ...ff, ytdlp: ytdlpVersion, job: toolsJob,
        message: `yt-dlp ${ytdlpVersion ?? YTDLP_VERSION} sẵn sàng. ${ff.message}` };
    },
    async musicToolsStatus() { return { job: toolsJob }; },
    async musicPreview(args) { return preview(args.url); },
    async musicImport(args) {
      return startImport({ items: args.items, format: args.format, playlistId: args.playlistId || null,
        playlistTitle: typeof args.playlistTitle === "string" ? args.playlistTitle.slice(0, 300) : "" });
    },
    async musicImportPlaylist(args) {
      const items=(Array.isArray(args.items)?args.items:[]).slice(0,MAX_IMPORT_TRACKS)
        .filter(i=>i&&typeof i.title==="string"&&i.title);
      if(!items.length) throw new Error("Chưa chọn bài nào để import playlist.");
      const title=String(args.title||"Playlist nhập").slice(0,120);
      const wantBg=args.downloadBackground===true;
      const isSpotifyItem=(i)=>i.source==="spotify"||/open\.spotify\.com/.test(i.url||i.spotifyUrl||"");
      const toMeta=(i)=>({title:i.title,artist:i.artist||"",duration:i.duration||null,
        thumbnail:i.thumbnail||"",spotifyUrl:i.spotifyUrl||i.url||""});
      // Bài đầu: khớp/tạo stream ngay để phát, không chờ cả playlist.
      const firstItem=isSpotifyItem(items[0])?await matchYouTube(toMeta(items[0])):items[0];
      const firstTrack=ensureStreamTrack(firstItem,null);
      const playlist=addTrackToPlaylist(firstTrack,args.playlistId?"":title,args.playlistId||null);
      saveLibrary();
      const addItem=(item)=>{
        const t=ensureStreamTrack(item,null);
        if(playlist)addTrackToPlaylist(t,"",playlist.id);
        if(wantBg&&!t.file){t.downloading=true;
          enqueueBackground([{item,format:"mp3",playlistTitle:"",playlistId:playlist?playlist.id:null}]);}
        saveLibrary(); return t;
      };
      if(wantBg&&!firstTrack.file){firstTrack.downloading=true;saveLibrary();
        enqueueBackground([{item:firstItem,format:"mp3",playlistTitle:"",playlistId:playlist?playlist.id:null}]);}
      const rest=items.slice(1);
      const restSpotify=rest.filter(isSpotifyItem), restDirect=rest.filter(i=>!isSpotifyItem(i));
      for(const item of restDirect) addItem(item);
      if(restSpotify.length){
        matchMany(restSpotify.map(toMeta),4,(item)=>addItem(item)).catch(()=>{});
      }
      return {started:true,background:wantBg||restSpotify.length>0,...stateView(),
        track:trackView(firstTrack),playlist,
        message:`Đã import playlist "${title}" (${items.length} bài đã chọn): phát stream ngay bài đầu${restSpotify.length?", đang khớp các bài Spotify còn lại sang YouTube ở nền":""}${wantBg?", tải nền về thư viện":""}.`};
    },
    async musicImportStatus() { return { importJob, ...stateView() }; },
    async musicImportUrl(args) {
      const det = detectSource(args.url);
      if (det.source === "spotify") {
        const meta = await spotifyMetadata(det);
        const first = await matchYouTube(meta.items[0]);
        // Bài Spotify cũ dạng link: chuyển tại chỗ thành bản khớp YouTube, giữ id/yêu thích/playlist.
        let track = library.tracks.find(t=>t.sourceUrl===det.url);
        if (track && !track.file) {
          Object.assign(track,{kind:"stream",title:first.title,artist:first.artist,duration:first.duration,
            thumbnail:first.thumbnail||track.thumbnail,sourceUrl:first.url,source:"youtube",sourceId:first.id,
            spotifyUrl:meta.items[0].spotifyUrl,matchedTitle:first.matchedTitle,format:"stream",downloading:false});
          saveLibrary();
        } else track = ensureStreamTrack(first, args.playlistId || null);
        let playlist=null;
        if (meta.kind==="playlist") playlist=addTrackToPlaylist(track,args.playlistId?"":meta.title,args.playlistId||null);
        else if (args.playlistId) playlist=addTrackToPlaylist(track,"",args.playlistId);
        saveLibrary();
        const wantBg=args.downloadBackground===true;
        if (wantBg && !track.file) { track.downloading=true; saveLibrary();
          enqueueBackground([{item:first,format:"mp3",playlistTitle:meta.kind==="playlist"&&!args.playlistId?meta.title:"",playlistId:args.playlistId||null}]); }
        if (meta.kind==="playlist" && meta.items.length>1) {
          // Khớp các bài còn lại ở nền, xong bài nào vào thư viện/playlist bài đó.
          matchMany(meta.items.slice(1),4,(item)=>{
            const t=ensureStreamTrack(item,null);
            if(playlist) addTrackToPlaylist(t,"",playlist.id);
            if(wantBg&&!t.file){t.downloading=true;
              enqueueBackground([{item,format:"mp3",playlistTitle:"",playlistId:playlist?playlist.id:null}]);}
            saveLibrary();
          }).catch(()=>{});
        }
        return { started:false, spotify:true, background:wantBg||meta.kind==="playlist",
          ...stateView(), track:trackView(track), playlist,
          message: meta.kind==="playlist"
            ? `Đã nhập playlist Spotify "${meta.title}": phát ngay bài đầu, đang khớp ${meta.items.length} bài sang YouTube ở nền.`
            : `Đã khớp "${first.title}" sang YouTube — phát ngay${wantBg?", đang tải nền về thư viện":""}.` };
      }
      const pv = await preview(args.url);
      if (pv.saveOnly) throw new Error("Nguồn này chỉ lưu link được.");
      if (pv.kind === "playlist") {
        // Playlist thật: hỏi/chọn số bài trước, không tự tải cả đống.
        const limit = Number(args.limit) > 0 ? Math.min(Number(args.limit), MAX_IMPORT_TRACKS) : 0;
        if (!limit && !args.confirmed) {
          return { started: false, needsChoice: true, kind: "playlist", title: pv.title,
            total: pv.total, items: pv.items, ...stateView(),
            message: `Playlist thật có ${pv.total} bài — chọn số bài muốn nhập rồi bấm "Nhập bài đã chọn".` };
        }
        const items = pv.items.slice(0, limit || MAX_IMPORT_TRACKS);
        if (args.downloadBackground !== true) {
          // Import playlist mặc định chỉ tạo bài stream, không tải file.
          let playlist = null; let first = null;
          for (const item of items) {
            const t = ensureStreamTrack(item, null);
            if (!first) first = t;
            playlist = addTrackToPlaylist(t, args.playlistId ? "" : pv.title, args.playlistId || null) || playlist;
          }
          saveLibrary();
          return { started: true, background: false, kind: "playlist", title: pv.title,
            total: items.length, ...stateView(), track: first ? trackView(first) : null, playlist,
            message: `Đã import playlist "${pv.title}" (${items.length} bài): phát stream ngay, không tải file. Bật "Tải về thư viện" nếu muốn lưu file.` };
        }
        const r = await startImport({ items, format: args.format, playlistId: args.playlistId || null,
          playlistTitle: !args.playlistId ? pv.title : "" });
        return { ...r, kind: "playlist", title: pv.title, total: items.length };
      }
      // Video đơn: đúng 1 bài, phát stream ngay, tải nền tùy chọn.
      const item = pv.items[0];
      const track = ensureStreamTrack(item, args.playlistId || null);
      const wantBg = args.downloadBackground === true && !track.file;
      if (wantBg) {
        track.downloading = true; saveLibrary();
        enqueueBackground([{ item, format: args.format === "m4a" ? "m4a" : "mp3",
          playlistTitle: "", playlistId: args.playlistId || null }]);
      }
      return { started: true, background: wantBg, kind: "single", title: pv.title, total: 1,
        ...stateView(), track: trackView(track),
        message: track.file
          ? `▶ Phát ngay từ thư viện: ${track.title}`
          : wantBg
            ? `▶ Đang phát stream ngay: ${track.title} · tải nền về thư viện, không phải chờ.`
            : `▶ Đang phát stream: ${track.title} (không tải nền).` };
    },
    async musicDownloadTrack(args) {
      const t = library.tracks.find((x) => x.id === args.id);
      if (!t) throw new Error("Không tìm thấy bài.");
      if (t.file) return { background: false, ...stateView(), track: trackView(t),
        message: `"${t.title}" đã có file trong thư viện.` };
      if (!t.sourceUrl || t.source === "spotify")
        throw new Error("Bài này chưa có link nguồn để tải. Bấm phát để khớp nguồn trước.");
      if (t.downloading) return { background: true, ...stateView(), track: trackView(t),
        message: `Đang tải "${t.title}" về thư viện…` };
      t.downloading = true; saveLibrary();
      enqueueBackground([{ item: { title: t.title, artist: t.artist, duration: t.duration,
        thumbnail: t.thumbnail, url: t.sourceUrl, id: t.sourceId, source: t.source },
        format: args.format === "m4a" ? "m4a" : "mp3", playlistTitle: "", playlistId: null }]);
      return { background: true, ...stateView(), track: trackView(t),
        message: `Đang tải "${t.title}" về thư viện — vẫn nghe stream bình thường.` };
    },
    async musicRetryImport(args) {
      const failed = importJob.failedItems || [];
      if (!failed.length) throw new Error("Không có bài lỗi để thử lại.");
      return startImport({ items: failed, format: args?.format, playlistId: args?.playlistId || null, playlistTitle: "" });
    },
    async musicCancelImport() {
      importCancelled = true;
      bgQueue.length = 0;
      if (importChild) { try { importChild.kill("SIGKILL"); } catch { /* ignore */ } }
      return { message: "Đang hủy nhập nhạc…" };
    },

    async musicSaveLink(args){
      const {track,playlist}=await saveLink(args.url,args.playlistId||null);
      return {...stateView(),track:trackView(track),playlist,
        message:`Đã lưu "${track.title}" vào thư viện${playlist?` · playlist "${playlist.name}"`:""}. Bấm phát ngay, không cần dán lại link.`};
    },
    async musicCreatePlaylist(args){
      const name=String(args.name||"").trim().slice(0,120);
      if(!name) throw new Error("Hãy nhập tên playlist.");
      let pl=library.playlists.find(x=>x.name.toLowerCase()===name.toLowerCase());
      if(!pl){pl={id:randomUUID(),name,trackIds:[],createdAt:nowIso()};library.playlists.push(pl);saveLibrary();}
      return {...stateView(),playlist:pl,message:`Đã tạo playlist "${pl.name}".`};
    },
    async musicRenamePlaylist(args){
      const pl=library.playlists.find(x=>x.id===args.id);
      const name=String(args.name||"").trim().slice(0,120);
      if(!pl||!name) throw new Error("Playlist hoặc tên mới không hợp lệ.");
      pl.name=name; saveLibrary(); return {...stateView(),message:`Đã đổi tên thành "${name}".`};
    },
    async musicDeletePlaylist(args){
      library.playlists=library.playlists.filter(x=>x.id!==args.id); saveLibrary();
      return {...stateView(),message:"Đã xóa playlist (bài trong thư viện vẫn còn)."};
    },
    async musicAddToPlaylist(args){
      const pl=library.playlists.find(x=>x.id===args.playlistId);
      const t=library.tracks.find(x=>x.id===args.trackId);
      if(!pl||!t) throw new Error("Không tìm thấy playlist hoặc bài.");
      if(!pl.trackIds.includes(t.id)) pl.trackIds.push(t.id);
      saveLibrary(); return {...stateView(),message:`Đã thêm "${t.title}" vào "${pl.name}".`};
    },
    async musicRemoveFromPlaylist(args){
      const pl=library.playlists.find(x=>x.id===args.playlistId);
      if(pl){pl.trackIds=pl.trackIds.filter(id=>id!==args.trackId);saveLibrary();}
      return {...stateView(),message:"Đã bỏ bài khỏi playlist."};
    },
    async musicToggleFavorite(args){
      const t=library.tracks.find(x=>x.id===args.id);
      if(!t) throw new Error("Không tìm thấy bài.");
      t.favorite=!t.favorite; saveLibrary();
      return {...stateView(),message:t.favorite?`Đã yêu thích "${t.title}".`:`Đã bỏ yêu thích "${t.title}".`};
    },
    async musicPlayed(args){
      if(library.tracks.some(t=>t.id===args.id)){
        library.history=[{trackId:args.id,at:nowIso()},...library.history.filter(h=>h.trackId!==args.id)].slice(0,50);
        saveLibrary();
      }
      return {history:library.history.slice(0,50)};
    },
    async musicDelete(args) {
      const t = library.tracks.find((x) => x.id === args.id);
      if (t?.sourceUrl) streamCache.delete(t.sourceUrl);
      if (t) {
        try { unlinkSync(join(FILES_DIR, basename(t.file))); } catch { /* ignore */ }
        library.tracks = library.tracks.filter((x) => x.id !== args.id);
        for(const pl of library.playlists) pl.trackIds=pl.trackIds.filter(id=>id!==args.id);
        library.history=library.history.filter(h=>h.trackId!==args.id);
        saveLibrary();
      }
      return { message: "Đã xóa bài khỏi thư viện.", ...stateView() };
    },
  };

  /* ---------- HTTP: phát audio (range) + upload file local ---------- */
  async function handleHttp(req, res, url) {
    if (req.method === "GET" && url.pathname.startsWith("/music/stream/")) {
      const id = decodeURIComponent(url.pathname.slice("/music/stream/".length));
      const t = library.tracks.find((x) => x.id === id);
      if (!t || !t.sourceUrl) { res.writeHead(404); res.end("Không tìm thấy bài."); return true; }
      // Fallback: đã có file local thì phát local (ổn định, seek tức thì).
      if (t.file && existsSync(join(FILES_DIR, basename(t.file)))) {
        res.writeHead(302, { Location: `/music/files/${t.id}` }); res.end(); return true;
      }
      const fresh = url.searchParams.get("fresh") === "1";
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const direct = await resolveStreamUrl(t.sourceUrl, { fresh: fresh || attempt > 0 });
          const headers = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36" };
          if (req.headers.range) headers.Range = req.headers.range; // forward Range -> seek
          const up = await fetch(direct, { headers, redirect: "follow",
            signal: AbortSignal.timeout(30000) });
          if (up.status === 403 || up.status === 410) { // URL hết hạn: resolve lại 1 lần
            streamCache.delete(t.sourceUrl);
            lastErr = new Error(`Stream hết hạn (${up.status}).`);
            continue;
          }
          if (!up.ok && up.status !== 206) throw new Error(`Nguồn stream trả lỗi ${up.status}.`);
          const out = { "Accept-Ranges": "bytes",
            "Content-Type": up.headers.get("content-type") || "audio/mp4" };
          for (const h of ["content-length", "content-range"]) {
            const v = up.headers.get(h); if (v) out[h] = v;
          }
          res.writeHead(up.status === 206 ? 206 : 200, out);
          if (!up.body) { res.end(); return true; }
          const { Readable } = await import("node:stream");
          const body = Readable.fromWeb(up.body);
          req.on("close", () => body.destroy());
          body.on("error", () => { try { res.end(); } catch { /* ignore */ } });
          body.pipe(res);
          return true;
        } catch (e) { lastErr = e; }
      }
      res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Không phát được stream: ${lastErr?.message ?? lastErr}. Thử lại, hoặc tải file local / dán link SoundCloud khác.`);
      return true;
    }
    if (req.method === "GET" && url.pathname.startsWith("/music/files/")) {
      const id = decodeURIComponent(url.pathname.slice("/music/files/".length));
      const t = library.tracks.find((x) => x.id === id);
      if (!t) { res.writeHead(404); res.end("Không tìm thấy bài."); return true; }
      const filePath = join(FILES_DIR, basename(t.file));
      if (!existsSync(filePath)) { res.writeHead(404); res.end("File nhạc đã mất."); return true; }
      const size = statSync(filePath).size;
      const type = MIME[extname(filePath).toLowerCase()] ?? "application/octet-stream";
      const range = req.headers.range;
      const m = typeof range === "string" && range.match(/bytes=(\d*)-(\d*)/);
      if (m) {
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
        if (start > end || start >= size) {
          res.writeHead(416, { "Content-Range": `bytes */${size}` }); res.end(); return true;
        }
        res.writeHead(206, { "Content-Type": type, "Accept-Ranges": "bytes",
          "Content-Range": `bytes ${start}-${end}/${size}`,
          "Content-Length": end - start + 1 });
        createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, { "Content-Type": type, "Accept-Ranges": "bytes",
          "Content-Length": size });
        createReadStream(filePath).pipe(res);
      }
      return true;
    }
    if (req.method === "POST" && url.pathname === "/music/upload") {
      const name = decodeURIComponent(String(req.headers["x-file-name"] ?? "track.mp3"));
      const tmp = join(FILES_DIR, `.upload-${randomUUID()}`);
      let size = 0; let tooBig = false;
      await new Promise((resolve, reject) => {
        const ws = createWriteStream(tmp);
        req.on("data", (chunk) => {
          size += chunk.length;
          if (size > MAX_LOCAL_BYTES) { tooBig = true; req.destroy(); ws.destroy(); resolve(); }
        });
        req.pipe(ws);
        ws.on("finish", resolve);
        ws.on("error", reject);
        req.on("error", resolve);
      });
      const send = (status, body) => {
        const payload = JSON.stringify(body);
        res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
        res.end(payload);
      };
      if (tooBig) {
        try { unlinkSync(tmp); } catch { /* ignore */ }
        send(413, { ok: false, message: "File nhạc quá lớn (tối đa 200MB)." });
        return true;
      }
      try {
        const track = await importLocalFile(name, tmp);
        send(200, { ok: true, data: { track: trackView(track),
          message: `Đã thêm "${track.title}" vào thư viện.` } });
      } catch (e) {
        try { unlinkSync(tmp); } catch { /* ignore */ }
        send(200, { ok: false, message: e?.message ?? String(e) });
      }
      return true;
    }
    return false;
  }

  return { actions, handleHttp };
}
