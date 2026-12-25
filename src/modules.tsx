import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check, ChevronDown, ChevronRight, Download, Eye, Lightbulb, Loader2, Pencil,
  Pin, Play, Plus, RotateCcw, Send, Timer, Trash2, X,
} from "lucide-react";
import { FIELDS } from "./fields-stub";
import { api, type ApiResponse } from "./api";

import {
  CodeEditor, Confirm, Field, GenerateBar, LANGUAGES, Markdown, Modal, Notice, STARTERS,
  SourceTag, btnGhost, btnPrimary, btnSmall, download, fmtDate, fmtDateTime, inputCls,
  parsePayload, uiLanguage, type ExamPayload, type ExercisesPayload, type GenOptions, type MindNode,
  type MindmapPayload, type QuizPayload, type SummaryPayload,
} from "./lib";

export type Course = ApiResponse<typeof api, "getState">["courses"][number];
export type Week = ApiResponse<typeof api, "getState">["weeks"][number];
export type MaterialMeta = ApiResponse<typeof api, "listMaterials">["materials"][number];
type GenItem = ApiResponse<typeof api, "listGenerated">["items"][number];

export type ModuleProps = {
  course: Course;
  weeks: Week[];
  materials: MaterialMeta[];
  notify: (msg: string, isError?: boolean) => void;
};

function useGenerated(courseId: number, type: string) {
  return useQuery({
    queryKey: ["generated", courseId, type],
    queryFn: () => api.listGenerated({ courseId, type }),
  });
}

function useGenerate(props: ModuleProps, type: string, extra?: () => Record<string, string>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (opts: GenOptions) =>
      api.generate({
        courseId: props.course.id, weekId: opts.weekId, materialId: opts.materialId,
        scope: opts.scope, type: type as never, count: opts.count, difficulty: opts.difficulty, uiLanguage: opts.uiLanguage,
        language: "", examFormat: "", forceRefresh: opts.forceRefresh, ...(extra?.() ?? {}),
      }),
    onSuccess: (r) => {
      props.notify(r.message);
      qc.invalidateQueries({ queryKey: ["generated", props.course.id] });
      qc.invalidateQueries({ queryKey: ["flashcards", props.course.id] });
      qc.invalidateQueries({ queryKey: ["state"] });
      qc.invalidateQueries({ queryKey: ["dashboard", props.course.id] });
    },
    onError: (e) => props.notify(e instanceof Error ? e.message : "Tạo nội dung thất bại", true),
  });
}

