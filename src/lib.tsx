import { useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { Loader2, Sparkles, X } from "lucide-react";
import { FIELDS } from "./fields-stub";


/* ---------- helpers ---------- */

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const fmtSize = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

export function download(name: string, content: string, mime = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const parsePayload = <T,>(json: string, fallback: T): T => {
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
};

export const LANGUAGES = [
  { id: "python", label: "Python" },
  { id: "javascript", label: "JavaScript" },
  { id: "cpp", label: "C++" },
  { id: "c", label: "C" },
  { id: "java", label: "Java" },
  { id: "sql", label: "SQL (SQLite)" },
] as const;

export const STARTERS: Record<string, string> = {
  python: "# Viết code tại đây\n",
  javascript: "// Viết code tại đây\nconst fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8');\n",
  cpp: "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    \n    return 0;\n}\n",
  c: "#include <stdio.h>\n\nint main() {\n    \n    return 0;\n}\n",
  java: "import java.util.*;\n\nclass Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        \n    }\n}\n",
  sql: "-- Viết truy vấn SQL tại đây\nSELECT 1;\n",
};


/* ---------- payload types ---------- */

export type SummaryPayload = {
  title: string; shortMarkdown: string;
  sections: { concept: string; termEn: string; termVi: string; fromDoc: string; extra: string; example: string; pitfalls: string; source: string }[];
  glossary: { en: string; vi: string; note: string }[];
};
export type MindNode = { id: string; parentId: string; label: string; detail: string; source: string };
export type MindmapPayload = { title: string; nodes: MindNode[] };
export type QuizQuestion = {
  kind: string; question: string; options: string[]; answerIndex: number;
  answerText: string; explanation: string; concept: string; source: string;
};
export type QuizPayload = { title: string; questions: QuizQuestion[] };
export type Exercise = {
  kind: string; title: string; prompt: string; concept: string; source: string;
  language: string; starterCode: string; tests: { stdin: string; expected: string }[];
  hints: string[]; solution: string; explanation: string;
};
export type ExercisesPayload = { title: string; exercises: Exercise[] };
export type ExamQuestion = QuizQuestion & {
  weekLabel: string; points: number; language: string; starterCode: string;
  tests: { stdin: string; expected: string }[];
};
export type ExamPayload = { title: string; questions: ExamQuestion[] };

/* ---------- markdown (safe renderer) ---------- */

function inline(text: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) parts.push(<strong key={`${keyPrefix}-${i++}`}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`")) parts.push(<code key={`${keyPrefix}-${i++}`}>{tok.slice(1, -1)}</code>);
    else parts.push(<em key={`${keyPrefix}-${i++}`}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function Markdown({ text }: { text: string }) {
  const blocks = useMemo(() => {
    const lines = (text ?? "").replace(/\r\n/g, "\n").split("\n");
    const out: ReactNode[] = [];
    let i = 0;
    let k = 0;
    while (i < lines.length) {
      const line = lines[i] ?? "";
      if (line.trim().startsWith("```")) {
        const buf: string[] = [];
        i++;
        while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) buf.push(lines[i++] ?? "");
        i++;
        out.push(<pre key={k++}><code>{buf.join("\n")}</code></pre>);
      } else if (/^#{1,3}\s/.test(line)) {
        const level = line.match(/^#+/)?.[0].length ?? 1;
        const content = line.replace(/^#+\s*/, "");
        out.push(level === 1
          ? <h1 key={k++}>{inline(content, `h${k}`)}</h1>
          : level === 2
            ? <h2 key={k++}>{inline(content, `h${k}`)}</h2>
            : <h3 key={k++}>{inline(content, `h${k}`)}</h3>);
        i++;
      } else if (/^\s*[-*]\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i] ?? "")) {
          items.push((lines[i] ?? "").replace(/^\s*[-*]\s+/, ""));
          i++;
        }
        out.push(<ul key={k++}>{items.map((it, j) => <li key={j}>{inline(it, `li${k}-${j}`)}</li>)}</ul>);
      } else if (/^\s*\d+[.)]\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i] ?? "")) {
          items.push((lines[i] ?? "").replace(/^\s*\d+[.)]\s+/, ""));
          i++;
        }
        out.push(<ol key={k++}>{items.map((it, j) => <li key={j}>{inline(it, `ol${k}-${j}`)}</li>)}</ol>);
      } else if (line.trim().startsWith("|") && (lines[i + 1] ?? "").includes("---")) {
        const head = line.split("|").map((c) => c.trim()).filter(Boolean);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && (lines[i] ?? "").trim().startsWith("|")) {
          rows.push((lines[i] ?? "").split("|").map((c) => c.trim()).filter((c, idx, arr) => !(idx === 0 && c === "") && !(idx === arr.length - 1 && c === "")));
          i++;
        }
        out.push(
          <table key={k++}>
            <thead><tr>{head.map((h, j) => <th key={j}>{inline(h, `th${k}-${j}`)}</th>)}</tr></thead>
            <tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((c, ci) => <td key={ci}>{inline(c, `td${k}-${ri}-${ci}`)}</td>)}</tr>)}</tbody>
          </table>,
        );
      } else if (line.trim().startsWith(">")) {
        out.push(<blockquote key={k++}>{inline(line.replace(/^\s*>\s?/, ""), `bq${k}`)}</blockquote>);
        i++;
      } else if (line.trim() === "" || /^---+$/.test(line.trim())) {
        i++;
      } else {
        const buf = [line];
        i++;
        while (i < lines.length && (lines[i] ?? "").trim() !== "" && !/^#{1,3}\s/.test(lines[i] ?? "") && !/^\s*[-*]\s+/.test(lines[i] ?? "") && !(lines[i] ?? "").trim().startsWith("```")) {
          buf.push(lines[i] ?? "");
          i++;
        }
        out.push(<p key={k++}>{inline(buf.join(" "), `p${k}`)}</p>);
      }
    }
    return out;
  }, [text]);
  return <div className="md-body">{blocks}</div>;
}

