// App học tập — bản local chạy trên máy tính của bạn.
// Server Node thuần (không framework), dữ liệu lưu trong ./data (db.json,
// settings.json, files/). AI: Gemini API (key tự nhập trong app) hoặc
// Ollama chạy cục bộ trên thiết bị người dùng.
// Compiler: Wandbox (chính) + Codapi (dự phòng), cần mạng khi chạy code.
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, renameSync, unlinkSync, createWriteStream, createReadStream, statSync, readdirSync, rmSync, copyFileSync, openSync, readSync, closeSync } from "node:fs";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize, sep, delimiter } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { unzipSync, strFromU8 } from "fflate";
import { extractText, getDocumentProxy } from "unpdf";
import { createMusic } from "./music.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
// App desktop truyền STUDYAPP_DATA_DIR = thư mục userData để dữ liệu bền qua cập nhật.
const DATA_DIR = process.env.STUDYAPP_DATA_DIR || join(ROOT, "data");
const FILES_DIR = join(DATA_DIR, "files");
const PUBLIC_DIR = join(ROOT, "public");
mkdirSync(FILES_DIR, { recursive: true });

// Đọc .env (nếu có) — chỉ đặt biến chưa có trong môi trường thật.
try {
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch { /* không có .env thì thôi */ }

const PORT = Number(process.env.PORT || 4173);
const GEMINI_BASE = (process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com").replace(/\/$/, "");
const APP_VERSION = process.env.STUDYAPP_VERSION || "1.6.4";
const IS_DESKTOP = process.env.STUDYAPP_DESKTOP === "1";
const PORTABLE_EXE = process.env.STUDYAPP_PORTABLE_EXE || "";
// installed = cài bằng StudyApp-Setup (có installed.json cạnh exe),
// portable = file portable 1 file, folder/dev/web = còn lại.
const INSTALL_KIND = process.env.STUDYAPP_INSTALL_KIND
  || (PORTABLE_EXE ? "portable" : "folder");
const CAN_SELF_UPDATE = IS_DESKTOP && ["installed", "portable"].includes(INSTALL_KIND);
const UPDATE_API_URL = process.env.STUDYAPP_UPDATE_API_URL
  || "https://api.github.com/repos/Wyz1710/StudyApp/releases/latest";
const UPDATE_TEST_MODE = Boolean(process.env.STUDYAPP_UPDATE_API_URL);
const RELEASES_PAGE = "https://github.com/Wyz1710/StudyApp/releases";

/* ---------------- lưu trữ local ---------------- */

const TABLES = ["courses", "weeks", "materials", "generated", "flashcards", "attempts",
  "submissions", "notes", "qa", "chatThreads", "chatMessages", "highlights", "uploadChunks", "genCache"];
const DB_PATH = join(DATA_DIR, "db.json");
const SETTINGS_PATH = join(DATA_DIR, "settings.json");

function loadJson(path, fallback) {
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    return fallback; // chưa có file: lần đầu chạy
  }
  try {
    return JSON.parse(raw);
  } catch {
    // File hỏng: giữ lại bản sao để cứu dữ liệu, không ghi đè im lặng.
    const backup = `${path}.corrupt-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    try { renameSync(path, backup); } catch { /* vẫn tiếp tục với fallback */ }
    console.warn(`CẢNH BÁO: ${path} bị hỏng, đã sao lưu thành ${backup} và khởi tạo lại. Dữ liệu cũ còn trong file sao lưu đó.`);
    return fallback;
  }
}
let db = loadJson(DB_PATH, null);
if (!db || typeof db !== "object") db = {};
for (const t of TABLES) if (!Array.isArray(db[t])) db[t] = [];
if (!db.seq || typeof db.seq !== "object") db.seq = {};

let saveSeq = 0;
function saveDb() {
  const tmp = `${DB_PATH}.tmp-${process.pid}-${saveSeq++}`;
  writeFileSync(tmp, JSON.stringify(db, null, 2));
  renameSync(tmp, DB_PATH);
}
const nextId = (table) => {
  db.seq[table] = (db.seq[table] || 0) + 1;
  return db.seq[table];
};
const nowIso = () => new Date().toISOString();
const music = createMusic({ DATA_DIR, ROOT, nowIso });
const find = (table, id) => db[table].find((r) => r.id === id);
const removeWhere = (table, pred) => { db[table] = db[table].filter((r) => !pred(r)); };

const GEMINI_MODELS = [
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", desc: "Mặc định — nhanh, cân bằng tốc độ/chất lượng" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", desc: "Nhanh và rẻ nhất, hợp flashcard/quiz ngắn" },
  { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro (preview)", desc: "Mạnh hơn cho bài khó, chậm và đắt hơn" },
];
const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
const BUILTIN_LABEL = "Ollama (local)";
const BUILTIN_DESC = "Mô hình chạy cục bộ qua Ollama. Cần cài Ollama và tải mô hình trước khi sử dụng.";
const KEY_STORAGE_NOTE = "Key lưu trong settings.json ở thư mục dữ liệu của app trên máy bạn, chỉ hiện 4 ký tự cuối, không nằm trong file backup.";

const rawSettings = loadJson(SETTINGS_PATH, {});
const strSetting = (v, dflt) => (typeof v === "string" && v ? v : dflt);

// Provider OpenAI-compatible (free/trial/custom). chunkChars/concurrency
// thích ứng giới hạn từng provider: tài liệu không bị cắt, chỉ chia nhỏ hơn.
const OPENAI_PROVIDERS = {
  groq: { label: "Groq", baseUrl: "https://api.groq.com/openai/v1",
    keyUrl: "https://console.groq.com/keys",
    limits: "Free: 8K token/phút, 200K token/ngày mỗi model — chunk nhỏ, chạy tuần tự.",
    defaultModel: "openai/gpt-oss-120b", fastModel: "openai/gpt-oss-20b",
    models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
    chunkChars: 12000, concurrency: 1, maxOutputTokens: 8192 },
  openrouter: { label: "OpenRouter (free)", baseUrl: "https://openrouter.ai/api/v1",
    keyUrl: "https://openrouter.ai/keys",
    limits: "Model :free: 20 request/phút, 50 request/ngày (1.000/ngày nếu đã mua ≥$10 credit).",
    defaultModel: "openrouter/free", fastModel: "openrouter/free",
    models: ["openrouter/free"],
    chunkChars: 45000, concurrency: 2, maxOutputTokens: 8192 },
  cloudflare: { label: "Cloudflare Workers AI", baseUrl: "",
    keyUrl: "https://dash.cloudflare.com/?to=/:account/ai/workers-ai",
    limits: "Free: 10.000 Neurons/ngày. Cần Account ID + API token Workers AI.",
    defaultModel: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    fastModel: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    models: ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/openai/gpt-oss-120b"],
    chunkChars: 30000, concurrency: 3, maxOutputTokens: 8192, needsAccountId: true },
  cerebras: { label: "Cerebras (dùng thử)", baseUrl: "https://api.cerebras.ai/v1",
    keyUrl: "https://cloud.cerebras.ai",
    limits: "KHÔNG free vĩnh viễn: $5 credit dùng thử 30 ngày, cần thêm thẻ thanh toán.",
    defaultModel: "gpt-oss-120b", fastModel: "qwen-3.8-27b",
    models: ["gpt-oss-120b", "qwen-3.8-27b"],
    chunkChars: 40000, concurrency: 3, maxOutputTokens: 16384 },
  claude: { label: "Anthropic API", baseUrl: "https://api.anthropic.com/v1",
    keyUrl: "https://console.anthropic.com/settings/keys",
    limits: "Tính phí theo mức sử dụng. Cần khóa Anthropic API riêng.",
    defaultModel: "claude-sonnet-5-5", fastModel: "claude-haiku-5-5",
    models: ["claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-5"],
    chunkChars: 40000, concurrency: 3, maxOutputTokens: 16384, anthropic: true },
  custom: { label: "Custom (OpenAI-compatible)", baseUrl: "",
    keyUrl: "", limits: "Tự nhập base URL + key + model của provider bất kỳ.",
    defaultModel: "", fastModel: "", models: [],
    chunkChars: 30000, concurrency: 3, maxOutputTokens: 8192, needsBaseUrl: true },
};
const PROVIDER_IDS = ["gemini", ...Object.keys(OPENAI_PROVIDERS), "builtin"];
const LIGHT_KINDS = new Set(["flashcards", "quiz", "mindmap", "conceptmap",
  "exercises", "qa", "feynman", "cheatsheet"]);
function providerProfile(id) {
  if (id === "gemini") return { chunkChars: 28000, concurrency: 5, corpusCap: 3600000 };
  if (id === "builtin") return { chunkChars: 45000, concurrency: 1, corpusCap: 56000 };
  const preset = OPENAI_PROVIDERS[id];
  return { chunkChars: preset.chunkChars, concurrency: preset.concurrency, corpusCap: 3600000 };
}
const rawProviders = (rawSettings?.providers && typeof rawSettings.providers === "object")
  ? rawSettings.providers : {};
const cleanProviderCfg = (id) => {
  const raw = (rawProviders[id] && typeof rawProviders[id] === "object") ? rawProviders[id] : {};
  return {
    apiKey: strSetting(raw.apiKey, ""),
    model: strSetting(raw.model, OPENAI_PROVIDERS[id].defaultModel),
    baseUrl: strSetting(raw.baseUrl, ""),
    accountId: strSetting(raw.accountId, ""),
    lastTest: (raw.lastTest && typeof raw.lastTest === "object") ? raw.lastTest : null,
  };
};
let settings = {
  provider: PROVIDER_IDS.includes(rawSettings?.provider) ? rawSettings.provider : "gemini",
  speedPriority: rawSettings?.speedPriority !== false,
  providers: Object.fromEntries(Object.keys(OPENAI_PROVIDERS).map((id) => [id, cleanProviderCfg(id)])),
  fallbackOrder: Array.isArray(rawSettings?.fallbackOrder)
    ? [...new Set(rawSettings.fallbackOrder.filter((id) => PROVIDER_IDS.includes(id)))]
    : ["gemini", "groq", "openrouter", "cloudflare", "cerebras", "claude", "custom", "builtin"],
  geminiApiKey: strSetting(rawSettings?.geminiApiKey, ""),
  geminiModel: /^[a-z0-9][a-z0-9.\-]*$/.test(rawSettings?.geminiModel ?? "") ? rawSettings.geminiModel : DEFAULT_GEMINI_MODEL,
  fallback: rawSettings?.fallback !== false,
  ollamaHost: strSetting(rawSettings?.ollamaHost, "http://127.0.0.1:11434"),
  ollamaModel: strSetting(rawSettings?.ollamaModel, "llama3.1"),
  lastGeminiTest: (rawSettings?.lastGeminiTest && typeof rawSettings.lastGeminiTest === "object")
    ? rawSettings.lastGeminiTest : null,
};
if (process.env.OLLAMA_HOST) settings.ollamaHost = process.env.OLLAMA_HOST;
if (process.env.OLLAMA_MODEL) settings.ollamaModel = process.env.OLLAMA_MODEL;
if (process.env.GEMINI_API_KEY) settings.geminiApiKey = process.env.GEMINI_API_KEY;
function saveSettings() {
  writeFileSync(SETTINGS_PATH, JSON.stringify(settings, null, 2));
}
function geminiApiStatus() {
  const hasKey = Boolean(settings.geminiApiKey);
  const keyHint = hasKey ? `••••${settings.geminiApiKey.slice(-4)}` : "";
  const last = settings.lastGeminiTest;
  const lastMatches = Boolean(last && hasKey && last.keyHint === keyHint);
  let state, label;
  if (!hasKey) { state = "no_key"; label = "Chưa có key"; }
  else if (lastMatches && last.ok === false) { state = "error"; label = "Key lỗi"; }
  else if (settings.provider === "gemini") { state = "active"; label = "Đang dùng"; }
  else { state = "saved_not_selected"; label = "Đã lưu key — chưa chọn"; }
  return { state, label, hasKey, keyHint,
    provider: settings.provider, model: settings.geminiModel,
    lastTest: lastMatches ? { at: last.at ?? "", ok: Boolean(last.ok),
      message: String(last.message ?? "").slice(0, 300), model: last.model ?? "" } : null };
}
function recordGeminiTest(key, model, ok, message) {
  settings.lastGeminiTest = { at: nowIso(), ok, model,
    keyHint: key ? `••••${key.slice(-4)}` : "",
    message: String(message ?? "").slice(0, 300) };
  saveSettings();
}
function providerConfigured(id) {
  if (id === "gemini") return Boolean(settings.geminiApiKey);
  if (id === "builtin") return true;
  const cfg = settings.providers[id];
  const preset = OPENAI_PROVIDERS[id];
  if (!cfg?.apiKey || !cfg.model) return false;
  if (preset.needsAccountId && !cfg.accountId) return false;
  if (preset.needsBaseUrl && !cfg.baseUrl) return false;
  return true;
}
function providerModelOf(id) {
  if (id === "gemini") return settings.geminiModel;
  if (id === "builtin") return settings.ollamaModel;
  return settings.providers[id]?.model ?? "";
}
function providerLabelText(id) {
  if (id === "gemini") return "Gemini";
  if (id === "builtin") return "Ollama";
  return OPENAI_PROVIDERS[id]?.label ?? id;
}
function providerStatus(id) {
  if (id === "gemini") return geminiApiStatus();
  if (id === "builtin") {
    const active = settings.provider === "builtin";
    return { state: active ? "active" : "saved_not_selected",
      label: active ? "Đang dùng" : "LOCAL — CHƯA CHỌN",
      hasKey: true, keyHint: "", provider: id, model: settings.ollamaModel, lastTest: null };
  }
  const cfg = settings.providers[id];
  const hasKey = Boolean(cfg.apiKey);
  const keyHint = hasKey ? `••••${cfg.apiKey.slice(-4)}` : "";
  const last = cfg.lastTest;
  const lastMatches = Boolean(last && hasKey && last.keyHint === keyHint);
  let state, label;
  if (!hasKey) { state = "no_key"; label = "Chưa có key"; }
  else if (lastMatches && last.ok === false) { state = "error"; label = "Key lỗi"; }
  else if (settings.provider === id) { state = "active"; label = "Đang dùng"; }
  else { state = "saved_not_selected"; label = "Đã lưu key — chưa chọn"; }
  return { state, label, hasKey, keyHint, provider: id, model: cfg.model,
    configured: providerConfigured(id),
    lastTest: lastMatches ? { at: last.at ?? "", ok: Boolean(last.ok),
      message: String(last.message ?? "").slice(0, 300), model: last.model ?? "" } : null };
}
function settingsView(message = "") {
  const apiStatus = geminiApiStatus();
  return {
    provider: settings.provider, geminiModel: settings.geminiModel, fallback: settings.fallback,
    speedPriority: settings.speedPriority, fallbackOrder: settings.fallbackOrder,
    hasKey: apiStatus.hasKey, keyHint: apiStatus.keyHint, apiStatus,
    primaryStatus: providerStatus(settings.provider),
    primaryLabel: providerLabelText(settings.provider),
    primaryModel: providerModelOf(settings.provider),
    providers: Object.entries(OPENAI_PROVIDERS).map(([id, preset]) => ({
      id, label: preset.label, keyUrl: preset.keyUrl, limits: preset.limits,
      models: preset.models, fastModel: preset.fastModel,
      needsAccountId: Boolean(preset.needsAccountId),
      needsBaseUrl: Boolean(preset.needsBaseUrl),
      model: settings.providers[id].model,
      baseUrl: settings.providers[id].baseUrl,
      accountId: settings.providers[id].accountId,
      status: providerStatus(id),
    })),
    builtinLabel: BUILTIN_LABEL, builtinDesc: BUILTIN_DESC, keyStorageNote: KEY_STORAGE_NOTE,
    models: GEMINI_MODELS, message,
  };
}

/* ---------------- AI: Gemini / Ollama ---------------- */

function hashText(text) {
  const cyrb = (seed) => {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  };
  return cyrb(1) + cyrb(2);
}

class AiError extends Error {}

const GEMINI_LITE_MODEL = "gemini-3.5-flash-lite";
// Tiến trình AI đang chạy (cho UI hiện trạng thái/heartbeat, không chứa key/prompt).
let aiProgress = { active: false, provider: "", model: "", kind: "", attempt: 0,
  startedAt: 0, lastChunkAt: 0, charsReceived: 0, phase: "",
  doneChunks: 0, totalChunks: 0 };
let aiInFlight = 0;
function setAiProgress(patch) { aiProgress = { ...aiProgress, ...patch }; }
function publicAiProgress() {
  const now = Date.now();
  return { ...aiProgress,
    elapsedSec: aiProgress.active ? Math.floor((now - aiProgress.startedAt) / 1000) : 0,
    idleSec: aiProgress.active && aiProgress.lastChunkAt
      ? Math.floor((now - aiProgress.lastChunkAt) / 1000) : 0 };
}

function sanitizeAiDetail(detail, apiKey) {
  let out = String(detail ?? "").slice(0, 300);
  if (apiKey) out = out.split(apiKey).join("••••");
  return out.replace(/AIza[0-9A-Za-z_-]{10,}/g, "••••");
}

function geminiErrorMessage(status, bodyText, model, apiKey = "") {
  let detail = "";
  try { detail = JSON.parse(bodyText)?.error?.message ?? ""; } catch { /* ignore */ }
  detail = sanitizeAiDetail(detail, apiKey);
  const low = `${detail} ${bodyText}`.toLowerCase();
  if ((status === 400 || status === 401) && (low.includes("api key") || low.includes("api_key"))) {
    return "Gemini từ chối API key (key sai, đã bị thu hồi, hoặc dán thiếu ký tự). Dán lại key đúng từ Google AI Studio trong Cài đặt AI.";
  }
  if (status === 403) {
    return `Gemini từ chối quyền truy cập (HTTP 403). Key có thể chưa bật Gemini API, bị giới hạn theo ứng dụng/IP, hoặc project chưa có quyền dùng model này.${detail ? ` Chi tiết: ${detail}` : ""}`;
  }
  if (status === 404) {
    return `Model Gemini "${model}" không tồn tại hoặc key chưa được dùng model này. Chọn model khác trong Cài đặt AI (mặc định ${DEFAULT_GEMINI_MODEL}).`;
  }
  if (status === 429 || low.includes("quota") || low.includes("resource_exhausted")) {
    return "Gemini hết quota hoặc bị giới hạn tốc độ (rate limit HTTP 429). App sẽ dùng AI dự phòng nếu đang bật fallback; nếu không, chờ ít phút rồi thử lại.";
  }
  if (status === 524 || status === 504) {
    return `Gemini chưa kịp trả lời (HTTP ${status} — máy chủ chờ quá lâu). App đã tự thử lại; kiểm tra mạng rồi bấm thử lại.`;
  }
  if (status >= 500) return `Máy chủ Gemini đang lỗi tạm thời (HTTP ${status}). App đã tự thử lại${detail ? `. Chi tiết: ${detail}` : ""}.`;
  return `Gemini trả lỗi HTTP ${status}${detail ? `: ${detail}` : ""}. Kiểm tra Cài đặt AI rồi thử lại.`;
}

// generationConfig.thinkingConfig.thinkingLevel cho Gemini 3+ (LOW/MEDIUM/HIGH;
// gemini-3.8-flash không có MINIMAL nên thấp nhất là LOW). Gemini 2.5 dùng
// thinkingBudget. Model lạ thì không gửi field để tránh HTTP 400.
function geminiThinkingConfig(model, level = "low") {
  const m = String(model ?? "").toLowerCase();
  if (/^gemini-[34]/.test(m)) {
    return { thinkingLevel: level === "medium" ? "MEDIUM" : level === "high" ? "HIGH" : "LOW" };
  }
  if (/^gemini-2\.5-.*flash/.test(m)) {
    return { thinkingBudget: level === "low" ? 0 : 1024 };
  }
  return null;
}

// Ngữ nghĩa "count" theo module: flashcard=số thẻ, quiz/exam=số câu,
// exercises=số bài, mindmap/conceptmap=số nhánh/chủ đề chính của MỘT sơ đồ,
// summary=độ dài 1 Ngắn/2 Vừa/3 Chi tiết của MỘT bản tóm tắt, cheatsheet=1 bản.
const GEN_COUNT_RANGES = {
  summary: [1, 3, 2], mindmap: [4, 12, 8], conceptmap: [4, 12, 8],
  flashcards: [3, 60, 20], quiz: [3, 40, 10], exercises: [1, 20, 6],
  exam: [5, 60, 20], cheatsheet: [1, 1, 1],
};
function normalizeGenCount(type, raw) {
  const [min, max, def] = GEN_COUNT_RANGES[type] ?? [1, 60, 12];
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, n)) : def;
}
const SUMMARY_LEVELS = {
  1: { label: "ngắn", sections: 6, bullets: 5, glossary: 12 },
  2: { label: "vừa", sections: 10, bullets: 8, glossary: 20 },
  3: { label: "chi tiết", sections: 14, bullets: 12, glossary: 30 },
};

function geminiMaxOutputTokens(kind, count) {
  const n = Math.min(60, Math.max(1, Math.floor(Number(count)) || 12));
  const byKind = {
    test: 1024, ocr: 8192, qa: 8192, feynman: 8192,
    summary: [8192, 12288, 16384][Math.min(3, Math.max(1, n)) - 1],
    mindmap: 6144 + n * 900, conceptmap: 6144 + n * 900, cheatsheet: 12288,
    flashcards: Math.min(32768, 4096 + n * 700),
    quiz: Math.min(32768, 4096 + n * 900),
    exercises: Math.min(49152, 6144 + n * 2600),
    exam: Math.min(49152, 6144 + n * 2600),
  };
  return byKind[kind] ?? 16384;
}

function geminiChunkText(data) {
  const parts = data?.candidates?.[0]?.content?.parts ?? [];
  return parts.filter((part) => !part.thought).map((part) => part.text ?? "").join("");
}

async function geminiOnce(prompt, { jsonSchema = null, images = [], apiKey, model,
  thinkingLevel = "low", maxOutputTokens = 16384, stream = false,
  timeoutMs = 600_000, idleTimeoutMs = 240_000, kind = "", attempt = 1 } = {}) {
  const parts = [{ text: prompt }];
  for (const img of images) parts.push({ inlineData: { mimeType: img.mimeType, data: img.dataBase64 } });
  const generationConfig = { maxOutputTokens };
  const thinkingConfig = geminiThinkingConfig(model, thinkingLevel);
  if (thinkingConfig) generationConfig.thinkingConfig = thinkingConfig;
  if (jsonSchema) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseJsonSchema = jsonSchema;
  }
  const controller = new AbortController();
  let timedOut = "";
  let idleTimer = null;
  const armIdle = () => {
    if (!stream) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { timedOut = "idle"; controller.abort(); }, idleTimeoutMs);
  };
  const totalTimer = setTimeout(() => { timedOut = "total"; controller.abort(); }, timeoutMs);
  const startedAt = Date.now();
  setAiProgress({ active: true, provider: "gemini", model, kind, attempt,
    startedAt, lastChunkAt: startedAt, charsReceived: 0,
    phase: stream ? "đang chờ Gemini bắt đầu trả dữ liệu" : "đang chờ Gemini phản hồi" });
  const timeoutError = () => {
    const secs = Math.round((Date.now() - startedAt) / 1000);
    const err = new AiError(timedOut === "idle"
      ? `Gemini ngừng gửi dữ liệu giữa chừng (không có dữ liệu mới sau ${Math.round(idleTimeoutMs / 1000)} giây, model ${model}).`
      : `Gemini chưa phản hồi sau ${secs} giây (model ${model}).`);
    err.kind = "timeout"; err.retryable = true; err.model = model;
    return err;
  };
  try {
    armIdle();
    let res;
    try {
      res = await fetch(
        `${GEMINI_BASE}/v1beta/models/${encodeURIComponent(model)}:${stream ? "streamGenerateContent?alt=sse" : "generateContent"}`,
        { method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig }),
          signal: controller.signal });
    } catch (e) {
      if (timedOut || e?.name === "TimeoutError" || e?.name === "AbortError") throw timeoutError();
      const err = new AiError(`Không kết nối được tới Gemini (lỗi mạng: ${sanitizeAiDetail(e?.cause?.code ?? e?.message ?? e, apiKey)}). Kiểm tra kết nối internet/VPN rồi thử lại.`);
      err.kind = "network"; err.retryable = true; err.model = model;
      throw err;
    }
    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      const err = new AiError(geminiErrorMessage(res.status, bodyText, model, apiKey));
      err.kind = res.status === 429 ? "rate_limit" : "http";
      err.httpStatus = res.status; err.model = model;
      err.retryable = res.status >= 500 || res.status === 429;
      err.retryAfterSec = Number(res.headers.get("retry-after")) || 0;
      throw err;
    }
    let text = "";
    let finishReason = "";
    let blockReason = "";
    const absorb = (data) => {
      if (data?.error) {
        const status = Number(data.error.code) || 500;
        const err = new AiError(geminiErrorMessage(status, JSON.stringify(data), model, apiKey));
        err.kind = "http"; err.httpStatus = status; err.model = model;
        err.retryable = status >= 500;
        throw err;
      }
      blockReason = data?.promptFeedback?.blockReason ?? blockReason;
      finishReason = data?.candidates?.[0]?.finishReason ?? finishReason;
      const piece = geminiChunkText(data);
      if (piece) {
        text += piece;
        setAiProgress({ charsReceived: text.length, lastChunkAt: Date.now(),
          phase: "đang nhận dữ liệu từ Gemini" });
      } else if (data?.candidates?.length) {
        setAiProgress({ lastChunkAt: Date.now(), phase: "Gemini đang xử lý" });
      }
    };
    if (stream && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          armIdle();
          buffer += decoder.decode(value, { stream: true });
          let idx;
          while ((idx = buffer.indexOf("\n\n")) >= 0) {
            const event = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            for (const line of event.split(/\r?\n/)) {
              if (!line.startsWith("data:")) continue;
              const payload = line.slice(5).trim();
              if (!payload || payload === "[DONE]") continue;
              try { absorb(JSON.parse(payload)); } catch (e) {
                if (e instanceof AiError) throw e;
                /* bỏ qua chunk SSE không đọc được, chunk sau vẫn còn */
              }
            }
          }
        }
        buffer += decoder.decode();
        for (const line of buffer.split(/\r?\n/)) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload && payload !== "[DONE]") {
            try { absorb(JSON.parse(payload)); } catch (e) { if (e instanceof AiError) throw e; }
          }
        }
      } catch (e) {
        if (timedOut || e?.name === "AbortError") throw timeoutError();
        if (e instanceof AiError) throw e;
        const err = new AiError(`Mất kết nối khi đang nhận dữ liệu từ Gemini (${sanitizeAiDetail(e?.message ?? e, apiKey)}).`);
        err.kind = "network"; err.retryable = true; err.model = model;
        throw err;
      }
    } else {
      const bodyText = await res.text().catch((e) => {
        if (timedOut || e?.name === "AbortError") throw timeoutError();
        throw e;
      });
      let data;
      try { data = JSON.parse(bodyText); } catch {
        const err = new AiError("Gemini trả về dữ liệu không đọc được. App sẽ thử lại; nếu lặp lại, kiểm tra mạng rồi thử lại.");
        err.kind = "parse"; err.retryable = true; err.model = model;
        throw err;
      }
      absorb(data);
    }
    if (blockReason) {
      const err = new AiError(`Gemini chặn nội dung này (${blockReason}). Thử phạm vi tài liệu khác hoặc dùng Ollama.`);
      err.kind = "blocked"; err.model = model;
      throw err;
    }
    if (kind === "test" && finishReason === "MAX_TOKENS") {
      // Model reasoning nghĩ dài chạm trần output: key/model đã xác thực được.
      return { text: text || "OK", modelUsed: model, finishReason,
        elapsedMs: Date.now() - startedAt };
    }
    if (!text.trim() || finishReason === "MAX_TOKENS") {
      const err = new AiError(finishReason === "MAX_TOKENS"
        ? `Gemini dừng vì chạm giới hạn độ dài đầu ra (model ${model}).`
        : `Gemini không trả nội dung${finishReason ? ` (${finishReason})` : ""} (model ${model}).`);
      err.kind = finishReason === "MAX_TOKENS" ? "max_tokens" : "empty";
      err.retryable = true; err.model = model; err.partialText = text;
      throw err;
    }
    return { text, modelUsed: model, finishReason, elapsedMs: Date.now() - startedAt };
  } finally {
    clearTimeout(totalTimer);
    clearTimeout(idleTimer);
  }
}

// Gọi Gemini có tự thử lại 1 lần khi timeout/lỗi mạng/5xx: lần thử lại hạ
// thinking xuống LOW, riêng timeout thì chuyển Flash-Lite (nhanh hơn) và
// ghi rõ model thực tế. Kiểm tra kết nối giữ nguyên model người dùng chọn.
async function geminiCompleteInner(prompt, opts = {}) {
  const apiKey = opts.apiKey ?? settings.geminiApiKey;
  const model = opts.model ?? settings.geminiModel;
  const kind = opts.kind ?? "";
  const maxAttempts = opts.maxAttempts ?? 2;
  const startedAt = Date.now();
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const isRetry = attempt > 1;
    const useModel = isRetry && lastError?.kind === "timeout" && opts.switchModelOnRetry !== false
      && model !== GEMINI_LITE_MODEL ? GEMINI_LITE_MODEL : model;
    const timeoutMs = Array.isArray(opts.attemptTimeouts)
      ? (opts.attemptTimeouts[attempt - 1] ?? opts.attemptTimeouts.at(-1))
      : (opts.timeoutMs ?? 600_000);
    try {
      const out = await geminiOnce(prompt, {
        jsonSchema: opts.jsonSchema ?? null, images: opts.images ?? [], apiKey,
        model: useModel, kind, attempt, stream: Boolean(opts.stream),
        thinkingLevel: isRetry ? "low" : (opts.thinkingLevel ?? "low"),
        maxOutputTokens: (opts.maxOutputTokens ?? geminiMaxOutputTokens(kind, opts.count))
          * (isRetry && lastError?.kind === "max_tokens" ? 2 : 1),
        timeoutMs: opts.timeoutMs ?? (Number(process.env.STUDYAPP_GEMINI_TIMEOUT_MS) || timeoutMs),
        idleTimeoutMs: opts.idleTimeoutMs ?? (Number(process.env.STUDYAPP_GEMINI_IDLE_MS) || 240_000),
      });
      return { ...out, attempts: attempt, elapsedMs: Date.now() - startedAt };
    } catch (e) {
      lastError = e;
      const canRetry = attempt < maxAttempts && (e?.retryable || e?.kind === "max_tokens")
        && !(e?.kind === "rate_limit" && !(e.retryAfterSec > 0 && e.retryAfterSec <= 10));
      if (!canRetry) break;
      if (e?.kind === "rate_limit") opts.onRateLimit?.();
      setAiProgress({ phase: `Gemini lỗi (${e.kind ?? "lỗi"}), đang tự thử lại…`, attempt: attempt + 1 });
      const backoff = e?.kind === "rate_limit"
        ? Math.min(20000, Math.max(2500, (e.retryAfterSec || 0) * 1000)) : 800;
      await new Promise((r) => setTimeout(r, backoff));
    }
  }
  if (lastError && maxAttempts > 1 && lastError.retryable) {
    lastError.message = `${lastError.message} App đã tự thử lại ${maxAttempts - 1} lần vẫn không được — kiểm tra mạng rồi bấm thử lại, hoặc bật fallback để dùng Ollama.`;
  }
  throw lastError ?? new AiError("Gemini không trả nội dung.");
}

async function geminiComplete(prompt, opts = {}) {
  aiInFlight++;
  try { return await geminiCompleteInner(prompt, opts); }
  finally {
    aiInFlight--;
    if (aiInFlight <= 0) { aiInFlight = 0; setAiProgress({ active: false, phase: "", doneChunks: 0, totalChunks: 0 }); }
  }
}

async function geminiRawText(prompt, opts = {}) {
  return (await geminiComplete(prompt, opts)).text;
}

async function ollamaRawText(prompt, { jsonSchema = null, images = [], timeoutMs = 270_000 } = {}) {
  const host = (settings.ollamaHost || "http://127.0.0.1:11434").replace(/\/$/, "");
  const message = { role: "user", content: prompt };
  if (images.length) message.images = images.map((i) => i.dataBase64);
  let res;
  try {
    res = await fetch(`${host}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: settings.ollamaModel, messages: [message], stream: false,
        ...(jsonSchema ? { format: jsonSchema } : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    if (e?.name === "TimeoutError" || e?.name === "AbortError") {
      throw new AiError(`Ollama (model ${settings.ollamaModel}) phản hồi quá lâu. Giảm phạm vi/số lượng hoặc dùng model nhỏ hơn.`);
    }
    throw new AiError(`Không kết nối được Ollama tại ${host}. Hãy cài Ollama, chạy "ollama serve" và tải model (ollama pull ${settings.ollamaModel}), hoặc chuyển sang Gemini API trong Cài đặt AI.`);
  }
  const bodyText = await res.text();
  if (!res.ok) {
    let detail = "";
    try { detail = JSON.parse(bodyText)?.error ?? ""; } catch { /* ignore */ }
    if (res.status === 404 || /not found/i.test(detail)) {
      throw new AiError(`Ollama chưa có model "${settings.ollamaModel}". Chạy: ollama pull ${settings.ollamaModel} (hoặc đặt OLLAMA_MODEL trong .env).`);
    }
    throw new AiError(`Ollama trả lỗi HTTP ${res.status}${detail ? `: ${detail}` : ""}.`);
  }
  let data;
  try { data = JSON.parse(bodyText); } catch {
    throw new AiError("Ollama trả về dữ liệu không đọc được. Thử lại hoặc đổi model.");
  }
  const text = data.message?.content ?? "";
  if (!text.trim()) throw new AiError("Ollama không trả nội dung. Thử lại hoặc đổi model.");
  return text;
}

// Kiểm tra cấu trúc tối thiểu của JSON AI trả về (tương đương schema bản Space).
function validateShape(value, jsonSchema) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "kết quả không phải object JSON";
  for (const key of jsonSchema?.required ?? []) {
    if (!(key in value)) return `thiếu trường "${key}"`;
    const prop = jsonSchema.properties?.[key];
    if (prop?.type === "array" && !Array.isArray(value[key])) return `trường "${key}" phải là mảng`;
    if (prop?.type === "string" && typeof value[key] !== "string") return `trường "${key}" phải là chuỗi`;
  }
  return "";
}

function providerBaseUrl(id, cfgOverride = null) {
  const envBase = process.env[`STUDYAPP_PROVIDER_BASE_${id.toUpperCase()}`];
  if (envBase) return envBase.replace(/\/$/, "");
  const cfg = cfgOverride ?? settings.providers[id];
  const preset = OPENAI_PROVIDERS[id];
  if (id === "cloudflare") {
    return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.accountId)}/ai/v1`;
  }
  return (cfg.baseUrl || preset.baseUrl).replace(/\/$/, "");
}
function openAiErrorMessage(id, status, bodyText, model, apiKey) {
  const label = providerLabelText(id);
  let detail = "";
  try {
    const parsed = JSON.parse(bodyText);
    detail = parsed?.error?.message ?? parsed?.errors?.[0]?.message ?? "";
  } catch { /* ignore */ }
  detail = sanitizeAiDetail(detail, apiKey);
  if (status === 401 || status === 403) {
    return `${label} từ chối API key (HTTP ${status} — key sai/thiếu quyền). Dán lại key đúng trong Cài đặt AI.`;
  }
  if (status === 404) return `${label}: model "${model}" hoặc endpoint không tồn tại (HTTP 404). Kiểm tra model/base URL trong Cài đặt AI.`;
  if (status === 429) return `${label} hết quota/giới hạn tốc độ (HTTP 429). App sẽ chuyển provider dự phòng nếu có.`;
  if (status >= 500) return `Máy chủ ${label} lỗi tạm thời (HTTP ${status})${detail ? `: ${detail}` : ""}.`;
  return `${label} trả lỗi HTTP ${status}${detail ? `: ${detail}` : ""}.`;
}
// Chat Completions OpenAI-compatible, streaming SSE; response_format
// json_schema nếu provider hỗ trợ (400 thì caller thử lại không schema).
async function openAiComplete(id, prompt, { jsonSchema = null, model, apiKey,
  cfgOverride = null, maxOutputTokens = 8192, kind = "", onRateLimit = null } = {}) {
  const preset = OPENAI_PROVIDERS[id];
  const baseUrl = providerBaseUrl(id, cfgOverride);
  if (!baseUrl) throw new AiError(`${preset.label}: chưa nhập base URL trong Cài đặt AI.`);
  const startedAt = Date.now();
  setAiProgress({ active: true, provider: id, model, kind, attempt: 1,
    startedAt, lastChunkAt: startedAt, charsReceived: 0,
    phase: `đang chờ ${preset.label} trả dữ liệu` });
  const body = {
    model, stream: true,
    messages: [{ role: "user", content: prompt }],
    max_tokens: Math.min(maxOutputTokens, preset.maxOutputTokens),
  };
  if (/gpt-oss/i.test(model)) body.reasoning_effort = "low";
  if (jsonSchema) {
    body.response_format = { type: "json_schema",
      json_schema: { name: "studyapp", schema: jsonSchema, strict: false } };
  }
  let res;
  try {
    res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(300_000),
    });
  } catch (e) {
    const err = new AiError(`Không kết nối được tới ${preset.label} (lỗi mạng: ${sanitizeAiDetail(e?.cause?.code ?? e?.message ?? e, apiKey)}).`);
    err.kind = e?.name === "TimeoutError" ? "timeout" : "network";
    err.retryable = true; err.model = model;
    throw err;
  }
  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    const err = new AiError(openAiErrorMessage(id, res.status, bodyText, model, apiKey));
    err.kind = res.status === 429 ? "rate_limit" : "http";
    err.httpStatus = res.status; err.model = model;
    err.retryable = res.status >= 500 || res.status === 429;
    if (res.status === 429) onRateLimit?.();
    throw err;
  }
  let text = "";
  let finishReason = "";
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream") && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const absorbLine = (line) => {
      if (!line.startsWith("data:")) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") return;
      try {
        const data = JSON.parse(payload);
        finishReason = data?.choices?.[0]?.finish_reason ?? finishReason;
        const piece = data?.choices?.[0]?.delta?.content ?? "";
        if (piece) {
          text += piece;
          setAiProgress({ charsReceived: text.length, lastChunkAt: Date.now(),
            phase: `đang nhận dữ liệu từ ${preset.label}` });
        }
      } catch { /* chunk SSE hỏng: bỏ qua */ }
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        absorbLine(buffer.slice(0, idx).trim());
        buffer = buffer.slice(idx + 1);
      }
    }
    absorbLine(buffer.trim());
  } else {
    const data = await res.json().catch(() => null);
    text = data?.choices?.[0]?.message?.content ?? "";
    finishReason = data?.choices?.[0]?.finish_reason ?? finishReason;
  }
  if (kind === "test" && finishReason === "length") {
    return { text: text || "OK", modelUsed: model, finishReason,
      elapsedMs: Date.now() - startedAt };
  }
  if (!text.trim()) {
    const err = new AiError(`${preset.label} không trả nội dung (model ${model}).`);
    err.kind = "empty"; err.retryable = true; err.model = model;
    throw err;
  }
  return { text, modelUsed: model, elapsedMs: Date.now() - startedAt };
}

// Anthropic Messages API: streaming SSE, structured output qua
// output_config.format (400 thì caller thử lại bằng prompt JSON).
async function anthropicComplete(prompt, { jsonSchema = null, images = [], model, apiKey,
  maxOutputTokens = 16384, kind = "", onRateLimit = null } = {}) {
  const baseUrl = (process.env.STUDYAPP_PROVIDER_BASE_CLAUDE
    || "https://api.anthropic.com/v1").replace(/\/$/, "");
  const startedAt = Date.now();
  setAiProgress({ active: true, provider: "claude", model, kind, attempt: 1,
    startedAt, lastChunkAt: startedAt, charsReceived: 0, phase: "đang chờ Anthropic trả dữ liệu" });
  const content = [{ type: "text", text: prompt }];
  for (const img of images) {
    content.push({ type: "image", source: { type: "base64",
      media_type: img.mimeType, data: img.dataBase64 } });
  }
  const body = { model, max_tokens: Math.min(maxOutputTokens, 32768), stream: true,
    messages: [{ role: "user", content }] };
  if (jsonSchema) body.output_config = { format: { type: "json_schema", schema: jsonSchema } };
  let res;
  try {
    res = await fetch(`${baseUrl}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey,
        "anthropic-version": "2026-10-21" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(300_000),
    });
  } catch (e) {
    const err = new AiError(`Không kết nối được tới Anthropic API (lỗi mạng: ${sanitizeAiDetail(e?.cause?.code ?? e?.message ?? e, apiKey)}).`);
    err.kind = e?.name === "TimeoutError" ? "timeout" : "network";
    err.retryable = true; err.model = model; throw err;
  }
  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    let detail = "";
    try { detail = JSON.parse(bodyText)?.error?.message ?? ""; } catch { /* ignore */ }
    detail = sanitizeAiDetail(detail, apiKey);
    const err = new AiError(res.status === 401 || res.status === 403
      ? "Anthropic API từ chối API key (key sai/thiếu quyền). Dán lại key từ Anthropic Console trong Cài đặt AI."
      : res.status === 404 ? `Model Claude "${model}" không tồn tại (HTTP 404). Chọn model khác trong Cài đặt AI.`
      : res.status === 429 ? "Claude API bị giới hạn tốc độ/hết credit (HTTP 429). App sẽ chuyển provider dự phòng nếu có."
      : `Claude API trả lỗi HTTP ${res.status}${detail ? `: ${detail}` : ""}.`);
    err.kind = res.status === 429 ? "rate_limit" : "http";
    err.httpStatus = res.status; err.model = model;
    err.retryable = res.status >= 500 || res.status === 429;
    if (res.status === 429) onRateLimit?.();
    throw err;
  }
  let text = "";
  let stopReason = "";
  if ((res.headers.get("content-type") ?? "").includes("text/event-stream") && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const absorb = (line) => {
      if (!line.startsWith("data:")) return;
      const payload = line.slice(5).trim();
      if (!payload) return;
      try {
        const data = JSON.parse(payload);
        if (data?.type === "message_delta") stopReason = data.delta?.stop_reason ?? stopReason;
        const piece = data?.type === "content_block_delta" ? (data.delta?.text ?? "") : "";
        if (piece) {
          text += piece;
          setAiProgress({ charsReceived: text.length, lastChunkAt: Date.now(),
            phase: "đang nhận dữ liệu từ Claude" });
        }
      } catch { /* bỏ qua */ }
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        absorb(buffer.slice(0, idx).trim());
        buffer = buffer.slice(idx + 1);
      }
    }
    absorb(buffer.trim());
  } else {
    const data = await res.json().catch(() => null);
    text = (data?.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("");
    stopReason = data?.stop_reason ?? stopReason;
  }
  if (kind === "test" && stopReason === "max_tokens") {
    return { text: text || "OK", modelUsed: model, elapsedMs: Date.now() - startedAt };
  }
  if (!text.trim()) {
    const err = new AiError(`Claude không trả nội dung (model ${model}).`);
    err.kind = "empty"; err.retryable = true; err.model = model; throw err;
  }
  return { text, modelUsed: model, elapsedMs: Date.now() - startedAt };
}