function ItemPicker({ items, selectedId, onSelect, onDelete }: {
  items: GenItem[]; selectedId: number | null; onSelect: (id: number) => void; onDelete: (id: number) => void;
}) {
  const [confirmId, setConfirmId] = useState<number | null>(null);
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((it) => (
        <span key={it.id} className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm transition ${it.id === selectedId ? "border-[#1a1917] bg-[#1a1917] font-bold text-white" : "border-[var(--border)] bg-[var(--surface)] font-medium hover:border-[#1a1917]"}`}>
          <button type="button" onClick={() => onSelect(it.id)} className={`max-w-56 truncate ${it.id === selectedId ? "text-white" : "text-[var(--text)]"}`} title={`${it.title} · ${it.scopeLabel} · ${fmtDate(it.createdAt)}`}>
            {it.title}{it.uiLanguage ? ` [${String(it.uiLanguage).toUpperCase()}]` : ""}
          </button>
          <button type="button" aria-label={`Xóa ${it.title}`} onClick={() => setConfirmId(it.id)} className={`rounded p-0.5 ${it.id === selectedId ? "text-white/80 hover:text-white" : "text-[var(--dim)] hover:text-[var(--red)]"}`}>
            <Trash2 size={14} />
          </button>
        </span>
      ))}
      {confirmId !== null && (
        <Confirm text="Xóa nội dung này? Hành động không hoàn tác được."
          onCancel={() => setConfirmId(null)}
          onConfirm={() => { onDelete(confirmId); setConfirmId(null); }} />
      )}
    </div>
  );
}

function useDeleteGenerated(props: ModuleProps) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.deleteGenerated({ id }),
    onSuccess: (r) => { props.notify(r.message); qc.invalidateQueries({ queryKey: ["generated", props.course.id] }); },
    onError: (e) => props.notify(e instanceof Error ? e.message : "Xóa thất bại", true),
  });
}

const emptyHint = (what: string) =>
  `Chưa có ${what} nào — bấm nút tạo phía trên.`;

/* ================= Summary ================= */

export function SummaryModule(props: ModuleProps) {
  const items = useGenerated(props.course.id, "summary");
  const gen = useGenerate(props, "summary");
  const del = useDeleteGenerated(props);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const list = items.data?.items ?? [];
  const current = list.find((i) => i.id === selectedId) ?? list[0];
  const payload = current ? parsePayload<SummaryPayload>(current.payloadJson, { title: "", shortMarkdown: "", sections: [], glossary: [] }) : null;

  const exportMd = () => {
    if (!payload || !current) return;
    const en = uiLanguage() === "en";
    const md = [
      `# ${payload.title}`, "", en ? "## 5-minute summary" : "## Tóm tắt 5 phút", payload.shortMarkdown, "",
      en ? "## Concepts in detail" : "## Chi tiết theo khái niệm",
      ...payload.sections.flatMap((s) => [
        `### ${s.concept} (${s.termEn} — ${s.termVi})`, "",
        `**${en ? "From the materials" : "Từ tài liệu"}:** ${s.fromDoc}`, "",
        s.extra ? `**${en ? "Extra explanation" : "Giải thích thêm"}:** ${s.extra}\n` : "",
        s.example ? `**${en ? "Example" : "Ví dụ"}:** ${s.example}\n` : "",
        s.pitfalls ? `**${en ? "Common pitfalls" : "Lỗi thường gặp"}:** ${s.pitfalls}\n` : "",
        `*${en ? "Source" : "Nguồn"}: ${s.source}*`, "",
      ]),
      en ? "## Glossary" : "## Thuật ngữ Anh – Việt",
      ...payload.glossary.map((g) => `- **${g.en}**: ${g.vi}${g.note ? ` — ${g.note}` : ""}`),
    ].join("\n");
    download(`${payload.title || "tom-tat"}.md`, md, "text/markdown;charset=utf-8");
  };

  return (
    <div className="space-y-4">
      <GenerateBar label="Tạo tóm tắt từ tài liệu" weeks={props.weeks} materials={props.materials}
        defaultCount={2} quantityMode="length" showDifficulty={false} pending={gen.isPending} onGenerate={(o) => gen.mutate(o)} />
      <ItemPicker items={list} selectedId={current?.id ?? null} onSelect={setSelectedId} onDelete={(id) => del.mutate(id)} />
      {!payload && <p className="text-[var(--dim)]">{emptyHint("tóm tắt")}</p>}
      {payload && current && (
        <article className="soft-card space-y-5 p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-[var(--text)]">{payload.title}</h2>
              <p className="text-sm text-[var(--dim)]">{current.scopeLabel} · tạo {fmtDateTime(current.createdAt)}</p>
            </div>
            <button type="button" className={btnSmall} onClick={exportMd}><Download size={15} /> Xuất Markdown</button>
          </div>
          <section>
            <h3 className="mono-label mb-2">01 — Bản 5 phút</h3>
            <Markdown text={payload.shortMarkdown} />
          </section>
          <section className="space-y-4">
            <h3 className="mono-label">02 — Chi tiết theo khái niệm</h3>
            {payload.sections.map((s, i) => (
              <div key={i} className="border-l-2 border-[#1a1917] py-1 pl-4">
                <div className="flex flex-wrap items-baseline gap-2">
                  <h4 className="font-bold text-[var(--text)]">{s.concept}</h4>
                  <span className="text-sm text-[var(--dim)]">{s.termEn} · {s.termVi}</span>
                  <SourceTag source={s.source} />
                </div>
                <div className="mt-2 space-y-2 text-[var(--text)]">
                  <div><span className="font-semibold">Từ tài liệu: </span><Markdown text={s.fromDoc} /></div>
                  {s.extra && <div><span className="font-semibold text-[var(--accent)]">Giải thích thêm: </span><Markdown text={s.extra} /></div>}
                  {s.example && <div><span className="font-semibold">Ví dụ: </span><Markdown text={s.example} /></div>}
                  {s.pitfalls && <div><span className="font-semibold text-[var(--red)]">Lỗi thường gặp: </span><Markdown text={s.pitfalls} /></div>}
                </div>
              </div>
            ))}
          </section>
          {payload.glossary.length > 0 && (
            <section>
              <h3 className="mono-label mb-2">03 — Thuật ngữ Anh – Việt</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead><tr className="border-b border-[var(--border)] text-[var(--dim)]"><th className="py-1 pr-3">English</th><th className="py-1 pr-3">Tiếng Việt</th><th className="py-1">Ghi chú</th></tr></thead>
                  <tbody>
                    {payload.glossary.map((g, i) => (
                      <tr key={i} className="border-b border-[var(--border)] text-[var(--text)]">
                        <td className="py-1.5 pr-3 font-medium">{g.en}</td><td className="py-1.5 pr-3">{g.vi}</td><td className="py-1.5 text-[var(--dim)]">{g.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </article>
      )}
    </div>
  );
}

/* ================= Mindmap ================= */

type TreeNode = MindNode & { children: TreeNode[]; depth: number };

function buildTree(nodes: MindNode[]): TreeNode | null {
  const map = new Map<string, TreeNode>();
  for (const n of nodes) map.set(n.id, { ...n, children: [], depth: 0 });
  let root: TreeNode | null = null;
  for (const n of map.values()) {
    const parent = n.parentId ? map.get(n.parentId) : undefined;
    if (parent && parent.id !== n.id) parent.children.push(n);
    else if (!root) root = n;
    else root.children.push(n);
  }
  const setDepth = (n: TreeNode, d: number) => { n.depth = d; n.children.forEach((c) => setDepth(c, d + 1)); };
  if (root) setDepth(root, 0);
  return root;
}

const NODE_COLORS = ["#1a1917", "#57534e", "#78716c", "#a8a29e", "#c1272d"];

function MindmapCanvas({ payload, onEditNode }: {
  payload: MindmapPayload;
  onEditNode: (node: MindNode) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<MindNode | null>(null);
  const [view, setView] = useState({ x: 20, y: 20, k: 1 });
  const drag = useRef<{ sx: number; sy: number; vx: number; vy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const layout = useMemo(() => {
    const root = buildTree(payload.nodes);
    if (!root) return { boxes: [] as { node: TreeNode; x: number; y: number; w: number }[], links: [] as { x1: number; y1: number; x2: number; y2: number; depth: number }[], height: 200 };
    const boxes: { node: TreeNode; x: number; y: number; w: number }[] = [];
    const links: { x1: number; y1: number; x2: number; y2: number; depth: number }[] = [];
    const ROW = 44;
    const COL = 230;
    let cursor = 0;
    const walk = (node: TreeNode): number => {
      const kids = collapsed.has(node.id) ? [] : node.children;
      const w = Math.min(210, Math.max(90, node.label.length * 7.5 + 24));
      if (!kids.length) {
        const y = cursor * ROW + ROW / 2;
        cursor += 1;
        boxes.push({ node, x: node.depth * COL, y, w });
        return y;
      }
      const childYs = kids.map((c) => walk(c));
      const y = ((childYs[0] ?? 0) + (childYs[childYs.length - 1] ?? 0)) / 2;
      boxes.push({ node, x: node.depth * COL, y, w });
      for (const c of kids) {
        const cb = boxes.find((b) => b.node.id === c.id);
        if (cb) links.push({ x1: node.depth * COL + w, y1: y, x2: cb.x, y2: cb.y, depth: node.depth });
      }
      return y;
    };
    walk(root);
    return { boxes, links, height: Math.max(240, cursor * ROW + 30) };
  }, [payload, collapsed]);

  const exportPng = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const width = Math.max(...layout.boxes.map((b) => b.x + b.w), 600) + 60;
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(layout.height + 40));
    const g = clone.querySelector("g");
    if (g) g.setAttribute("transform", "translate(20,20) scale(1)");
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width * 2;
      canvas.height = (layout.height + 40) * 2;
      const ctx2d = canvas.getContext("2d");
      if (!ctx2d) return;
      ctx2d.fillStyle = "#f6f5f0";
      ctx2d.fillRect(0, 0, canvas.width, canvas.height);
      ctx2d.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((b) => {
        if (!b) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(b);
        a.download = `${payload.title || "mindmap"}.png`;
        a.click();
      }, "image/png");
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-2">
        <button type="button" className={btnSmall} onClick={() => setView((v) => ({ ...v, k: Math.min(2, v.k * 1.2) }))}>Phóng to</button>
        <button type="button" className={btnSmall} onClick={() => setView((v) => ({ ...v, k: Math.max(0.3, v.k / 1.2) }))}>Thu nhỏ</button>
        <button type="button" className={btnSmall} onClick={() => setView({ x: 20, y: 20, k: 1 })}>Đặt lại góc nhìn</button>
        <button type="button" className={btnSmall} onClick={() => setCollapsed(new Set())}>Mở hết nhánh</button>
        <button type="button" className={btnSmall} onClick={exportPng}><Download size={15} /> Xuất ảnh PNG</button>
        <button type="button" className={btnSmall} onClick={() => download(`${payload.title || "mindmap"}.json`, JSON.stringify(payload, null, 2), "application/json")}>
          <Download size={15} /> Xuất JSON
        </button>
      </div>
      <p className="mb-2 text-sm text-[var(--dim)]">Bấm node để xem giải thích.</p>
      <div className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
        <svg
          ref={svgRef}
          role="img"
          aria-label={`Mindmap ${payload.title}`}
          className="block h-[520px] w-full touch-none select-none"
          onPointerDown={(e) => { drag.current = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y }; }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            setView((v) => ({ ...v, x: drag.current!.vx + e.clientX - drag.current!.sx, y: drag.current!.vy + e.clientY - drag.current!.sy }));
          }}
          onPointerUp={() => { drag.current = null; }}
          onPointerLeave={() => { drag.current = null; }}
          onWheel={(e) => setView((v) => ({ ...v, k: Math.max(0.3, Math.min(2, v.k * (e.deltaY < 0 ? 1.08 : 0.92))) }))}
        >
          <rect x={0} y={0} width="100%" height="100%" fill="#ffffff" opacity={0} />
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            {layout.links.map((l, i) => (
              <path key={i} d={`M ${l.x1} ${l.y1} C ${l.x1 + 50} ${l.y1}, ${l.x2 - 50} ${l.y2}, ${l.x2} ${l.y2}`}
                fill="none" stroke={NODE_COLORS[l.depth % NODE_COLORS.length]} strokeWidth={1.4} opacity={0.6} />
            ))}
            {layout.boxes.map(({ node, x, y, w }) => {
              const color = NODE_COLORS[Math.min(node.depth, NODE_COLORS.length - 1)] ?? "#1a1917";
              const hasKids = node.children.length > 0;
              const isCollapsed = collapsed.has(node.id);
              return (
                <g key={node.id} transform={`translate(${x},${y - 17})`}>
                  <rect width={w} height={34} rx={4}
                    fill={node.depth === 0 ? "#1a1917" : "#fffefb"} stroke={color} strokeWidth={node.depth === 0 ? 0 : 1.4}
                    className="cursor-pointer" onClick={() => setSelected(node)} />
                  <text x={12} y={22} fontSize={13} fontWeight={node.depth <= 1 ? 700 : 500}
                    fill={node.depth === 0 ? "#ffffff" : "#1a1917"} className="pointer-events-none">
                    {node.label.length > 26 ? `${node.label.slice(0, 25)}…` : node.label}
                  </text>
                  {hasKids && (
                    <g className="cursor-pointer" onClick={() => setCollapsed((prev) => {
                      const next = new Set(prev);
                      if (next.has(node.id)) next.delete(node.id); else next.add(node.id);
                      return next;
                    })}>
                      <circle cx={w + 11} cy={17} r={9} fill={color} />
                      <text x={w + 11} y={22} textAnchor="middle" fontSize={13} fill="#fff" className="pointer-events-none">
                        {isCollapsed ? "+" : "−"}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      {selected && (
        <div className="mt-3 rounded-md border border-[var(--border)] bg-[#fbfaf6] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-bold text-[var(--text)]">{selected.label}</h4>
            <div className="flex gap-2">
              <SourceTag source={selected.source} />
              <button type="button" className={btnSmall} onClick={() => onEditNode(selected)}><Pencil size={14} /> Sửa node</button>
            </div>
          </div>
          <div className="mt-1 text-[var(--text)]"><Markdown text={selected.detail} /></div>
        </div>
      )}
    </div>
  );
}

export function MindmapModule(props: ModuleProps) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<"mindmap" | "conceptmap">("mindmap");
  const items = useGenerated(props.course.id, kind);
  const gen = useGenerate(props, kind);
  const del = useDeleteGenerated(props);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editing, setEditing] = useState<MindNode | null>(null);
  const list = items.data?.items ?? [];
  const current = list.find((i) => i.id === selectedId) ?? list[0];
  const payload = current ? parsePayload<MindmapPayload>(current.payloadJson, { title: "", nodes: [] }) : null;

  const saveNode = useMutation({
    mutationFn: (node: MindNode) => {
      if (!current || !payload) throw new Error("Chưa chọn mindmap");
      const next = { ...payload, nodes: payload.nodes.map((n) => (n.id === node.id ? node : n)) };
      return api.updateGenerated({ id: current.id, title: current.title, payloadJson: JSON.stringify(next) });
    },
    onSuccess: (r) => { props.notify(r.message); setEditing(null); qc.invalidateQueries({ queryKey: ["generated", props.course.id] }); },
    onError: (e) => props.notify(e instanceof Error ? e.message : "Lưu thất bại", true),
  });

  return (
    <div className="space-y-4">
      <div className="flex gap-2" role="tablist" aria-label="Loại sơ đồ">
        {([["mindmap", "Mindmap"], ["conceptmap", "Bản đồ khái niệm nối các tuần"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={kind === id} onClick={() => { setKind(id); setSelectedId(null); }}
            className={`rounded-md border px-4 py-2 font-semibold transition ${kind === id ? "border-[#1a1917] bg-[#1a1917] text-white" : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#1a1917]"}`}>
            {label}
          </button>
        ))}
      </div>
      <GenerateBar key={kind} label={kind === "mindmap" ? "Tạo mindmap từ tài liệu" : "Tạo bản đồ khái niệm từ tài liệu"}
        weeks={props.weeks} materials={props.materials} defaultCount={8} showDifficulty={false}
        countLabel={kind === "mindmap" ? "Nhánh chính" : "Chủ đề chính"} minCount={4} maxCount={12}
        pending={gen.isPending} onGenerate={(o) => gen.mutate(o)} />
      <ItemPicker items={list} selectedId={current?.id ?? null} onSelect={setSelectedId} onDelete={(id) => del.mutate(id)} />
      {!payload && <p className="text-[var(--dim)]">{emptyHint(kind === "mindmap" ? "mindmap" : "bản đồ khái niệm")}</p>}
      {payload && current && (
        <div>
          <h2 className="mb-1 text-xl font-bold text-[var(--text)]">{payload.title}</h2>
          <p className="mb-3 text-sm text-[var(--dim)]">{current.scopeLabel} · {payload.nodes.length} node · tạo {fmtDateTime(current.createdAt)}</p>
          <MindmapCanvas payload={payload} onEditNode={setEditing} />
        </div>
      )}
      {editing && (
        <Modal title="Sửa node" onClose={() => setEditing(null)}>
          <div className="space-y-3">
            <Field label="Tên node">
              <input aria-label="Tên node" className={inputCls} value={editing.label}
                onChange={(e) => setEditing({ ...editing, label: e.target.value })} />
            </Field>
            <Field label="Giải thích">
              <textarea aria-label="Giải thích node" className={inputCls} rows={5} value={editing.detail}
                onChange={(e) => setEditing({ ...editing, detail: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => setEditing(null)}>Hủy</button>
              <button type="button" className={btnPrimary} disabled={saveNode.isPending} onClick={() => saveNode.mutate(editing)}>Lưu node</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ================= Flashcards ================= */

type Card = ApiResponse<typeof api, "listFlashcards">["cards"][number];
const KIND_LABEL: Record<string, string> = {
  definition: "Định nghĩa", cloze: "Điền chỗ trống", qa: "Hỏi – đáp", output: "Đoán output", manual: "Tự tạo",
};

export function FlashcardsModule(props: ModuleProps) {
  const qc = useQueryClient();
  const gen = useGenerate(props, "flashcards");
  const cardsQ = useQuery({ queryKey: ["flashcards", props.course.id], queryFn: () => api.listFlashcards({ courseId: props.course.id }) });
  const cards = cardsQ.data?.cards ?? [];
  const now = Date.now();
  const due = cards.filter((c) => new Date(c.dueAt).getTime() <= now);
  const [mode, setMode] = useState<"review" | "list">("review");
  const [queue, setQueue] = useState<Card[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const [editing, setEditing] = useState<Partial<Card> | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Card | null>(null);
  const [filter, setFilter] = useState("");

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["flashcards", props.course.id] });
    qc.invalidateQueries({ queryKey: ["state"] });
    qc.invalidateQueries({ queryKey: ["dashboard", props.course.id] });
  };
  const review = useMutation({
    mutationFn: (args: { id: number; grade: number }) => api.reviewFlashcard(args),
    onSuccess: () => invalidate(),
    onError: (e) => props.notify(e instanceof Error ? e.message : "Chấm thẻ thất bại", true),
  });
  const saveCard = useMutation({
    mutationFn: (c: Partial<Card>) => api.saveFlashcard({
      id: c.id ?? null, courseId: props.course.id, weekId: c.weekId ?? null,
      front: c.front ?? "", back: c.back ?? "", concept: c.concept ?? "", source: c.source ?? "",
    }),
    onSuccess: (r) => { props.notify(r.message); setEditing(null); invalidate(); },
    onError: (e) => props.notify(e instanceof Error ? e.message : "Lưu thẻ thất bại", true),
  });
  const deleteCard = useMutation({
    mutationFn: (id: number) => api.deleteFlashcard({ id }),
    onSuccess: (r) => { props.notify(r.message); invalidate(); },
    onError: (e) => props.notify(e instanceof Error ? e.message : "Xóa thẻ thất bại", true),
  });

  const startReview = (all: boolean) => {
    const pool = all ? cards : due;
    setQueue([...pool].sort(() => Math.random() - 0.5));
    setIdx(0);
    setFlipped(false);
    setReviewed(0);
  };
  const current = queue?.[idx];
  const grade = (g: number) => {
    if (!current) return;
    review.mutate({ id: current.id, grade: g });
    setReviewed((r) => r + 1);
    setFlipped(false);
    setIdx((i) => i + 1);
  };

  const exportCsv = () => {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const lang = uiLanguage();
    const tagged = cards.filter((c) => c.uiLanguage === lang);
    const exportCards = tagged.length ? tagged : cards;
    const csv = ["front,back,concept,source", ...exportCards.map((c) => [esc(c.front), esc(c.back), esc(c.concept), esc(c.source)].join(","))].join("\n");
    download(`flashcards-${props.course.name}.csv`, `﻿${csv}`, "text/csv;charset=utf-8");
  };

  return (
    <div className="space-y-4">
      <GenerateBar label="Tạo flashcard từ tài liệu" weeks={props.weeks} materials={props.materials}
        defaultCount={20} countLabel="Số thẻ" minCount={3} maxCount={60} pending={gen.isPending} onGenerate={(o) => gen.mutate(o)} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-mono text-[13px] font-bold">
          {cards.length} thẻ · {due.length} đến hạn ôn
        </span>
        <div className="flex gap-1" role="tablist" aria-label="Chế độ flashcard">
          {([["review", "Ôn tập"], ["list", "Danh sách thẻ"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)}
              className={`rounded-md border px-4 py-1.5 font-semibold transition ${mode === id ? "border-[#1a1917] bg-[#1a1917] text-white" : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#1a1917]"}`}>
              {label}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <button type="button" className={btnSmall} onClick={() => setEditing({ front: "", back: "", concept: "", source: "" })}>
          <Plus size={15} /> Thêm thẻ tay
        </button>
        <button type="button" className={btnSmall} disabled={!cards.length} onClick={exportCsv}>
          <Download size={15} /> Xuất CSV (Anki)
        </button>
      </div>

      {mode === "review" && (
        <div>
          {!queue && (
            <div className="soft-card p-6 text-center">
              {cards.length === 0 ? (
                <p className="text-[var(--dim)]">{emptyHint("flashcard")}</p>
              ) : due.length === 0 ? (
                <>
                  <p className="font-semibold text-[var(--text)]">Không có thẻ nào đến hạn. Thẻ gần nhất ôn vào {fmtDateTime(cards[0]?.dueAt ?? "")}.</p>
                  <button type="button" className={`${btnGhost} mt-4`} onClick={() => startReview(true)}>Ôn trước toàn bộ {cards.length} thẻ</button>
                </>
              ) : (
                <>
                  <p className="text-lg font-bold text-[var(--text)]">{due.length} thẻ đến hạn ôn</p>
                                    <button type="button" className={`${btnPrimary} mt-4`} onClick={() => startReview(false)}>Bắt đầu ôn</button>
                </>
              )}
            </div>
          )}
          {queue && !current && (
            <div className="soft-card p-6 text-center">
              <p className="text-lg font-bold text-[var(--text)]">Đã ôn xong {reviewed} thẻ.</p>
              <button type="button" className={`${btnGhost} mt-4`} onClick={() => setQueue(null)}>Quay lại</button>
            </div>
          )}
          {queue && current && (
            <div className="mx-auto max-w-2xl">
              <p className="mb-2 text-center text-sm text-[var(--dim)]">Thẻ {idx + 1}/{queue.length} · {KIND_LABEL[current.kind] ?? current.kind}{current.concept ? ` · ${current.concept}` : ""}</p>
              <div className={`card-flip ${flipped ? "flipped" : ""}`}>
                <div className="card-flip-inner min-h-64">
                  <button type="button" aria-label="Lật thẻ xem đáp án" onClick={() => setFlipped(true)}
                    className="card-face relative flex min-h-64 w-full flex-col items-center justify-center gap-3 rounded-md border border-[#b3b0a6] bg-[var(--surface)] px-8 pb-6 pt-12 text-center transition hover:border-[#1a1917]">
                    <span className="mono-label absolute left-4 top-4">Q.</span>
                    <span className="text-lg font-semibold text-[var(--text)]"><Markdown text={current.front} /></span>
                    <span className="font-mono text-[12px] text-[var(--dim)]">bấm để lật →</span>
                  </button>
                  <div className="card-face card-back ruled relative flex min-h-64 flex-col items-center justify-start gap-3 overflow-y-auto rounded-md border border-[#b3b0a6] border-l-[3px] border-l-[var(--accent)] px-8 pb-6 pt-12 text-center">
                    <span className="mono-label absolute left-4 top-4 !text-[var(--accent)]">A.</span>
                    <Markdown text={current.back} />
                    {current.source && <span className="text-xs opacity-70">Nguồn: {current.source}</span>}
                  </div>
                </div>
              </div>
              {flipped ? (
                <div className="mt-4 grid grid-cols-4 gap-2">
                  {[
                    [0, "Quên", "10 phút", "var(--accent)"],
                    [1, "Khó", "sớm hơn", "#73706a"],
                    [2, "Nhớ", "đúng lịch", "#1a1917"],
                    [3, "Dễ", "muộn hơn", "#1a1917"],
                  ].map(([g, label, hint, color]) => (
                    <button key={g} type="button" onClick={() => grade(Number(g))}
                      className="rounded-md border bg-[var(--surface)] px-2 py-3 font-extrabold transition hover:bg-[var(--surface2)] active:translate-y-px" style={{ borderColor: String(color), color: String(color) }}>
                      {label}<span className="block text-xs font-normal text-[var(--dim)]">{hint}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <button type="button" className={`${btnPrimary} mt-4 w-full`} onClick={() => setFlipped(true)}>Hiện đáp án</button>
              )}
            </div>
          )}
        </div>
      )}

      {mode === "list" && (
        <div className="space-y-2">
          <input aria-label="Tìm flashcard" className={inputCls} placeholder="Tìm theo mặt trước, khái niệm…"
            value={filter} onChange={(e) => setFilter(e.target.value)} />
          {cards
            .filter((c) => `${c.front} ${c.back} ${c.concept}`.toLowerCase().includes(filter.toLowerCase()))
            .map((c) => (
              <div key={c.id} className="flex items-start gap-3 soft-card p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[var(--text)]">{c.front}</p>
                  <p className="mt-0.5 line-clamp-2 text-sm text-[var(--dim)]">{c.back}</p>
                  <p className="mt-1 text-xs text-[var(--dim)]">
                    {KIND_LABEL[c.kind] ?? c.kind}{c.concept ? ` · ${c.concept}` : ""} · ôn tiếp {fmtDate(c.dueAt)} · đã ôn {c.reps} lần{c.lapses ? ` · quên ${c.lapses} lần` : ""}
                  </p>
                </div>
                <button type="button" aria-label="Sửa thẻ" className={btnSmall} onClick={() => setEditing(c)}><Pencil size={14} /></button>
                <button type="button" aria-label="Xóa thẻ" className={btnSmall} onClick={() => setConfirmDelete(c)}><Trash2 size={14} /></button>
              </div>
            ))}
          {cards.length === 0 && <p className="text-[var(--dim)]">{emptyHint("flashcard")}</p>}
        </div>
      )}

      {editing && (
        <Modal title={editing.id ? "Sửa flashcard" : "Thêm flashcard"} onClose={() => setEditing(null)}>
          <div className="space-y-3">
            <Field label="Mặt trước (câu hỏi)">
              <textarea {...FIELDS.saveFlashcard.front} aria-label="Mặt trước" className={inputCls} rows={3} value={editing.front ?? ""}
                onChange={(e) => setEditing({ ...editing, front: e.target.value })} />
            </Field>
            <Field label="Mặt sau (đáp án)">
              <textarea {...FIELDS.saveFlashcard.back} aria-label="Mặt sau" className={inputCls} rows={4} value={editing.back ?? ""}
                onChange={(e) => setEditing({ ...editing, back: e.target.value })} />
            </Field>
            <Field label="Khái niệm">
              <input {...FIELDS.saveFlashcard.concept} aria-label="Khái niệm" className={inputCls} value={editing.concept ?? ""}
                onChange={(e) => setEditing({ ...editing, concept: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => setEditing(null)}>Hủy</button>
              <button type="button" className={btnPrimary} disabled={saveCard.isPending || !editing.front?.trim() || !editing.back?.trim()}
                onClick={() => saveCard.mutate(editing)}>Lưu thẻ</button>
            </div>
          </div>
        </Modal>
      )}
      {confirmDelete && (
        <Confirm text={`Xóa flashcard "${confirmDelete.front.slice(0, 80)}"?`}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => { deleteCard.mutate(confirmDelete.id); setConfirmDelete(null); }} />
      )}
    </div>
  );
}

/* ================= Quiz ================= */

export function QuizModule(props: ModuleProps) {
  const qc = useQueryClient();
  const items = useGenerated(props.course.id, "quiz");
  const gen = useGenerate(props, "quiz");
  const del = useDeleteGenerated(props);
  const attemptsQ = useQuery({ queryKey: ["attempts", props.course.id], queryFn: () => api.listAttempts({ courseId: props.course.id }) });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<number, number | string>>({});
  const [submitted, setSubmitted] = useState(false);
  const list = items.data?.items ?? [];
  const current = list.find((i) => i.id === selectedId) ?? list[0];
  const payload = current ? parsePayload<QuizPayload>(current.payloadJson, { title: "", questions: [] }) : null;

  const saveAttempt = useMutation({
    mutationFn: (args: { score: number; total: number; detailJson: string }) =>
      api.saveAttempt({ courseId: props.course.id, generatedId: current?.id ?? 0, kind: "quiz", ...args }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["attempts", props.course.id] });
      qc.invalidateQueries({ queryKey: ["dashboard", props.course.id] });
    },
  });

  const isCorrect = (qi: number): boolean => {
    const q = payload?.questions[qi];
    if (!q) return false;
    if (q.kind === "short") {
      const given = String(answers[qi] ?? "").trim().toLowerCase();
      const expected = q.answerText.trim().toLowerCase();
      return given.length > 0 && (expected.includes(given) || given.includes(expected));
    }
    return answers[qi] === q.answerIndex;
  };

  const submit = () => {
    if (!payload) return;
    setSubmitted(true);
    const perConcept: Record<string, { correct: number; total: number }> = {};
    let score = 0;
    payload.questions.forEach((q, i) => {
      const okQ = isCorrect(i);
      if (okQ) score += 1;
      const key = q.concept || "Khác";
      perConcept[key] = perConcept[key] ?? { correct: 0, total: 0 };
      perConcept[key].total += 1;
      if (okQ) perConcept[key].correct += 1;
    });
    saveAttempt.mutate({ score, total: payload.questions.length, detailJson: JSON.stringify({ perConcept }) });
  };

  const score = payload && submitted ? payload.questions.filter((_, i) => isCorrect(i)).length : 0;
  const myAttempts = (attemptsQ.data?.attempts ?? []).filter((a) => a.kind === "quiz" && a.generatedId === current?.id);

  return (
    <div className="space-y-4">
      <GenerateBar label="Tạo quiz từ tài liệu" weeks={props.weeks} materials={props.materials}
        defaultCount={10} countLabel="Số câu" minCount={3} maxCount={40} pending={gen.isPending} onGenerate={(o) => gen.mutate(o)} />
      <ItemPicker items={list} selectedId={current?.id ?? null}
        onSelect={(id) => { setSelectedId(id); setAnswers({}); setSubmitted(false); }}
        onDelete={(id) => del.mutate(id)} />
      {!payload && <p className="text-[var(--dim)]">{emptyHint("quiz")}</p>}
      {payload && current && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-[var(--text)]">{payload.title}</h2>
              <p className="text-sm text-[var(--dim)]">{current.scopeLabel} · {payload.questions.length} câu
                {myAttempts.length > 0 && ` · lần gần nhất: ${myAttempts[0]?.score}/${myAttempts[0]?.total} (${fmtDateTime(myAttempts[0]?.createdAt ?? "")})`}</p>
            </div>
            {submitted && (
              <span className="rounded-md bg-[#1a1917] px-3.5 py-1.5 font-mono font-bold text-white">
                Điểm: {score}/{payload.questions.length}
              </span>
            )}
          </div>
          {payload.questions.map((q, qi) => (
            <div key={qi} className="soft-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[13px] font-bold text-[var(--accent)]">Q{String(qi + 1).padStart(2, "0")}.</span>
                <span className="text-xs text-[var(--dim)]">{q.kind === "mcq" ? "Trắc nghiệm" : q.kind === "tf" ? "Đúng / Sai" : "Điền ngắn"}{q.concept ? ` · ${q.concept}` : ""}</span>
                {submitted && (isCorrect(qi)
                  ? <span className="inline-flex items-center gap-1 font-semibold text-[var(--green)]"><Check size={16} /> Đúng</span>
                  : <span className="inline-flex items-center gap-1 font-semibold text-[var(--red)]"><X size={16} /> Sai</span>)}
              </div>
              <div className="mt-1 text-[var(--text)]"><Markdown text={q.question} /></div>
              {q.kind === "short" ? (
                <input aria-label={`Đáp án câu ${qi + 1}`} className={`${inputCls} mt-2`} placeholder="Nhập đáp án ngắn…"
                  disabled={submitted} value={String(answers[qi] ?? "")}
                  onChange={(e) => setAnswers({ ...answers, [qi]: e.target.value })} />
              ) : (
                <div className="mt-2 space-y-2">
                  {q.options.map((opt, oi) => {
                    const chosen = answers[qi] === oi;
                    const isAnswer = q.answerIndex === oi;
                    const cls = submitted
                      ? isAnswer
                        ? "border-[#1a1917] bg-[var(--surface2)] font-bold"
                        : chosen
                          ? "border-[var(--accent)] text-[var(--accent)] line-through decoration-[var(--accent)]"
                          : "border-[var(--border)] opacity-55"
                      : chosen
                        ? "border-[#1a1917] bg-[var(--surface2)] font-bold"
                        : "border-[var(--border)] hover:border-[#1a1917]";
                    return (
                      <button key={oi} type="button" disabled={submitted}
                        onClick={() => setAnswers({ ...answers, [qi]: oi })}
                        className={`block w-full rounded-md border px-4 py-2.5 text-left text-[var(--text)] transition ${cls}`}>
                        <span className="mr-2 font-mono text-sm font-bold text-[var(--dim)]">{"ABCD"[oi] ?? oi + 1}.</span>{opt}
                      </button>
                    );
                  })}
                </div>
              )}
              {submitted && (
                <div className="mt-3 rounded-md border border-[var(--border)] bg-[#fbfaf6] p-3 text-sm text-[var(--text)]">
                  {q.kind === "short" && <p className="mb-1"><span className="font-semibold">Đáp án mẫu:</span> {q.answerText}</p>}
                  <Markdown text={q.explanation} />
                  <div className="mt-1"><SourceTag source={q.source} /></div>
                </div>
              )}
            </div>
          ))}
          {!submitted ? (
            <button type="button" className={btnPrimary} onClick={submit}>Nộp bài và chấm điểm</button>
          ) : (
            <button type="button" className={btnGhost} onClick={() => { setAnswers({}); setSubmitted(false); }}>
              <RotateCcw size={16} /> Làm lại
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ================= Exercises + Compiler ================= */

type RunOut = ApiResponse<typeof api, "runCode">;

function RunnerPanel({ props, language, setLanguage, code, setCode, stdin, setStdin, tests, generatedId, exerciseIndex }: {
  props: ModuleProps;
  language: string; setLanguage: (l: string) => void;
  code: string; setCode: (c: string) => void;
  stdin: string; setStdin: (s: string) => void;
  tests: { stdin: string; expected: string }[];
  generatedId: number | null; exerciseIndex: number;
}) {
  const qc = useQueryClient();
  const [result, setResult] = useState<RunOut | null>(null);
  const run = useMutation({
    mutationFn: (withTests: boolean) => api.runCode({
      courseId: props.course.id, generatedId, exerciseIndex,
      language: language as never, code, stdin, tests: withTests ? tests : [],
    }),
    onSuccess: (r) => {
      setResult(r);
      qc.invalidateQueries({ queryKey: ["submissions", props.course.id] });
      qc.invalidateQueries({ queryKey: ["dashboard", props.course.id] });
    },
    onError: (e) => props.notify(e instanceof Error ? e.message : "Chạy code thất bại", true),
  });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Ngôn ngữ lập trình" className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-semibold text-[var(--text)]"
          value={language} onChange={(e) => setLanguage(e.target.value)}>
          {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
        <button type="button" className={btnPrimary} disabled={run.isPending} onClick={() => run.mutate(false)}>
          {run.isPending ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} Chạy code
        </button>
        {tests.length > 0 && (
          <button type="button" className={btnGhost} disabled={run.isPending} onClick={() => run.mutate(true)}>
            <Check size={16} /> Chấm {tests.length} test case
          </button>
        )}
        <span className="text-xs text-[var(--dim)]">Chạy trên Wandbox, ~20 giây/lần.</span>
      </div>
      <CodeEditor label="Code của bạn" value={code} onChange={setCode} rows={13} />
      <Field label="Input (stdin)">
        <textarea {...FIELDS.runCode.stdin} aria-label="Input stdin" className={`${inputCls} font-mono text-sm`} rows={2} value={stdin}
          onChange={(e) => setStdin(e.target.value)} placeholder="Dữ liệu nhập cho chương trình, mỗi giá trị một dòng…" />
      </Field>
      {result && (
        <div className="space-y-2">
          {result.total > 0 ? (
            <>
              <p className={`font-bold ${result.passed === result.total ? "text-[var(--green)]" : "text-[var(--amber)]"}`}>
                Đạt {result.passed}/{result.total} test case
              </p>
              {result.results.map((r, i) => (
                <div key={i} className={`rounded-lg border p-3 font-mono text-sm ${r.pass ? "border-[var(--green)]" : "border-[var(--red)]"}`}>
                  <p className="font-sans font-semibold text-[var(--text)]">Test {i + 1}: {r.pass ? "Đạt" : "Chưa đạt"}</p>
                  <p className="mt-1 whitespace-pre-wrap text-[var(--dim)]">stdin: {r.stdin || "(trống)"}</p>
                  <p className="whitespace-pre-wrap text-[var(--text)]">Kỳ vọng: {r.expected}</p>
                  <p className="whitespace-pre-wrap text-[var(--text)]">Kết quả: {r.actual || "(không có output)"}</p>
                  {r.stderr && <p className="whitespace-pre-wrap text-[var(--red)]">{r.stderr}</p>}
                </div>
              ))}
            </>
          ) : (
            <div className="rounded-md border border-[var(--border)] bg-[#fbfaf6] p-4 font-mono text-sm text-[var(--text)]">
              <p className="mono-label mb-1">Output · {result.runner} · {result.status}</p>
              {result.stdout && <pre className="whitespace-pre-wrap">{result.stdout}</pre>}
              {result.stderr && <pre className="whitespace-pre-wrap font-semibold text-[var(--accent)]">{result.stderr}</pre>}
              {!result.stdout && !result.stderr && <p className="opacity-70">(không có output)</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ExercisesModule(props: ModuleProps) {
  const items = useGenerated(props.course.id, "exercises");
  const gen = useGenerate(props, "exercises");
  const del = useDeleteGenerated(props);
  const subsQ = useQuery({ queryKey: ["submissions", props.course.id], queryFn: () => api.listSubmissions({ courseId: props.course.id }) });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [stdins, setStdins] = useState<Record<string, string>>({});
  const [langs, setLangs] = useState<Record<string, string>>({});
  const [hintsShown, setHintsShown] = useState<Record<string, number>>({});
  const [solutionShown, setSolutionShown] = useState<Record<string, boolean>>({});
  const [playground, setPlayground] = useState(false);
  const [pgCode, setPgCode] = useState(STARTERS[props.course.language] ?? STARTERS.python ?? "");
  const [pgLang, setPgLang] = useState(props.course.language);
  const [pgStdin, setPgStdin] = useState("");

  const list = items.data?.items ?? [];
  const current = list.find((i) => i.id === selectedId) ?? list[0];
  const payload = current ? parsePayload<ExercisesPayload>(current.payloadJson, { title: "", exercises: [] }) : null;
  const subs = subsQ.data?.submissions ?? [];
  const passedSet = new Set(subs.filter((s) => s.status === "pass").map((s) => `${s.generatedId}:${s.exerciseIndex}`));
  const attemptedSet = new Set(subs.map((s) => `${s.generatedId}:${s.exerciseIndex}`));

  return (
    <div className="space-y-4">
      <GenerateBar label="Tạo bài tập từ tài liệu" weeks={props.weeks} materials={props.materials}
        defaultCount={6} countLabel="Số bài" minCount={1} maxCount={20} pending={gen.isPending} onGenerate={(o) => gen.mutate(o)} />
      <div className="flex flex-wrap items-center gap-2">
        <ItemPicker items={list} selectedId={current?.id ?? null}
          onSelect={(id) => { setSelectedId(id); setOpenIdx(null); }} onDelete={(id) => del.mutate(id)} />
        <span className="flex-1" />
        <button type="button" className={btnSmall} onClick={() => setPlayground((p) => !p)}>
          <Play size={15} /> {playground ? "Ẩn compiler tự do" : "Mở compiler tự do"}
        </button>
      </div>
      {playground && (
        <div className="soft-card p-4">
          <h3 className="mb-3 font-bold text-[var(--text)]">Compiler tự do</h3>
          <RunnerPanel props={props} language={pgLang} setLanguage={(l) => { setPgLang(l); }}
            code={pgCode} setCode={setPgCode} stdin={pgStdin} setStdin={setPgStdin}
            tests={[]} generatedId={null} exerciseIndex={-1} />
        </div>
      )}
      {!payload && <p className="text-[var(--dim)]">{emptyHint("bài tập")}</p>}
      {payload && current && (
        <div className="space-y-3">
          <div>
            <h2 className="text-xl font-bold text-[var(--text)]">{payload.title}</h2>
            <p className="text-sm text-[var(--dim)]">{current.scopeLabel} · {payload.exercises.length} bài · tự viết code rồi chấm bằng test case</p>
          </div>
          {payload.exercises.map((ex, i) => {
            const key = `${current.id}:${i}`;
            const open = openIdx === i;
            const lang = langs[key] ?? (LANGUAGES.some((l) => l.id === ex.language) ? ex.language : props.course.language);
            const code = codes[key] ?? (ex.starterCode || STARTERS[lang] || "");
            return (
              <div key={i} className="soft-card">
                <button type="button" className="flex w-full items-center gap-2 p-4 text-left" onClick={() => setOpenIdx(open ? null : i)}
                  aria-expanded={open}>
                  {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  <span className="flex-1 font-semibold text-[var(--text)]">Bài {i + 1}. {ex.title}</span>
                  <span className="rounded-sm border border-[var(--border)] px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--dim)]">
                    {ex.kind === "code" ? "Viết code" : ex.kind === "bug" ? "Sửa bug" : ex.kind === "output" ? "Đoán output" : "Điền chỗ trống"}
                  </span>
                  {passedSet.has(key)
                    ? <span className="inline-flex items-center gap-1 font-semibold text-[var(--green)]"><Check size={16} /> Đạt</span>
                    : attemptedSet.has(key)
                      ? <span className="text-sm text-[var(--amber)]">Đã thử</span>
                      : null}
                </button>
                {open && (
                  <div className="space-y-4 border-t border-[var(--border)] p-4">
                    <div className="flex flex-wrap gap-2 text-sm text-[var(--dim)]">
                      {ex.concept && <span>Khái niệm: {ex.concept}</span>}
                      <SourceTag source={ex.source} />
                    </div>
                    <div className="text-[var(--text)]"><Markdown text={ex.prompt} /></div>
                    {ex.tests.length > 0 && (
                      <div className="rounded-md border border-[var(--border)] bg-[#fbfaf6] p-3 font-mono text-sm text-[var(--text)]">
                        <p className="font-sans font-semibold">Ví dụ test:</p>
                        <p className="whitespace-pre-wrap">stdin: {ex.tests[0]?.stdin || "(trống)"}</p>
                        <p className="whitespace-pre-wrap">stdout kỳ vọng: {ex.tests[0]?.expected}</p>
                        {ex.tests.length > 1 && <p className="font-sans text-[var(--dim)]">…và {ex.tests.length - 1} test khác khi chấm.</p>}
                      </div>
                    )}
                    <RunnerPanel props={props}
                      language={lang} setLanguage={(l) => setLangs({ ...langs, [key]: l })}
                      code={code} setCode={(c) => setCodes({ ...codes, [key]: c })}
                      stdin={stdins[key] ?? ex.tests[0]?.stdin ?? ""} setStdin={(s) => setStdins({ ...stdins, [key]: s })}
                      tests={ex.tests} generatedId={current.id} exerciseIndex={i} />
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={btnSmall}
                        disabled={(hintsShown[key] ?? 0) >= ex.hints.length}
                        onClick={() => setHintsShown({ ...hintsShown, [key]: (hintsShown[key] ?? 0) + 1 })}>
                        <Lightbulb size={15} /> Gợi ý {(hintsShown[key] ?? 0) + 1}/{ex.hints.length}
                      </button>
                      <button type="button" className={btnSmall} onClick={() => setSolutionShown({ ...solutionShown, [key]: !solutionShown[key] })}>
                        <Eye size={15} /> {solutionShown[key] ? "Ẩn lời giải" : "Xem lời giải"}
                      </button>
                    </div>
                    {(hintsShown[key] ?? 0) > 0 && (
                      <ol className="list-decimal space-y-1 pl-5 text-[var(--text)]">
                        {ex.hints.slice(0, hintsShown[key]).map((h, hi) => <li key={hi}><Markdown text={h} /></li>)}
                      </ol>
                    )}
                    {solutionShown[key] && (
                      <div className="space-y-2 rounded-md border border-[var(--border)] bg-[#fbfaf6] p-4">
                        <p className="font-bold text-[var(--text)]">Lời giải</p>
                        <pre className="overflow-x-auto rounded-md border border-[var(--border)] bg-[#fbfaf6] p-3 font-mono text-sm text-[var(--text)]">{ex.solution}</pre>
                        <div className="text-[var(--text)]"><Markdown text={ex.explanation} /></div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ================= Exam ================= */

export function ExamModule(props: ModuleProps) {
  const qc = useQueryClient();
  const items = useGenerated(props.course.id, "exam");
  const cheats = useGenerated(props.course.id, "cheatsheet");
  const genExam = useGenerate(props, "exam");
  const genCheat = useGenerate(props, "cheatsheet");
  const del = useDeleteGenerated(props);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [minutes, setMinutes] = useState(60);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [remain, setRemain] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<number, number | string>>({});
  const [codes, setCodes] = useState<Record<number, string>>({});
  const [codeResults, setCodeResults] = useState<Record<number, RunOut>>({});
  const [submitted, setSubmitted] = useState(false);
  const [feynmanTopic, setFeynmanTopic] = useState("");
  const [feynmanText, setFeynmanText] = useState("");
  const [feynmanOut, setFeynmanOut] = useState<ApiResponse<typeof api, "feynman"> | null>(null);

  const list = items.data?.items ?? [];
  const current = list.find((i) => i.id === selectedId) ?? list[0];
  const payload = current ? parsePayload<ExamPayload>(current.payloadJson, { title: "", questions: [] }) : null;
  const cheatList = cheats.data?.items ?? [];
  const cheat = cheatList[0] ? parsePayload<{ title: string; markdown: string }>(cheatList[0].payloadJson, { title: "", markdown: "" }) : null;

  useEffect(() => {
    if (startedAt === null || submitted) return;
    const t = setInterval(() => {
      const left = minutes * 60 - Math.floor((Date.now() - startedAt) / 1000);
      setRemain(Math.max(0, left));
      if (left <= 0) clearInterval(t);
    }, 1000);
    return () => clearInterval(t);
  }, [startedAt, minutes, submitted]);

  const runExamCode = useMutation({
    mutationFn: (qi: number) => {
      const q = payload?.questions[qi];
      if (!q) throw new Error("Không có câu hỏi");
      return api.runCode({
        courseId: props.course.id, generatedId: current?.id ?? null, exerciseIndex: qi,
        language: (LANGUAGES.some((l) => l.id === q.language) ? q.language : props.course.language) as never,
        code: codes[qi] ?? q.starterCode ?? "", stdin: q.tests[0]?.stdin ?? "", tests: q.tests,
      });
    },
    onSuccess: (r, qi) => setCodeResults((prev) => ({ ...prev, [qi]: r })),
    onError: (e) => props.notify(e instanceof Error ? e.message : "Chấm code thất bại", true),
  });

  const saveAttempt = useMutation({
    mutationFn: (args: { score: number; total: number; detailJson: string }) =>
      api.saveAttempt({ courseId: props.course.id, generatedId: current?.id ?? 0, kind: "exam", ...args }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["attempts", props.course.id] });
      qc.invalidateQueries({ queryKey: ["dashboard", props.course.id] });
    },
  });

  const feynman = useMutation({
    mutationFn: () => api.feynman({ courseId: props.course.id, topic: feynmanTopic, explanation: feynmanText, uiLanguage: uiLanguage() }),
    onSuccess: (r) => setFeynmanOut(r),
    onError: (e) => props.notify(e instanceof Error ? e.message : "Đối chiếu Feynman thất bại", true),
  });

  const questionScore = (qi: number): number => {
    const q = payload?.questions[qi];
    if (!q) return 0;
    if (q.kind === "mcq" || q.kind === "tf") return answers[qi] === q.answerIndex ? q.points : 0;
    if (q.kind === "code") {
      const r = codeResults[qi];
      return r && r.total > 0 ? (r.passed / r.total) * q.points : 0;
    }
    return 0; // short/essay tự chấm theo rubric, không tự cho điểm
  };

  const submit = () => {
    if (!payload) return;
    setSubmitted(true);
    const perConcept: Record<string, { correct: number; total: number }> = {};
    let score = 0;
    let total = 0;
    payload.questions.forEach((q, i) => {
      const s = questionScore(i);
      score += s;
      total += q.points;
      const key = q.concept || q.weekLabel || "Khác";
      perConcept[key] = perConcept[key] ?? { correct: 0, total: 0 };
      perConcept[key].total += 1;
      if (s >= q.points * 0.99) perConcept[key].correct += 1;
    });
    saveAttempt.mutate({
      score: Math.round(score * 100) / 100, total,
      detailJson: JSON.stringify({ perConcept, minutes, usedSeconds: startedAt ? Math.floor((Date.now() - startedAt) / 1000) : 0 }),
    });
  };

  const autoScore = payload ? payload.questions.reduce((s, _, i) => s + questionScore(i), 0) : 0;
  const totalPoints = payload ? payload.questions.reduce((s, q) => s + q.points, 0) : 0;
  const weakList = useMemo(() => {
    if (!payload || !submitted) return [];
    const map = new Map<string, { lost: number; total: number }>();
    payload.questions.forEach((q, i) => {
      const key = q.concept || q.weekLabel || "Khác";
      const cur = map.get(key) ?? { lost: 0, total: 0 };
      cur.lost += q.points - questionScore(i);
      cur.total += q.points;
      map.set(key, cur);
    });
    return [...map.entries()].filter(([, v]) => v.lost > 0).sort((a, b) => b[1].lost - a[1].lost);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload, submitted, answers, codeResults]);

  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <GenerateBar label="Tạo đề luyện thi từ tài liệu" weeks={props.weeks} materials={props.materials}
          defaultCount={20} countLabel="Số câu" minCount={5} maxCount={60} pending={genExam.isPending} onGenerate={(o) => genExam.mutate(o)} />
        <ItemPicker items={list} selectedId={current?.id ?? null}
          onSelect={(id) => { setSelectedId(id); setAnswers({}); setSubmitted(false); setStartedAt(null); setRemain(null); }}
          onDelete={(id) => del.mutate(id)} />
        {!payload && <p className="text-[var(--dim)]">{emptyHint("đề luyện thi")}</p>}
        {payload && current && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex-1">
                <h2 className="text-xl font-bold text-[var(--text)]">{payload.title}</h2>
                <p className="text-sm text-[var(--dim)]">{current.scopeLabel} · {payload.questions.length} câu · tổng {totalPoints} điểm</p>
              </div>
              {startedAt === null && !submitted && (
                <>
                  <label className="flex items-center gap-2 text-sm text-[var(--dim)]">
                    Thời gian (phút)
                    <input aria-label="Thời gian làm bài phút" type="number" min={5} max={300} className="w-20 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 font-mono font-semibold text-[var(--text)]"
                      value={minutes} onChange={(e) => setMinutes(Math.max(5, Number(e.target.value) || 60))} />
                  </label>
                  <button type="button" className={btnPrimary} onClick={() => { setStartedAt(Date.now()); setRemain(minutes * 60); }}>
                    <Timer size={16} /> Bắt đầu làm bài
                  </button>
                </>
              )}
              {startedAt !== null && !submitted && remain !== null && (
                <span className={`rounded-md border px-3 py-1 font-mono font-bold ${remain < 300 ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[#1a1917] bg-[var(--surface)]"}`}>
                  {String(Math.floor(remain / 60)).padStart(2, "0")}:{String(remain % 60).padStart(2, "0")}
                </span>
              )}
              {submitted && (
                <span className="rounded-md bg-[#1a1917] px-3 py-1 font-mono font-bold text-white">
                  Điểm tự chấm: {autoScore.toFixed(2)}/{totalPoints} (câu tự luận tự đối chiếu rubric bên dưới)
                </span>
              )}
            </div>
            {startedAt === null && !submitted && (
              <p className="rounded-md border border-[var(--border)] bg-[#fbfaf6] p-3 text-sm text-[var(--dim)]">
                Bấm Bắt đầu để hiện đề và bấm giờ. Trắc nghiệm + code chấm tự động; tự luận tự chấm theo rubric.
              </p>
            )}
            {(startedAt !== null || submitted) && payload.questions.map((q, qi) => (
              <div key={qi} className="soft-card p-4">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-mono text-[13px] font-bold text-[var(--accent)]">Q{String(qi + 1).padStart(2, "0")}.</span>
                  <span className="text-[var(--dim)]">
                    {q.kind === "mcq" ? "Trắc nghiệm" : q.kind === "tf" ? "Đúng/Sai" : q.kind === "code" ? "Code" : q.kind === "essay" ? "Tự luận" : "Điền ngắn"}
                    {" · "}{q.points} điểm{q.concept ? ` · ${q.concept}` : ""}{q.weekLabel ? ` · ${q.weekLabel}` : ""}
                  </span>
                  {submitted && (q.kind === "mcq" || q.kind === "tf" || q.kind === "code") && (
                    <span className="font-semibold text-[var(--text)]">Đạt {questionScore(qi).toFixed(2)}/{q.points}</span>
                  )}
                </div>
                <div className="mt-1 text-[var(--text)]"><Markdown text={q.question} /></div>
                {(q.kind === "mcq" || q.kind === "tf") && (
                  <div className="mt-2 space-y-2">
                    {q.options.map((opt, oi) => {
                      const chosen = answers[qi] === oi;
                      const cls = submitted
                        ? q.answerIndex === oi ? "border-[var(--green)] bg-[var(--surface2)] font-semibold" : chosen ? "border-[var(--red)]" : "border-[var(--border)] opacity-70"
                        : chosen ? "border-[var(--accent)] bg-[var(--surface2)] font-semibold" : "border-[var(--border)]";
                      return (
                        <button key={oi} type="button" disabled={submitted} onClick={() => setAnswers({ ...answers, [qi]: oi })}
                          className={`block w-full rounded-md border px-4 py-2.5 text-left text-[var(--text)] transition ${cls}`}>
                          <span className="mr-2 font-mono text-sm font-bold text-[var(--dim)]">{"ABCD"[oi] ?? oi + 1}.</span>{opt}
                        </button>
                      );
                    })}
                  </div>
                )}
                {(q.kind === "short" || q.kind === "essay") && (
                  <textarea aria-label={`Bài làm câu ${qi + 1}`} className={`${inputCls} mt-2`} rows={q.kind === "essay" ? 6 : 2}
                    disabled={submitted} value={String(answers[qi] ?? "")}
                    onChange={(e) => setAnswers({ ...answers, [qi]: e.target.value })}
                    placeholder="Viết bài làm tại đây…" />
                )}
                {q.kind === "code" && (
                  <div className="mt-2 space-y-2">
                    <CodeEditor label={`Code câu ${qi + 1}`} rows={10}
                      value={codes[qi] ?? q.starterCode ?? STARTERS[props.course.language] ?? ""}
                      onChange={(c) => setCodes({ ...codes, [qi]: c })} />
                    <button type="button" className={btnSmall} disabled={runExamCode.isPending} onClick={() => runExamCode.mutate(qi)}>
                      {runExamCode.isPending ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
                      Chạy và chấm {q.tests.length} test case
                    </button>
                    {codeResults[qi] && (
                      <p className="font-semibold text-[var(--text)]">
                        Đạt {codeResults[qi]?.passed}/{codeResults[qi]?.total} test
                        {codeResults[qi]?.results.filter((r) => !r.pass).map((r, ri) => (
                          <span key={ri} className="block font-mono text-sm font-normal text-[var(--red)]">
                            stdin {JSON.stringify(r.stdin)} → kỳ vọng {JSON.stringify(r.expected)}, nhận {JSON.stringify(r.actual)}{r.stderr ? `, lỗi: ${r.stderr.slice(0, 200)}` : ""}
                          </span>
                        ))}
                      </p>
                    )}
                  </div>
                )}
                {submitted && (
                  <div className="mt-3 rounded-md border border-[var(--border)] bg-[#fbfaf6] p-3 text-sm text-[var(--text)]">
                    {q.answerText && <div className="mb-1"><span className="font-semibold">Đáp án mẫu / rubric: </span><Markdown text={q.answerText} /></div>}
                    <Markdown text={q.explanation} />
                    <div className="mt-1"><SourceTag source={q.source} /></div>
                  </div>
                )}
              </div>
            ))}
            {startedAt !== null && !submitted && (
              <button type="button" className={btnPrimary} onClick={submit}>Nộp bài</button>
            )}
            {submitted && weakList.length > 0 && (
              <div className="soft-card border-l-[3px] border-l-[var(--accent)] p-4">
                <h3 className="font-bold text-[var(--text)]">Phần cần ôn bù (theo điểm mất)</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--text)]">
                  {weakList.map(([concept, v]) => (
                    <li key={concept}>{concept}: mất {v.lost.toFixed(2)}/{v.total} điểm — tạo thêm flashcard/quiz riêng cho phần này hoặc đọc lại tóm tắt.</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-[var(--text)]">Cheat sheet</h2>
        <GenerateBar label="Tạo cheat sheet từ tài liệu" weeks={props.weeks} materials={props.materials}
          showCount={false} showDifficulty={false} pending={genCheat.isPending} onGenerate={(o) => genCheat.mutate(o)} />
        {cheat && cheatList[0] && (
          <div className="soft-card p-4 sm:p-6">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-bold text-[var(--text)]">{cheat.title}</h3>
              <button type="button" className={btnSmall} onClick={() => download(`${cheat.title || "cheat-sheet"}.md`, cheat.markdown, "text/markdown;charset=utf-8")}>
                <Download size={15} /> Xuất Markdown
              </button>
            </div>
            <Markdown text={cheat.markdown} />
          </div>
        )}
      </section>

      <section className="space-y-3 soft-card p-4">
        <h2 className="text-lg font-bold text-[var(--text)]">Feynman — tự giảng lại</h2>
        <p className="text-sm text-[var(--dim)]">Giảng lại bằng lời của mình, app đối chiếu với tài liệu và chỉ ra chỗ thiếu/sai.</p>
        <Field label="Chủ đề">
          <input {...FIELDS.feynman.topic} aria-label="Chủ đề Feynman" className={inputCls} value={feynmanTopic}
            onChange={(e) => setFeynmanTopic(e.target.value)} placeholder="Ví dụ: Hash table và xử lý collision" />
        </Field>
        <Field label="Bài giảng của bạn">
          <textarea {...FIELDS.feynman.explanation} aria-label="Bài giảng Feynman" className={inputCls} rows={7} value={feynmanText}
            onChange={(e) => setFeynmanText(e.target.value)} placeholder="Giảng lại từ đầu, không nhìn tài liệu…" />
        </Field>
        <button type="button" className={btnPrimary} disabled={feynman.isPending || !feynmanTopic.trim() || feynmanText.trim().length < 20}
          onClick={() => feynman.mutate()}>
          {feynman.isPending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Đối chiếu với tài liệu
        </button>
        {feynmanOut && (
          <div className="space-y-3 text-[var(--text)]">
            <p className="rounded-md border border-[var(--border)] bg-[#fbfaf6] p-3"><span className="font-bold">Nhận xét: </span>{feynmanOut.verdict}</p>
            <p className="font-mono text-[12px] text-[var(--dim)]">Đối chiếu bằng {feynmanOut.providerLabel}</p>
            {feynmanOut.covered.length > 0 && (
              <div>
                <h3 className="font-bold text-[var(--green)]">Đã nói đúng và đủ</h3>
                <ul className="list-disc pl-5">{feynmanOut.covered.map((c, i) => <li key={i}>{c}</li>)}</ul>
              </div>
            )}
            {feynmanOut.missing.length > 0 && (
              <div>
                <h3 className="font-bold text-[var(--amber)]">Còn thiếu</h3>
                <ul className="list-disc space-y-1 pl-5">
                  {feynmanOut.missing.map((m, i) => (
                    <li key={i}><span className="font-semibold">{m.concept}</span> — {m.why} <SourceTag source={m.source} /></li>
                  ))}
                </ul>
              </div>
            )}
            {feynmanOut.misconceptions.length > 0 && (
              <div>
                <h3 className="font-bold text-[var(--red)]">Chỗ sai / mơ hồ</h3>
                <ul className="list-disc pl-5">{feynmanOut.misconceptions.map((m, i) => <li key={i}>{m}</li>)}</ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

/* ================= Notes ================= */

export function NotesModule(props: ModuleProps) {
  const qc = useQueryClient();
  const notesQ = useQuery({ queryKey: ["notes", props.course.id], queryFn: () => api.listNotes({ courseId: props.course.id }) });
  const notes = notesQ.data?.notes ?? [];
  const [editing, setEditing] = useState<{ id: number | null; title: string; body: string; weekId: number | null; concept: string; pinned: boolean } | null>(null);
  const [preview, setPreview] = useState(false);
  const [filter, setFilter] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["notes", props.course.id] });
  const save = useMutation({
    mutationFn: () => api.saveNote({
      id: editing?.id ?? null, courseId: props.course.id, weekId: editing?.weekId ?? null,
      title: editing?.title ?? "", body: editing?.body ?? "", pinned: editing?.pinned ?? false,
      concept: editing?.concept ?? "",
    }),
    onSuccess: (r) => { props.notify(r.message); invalidate(); },
    onError: (e) => props.notify(e instanceof Error ? e.message : "Lưu ghi chú thất bại", true),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteNote({ id }),
    onSuccess: (r) => { props.notify(r.message); invalidate(); },
    onError: (e) => props.notify(e instanceof Error ? e.message : "Xóa ghi chú thất bại", true),
  });

  const filtered = notes.filter((n) => `${n.title} ${n.body} ${n.concept}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input aria-label="Tìm ghi chú" className={`${inputCls} max-w-sm flex-1`} placeholder="Tìm ghi chú…"
          value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button type="button" className={btnPrimary}
          onClick={() => { setEditing({ id: null, title: "", body: "", weekId: null, concept: "", pinned: false }); setPreview(false); }}>
          <Plus size={16} /> Ghi chú mới
        </button>
        <button type="button" className={btnGhost} disabled={!notes.length}
          onClick={() => download(`ghi-chu-${props.course.name}.md`,
            notes.map((n) => `# ${n.title || "Ghi chú"}\n\n${n.body}`).join("\n\n---\n\n"), "text/markdown;charset=utf-8")}>
          <Download size={16} /> Xuất tất cả Markdown
        </button>
      </div>
      {editing && (
        <div className="soft-card space-y-3 border-t-[3px] border-t-[#1a1917] p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <Field label="Tiêu đề">
                <input {...FIELDS.saveNote.title} aria-label="Tiêu đề ghi chú" className={inputCls} value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
              </Field>
            </div>
            <Field label="Tuần/chương">
              <select aria-label="Tuần của ghi chú" className={inputCls} value={editing.weekId ?? ""}
                onChange={(e) => setEditing({ ...editing, weekId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Không gắn tuần</option>
                {props.weeks.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
              </select>
            </Field>
            <Field label="Khái niệm liên quan">
              <input {...FIELDS.saveNote.concept} aria-label="Khái niệm ghi chú" className={inputCls} value={editing.concept}
                onChange={(e) => setEditing({ ...editing, concept: e.target.value })} />
            </Field>
          </div>
          {preview ? (
            <div className="min-h-40 rounded-md border border-[var(--border)] bg-[#fbfaf6] p-4"><Markdown text={editing.body} /></div>
          ) : (
            <textarea {...FIELDS.saveNote.body} aria-label="Nội dung ghi chú Markdown" className={`${inputCls} font-mono text-sm`} rows={10}
              value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })}
              placeholder={"# Tiêu đề\n- Ý chính\n\n```python\n# code block\n```"} />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-[var(--text)]">
              <input type="checkbox" checked={editing.pinned} onChange={(e) => setEditing({ ...editing, pinned: e.target.checked })} />
              Ghim ghi chú
            </label>
            <span className="flex-1" />
            <button type="button" className={btnGhost} onClick={() => setPreview((p) => !p)}>{preview ? "Sửa tiếp" : "Xem trước"}</button>
            <button type="button" className={btnGhost} onClick={() => setEditing(null)}>Đóng</button>
            <button type="button" className={btnPrimary} disabled={save.isPending} onClick={() => save.mutate()}>Lưu ghi chú</button>
          </div>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {filtered.map((n) => (
          <article key={n.id} className="soft-card border-l-[3px] border-l-[#1a1917] p-4">
            <div className="flex items-start gap-2">
              <h3 className="flex-1 font-bold text-[var(--text)]">
                {n.pinned && <Pin size={15} className="mr-1 inline text-[var(--accent)]" />}
                {n.title || "Ghi chú không tiêu đề"}
              </h3>
              <button type="button" aria-label="Sửa ghi chú" className={btnSmall}
                onClick={() => { setEditing({ id: n.id, title: n.title, body: n.body, weekId: n.weekId, concept: n.concept, pinned: n.pinned }); setPreview(false); }}>
                <Pencil size={14} />
              </button>
              <button type="button" aria-label="Xóa ghi chú" className={btnSmall} onClick={() => setConfirmDelete(n.id)}>
                <Trash2 size={14} />
              </button>
            </div>
            <p className="text-xs text-[var(--dim)]">
              {props.weeks.find((w) => w.id === n.weekId)?.title ?? ""}{n.concept ? ` · ${n.concept}` : ""} · sửa {fmtDateTime(n.updatedAt)}
            </p>
            <div className="mt-2 max-h-64 overflow-y-auto text-[var(--text)]"><Markdown text={n.body} /></div>
          </article>
        ))}
      </div>
      {notes.length === 0 && !editing && (
        <p className="text-[var(--dim)]">Chưa có ghi chú nào.</p>
      )}
      {confirmDelete !== null && (
        <Confirm text="Xóa ghi chú này?" onCancel={() => setConfirmDelete(null)}
          onConfirm={() => { del.mutate(confirmDelete); setConfirmDelete(null); }} />
      )}
    </div>
  );
}

/* ================= Q&A ================= */

// Bản desktop dùng public/chat.js + chat.css cho chat nhiều lượt theo tài
// liệu (actions listChats/getChat/sendChat/renameChat/deleteChat ở server).
// Component dưới đây là giao diện hỏi một lượt dự phòng khi không có overlay.
export function QaModule(props: ModuleProps) {
  const qc = useQueryClient();
  const qaQ = useQuery({ queryKey: ["qa", props.course.id], queryFn: () => api.listQa({ courseId: props.course.id }) });
  const [question, setQuestion] = useState("");
  const ask = useMutation({
    mutationFn: () => api.askQuestion({ courseId: props.course.id, question: question.trim(), uiLanguage: uiLanguage() }),
    onSuccess: () => { setQuestion(""); qc.invalidateQueries({ queryKey: ["qa", props.course.id] }); },
    onError: (e) => props.notify(e instanceof Error ? e.message : "Hỏi đáp thất bại", true),
  });
  const items = qaQ.data?.items ?? [];
  return (
    <div className="space-y-4">
      <div className="soft-card p-4">
        <Field label="Hỏi theo tài liệu của môn">
          <textarea {...FIELDS.askQuestion.question} aria-label="Câu hỏi" className={inputCls} rows={3} value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ví dụ: Why does binary search require a sorted array? / Phân biệt stack và queue trong tài liệu…" />
        </Field>
        <div className="mt-3 flex items-center gap-3">
          <button type="button" className={btnPrimary} disabled={ask.isPending || question.trim().length < 2} onClick={() => ask.mutate()}>
            {ask.isPending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            {ask.isPending ? "Đang tìm trong tài liệu…" : "Hỏi"}
          </button>
          <span className="text-sm text-[var(--dim)]">Trả lời kèm trích nguồn từ tài liệu.</span>
        </div>
      </div>
      {items.map((item) => (
        <article key={item.id} className="soft-card border-l-[3px] border-l-[var(--accent)] p-4">
          <h3 className="font-bold text-[var(--text)]">{item.question}</h3>
          <p className="text-xs text-[var(--dim)]">{fmtDateTime(item.createdAt)}</p>
          <div className="mt-2 text-[var(--text)]"><Markdown text={item.answer} /></div>
          {item.sources.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer font-medium text-[var(--accent)]">Đoạn nguồn đã dùng ({item.sources.length})</summary>
              <div className="mt-2 space-y-2">
                {item.sources.map((s, i) => (
                  <div key={i} className="rounded-md border border-[var(--border)] bg-[#fbfaf6] p-3 text-sm text-[var(--text)]">
                    <p className="mb-1 font-semibold">{s.source}</p>
                    <p className="whitespace-pre-wrap">{s.excerpt}</p>
                  </div>
                ))}
              </div>
            </details>
          )}
        </article>
      ))}
      {items.length === 0 && <p className="text-[var(--dim)]">Chưa có câu hỏi nào.</p>}
    </div>
  );
}

export { Notice };