/* ---------- UI atoms ---------- */

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#1a1917]/45 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`relative max-h-[92dvh] w-full overflow-y-auto rounded-t-lg border border-[var(--border)] bg-[var(--surface)] p-5 pb-safe shadow-xl sm:rounded-lg sm:p-6 ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}>
        <div aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-[var(--accent)]" />
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold tracking-tight text-[var(--text)]">{title}</h2>
          <button type="button" aria-label="Đóng" onClick={onClose} className="rounded-md border border-transparent p-2 text-[var(--dim)] transition hover:border-[var(--border)] hover:text-[var(--text)]">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ text, confirmLabel = "Xóa", onConfirm, onCancel }: {
  text: string; confirmLabel?: string; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <Modal title="Xác nhận" onClose={onCancel}>
      <p className="text-[var(--text)]">{text}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-md border border-[#1a1917] bg-white px-5 py-2.5 font-semibold text-[var(--text)] transition hover:bg-[var(--surface2)]">Hủy</button>
        <button type="button" onClick={onConfirm} className="rounded-md bg-[var(--accent)] px-5 py-2.5 font-bold text-white transition hover:brightness-110">{confirmLabel}</button>
      </div>
    </Modal>
  );
}

export const inputCls =
  "w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[var(--text)] outline-none transition placeholder:text-[var(--dim)]/70 focus:border-[#1a1917] focus:ring-2 focus:ring-[#1a1917]/10";
export const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-5 py-2.5 font-bold text-white transition hover:brightness-110 active:translate-y-px disabled:opacity-50";
export const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-md border border-[#1a1917] bg-[var(--surface)] px-4 py-2.5 font-semibold text-[var(--text)] transition hover:bg-[#1a1917] hover:text-white active:translate-y-px disabled:opacity-50";
export const btnSmall =
  "inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold text-[var(--text)] transition hover:border-[#1a1917] active:translate-y-px disabled:opacity-50";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mono-label mb-1.5 block">{label}</span>
      {children}
    </label>
  );
}