async function providerComplete(provider, prompt, jsonSchema, images, aiOpts = {}) {
  let lastProblem = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const fullPrompt = attempt === 0 ? prompt
      : `${prompt}\n\nLƯU Ý: lần trả lời trước không đúng định dạng (${lastProblem}). Chỉ trả về MỘT object JSON hợp lệ đúng cấu trúc yêu cầu, không kèm giải thích, không bọc trong code fence.\nJSON Schema bắt buộc:\n${JSON.stringify(jsonSchema)}`;
    let text;
    let modelUsed = "";
    try {
      const opts = { jsonSchema: attempt === 0 ? jsonSchema : null, images };
      const light = settings.speedPriority
        && (provider === "gemini" || LIGHT_KINDS.has(aiOpts.kind ?? ""));
      if (provider === "gemini") {
        const out = await geminiComplete(fullPrompt, {
          ...opts, kind: aiOpts.kind ?? "", count: aiOpts.count,
          model: light || aiOpts._forceLite ? GEMINI_LITE_MODEL : settings.geminiModel,
          thinkingLevel: attempt === 0 ? (aiOpts.thinkingLevel ?? "low") : "low",
          maxOutputTokens: aiOpts.maxOutputTokens ?? geminiMaxOutputTokens(aiOpts.kind, aiOpts.count),
          stream: true, onRateLimit: aiOpts.onRateLimit,
        });
        text = out.text; modelUsed = out.modelUsed;
      } else if (provider === "claude") {
        const cfg = settings.providers.claude;
        const model = light ? OPENAI_PROVIDERS.claude.fastModel : cfg.model;
        const out = await anthropicComplete(fullPrompt, {
          jsonSchema: opts.jsonSchema, images, model, apiKey: cfg.apiKey,
          maxOutputTokens: aiOpts.maxOutputTokens ?? geminiMaxOutputTokens(aiOpts.kind, aiOpts.count),
          kind: aiOpts.kind ?? "", onRateLimit: aiOpts.onRateLimit,
        });
        text = out.text; modelUsed = out.modelUsed;
      } else if (provider === "builtin") {
        text = await ollamaRawText(fullPrompt, opts);
        modelUsed = settings.ollamaModel;
      } else {
        if (images.length) {
          const err = new AiError(`${providerLabelText(provider)} chưa hỗ trợ đọc ảnh trong app; OCR cần Gemini hoặc Ollama.`);
          err.kind = "unsupported"; throw err;
        }
        const cfg = settings.providers[provider];
        const preset = OPENAI_PROVIDERS[provider];
        const model = light && preset.fastModel ? preset.fastModel : cfg.model;
        const out = await openAiComplete(provider, fullPrompt, {
          jsonSchema: opts.jsonSchema, model, apiKey: cfg.apiKey,
          maxOutputTokens: aiOpts.maxOutputTokens ?? geminiMaxOutputTokens(aiOpts.kind, aiOpts.count),
          kind: aiOpts.kind ?? "", onRateLimit: aiOpts.onRateLimit,
        });
        text = out.text; modelUsed = out.modelUsed;
      }
    } catch (e) {
      if (attempt === 0 && e?.httpStatus === 400 && jsonSchema && !e.message.includes("API key")) {
        lastProblem = "API từ chối JSON schema";
        continue;
      }
      // Gemini Flash hết quota: chuyển Flash-Lite ngay, không retry model cũ.
      if (provider === "gemini" && e?.kind === "rate_limit"
        && settings.geminiModel !== GEMINI_LITE_MODEL && !aiOpts._liteTried) {
        setAiProgress({ phase: "Gemini Flash hết quota, đã chuyển Flash-Lite…" });
        const out = await providerComplete(provider, prompt, jsonSchema, images,
          { ...aiOpts, _liteTried: true, _forceLite: true });
        return { ...out, note: "Gemini Flash hết quota hôm nay, đã chuyển Flash-Lite" };
      }
      throw e;
    }
    const stripped = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    try {
      const parsed = JSON.parse(stripped);
      const problem = validateShape(parsed, jsonSchema);
      if (problem) throw new Error(problem);
      return { data: parsed, modelUsed };
    } catch (e) {
      lastProblem = e.message.slice(0, 200);
      if (attempt === 1) {
        throw new AiError(`${providerLabelText(provider)} trả JSON không đúng cấu trúc sau 2 lần thử. Thử lại, giảm số lượng, hoặc đổi model/provider.`);
      }
    }
  }
  throw new AiError("AI không trả được nội dung hợp lệ. Thử lại sau.");
}

const providerLabelOf = (provider, modelUsed = "") =>
  `${providerLabelText(provider)} · ${modelUsed || providerModelOf(provider)}`;

async function aiComplete(prompt, jsonSchema, images = [], aiOpts = {}) {
  aiInFlight++;
  try { return await aiCompleteInner(prompt, jsonSchema, images, aiOpts); }
  finally {
    aiInFlight--;
    if (aiInFlight <= 0) { aiInFlight = 0; setAiProgress({ active: false, phase: "", doneChunks: 0, totalChunks: 0 }); }
  }
}
async function aiCompleteInner(prompt, jsonSchema, images = [], aiOpts = {}) {
  const primary = settings.provider;
  if (!providerConfigured(primary)) {
    throw new Error(`Đang chọn ${providerLabelText(primary)} nhưng chưa cấu hình đủ (key/model). Vào Cài đặt AI nhập key, hoặc chọn provider khác.`);
  }
  const chain = settings.fallback
    ? [primary, ...settings.fallbackOrder.filter((id) => id !== primary && providerConfigured(id))]
    : [primary];
  const reasons = [];
  for (let i = 0; i < chain.length; i++) {
    const provider = chain[i];
    try {
      const out = await providerComplete(provider, prompt, jsonSchema, images, aiOpts);
      return { data: out.data, modelUsed: out.modelUsed, providerUsed: provider,
        label: providerLabelOf(provider, out.modelUsed),
        fellBack: i > 0 || Boolean(out.note),
        fallbackReason: [out.note, ...reasons].filter(Boolean).join(" | ") };
    } catch (e) {
      reasons.push(`${providerLabelText(provider)}: ${e?.message ?? String(e)}`);
      if (i === chain.length - 1) {
        throw new Error(chain.length > 1
          ? `Tất cả provider đã cấu hình đều lỗi — ${reasons.join(" | ")}`
          : reasons[0]);
      }
      setAiProgress({ phase: `${providerLabelText(provider)} lỗi, chuyển ${providerLabelText(chain[i + 1])}…` });
    }
  }
  throw new Error("AI không trả được nội dung.");
}
const fallbackNote = (r) => (r.fellBack
  ? (r.fallbackReason.includes("hết quota")
    ? ` ${r.fallbackReason} (${r.label}).`
    : ` Đã chuyển dự phòng sang ${r.label} (${r.fallbackReason.replace(/ App sẽ chuyển provider dự phòng nếu có\.?/g, "")})`)
  : "");

/* ---------------- trích xuất tài liệu ---------------- */

const cleanText = (t) => t.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const parseJson = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };

function xmlText(xml, paraTag) {
  const decoded = xml
    .replace(paraTag, "\n").replace(/<a:br[^>]*>/g, "\n").replace(/<w:tab[^>]*>/g, "\t")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  return cleanText(decoded);
}

/* ---- PPT cũ (PowerPoint 97-2003): OLE/CFB + record MS-PPT, tự parse ----
   Không thêm dependency. Mọi vòng lặp/chuỗi sector đều có giới hạn và
   kiểm tra biên để file hỏng/độc không làm treo hay crash server. */
function extractPptSlides(bytes, withImages = true) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const u16 = (o) => dv.getUint16(o, true);
  const u32 = (o) => dv.getUint32(o, true);
  const SIG = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  if (buf.length < 512 || SIG.some((b, i) => buf[i] !== b)) {
    throw new Error("File .ppt không đúng định dạng PowerPoint cũ (OLE) hoặc đã hỏng. Nếu file thực chất là .pptx, hãy đổi đuôi thành .pptx rồi upload lại.");
  }
  const sectorShift = u16(30), miniShift = u16(32);
  if (![9, 12].includes(sectorShift) || miniShift !== 6) throw new Error("File .ppt có cấu trúc OLE không hợp lệ.");
  const sectorSize = 1 << sectorShift, miniSize = 1 << miniShift;
  const miniCutoff = u32(56) || 4096;
  const sectorCount = Math.floor((buf.length - 512) / sectorSize);
  const sectorAt = (id) => {
    if (!Number.isInteger(id) || id < 0 || id >= sectorCount) throw new Error("File .ppt hỏng: tham chiếu sector ngoài phạm vi.");
    const start = 512 + id * sectorSize;
    return buf.subarray(start, start + sectorSize);
  };
  // DIFAT -> danh sách sector FAT (gồm chuỗi DIFAT phụ)
  const fatSectorIds = [];
  for (let i = 0; i < 109; i++) { const id = u32(76 + i * 4); if (id < 0xfffffffa) fatSectorIds.push(id); }
  let difatId = u32(68);
  const seenDifat = new Set();
  while (difatId < 0xfffffffa && !seenDifat.has(difatId) && seenDifat.size <= sectorCount) {
    seenDifat.add(difatId);
    const sec = sectorAt(difatId), per = sectorSize / 4 - 1;
    for (let i = 0; i < per; i++) { const id = dv.getUint32(sec.byteOffset - buf.byteOffset + i * 4, true); if (id < 0xfffffffa) fatSectorIds.push(id); }
    difatId = dv.getUint32(sec.byteOffset - buf.byteOffset + per * 4, true);
  }
  if (!fatSectorIds.length || fatSectorIds.length > sectorCount) throw new Error("File .ppt hỏng: không đọc được bảng FAT.");
  const fat = [];
  for (const id of fatSectorIds) {
    const sec = sectorAt(id), base = sec.byteOffset - buf.byteOffset;
    for (let i = 0; i < sectorSize / 4; i++) fat.push(dv.getUint32(base + i * 4, true));
  }
  const chainBytes = (startId, table, unitSize, source) => {
    const chunks = [], seen = new Set();
    let id = startId;
    while (id < 0xfffffffa) {
      if (seen.has(id) || id >= table.length) throw new Error("File .ppt hỏng: chuỗi sector bị vòng lặp hoặc ngoài phạm vi.");
      seen.add(id);
      chunks.push(source(id));
      if (chunks.length > table.length + 1) throw new Error("File .ppt hỏng: chuỗi sector quá dài.");
      id = table[id];
    }
    const out = new Uint8Array(chunks.length * unitSize);
    chunks.forEach((c, i) => out.set(c.subarray(0, unitSize), i * unitSize));
    return out;
  };
  const regularChain = (startId) => chainBytes(startId, fat, sectorSize, sectorAt);
  // Thư mục (directory)
  const dirBytes = regularChain(u32(48));
  const entries = [];
  for (let o = 0; o + 128 <= dirBytes.length && entries.length < 4096; o += 128) {
    const nameLen = dirBytes[o + 64] | (dirBytes[o + 65] << 8);
    if (nameLen < 2 || nameLen > 64) continue;
    const name = new TextDecoder("utf-16le").decode(dirBytes.subarray(o, o + nameLen - 2));
    const sizeLo = new DataView(dirBytes.buffer, dirBytes.byteOffset + o).getUint32(120, true);
    const sizeHi = new DataView(dirBytes.buffer, dirBytes.byteOffset + o).getUint32(124, true);
    entries.push({
      name, type: dirBytes[o + 66],
      start: new DataView(dirBytes.buffer, dirBytes.byteOffset + o).getUint32(116, true),
      size: sizeHi * 0x100000000 + sizeLo,
    });
  }
  const root = entries.find((e) => e.type === 5);
  const findStream = (n) => entries.find((e) => e.type === 2 && e.name.toLowerCase() === n.toLowerCase());
  let miniFat = null, miniStream = null;
  const readStream = (entry) => {
    if (!entry) return null;
    if (entry.size > 64 * 1024 * 1024) throw new Error("File .ppt hỏng: stream khai báo kích thước quá lớn.");
    let data;
    if (entry.size < miniCutoff && root && entry !== root) {
      if (!miniFat) {
        const mf = u32(60) < 0xfffffffa ? regularChain(u32(60)) : new Uint8Array(0);
        miniFat = [];
        const mdv = new DataView(mf.buffer, mf.byteOffset, mf.byteLength);
        for (let i = 0; i + 4 <= mf.length; i += 4) miniFat.push(mdv.getUint32(i, true));
        miniStream = regularChain(root.start);
      }
      data = chainBytes(entry.start, miniFat, miniSize, (id) => {
        const s = id * miniSize;
        if (s + miniSize > miniStream.length) throw new Error("File .ppt hỏng: mini sector ngoài phạm vi.");
        return miniStream.subarray(s, s + miniSize);
      });
    } else {
      data = regularChain(entry.start);
    }
    if (data.length < entry.size) throw new Error("File .ppt hỏng: stream bị cắt ngắn.");
    return data.subarray(0, entry.size);
  };
  const docStream = readStream(findStream("PowerPoint Document"));
  if (!docStream) {
    if (findStream("EncryptedSummary")) throw new Error("File .ppt được đặt mật khẩu/mã hóa nên không trích xuất được. Hãy mở file, bỏ mật khẩu hoặc lưu lại thành .pptx rồi upload.");
    throw new Error("File .ppt không chứa stream PowerPoint Document (file hỏng hoặc không phải bản trình chiếu).");
  }
  const currentUser = readStream(findStream("Current User"));
  let pictures = null;
  if (withImages) { try { pictures = readStream(findStream("Pictures")); } catch { pictures = null; } }

  /* Record MS-PPT: header 8 byte (ver/instance, type, length). */
  const RT = { document: 1000, slide: 1006, notes: 1008, slidePersist: 1011, mainMaster: 1016,
    textChars: 4000, textBytes: 4008, slideListWithText: 4080, userEdit: 4085, persistDir: 6002,
    fbse: 0xf007, fopt: 0xf00b, fopt2: 0xf121 };
  const sdv = new DataView(docStream.buffer, docStream.byteOffset, docStream.byteLength);
  let recordCount = 0;
  const cleanAtom = (t) => cleanText(t.replace(/\0/g, "").replace(/[\r\v\f]/g, "\n")
    .replace(/[\x01-\x08\x0e-\x1f\x7f]/g, ""));
  const decodeAtom = (type, start, len) => {
    const raw = docStream.subarray(start, start + len);
    if (type === RT.textChars) return cleanAtom(new TextDecoder("utf-16le").decode(raw.subarray(0, raw.length - (raw.length % 2))));
    try { return cleanAtom(new TextDecoder("windows-1258").decode(raw)); }
    catch { return cleanAtom(new TextDecoder("windows-1252").decode(raw)); }
  };
  // Duyệt record trong [start,end); visitor trả "skip" để không đi vào container.
  const walk = (start, end, depth, visitor) => {
    if (depth > 32) return;
    let o = start;
    while (o + 8 <= end) {
      if (++recordCount > 300000) throw new Error("File .ppt có quá nhiều record, không xử lý được.");
      const verInst = sdv.getUint16(o, true), type = sdv.getUint16(o + 2, true);
      const len = sdv.getUint32(o + 4, true);
      const payload = o + 8, next = payload + len;
      if (next > end || next < payload) throw new Error("File .ppt hỏng: cấu trúc record không hợp lệ.");
      const rec = { offset: o, ver: verInst & 0x0f, instance: verInst >> 4, type, payload, len, end: next };
      const action = visitor(rec);
      if (action !== "skip" && rec.ver === 0x0f && len >= 8) walk(payload, next, depth + 1, visitor);
      o = next;
    }
  };
  const collectText = (start, end) => {
    const parts = [];
    let chars = 0;
    walk(start, end, 0, (rec) => {
      if (rec.type === RT.notes || rec.type === RT.mainMaster) return "skip";
      if ((rec.type === RT.textChars || rec.type === RT.textBytes) && rec.len > 0 && chars < 2000000) {
        const t = decodeAtom(rec.type, rec.payload, rec.len);
        if (t && parts[parts.length - 1] !== t) { parts.push(t); chars += t.length; }
        return "skip";
      }
      return undefined;
    });
    return cleanText(parts.join("\n"));
  };
  // Ảnh trong slide: shape picture tham chiếu blip qua property 0x104 (pib,
  // đánh số 1-based theo thứ tự FBSE trong BStore); dữ liệu ảnh nằm ở
  // stream Pictures tại foDelay, hoặc nhúng ngay trong FBSE.
  const collectBlipIds = (start, end) => {
    if (!withImages) return [];
    const ids = [];
    walk(start, end, 0, (rec) => {
      if ((rec.type === RT.fopt || rec.type === RT.fopt2) && rec.instance > 0 && rec.instance <= 4096) {
        for (let i = 0; i < rec.instance; i++) {
          const o = rec.payload + i * 6;
          if (o + 6 > rec.end) break;
          const propId = sdv.getUint16(o, true);
          if ((propId & 0x3fff) === 0x104 && (propId & 0x4000)) {
            const id = sdv.getUint32(o + 2, true);
            if (id >= 1 && id <= 10000 && !ids.includes(id)) ids.push(id);
          }
        }
        return "skip";
      }
      return undefined;
    });
    return ids.slice(0, 24);
  };
  const decodeBlips = () => {
    if (!withImages) return [];
    const entries = [];
    walk(0, docStream.length, 0, (rec) => {
      if (rec.type === RT.fbse && rec.len >= 36 && entries.length < 2000) {
        entries.push({
          size: sdv.getUint32(rec.payload + 20, true),
          foDelay: sdv.getUint32(rec.payload + 28, true),
          nameLen: docStream[rec.payload + 33] ?? 0,
          payload: rec.payload, end: rec.end,
        });
        return "skip";
      }
      return undefined;
    });
    return entries.map((e) => {
      // Ưu tiên stream Pictures tại foDelay (record OfficeArtBlip).
      if (pictures && e.foDelay + 8 <= pictures.length) {
        const pdv = new DataView(pictures.buffer, pictures.byteOffset, pictures.byteLength);
        const type = pdv.getUint16(e.foDelay + 2, true);
        const len = pdv.getUint32(e.foDelay + 4, true);
        if (type >= 0xf018 && type <= 0xf02a && len > 17 && e.foDelay + 8 + len <= pictures.length) {
          return pictures.subarray(e.foDelay + 8, e.foDelay + 8 + len);
        }
      }
      // Blip nhúng trong FBSE: sau header 36 byte + tên (UTF-16) là record blip.
      const embedded = e.payload + 36 + e.nameLen * 2;
      if (embedded + 8 <= e.end) {
        const type = sdv.getUint16(embedded + 2, true);
        const len = sdv.getUint32(embedded + 4, true);
        if (type >= 0xf018 && type <= 0xf02a && len > 17 && embedded + 8 + len <= e.end) {
          return docStream.subarray(embedded + 8, embedded + 8 + len);
        }
      }
      return null;
    });
  };
  // Slide theo thứ tự xuất hiện trong stream + danh sách outline (SlideListWithText)
  const fileSlides = [], outline = [];
  walk(0, docStream.length, 0, (rec) => {
    if (rec.type === RT.slide && rec.ver === 0x0f) {
      if (fileSlides.length < 2000) fileSlides.push({ offset: rec.offset, text: collectText(rec.payload, rec.end), blipIds: collectBlipIds(rec.payload, rec.end) });
      return "skip";
    }
    if (rec.type === RT.slideListWithText && rec.ver === 0x0f && (rec.instance === 0 || !outline.length)) {
      const groups = [];
      walk(rec.payload, rec.end, 0, (r) => {
        if (r.type === RT.slidePersist && r.len >= 4) groups.push({ persistId: sdv.getUint32(r.payload, true), parts: [] });
        else if ((r.type === RT.textChars || r.type === RT.textBytes) && groups.length && r.len > 0) {
          const t = decodeAtom(r.type, r.payload, r.len);
          if (t) groups[groups.length - 1].parts.push(t);
        }
        return r.ver === 0x0f ? undefined : "skip";
      });
      if (groups.length && (rec.instance === 0 || !outline.length)) {
        outline.length = 0;
        outline.push(...groups.map((g) => ({ persistId: g.persistId, text: cleanText(g.parts.join("\n")) })));
      }
      return "skip";
    }
    if (rec.type === RT.notes || rec.type === RT.mainMaster) return "skip";
    return undefined;
  });
  // Thứ tự trình chiếu thật: outline persistId -> offset qua PersistDirectory
  if (outline.length && fileSlides.length) {
    try {
      const persistOffsets = new Map();
      let editOffset = currentUser && currentUser.length >= 12
        ? new DataView(currentUser.buffer, currentUser.byteOffset).getUint32(8, true) : 0xffffffff;
      const seenEdits = new Set();
      while (editOffset < docStream.length - 8 && !seenEdits.has(editOffset) && seenEdits.size < 100) {
        seenEdits.add(editOffset);
        if (sdv.getUint16(editOffset + 2, true) !== RT.userEdit) break;
        const p = editOffset + 8, len = sdv.getUint32(editOffset + 4, true);
        if (len < 20 || p + len > docStream.length) break;
        const prevEdit = sdv.getUint32(p + 8, true), dirOffset = sdv.getUint32(p + 12, true);
        if (dirOffset < docStream.length - 8 && sdv.getUint16(dirOffset + 2, true) === RT.persistDir) {
          const dp = dirOffset + 8, dend = Math.min(dp + sdv.getUint32(dirOffset + 4, true), docStream.length);
          let o = dp;
          while (o + 4 <= dend) {
            const v = sdv.getUint32(o, true); o += 4;
            const firstId = v & 0xfffff, count = v >>> 20;
            if (count > 100000 || o + count * 4 > dend) break;
            for (let i = 0; i < count; i++, o += 4) {
              if (!persistOffsets.has(firstId + i)) persistOffsets.set(firstId + i, sdv.getUint32(o, true));
            }
          }
        }
        editOffset = prevEdit;
      }
      const byOffset = new Map(fileSlides.map((s) => [s.offset, s]));
      const ordered = outline.map((g) => byOffset.get(persistOffsets.get(g.persistId)));
      if (ordered.filter((t) => t !== undefined).length >= Math.ceil(outline.length / 2)) {
        return finishSlides(ordered.map((sl, i) => sl ?? { text: outline[i].text, blipIds: [] }));
      }
    } catch { /* thứ tự file vẫn dùng được */ }
  }
  if (fileSlides.length) return finishSlides(fileSlides);
  if (outline.length) return finishSlides(outline.map((g) => ({ text: g.text, blipIds: [] })));
  const all = collectText(0, docStream.length);
  return all ? [{ text: all, images: [] }] : [];
  function finishSlides(slides) {
    const blips = withImages && slides.some((sl) => sl.blipIds?.length) ? decodeBlips() : [];
    return slides.map((sl) => ({
      text: sl.text,
      images: (sl.blipIds ?? []).map((id) => blips[id - 1]).filter(Boolean),
    }));
  }
}

const extractPptPages = (bytes) => extractPptSlides(bytes, false).map((s) => s.text);

/* ---- Xem slide PPT/PPTX trong tab File gốc ----
   Trích lại từ file gốc đã lưu (file cũ upload trước bản này vẫn xem được),
   cache theo material để mở lại không phải parse lại. Ảnh trả base64 có
   giới hạn số lượng/kích thước; không lộ đường dẫn file trên máy. */
const SLIDE_PREVIEW_LIMITS = { slides: 500, textChars: 20000, imagesPerSlide: 4,
  imageBytes: 1536 * 1024, totalImageBytes: 6 * 1024 * 1024 };

function sniffImageMime(bytes) {
  if (!bytes || bytes.length < 12) return null;
  const b = bytes;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "image/gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
    && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b[0] === 0x42 && b[1] === 0x4d) return "image/bmp";
  return null;
}
// Dữ liệu blip PPT có header uid/tag trước dữ liệu ảnh thật: tìm chữ ký ảnh
// trong 64 byte đầu rồi cắt từ đó. PPTX media đã là file ảnh nguyên vẹn.
function imageBytesFromBlip(raw) {
  if (!raw) return null;
  if (sniffImageMime(raw)) return raw;
  const head = Math.min(raw.length - 12, 64);
  for (let i = 1; i <= head; i++) {
    if (sniffImageMime(raw.subarray(i))) return raw.subarray(i);
  }
  return null;
}

function parseRels(xml) {
  const map = new Map();
  for (const tag of xml.match(/<Relationship\b[^>]*>/g) ?? []) {
    const id = tag.match(/\bId="([^"]+)"/)?.[1];
    const target = tag.match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) map.set(id, target.replace(/&amp;/g, "&"));
  }
  return map;
}
function resolveZipTarget(baseDir, target) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return null; // link ngoài: bỏ qua
  const parts = (target.startsWith("/") ? target.slice(1) : `${baseDir}/${target}`).split("/");
  const out = [];
  for (const part of parts) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return out.join("/");
}

function extractPptxSlides(bytes) {
  const zip = unzipSync(bytes, { filter: (f) => f.originalSize <= 20 * 1024 * 1024 && (
    /^ppt\/slides\/slide\d+\.xml$/.test(f.name)
    || /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/.test(f.name)
    || f.name === "ppt/presentation.xml" || f.name === "ppt/_rels/presentation.xml.rels"
    || (/^ppt\/media\/[^/]+\.(png|jpe?g|gif|webp|bmp)$/i.test(f.name)
      && f.originalSize <= SLIDE_PREVIEW_LIMITS.imageBytes)
  ) });
  const slideNames = Object.keys(zip).filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k));
  if (!slideNames.length) throw new Error("Không tìm thấy slide nào trong file PPTX");
  // Thứ tự trình chiếu thật từ presentation.xml, không phải số tên file.
  let ordered = [];
  if (zip["ppt/presentation.xml"] && zip["ppt/_rels/presentation.xml.rels"]) {
    const rels = parseRels(strFromU8(zip["ppt/_rels/presentation.xml.rels"]));
    const pres = strFromU8(zip["ppt/presentation.xml"]);
    ordered = [...pres.matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)]
      .map((m) => resolveZipTarget("ppt", rels.get(m[1]) ?? ""))
      .filter((name) => name && zip[name]);
  }
  if (ordered.length !== slideNames.length) {
    ordered = slideNames.sort((a, b) =>
      Number(a.match(/\d+/)?.[0] ?? 0) - Number(b.match(/\d+/)?.[0] ?? 0));
  }
  return ordered.map((name) => {
    const xml = strFromU8(zip[name]);
    const text = xmlText(xml, /<a:p[ >]/g);
    const relName = name.replace("ppt/slides/", "ppt/slides/_rels/") + ".rels";
    const rels = zip[relName] ? parseRels(strFromU8(zip[relName])) : new Map();
    const images = [];
    const seen = new Set();
    for (const m of xml.matchAll(/<a:blip\b[^>]*\br:embed="([^"]+)"/g)) {
      const target = resolveZipTarget("ppt/slides", rels.get(m[1]) ?? "");
      if (target && zip[target] && !seen.has(target)) { seen.add(target); images.push(zip[target]); }
    }
    return { text, images };
  });
}

const slidePreviewCache = new Map(); // key -> { result, bytesEstimate }
function buildSlidePreview(m) {
  const cacheKey = `${m.id}:${m.blobKey ?? ""}:${m.size ?? 0}`;
  const hit = slidePreviewCache.get(cacheKey);
  if (hit) { slidePreviewCache.delete(cacheKey); slidePreviewCache.set(cacheKey, hit); return hit.result; }
  const pages = parseJson(m.pagesJson, []);
  let rawSlides = null, warning = "";
  if (m.blobKey && !/[\\/]/.test(m.blobKey)) {
    const filePath = join(FILES_DIR, m.blobKey);
    if (existsSync(filePath)) {
      const size = statSync(filePath).size;
      if (size > 32 * 1024 * 1024) throw new Error("File gốc quá lớn để xem trước slide. Hãy tải file gốc về mở bằng PowerPoint.");
      const bytes = new Uint8Array(readFileSync(filePath));
      try {
        rawSlides = m.kind === "pptx" ? extractPptxSlides(bytes) : extractPptSlides(bytes, true);
      } catch (e) {
        if (!pages.length) {
          throw new Error(`Không xem được slide: ${String(e?.message ?? e).replace(/\.+$/, "")}. Hãy tải file gốc về kiểm tra, hoặc upload lại file.`);
        }
        warning = "Không đọc lại được ảnh/định dạng từ file gốc nên chỉ hiển thị text đã trích xuất.";
      }
    }
  }
  if (!rawSlides) {
    if (!pages.length) {
      throw new Error(m.extractError
        ? `Không xem được slide: ${m.extractError}`
        : "Không còn file gốc và chưa có text trích xuất để xem slide. Hãy upload lại file.");
    }
    rawSlides = pages.map((text) => ({ text, images: [] }));
    if (!warning) warning = "Chỉ hiển thị text đã trích xuất (không còn file gốc để lấy ảnh slide).";
  }
  const L = SLIDE_PREVIEW_LIMITS;
  let totalImageBytes = 0, omittedImages = 0;
  const slides = rawSlides.slice(0, L.slides).map((sl) => {
    const images = [];
    for (const raw of sl.images ?? []) {
      const data = imageBytesFromBlip(raw);
      const mime = data ? sniffImageMime(data) : null;
      if (!mime || data.length > L.imageBytes || images.length >= L.imagesPerSlide
        || totalImageBytes + data.length > L.totalImageBytes) { omittedImages++; continue; }
      totalImageBytes += data.length;
      images.push({ mime, dataBase64: Buffer.from(data).toString("base64") });
    }
    return { text: String(sl.text ?? "").slice(0, L.textChars), images };
  });
  const result = { kind: m.kind, name: m.name, slides, totalSlides: rawSlides.length,
    truncatedSlides: rawSlides.length > slides.length, omittedImages, warning };
  const bytesEstimate = totalImageBytes * 1.4 + slides.reduce((n, sl) => n + sl.text.length * 2, 0);
  slidePreviewCache.set(cacheKey, { result, bytesEstimate });
  let cacheBytes = [...slidePreviewCache.values()].reduce((n, e) => n + e.bytesEstimate, 0);
  while (slidePreviewCache.size > 4 || cacheBytes > 24 * 1024 * 1024) {
    const oldest = slidePreviewCache.keys().next().value;
    if (oldest === cacheKey && slidePreviewCache.size === 1) break;
    cacheBytes -= slidePreviewCache.get(oldest).bytesEstimate;
    slidePreviewCache.delete(oldest);
  }
  return result;
}


/* ---- Render slide GỐC thành ảnh PNG ----
   Ưu tiên Microsoft PowerPoint (COM qua PowerShell, chỉ Windows) vì đúng
   bố cục/màu/font nhất; không có thì dùng LibreOffice (soffice) headless
   xuất PNG từng slide. Ảnh cache theo hash nội dung file trong thư mục dữ
   liệu của app; file đã upload từ bản cũ render khi mở. Máy không có cả
   hai bộ render thì client hiện bản dựng lại kèm ghi chú rõ ràng. Không
   gửi file đi dịch vụ online, không tải bộ render vài trăm MB âm thầm. */
const SLIDE_RENDER_DIR = join(DATA_DIR, "slide-renders");
mkdirSync(SLIDE_RENDER_DIR, { recursive: true });
const SLIDE_RENDER_LIMITS = { slides: 200, width: 1600, perSlideTimeoutMs: 90_000,
  totalTimeoutMs: 15 * 60_000, cacheBytes: 600 * 1024 * 1024, fileBytes: 64 * 1024 * 1024 };
const slideRenderJobs = new Map(); // hash -> { status, done, total, engine, error, startedAt }

function runProcess(cmd, args, { timeoutMs = 60_000, env = {}, onStdout = null } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, { env: { ...process.env, ...env }, windowsHide: true });
    } catch (e) {
      resolve({ code: -1, stdout: "", stderr: String(e?.message ?? e), timedOut: false });
      return;
    }
    let stdout = "", stderr = "", timedOut = false, settled = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === "win32" && child.pid) {
          spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
        } else child.kill("SIGKILL");
      } catch { /* tiến trình có thể đã thoát */ }
    }, timeoutMs);
    child.stdout?.on("data", (d) => {
      const text = d.toString();
      stdout = (stdout + text).slice(-200_000);
      if (onStdout) { try { onStdout(text); } catch { /* bỏ qua */ } }
    });
    child.stderr?.on("data", (d) => { stderr = (stderr + d.toString()).slice(-200_000); });
    child.on("error", (e) => {
      if (settled) return; settled = true; clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: stderr || String(e?.message ?? e), timedOut });
    });
    child.on("close", (code) => {
      if (settled) return; settled = true; clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr, timedOut });
    });
  });
}