export function Notice({ text, tone = "info" }: { text: string; tone?: "info" | "error" | "ok" }) {
  if (!text) return null;
  const color = tone === "error" ? "#c1272d" : "#1a1917";
  return (
    <p role="status" className="rounded-md border border-l-4 bg-[var(--surface)] px-4 py-2.5 text-sm font-medium" style={{ borderColor: "var(--border)", borderLeftColor: color, color }}>
      {text}
    </p>
  );
}

export function SourceTag({ source }: { source: string }) {
  if (!source) return null;
  return <span className="inline-block rounded-sm border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--dim)]">src: {source}</span>;
}

/* ---------- generate bar ---------- */

export const uiLanguage = (): "vi" | "en" => {
  try { return localStorage.getItem("studyapp-lang") === "en" ? "en" : "vi"; } catch { return "vi"; }
};

export type GenOptions = {
  scope: "material" | "week" | "course";
  weekId: number | null;
  materialId: number | null;
  count: number;
  difficulty: "easy" | "medium" | "hard";
  forceRefresh: boolean;
  uiLanguage: "vi" | "en";
};

export function GenerateBar({
  label, weeks, materials, defaultCount = 12, showCount = true, showDifficulty = true,
  countLabel = "Số lượng", minCount = 1, maxCount = 60, quantityMode = "count",
  pending, onGenerate,
}: {
  label: string;
  weeks: { id: number; title: string }[];
  materials: { id: number; name: string }[];
  defaultCount?: number;
  showCount?: boolean;
  showDifficulty?: boolean;
  countLabel?: string;
  minCount?: number;
  maxCount?: number;
  quantityMode?: "count" | "length";
  pending: boolean;
  onGenerate: (opts: GenOptions) => void;
}) {
  const [scope, setScope] = useState<GenOptions["scope"]>("course");
  const [weekId, setWeekId] = useState<number | null>(weeks[0]?.id ?? null);
  const [materialId, setMaterialId] = useState<number | null>(materials[0]?.id ?? null);
  // Giữ dạng chữ khi đang gõ: không clamp từng phím (bản cũ ép tối thiểu
  // ngay khi xóa/gõ "1" nên không sửa số được). Chỉ chuẩn hóa khi rời ô
  // hoặc bấm tạo.
  const [countText, setCountText] = useState(String(defaultCount));
  const [countError, setCountError] = useState("");
  const normalizeCount = (): number | null => {
    if (quantityMode === "length") return Math.min(3, Math.max(1, Number(countText) || 2));
    const raw = countText.trim();
    if (!/^\d+$/.test(raw)) {
      setCountError(`Nhập ${countLabel.toLowerCase()} từ ${minCount} đến ${maxCount}.`);
      return null;
    }
    const value = Math.min(maxCount, Math.max(minCount, Number(raw)));
    setCountText(String(value));
    setCountError(value !== Number(raw) ? `${countLabel} được chỉnh về ${value} (giới hạn ${minCount}–${maxCount}).` : "");
    return value;
  };
  const [difficulty, setDifficulty] = useState<GenOptions["difficulty"]>("medium");
  const [forceRefresh, setForceRefresh] = useState(false);
  const aiQ = useQuery({ queryKey: ["ai-settings"], queryFn: () => api.getAiSettings({}) });
  const aiLabel = aiQ.data
    ? aiQ.data.provider === "gemini"
      ? `Gemini · ${aiQ.data.geminiModel}`
      : aiQ.data.builtinLabel
    : "AI";
  return (
    <div className="soft-card border-t-4 border-t-[#1a1917] p-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-36 flex-1">
          <Field label="Phạm vi">
            <select aria-label="Phạm vi tài liệu" className={inputCls} value={scope} onChange={(e) => setScope(e.target.value as GenOptions["scope"])}>
              <option value="course">Cả môn</option>
              <option value="week">Một tuần/chương</option>
              <option value="material">Một file</option>
            </select>
          </Field>
        </div>
        {scope === "week" && (
          <div className="min-w-36 flex-1">
            <Field label="Tuần/chương">
              <select aria-label="Chọn tuần" className={inputCls} value={weekId ?? ""} onChange={(e) => setWeekId(Number(e.target.value))}>
                {weeks.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
              </select>
            </Field>
          </div>
        )}
        {scope === "material" && (
          <div className="min-w-36 flex-1">
            <Field label="File">
              <select aria-label="Chọn file" className={inputCls} value={materialId ?? ""} onChange={(e) => setMaterialId(Number(e.target.value))}>
                {materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
          </div>
        )}
        {showCount && quantityMode === "length" && (
          <div className="w-36">
            <Field label="Độ dài">
              <select aria-label="Độ dài tóm tắt" className={inputCls} value={countText}
                onChange={(e) => setCountText(e.target.value)}>
                <option value="1">Ngắn</option>
                <option value="2">Vừa</option>
                <option value="3">Chi tiết</option>
              </select>
            </Field>
          </div>
        )}
        {showCount && quantityMode === "count" && (
          <div className="w-28">
            <Field label={countLabel}>
              <input type="text" inputMode="numeric" pattern="[0-9]*" aria-label={countLabel}
                title={`${countLabel}: ${minCount}–${maxCount}`} className={inputCls} value={countText}
                onFocus={(e) => e.target.select()}
                onChange={(e) => { setCountText(e.target.value.replace(/[^0-9]/g, "").slice(0, 3)); setCountError(""); }}
                onBlur={() => { if (countText.trim()) normalizeCount(); }} />
            </Field>
          </div>
        )}
        {showDifficulty && (
          <div className="w-32">
            <Field label="Độ khó">
              <select aria-label="Độ khó" className={inputCls} value={difficulty} onChange={(e) => setDifficulty(e.target.value as GenOptions["difficulty"])}>
                <option value="easy">Dễ</option>
                <option value="medium">Trung bình</option>
                <option value="hard">Khó (như thi)</option>
              </select>
            </Field>
          </div>
        )}
        <button
          type="button"
          className={btnPrimary}
          disabled={pending || (scope === "week" && !weekId) || (scope === "material" && !materialId)}
          onClick={() => { const count = normalizeCount(); if (count !== null) onGenerate({ scope, weekId, materialId, count, difficulty, forceRefresh, uiLanguage: uiLanguage() }); }}
        >
          {pending ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
          {pending ? "Đang tạo…" : label}
        </button>
      </div>
      {countError && <p role="alert" className="mt-2 text-sm font-medium text-[var(--accent)]">{countError}</p>}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-mono text-[12px] font-bold uppercase tracking-wider text-[var(--dim)]">
          AI: {aiLabel}
        </span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-[var(--dim)]">
          <input type="checkbox" aria-label="Tạo lại từ đầu" className="h-4 w-4 accent-[#c1272d]" checked={forceRefresh}
            onChange={(e) => setForceRefresh(e.target.checked)} />
          Tạo lại từ đầu
        </label>
      </div>
      <p className="mt-2 text-[13px] text-[var(--dim)]">Nội dung mới tạo theo ngôn ngữ VI/EN đang chọn; nội dung cũ giữ nguyên ngôn ngữ lúc tạo — bấm tạo lại để đổi.</p>
      {pending && <p className="mt-2 font-mono text-sm text-[var(--accent)]">Đang đọc tài liệu bằng {aiLabel}, chờ khoảng 10–60 giây…</p>}
    </div>
  );
}

/* ---------- code editor ---------- */

const KEYWORDS = /\b(def|class|return|if|else|elif|for|while|import|from|public|static|void|int|long|double|float|char|bool|boolean|new|const|let|var|function|print|printf|cout|cin|using|namespace|struct|switch|case|break|continue|try|catch|throw|throws|extends|implements|interface|enum|SELECT|FROM|WHERE|JOIN|GROUP|ORDER|BY|INSERT|UPDATE|DELETE|CREATE|TABLE|None|True|False|null|true|false|this|self|in|of|and|or|not|lambda|yield|async|await)\b/g;

function highlight(code: string): ReactNode[] {
  const lines = code.split("\n");
  return lines.map((line, li) => {
    const commentIdx = (() => {
      const a = line.indexOf("//");
      const b = line.indexOf("#");
      const c = line.indexOf("--");
      const cand = [a, b, c].filter((x) => x >= 0);
      return cand.length ? Math.min(...cand) : -1;
    })();
    const main = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
    const comment = commentIdx >= 0 ? line.slice(commentIdx) : "";
    const parts: ReactNode[] = [];
    const re = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b\d+(?:\.\d+)?\b)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    let i = 0;
    const pushPlain = (s: string) => {
      let l2 = 0;
      let mm: RegExpExecArray | null;
      KEYWORDS.lastIndex = 0;
      while ((mm = KEYWORDS.exec(s)) !== null) {
        if (mm.index > l2) parts.push(s.slice(l2, mm.index));
        parts.push(<span key={`${li}-${i++}`} className="font-bold text-[#1a1917]">{mm[0]}</span>);
        l2 = mm.index + mm[0].length;
      }
      if (l2 < s.length) parts.push(s.slice(l2));
    };
    while ((m = re.exec(main)) !== null) {
      if (m.index > last) pushPlain(main.slice(last, m.index));
      const tok = m[0];
      parts.push(
        <span key={`${li}-${i++}`} className={/^["']/.test(tok) ? "text-[#73706a]" : "font-semibold text-[#c1272d]"}>{tok}</span>,
      );
      last = m.index + tok.length;
    }
    if (last < main.length) pushPlain(main.slice(last));
    if (comment) parts.push(<span key={`${li}-c`} className="italic text-[#a8a49a]">{comment}</span>);
    return (
      <div key={li} className="flex">
        <span className="w-10 shrink-0 select-none border-r border-[var(--border)] pr-3 text-right text-[#b3b0a6]">{li + 1}</span>
        <span className="whitespace-pre">{parts.length ? parts : " "}</span>
      </div>
    );
  });
}

export function CodeEditor({ value, onChange, label, rows = 14 }: {
  value: string; onChange: (v: string) => void; label: string; rows?: number;
}) {
  const preRef = useRef<HTMLDivElement>(null);
  const highlighted = useMemo(() => highlight(value), [value]);
  return (
    <div className="relative overflow-hidden rounded-md border border-[var(--border)] bg-[#fbfaf6] font-mono text-sm leading-6">
      <div ref={preRef} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden p-3 text-[#1a1917]">
        {highlighted}
      </div>
      <textarea
        aria-label={label}
        value={value}
        rows={rows}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => {
          if (preRef.current) {
            preRef.current.scrollTop = e.currentTarget.scrollTop;
            preRef.current.scrollLeft = e.currentTarget.scrollLeft;
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            e.preventDefault();
            const el = e.currentTarget;
            const start = el.selectionStart;
            const next = `${value.slice(0, start)}    ${value.slice(el.selectionEnd)}`;
            onChange(next);
            requestAnimationFrame(() => el.setSelectionRange(start + 4, start + 4));
          }
        }}
        className="relative block w-full resize-y bg-transparent p-3 pl-[3.75rem] text-transparent caret-[#c1272d] outline-none selection:bg-[#f3d9da]"
        style={{ lineHeight: "1.5rem" }}
      />
    </div>
  );
}