function findOnPath(names) {
  const dirs = String(process.env.PATH ?? "").split(delimiter).filter(Boolean);
  const exts = process.platform === "win32" ? ["", ".exe", ".cmd", ".bat"] : [""];
  for (const dir of dirs) {
    for (const name of names) {
      for (const ext of exts) {
        const candidate = join(dir, name + ext);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return null;
}

function libreOfficePath() {
  if (process.env.STUDYAPP_SOFFICE && existsSync(process.env.STUDYAPP_SOFFICE)) {
    return process.env.STUDYAPP_SOFFICE;
  }
  if (process.env.STUDYAPP_SOFFICE === "off") return null;
  if (process.platform === "win32") {
    const roots = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"],
      process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs")].filter(Boolean);
    for (const root of roots) {
      const candidate = join(root, "LibreOffice", "program", "soffice.exe");
      if (existsSync(candidate)) return candidate;
    }
  }
  return findOnPath(["soffice", "libreoffice"]);
}

let powerPointDetectCache = null;
async function powerPointAvailable() {
  if (process.platform !== "win32" || process.env.STUDYAPP_POWERPOINT === "off") return false;
  if (powerPointDetectCache) return powerPointDetectCache;
  powerPointDetectCache = (async () => {
    const roots = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean);
    for (const root of roots) {
      for (const ver of ["Office16", "Office15", "Office14"]) {
        if (existsSync(join(root, "Microsoft Office", "root", ver, "POWERPNT.EXE"))
          || existsSync(join(root, "Microsoft Office", ver, "POWERPNT.EXE"))) return true;
      }
    }
    const reg = await runProcess("reg", ["query", "HKCR\\PowerPoint.Application\\CLSID", "/ve"],
      { timeoutMs: 10_000 });
    return reg.code === 0 && /\{[0-9A-Fa-f-]{36}\}/.test(reg.stdout);
  })();
  return powerPointDetectCache;
}

function pngSize(filePath) {
  try {
    const head = Buffer.alloc(33);
    const fd = openSync(filePath, "r");
    try { readSync(fd, head, 0, 33, 0); } finally { closeSync(fd); }
    if (head.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return null;
    return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
  } catch { return null; }
}

function slideRenderMeta(hash) {
  const dir = join(SLIDE_RENDER_DIR, hash);
  try {
    const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
    if (!meta || !Number.isInteger(meta.renderedSlides) || meta.renderedSlides < 1) return null;
    for (let i = 1; i <= meta.renderedSlides; i++) {
      if (!existsSync(join(dir, `slide-${String(i).padStart(3, "0")}.png`))) return null;
    }
    return meta;
  } catch { return null; }
}

function slideRenderReady(hash, meta, name) {
  return { status: "ready", engine: meta.engine, name,
    totalSlides: meta.totalSlides, renderedSlides: meta.renderedSlides,
    truncated: meta.renderedSlides < meta.totalSlides,
    width: meta.width, height: meta.height,
    images: Array.from({ length: meta.renderedSlides },
      (_, i) => `/slide-renders/${hash}/slide-${String(i + 1).padStart(3, "0")}.png`) };
}

function pruneSlideRenderCache(keepHash) {
  try {
    const entries = readdirSync(SLIDE_RENDER_DIR, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith(".tmp-"))
      .map((e) => {
        const dir = join(SLIDE_RENDER_DIR, e.name);
        let bytes = 0;
        for (const f of readdirSync(dir)) {
          try { bytes += statSync(join(dir, f)).size; } catch { /* bỏ qua */ }
        }
        return { name: e.name, dir, bytes, mtime: statSync(dir).mtimeMs };
      })
      .sort((a, b) => a.mtime - b.mtime);
    let total = entries.reduce((n, e) => n + e.bytes, 0);
    for (const entry of entries) {
      if (total <= SLIDE_RENDER_LIMITS.cacheBytes) break;
      if (entry.name === keepHash) continue;
      rmSync(entry.dir, { recursive: true, force: true });
      total -= entry.bytes;
    }
  } catch { /* dọn cache lỗi không được làm hỏng render */ }
}

const POWERPOINT_RENDER_PS1 = [
  "param([string]$InputPath, [string]$OutDir, [int]$Width, [int]$MaxSlides)",
  "$ErrorActionPreference = 'Stop'",
  "$pp = $null; $pres = $null",
  "try {",
  "  $pp = New-Object -ComObject PowerPoint.Application",
  "  try { $pp.Visible = $false } catch {}",
  "  try { $pp.DisplayAlerts = 1 } catch {}",
  "  $pres = $pp.Presentations.Open($InputPath, $true, $false, $false)",
  "  $count = [Math]::Min($pres.Slides.Count, $MaxSlides)",
  "  $height = [int][Math]::Round($Width * $pres.PageSetup.SlideHeight / $pres.PageSetup.SlideWidth)",
  "  Write-Output (\"TOTAL \" + $pres.Slides.Count + \" \" + $Width + \" \" + $height)",
  "  for ($i = 1; $i -le $count; $i++) {",
  "    $out = Join-Path $OutDir (\"slide-{0:d3}.png\" -f $i)",
  "    $pres.Slides.Item($i).Export($out, 'PNG', $Width, $height)",
  "    Write-Output (\"DONE \" + $i)",
  "  }",
  "} finally {",
  "  if ($pres) { try { $pres.Close() } catch {} }",
  "  if ($pp) { try { if ($pp.Presentations.Count -eq 0) { $pp.Quit() } } catch {} }",
  "  if ($pres) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($pres) }",
  "  if ($pp) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($pp) }",
  "}",
].join("\r\n");

async function renderSlidesWithPowerPoint(job, inputPath, tmpDir, totalEstimate) {
  const scriptPath = join(tmpDir, "render-slides.ps1");
  writeFileSync(scriptPath, POWERPOINT_RENDER_PS1, "utf8");
  let total = totalEstimate, width = SLIDE_RENDER_LIMITS.width, height = 0;
  const result = await runProcess("powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath,
      "-InputPath", inputPath, "-OutDir", tmpDir,
      "-Width", String(SLIDE_RENDER_LIMITS.width),
      "-MaxSlides", String(SLIDE_RENDER_LIMITS.slides)],
    { timeoutMs: SLIDE_RENDER_LIMITS.totalTimeoutMs,
      onStdout: (text) => {
        for (const line of text.split(/\r?\n/)) {
          const done = line.match(/^DONE (\d+)/);
          if (done) job.done = Number(done[1]);
          const head = line.match(/^TOTAL (\d+) (\d+) (\d+)/);
          if (head) { total = Number(head[1]); width = Number(head[2]); height = Number(head[3]); job.total = Math.min(total, SLIDE_RENDER_LIMITS.slides); }
        }
      } });
  if (result.timedOut) throw new Error("PowerPoint render quá lâu nên đã dừng. Hãy thử lại hoặc tải file gốc về mở.");
  if (result.code !== 0) {
    const detail = (result.stderr || result.stdout).trim().split(/\r?\n/).filter(Boolean).pop() ?? "";
    throw new Error(`PowerPoint không render được file này${detail ? `: ${detail.slice(0, 300)}` : "."}`);
  }
  const rendered = Math.min(total || job.done, SLIDE_RENDER_LIMITS.slides);
  if (!rendered) throw new Error("PowerPoint không xuất được slide nào từ file này.");
  const size = pngSize(join(tmpDir, "slide-001.png"));
  return { totalSlides: total || rendered, renderedSlides: rendered,
    width: size?.width ?? width, height: size?.height ?? height };
}

async function renderSlidesWithLibreOffice(job, soffice, inputPath, tmpDir, totalEstimate, ext) {
  // LibreOffice --convert-to png chỉ xuất slide đầu (PageRange bị bỏ qua với
  // impress_png_Export), nên dùng macro Basic trong profile tạm riêng của
  // app: mở file ẩn, xuất PNG từng DrawPage đúng tỉ lệ gốc. Macro chỉ chạy
  // trong profile tạm này, không đụng cấu hình LibreOffice của người dùng.
  const localInput = join(tmpDir, `input.${ext}`);
  copyFileSync(inputPath, localInput);
  const profileDir = join(tmpDir, "lo-profile");
  const basicDir = join(profileDir, "user", "basic", "Standard");
  mkdirSync(profileDir, { recursive: true });
  // Khởi tạo profile tạm đầy đủ trước; chạy macro trên profile chưa khởi
  // tạo có thể làm LibreOffice crash.
  await runProcess(soffice,
    ["--headless", "--norestore", "--nologo",
      `-env:UserInstallation=${pathToFileURL(profileDir).href}`,
      "--terminate_after_init"],
    { timeoutMs: 60_000, env: { HOME: tmpDir, SAL_DISABLE_OPENCL: "1" } });
  mkdirSync(basicDir, { recursive: true });
  const logPath = join(tmpDir, "render.log");
  const basicStr = (value) => `"${String(value).replace(/"/g, '""')}"`;
  const macro = [
    "Sub LogMsg(s As String)",
    "  Dim n As Integer",
    "  n = FreeFile",
    `  Open ${basicStr(logPath)} For Append As #n`,
    "  Print #n, s",
    "  Close #n",
    "End Sub",
    "Sub RenderSlides",
    "  Dim oDoc As Object, oPages As Object, oPage As Object, oFilter As Object",
    "  On Error Goto Fail",
    "  Dim aProps(1) As New com.sun.star.beans.PropertyValue",
    '  aProps(0).Name = "Hidden" : aProps(0).Value = True',
    '  aProps(1).Name = "ReadOnly" : aProps(1).Value = True',
    `  oDoc = StarDesktop.loadComponentFromURL(ConvertToURL(${basicStr(localInput)}), "_blank", 0, aProps())`,
    "  If IsNull(oDoc) Then",
    '    LogMsg("ERROR OPEN_FAILED")',
    "    Exit Sub",
    "  End If",
    "  oPages = oDoc.DrawPages",
    "  If oPages.Count = 0 Then",
    '    LogMsg("ERROR OPEN_FAILED")',
    "    oDoc.close(True)",
    "    Exit Sub",
    "  End If",
    '  LogMsg("TOTAL " & oPages.Count)',
    "  Dim i As Integer, count As Integer",
    `  count = oPages.Count`,
    `  If count > ${SLIDE_RENDER_LIMITS.slides} Then count = ${SLIDE_RENDER_LIMITS.slides}`,
    "  Dim aFilterData(1) As New com.sun.star.beans.PropertyValue",
    "  Dim aArgs(2) As New com.sun.star.beans.PropertyValue",
    "  For i = 0 To count - 1",
    "    oPage = oPages.getByIndex(i)",
    "    If oPage.Width = 0 Then",
    '      LogMsg("ERROR BAD_SIZE")',
    "      oDoc.close(True)",
    "      Exit Sub",
    "    End If",
    "    oFilter = createUnoService(\"com.sun.star.drawing.GraphicExportFilter\")",
    "    oFilter.setSourceDocument(oPage)",
    `    aFilterData(0).Name = "PixelWidth" : aFilterData(0).Value = CLng(${SLIDE_RENDER_LIMITS.width})`,
    `    aFilterData(1).Name = "PixelHeight" : aFilterData(1).Value = CLng(${SLIDE_RENDER_LIMITS.width} * oPage.Height / oPage.Width)`,
    '    aArgs(0).Name = "MediaType" : aArgs(0).Value = "image/png"',
    `    aArgs(1).Name = "URL" : aArgs(1).Value = ConvertToURL(${basicStr(tmpDir)} & "/slide-" & Format(i + 1, "000") & ".png")`,
    '    aArgs(2).Name = "FilterData" : aArgs(2).Value = aFilterData()',
    "    oFilter.filter(aArgs())",
    '    LogMsg("DONE " & (i + 1))',
    "  Next i",
    "  oDoc.close(True)",
    '  LogMsg("OK")',
    "  Exit Sub",
    "  Fail:",
    '  LogMsg("ERROR " & Error$)',
    "  On Error Resume Next",
    "  If Not IsNull(oDoc) Then oDoc.close(True)",
    "End Sub",
  ].join("\n");
  const escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  writeFileSync(join(basicDir, "Module1.xba"),
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<!DOCTYPE script:module PUBLIC "-//OpenOffice.org//DTD OfficeDocument 1.0//EN" "module.dtd">\n'
    + '<script:module xmlns:script="http://openoffice.org/2000/script" script:name="Module1" script:language="StarBasic">'
    + escapeXml(macro) + "</script:module>\n", "utf8");
  writeFileSync(join(basicDir, "script.xlb"),
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<!DOCTYPE library:library PUBLIC "-//OpenOffice.org//DTD OfficeDocument 1.0//EN" "library.dtd">\n'
    + '<library:library xmlns:library="http://openoffice.org/2000/library" library:name="Standard" library:readonly="false" library:passwordprotected="false">\n'
    + ' <library:element library:name="Module1"/>\n</library:library>\n', "utf8");
  writeFileSync(join(profileDir, "user", "basic", "script.xlc"),
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<!DOCTYPE library:libraries PUBLIC "-//OpenOffice.org//DTD OfficeDocument 1.0//EN" "libraries.dtd">\n'
    + '<library:libraries xmlns:library="http://openoffice.org/2000/library" xmlns:xlink="http://www.w3.org/1999/xlink">\n'
    + ' <library:library library:name="Standard" library:link="false"/>\n</library:libraries>\n', "utf8");

  let total = totalEstimate || 0;
  const readLog = () => {
    try {
      const text = readFileSync(logPath, "utf8");
      for (const line of text.split(/\r?\n/)) {
        const done = line.match(/^DONE (\d+)/);
        if (done) job.done = Number(done[1]);
        const head = line.match(/^TOTAL (\d+)/);
        if (head) { total = Number(head[1]); job.total = Math.min(total, SLIDE_RENDER_LIMITS.slides); }
      }
      return text;
    } catch { return ""; }
  };
  const poll = setInterval(readLog, 700);
  let result;
  try {
    result = await runProcess(soffice,
      ["--headless", "--norestore", "--nologo",
        `-env:UserInstallation=${pathToFileURL(profileDir).href}`,
        "vnd.sun.star.script:Standard.Module1.RenderSlides?language=Basic&location=application"],
      { timeoutMs: SLIDE_RENDER_LIMITS.totalTimeoutMs,
        env: { HOME: tmpDir, SAL_DISABLE_OPENCL: "1" } });
  } finally {
    clearInterval(poll);
  }
  const log = readLog();
  const errorLine = log.split(/\r?\n/).find((line) => line.startsWith("ERROR "));
  if (result.timedOut) {
    throw new Error("LibreOffice render slide gốc quá lâu nên đã dừng. Hãy thử lại hoặc tải file gốc về mở.");
  }
  if (errorLine) {
    const code = errorLine.slice(6).trim();
    const friendly = {
      OPEN_FAILED: "LibreOffice không mở được file này (file hỏng hoặc có mật khẩu). Hãy kiểm tra file hoặc tải file gốc về mở.",
      BAD_SIZE: "LibreOffice không đọc được kích thước slide (file hỏng hoặc có mật khẩu). Hãy kiểm tra file hoặc tải file gốc về mở.",
    }[code];
    throw new Error(friendly ?? `LibreOffice không render được file này: ${code}`);
  }
  if (!/^OK$/m.test(log)) {
    const detail = (result.stderr || "").trim().split(/\r?\n/).filter(Boolean).pop() ?? "";
    throw new Error(`LibreOffice không render được file này${detail ? `: ${detail.slice(0, 200)}` : "."}`);
  }
  const rendered = Math.min(total || job.done, SLIDE_RENDER_LIMITS.slides);
  if (!rendered) throw new Error("LibreOffice không xuất được slide nào từ file này.");
  const size = pngSize(join(tmpDir, "slide-001.png"));
  if (!size) throw new Error("LibreOffice xuất ảnh slide không hợp lệ.");
  return { totalSlides: total || rendered, renderedSlides: rendered,
    width: size.width, height: size.height };
}

function countSlidesForRender(m, bytes) {
  const pages = parseJson(m.pagesJson, []);
  if (Array.isArray(pages) && pages.length) return pages.length;
  try {
    return m.kind === "pptx" ? extractPptxSlides(bytes).length
      : extractPptSlides(bytes, false).length;
  } catch { return 0; }
}

async function startSlideRender(m, hash, filePath, bytes) {
  const job = { status: "rendering", done: 0, total: 0, engine: "", error: "",
    startedAt: Date.now() };
  slideRenderJobs.set(hash, job);
  const tmpDir = join(SLIDE_RENDER_DIR, `.tmp-${hash}-${process.pid}`);
  try {
    const usePowerPoint = await powerPointAvailable();
    const soffice = usePowerPoint ? null : libreOfficePath();
    if (!usePowerPoint && !soffice) {
      job.status = "unavailable";
      job.error = "Máy chưa có Microsoft PowerPoint hoặc LibreOffice để render slide gốc.";
      return job;
    }
    job.engine = usePowerPoint ? "Microsoft PowerPoint" : "LibreOffice";
    const totalEstimate = countSlidesForRender(m, bytes);
    job.total = Math.min(totalEstimate || 1, SLIDE_RENDER_LIMITS.slides);
    rmSync(tmpDir, { recursive: true, force: true });
    mkdirSync(tmpDir, { recursive: true });
    const ext = m.kind === "pptx" ? "pptx" : "ppt";
    const outcome = usePowerPoint
      ? await renderSlidesWithPowerPoint(job, filePath, tmpDir, totalEstimate)
      : await renderSlidesWithLibreOffice(job, soffice, filePath, tmpDir, totalEstimate, ext);
    for (let i = 1; i <= outcome.renderedSlides; i++) {
      if (!pngSize(join(tmpDir, `slide-${String(i).padStart(3, "0")}.png`))) {
        throw new Error(`Ảnh render slide ${i} bị hỏng. Hãy thử render lại.`);
      }
    }
    const meta = { engine: job.engine, totalSlides: outcome.totalSlides,
      renderedSlides: outcome.renderedSlides, width: outcome.width,
      height: outcome.height, createdAt: nowIso() };
    writeFileSync(join(tmpDir, "meta.json"), JSON.stringify(meta, null, 2));
    try { unlinkSync(join(tmpDir, "render-slides.ps1")); } catch { /* không có */ }
    try { unlinkSync(join(tmpDir, "render.log")); } catch { /* không có */ }
    try { unlinkSync(join(tmpDir, `input.${ext}`)); } catch { /* không có */ }
    rmSync(join(tmpDir, "lo-profile"), { recursive: true, force: true });
    const finalDir = join(SLIDE_RENDER_DIR, hash);
    rmSync(finalDir, { recursive: true, force: true });
    renameSync(tmpDir, finalDir);
    job.status = "ready";
    job.done = outcome.renderedSlides;
    job.total = outcome.renderedSlides;
    pruneSlideRenderCache(hash);
  } catch (e) {
    job.status = "error";
    job.error = String(e?.message ?? e);
    rmSync(tmpDir, { recursive: true, force: true });
  }
  return job;
}

async function getSlideRenderState(m, { retry = false } = {}) {
  if (!m.blobKey || /[\\/]/.test(m.blobKey)) {
    return { status: "unavailable", name: m.name,
      message: "Không còn file gốc để render slide. Đang hiện bản dựng lại từ text đã trích xuất." };
  }
  const filePath = join(FILES_DIR, m.blobKey);
  if (!existsSync(filePath)) {
    return { status: "unavailable", name: m.name,
      message: "Không còn file gốc để render slide. Đang hiện bản dựng lại từ text đã trích xuất." };
  }
  const size = statSync(filePath).size;
  if (size > SLIDE_RENDER_LIMITS.fileBytes) {
    return { status: "unavailable", name: m.name,
      message: "File gốc quá lớn để render slide trong app. Đang hiện bản dựng lại; hãy tải file gốc về mở bằng PowerPoint." };
  }
  const bytes = readFileSync(filePath);
  const hash = createHash("sha256").update(bytes)
    .update(`|slide-render-v1-${SLIDE_RENDER_LIMITS.width}`).digest("hex");
  const meta = slideRenderMeta(hash);
  if (meta) return slideRenderReady(hash, meta, m.name);
  let job = slideRenderJobs.get(hash);
  if (job?.status === "rendering") {
    return { status: "rendering", name: m.name, engine: job.engine,
      done: job.done, total: job.total };
  }
  if (job && (job.status === "error" || job.status === "unavailable") && !retry) {
    return { status: job.status, name: m.name, engine: job.engine, message: job.error };
  }
  // Kiểm tra bộ render trước khi báo "đang render" để máy không có
  // PowerPoint/LibreOffice nhận fallback ngay, không phải chờ poll.
  if (!(await powerPointAvailable()) && !libreOfficePath()) {
    return { status: "unavailable", name: m.name,
      message: "Bản dựng lại — cài PowerPoint hoặc LibreOffice để xem slide gốc." };
  }
  job = { status: "rendering", done: 0, total: 0, engine: "", error: "", startedAt: Date.now() };
  slideRenderJobs.set(hash, job);
  startSlideRender(m, hash, filePath, bytes).catch(() => { /* lỗi đã ghi vào job */ });
  const current = slideRenderJobs.get(hash);
  return { status: "rendering", name: m.name, engine: current?.engine ?? "",
    done: current?.done ?? 0, total: current?.total ?? 0 };
}


async function extractFile(name, mime, bytes) {
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  try {
    if (ext === "pdf" || mime === "application/pdf") {
      const pdf = await getDocumentProxy(bytes.slice());
      const { text } = await extractText(pdf, { mergePages: false });
      const pages = (Array.isArray(text) ? text : [text]).map(cleanText);
      const joined = pages.join("\n\n");
      if (joined.replace(/\s/g, "").length < 20) {
        return { pages, text: joined, kind: "pdf", status: "empty",
          error: "PDF không có lớp text (có thể là bản scan). Hãy dán text thủ công hoặc upload ảnh từng trang để OCR." };
      }
      return { pages, text: joined, kind: "pdf", status: "ok", error: "" };
    }
    if (ext === "docx") {
      const zip = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" && f.originalSize <= 50 * 1024 * 1024 });
      const doc = zip["word/document.xml"];
      if (!doc) throw new Error("Không tìm thấy word/document.xml trong file DOCX");
      const text = xmlText(strFromU8(doc), /<w:p[ >]/g);
      return { pages: [text], text, kind: "docx", status: text ? "ok" : "empty", error: text ? "" : "DOCX không có text." };
    }
    if (ext === "pptx") {
      const zip = unzipSync(bytes, { filter: (f) => /^ppt\/slides\/slide\d+\.xml$/.test(f.name) && f.originalSize <= 20 * 1024 * 1024 });
      const slideNames = Object.keys(zip)
        .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
        .sort((a, b) => Number(a.match(/\d+/)?.[0] ?? 0) - Number(b.match(/\d+/)?.[0] ?? 0));
      if (!slideNames.length) throw new Error("Không tìm thấy slide nào trong file PPTX");
      const pages = slideNames.map((k) => (zip[k] ? xmlText(strFromU8(zip[k]), /<a:p[ >]/g) : ""));
      const text = pages.join("\n\n");
      return { pages, text, kind: "pptx", status: text.trim() ? "ok" : "empty", error: text.trim() ? "" : "PPTX không có text (slide toàn ảnh?)." };
    }
    if (ext === "ppt" || mime === "application/vnd.ms-powerpoint") {
      const pages = extractPptPages(bytes);
      const text = pages.join("\n\n");
      return { pages, text, kind: "ppt", status: text.trim() ? "ok" : "empty",
        error: text.trim() ? "" : "PPT không có text trích xuất được (slide toàn ảnh hoặc file được mã hóa?). Hãy dán text thủ công hoặc lưu lại thành .pptx rồi upload." };
    }
    if (["txt", "md", "markdown", "py", "js", "ts", "java", "c", "cpp", "h", "hpp", "cs", "sql", "json", "html", "css", "csv", "log"].includes(ext) || mime.startsWith("text/")) {
      const text = cleanText(new TextDecoder().decode(bytes));
      return { pages: [text], text, kind: ext === "md" ? "md" : "text", status: text ? "ok" : "empty", error: text ? "" : "File rỗng." };
    }
    if (["image/jpeg", "image/png", "image/webp", "image/gif"].includes(mime) || ["jpg", "jpeg", "png", "webp", "gif"].includes(ext)) {
      const ocr = await aiComplete(
        "Transcribe ALL text visible in this study-material image exactly, preserving line breaks, code indentation, formulas and table structure as plain text. Do not translate, do not add commentary. If there is a diagram, describe its labels and connections briefly in [brackets] after the transcribed text.",
        { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
        [{ dataBase64: Buffer.from(bytes).toString("base64"),
           mimeType: ["image/png", "image/webp", "image/gif"].includes(mime) ? mime
             : ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "gif" ? "image/gif" : "image/jpeg" }],
        { kind: "ocr", thinkingLevel: "low", maxOutputTokens: geminiMaxOutputTokens("ocr") },
      );
      const text = cleanText(ocr.data.text ?? "");
      const note = ocr.fellBack ? `OCR bằng ${ocr.label} vì provider chính lỗi: ${ocr.fallbackReason}` : "";
      return { pages: [text], text, kind: "image", status: text ? "ok" : "empty",
        error: text ? note : "OCR không đọc được text nào trong ảnh." };
    }
    return { pages: [], text: "", kind: ext || "file", status: "unsupported",
      error: `Chưa hỗ trợ trích xuất .${ext}. File vẫn được lưu; hãy dán text thủ công ở phần chi tiết tài liệu.` };
  } catch (e) {
    return { pages: [], text: "", kind: ext || "file", status: "error",
      error: `Trích xuất thất bại: ${String(e?.message ?? e).replace(/\.+$/, "")}. File vẫn được lưu; hãy dán text thủ công.` };
  }
}

const MAX_FILE_BYTES = 12 * 1024 * 1024;
const fmtMB = (n) => `${(n / (1024 * 1024)).toFixed(1).replace(".", ",")}MB`;

async function storeMaterial(args, bytes) {
  if (bytes.length === 0) throw new Error(`File ${args.name} rỗng (0 byte), không upload được.`);
  if (bytes.length > MAX_FILE_BYTES) {
    throw new Error(`File ${args.name} nặng ${fmtMB(bytes.length)}, vượt giới hạn 12MB/file. Hãy nén hoặc chia nhỏ file rồi upload lại.`);
  }
  const course = find("courses", args.courseId);
  if (!course) throw new Error("Không tìm thấy môn học để lưu tài liệu. Hãy tải lại trang rồi thử lại.");
  if (args.weekId != null) {
    const week = find("weeks", args.weekId);
    if (!week || week.courseId !== args.courseId) throw new Error("Tuần/chương đã chọn không thuộc môn này. Hãy chọn lại tuần rồi upload lại.");
  }
  const extracted = await extractFile(args.name, args.mime ?? "", bytes);
  const blobKey = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${args.name.replace(/[^\w.\-]+/g, "_")}`;
  let blobError = "";
  try {
    writeFileSync(join(FILES_DIR, blobKey), bytes);
  } catch (e) {
    blobError = `Không lưu được file gốc (${e?.message ?? e}); text đã trích vẫn dùng được.`;
  }
  const row = {
    id: nextId("materials"), courseId: args.courseId, weekId: args.weekId ?? null,
    name: args.name, kind: extracted.kind, mime: args.mime ?? "", size: bytes.length,
    blobKey: blobError ? null : blobKey,
    extractStatus: extracted.status,
    extractError: [extracted.error, blobError].filter(Boolean).join(" "),
    pagesJson: JSON.stringify(extracted.pages), text: extracted.text,
    charCount: extracted.text.length, createdAt: nowIso(),
  };
  db.materials.push(row);
  const pages = extracted.pages.length;
  return {
    id: row.id, extractStatus: extracted.status, extractError: row.extractError,
    charCount: extracted.text.length, pageCount: pages,
    message: extracted.status === "ok"
      ? `Đã upload ${args.name}: ${pages > 1 ? `${pages} trang, ` : ""}${extracted.text.length.toLocaleString("vi-VN")} ký tự đã trích xuất.${blobError ? " " + blobError : ""}`
      : `Đã lưu ${args.name} nhưng chưa trích xuất được text: ${row.extractError}`,
  };
}

/* ---------------- corpus + prompt ---------------- */

function scopeMaterials(args) {
  if (args.scope === "material" && args.materialId) {
    const rows = db.materials.filter((m) => m.id === args.materialId && m.courseId === args.courseId);
    if (!rows.length) throw new Error("Tài liệu đã chọn không thuộc môn này. Hãy tải lại trang rồi chọn lại.");
    return { mats: rows, label: `File: ${rows[0].name}` };
  }
  if (args.scope === "week" && args.weekId) {
    const wk = find("weeks", args.weekId);
    if (!wk || wk.courseId !== args.courseId) throw new Error("Tuần/chương đã chọn không thuộc môn này. Hãy tải lại trang rồi chọn lại.");
    const rows = db.materials.filter((m) => m.weekId === args.weekId && m.courseId === args.courseId);
    return { mats: rows, label: wk.title };
  }
  return { mats: db.materials.filter((m) => m.courseId === args.courseId), label: "Cả môn" };
}

const CORPUS_CAP = 56000;
const GEMINI_CORPUS_CAP = 3600000;

function buildCorpus(mats, cap = CORPUS_CAP) {
  const usable = mats.filter((m) => typeof m.text === "string" && m.text.trim().length > 0);
  const totalChars = usable.reduce((s, m) => s + m.text.length, 0);
  const parts = [];
  for (const m of usable) {
    const pages = parseJson(m.pagesJson, []);
    const share = totalChars > cap ? Math.max(1500, Math.floor((m.text.length / totalChars) * cap)) : m.text.length;
    if (pages.length > 1) {
      const perPage = Math.max(300, Math.floor(share / pages.length));
      parts.push(pages.map((p, i) => `[Nguồn: ${m.name} · trang ${i + 1}]\n${p.slice(0, perPage)}`).join("\n\n"));
    } else {
      parts.push(`[Nguồn: ${m.name}]\n${m.text.slice(0, share)}`);
    }
  }
  return { corpus: parts.join("\n\n---\n\n").slice(0, cap + 4000), totalChars, usedNames: usable.map((m) => m.name) };
}

function basePrompt(courseName, depth, corpus, uiLanguage = "vi") {
  const depthRule =
    depth === "faithful" ? "Bám sát tài liệu tuyệt đối, không thêm kiến thức ngoài."
    : depth === "expanded" ? "Giải thích mở rộng cho hiểu sâu, vẫn ghi nguồn phần lấy từ tài liệu."
    : "Tách rõ phần từ tài liệu (kèm nguồn) và giải thích thêm.";
  const langRule = uiLanguage === "en"
    ? "OUTPUT LANGUAGE: ENGLISH ONLY. Write EVERYTHING in English (titles, labels, explanations, questions, answers, hints, glossary notes) even though these instructions are partly in Vietnamese — the instruction language must NOT leak into the output. Do not write any Vietnamese words in the output. Keep technical terms as in the materials. Source labels keep the file name; write page as \"p. N\"."
    : "NGÔN NGỮ ĐẦU RA: TIẾNG VIỆT. Viết tiếng Việt dễ hiểu, giữ thuật ngữ Anh gốc kèm dịch Việt ở lần nhắc đầu.";
  return `${langRule}\nGia sư CS cho sinh viên Việt Nam, môn "${courseName}", tài liệu tiếng Anh. ${depthRule} Mỗi mục gắn nguồn đúng "tên file · trang N" từ marker [Nguồn: ...]; không bịa nguồn/nội dung; ý ngoài tài liệu phải ghi rõ là giải thích thêm. CHỈ giữ ý thi được: bỏ mở bài/kết bài, câu chuyển đoạn, lặp ý, dẫn dắt; mỗi trường càng ngắn càng tốt mà vẫn đủ ý.\n=== TÀI LIỆU ===\n${corpus}\n=== HẾT TÀI LIỆU ===\n${langRule}`;
}
const uiLangOf = (args) => (args?.uiLanguage === "en" ? "en" : "vi");

// Chia TOÀN BỘ tài liệu thành chunk để chạy song song — phủ 100%, không bỏ
// đoạn nào: đóng gói theo trang, trang quá dài thì cắt tại ranh giới ký tự
// nhưng mọi ký tự đều nằm trong đúng một chunk.
function corpusChunks(mats, chunkChars = 45000) {
  const segments = [];
  for (const m of mats) {
    if (typeof m.text !== "string" || !m.text.trim()) continue;
    const pages = parseJson(m.pagesJson, []);
    if (pages.length > 1) {
      pages.forEach((page, i) => {
        if (page.trim()) segments.push({ source: `${m.name} · trang ${i + 1}`, text: page });
      });
    } else {
      segments.push({ source: m.name, text: m.text });
    }
  }
  const chunks = [];
  let cur = [], curLen = 0;
  const flush = () => { if (cur.length) { chunks.push(cur); cur = []; curLen = 0; } };
  for (const seg of segments) {
    if (seg.text.length > chunkChars) {
      flush();
      for (let i = 0; i < seg.text.length; i += chunkChars) {
        chunks.push([{ source: seg.source, text: seg.text.slice(i, i + chunkChars) }]);
      }
      continue;
    }
    if (curLen + seg.text.length > chunkChars && cur.length) flush();
    cur.push(seg); curLen += seg.text.length;
  }
  flush();
  return chunks.map((segs) => ({
    corpus: segs.map((x) => `[Nguồn: ${x.source}]\n${x.text}`).join("\n\n"),
    chars: segs.reduce((sum, x) => sum + x.text.length, 0),
  }));
}

/* ---------------- JSON schema cho từng loại nội dung ---------------- */

const str = { type: "string" };
const strArr = { type: "array", items: str };
const obj = (properties, required = Object.keys(properties)) => ({ type: "object", properties, required });
const arrOf = (items) => ({ type: "array", items });
const testSchema = arrOf(obj({ stdin: str, expected: str }));

const GEN_SCHEMAS = {
  summary: obj({
    title: str, shortMarkdown: str,
    sections: arrOf(obj({ concept: str, termEn: str, termVi: str, fromDoc: str, extra: str, example: str, pitfalls: str, source: str })),
    glossary: arrOf(obj({ en: str, vi: str, note: str })),
  }),
  mindmap: obj({ title: str, nodes: arrOf(obj({ id: str, parentId: str, label: str, detail: str, source: str })) }),
  flashcards: obj({ cards: arrOf(obj({
    front: str, back: str, kind: { type: "string", enum: ["definition", "cloze", "qa", "output"] },
    concept: str, source: str })) }),
  quiz: obj({ title: str, questions: arrOf(obj({
    kind: { type: "string", enum: ["mcq", "tf", "short"] }, question: str, options: strArr,
    answerIndex: { type: "integer" }, answerText: str, explanation: str, concept: str, source: str })) }),
  exercises: obj({ title: str, exercises: arrOf(obj({
    kind: { type: "string", enum: ["code", "bug", "output", "fill"] }, title: str, prompt: str,
    concept: str, source: str, language: str, starterCode: str, tests: testSchema,
    hints: strArr, solution: str, explanation: str })) }),
  exam: obj({ title: str, questions: arrOf(obj({
    kind: { type: "string", enum: ["mcq", "tf", "short", "essay", "code"] }, question: str, options: strArr,
    answerIndex: { type: "integer" }, answerText: str, explanation: str, concept: str, weekLabel: str,
    source: str, points: { type: "number" }, language: str, starterCode: str, tests: testSchema })) }),
  cheatsheet: obj({ title: str, markdown: str }),
};
GEN_SCHEMAS.conceptmap = GEN_SCHEMAS.mindmap;

const GEN_LABEL = {
  summary: "Tóm tắt", mindmap: "Mindmap", conceptmap: "Bản đồ khái niệm",
  flashcards: "Flashcard", quiz: "Quiz", exercises: "Bài tập", exam: "Đề luyện thi", cheatsheet: "Cheat sheet",
};


/* ---- Hậu kiểm nội dung generate: cắt thừa, khử trùng, loại mục hỏng ----
   Rẻ (không gọi AI lại): chuẩn hóa text, so trùng gần đúng bằng Jaccard
   trên tập từ, giới hạn độ dài từng trường, kiểm tra tính hợp lệ. */
const GEN_QUALITY_VERSION = "q4-language";
const cleanStr = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const normKey = (v) => cleanStr(v).toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
  .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
function nearDuplicate(a, b) {
  const A = new Set(normKey(a).split(" ").filter((w) => w.length > 1));
  const B = new Set(normKey(b).split(" ").filter((w) => w.length > 1));
  if (!A.size || !B.size) return normKey(a) === normKey(b);
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  // Jaccard cho trùng tương đương; overlap cho câu dài hơn nhưng chứa trọn
  // ý câu ngắn (vd thêm "trong chương trình đa luồng").
  return inter / (A.size + B.size - inter) >= 0.65
    || (Math.min(A.size, B.size) >= 4 && inter / Math.min(A.size, B.size) >= 0.85);
}
function dedupeNear(items, keyFn) {
  const kept = []; const keys = [];
  for (const item of items) {
    const key = keyFn(item);
    if (!cleanStr(key)) continue;
    if (keys.some((k) => nearDuplicate(k, key))) continue;
    keys.push(key); kept.push(item);
  }
  return kept;
}
// Trộn vòng tròn giữa các chunk để độ phủ cân bằng, không dồn chương đầu.
function interleave(payloads, pick) {
  const lists = payloads.map((p) => pick(p) ?? []);
  const out = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) {
    for (const l of lists) if (i < l.length) out.push(l[i]);
  }
  return out;
}
const capText = (v, max) => {
  const t = cleanStr(v);
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(" "));
  return (at > max * 0.55 ? cut.slice(0, at + 1) : cut).trim();
};
function validQuestion(q, { exam = false } = {}) {
  if (!q || cleanStr(q.question).length < 8 || cleanStr(q.question).length > 600) return false;
  if (cleanStr(q.explanation).length < 4) return false;
  const opts = Array.isArray(q.options) ? q.options.map(cleanStr) : [];
  if (q.kind === "mcq") {
    return opts.length === 4 && new Set(opts.map(normKey)).size === 4
      && opts.every((o) => o && o.length <= 220)
      && Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex < 4;
  }
  if (q.kind === "tf") {
    return opts.length >= 2 && Number.isInteger(q.answerIndex)
      && q.answerIndex >= 0 && q.answerIndex < opts.length;
  }
  if (q.kind === "short" || (exam && q.kind === "essay")) return cleanStr(q.answerText).length >= 4;
  if (exam && q.kind === "code") return Array.isArray(q.tests) && q.tests.length >= 1;
  return false;
}
function cleanQuestion(q) {
  return { ...q, question: capText(q.question, 600),
    options: (Array.isArray(q.options) ? q.options : []).map((o) => capText(o, 220)),
    answerText: capText(q.answerText, 700), explanation: capText(q.explanation, 420),
    concept: capText(q.concept, 80), source: cleanStr(q.source) };
}
function cleanPayload(type, payload, count) {
  if (!payload || typeof payload !== "object") return payload;
  switch (type) {
    case "flashcards": {
      const cards = (payload.cards ?? []).filter((c) => {
        const front = cleanStr(c.front), back = cleanStr(c.back);
        if (front.length < 4 || front.length > 260 || back.length < 2 || back.length > 460) return false;
        // Mặt trước lộ đáp án (trừ cloze có ___) thì loại.
        if (!front.includes("___") && back.length >= 12
          && normKey(front).includes(normKey(back))) return false;
        return true;
      }).map((c) => ({ ...c, front: capText(c.front, 260), back: capText(c.back, 460),
        concept: capText(c.concept, 80), source: cleanStr(c.source) }));
      return { cards: dedupeNear(cards, (c) => `${c.front} ${c.concept ?? ""}`).slice(0, count) };
    }
    case "quiz": {
      const qs = (payload.questions ?? []).filter((q) => validQuestion(q)).map(cleanQuestion);
      return { ...payload, questions: dedupeNear(qs, (q) => q.question).slice(0, count) };
    }
    case "exam": {
      const qs = (payload.questions ?? []).filter((q) => validQuestion(q, { exam: true }))
        .map((q) => ({ ...cleanQuestion(q), weekLabel: capText(q.weekLabel, 80) }));
      const kept = dedupeNear(qs, (q) => q.question).slice(0, count);
      if (kept.length) {
        const each = Math.round((10 / kept.length) * 100) / 100;
        kept.forEach((q) => { q.points = each; });
      }
      return { ...payload, questions: kept };
    }
    case "exercises": {
      const exs = (payload.exercises ?? []).filter((e) => {
        if (cleanStr(e.title).length < 4 || cleanStr(e.prompt).length < 20
          || cleanStr(e.prompt).length > 1400 || cleanStr(e.solution).length < 4) return false;
        if (e.kind !== "output" && !(Array.isArray(e.tests) && e.tests.length >= 1)) return false;
        return true;
      }).map((e) => ({ ...e, title: capText(e.title, 120), prompt: capText(e.prompt, 1400),
        hints: (Array.isArray(e.hints) ? e.hints : []).map((h) => capText(h, 220)).filter(Boolean).slice(0, 3),
        explanation: capText(e.explanation, 600), concept: capText(e.concept, 80),
        source: cleanStr(e.source), tests: e.kind === "output" ? [] : (e.tests ?? []).slice(0, 5) }));
      return { ...payload, exercises: dedupeNear(exs, (e) => `${e.title} ${e.prompt}`).slice(0, count) };
    }
    case "summary": {
      const seenTerms = new Set();
      const sections = dedupeNear((payload.sections ?? [])
        .filter((x) => cleanStr(x.concept) && cleanStr(x.fromDoc))
        .filter((x) => {
          const term = normKey(x.termEn);
          if (!term) return true;
          if (seenTerms.has(term)) return false;
          seenTerms.add(term); return true;
        })
        .map((x) => ({ ...x, concept: capText(x.concept, 90), termEn: capText(x.termEn, 80),
          termVi: capText(x.termVi, 80), fromDoc: capText(x.fromDoc, 750),
          extra: capText(x.extra, 480), example: capText(x.example, 320),
          pitfalls: capText(x.pitfalls, 320), source: cleanStr(x.source) })),
        (x) => `${x.concept} ${x.termEn ?? ""}`).slice(0, (SUMMARY_LEVELS[normalizeGenCount("summary", count)]).sections);
      const glossary = dedupeNear((payload.glossary ?? [])
        .filter((g) => cleanStr(g.en) && cleanStr(g.vi))
        .map((g) => ({ en: capText(g.en, 80), vi: capText(g.vi, 80), note: capText(g.note, 160) })),
        (g) => g.en).slice(0, (SUMMARY_LEVELS[normalizeGenCount("summary", count)]).glossary);
      return { ...payload, sections, glossary };
    }
    case "mindmap": case "conceptmap": {
      const raw = (payload.nodes ?? []).filter((n) => cleanStr(n.label));
      const ids = new Set(raw.map((n) => n.id));
      const nodes = dedupeNear(raw.map((n) => ({ ...n,
        label: capText(n.label, 64), detail: capText(n.detail, 260),
        source: cleanStr(n.source),
        parentId: n.parentId && ids.has(n.parentId) ? n.parentId : (n.id === "root" ? "" : "root") })),
        (n) => `${n.parentId}|${n.label}`);
      // Một sơ đồ duy nhất với tối đa `count` nhánh chính (node cấp 1):
      // giữ các nhánh đầu tiên và toàn bộ node con của chúng, bỏ nhánh thừa.
      const branchLimit = normalizeGenCount(type, count);
      const rootIds = new Set(nodes.filter((n) => !n.parentId || n.id === "root").map((n) => n.id));
      const branches = nodes.filter((n) => !rootIds.has(n.id) && rootIds.has(n.parentId));
      const keptBranches = new Set(branches.slice(0, branchLimit).map((n) => n.id));
      const kept = new Set([...rootIds, ...keptBranches]);
      // Chỉ mở rộng xuống từ nhánh được giữ — không kéo lại nhánh cấp 1 thừa
      // (chúng cũng có parent là root).
      let frontier = [...keptBranches];
      while (frontier.length) {
        const next = [];
        for (const n of nodes) {
          if (!kept.has(n.id) && frontier.includes(n.parentId)) { kept.add(n.id); next.push(n.id); }
        }
        frontier = next;
      }
      return { ...payload, nodes: nodes.filter((n) => kept.has(n.id)).slice(0, 90) };
    }
    case "cheatsheet": {
      const seen = new Set();
      const markdown = String(payload.markdown ?? "").split(/\r?\n/)
        .filter((line) => {
          const key = normKey(line);
          if (!key) return true;
          if (seen.has(key)) return false;
          seen.add(key); return true;
        }).join("\n").trim();
      return { ...payload, markdown };
    }
    default:
      return payload;
  }
}

function mergeChunkPayloads(type, payloads, count) {
  const first = payloads[0] ?? {};
  switch (type) {
    case "flashcards":
      return { cards: interleave(payloads, (p) => p.cards) };
    case "quiz":
      return { title: first.title ?? "Quiz", questions: interleave(payloads, (p) => p.questions) };
    case "exercises":
      return { title: first.title ?? "Bài tập", exercises: interleave(payloads, (p) => p.exercises) };
    case "exam":
      return { title: first.title ?? "Đề luyện thi", questions: interleave(payloads, (p) => p.questions) };
    case "summary":
      return { title: first.title ?? "Tóm tắt",
        shortMarkdown: payloads.map((p) => p.shortMarkdown ?? "").filter(Boolean).join("\n\n"),
        sections: interleave(payloads, (p) => p.sections),
        glossary: interleave(payloads, (p) => p.glossary) };
    case "mindmap": case "conceptmap": {
      const nodes = [{ id: "root", parentId: "", label: first.title ?? "Tổng quan", detail: "", source: "" }];
      payloads.forEach((p, ci) => {
        for (const node of p.nodes ?? []) {
          if (node.id === "root" || !node.parentId) {
            // Node gốc của từng phần thành nhánh cấp 1 dưới gốc chung.
            if (cleanStr(node.label) && normKey(node.label) !== normKey(first.title)) {
              nodes.push({ ...node, id: `c${ci}-${node.id}`, parentId: "root" });
            }
            continue;
          }
          nodes.push({ ...node, id: `c${ci}-${node.id}`, parentId: `c${ci}-${node.parentId}` });
        }
      });
      return { title: first.title ?? "Mindmap", nodes };
    }
    case "cheatsheet":
      return { title: first.title ?? "Cheat sheet",
        markdown: payloads.map((p) => p.markdown ?? "").filter(Boolean).join("\n\n---\n\n") };
    default:
      return first;
  }
}

async function generateContent(args) {
  const course = find("courses", args.courseId);
  if (!course) throw new Error("Không tìm thấy môn học");
  const { mats, label } = scopeMaterials(args);
  const profile = providerProfile(settings.provider);
  const cap = profile.corpusCap;
  const { corpus, totalChars, usedNames } = buildCorpus(mats, cap);
  if (totalChars < 200) {
    throw new Error(mats.length === 0
      ? "Chưa có tài liệu nào trong phạm vi đã chọn. Hãy upload materials trước rồi bấm tạo."
      : `Tài liệu trong phạm vi này chỉ có ${totalChars} ký tự text trích xuất được — quá ít để tạo nội dung đáng tin. Kiểm tra trạng thái trích xuất của từng file, hoặc dán text thủ công.`);
  }
  const uiLanguage = uiLangOf(args);
  const baseFor = (corpusText) => basePrompt(course.name, course.depth, corpusText, uiLanguage);
  const base = baseFor(corpus);
  const diff = args.difficulty === "easy" ? "dễ, kiểm tra khái niệm cơ bản"
    : args.difficulty === "hard" ? "khó, vận dụng và phân tích như đề thi thật" : "trung bình, hiểu và vận dụng cơ bản";
  const lang = args.language || course.language;
  const fmt = args.examFormat || course.examFormat;
  const count = normalizeGenCount(args.type, args.count);

  const promptFor = (corpusText = corpus, countOverride = count, partNote = "") => { const base = baseFor(corpusText); const count = countOverride;
    switch (args.type) {
      case "summary": {
        const lv = SUMMARY_LEVELS[normalizeGenCount("summary", count)];
        return `${base}\n\nNhiệm vụ: tạo MỘT bản tóm tắt độ dài ${lv.label} để ôn thi. shortMarkdown: tối đa ${lv.bullets} gạch đầu dòng ý chính theo thứ tự tài liệu, mỗi dòng 1 ý ngắn, không câu chuyển đoạn. sections: tối đa ${lv.sections} khái niệm quan trọng nhất theo cấu trúc ý chính -> chi tiết thi được; fromDoc 2-4 câu ngắn từ tài liệu, extra tối đa 2 câu (chỉ khi thật cần, ghi rõ là giải thích thêm), example 1 dòng, pitfalls 1 dòng bẫy hay gặp. Bỏ chi tiết phụ không thi được, không lặp ý giữa các section. glossary: tối đa ${lv.glossary} thuật ngữ trong tài liệu (en = thuật ngữ Anh, vi = ${uiLanguage === "en" ? "nghĩa tiếng Anh ngắn" : "dịch tiếng Việt"}), note tối đa 1 cụm ngắn.`;
      }
      case "mindmap": case "conceptmap": {
        const extra = args.type === "conceptmap"
          ? "Đây là BẢN ĐỒ KHÁI NIỆM nối các tuần/chương: node cấp 1 là các tuần/chủ đề lớn, thể hiện khái niệm nào là nền của khái niệm nào qua cấu trúc cây và detail ghi rõ quan hệ."
          : "Đây là MINDMAP của phạm vi đã chọn: node gốc là chủ đề chính, tối đa 4 cấp.";
        return `${base}\n\nNhiệm vụ: tạo ${args.type === "mindmap" ? "mindmap" : "bản đồ khái niệm"} dạng danh sách node phẳng (id duy nhất, parentId trỏ tới cha, node gốc parentId rỗng). ${extra} Tạo MỘT sơ đồ duy nhất với đúng ${count} ${args.type === "mindmap" ? "nhánh chính" : "chủ đề chính"} (node cấp 1 trực tiếp dưới node gốc), mỗi nhánh 2-5 node con, tổng tối đa ${count * 6 + 1} node, phân cấp logic chủ đề -> nhánh -> ý. Label cực ngắn (tối đa 6 từ, giữ thuật ngữ Anh), detail tối đa 1 câu ${uiLanguage === "en" ? "tiếng Anh" : "tiếng Việt"} kèm nguồn; bỏ node lá thừa/trùng ý, mỗi ý chỉ xuất hiện 1 lần.`;
      }
      case "flashcards":
        return `${base}\n\nNhiệm vụ: tạo ${count} flashcard độ khó ${diff}, phủ đều các phần tài liệu. Mỗi thẻ đúng 1 ý. Trộn definition, cloze (chỗ trống ___ đúng thuật ngữ cốt lõi), qa, output (đoán output code ngắn nếu có code). Mặt trước là câu hỏi gợi nhớ, KHÔNG lộ đáp án, không lặp nguyên câu trong tài liệu. Mặt sau 1-2 câu cốt lõi, không lặp lại câu hỏi, ví dụ chỉ khi thật cần và gói trong 1 cụm ngắn. Không thẻ trùng/gần trùng ý.`;
      case "quiz":
        return `${base}\n\nNhiệm vụ: tạo quiz ${count} câu độ khó ${diff}, phủ đều tài liệu, phân bổ dễ/trung bình/khó hợp lý: trộn mcq 4 lựa chọn, tf, short. Câu hỏi và lựa chọn gọn; đáp án nhiễu cùng loại/cùng độ dài tương đương, dựa trên lỗi hiểu sai thường gặp, không để đáp án đúng hiển nhiên dài nhất, vị trí đáp án đúng phân tán. explanation 1-2 câu: vì sao đúng và vì sao lựa chọn nhiễu sai. Mỗi câu kèm concept + nguồn.`;
      case "exercises":
        return `${base}\n\nNhiệm vụ: tạo ${count} bài tập độ khó ${diff} bằng ${lang}, bám khái niệm trong tài liệu. Đề GỌN: bỏ bối cảnh dài, nêu rõ input/output và ràng buộc. Sinh viên TỰ VIẾT code nên starterCode chỉ khung tối thiểu. Trộn code (stdin/stdout, 3-5 test gồm ca biên, expected chính xác), bug (code lỗi trong prompt, tests chấm bản sửa), output (đoán output, tests rỗng), fill (điền ___, tests chấm bản hoàn chỉnh). hints đúng 3 tầng ngắn, tăng dần, không lộ lời giải. solution chạy được; explanation tối đa 3 câu kèm độ phức tạp. Tự kiểm tra expected của từng test.`;
      case "exam": {
        const fmtRule = fmt === "mcq" ? "Toàn bộ là trắc nghiệm/đúng-sai/điền ngắn."
          : fmt === "code" ? "Chủ yếu bài code có test case chấm tự động, kèm ít câu khái niệm."
          : fmt === "essay" ? "Chủ yếu tự luận ngắn có rubric, kèm ít trắc nghiệm."
          : "Trộn trắc nghiệm, điền ngắn, tự luận ngắn và bài code có test case.";
        return `${base}\n\nNhiệm vụ: tạo đề luyện thi ${count} câu độ khó ${diff}, phủ đều các tuần/chủ đề, phân bổ độ khó và điểm theo trọng số nội dung. ${fmtRule} Đề gọn, không bối cảnh thừa. Mỗi câu có points (tổng 10), concept, weekLabel, nguồn, explanation 1-2 câu. Mcq: nhiễu cùng loại, đáp án đúng không hiển nhiên dài nhất. Code: language=${lang}, starterCode khung, nêu rõ input/output, tests gồm ca biên và chính xác. Essay/short: answerText là đáp án mẫu/rubric gạch ý ngắn kèm thang điểm từng ý.`;
      }
      case "cheatsheet":
        return `${base}\n\nNhiệm vụ: cheat sheet ôn thi 1 trang Markdown, chỉ ý thi được: bảng độ phức tạp/công thức, định nghĩa cốt lõi 1 dòng, quy trình thuật toán dạng bước ngắn, bẫy thường gặp. Không câu dẫn, không lặp ý, kèm nguồn rút gọn.`;
      default:
        throw new Error(`Loại nội dung ${args.type} chưa hỗ trợ`);
    }
  };
  const promptWithPart = (corpusText, countOverride, partNote) =>
    promptFor(corpusText, countOverride) + (partNote ? `\n${partNote}` : "")
    + (uiLanguage === "en"
      ? "\nREMINDER: output language is ENGLISH ONLY — every field of the JSON must be in English, no Vietnamese words."
      : "\nNHẮC LẠI: ngôn ngữ đầu ra là TIẾNG VIỆT (giữ thuật ngữ Anh gốc).");
  const jsonSchema = GEN_SCHEMAS[args.type];
  if (!jsonSchema) throw new Error(`Loại nội dung ${args.type} chưa hỗ trợ`);

  const effectiveModel = settings.speedPriority
    && (settings.provider === "gemini" || LIGHT_KINDS.has(args.type))
    ? (settings.provider === "gemini" ? GEMINI_LITE_MODEL
      : OPENAI_PROVIDERS[settings.provider]?.fastModel || providerModelOf(settings.provider))
    : providerModelOf(settings.provider);
  const providerKey = `${settings.provider}:${effectiveModel}:speed=${settings.speedPriority ? 1 : 0}`;
  const cacheKey = hashText([GEN_QUALITY_VERSION, args.courseId, args.scope, args.weekId ?? "", args.materialId ?? "",
    args.type, count, args.difficulty, lang, fmt, course.depth, uiLanguage, providerKey, hashText(corpus)].join("|"));

  let payload = null;
  let providerLabel = providerLabelOf(settings.provider);
  let note = "";
  if (!args.forceRefresh) {
    const cached = db.genCache.find((c) => c.cacheKey === cacheKey);
    if (cached) {
      payload = cleanPayload(args.type, parseJson(cached.payloadJson, null), count);
      if (payload) {
        providerLabel = cached.providerLabel || providerLabel;
        note = " (dùng bản cache, không gọi AI lại — tick 'Tạo lại từ đầu' nếu muốn sinh lại)";
      }
    }
  }
  if (!payload) {
    const aiOpts = {
      kind: args.type, count,
      // Ưu tiên tốc độ: thinking thấp nhất cho mọi loại; tắt thì exam/bài tập nghĩ kỹ hơn.
      thinkingLevel: !settings.speedPriority && ["exam", "exercises"].includes(args.type) ? "medium" : "low",
      maxOutputTokens: geminiMaxOutputTokens(args.type, count),
    };
    const chunks = settings.provider !== "builtin" && !process.env.STUDYAPP_DISABLE_PARALLEL
      ? corpusChunks(mats, profile.chunkChars) : [];
    let result;
    if (chunks.length > 1) {
      // Song song phủ đủ 100% tài liệu; concurrency theo provider, tự giảm
      // khi bị rate-limit (429) thay vì dồn request gây lỗi dây chuyền.
      const perChunk = args.type === "summary" || args.type === "cheatsheet" ? count
        : ["mindmap", "conceptmap"].includes(args.type)
          ? Math.max(2, Math.ceil(count / chunks.length))
          : Math.max(2, Math.ceil(count / chunks.length) + 1);
      let done = 0;
      let itemsDone = 0;
      let limit = profile.concurrency;
      let activeWorkers = 0;
      const itemCountOf = (data) => (data?.cards ?? data?.questions ?? data?.exercises
        ?? data?.sections ?? data?.nodes ?? []).length;
      setAiProgress({ active: true, provider: settings.provider, model: effectiveModel,
        kind: args.type, startedAt: Date.now(), doneChunks: 0, totalChunks: chunks.length,
        itemsDone: 0,
        phase: `đang tạo song song 0/${chunks.length} phần (phủ 100% tài liệu)` });
      const results = new Array(chunks.length);
      let nextIdx = 0;
      const worker = async () => {
        while (nextIdx < chunks.length) {
          while (activeWorkers >= limit && nextIdx < chunks.length) {
            await new Promise((r) => setTimeout(r, 250));
          }
          if (nextIdx >= chunks.length) break;
          const i = nextIdx++;
          activeWorkers++;
          const chunkKey = hashText([GEN_QUALITY_VERSION, "chunk", args.type, perChunk, args.difficulty, lang, fmt, uiLanguage,
            course.depth, providerKey, hashText(chunks[i].corpus)].join("|"));
          const cachedChunk = !args.forceRefresh
            ? db.genCache.find((c) => c.cacheKey === chunkKey) : null;
          const cachedPayload = cachedChunk ? parseJson(cachedChunk.payloadJson, null) : null;
          if (cachedPayload) {
            results[i] = { data: cachedPayload, label: cachedChunk.providerLabel, fellBack: false, fallbackReason: "", modelUsed: effectiveModel, providerUsed: settings.provider };
          } else {
            results[i] = await aiComplete(
              promptWithPart(chunks[i].corpus, perChunk,
                `Đây là phần ${i + 1}/${chunks.length} của tài liệu (các phần khác đang được xử lý song song). Chỉ tạo nội dung từ phần tài liệu này${["flashcards", "quiz", "exercises", "exam"].includes(args.type) ? `, đúng ${perChunk} mục` : ["mindmap", "conceptmap"].includes(args.type) ? `, tối đa ${perChunk} nhánh chính` : ""}.`),
              jsonSchema, [], { ...aiOpts, count: perChunk,
                onRateLimit: () => { limit = Math.max(1, limit - 1); },
                maxOutputTokens: geminiMaxOutputTokens(args.type, perChunk) });
            if (!results[i].fellBack && results[i].providerUsed === settings.provider
              && results[i].modelUsed === effectiveModel) {
              removeWhere("genCache", (c) => c.cacheKey === chunkKey);
              db.genCache.push({ id: nextId("genCache"), courseId: args.courseId, cacheKey,
                type: `chunk:${args.type}`, title: "", payloadJson: JSON.stringify(results[i].data),
                providerLabel: results[i].label, createdAt: nowIso() });
            }
          }
          activeWorkers--;
          done++;
          itemsDone += itemCountOf(results[i]?.data);
          setAiProgress({ doneChunks: done, totalChunks: chunks.length, itemsDone,
            phase: `đã xong ${done}/${chunks.length} phần · ~${itemsDone} mục (phủ 100% tài liệu)` });
        }
      };
      try {
        await Promise.all(Array.from(
          { length: Math.min(profile.concurrency, chunks.length) }, worker));
      } finally {
        if (aiInFlight <= 0) setAiProgress({ active: false, phase: "", doneChunks: 0, totalChunks: 0 });
      }
      const labels = [...new Set(results.map((r) => r.label))];
      result = { data: mergeChunkPayloads(args.type, results.map((r) => r.data), count),
        label: labels.join(" + "), modelUsed: results[0]?.modelUsed ?? "",
        fellBack: results.some((r) => r.fellBack),
        fallbackReason: results.find((r) => r.fellBack)?.fallbackReason ?? "" };
      note = ` (tạo song song ${chunks.length} phần, phủ 100% tài liệu)`;
    } else {
      result = await aiComplete(promptWithPart(corpus, count, ""), jsonSchema, [], aiOpts);
      note = "";
    }
    payload = cleanPayload(args.type, result.data, count);
    providerLabel = result.label;
    note += fallbackNote(result);
    if (!result.fellBack && result.providerUsed === settings.provider
      && (!result.modelUsed || result.modelUsed === effectiveModel)) {
      removeWhere("genCache", (c) => c.cacheKey === cacheKey);
      db.genCache.push({ id: nextId("genCache"), courseId: args.courseId, cacheKey, type: args.type,
        title: payload.title ?? "", payloadJson: JSON.stringify(payload), providerLabel, createdAt: nowIso() });
    }
  }

  const scopeLabel = `${label} · ${usedNames.length} file · ${providerLabel} · ${uiLanguage.toUpperCase()}`;
  const save = (title) => {
    const row = { id: nextId("generated"), courseId: args.courseId,
      weekId: args.scope === "week" ? (args.weekId ?? null) : null,
      type: args.type, title, payloadJson: JSON.stringify(payload), scopeLabel, uiLanguage,
      createdAt: nowIso(), updatedAt: nowIso() };
    db.generated.push(row);
    return row.id;
  };
  const titleOf = (fb) => (typeof payload.title === "string" && payload.title ? payload.title : fb);
  const arrLen = (key) => (Array.isArray(payload[key]) ? payload[key].length : 0);

  switch (args.type) {
    case "summary":
      return { id: save(titleOf(`Tóm tắt · ${label}`)), added: arrLen("sections"),
        message: `Đã tạo 1 bản tóm tắt (${SUMMARY_LEVELS[count].label}, ${arrLen("sections")} khái niệm) từ ${usedNames.length} file bằng ${providerLabel}.${note}` };
    case "mindmap": case "conceptmap":
      const rootNode = (payload.nodes ?? []).find((n) => !n.parentId);
      const branchCount = (payload.nodes ?? []).filter((n) => rootNode && n.parentId === rootNode.id).length;
      return { id: save(titleOf(`${GEN_LABEL[args.type]} · ${label}`)), added: arrLen("nodes"),
        message: `Đã tạo 1 ${GEN_LABEL[args.type].toLowerCase()} (${branchCount} nhánh chính, ${arrLen("nodes")} node) bằng ${providerLabel}.${note}` };
    case "flashcards": {
      const cards = payload.cards ?? [];
      const seen = new Set(db.flashcards.filter((c) => c.courseId === args.courseId)
        .map((c) => c.front.trim().toLowerCase()));
      const fresh = cards.filter((c) => c.front && c.back && !seen.has(c.front.trim().toLowerCase()));
      for (const c of fresh) {
        db.flashcards.push({ id: nextId("flashcards"), courseId: args.courseId,
          weekId: args.scope === "week" ? (args.weekId ?? null) : null,
          front: c.front, back: c.back, kind: c.kind ?? "qa", concept: c.concept ?? "", source: c.source ?? "", uiLanguage,
          ef: 2.5, intervalDays: 0, reps: 0, lapses: 0, dueAt: nowIso(), createdAt: nowIso() });
      }
      return { id: 0, added: fresh.length,
        message: `Đã thêm ${fresh.length} flashcard mới bằng ${providerLabel}${cards.length - fresh.length > 0 ? ` (bỏ qua ${cards.length - fresh.length} thẻ trùng, tiến độ ôn cũ giữ nguyên)` : ""}.${note}` };
    }
    case "quiz":
      return { id: save(titleOf(`Quiz · ${label}`)), added: arrLen("questions"),
        message: `Đã tạo quiz ${arrLen("questions")} câu bằng ${providerLabel}.${note}` };
    case "exercises":
      return { id: save(titleOf(`Bài tập · ${label}`)), added: arrLen("exercises"),
        message: `Đã tạo ${arrLen("exercises")} bài tập ${lang} bằng ${providerLabel}.${note}` };
    case "exam":
      return { id: save(titleOf(`Đề luyện thi · ${label}`)), added: arrLen("questions"),
        message: `Đã tạo đề luyện thi ${arrLen("questions")} câu bằng ${providerLabel}.${note}` };
    case "cheatsheet":
      return { id: save(titleOf(`Cheat sheet · ${label}`)), added: 1,
        message: `Đã tạo cheat sheet bằng ${providerLabel}.${note}` };
    default:
      throw new Error(`Loại nội dung ${args.type} chưa hỗ trợ`);
  }
}

/* ---------------- compiler: Wandbox + Codapi ---------------- */

const WANDBOX = {
  python: { compiler: "cpython-3.13.18" },
  javascript: { compiler: "nodejs-20.17.0" },
  c: { compiler: "gcc-13.2.0-c", options: "warning" },
  cpp: { compiler: "gcc-13.2.0", options: "warning,gnu++17" },
  java: { compiler: "openjdk-jdk-21+35" },
  sql: { compiler: "sqlite-3.46.1" },
};
const CODAPI = {
  python: { sandbox: "python", file: "main.py" },
  cpp: { sandbox: "cpp", file: "main.cpp" },
  java: { sandbox: "java", file: "main.java" },
  c: { sandbox: "gcc", file: "main.c" },
  sql: { sandbox: "sqlite", file: "main.sql" },
};

async function runWandbox(language, code, stdin) {
  const cfg = WANDBOX[language];
  if (!cfg) throw new Error(`Ngôn ngữ ${language} chưa được hỗ trợ chạy.`);
  // Wandbox biên dịch file prog.java nên "public class Main" bị lỗi tên file.
  const body = language === "java" ? code.replace(/public\s+(class\s+\w+)/, "$1") : code;
  let lastErr = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch("https://wandbox.org/api/compile.json", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ compiler: cfg.compiler, code: body, stdin, options: cfg.options ?? "" }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await res.json();
      const combinedErr = `${data.compiler_error ?? ""}${data.program_error ?? ""}`;
      if (data.status === "126" || combinedErr.includes("OCI runtime error")
        || combinedErr.includes("Resource temporarily unavailable")
        || combinedErr.includes("uv_thread_create")) {
        lastErr = "Sandbox đang quá tải (lỗi tài nguyên phía Wandbox)";
        if (attempt < 2) await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      const timedOut = (data.signal ?? "") !== "" && (data.program_output ?? "") === "";
      return { stdout: data.program_output ?? "", stderr: combinedErr,
        status: data.status === "0" ? "ok" : timedOut ? "timeout-or-killed" : "error", runner: "Wandbox" };
    } catch (e) {
      lastErr = e?.name === "TimeoutError" ? "Chạy quá 30 giây (có thể vòng lặp vô hạn, hoặc sandbox đang quá tải)" : String(e?.message ?? e);
      if (lastErr.includes("30 giây")) {
        // Sandbox quá tải cũng gây timeout: thử lại 1 lần trước khi kết luận.
        if (attempt === 0) { await new Promise((r) => setTimeout(r, 2000)); continue; }
        return { stdout: "", stderr: lastErr, status: "timeout", runner: "Wandbox" };
      }
      if (attempt < 2) { await new Promise((r) => setTimeout(r, 1500)); continue; }
    }
  }
  throw new Error(lastErr || "Không chạy được code");
}

async function runCodapi(language, code) {
  const cfg = CODAPI[language];
  if (!cfg) throw new Error("Codapi không hỗ trợ ngôn ngữ này");
  const body = language === "java"
    ? code.replace(/public\s+class\s+Main/, "public class main").replace(/\bclass\s+Main\b/, "class main")
    : code;
  const res = await fetch("https://api.codapi.org/v1/exec", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sandbox: cfg.sandbox, command: "run", files: { [cfg.file]: body } }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json();
  const timedOut = !data.ok && (data.stderr ?? "").includes("timeout");
  let stdout = data.stdout ?? "";
  if (language === "sql" && stdout.includes("│")) {
    // Codapi sqlite in bảng có khung; rút giá trị thuần để chấm test như Wandbox.
    const rows = stdout.split("\n").filter((l) => l.includes("│"))
      .map((l) => l.split("│").slice(1, -1).map((c) => c.trim()).join("\t"));
    stdout = rows.slice(1).join("\n"); // bỏ dòng tiêu đề cột
    if (stdout) stdout += "\n";
  }
  return { stdout,
    stderr: timedOut ? "Chạy quá thời gian cho phép (có thể vòng lặp vô hạn). Kiểm tra điều kiện dừng rồi chạy lại." : (data.stderr ?? ""),
    status: data.ok ? "ok" : timedOut ? "timeout" : "error", runner: "Codapi" };
}


// JavaScript dự phòng chạy ngay trên máy người dùng khi Wandbox quá tải
// (Codapi không có sandbox JS). Chỉ dùng khi không có stdin.
function runLocalJs(code) {
  const lines = [];
  const sandbox = { console: { log: (...a) => lines.push(a.map(String).join(" ")),
    error: (...a) => lines.push(a.map(String).join(" ")) } };
  try {
    runInNewContext(code, sandbox, { timeout: 2000 });
    return { stdout: lines.join("\n") + (lines.length ? "\n" : ""), stderr: "",
      status: "ok", runner: "Máy của bạn (dự phòng)" };
  } catch (e) {
    const timedOut = /timed out/i.test(e?.message ?? "");
    return { stdout: lines.join("\n"), stderr: timedOut
      ? "Chạy quá 2 giây (có thể vòng lặp vô hạn)."
      : String(e?.message ?? e), status: timedOut ? "timeout" : "error",
      runner: "Máy của bạn (dự phòng)" };
  }
}

async function runCodeOnce(language, code, stdin) {
  try {
    const r = await runWandbox(language, code, stdin);
    if (r.status === "timeout" && !stdin && language === "javascript") return runLocalJs(code);
    if (r.status === "timeout" && !stdin && CODAPI[language]) {
      try { return await runCodapi(language, code); } catch { return r; }
    }
    return r;
  } catch (e) {
    if (!stdin && language === "javascript") return runLocalJs(code);
    if (!stdin && CODAPI[language]) {
      try { return await runCodapi(language, code); } catch { /* fall through */ }
    }
    return { stdout: "", stderr: `Không chạy được: ${e?.message ?? e}. Thử lại sau ít phút.`,
      status: "runner-error", runner: "none" };
  }
}
const normOut = (s) => s.replace(/\r\n/g, "\n").split("\n").map((l) => l.trimEnd()).join("\n").trim();

/* ---------------- truy hồi cho hỏi đáp ---------------- */

const STOP = new Set("the a an and or of to in is are for with on as by at from that this it be can what how why when which who does do la cua va trong cho voi mot cac duoc khong thi nhu the nao gi sao khi tai".split(" "));
const tokens = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
  .split(/[^a-z0-9+#.]+/).filter((t) => t.length > 2 && !STOP.has(t));

function retrieve(mats, question, topN = 8, historyText = "") {
  // BM25 đơn giản trên chunk theo trang/slide -> đoạn/cửa sổ text.
  // Câu hỏi hiện tại trọng số cao; ngữ cảnh lượt trước chỉ hỗ trợ nối ý
  // (ví dụ "thế còn trường hợp kia thì sao?") với trọng số thấp hơn.
  const qTokens = tokens(question);
  const hTokens = tokens(String(historyText).slice(-1200));
  const weights = new Map();
  for (const t of qTokens) weights.set(t, (weights.get(t) ?? 0) + 2);
  for (const t of hTokens) if (!weights.has(t)) weights.set(t, 0.35);
  if (!weights.size) return [];
  const chunks = [];
  for (const m of mats) {
    const pages = parseJson(m.pagesJson, []);
    const isSlide = m.kind === "ppt" || m.kind === "pptx";
    const units = pages.length
      ? pages.map((p, i) => ({
          page: i + 1,
          label: pages.length > 1 || isSlide
            ? `${m.name} · ${isSlide ? "slide" : "trang"} ${i + 1}` : m.name,
          text: String(p ?? ""),
        }))
      : [{ page: 1, label: m.name, text: String(m.text ?? "") }];
    for (const u of units) {
      const paras = u.text.split(/\n{1,}/).map((x) => x.trim()).filter(Boolean);
      const pieces = [];
      let buf = "";
      for (const para of paras) {
        if (para.length > 1400) {
          if (buf) { pieces.push(buf); buf = ""; }
          for (let i = 0; i < para.length; i += 1100) pieces.push(para.slice(i, i + 1400));
        } else if ((buf + "\n" + para).length > 1400 && buf) {
          pieces.push(buf); buf = para;
        } else buf = buf ? `${buf}\n${para}` : para;
      }
      if (buf) pieces.push(buf);
      for (const piece of pieces) {
        const t = piece.trim();
        if (t.length < 25) continue;
        chunks.push({ materialId: m.id, materialName: m.name, kind: m.kind,
          page: u.page, source: u.label, text: t.slice(0, 1600), _tokens: tokens(t) });
      }
    }
  }
  if (!chunks.length) return [];
  const df = new Map();
  for (const c of chunks) for (const t of new Set(c._tokens)) df.set(t, (df.get(t) ?? 0) + 1);
  const avgLen = chunks.reduce((n, c) => n + c._tokens.length, 0) / chunks.length || 1;
  const N = chunks.length, k1 = 1.4, b = 0.65;
  for (const c of chunks) {
    const tf = new Map();
    for (const t of c._tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0, matchedCurrent = 0;
    for (const [term, w] of weights) {
      const f = tf.get(term) ?? 0;
      if (!f) continue;
      if (w >= 2) matchedCurrent++;
      const idf = Math.log(1 + (N - (df.get(term) ?? 0) + 0.5) / ((df.get(term) ?? 0) + 0.5));
      score += w * idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * c._tokens.length / avgLen));
    }
    // Ưu tiên chunk khớp nhiều thuật ngữ của câu hỏi hiện tại.
    c.score = score * (1 + matchedCurrent * 0.12);
    c.matchedCurrent = matchedCurrent;
    delete c._tokens;
  }
  const ranked = chunks.filter((c) => c.score > 0)
    .sort((a, b2) => b2.score - a.score);
  // Câu hỏi nối tiếp mơ hồ có thể không khớp thuật ngữ hiện tại: vẫn lấy
  // theo ngữ cảnh lịch sử. Câu hỏi độc lập ngoài tài liệu thì không bịa nguồn.
  const hasCurrentMatch = ranked.some((c) => c.matchedCurrent > 0);
  // Chỉ dùng lịch sử để truy hồi khi câu hỏi thật sự nối tiếp/mơ hồ.
  // Tránh câu hỏi độc lập ngoài tài liệu bị kéo nguồn từ lượt trước.
  const normalizedQ = question.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  const followUpLike = qTokens.length <= 9
    && /(^|\s)(con|the con|vay con|truong hop kia|vi du|giai thich them|noi ro hon)(\s|\?|$)/.test(normalizedQ);
  if (!hasCurrentMatch && !followUpLike) return [];
  const usable = hasCurrentMatch ? ranked.filter((c) => c.matchedCurrent > 0) : ranked;
  const out = [], perSource = new Map();
  let chars = 0;
  for (const c of usable) {
    const key = `${c.materialId}:${c.page}`;
    if ((perSource.get(key) ?? 0) >= 2) continue;
    if (out.length >= topN || chars + c.text.length > 11000) break;
    perSource.set(key, (perSource.get(key) ?? 0) + 1);
    chars += c.text.length;
    const { score, matchedCurrent, ...rest } = c;
    out.push({ ...rest, score: Number(score.toFixed(3)) });
  }
  return out;
}

function chatScopeMaterials(courseId, scopeType, scopeId) {
  if (scopeType === "material") {
    const m = find("materials", scopeId);
    if (!m || m.courseId !== courseId) throw new Error("Tài liệu đã chọn không thuộc môn này. Hãy chọn lại phạm vi.");
    return { mats: [m], label: m.name };
  }
  if (scopeType === "week") {
    const wk = find("weeks", scopeId);
    if (!wk || wk.courseId !== courseId) throw new Error("Tuần/chương đã chọn không thuộc môn này. Hãy chọn lại phạm vi.");
    return { mats: db.materials.filter((m) => m.courseId === courseId && m.weekId === scopeId), label: wk.title };
  }
  return { mats: db.materials.filter((m) => m.courseId === courseId), label: "Toàn môn" };
}

function publicChatThread(t) {
  const msgs = db.chatMessages.filter((m) => m.threadId === t.id);
  return { id: t.id, courseId: t.courseId, title: t.title,
    materialId: t.materialId ?? null,
    scopeType: t.scopeType ?? "course", scopeId: t.scopeId ?? null,
    allowExternal: Boolean(t.allowExternal), messageCount: msgs.length,
    createdAt: t.createdAt, updatedAt: t.updatedAt };
}
function publicChatMessage(m) {
  return { id: m.id, threadId: m.threadId, role: m.role, content: m.content,
    sources: parseJson(m.sourcesJson, []), providerLabel: m.providerLabel ?? "",
    createdAt: m.createdAt };
}
function migrateLegacyQa(courseId) {
  if (db.chatThreads.some((t) => t.courseId === courseId)) return;
  const legacy = db.qa.filter((q) => q.courseId === courseId).sort((a, b) => a.id - b.id);
  if (!legacy.length) return;
  const thread = { id: nextId("chatThreads"), courseId, title: "Hỏi đáp trước đây",
    scopeType: "course", scopeId: null, allowExternal: false,
    createdAt: legacy[0].createdAt ?? nowIso(), updatedAt: legacy.at(-1).createdAt ?? nowIso() };
  db.chatThreads.push(thread);
  for (const q of legacy) {
    db.chatMessages.push({ id: nextId("chatMessages"), threadId: thread.id, courseId,
      role: "user", content: q.question, sourcesJson: "[]", providerLabel: "",
      createdAt: q.createdAt ?? nowIso() });
    db.chatMessages.push({ id: nextId("chatMessages"), threadId: thread.id, courseId,
      role: "assistant", content: q.answer, sourcesJson: q.sourcesJson ?? "[]",
      providerLabel: "", createdAt: q.createdAt ?? nowIso() });
  }
}
function chatSuggestions(courseId) {
  const mats = db.materials.filter((m) => m.courseId === courseId && (m.text ?? "").trim());
  const out = [];
  for (const m of mats.slice(0, 4)) {
    const pages = parseJson(m.pagesJson, []);
    const heading = String(pages[0] ?? m.text ?? "").split("\n").map((x) => x.trim())
      .find((x) => x.length >= 4 && x.length <= 90);
    if (heading) out.push(`Giải thích ý chính của “${heading}” trong ${m.name}`);
    out.push(`Tóm tắt những điểm quan trọng nhất của ${m.name}`);
    if (out.length >= 4) break;
  }
  return [...new Set(out)].slice(0, 4);
}

/* ---------------- actions (cùng hợp đồng với bản Space) ---------------- */

const okMsg = (message) => ({ ok: true, message });
const reqStr = (v, label, max = 100000) => {
  const s = typeof v === "string" ? v : "";
  if (s.length > max) throw new Error(`${label} quá dài (tối đa ${max} ký tự).`);
  return s;
};

function requireCourse(courseId) {
  const course = find("courses", courseId);
  if (!course) throw new Error("Không tìm thấy môn học. Hãy tải lại trang rồi thử lại.");
  return course;
}
function requireWeekOfCourse(weekId, courseId) {
  if (weekId == null) return null;
  const week = find("weeks", weekId);
  if (!week || week.courseId !== courseId) throw new Error("Tuần/chương đã chọn không thuộc môn này. Hãy chọn lại tuần rồi thử lại.");
  return week;
}

function deleteCourseData(courseId) {
  for (const m of db.materials.filter((x) => x.courseId === courseId)) {
    if (m.blobKey) { try { unlinkSync(join(FILES_DIR, m.blobKey)); } catch { /* ignore */ } }
  }
  removeWhere("genCache", (r) => r.courseId === courseId);
  for (const t of ["highlights", "qa", "chatMessages", "chatThreads", "submissions", "attempts", "notes", "flashcards", "generated", "materials", "weeks"]) {
    removeWhere(t, (r) => r.courseId === courseId);
  }
  removeWhere("courses", (r) => r.id === courseId);
}


/* ---------------- tự cập nhật (GitHub Releases) ---------------- */

function parseSemver(v) {
  const m = String(v ?? "").trim().replace(/^v/i, "").match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ?? "" };
}
function compareSemver(a, b) {
  const pa = parseSemver(a), pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (const k of ["major", "minor", "patch"]) if (pa[k] !== pb[k]) return pa[k] - pb[k];
  if (pa.pre === pb.pre) return 0;
  if (!pa.pre) return 1;
  if (!pb.pre) return -1;
  return pa.pre < pb.pre ? -1 : 1;
}
function isAllowedAssetUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === "https:" && u.hostname === "github.com"
      && u.pathname.startsWith("/Wyz1710/StudyApp/releases/download/")) return true;
    // Chế độ test (mock API qua biến môi trường) mới cho phép localhost.
    if (UPDATE_TEST_MODE && u.protocol === "http:" && ["127.0.0.1", "localhost"].includes(u.hostname)) return true;
    return false;
  } catch { return false; }
}

let updateCache = null;
let updateJob = { state: "idle", percent: 0, message: "", version: "", filePath: "" };

// Dấu vết lần cập nhật (update-pending.json) + nhật ký (update.log) nằm ở
// userData (cha của thư mục data) để main process, installer và server cùng
// đọc/ghi được. Lần mở app sau cập nhật, pending được đối chiếu với version
// thực tế: vẫn bản cũ thì giao diện báo "Cập nhật chưa thành công" kèm nút
// chạy lại bộ cài đã tải (file được giữ, không xóa).
const UPDATE_PENDING_PATH = join(DATA_DIR, "..", "update-pending.json");
const UPDATE_FLAG_PATH = join(DATA_DIR, "..", "update-install.json");
const UPDATE_LOG_PATH = join(DATA_DIR, "..", "update.log");
const UPDATES_DIR = join(DATA_DIR, "..", "updates");

function appendUpdateLog(message) {
  if (!IS_DESKTOP) return;
  try {
    mkdirSync(join(DATA_DIR, ".."), { recursive: true });
    appendFileSync(UPDATE_LOG_PATH,
      `${new Date().toISOString()} [server] ${message}\n`, "utf8");
  } catch { /* log hỏng không được làm hỏng cập nhật */ }
}

function readPendingUpdate() {
  if (!IS_DESKTOP) return null;
  try {
    const data = JSON.parse(readFileSync(UPDATE_PENDING_PATH, "utf8"));
    return data && typeof data === "object" && parseSemver(data.targetVersion)
      ? data : null;
  } catch { return null; }
}

function writePendingUpdate(pending) {
  const tmp = `${UPDATE_PENDING_PATH}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(pending, null, 2));
  renameSync(tmp, UPDATE_PENDING_PATH);
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (e) { return e?.code === "EPERM"; }
}

// Trạng thái lần cập nhật gần nhất cho giao diện. null = không có gì để báo.
function pendingUpdateView() {
  const pending = readPendingUpdate();
  if (!pending) return null;
  if (compareSemver(APP_VERSION, pending.targetVersion) >= 0) return null;
  const now = Date.now();
  const launchedAt = Date.parse(pending.launchedAt ?? "");
  const requestedAt = Date.parse(pending.requestedAt ?? "");
  const sinceLaunch = Number.isFinite(launchedAt) ? now - launchedAt : null;
  const sinceRequest = Number.isFinite(requestedAt) ? now - requestedAt : null;
  const inProgress = pending.state !== "spawn-failed" && pending.state !== "failed"
    && ((sinceLaunch !== null && sinceLaunch < 30 * 60_000 && pidAlive(pending.installerPid))
      || (sinceLaunch !== null && sinceLaunch < 15_000)
      || (sinceLaunch === null && sinceRequest !== null && sinceRequest < 15_000));
  const exeExists = Boolean(pending.exePath) && existsSync(pending.exePath);
  return {
    state: inProgress ? "in-progress" : "failed",
    targetVersion: pending.targetVersion,
    currentVersion: APP_VERSION,
    kind: pending.kind ?? "",
    mode: pending.mode ?? "",
    attempts: pending.attempts ?? 1,
    exeExists,
    requestedAt: pending.requestedAt ?? "",
    message: inProgress
      ? `Đang cài StudyApp v${pending.targetVersion}…`
      : `Cập nhật chưa thành công: app vẫn đang ở v${APP_VERSION} (đích v${pending.targetVersion}). `
        + (exeExists
          ? "Bộ cài đã tải vẫn còn trên máy — bấm Chạy lại bộ cài để thử lại, dữ liệu học giữ nguyên."
          : "Hãy tải bản mới thủ công từ trang Releases rồi cài đè, dữ liệu học giữ nguyên."),
  };
}

function publicUpdateState() {
  const { filePath, ...rest } = updateJob;
  return { ...rest, pendingUpdate: pendingUpdateView() };
}

async function checkForUpdate() {
  let res;
  try {
    res = await fetch(UPDATE_API_URL, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": `StudyApp/${APP_VERSION}` },
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    return { hasUpdate: false, latestVersion: "", notes: "", asset: null,
      message: `Không kết nối được tới GitHub để kiểm tra cập nhật (${e?.message ?? e}). Kiểm tra mạng rồi thử lại.` };
  }
  if (res.status === 403 || res.status === 429) {
    return { hasUpdate: false, latestVersion: "", notes: "", asset: null,
      message: "GitHub đang giới hạn số lần kiểm tra (rate limit). Chờ ít phút rồi bấm kiểm tra lại." };
  }
  if (!res.ok) {
    return { hasUpdate: false, latestVersion: "", notes: "", asset: null,
      message: `GitHub trả lỗi HTTP ${res.status} khi kiểm tra cập nhật. Thử lại sau ít phút.` };
  }
  const data = await res.json().catch(() => null);
  const latest = String(data?.tag_name ?? "").replace(/^v/i, "");
  if (!data || !parseSemver(latest)) {
    return { hasUpdate: false, latestVersion: "", notes: "", asset: null,
      message: "Không đọc được thông tin bản mới nhất từ GitHub. Thử lại sau." };
  }
  const hasUpdate = compareSemver(latest, APP_VERSION) > 0;
  const assets = Array.isArray(data.assets) ? data.assets : [];
  // Ưu tiên installer Setup: bản đã cài nâng cấp tại chỗ, bản portable
  // chuyển thành bản cài đặt hẳn hoi (Start Menu/Search/Control Panel).
  // Release cũ không có Setup thì mới dùng portable.
  const setupRaw = assets.find((a) => /^StudyApp-Setup-v[\d.]+\.exe$/i.test(a?.name ?? ""));
  const portableRaw = assets.find((a) => /win-portable\.exe$/i.test(a?.name ?? ""));
  const assetRaw = setupRaw ?? portableRaw;
  const assetKind = setupRaw ? "setup" : portableRaw ? "portable" : "";
  const asset = assetRaw && isAllowedAssetUrl(assetRaw.browser_download_url ?? "")
    ? { name: assetRaw.name, url: assetRaw.browser_download_url, kind: assetKind,
        size: Number(assetRaw.size) || 0, digest: String(assetRaw.digest ?? "") }
    : null;
  const info = { hasUpdate, latestVersion: latest,
    notes: String(data.body ?? "").slice(0, 1200), asset,
    message: !hasUpdate
      ? `Bạn đang dùng bản mới nhất (v${APP_VERSION}).`
      : asset
        ? `Đã có StudyApp v${latest} (bạn đang dùng v${APP_VERSION}).`
        : `Đã có StudyApp v${latest} nhưng release chưa có file Setup/portable .exe để tự cập nhật. Hãy tải thủ công từ trang Releases.` };
  updateCache = info;
  return info;
}

async function startUpdateDownload(info) {
  const dir = UPDATES_DIR;
  mkdirSync(dir, { recursive: true });
  const fileName = String(info.asset.name).replace(/[^\w.\- ]/g, "_")
    || `StudyApp-v${info.latestVersion}-win-portable.exe`;
  const partPath = join(dir, `${fileName}.part`);
  const finalPath = join(dir, fileName);
  const kind = info.asset.kind === "setup" ? "setup" : "portable";
  const mode = kind === "setup"
    ? (INSTALL_KIND === "installed" ? "upgrade" : "install") : "";
  updateJob = { state: "downloading", percent: 0, version: info.latestVersion, filePath: "",
    message: `Đang tải StudyApp v${info.latestVersion}…` };
  try {
    // Đã tải sẵn từ lần thử trước và khớp size + sha256 thì dùng lại luôn,
    // không bắt tải lại 80MB (vd lần cập nhật trước thất bại lúc cài).
    const digest = String(info.asset.digest ?? "").replace(/^sha256:/i, "").toLowerCase();
    let reused = false;
    try {
      const st = statSync(finalPath);
      if (st.isFile() && st.size > 0
        && (!info.asset.size || st.size === info.asset.size)) {
        if (!digest) reused = true;
        else {
          const existing = createHash("sha256")
            .update(readFileSync(finalPath)).digest("hex");
          reused = existing === digest;
        }
      }
    } catch { /* chưa có file */ }
    if (reused) {
      updateJob.percent = 100;
      appendUpdateLog(`dùng lại file cập nhật đã tải sẵn: ${finalPath}`);
    } else {
      const res = await fetch(info.asset.url, { redirect: "follow",
        headers: { "User-Agent": `StudyApp/${APP_VERSION}` }, signal: AbortSignal.timeout(600_000) });
      if (!res.ok || !res.body) throw new Error(`GitHub trả lỗi HTTP ${res.status} khi tải file cập nhật.`);
      const total = info.asset.size || Number(res.headers.get("content-length")) || 0;
      const hash = createHash("sha256");
      let received = 0;
      const out = createWriteStream(partPath);
      try {
        for await (const chunk of res.body) {
          received += chunk.length;
          hash.update(chunk);
          if (!out.write(chunk)) await new Promise((r) => out.once("drain", r));
          updateJob.percent = total ? Math.min(99, Math.floor((received / total) * 100)) : 0;
        }
      } finally {
        await new Promise((r) => out.end(r));
      }
      if (total && received !== total) {
        throw new Error(`File tải về bị thiếu (${received}/${total} byte). Kiểm tra mạng rồi tải lại.`);
      }
      if (digest && hash.digest("hex") !== digest) {
        try { unlinkSync(partPath); } catch { /* ignore */ }
        throw new Error("File cập nhật không khớp mã kiểm tra sha256 của GitHub nên đã bị hủy để an toàn. Hãy tải lại; nếu vẫn lỗi, tải thủ công từ trang Releases.");
      }
      renameSync(partPath, finalPath);
      appendUpdateLog(`đã tải xong ${finalPath} (${received} byte, sha256 đã kiểm tra).`);
    }
    // Ghi dấu vết pending TRƯỚC yêu cầu chạy, để dù main process có trục
    // trặc thì lần mở sau vẫn biết đã có một lần cập nhật chưa hoàn tất.
    // kind=setup: main chạy installer (im lặng /S nếu đang là bản đã cài,
    // mở giao diện cài đặt nếu chuyển từ portable). kind=portable: mở
    // thẳng file portable mới. Main chỉ đóng app sau khi xác nhận tiến
    // trình cài đặt đã khởi động thật.
    const prev = readPendingUpdate();
    const attempt = prev && prev.targetVersion === info.latestVersion
      ? (prev.attempts ?? 1) + 1 : 1;
    const requestedAt = nowIso();
    writePendingUpdate({
      targetVersion: info.latestVersion, fromVersion: APP_VERSION,
      exePath: finalPath, kind, mode, attempts: attempt,
      state: "requested", requestedAt, launchedAt: null, installerPid: null,
    });
    writeFileSync(UPDATE_FLAG_PATH,
      JSON.stringify({ exePath: finalPath, version: info.latestVersion,
        kind, mode, attempt, requestedAt }, null, 2));
    appendUpdateLog(`yêu cầu cài v${info.latestVersion} (${kind}/${mode || "-"}, attempt ${attempt}) từ v${APP_VERSION}.`);
    updateJob = { state: "ready", percent: 100, version: info.latestVersion, filePath: finalPath,
      message: kind === "setup" && mode === "install"
        ? `Đã tải xong bộ cài StudyApp v${info.latestVersion}. App sẽ mở trình cài đặt rồi đóng — cài xong app sẽ có trong Start Menu và Control Panel, dữ liệu học giữ nguyên.`
        : `Đã tải xong StudyApp v${info.latestVersion}. App sẽ mở bộ cài rồi đóng để cập nhật và tự mở bản mới — dữ liệu của bạn giữ nguyên.` };
  } catch (e) {
    try { unlinkSync(partPath); } catch { /* ignore */ }
    appendUpdateLog(`tải cập nhật v${info.latestVersion} thất bại: ${e?.message ?? e}`);
    updateJob = { state: "error", percent: 0, version: info.latestVersion, filePath: "",
      message: `Cập nhật thất bại: ${e?.message ?? e} App hiện tại không bị ảnh hưởng, bạn có thể thử lại.` };
    throw e;
  }
}

const actions = {
  async getState() {
    const now = Date.now();
    return {
      courses: [...db.courses].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id).map((c) => ({
        id: c.id, name: c.name, code: c.code ?? "", teacher: c.teacher ?? "", goal: c.goal ?? "",
        language: c.language ?? "python", examFormat: c.examFormat ?? "mixed", depth: c.depth ?? "both",
        color: c.color ?? "",
        materialCount: db.materials.filter((m) => m.courseId === c.id).length,
        dueCards: db.flashcards.filter((f) => f.courseId === c.id && new Date(f.dueAt).getTime() <= now).length,
        cardCount: db.flashcards.filter((f) => f.courseId === c.id).length,
        reviewedCards: db.flashcards.filter((f) => f.courseId === c.id && f.reps > 0).length,
        generatedCount: db.generated.filter((g) => g.courseId === c.id).length,
      })),
      weeks: [...db.weeks].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id).map((w) => ({
        id: w.id, courseId: w.courseId, title: w.title, sort: w.sort ?? 0,
        materialCount: db.materials.filter((m) => m.weekId === w.id).length,
      })),
    };
  },

  async saveCourse(args) {
    const name = reqStr(args.name, "Tên môn", 160).trim();
    if (!name) throw new Error("Tên môn không được để trống.");
    const values = { name, code: args.code ?? "", teacher: args.teacher ?? "", goal: args.goal ?? "",
      language: args.language ?? "python", examFormat: args.examFormat ?? "mixed",
      depth: args.depth ?? "both", color: args.color ?? "" };
    if (args.id) {
      const row = find("courses", args.id);
      if (!row) throw new Error("Không tìm thấy môn học.");
      Object.assign(row, values);
      return { id: args.id, message: "Đã lưu môn học." };
    }
    const row = { id: nextId("courses"), ...values, sort: db.courses.length, createdAt: nowIso() };
    db.courses.push(row);
    return { id: row.id, message: "Đã tạo môn học." };
  },

  async deleteCourse(args) { deleteCourseData(args.id); return okMsg("Đã xóa môn học."); },

  async reorderCourses(args) {
    const ids = Array.isArray(args.ids) ? args.ids.filter((id) => Number.isInteger(id)) : [];
    ids.forEach((id, i) => { const row = find("courses", id); if (row) row.sort = i; });
    return okMsg("Đã sắp xếp lại kệ sách.");
  },

  async saveWeek(args) {
    const title = reqStr(args.title, "Tên tuần", 160).trim();
    if (!title) throw new Error("Tên tuần/chương không được để trống.");
    if (args.id) {
      const row = find("weeks", args.id);
      if (row) row.title = title;
      return { id: args.id, message: "Đã đổi tên tuần/chương." };
    }
    requireCourse(args.courseId);
    const row = { id: nextId("weeks"), courseId: args.courseId, title,
      sort: db.weeks.filter((w) => w.courseId === args.courseId).length, createdAt: nowIso() };
    db.weeks.push(row);
    return { id: row.id, message: "Đã thêm tuần/chương." };
  },

  async deleteWeek(args) {
    for (const t of ["materials", "flashcards", "notes"]) {
      for (const r of db[t]) if (r.weekId === args.id) r.weekId = null;
    }
    removeWhere("weeks", (w) => w.id === args.id);
    return okMsg("Đã xóa tuần/chương (tài liệu được giữ lại, chuyển về chưa phân tuần).");
  },

  async listMaterials(args) {
    return { materials: db.materials.filter((m) => m.courseId === args.courseId)
      .sort((a, b) => b.id - a.id)
      .map((m) => ({ id: m.id, weekId: m.weekId ?? null, name: m.name, kind: m.kind, size: m.size,
        extractStatus: m.extractStatus, extractError: m.extractError, charCount: m.charCount,
        pageCount: parseJson(m.pagesJson, []).length, createdAt: m.createdAt })) };
  },

  async getMaterial(args) {
    const m = find("materials", args.id);
    if (!m) throw new Error("Không tìm thấy tài liệu");
    return { id: m.id, name: m.name, kind: m.kind, extractStatus: m.extractStatus,
      extractError: m.extractError, pages: parseJson(m.pagesJson, []), text: m.text,
      fileUrl: m.blobKey ? `/files/${encodeURIComponent(m.blobKey)}` : null,
      highlights: db.highlights.filter((h) => h.materialId === args.id)
        .map((h) => ({ id: h.id, quote: h.quote })) };
  },

  async getSlidePreview(args) {
    const m = args.id != null ? find("materials", args.id)
      : db.materials.find((x) => x.blobKey && x.blobKey === args.blobKey);
    if (!m) throw new Error("Không tìm thấy tài liệu để xem slide. Hãy tải lại trang rồi thử lại.");
    if (m.kind !== "ppt" && m.kind !== "pptx") {
      throw new Error("Chỉ file PPT/PPTX mới xem được dạng slide.");
    }
    return buildSlidePreview(m);
  },

  async getSlideRender(args) {
    const m = args.id != null ? find("materials", args.id)
      : db.materials.find((x) => x.blobKey && x.blobKey === args.blobKey);
    if (!m) throw new Error("Không tìm thấy tài liệu để xem slide. Hãy tải lại trang rồi thử lại.");
    if (m.kind !== "ppt" && m.kind !== "pptx") {
      throw new Error("Chỉ file PPT/PPTX mới xem được dạng slide.");
    }
    return getSlideRenderState(m, { retry: Boolean(args.retry) });
  },

  async uploadMaterial(args) {
    let bytes;
    try { bytes = Buffer.from(args.dataBase64 ?? "", "base64"); } catch {
      throw new Error(`Dữ liệu file ${args.name} bị hỏng khi truyền lên. Hãy chọn lại file và upload lại.`);
    }
    return storeMaterial(args, new Uint8Array(bytes));
  },

  async uploadChunk(args) {
    if (typeof args.uploadId !== "string" || !args.uploadId || args.uploadId.length > 80
      || !Number.isInteger(args.idx) || !Number.isInteger(args.total)
      || args.idx < 0 || args.total < 1 || args.total > 64 || args.idx >= args.total
      || typeof args.dataBase64 !== "string" || args.dataBase64.length > 2_000_000) {
      throw new Error("Chunk upload không hợp lệ. Hãy upload lại file.");
    }
    const cutoff = Date.now() - 24 * 3600 * 1000;
    removeWhere("uploadChunks", (c) => new Date(c.createdAt).getTime() < cutoff);
    removeWhere("uploadChunks", (c) => c.uploadId === args.uploadId && c.idx === args.idx);
    db.uploadChunks.push({ id: nextId("uploadChunks"), uploadId: args.uploadId, idx: args.idx,
      total: args.total, dataBase64: args.dataBase64, createdAt: nowIso() });
    return { ok: true, received: db.uploadChunks.filter((c) => c.uploadId === args.uploadId).length, total: args.total };
  },

  async finalizeUpload(args) {
    const chunks = db.uploadChunks.filter((c) => c.uploadId === args.uploadId).sort((a, b) => a.idx - b.idx);
    const cleanup = () => removeWhere("uploadChunks", (c) => c.uploadId === args.uploadId);
    const total = chunks[0]?.total ?? 0;
    if (!chunks.length || chunks.length !== total || chunks.some((c, i) => c.idx !== i)) {
      cleanup();
      throw new Error(`Upload ${args.name} bị thiếu dữ liệu (nhận ${chunks.length}/${total || "?"} phần). Hãy upload lại file.`);
    }
    const bytes = Buffer.concat(chunks.map((c) => Buffer.from(c.dataBase64, "base64")));
    if (bytes.length !== args.size) {
      cleanup();
      throw new Error(`File ${args.name} nhận được ${fmtMB(bytes.length)} nhưng file gốc là ${fmtMB(args.size)}. Hãy upload lại.`);
    }
    try {
      return await storeMaterial(args, new Uint8Array(bytes));
    } finally { cleanup(); }
  },

  async abortUpload(args) {
    removeWhere("uploadChunks", (c) => c.uploadId === args.uploadId);
    return okMsg("Đã hủy upload dở.");
  },

  async addTextMaterial(args) {
    const text = cleanText(reqStr(args.text, "Nội dung text", 400000));
    if (!args.name?.trim() || !text) throw new Error("Tên và nội dung tài liệu không được để trống.");
    requireCourse(args.courseId);
    requireWeekOfCourse(args.weekId, args.courseId);
    const row = { id: nextId("materials"), courseId: args.courseId, weekId: args.weekId ?? null,
      name: args.name.trim(), kind: "text", mime: "", size: text.length, blobKey: null,
      extractStatus: "ok", extractError: "", pagesJson: JSON.stringify([text]),
      text, charCount: text.length, createdAt: nowIso() };
    db.materials.push(row);
    return { id: row.id, message: "Đã thêm tài liệu dạng text." };
  },

  async updateMaterialText(args) {
    const m = find("materials", args.id);
    if (!m) throw new Error("Không tìm thấy tài liệu");
    const text = cleanText(reqStr(args.text, "Text tài liệu", 400000));
    Object.assign(m, { text, pagesJson: JSON.stringify([text]), charCount: text.length,
      extractStatus: text ? "ok" : "empty", extractError: text ? "" : "Text trống." });
    return okMsg("Đã cập nhật text tài liệu.");
  },

  async moveMaterial(args) {
    const m = find("materials", args.id);
    if (!m) throw new Error("Không tìm thấy tài liệu.");
    requireWeekOfCourse(args.weekId, m.courseId);
    m.weekId = args.weekId ?? null;
    return okMsg("Đã chuyển tài liệu.");
  },

  async deleteMaterial(args) {
    const m = find("materials", args.id);
    if (m?.blobKey) { try { unlinkSync(join(FILES_DIR, m.blobKey)); } catch { /* ignore */ } }
    removeWhere("highlights", (h) => h.materialId === args.id);
    removeWhere("materials", (x) => x.id === args.id);
    return okMsg("Đã xóa tài liệu.");
  },

  async generate(args) { return generateContent(args); },

  async listGenerated(args) {
    return { items: db.generated.filter((g) => g.courseId === args.courseId && (!args.type || g.type === args.type))
      .sort((a, b) => b.id - a.id)
      .map((g) => ({ id: g.id, weekId: g.weekId ?? null, type: g.type, title: g.title,
        scopeLabel: g.scopeLabel, payloadJson: g.payloadJson, createdAt: g.createdAt,
        uiLanguage: g.uiLanguage ?? null })) };
  },

  async updateGenerated(args) {
    JSON.parse(args.payloadJson);
    const row = find("generated", args.id);
    if (row) Object.assign(row, { title: args.title, payloadJson: args.payloadJson, updatedAt: nowIso() });
    return okMsg("Đã lưu chỉnh sửa.");
  },

  async deleteGenerated(args) {
    removeWhere("generated", (g) => g.id === args.id);
    return okMsg("Đã xóa nội dung.");
  },

  async listFlashcards(args) {
    return { cards: db.flashcards.filter((c) => c.courseId === args.courseId)
      .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt))
      .map((c) => ({ id: c.id, weekId: c.weekId ?? null, front: c.front, back: c.back, kind: c.kind,
        concept: c.concept, source: c.source, uiLanguage: c.uiLanguage ?? null, ef: c.ef, intervalDays: c.intervalDays,
        reps: c.reps, lapses: c.lapses, dueAt: c.dueAt })) };
  },

  async saveFlashcard(args) {
    const front = reqStr(args.front, "Mặt trước", 2000).trim();
    const back = reqStr(args.back, "Mặt sau", 4000).trim();
    if (!front || !back) throw new Error("Mặt trước và mặt sau flashcard không được để trống.");
    if (args.id) {
      const row = find("flashcards", args.id);
      if (row) Object.assign(row, { front, back, concept: args.concept ?? "", source: args.source ?? "" });
      return { id: args.id, message: "Đã lưu flashcard." };
    }
    requireCourse(args.courseId);
    requireWeekOfCourse(args.weekId, args.courseId);
    const row = { id: nextId("flashcards"), courseId: args.courseId, weekId: args.weekId ?? null,
      front, back, kind: "manual", concept: args.concept ?? "", source: args.source ?? "",
      ef: 2.5, intervalDays: 0, reps: 0, lapses: 0, dueAt: nowIso(), createdAt: nowIso() };
    db.flashcards.push(row);
    return { id: row.id, message: "Đã thêm flashcard." };
  },

  async deleteFlashcard(args) {
    removeWhere("flashcards", (c) => c.id === args.id);
    return okMsg("Đã xóa flashcard.");
  },

  async reviewFlashcard(args) {
    const card = find("flashcards", args.id);
    if (!card) throw new Error("Không tìm thấy flashcard");
    const q = [1, 3, 4, 5][args.grade] ?? 4;
    let ef = Math.max(1.3, card.ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    let { reps, lapses } = card;
    let interval;
    if (q < 3) {
      reps = 0; lapses += 1; interval = 10 / (60 * 24);
    } else {
      reps += 1;
      interval = reps === 1 ? 1 : reps === 2 ? 3 : Math.max(1, Math.round((card.intervalDays || 1) * ef));
      if (args.grade === 1) interval = Math.max(1, Math.round(interval * 0.7));
      if (args.grade === 3) interval = Math.round(interval * 1.3);
    }
    const dueAt = new Date(Date.now() + interval * 24 * 3600 * 1000).toISOString();
    Object.assign(card, { ef, reps, lapses, intervalDays: interval, dueAt });
    return { dueAt, intervalDays: interval,
      message: interval < 1 ? "Sẽ ôn lại sau 10 phút." : `Ôn lại sau ${interval} ngày.` };
  },

  async saveAttempt(args) {
    requireCourse(args.courseId);
    const row = { id: nextId("attempts"), courseId: args.courseId, generatedId: args.generatedId,
      kind: args.kind, score: args.score, total: args.total, detailJson: args.detailJson ?? "{}",
      createdAt: nowIso() };
    db.attempts.push(row);
    return { id: row.id, message: "Đã lưu kết quả." };
  },

  async listAttempts(args) {
    return { attempts: db.attempts.filter((a) => a.courseId === args.courseId)
      .sort((a, b) => b.id - a.id).slice(0, 100)
      .map((a) => ({ id: a.id, generatedId: a.generatedId, kind: a.kind, score: a.score,
        total: a.total, detailJson: a.detailJson, createdAt: a.createdAt })) };
  },

  async runCode(args) {
    requireCourse(args.courseId);
    if (typeof args.code !== "string" || args.code.length > 100000) throw new Error("Code quá dài hoặc không hợp lệ.");
    const tests = Array.isArray(args.tests) ? args.tests.slice(0, 20) : [];
    if (tests.length) {
      const results = [];
      for (const t of tests) {
        const r = await runCodeOnce(args.language, args.code, t.stdin);
        results.push({ stdin: t.stdin, expected: t.expected, actual: r.stdout, stderr: r.stderr, runner: r.runner,
          pass: r.status === "ok" && normOut(r.stdout) === normOut(t.expected) });
      }
      const passed = results.filter((r) => r.pass).length;
      db.submissions.push({ id: nextId("submissions"), courseId: args.courseId,
        generatedId: args.generatedId ?? null, exerciseIndex: args.exerciseIndex ?? -1,
        language: args.language, code: args.code, stdin: args.stdin ?? "",
        stdout: results.map((r) => r.actual).join("\n---\n").slice(0, 20000),
        stderr: results.map((r) => r.stderr).filter(Boolean).join("\n").slice(0, 20000),
        status: passed === results.length ? "pass" : "fail", passed, total: results.length,
        createdAt: nowIso() });
      return { stdout: results[0]?.actual ?? "", stderr: results[0]?.stderr ?? "",
        status: passed === results.length ? "pass" : "fail", runner: results[0]?.runner ?? "Wandbox",
        results, passed, total: results.length };
    }
    const r = await runCodeOnce(args.language, args.code, args.stdin ?? "");
    db.submissions.push({ id: nextId("submissions"), courseId: args.courseId,
      generatedId: args.generatedId ?? null, exerciseIndex: args.exerciseIndex ?? -1,
      language: args.language, code: args.code, stdin: args.stdin ?? "",
      stdout: r.stdout.slice(0, 20000), stderr: r.stderr.slice(0, 20000),
      status: r.status, passed: 0, total: 0, createdAt: nowIso() });
    return { ...r, results: [], passed: 0, total: 0 };
  },

  async listSubmissions(args) {
    return { submissions: db.submissions.filter((s) => s.courseId === args.courseId)
      .sort((a, b) => b.id - a.id).slice(0, 80)
      .map((s) => ({ id: s.id, generatedId: s.generatedId ?? null, exerciseIndex: s.exerciseIndex,
        language: s.language, code: s.code, status: s.status, passed: s.passed,
        total: s.total, createdAt: s.createdAt })) };
  },

  async listNotes(args) {
    return { notes: db.notes.filter((n) => n.courseId === args.courseId)
      .sort((a, b) => (b.pinned - a.pinned) || (new Date(b.updatedAt) - new Date(a.updatedAt)))
      .map((n) => ({ id: n.id, weekId: n.weekId ?? null, title: n.title, body: n.body,
        pinned: n.pinned === 1, concept: n.concept, updatedAt: n.updatedAt })) };
  },

  async saveNote(args) {
    const values = { courseId: args.courseId, weekId: args.weekId ?? null, title: args.title ?? "",
      body: args.body ?? "", pinned: args.pinned ? 1 : 0, concept: args.concept ?? "", updatedAt: nowIso() };
    requireCourse(args.courseId);
    requireWeekOfCourse(args.weekId, args.courseId);
    if (args.id) {
      const row = find("notes", args.id);
      if (row) Object.assign(row, values);
      return { id: args.id, message: "Đã lưu ghi chú." };
    }
    const row = { id: nextId("notes"), ...values, createdAt: nowIso() };
    db.notes.push(row);
    return { id: row.id, message: "Đã tạo ghi chú." };
  },

  async deleteNote(args) {
    removeWhere("notes", (n) => n.id === args.id);
    return okMsg("Đã xóa ghi chú.");
  },

  async askQuestion(args) {
    const question = reqStr(args.question, "Câu hỏi", 2000).trim();
    if (question.length < 2) throw new Error("Câu hỏi quá ngắn.");
    requireCourse(args.courseId);
    const mats = db.materials.filter((m) => m.courseId === args.courseId);
    const hits = retrieve(mats, question);
    let answer;
    let providerLabel = "";
    if (!hits.length) {
      answer = uiLangOf(args) === "en"
        ? "This subject's materials do not contain a passage directly related to your question (or no material has been uploaded/extracted yet). Check the materials, or ask using the English terms from the slides."
        : "Tài liệu của môn này chưa chứa đoạn nào liên quan trực tiếp tới câu hỏi (hoặc chưa upload/trích xuất được tài liệu). Hãy kiểm tra lại materials, hoặc hỏi bằng thuật ngữ tiếng Anh xuất hiện trong slide.";
    } else {
      const course = find("courses", args.courseId);
      const out = await aiComplete(
        [
          uiLangOf(args) === "en" ? `You are the tutor for "${course?.name ?? ""}". Answer the question directly in clear English, ONLY from the material passages below; no intro/outro, no repeating the question. Main point first, short bullets if needed. Cite the exact [Nguồn: ...] label after each point. If the material is insufficient, say what is missing and put extra knowledge under "Extra explanation (outside the materials)".` : `Bạn là gia sư môn "${course?.name ?? ""}". Trả lời THẲNG vào câu hỏi bằng tiếng Việt dễ hiểu, giữ thuật ngữ Anh kèm dịch lần đầu, CHỈ dựa trên đoạn tài liệu dưới đây; không mở bài/kết bài, không lặp câu hỏi. Ý chính trước, gạch đầu dòng ngắn nếu nhiều ý. Trích nguồn đúng nhãn [Nguồn: ...] sau mỗi ý. Tài liệu không đủ thì nói rõ phần thiếu, kiến thức bổ sung tách dưới tiêu đề "Giải thích thêm (ngoài tài liệu)".`,
          `\nCâu hỏi: ${question}`,
          `\nCác đoạn liên quan:\n${hits.map((h) => `[Nguồn: ${h.source}]\n${h.text}`).join("\n\n")}`,
        ].join("\n"),
        obj({ answer: str }), [],
        { kind: "qa", thinkingLevel: "low", maxOutputTokens: geminiMaxOutputTokens("qa") },
      );
      providerLabel = out.label;
      answer = `${out.data.answer}\n\n— ${uiLangOf(args) === "en" ? "Answered by" : "Trả lời bằng"} ${out.label}${fallbackNote(out)}`;
    }
    const sources = hits.map((h) => ({ source: h.source, excerpt: h.text.slice(0, 500) }));
    const row = { id: nextId("qa"), courseId: args.courseId, question, answer,
      sourcesJson: JSON.stringify(sources), createdAt: nowIso() };
    db.qa.push(row);
    return { id: row.id, answer, providerLabel, sources };
  },

  async listQa(args) {
    return { items: db.qa.filter((q) => q.courseId === args.courseId)
      .sort((a, b) => b.id - a.id).slice(0, 50)
      .map((r) => ({ id: r.id, question: r.question, answer: r.answer,
        sources: parseJson(r.sourcesJson, []), createdAt: r.createdAt })) };
  },

  async listChats(args) {
    requireCourse(args.courseId);
    migrateLegacyQa(args.courseId);
    return {
      threads: db.chatThreads.filter((t) => t.courseId === args.courseId)
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).map(publicChatThread),
      weeks: db.weeks.filter((w) => w.courseId === args.courseId)
        .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id)
        .map((w) => ({ id: w.id, title: w.title })),
      materials: db.materials.filter((m) => m.courseId === args.courseId)
        .sort((a, b) => b.id - a.id)
        .map((m) => ({ id: m.id, weekId: m.weekId ?? null, name: m.name, kind: m.kind,
          extractStatus: m.extractStatus, charCount: m.charCount ?? (m.text ?? "").length })),
      suggestions: chatSuggestions(args.courseId),
    };
  },

  async getChat(args) {
    requireCourse(args.courseId);
    const thread = find("chatThreads", args.threadId);
    if (!thread || thread.courseId !== args.courseId) throw new Error("Không tìm thấy cuộc trò chuyện.");
    return { thread: publicChatThread(thread),
      messages: db.chatMessages.filter((m) => m.threadId === thread.id)
        .sort((a, b) => a.id - b.id).map(publicChatMessage) };
  },

  async createChat(args) {
    requireCourse(args.courseId);
    const scopeType = ["course", "week", "material"].includes(args.scopeType) ? args.scopeType : "course";
    const scopeId = scopeType === "course" ? null : (Number.isInteger(args.scopeId) ? args.scopeId : null);
    chatScopeMaterials(args.courseId, scopeType, scopeId);
    const materialId = Number.isInteger(args.materialId) ? args.materialId : null;
    if (materialId != null) {
      const mat = find("materials", materialId);
      if (!mat || mat.courseId !== args.courseId) throw new Error("Tài liệu không thuộc môn này.");
    }
    const thread = { id: nextId("chatThreads"), courseId: args.courseId, materialId,
      title: reqStr(args.title ?? "Cuộc trò chuyện mới", "Tên cuộc trò chuyện", 160).trim() || "Cuộc trò chuyện mới",
      scopeType, scopeId, allowExternal: Boolean(args.allowExternal),
      createdAt: nowIso(), updatedAt: nowIso() };
    db.chatThreads.push(thread);
    return { thread: publicChatThread(thread), messages: [] };
  },

  async renameChat(args) {
    const thread = find("chatThreads", args.threadId);
    if (!thread || thread.courseId !== args.courseId) throw new Error("Không tìm thấy cuộc trò chuyện.");
    const title = reqStr(args.title, "Tên cuộc trò chuyện", 160).trim();
    if (!title) throw new Error("Tên cuộc trò chuyện không được để trống.");
    thread.title = title; thread.updatedAt = nowIso();
    return { thread: publicChatThread(thread) };
  },

  async deleteChat(args) {
    const thread = find("chatThreads", args.threadId);
    if (!thread || thread.courseId !== args.courseId) throw new Error("Không tìm thấy cuộc trò chuyện.");
    removeWhere("chatMessages", (m) => m.threadId === thread.id);
    removeWhere("chatThreads", (t) => t.id === thread.id);
    return okMsg("Đã xóa cuộc trò chuyện.");
  },

  async sendChat(args) {
    const question = reqStr(args.question, "Câu hỏi", 4000).trim();
    if (question.length < 2) throw new Error("Câu hỏi quá ngắn.");
    const course = requireCourse(args.courseId);
    const scopeType = ["course", "week", "material"].includes(args.scopeType) ? args.scopeType : "course";
    const scopeId = scopeType === "course" ? null : (Number.isInteger(args.scopeId) ? args.scopeId : null);
    const { mats, label: scopeLabel } = chatScopeMaterials(args.courseId, scopeType, scopeId);
    const allowExternal = Boolean(args.allowExternal);
    let thread = args.threadId != null ? find("chatThreads", args.threadId) : null;
    if (args.threadId != null && (!thread || thread.courseId !== args.courseId)) {
      throw new Error("Không tìm thấy cuộc trò chuyện.");
    }
    const viewerMaterialId = Number.isInteger(args.materialId) ? args.materialId : null;
    const viewerMaterial = viewerMaterialId != null ? find("materials", viewerMaterialId) : null;
    if (viewerMaterialId != null && (!viewerMaterial || viewerMaterial.courseId !== args.courseId)) {
      throw new Error("Tài liệu đang xem không thuộc môn này.");
    }
    if (!thread) {
      thread = { id: nextId("chatThreads"), courseId: args.courseId, materialId: viewerMaterialId,
        title: viewerMaterial ? `Hỏi: ${viewerMaterial.name}`.slice(0, 80) : question.slice(0, 80),
        scopeType, scopeId, allowExternal,
        createdAt: nowIso(), updatedAt: nowIso() };
      db.chatThreads.push(thread);
    }
    const prior = db.chatMessages.filter((m) => m.threadId === thread.id)
      .sort((a, b) => a.id - b.id);
    const historyText = prior.slice(-6)
      .map((m) => `${m.role === "user" ? "Người học" : "Trợ lý"}: ${String(m.content).slice(0, 900)}`)
      .join("\n");
    const userMsg = { id: nextId("chatMessages"), threadId: thread.id, courseId: args.courseId,
      role: "user", content: question, sourcesJson: "[]", providerLabel: "", createdAt: nowIso() };
    db.chatMessages.push(userMsg);
    if (prior.length === 0 && thread.title === "Cuộc trò chuyện mới") thread.title = question.slice(0, 80);
    thread.scopeType = scopeType; thread.scopeId = scopeId; thread.allowExternal = allowExternal;
    if (viewerMaterialId != null) thread.materialId = viewerMaterialId;
    thread.updatedAt = nowIso();

    const readable = mats.filter((m) => String(m.text ?? "").trim());
    let hits = retrieve(readable, question, 8, historyText);
    // Chat trong trình xem tài liệu: trang/slide đang xem luôn là ngữ cảnh
    // đầu tiên để trả lời được "slide này/trang này" và trích đúng vị trí.
    const currentPage = Number.isInteger(args.currentPage) && args.currentPage > 0 ? args.currentPage : null;
    if (viewerMaterial && currentPage) {
      const pages = parseJson(viewerMaterial.pagesJson, []);
      const pageText = String(pages[currentPage - 1] ?? "").trim();
      const isSlide = viewerMaterial.kind === "ppt" || viewerMaterial.kind === "pptx";
      if (pageText) {
        const current = { materialId: viewerMaterial.id, materialName: viewerMaterial.name,
          kind: viewerMaterial.kind, page: currentPage,
          source: `${viewerMaterial.name} · ${isSlide ? "slide" : "trang"} ${currentPage}`,
          text: pageText.slice(0, 1800), score: 999 };
        hits = [current, ...hits.filter((h) => !(h.materialId === viewerMaterial.id && h.page === currentPage))].slice(0, 8);
      }
    }
    const sources = hits.map((h, i) => ({ index: i + 1, materialId: h.materialId,
      materialName: h.materialName, kind: h.kind, page: h.page, source: h.source,
      excerpt: h.text.slice(0, 700) }));
    const en = uiLangOf(args) === "en";
    let answer, providerLabel = "";
    if (!hits.length && !allowExternal) {
      answer = en
        ? `I could not find this in the selected materials (${scopeLabel}). I will not guess beyond the uploaded documents. Try the exact term used in the slides, widen the scope, or turn on “Expand beyond the materials”.`
        : `Em không tìm thấy nội dung này trong phạm vi tài liệu đã chọn (${scopeLabel}) nên không suy đoán ngoài tài liệu đã upload. Anh thử dùng đúng thuật ngữ trong slide, mở rộng phạm vi, hoặc bật “Mở rộng ngoài tài liệu”.`;
    } else {
      const system = en
        ? `You are a study tutor for "${course.name}". Answer in clear English. Use the conversation history only to resolve follow-up references. For material-based claims, use ONLY the numbered passages and cite them inline like [1], [2]. Never invent a citation. If passages are insufficient, say exactly what is missing. ${allowExternal ? "After the material-based part, you may add a clearly separated section titled \"Outside the materials\" for general knowledge; never present it as coming from the documents." : "Do not add knowledge outside the passages."} Be direct and concise; short bullets when useful.`
        : `Bạn là gia sư môn "${course.name}". Trả lời bằng tiếng Việt dễ hiểu, giữ thuật ngữ tiếng Anh kèm giải thích ngắn khi cần. Dùng lịch sử hội thoại chỉ để hiểu câu hỏi nối tiếp. Mọi khẳng định dựa trên tài liệu chỉ được lấy từ các đoạn đánh số và phải trích dẫn ngay trong câu dạng [1], [2]. Không bịa trích dẫn. Nếu tài liệu chưa đủ, nói rõ còn thiếu gì. ${allowExternal ? "Sau phần dựa trên tài liệu, có thể thêm mục tách riêng tiêu đề \"Ngoài tài liệu\" cho kiến thức chung; tuyệt đối không trình bày phần đó như nội dung tài liệu." : "Không bổ sung kiến thức ngoài các đoạn tài liệu."} Trả lời thẳng, gọn; dùng gạch đầu dòng ngắn khi nhiều ý.`;
      const prompt = [
        system,
        historyText ? `\nLịch sử hội thoại gần đây:\n${historyText}` : "",
        `\nPhạm vi tài liệu: ${scopeLabel}`,
        viewerMaterial && currentPage
          ? `Người học đang xem ${viewerMaterial.kind === "ppt" || viewerMaterial.kind === "pptx" ? "slide" : "trang"} ${currentPage} của ${viewerMaterial.name}; đoạn [1] là trang/slide hiện tại. Khi câu hỏi nói "slide này/trang này/đoạn này" hãy hiểu là vị trí đó.`
          : "",
        hits.length
          ? `\nCác đoạn tài liệu liên quan:\n${hits.map((h, i) => `[${i + 1}] ${h.source}\n${h.text}`).join("\n\n")}`
          : "\nKhông tìm thấy đoạn tài liệu liên quan trong phạm vi đã chọn.",
        `\nCâu hỏi hiện tại: ${question}`,
      ].join("\n");
      saveDb(); // giữ câu hỏi kể cả khi provider lỗi/hết quota
      const out = await aiComplete(prompt, obj({ answer: str }), [],
        { kind: "qa", thinkingLevel: "low", maxOutputTokens: geminiMaxOutputTokens("qa") });
      providerLabel = out.label;
      answer = String(out.data.answer ?? "").trim();
      if (!answer) throw new Error("AI trả về câu trả lời rỗng. Hãy thử lại.");
      if (out.fellBack) answer += `\n\n— ${en ? "Answered by" : "Trả lời bằng"} ${out.label}${fallbackNote(out)}`;
    }
    const assistantMsg = { id: nextId("chatMessages"), threadId: thread.id, courseId: args.courseId,
      role: "assistant", content: answer, sourcesJson: JSON.stringify(sources),
      providerLabel, createdAt: nowIso() };
    db.chatMessages.push(assistantMsg);
    thread.updatedAt = nowIso();
    return { thread: publicChatThread(thread), userMessage: publicChatMessage(userMsg),
      message: publicChatMessage(assistantMsg), sources, providerLabel, scopeLabel };
  },

  async feynman(args) {
    requireCourse(args.courseId);
    reqStr(args.explanation ?? "", "Bài giảng", 20000);
    const mats = db.materials.filter((m) => m.courseId === args.courseId);
    const hits = retrieve(mats, `${args.topic} ${(args.explanation ?? "").slice(0, 500)}`, 10);
    const { corpus, totalChars } = buildCorpus(mats, providerProfile(settings.provider).corpusCap);
    if (totalChars < 200) throw new Error("Môn này chưa có đủ tài liệu trích xuất để đối chiếu. Hãy upload materials trước.");
    const context = hits.length
      ? hits.map((h) => `[Nguồn: ${h.source}]\n${h.text}`).join("\n\n")
      : corpus.slice(0, 30000);
    const out = await aiComplete(
      [
        `Sinh viên đang dùng kỹ thuật Feynman: tự giảng lại chủ đề "${args.topic}". Đối chiếu bài giảng của sinh viên với tài liệu môn học dưới đây.`,
        uiLangOf(args) === "en" ? `Reply entirely in English. covered: points explained correctly, one short phrase each. missing: important points not mentioned, why in at most 1 sentence + source. misconceptions: wrong/unclear points, say what is wrong and what is correct, 1-2 sentences each. verdict: at most 2 direct sentences + what to review. No filler praise. Base everything only on the materials; if they do not cover the topic, say so in the verdict.` : `covered: ý đã nói đúng, mỗi ý 1 cụm ngắn. missing: ý quan trọng chưa nhắc, why tối đa 1 câu + nguồn. misconceptions: chỗ sai/mơ hồ, chỉ rõ sai ở đâu và đúng là gì, mỗi mục 1-2 câu. verdict: tối đa 2 câu thẳng thắn + phần cần ôn lại. Không khen/dẫn dắt thừa. Chỉ dựa trên tài liệu; tài liệu không đề cập chủ đề thì nói rõ trong verdict.`,
        `\nBài giảng của sinh viên:\n${args.explanation}`,
        `\nTài liệu:\n${context}`,
      ].join("\n"),
      obj({ covered: strArr, missing: arrOf(obj({ concept: str, why: str, source: str })),
        misconceptions: strArr, verdict: str }), [],
      { kind: "feynman", thinkingLevel: "low", maxOutputTokens: geminiMaxOutputTokens("feynman") },
    );
    return { covered: out.data.covered ?? [], missing: out.data.missing ?? [],
      misconceptions: out.data.misconceptions ?? [],
      verdict: `${out.data.verdict ?? ""}${fallbackNote(out)}`, providerLabel: out.label };
  },

  async addHighlight(args) {
    requireCourse(args.courseId);
    const mat = find("materials", args.materialId);
    if (!mat || mat.courseId !== args.courseId) throw new Error("Tài liệu không thuộc môn này.");
    const row = { id: nextId("highlights"), courseId: args.courseId, materialId: args.materialId,
      quote: args.quote, createdAt: nowIso() };
    db.highlights.push(row);
    return { id: row.id, message: "Đã lưu đoạn highlight." };
  },

  async deleteHighlight(args) {
    removeWhere("highlights", (h) => h.id === args.id);
    return okMsg("Đã xóa highlight.");
  },

  async dashboard(args) {
    const mats = db.materials.filter((m) => m.courseId === args.courseId);
    const cards = db.flashcards.filter((c) => c.courseId === args.courseId);
    const attempts = db.attempts.filter((a) => a.courseId === args.courseId).sort((a, b) => b.id - a.id);
    const gens = db.generated.filter((g) => g.courseId === args.courseId);
    const subs = db.submissions.filter((s) => s.courseId === args.courseId);
    const weak = new Map();
    for (const a of attempts) {
      const detail = parseJson(a.detailJson, {});
      for (const [concept, v] of Object.entries(detail.perConcept ?? {})) {
        const cur = weak.get(concept) ?? { wrong: 0, total: 0 };
        cur.wrong += v.total - v.correct;
        cur.total += v.total;
        weak.set(concept, cur);
      }
    }
    for (const c of cards) {
      if (c.lapses > 0 && c.concept) {
        const cur = weak.get(c.concept) ?? { wrong: 0, total: 0 };
        cur.wrong += c.lapses;
        cur.total += c.lapses + c.reps;
        weak.set(c.concept, cur);
      }
    }
    let totalExercises = 0;
    let doneExercises = 0;
    const doneKeys = new Set(subs.filter((s) => s.status === "pass").map((s) => `${s.generatedId}:${s.exerciseIndex}`));
    for (const g of gens.filter((x) => x.type === "exercises")) {
      const n = parseJson(g.payloadJson, {}).exercises?.length ?? 0;
      totalExercises += n;
      for (let i = 0; i < n; i++) if (doneKeys.has(`${g.id}:${i}`)) doneExercises += 1;
    }
    const now = Date.now();
    return {
      dueCards: cards.filter((c) => new Date(c.dueAt).getTime() <= now).length,
      totalCards: cards.length, materialCount: mats.length,
      weakConcepts: [...weak.entries()].map(([concept, v]) => ({ concept, ...v }))
        .filter((w) => w.wrong > 0)
        .sort((a, b) => b.wrong / Math.max(1, b.total) - a.wrong / Math.max(1, a.total)).slice(0, 8),
      unfinishedExercises: totalExercises - doneExercises, totalExercises,
      recentAttempts: attempts.slice(0, 5).map((a) => ({ kind: a.kind, score: a.score, total: a.total, createdAt: a.createdAt })),
    };
  },

  async searchAll(args) {
    const needle = (args.q ?? "").trim().toLowerCase();
    if (needle.length < 2) return { results: [] };
    const courseName = (id) => find("courses", id)?.name ?? "";
    const snippet = (text) => {
      const i = (text ?? "").toLowerCase().indexOf(needle);
      return i < 0 ? (text ?? "").slice(0, 160) : `…${text.slice(Math.max(0, i - 60), i + 120)}…`;
    };
    const results = [];
    for (const c of db.courses) if (c.name.toLowerCase().includes(needle) || (c.code ?? "").toLowerCase().includes(needle))
      results.push({ kind: "course", courseId: c.id, courseName: c.name, title: c.name, snippet: c.code ?? "", refId: c.id });
    for (const m of db.materials) if (m.name.toLowerCase().includes(needle) || (m.text ?? "").toLowerCase().includes(needle))
      results.push({ kind: "material", courseId: m.courseId, courseName: courseName(m.courseId), title: m.name, snippet: snippet(m.text), refId: m.id });
    for (const n of db.notes) if (`${n.title ?? ""} ${n.body ?? ""}`.toLowerCase().includes(needle))
      results.push({ kind: "note", courseId: n.courseId, courseName: courseName(n.courseId), title: n.title || "Ghi chú", snippet: snippet(n.body), refId: n.id });
    for (const f of db.flashcards) if (`${f.front ?? ""} ${f.back ?? ""} ${f.concept ?? ""}`.toLowerCase().includes(needle))
      results.push({ kind: "flashcard", courseId: f.courseId, courseName: courseName(f.courseId), title: f.front.slice(0, 90), snippet: snippet(f.back), refId: f.id });
    for (const g of db.generated) if (g.title.toLowerCase().includes(needle))
      results.push({ kind: g.type, courseId: g.courseId, courseName: courseName(g.courseId), title: g.title, snippet: g.scopeLabel, refId: g.id });
    return { results: results.slice(0, 60) };
  },

  async getAiSettings() { return settingsView(); },

  async getAiProgress() { return publicAiProgress(); },

  async saveAiSettings(args) {
    const model = reqStr(args.geminiModel, "Tên model", 80).trim();
    if (!/^[a-z0-9][a-z0-9.\-]*$/.test(model)) throw new Error("Tên model Gemini không hợp lệ.");
    const next = { ...settings, provider: args.provider === "gemini" ? "gemini" : "builtin",
      geminiModel: model, fallback: Boolean(args.fallback),
      geminiApiKey: args.apiKey?.trim() ? args.apiKey.trim() : settings.geminiApiKey };
    if (next.provider === "gemini" && !next.geminiApiKey) {
      throw new Error("Chưa có Gemini API key. Dán key của bạn vào ô API key rồi lưu, hoặc chọn Ollama (local).");
    }
    settings = next;
    saveSettings();
    if (next.provider === "gemini" && args.apiKey?.trim()) {
      const test = await actions.testGeminiConnection({ apiKey: next.geminiApiKey, geminiModel: next.geminiModel });
      return settingsView(test.ok
        ? `Đã lưu key mới và kiểm tra thành công — Gemini ĐANG ACTIVE (${next.geminiModel}).`
        : `Đã lưu key mới nhưng kiểm tra thất bại — KEY LỖI: ${test.message}`);
    }
    return settingsView(next.provider === "gemini"
      ? `Đã lưu: Gemini ĐANG ACTIVE · ${next.geminiModel}.`
      : `Đã lưu: dùng ${BUILTIN_LABEL} (model ${settings.ollamaModel}).${next.geminiApiKey ? " Key Gemini vẫn đã lưu, chưa chọn." : ""}`);
  },

  async deleteGeminiKey() {
    settings = { ...settings, geminiApiKey: "", provider: "builtin", lastGeminiTest: null };
    saveSettings();
    return settingsView(`Đã xóa Gemini API key, chuyển về ${BUILTIN_LABEL}.`);
  },

  async testGeminiConnection(args) {
    const key = args.apiKey?.trim() || settings.geminiApiKey;
    const model = args.geminiModel?.trim() || settings.geminiModel;
    if (!key) return { ok: false, model, message: "Chưa có API key để kiểm tra. Dán key vào ô API key rồi bấm Kiểm tra kết nối." };
    const startedAt = Date.now();
    try {
      const out = await geminiComplete("Reply with exactly: OK", {
        kind: "test", apiKey: key, model, thinkingLevel: "low",
        maxOutputTokens: geminiMaxOutputTokens("test"), stream: false,
        attemptTimeouts: [45_000, 45_000], switchModelOnRetry: false,
      });
      const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      recordGeminiTest(key, model, true, `Kết nối thành công sau ${secs} giây.`);
      return { ok: true, model, elapsedSec: secs, attempts: out.attempts,
        message: `Kết nối Gemini thành công với model ${model} sau ${secs} giây${out.attempts > 1 ? " (lần thử lại)" : ""}. Bấm Lưu để áp dụng.` };
    } catch (e) {
      const message = sanitizeAiDetail(e?.message ?? String(e), key);
      recordGeminiTest(key, model, false, message);
      return { ok: false, model, elapsedSec: Math.round((Date.now() - startedAt) / 1000), message };
    }
  },


  // Provider free/custom + ưu tiên tốc độ + thứ tự dự phòng.
  async saveProviderSettings(args) {
    const next = { ...settings, providers: { ...settings.providers } };
    if (typeof args.speedPriority === "boolean") next.speedPriority = args.speedPriority;
    if (typeof args.fallback === "boolean") next.fallback = args.fallback;
    if (Array.isArray(args.fallbackOrder)) {
      next.fallbackOrder = [...new Set(args.fallbackOrder.filter((id) => PROVIDER_IDS.includes(id)))];
    }
    if (args.providers && typeof args.providers === "object") {
      for (const id of Object.keys(OPENAI_PROVIDERS)) {
        const incoming = args.providers[id];
        if (!incoming || typeof incoming !== "object") continue;
        const cfg = { ...next.providers[id] };
        if (incoming.apiKey === null) { cfg.apiKey = ""; cfg.lastTest = null; }
        else if (typeof incoming.apiKey === "string" && incoming.apiKey.trim()) cfg.apiKey = incoming.apiKey.trim();
        if (typeof incoming.model === "string" && incoming.model.trim()) cfg.model = incoming.model.trim().slice(0, 160);
        if (typeof incoming.baseUrl === "string") cfg.baseUrl = incoming.baseUrl.trim().slice(0, 300);
        if (typeof incoming.accountId === "string") cfg.accountId = incoming.accountId.trim().slice(0, 120);
        next.providers[id] = cfg;
      }
    }
    if (typeof args.provider === "string" && PROVIDER_IDS.includes(args.provider)) {
      next.provider = args.provider;
    }
    settings = next;
    if (args.provider && !providerConfigured(settings.provider)) {
      saveSettings();
      return settingsView(`Đã lưu cấu hình, nhưng ${providerLabelText(settings.provider)} chưa đủ key/model nên chưa dùng được. Nhập key rồi bấm Lưu & kiểm tra.`);
    }
    saveSettings();
    // Lưu key mới cho 1 provider thì kiểm tra luôn provider đó.
    const testId = typeof args.testProvider === "string" && OPENAI_PROVIDERS[args.testProvider]
      ? args.testProvider : "";
    if (testId && settings.providers[testId].apiKey) {
      const test = await actions.testProviderConnection({ provider: testId });
      return settingsView(test.ok
        ? `Đã lưu và kiểm tra thành công — ${providerLabelText(testId)} sẵn sàng (${test.model}).`
        : `Đã lưu nhưng kiểm tra ${providerLabelText(testId)} thất bại: ${test.message}`);
    }
    return settingsView(`Đã lưu cài đặt AI. Provider chính: ${providerLabelText(settings.provider)} · ${providerModelOf(settings.provider)}${settings.speedPriority ? " · Ưu tiên tốc độ BẬT" : ""}.`);
  },

  async testProviderConnection(args) {
    const id = args.provider;
    if (!OPENAI_PROVIDERS[id]) return { ok: false, message: "Provider không hợp lệ." };
    const cfg = { ...settings.providers[id],
      apiKey: args.apiKey?.trim() || settings.providers[id].apiKey,
      model: args.model?.trim() || settings.providers[id].model,
      baseUrl: args.baseUrl?.trim() ?? settings.providers[id].baseUrl,
      accountId: args.accountId?.trim() ?? settings.providers[id].accountId };
    if (!cfg.apiKey) return { ok: false, model: cfg.model, message: `Chưa có API key ${providerLabelText(id)} để kiểm tra.` };
    if (!cfg.model) return { ok: false, model: "", message: `Chưa nhập model cho ${providerLabelText(id)}.` };
    const startedAt = Date.now();
    try {
      if (id === "claude") {
        await anthropicComplete("Reply with exactly: OK", {
          model: cfg.model, apiKey: cfg.apiKey, maxOutputTokens: 1024, kind: "test",
        });
      } else {
        await openAiComplete(id, "Reply with exactly: OK", {
          model: cfg.model, apiKey: cfg.apiKey, cfgOverride: cfg,
          maxOutputTokens: 1024, kind: "test",
        });
      }
      const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      if (cfg.apiKey === settings.providers[id].apiKey) {
        settings.providers[id].lastTest = { at: nowIso(), ok: true, model: cfg.model,
          keyHint: `••••${cfg.apiKey.slice(-4)}`, message: `Kết nối thành công sau ${secs} giây.` };
        saveSettings();
      }
      return { ok: true, model: cfg.model, elapsedSec: secs,
        message: `Kết nối ${providerLabelText(id)} thành công với model ${cfg.model} sau ${secs} giây.` };
    } catch (e) {
      const message = sanitizeAiDetail(e?.message ?? String(e), cfg.apiKey);
      if (cfg.apiKey === settings.providers[id].apiKey) {
        settings.providers[id].lastTest = { at: nowIso(), ok: false, model: cfg.model,
          keyHint: `••••${cfg.apiKey.slice(-4)}`, message: message.slice(0, 300) };
        saveSettings();
      }
      return { ok: false, model: cfg.model, message };
    }
  },

  /* ----- tự cập nhật từ GitHub Releases ----- */
  async getAppInfo() {
    return { version: APP_VERSION, desktop: IS_DESKTOP, portable: Boolean(PORTABLE_EXE),
      installKind: INSTALL_KIND, canSelfUpdate: CAN_SELF_UPDATE,
      releasesPage: RELEASES_PAGE, updateState: publicUpdateState(),
      pendingUpdate: pendingUpdateView() };
  },

  async checkUpdate() {
    const info = await checkForUpdate();
    return { ...info, version: APP_VERSION, desktop: IS_DESKTOP, portable: Boolean(PORTABLE_EXE),
      installKind: INSTALL_KIND, canSelfUpdate: CAN_SELF_UPDATE,
      releasesPage: RELEASES_PAGE };
  },

  async downloadUpdate() {
    if (!CAN_SELF_UPDATE) {
      return { started: false, manual: true, releasesPage: RELEASES_PAGE,
        message: "Bản này không tự cập nhật được (bản thư mục/local web). Hãy tải StudyApp-Setup từ trang Releases và cài đặt — dữ liệu giữ nguyên." };
    }
    if (updateJob.state === "downloading") return { started: true, message: "Đang tải bản cập nhật…" };
    const info = updateCache?.hasUpdate ? updateCache : await checkForUpdate();
    if (!info.hasUpdate || !info.asset) {
      return { started: false, message: info.message || "Chưa có bản mới để tải." };
    }
    startUpdateDownload(info).catch(() => { /* lỗi đã ghi vào updateJob */ });
    return { started: true, message: `Đang tải StudyApp v${info.latestVersion}…` };
  },

  async getUpdateStatus() { return publicUpdateState(); },

  // Chạy lại bộ cài đã tải từ lần cập nhật thất bại (không tải lại).
  async retryUpdateInstall() {
    const pending = readPendingUpdate();
    const view = pendingUpdateView();
    if (!pending || !view || view.state !== "failed") {
      return { started: false, message: "Không có lần cập nhật thất bại nào để chạy lại." };
    }
    if (!view.exeExists) {
      return { started: false, manual: true, releasesPage: RELEASES_PAGE,
        message: "Bộ cài đã tải không còn trên máy. Hãy tải bản mới thủ công từ trang Releases rồi cài đè — dữ liệu học giữ nguyên." };
    }
    const attempt = (pending.attempts ?? 1) + 1;
    const requestedAt = nowIso();
    writePendingUpdate({
      ...pending, attempts: attempt, state: "requested",
      requestedAt, launchedAt: null, installerPid: null,
    });
    writeFileSync(UPDATE_FLAG_PATH, JSON.stringify({
      exePath: pending.exePath, version: pending.targetVersion,
      kind: pending.kind, mode: pending.mode, attempt, requestedAt,
    }, null, 2));
    appendUpdateLog(`người dùng bấm chạy lại bộ cài v${pending.targetVersion} (attempt ${attempt}): ${pending.exePath}`);
    updateJob = { state: "ready", percent: 100, version: pending.targetVersion,
      filePath: pending.exePath,
      message: `Đang mở lại bộ cài StudyApp v${pending.targetVersion}… App sẽ đóng khi bộ cài đã khởi động và tự mở bản mới sau khi cài xong.` };
    return { started: true, message: updateJob.message };
  },

  async exportAll() {
    const strip = (rows) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "blobKey")));
    return { json: JSON.stringify({
      app: "app-hoc-tap", version: 2, exportedAt: nowIso(),
      courses: db.courses, weeks: db.weeks, materials: strip(db.materials),
      generated: db.generated, flashcards: db.flashcards, attempts: db.attempts, notes: db.notes,
      qa: db.qa, chatThreads: db.chatThreads, chatMessages: db.chatMessages,
    }, null, 2) };
  },

  async importAll(args) {
    const data = parseJson(args.json ?? "", null);
    const tables = ["courses", "weeks", "materials", "generated", "flashcards", "attempts", "notes", "qa", "chatThreads", "chatMessages"];
    if (!data || typeof data !== "object") throw new Error("File không đúng định dạng backup của app. Dữ liệu hiện tại chưa bị thay đổi.");
    for (const t of tables) {
      if (data[t] !== undefined && (!Array.isArray(data[t]) || data[t].some((r) => !r || typeof r !== "object"))) {
        throw new Error(`File backup hỏng ở phần "${t}". Dữ liệu hiện tại chưa bị thay đổi.`);
      }
    }
    if (!Array.isArray(data.courses) || data.courses.some((c) => typeof c.name !== "string")) {
      throw new Error("File không đúng định dạng backup của app. Dữ liệu hiện tại chưa bị thay đổi.");
    }
    // Chuẩn hóa từng dòng: backup thiếu trường/sai kiểu không được làm crash app sau này.
    const S = (v, d = "") => (typeof v === "string" ? v : d);
    const N = (v, d = 0) => (Number.isFinite(v) ? v : d);
    const withIds = (rows) => {
      const seen = new Set();
      let next = rows.reduce((mx, r) => Math.max(mx, Number.isInteger(r.id) ? r.id : 0), 0);
      return rows.map((r) => {
        let id = r.id;
        if (!Number.isInteger(id) || id <= 0 || seen.has(id)) id = ++next;
        seen.add(id);
        return { ...r, id };
      });
    };
    const norm = (rows) => withIds((rows ?? []).map((r) => ({ ...r })));
    db.courses = norm(data.courses).map((c) => {
      const { semesterId, ...rest } = c;
      return { code: "", teacher: "", goal: "", language: "python", examFormat: "mixed",
        depth: "both", color: "", sort: 0, createdAt: nowIso(), ...rest, name: S(c.name, "Môn học") };
    });
    db.weeks = norm(data.weeks).map((w) => ({ title: S(w.title, "Tuần"), sort: N(w.sort), ...w, title: S(w.title, "Tuần") }));
    db.materials = norm(data.materials).map((m) => {
      const text = S(m.text);
      let pages = parseJson(m.pagesJson, null);
      if (!Array.isArray(pages) || pages.some((x) => typeof x !== "string")) pages = text ? [text] : [];
      return { weekId: null, kind: "text", mime: "", size: text.length, extractStatus: text ? "ok" : "empty",
        extractError: "", createdAt: nowIso(), ...m, name: S(m.name, "Tài liệu"), text,
        pagesJson: JSON.stringify(pages), charCount: text.length, blobKey: null };
    });
    db.generated = norm(data.generated).map((g) => ({ weekId: null, scopeLabel: "", createdAt: nowIso(),
      updatedAt: nowIso(), ...g, type: S(g.type, "summary"), title: S(g.title, "Nội dung"),
      payloadJson: typeof g.payloadJson === "string" && parseJson(g.payloadJson, null) ? g.payloadJson : "{}" }));
    db.flashcards = norm(data.flashcards).map((c) => ({ weekId: null, kind: "qa", concept: "", source: "",
      ef: 2.5, intervalDays: 0, reps: 0, lapses: 0, dueAt: nowIso(), createdAt: nowIso(), ...c,
      front: S(c.front), back: S(c.back), concept: S(c.concept), source: S(c.source),
      ef: Math.max(1.3, N(c.ef, 2.5)), intervalDays: N(c.intervalDays), reps: N(c.reps), lapses: N(c.lapses),
      dueAt: Number.isNaN(Date.parse(c.dueAt)) ? nowIso() : c.dueAt }));
    db.attempts = norm(data.attempts).map((a) => ({ generatedId: null, kind: "quiz", score: 0, total: 0,
      detailJson: "{}", createdAt: nowIso(), ...a, score: N(a.score), total: N(a.total),
      detailJson: typeof a.detailJson === "string" ? a.detailJson : "{}" }));
    db.notes = norm(data.notes).map((n) => ({ weekId: null, title: "", body: "", pinned: 0, concept: "",
      createdAt: nowIso(), updatedAt: nowIso(), ...n, title: S(n.title), body: S(n.body),
      pinned: n.pinned ? 1 : 0, concept: S(n.concept) }));
    db.qa = norm(data.qa).map((q) => ({ id: q.id, courseId: N(q.courseId), question: S(q.question),
      answer: S(q.answer), sourcesJson: typeof q.sourcesJson === "string" ? q.sourcesJson : "[]",
      createdAt: S(q.createdAt, nowIso()) }));
    db.chatThreads = norm(data.chatThreads).map((t) => ({ id: t.id, courseId: N(t.courseId),
      materialId: Number.isInteger(t.materialId) ? t.materialId : null,
      title: S(t.title, "Cuộc trò chuyện"), scopeType: ["course", "week", "material"].includes(t.scopeType) ? t.scopeType : "course",
      scopeId: Number.isInteger(t.scopeId) ? t.scopeId : null, allowExternal: Boolean(t.allowExternal),
      createdAt: S(t.createdAt, nowIso()), updatedAt: S(t.updatedAt, nowIso()) }));
    db.chatMessages = norm(data.chatMessages).map((m) => ({ id: m.id, threadId: N(m.threadId), courseId: N(m.courseId),
      role: m.role === "user" ? "user" : "assistant", content: S(m.content),
      sourcesJson: typeof m.sourcesJson === "string" ? m.sourcesJson : "[]",
      providerLabel: S(m.providerLabel), createdAt: S(m.createdAt, nowIso()) }));
    db.highlights = []; db.submissions = []; db.genCache = [];
    for (const t of TABLES) {
      db.seq[t] = db[t].reduce((mx, r) => Math.max(mx, r.id ?? 0), 0);
    }
    return okMsg("Đã nhập dữ liệu backup (file gốc đính kèm không nằm trong backup, text trích xuất vẫn còn).");
  },
};

Object.assign(actions, music.actions);

/* ---------------- HTTP server ---------------- */

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8" };

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(payload);
}

async function serveFile(res, filePath) {
  try {
    const content = await readFile(filePath);
    res.writeHead(200, { "Content-Type": MIME[extname(filePath).toLowerCase()] ?? "application/octet-stream",
      "Cache-Control": "no-cache" });
    res.end(content);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Không tìm thấy file.");
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (await music.handleHttp(req, res, url)) return;
    if (req.method === "POST" && url.pathname === "/actions") {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 30 * 1024 * 1024) {
          sendJson(res, 413, { ok: false, message: "Dữ liệu gửi lên quá lớn (tối đa 12MB/file)." });
          req.destroy();
          return;
        }
        chunks.push(chunk);
      }
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch {
        sendJson(res, 400, { ok: false, message: "Dữ liệu gửi lên không hợp lệ." });
        return;
      }
      const handler = actions[body.action];
      if (!handler) {
        sendJson(res, 404, { ok: false, message: `Chức năng ${body.action} không tồn tại ở bản local.` });
        return;
      }
      try {
        const data = await handler(body.args ?? {});
        saveDb();
        sendJson(res, 200, { ok: true, data });
      } catch (e) {
        sendJson(res, 200, { ok: false, message: e?.message ?? String(e) });
      }
      return;
    }
    if (req.method === "GET" && url.pathname.startsWith("/slide-renders/")) {
      const match = url.pathname.match(/^\/slide-renders\/([a-f0-9]{64})\/(slide-\d{3}\.png)$/);
      if (!match) { res.writeHead(400); res.end("Bad request"); return; }
      const imgPath = join(SLIDE_RENDER_DIR, match[1], match[2]);
      try {
        const content = await readFile(imgPath);
        res.writeHead(200, { "Content-Type": "image/png",
          "Cache-Control": "private, max-age=86400" });
        res.end(content);
      } catch {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Không tìm thấy ảnh slide.");
      }
      return;
    }
    if (req.method === "GET" && url.pathname.startsWith("/files/")) {
      const name = normalize(decodeURIComponent(url.pathname.slice("/files/".length)));
      if (name.includes("..") || name.includes("/") || name.includes("\\")) {
        res.writeHead(400); res.end("Bad request"); return;
      }
      await serveFile(res, join(FILES_DIR, name));
      return;
    }
    if (req.method === "GET") {
      const rel = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      const filePath = join(PUBLIC_DIR, normalize(rel));
      if (!(filePath === PUBLIC_DIR || filePath.startsWith(PUBLIC_DIR + sep)) || !existsSync(filePath)) {
        await serveFile(res, join(PUBLIC_DIR, "index.html"));
        return;
      }
      await serveFile(res, filePath);
      return;
    }
    res.writeHead(405); res.end("Method not allowed");
  } catch (e) {
    sendJson(res, 500, { ok: false, message: `Lỗi server local: ${e?.message ?? e}` });
  }
});

server.on("error", (e) => {
  if (e?.code === "EADDRINUSE") {
    console.error(`Không mở được app: cổng ${PORT} đang bị chương trình khác chiếm. Hãy đóng app StudyApp đang chạy (hoặc chương trình dùng cổng ${PORT}), hoặc đổi cổng bằng biến PORT rồi chạy lại.`);
  } else {
    console.error(`Không mở được app: ${e?.message ?? e}`);
  }
  process.exit(1);
});
server.listen(PORT, "127.0.0.1", () => {
  console.log(`StudyApp v${APP_VERSION} (bản local) đang chạy tại http://127.0.0.1:${server.address().port}`);
  console.log(`Dữ liệu lưu trong: ${DATA_DIR}`);
  console.log(settings.geminiApiKey
    ? `AI: ${settings.provider === "gemini" ? `Gemini · ${settings.geminiModel}` : `${BUILTIN_LABEL} · ${settings.ollamaModel}`}`
    : "AI: chưa có Gemini API key — mở Cài đặt AI trong app để dán key, hoặc dùng Ollama (local).");
  console.log("Nhấn Ctrl+C để dừng server.");
});
