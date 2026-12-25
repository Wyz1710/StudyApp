import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { OneScreen, SafeAreaTopScrim, bytesToBase64 } from "./sdk-client";
import { PdfViewer } from "./sdk-pdf";
import {
  ArrowLeft, BookOpen, ChevronRight, Code2, Download, FileText, GraduationCap,
  HelpCircle, Layers, LayoutDashboard, Network, NotebookPen, Pencil, Plus,
  KeyRound, Loader2, Search, Settings, Sparkles, Target, Trash2, Upload,
} from "lucide-react";
import { FIELDS } from "./fields-stub";
import { api } from "./api";

import {
  Confirm, Field, LANGUAGES, Modal, Notice, btnGhost, btnPrimary, btnSmall,
  download, fmtDateTime, fmtSize, inputCls,
} from "./lib";
import {
  ExamModule, ExercisesModule, FlashcardsModule, MindmapModule, NotesModule, QaModule,
  QuizModule, SummaryModule, type Course, type MaterialMeta, type Week,
} from "./modules";

type ModuleId = "overview" | "materials" | "summary" | "mindmap" | "flashcards" | "quiz" | "exercises" | "exam" | "notes" | "qa" | "settings";

const MODULES: { id: ModuleId; label: string; icon: typeof BookOpen }[] = [
  { id: "overview", label: "Tổng quan", icon: LayoutDashboard },
  { id: "materials", label: "Tài liệu", icon: FileText },
  { id: "summary", label: "Tóm tắt", icon: BookOpen },
  { id: "mindmap", label: "Mindmap", icon: Network },
  { id: "flashcards", label: "Flashcard", icon: Layers },
  { id: "quiz", label: "Quiz", icon: Target },
  { id: "exercises", label: "Bài tập", icon: Code2 },
  { id: "notes", label: "Ghi chú", icon: NotebookPen },
  { id: "qa", label: "Hỏi đáp", icon: HelpCircle },
  { id: "exam", label: "Luyện thi", icon: GraduationCap },
  { id: "settings", label: "Cài đặt", icon: Settings },
];

function CourseAvatar({ name, size = "md" }: { name: string; size?: "md" | "sm" }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "M";
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-md bg-[#1a1917] font-mono font-bold text-white ${size === "md" ? "h-12 w-12 text-base" : "h-10 w-10 text-sm"}`}>
      {initials}
    </span>
  );
}

export function App() {
  const qc = useQueryClient();
  const stateQ = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}) });
  const [courseId, setCourseId] = useState<number | null>(null);
  const [module, setModule] = useState<ModuleId>("overview");
  const [showAi, setShowAi] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const notify = (text: string, error = false) => {
    setNotice({ text, error });
    setTimeout(() => setNotice((n) => (n?.text === text ? null : n)), 7000);
  };

  const courses = stateQ.data?.courses ?? [];
  const weeks = stateQ.data?.weeks ?? [];
  const course = courses.find((c) => c.id === courseId) ?? null;
  const courseWeeks = useMemo(() => weeks.filter((w) => w.courseId === courseId), [weeks, courseId]);

  const materialsQ = useQuery({
    queryKey: ["materials", courseId],
    queryFn: () => api.listMaterials({ courseId: courseId ?? 0 }),
    enabled: courseId !== null,
  });
  const materials = materialsQ.data?.materials ?? [];

  const openCourse = (id: number, mod: ModuleId = "overview") => {
    setCourseId(id);
    setModule(mod);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="min-h-screen text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="#f6f5f0" />
      {notice && (
        <div className="fixed inset-x-3 top-3 z-[60] mx-auto max-w-xl pt-safe">
          <div className="shadow-lg">
            <Notice text={notice.text} tone={notice.error ? "error" : "ok"} />
          </div>
        </div>
      )}
      {showAi ? (
        <AiSettingsPage notify={notify} onBack={() => setShowAi(false)} refresh={() => qc.invalidateQueries({ queryKey: ["state"] })} />
      ) : !course ? (
        <Home
          courses={courses} loading={stateQ.isPending}
          notify={notify} openCourse={openCourse} openAi={() => setShowAi(true)}
          refresh={() => qc.invalidateQueries({ queryKey: ["state"] })}
        />
      ) : (
        <div className="mx-auto flex max-w-[1440px] flex-col lg:flex-row">
          <aside className="border-b border-[var(--border)] bg-[var(--surface)] lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
            <div className="px-4 pb-2 pt-safe lg:pt-5">
              <button type="button" onClick={() => setCourseId(null)}
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--dim)] transition hover:text-[var(--accent)]">
                <ArrowLeft size={16} /> Môn học
              </button>
              <div className="mt-3 flex items-center gap-3 px-2">
                <CourseAvatar name={course.name} size="sm" />
                <div className="min-w-0">
                  <h1 className="truncate font-extrabold leading-tight tracking-tight">{course.name}</h1>
                  <p className="truncate text-[12px] text-[var(--night-dim,#C9C2B4)]">
                    {[course.code, `${course.materialCount} tài liệu`].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </div>
            </div>
            <nav aria-label="Chức năng của môn" className="flex gap-1 overflow-x-auto px-3 pb-3 pt-2 lg:flex-1 lg:flex-col lg:overflow-y-auto lg:pb-5">
              {MODULES.map((m) => {
                const Icon = m.icon;
                const active = module === m.id;
                return (
                  <button key={m.id} type="button" onClick={() => setModule(m.id)} aria-current={active ? "page" : undefined}
                    className={`flex shrink-0 items-center gap-2.5 rounded-md border px-3 py-2 text-left text-[15px] transition ${active ? "border-[#1a1917] bg-[#1a1917] font-bold text-white" : "border-transparent font-medium text-[var(--text)] hover:border-[var(--border)] hover:bg-[var(--surface2)]"} ${m.id === "settings" ? "lg:mt-auto" : ""}`}>
                    <Icon size={17} strokeWidth={active ? 2.2 : 1.8} className={active ? "text-white" : "text-[var(--dim)]"} />
                    {m.label}
                    {m.id === "flashcards" && course.dueCards > 0 && (
                      <span className={`ml-auto rounded-sm px-1.5 py-0.5 font-mono text-[11px] font-bold ${active ? "bg-[var(--accent)] text-white" : "border border-[var(--accent)] text-[var(--accent)]"}`}>{course.dueCards}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
          <main data-module={module} className="cozy-module mx-auto w-full min-w-0 max-w-[1080px] flex-1 px-4 py-6 pb-safe-offset-24 sm:px-7 lg:py-8">
            <div className="mb-7 border-b border-[var(--border)] pb-3">
              <h2 className="text-[28px] font-extrabold leading-tight tracking-tight">
                {MODULES.find((m) => m.id === module)?.label}
              </h2>
            </div>
            {module === "overview" && (
              <Overview course={course} weeks={courseWeeks} materials={materials}
                go={(m) => setModule(m)} />
            )}
            {module === "materials" && (
              <Materials course={course} weeks={courseWeeks} materials={materials} notify={notify} />
            )}
            {module === "summary" && <SummaryModule course={course} weeks={courseWeeks} materials={materials} notify={notify} />}
            {module === "mindmap" && <MindmapModule course={course} weeks={courseWeeks} materials={materials} notify={notify} />}
            {module === "flashcards" && <FlashcardsModule course={course} weeks={courseWeeks} materials={materials} notify={notify} />}
            {module === "quiz" && <QuizModule course={course} weeks={courseWeeks} materials={materials} notify={notify} />}
            {module === "exercises" && <ExercisesModule course={course} weeks={courseWeeks} materials={materials} notify={notify} />}
            {module === "exam" && <ExamModule course={course} weeks={courseWeeks} materials={materials} notify={notify} />}
            {module === "notes" && <NotesModule course={course} weeks={courseWeeks} materials={materials} notify={notify} />}
            {module === "qa" && <QaModule course={course} weeks={courseWeeks} materials={materials} notify={notify} />}
            {module === "settings" && (
              <CourseSettings course={course} notify={notify}
                onDeleted={() => setCourseId(null)} onOpenAi={() => setShowAi(true)} />
            )}
          </main>
        </div>
      )}
    </div>
  );
}

/* ================= Home: danh sách môn ================= */

const KIND_LABEL: Record<string, string> = {
  course: "Môn", material: "Tài liệu", note: "Ghi chú", flashcard: "Flashcard",
  summary: "Tóm tắt", mindmap: "Mindmap", conceptmap: "Mindmap", quiz: "Quiz",
  exercises: "Bài tập", exam: "Luyện thi", cheatsheet: "Cheat sheet",
};

function Home({ courses, loading, notify, openCourse, refresh, openAi }: {
  courses: Course[];
  loading: boolean;
  notify: (t: string, e?: boolean) => void;
  openCourse: (id: number, mod?: ModuleId) => void;
  refresh: () => void;
  openAi: () => void;
}) {
  const [courseForm, setCourseForm] = useState<null | {
    name: string; code: string; language: string; examFormat: string;
  }>(null);
  const [search, setSearch] = useState("");
  const searchQ = useQuery({
    queryKey: ["search", search],
    queryFn: () => api.searchAll({ q: search.trim() }),
    enabled: search.trim().length >= 2,
  });

  const saveCourse = useMutation({
    mutationFn: () => api.saveCourse({
      id: null, teacher: "", goal: "", depth: "both",
      ...(courseForm as NonNullable<typeof courseForm>),
    }),
    onSuccess: (r) => { notify(r.message); setCourseForm(null); refresh(); openCourse(r.id, "materials"); },
    onError: (e) => notify(e instanceof Error ? e.message : "Tạo môn thất bại", true),
  });

  const totalDue = courses.reduce((sum, c) => sum + c.dueCards, 0);
  const totalMaterials = courses.reduce((sum, c) => sum + c.materialCount, 0);
  const newCourse = () => setCourseForm({ name: "", code: "", language: "python", examFormat: "mixed" });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = courses.find((c) => c.id === selectedId) ?? courses[0] ?? null;
  const pillModules = MODULES.filter((m) => !["overview", "settings"].includes(m.id));

  return (
    <div className="cozy-home">
      <header className="cozy-topbar">
        <div className="cozy-brand"><span className="cozy-logo">S</span><span><strong>StudyApp</strong><small>phòng học cozy</small></span></div>
        <div className="cozy-search">
          <Search size={16} />
          <input {...FIELDS.searchAll.q} aria-label="Tìm kiếm" placeholder="Tìm môn, tài liệu, khái niệm…"
            value={search} onChange={(e) => setSearch(e.target.value)} />
          <kbd>Ctrl K</kbd>
          {search.trim().length >= 2 && (
            <div className="cozy-search-results">
              {(searchQ.data?.results ?? []).map((r, i) => (
                <button key={i} type="button" onClick={() => openCourse(r.courseId)}>
                  <span>{KIND_LABEL[r.kind] ?? r.kind}</span><strong>{r.title}</strong><small>{r.courseName}</small>
                </button>
              ))}
              {searchQ.data && searchQ.data.results.length === 0 && <p>Không tìm thấy “{search}”.</p>}
            </div>
          )}
        </div>
        <div className="cozy-top-actions">
          <button type="button" onClick={openAi}><Sparkles size={16} /> Cài đặt AI</button>
          <button type="button" className="primary" onClick={newCourse}><Plus size={16} /> Môn mới</button>
        </div>
      </header>

      <div className="cozy-window" aria-hidden>
        <span className="cozy-moon" /><span className="cozy-rain" />
        <span className="cozy-neon">lofi<br />study</span>
        <span className="cozy-lamp" />
      </div>

      <section className="cozy-shelf" aria-label="Kệ sách môn học">
        <div className="cozy-shelf-head">
          <div><h1>Môn học</h1><p>{courses.length} môn · {totalMaterials} tài liệu · {totalDue} thẻ đến hạn</p></div>
          <button type="button" onClick={newCourse}><Plus size={16} /> Môn mới</button>
        </div>
        {loading && <p className="cozy-empty">Đang tải…</p>}
        {!loading && courses.length === 0 && (
          <div className="cozy-shelf-empty">
            <p>Chưa có môn nào.</p>
            <button type="button" onClick={newCourse}><Plus size={16} /> Tạo môn đầu tiên</button>
          </div>
        )}
        {courses.length > 0 && (
          <Shelf courses={courses} selectedId={selected?.id ?? null}
            onSelect={setSelectedId} openCourse={openCourse} newCourse={newCourse}
            refresh={refresh} notify={notify} />
        )}
      </section>

      {selected && (
        <section className="cozy-notebook" aria-label="Môn đang chọn">
          <div className="cozy-page cozy-page-left">
            <p className="cozy-notebook-label">Hôm nay</p>
            <ul className="cozy-today">
              <li>{totalDue} thẻ đến hạn</li>
              <li>{courses.length} môn · {totalMaterials} tài liệu</li>
              <li>{courses.reduce((sum, c) => sum + c.cardCount, 0)} flashcard</li>
            </ul>
            <button type="button" className="cozy-open" onClick={() => openCourse(selected.id)}>
              Mở môn <ChevronRight size={15} />
            </button>
          </div>
          <div className="cozy-page cozy-page-right">
            <h2>{selected.name}</h2>
            <p className="cozy-notebook-stats">{[selected.code, `${selected.materialCount} tài liệu`, `${selected.cardCount} flashcard`, selected.dueCards ? `${selected.dueCards} thẻ đến hạn` : ""].filter(Boolean).join(" · ")}</p>
            <div className="cozy-pills">
              {pillModules.map((m) => { const Icon = m.icon; return (
                <button key={m.id} type="button" onClick={() => openCourse(selected.id, m.id)}>
                  <Icon size={13} /> {m.label}{m.id === "flashcards" && selected.dueCards > 0 ? <span className="cozy-pill-badge">{selected.dueCards}</span> : null}
                </button>); })}
            </div>
          </div>
        </section>
      )}

      {courseForm && (
        <Modal title="Tạo môn học" onClose={() => setCourseForm(null)}>
          <div className="space-y-3.5">
            <Field label="Tên môn *">
              <input {...FIELDS.saveCourse.name} aria-label="Tên môn" className={inputCls} value={courseForm.name} autoFocus
                placeholder="Ví dụ: Data Structures and Algorithms"
                onChange={(e) => setCourseForm({ ...courseForm, name: e.target.value })}
                onKeyDown={(e) => { if (e.key === "Enter" && courseForm.name.trim()) saveCourse.mutate(); }} />
            </Field>
            <div className="grid gap-3.5 sm:grid-cols-3">
              <Field label="Mã môn">
                <input {...FIELDS.saveCourse.code} aria-label="Mã môn" className={inputCls} value={courseForm.code}
                  placeholder="Tùy chọn" onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })} />
              </Field>
              <Field label="Ngôn ngữ code">
                <select aria-label="Ngôn ngữ code" className={inputCls} value={courseForm.language}
                  onChange={(e) => setCourseForm({ ...courseForm, language: e.target.value })}>
                  {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                </select>
              </Field>
              <Field label="Dạng thi">
                <select aria-label="Dạng thi" className={inputCls} value={courseForm.examFormat}
                  onChange={(e) => setCourseForm({ ...courseForm, examFormat: e.target.value })}>
                  <option value="mixed">Hỗn hợp</option><option value="mcq">Trắc nghiệm</option>
                  <option value="code">Viết code</option><option value="essay">Tự luận</option>
                </select>
              </Field>
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={btnGhost} onClick={() => setCourseForm(null)}>Hủy</button>
            <button type="button" className={btnPrimary} disabled={saveCourse.isPending || !courseForm.name.trim()}
              onClick={() => saveCourse.mutate()}>Tạo môn</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

const BOOK_COLORS = ["#8c3b2e", "#2f5d8a", "#3f7a52", "#7a4a8a", "#b07a2a", "#315c5c", "#96425e", "#546e8a"];

function Shelf({ courses, selectedId, onSelect, openCourse, newCourse, refresh, notify }: {
  courses: Course[]; selectedId: number | null; onSelect: (id: number) => void;
  openCourse: (id: number, mod?: ModuleId) => void; newCourse: () => void;
  refresh: () => void; notify: (t: string, e?: boolean) => void;
}) {
  const [dragId, setDragId] = useState<number | null>(null);
  const reorder = useMutation({
    mutationFn: (ids: number[]) => api.reorderCourses({ ids }),
    onSuccess: () => refresh(),
    onError: (e) => notify(e instanceof Error ? e.message : "Sắp xếp kệ thất bại", true),
  });
  const perRow = Math.max(1, Math.ceil(courses.length / 3));
  const rows: Course[][] = [[], [], []];
  courses.forEach((c, i) => rows[Math.min(2, Math.floor(i / perRow))].push(c));
  const dropOn = (targetId: number) => {
    if (dragId === null || dragId === targetId) return;
    const ids = courses.map((c) => c.id).filter((id) => id !== dragId);
    ids.splice(ids.indexOf(targetId), 0, dragId);
    reorder.mutate(ids); setDragId(null);
  };
  return (
    <div className="shelf-frame">
      {rows.map((row, ri) => (
        <div className="shelf-row" key={ri}>
          <div className="shelf-books">
            {row.map((c) => {
              const width = Math.round(36 + Math.min(18, c.materialCount * 2 + c.cardCount / 8));
              const height = 148 + ((c.id * 29) % 26);
              return (
                <button key={c.id} type="button" draggable
                  className={`book${selectedId === c.id ? " selected" : ""}${dragId === c.id ? " dragging" : ""}`}
                  style={{ width, height, background: `linear-gradient(90deg, color-mix(in srgb, ${BOOK_COLORS[c.id % BOOK_COLORS.length]} 62%, #1a120b), color-mix(in srgb, ${BOOK_COLORS[c.id % BOOK_COLORS.length]} 82%, #fff3d6) 20%, ${BOOK_COLORS[c.id % BOOK_COLORS.length]} 48%, color-mix(in srgb, ${BOOK_COLORS[c.id % BOOK_COLORS.length]} 70%, #1a120b))` }}
                  title={`${c.name} — ${c.materialCount} tài liệu, ${c.cardCount} flashcard${c.dueCards ? `, ${c.dueCards} đến hạn` : ""}`}
                  aria-label={`Chọn môn ${c.name}, bấm hai lần để mở`}
                  onClick={() => onSelect(c.id)} onDoubleClick={() => openCourse(c.id)}
                  onDragStart={() => setDragId(c.id)} onDragEnd={() => setDragId(null)}
                  onDragOver={(e) => e.preventDefault()} onDrop={() => dropOn(c.id)}>
                  <span className="book-band" aria-hidden />
                  <span className="book-title">{c.name}</span>
                  {c.dueCards > 0 && <span className="book-due">{c.dueCards}</span>}
                  <span className="book-band bottom" aria-hidden />
                </button>
              );
            })}
            {ri === 2 && (
              <button type="button" className="book book-new" onClick={newCourse} aria-label="Tạo môn học mới">
                <span className="book-title">+ Môn mới</span>
              </button>
            )}
            <span className={`shelf-decor decor-${ri}`} aria-hidden><i /></span>
          </div>
          <div className="shelf-plank" aria-hidden />
        </div>
      ))}
    </div>
  );
}

function CourseFormFields({ form, setForm }: {
  form: { name: string; code: string; teacher: string; goal: string; language: string; examFormat: string; depth: string };
  setForm: (f: never) => void;
}) {
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch } as never);
  return (
    <div className="space-y-3">
      <Field label="Tên môn *">
        <input aria-label="Tên môn" className={inputCls} value={form.name} autoFocus
          placeholder="Ví dụ: Data Structures and Algorithms"
          onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mã môn">
          <input aria-label="Mã môn" className={inputCls} value={form.code} onChange={(e) => set({ code: e.target.value })} />
        </Field>
        <Field label="Giảng viên">
          <input aria-label="Giảng viên" className={inputCls} value={form.teacher} onChange={(e) => set({ teacher: e.target.value })} />
        </Field>
        <Field label="Ngôn ngữ code chính">
          <select aria-label="Ngôn ngữ code chính" className={inputCls} value={form.language} onChange={(e) => set({ language: e.target.value })}>
            {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </Field>
        <Field label="Dạng thi">
          <select aria-label="Dạng thi" className={inputCls} value={form.examFormat} onChange={(e) => set({ examFormat: e.target.value })}>
            <option value="mixed">Hỗn hợp</option>
            <option value="mcq">Trắc nghiệm</option>
            <option value="code">Viết code</option>
            <option value="essay">Tự luận</option>
          </select>
        </Field>
      </div>
      <Field label="Độ sâu giải thích khi tạo nội dung">
        <select aria-label="Độ sâu giải thích" className={inputCls} value={form.depth} onChange={(e) => set({ depth: e.target.value })}>
          <option value="both">Cả hai: bám tài liệu + giải thích thêm (tách rõ)</option>
          <option value="faithful">Bám sát tài liệu để thi</option>
          <option value="expanded">Mở rộng cho hiểu sâu</option>
        </select>
      </Field>
      <Field label="Mục tiêu môn học">
        <textarea aria-label="Mục tiêu môn học" className={inputCls} rows={2} value={form.goal}
          onChange={(e) => set({ goal: e.target.value })} placeholder="Ví dụ: Nắm vững cấu trúc dữ liệu, đạt A, chuẩn bị phỏng vấn…" />
      </Field>
    </div>
  );
}

function DataTools({ notify, refresh }: { notify: (t: string, e?: boolean) => void; refresh: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmImport, setConfirmImport] = useState<string | null>(null);
  const exportMut = useMutation({
    mutationFn: () => api.exportAll({}),
    onSuccess: (r) => {
      download(`app-hoc-tap-backup-${new Date().toISOString().slice(0, 10)}.json`, r.json, "application/json");
      notify("Đã xuất backup JSON.");
    },
    onError: (e) => notify(e instanceof Error ? e.message : "Xuất dữ liệu thất bại", true),
  });
  const importMut = useMutation({
    mutationFn: (json: string) => api.importAll({ json }),
    onSuccess: (r) => { notify(r.message); refresh(); },
    onError: (e) => notify(e instanceof Error ? e.message : "Nhập dữ liệu thất bại", true),
  });
  return (
    <>
    <div aria-hidden className="h-6 shrink-0" />
    <footer className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-5">
      <span className="mono-label">Backup</span>
      <button type="button" className={btnSmall} disabled={exportMut.isPending} onClick={() => exportMut.mutate()}>
        <Download size={15} /> Xuất JSON
      </button>
      <button type="button" className={btnSmall} onClick={() => fileRef.current?.click()}>
        <Upload size={15} /> Nhập JSON
      </button>
      <input ref={fileRef} type="file" accept="application/json" className="hidden" aria-label="Chọn file backup"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) setConfirmImport(await f.text());
          e.target.value = "";
        }} />
      {confirmImport !== null && (
        <Confirm confirmLabel="Thay toàn bộ dữ liệu"
          text="Nhập backup sẽ thay toàn bộ dữ liệu hiện tại. Tiếp tục?"
          onCancel={() => setConfirmImport(null)}
          onConfirm={() => { importMut.mutate(confirmImport); setConfirmImport(null); }} />
      )}
    </footer>
    </>
  );
}

/* ================= Overview ================= */

function Overview({ course, weeks, materials, go }: {
  course: Course; weeks: Week[]; materials: MaterialMeta[];
  go: (m: ModuleId) => void;
}) {
  const dashQ = useQuery({ queryKey: ["dashboard", course.id], queryFn: () => api.dashboard({ courseId: course.id }) });
  const d = dashQ.data;
  const plan: { text: string; module: ModuleId }[] = [];
  if (d) {
    if (materials.length === 0) plan.push({ text: "Upload tài liệu đầu tiên của môn", module: "materials" });
    if (d.dueCards > 0) plan.push({ text: `Ôn ${d.dueCards} flashcard đến hạn`, module: "flashcards" });
    if (d.weakConcepts.length > 0) plan.push({ text: `Đọc lại: ${d.weakConcepts[0]?.concept}`, module: "summary" });
    if (d.unfinishedExercises > 0) plan.push({ text: `Làm tiếp ${d.unfinishedExercises} bài tập chưa xong`, module: "exercises" });
    if (materials.length > 0 && d.totalCards === 0) plan.push({ text: "Tạo flashcard từ tài liệu", module: "flashcards" });
    if (materials.length > 0) plan.push({ text: "Làm quiz kiểm tra nhanh", module: "quiz" });
  }
  const stats: { label: string; value: string; module: ModuleId; icon: typeof FileText }[] = [
    { label: "Tài liệu", value: String(d?.materialCount ?? materials.length), module: "materials", icon: FileText },
    { label: "Thẻ đến hạn", value: `${d?.dueCards ?? 0}/${d?.totalCards ?? 0}`, module: "flashcards", icon: Layers },
    { label: "Bài chưa xong", value: `${d?.unfinishedExercises ?? 0}/${d?.totalExercises ?? 0}`, module: "exercises", icon: Code2 },
    { label: "Tuần / chương", value: String(weeks.length), module: "materials", icon: BookOpen },
  ];
  return (
    <div className="space-y-4">
      {course.goal && <p className="text-[var(--dim)]">{course.goal}</p>}
      <div className="grid grid-cols-2 divide-[var(--border)] border border-[var(--border)] bg-[var(--surface)] max-lg:divide-x-0 lg:grid-cols-4 lg:divide-x">
        {stats.map(({ label, value, module, icon: Icon }) => (
          <button key={label} type="button" onClick={() => go(module)}
            className="group border-[var(--border)] p-4 text-left transition hover:bg-[var(--surface2)] max-lg:odd:border-r max-lg:[&:nth-child(-n+2)]:border-b">
            <span className="mono-label flex items-center gap-1.5">
              <Icon size={14} strokeWidth={1.8} /> {label}
            </span>
            <span className="mt-2 block font-mono text-[32px] font-bold leading-none tracking-tight">{value}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="soft-card p-5">
          <h3 className="flex items-baseline gap-2 text-lg font-black tracking-tight"><Sparkles size={17} className="translate-y-0.5 text-[var(--accent)]" /> Học tiếp</h3>
          {plan.length === 0 && <p className="mt-3 text-[var(--dim)]">Chưa có gợi ý. Upload tài liệu để bắt đầu.</p>}
          <div className="mt-2 divide-y divide-[var(--border)]">
            {plan.map((p, i) => (
              <button key={i} type="button" onClick={() => go(p.module)}
                className="group flex w-full items-center gap-3 py-3 text-left">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border border-[#1a1917] font-mono text-[12px] font-bold">{i + 1}</span>
                <span className="flex-1">{p.text}</span>
                <ChevronRight size={16} className="text-[var(--dim)] transition group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
              </button>
            ))}
          </div>
        </section>

        <section className="soft-card p-5">
          <h3 className="flex items-baseline gap-2 text-lg font-black tracking-tight"><Target size={17} className="translate-y-0.5 text-[var(--accent)]" /> Khái niệm hay sai</h3>
          {(!d || d.weakConcepts.length === 0) && (
            <p className="mt-3 text-[var(--dim)]">Chưa có dữ liệu — làm quiz hoặc ôn flashcard trước.</p>
          )}
          <ul className="mt-3 space-y-3">
            {d?.weakConcepts.map((w) => (
              <li key={w.concept}>
                <div className="flex justify-between gap-2 text-sm">
                  <span className="font-medium">{w.concept}</span>
                  <span className="font-mono text-[12px] text-[var(--accent)]">sai {w.wrong}/{w.total}</span>
                </div>
                <div className="mt-1.5 h-[3px] bg-[var(--surface2)]">
                  <div className="h-full bg-[var(--accent)]" style={{ width: `${Math.min(100, (w.wrong / Math.max(1, w.total)) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
          {d && d.recentAttempts.length > 0 && (
            <div className="mt-5 border-t border-[var(--border)] pt-4">
              <h4 className="mono-label">Kết quả gần đây</h4>
              <ul className="mt-2 space-y-1 text-sm text-[var(--dim)]">
                {d.recentAttempts.map((a, i) => (
                  <li key={i} className="flex justify-between">
                    <span>{a.kind === "exam" ? "Luyện thi" : "Quiz"}</span>
                    <span>{a.score}/{a.total} · {fmtDateTime(a.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* ================= Materials ================= */

async function fileToUpload(f: File): Promise<{ name: string; mime: string; bytes: Uint8Array }> {
  // Ảnh không phải jpeg/png (webp/gif/bmp) -> chuyển sang PNG bằng canvas để OCR.
  if (f.type.startsWith("image/") && f.type !== "image/jpeg" && f.type !== "image/png") {
    try {
      const bmp = await createImageBitmap(f);
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
      if (blob) {
        return { name: f.name.replace(/\.[^.]+$/, ".png"), mime: "image/png", bytes: new Uint8Array(await blob.arrayBuffer()) };
      }
    } catch {
      /* giữ nguyên file, server sẽ báo không hỗ trợ */
    }
  }
  return { name: f.name, mime: f.type, bytes: new Uint8Array(await f.arrayBuffer()) };
}

const MAX_FILE_BYTES = 12 * 1024 * 1024;
const CHUNK_BYTES = 1_200_000; // chia theo byte, mỗi phần gửi riêng để file lớn không vỡ payload
const fmtMB = (n: number) => `${(n / (1024 * 1024)).toFixed(1).replace(".", ",")}MB`;

function friendlyUploadError(e: unknown, f: File): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/something went wrong/i.test(msg)) {
    return `Upload ${f.name} (${fmtMB(f.size)}) thất bại ở phía máy chủ khi xử lý file. Hãy thử upload lại; nếu vẫn lỗi, nén file nhỏ lại hoặc chia PDF thành vài phần rồi upload từng phần.`;
  }
  if (/failed to fetch|network|load failed|timeout|timed out/i.test(msg)) {
    return `Upload ${f.name} (${fmtMB(f.size)}) bị đứt kết nối giữa chừng. Kiểm tra mạng rồi upload lại file này.`;
  }
  if (/too large|payload|413/i.test(msg)) {
    return `File ${f.name} (${fmtMB(f.size)}) quá lớn để gửi trong một lần. Giới hạn là 12MB/file — hãy nén hoặc chia nhỏ file.`;
  }
  return `Upload ${f.name} thất bại: ${msg}`;
}


const STATUS_LABEL: Record<string, { label: string; color: string }> = {
  ok: { label: "Sẵn sàng", color: "var(--green)" },
  empty: { label: "Chưa có text", color: "var(--amber)" },
  error: { label: "Lỗi", color: "var(--red)" },
  unsupported: { label: "Chưa hỗ trợ", color: "var(--amber)" },
  pending: { label: "Đang xử lý", color: "var(--dim)" },
};

function Materials({ course, weeks, materials, notify }: {
  course: Course; weeks: Week[]; materials: MaterialMeta[]; notify: (t: string, e?: boolean) => void;
}) {
  const qc = useQueryClient();
  const [weekId, setWeekId] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState<{ name: string; pct: number; stage: string }[]>([]);
  const [weekForm, setWeekForm] = useState<{ id: number | null; title: string } | null>(null);
  const [confirmDeleteWeek, setConfirmDeleteWeek] = useState<Week | null>(null);
  const [confirmDeleteMat, setConfirmDeleteMat] = useState<MaterialMeta | null>(null);
  const [viewingId, setViewingId] = useState<number | null>(null);
  const [pasteForm, setPasteForm] = useState<{ name: string; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["materials", course.id] });
    qc.invalidateQueries({ queryKey: ["state"] });
    qc.invalidateQueries({ queryKey: ["dashboard", course.id] });
  };

  const uploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    for (const f of list) {
      if (f.size > MAX_FILE_BYTES) {
        notify(`File ${f.name} nặng ${fmtMB(f.size)}, vượt giới hạn 12MB/file — đã bỏ qua file này, các file khác vẫn upload tiếp. Hãy nén hoặc chia nhỏ rồi upload lại.`, true);
        continue;
      }
      if (f.size === 0) {
        notify(`File ${f.name} rỗng (0 byte) — đã bỏ qua.`, true);
        continue;
      }
      const setProgress = (pct: number, stage: string) =>
        setUploading((u) => {
          const rest = u.filter((x) => x.name !== f.name);
          return [...rest, { name: f.name, pct, stage }];
        });
      setProgress(0, "Đang đọc file");
      let uploadId: string | null = null;
      try {
        const { name, mime, bytes } = await fileToUpload(f);
        let r;
        if (bytes.length <= CHUNK_BYTES) {
          setProgress(60, "Đang gửi + trích xuất text");
          r = await api.uploadMaterial({ courseId: course.id, weekId, name, mime, dataBase64: bytesToBase64(bytes) });
        } else {
          uploadId = crypto.randomUUID();
          const total = Math.ceil(bytes.length / CHUNK_BYTES);
          for (let i = 0; i < total; i++) {
            setProgress(Math.round((i / total) * 90), `Đang upload phần ${i + 1}/${total}`);
            await api.uploadChunk({
              uploadId, idx: i, total,
              dataBase64: bytesToBase64(bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES)),
            });
          }
          setProgress(95, "Đang ghép file + trích xuất text");
          r = await api.finalizeUpload({ uploadId, courseId: course.id, weekId, name, mime, size: bytes.length });
          uploadId = null;
        }
        setProgress(100, "Xong");
        notify(r.message, r.extractStatus !== "ok");
      } catch (e) {
        if (uploadId) await api.abortUpload({ uploadId }).catch(() => undefined);
        notify(friendlyUploadError(e, f), true);
      } finally {
        setUploading((u) => u.filter((x) => x.name !== f.name));
        refresh();
      }
    }
  };

  const saveWeek = useMutation({
    mutationFn: () => api.saveWeek({ id: weekForm?.id ?? null, courseId: course.id, title: weekForm?.title ?? "" }),
    onSuccess: (r) => { notify(r.message); setWeekForm(null); qc.invalidateQueries({ queryKey: ["state"] }); },
    onError: (e) => notify(e instanceof Error ? e.message : "Lưu tuần thất bại", true),
  });
  const deleteWeek = useMutation({
    mutationFn: (id: number) => api.deleteWeek({ id }),
    onSuccess: (r) => { notify(r.message); refresh(); qc.invalidateQueries({ queryKey: ["state"] }); },
    onError: (e) => notify(e instanceof Error ? e.message : "Xóa tuần thất bại", true),
  });
  const deleteMat = useMutation({
    mutationFn: (id: number) => api.deleteMaterial({ id }),
    onSuccess: (r) => { notify(r.message); refresh(); },
    onError: (e) => notify(e instanceof Error ? e.message : "Xóa tài liệu thất bại", true),
  });
  const moveMat = useMutation({
    mutationFn: (args: { id: number; weekId: number | null }) => api.moveMaterial(args),
    onSuccess: (r) => { notify(r.message); refresh(); },
    onError: (e) => notify(e instanceof Error ? e.message : "Chuyển tài liệu thất bại", true),
  });
  const addText = useMutation({
    mutationFn: () => api.addTextMaterial({
      courseId: course.id, weekId, name: pasteForm?.name ?? "", text: pasteForm?.text ?? "",
    }),
    onSuccess: (r) => { notify(r.message); setPasteForm(null); refresh(); },
    onError: (e) => notify(e instanceof Error ? e.message : "Thêm text thất bại", true),
  });

  const groups: { week: Week | null; items: MaterialMeta[] }[] = [
    ...weeks.map((w) => ({ week: w, items: materials.filter((m) => m.weekId === w.id) })),
    { week: null, items: materials.filter((m) => m.weekId === null) },
  ].filter((g) => g.week !== null || g.items.length > 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-44">
          <Field label="Tuần / chương">
            <select aria-label="Tuần đích khi upload" className={inputCls} value={weekId ?? ""}
              onChange={(e) => setWeekId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Chưa phân tuần</option>
              {weeks.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
            </select>
          </Field>
        </div>
        <button type="button" className={btnGhost} onClick={() => setWeekForm({ id: null, title: `Tuần ${weeks.length + 1}` })}>
          <Plus size={16} /> Thêm tuần
        </button>
        <button type="button" className={btnGhost} onClick={() => setPasteForm({ name: "", text: "" })}>
          <FileText size={16} /> Dán text
        </button>
      </div>

      <div
        role="button" tabIndex={0} aria-label="Kéo thả hoặc bấm để chọn file tài liệu"
        className={`rounded-md border border-dashed px-6 py-10 text-center transition ${dragOver ? "border-[var(--accent)] bg-[#fdf3f3]" : "border-[#b3b0a6] bg-[var(--surface)] hover:border-[#1a1917]"}`}
        onClick={() => fileRef.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter") fileRef.current?.click(); }}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); void uploadFiles(e.dataTransfer.files); }}
      >
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-md border border-[#1a1917] text-[#1a1917]">
          <Upload size={26} strokeWidth={1.6} />
        </span>
        <p className="mt-4 text-lg font-extrabold tracking-tight">Thả file vào đây hoặc bấm để chọn</p>
        <p className="mt-1 text-sm text-[var(--dim)]">PDF · DOCX · PPT/PPTX · ảnh · text · code — tối đa 12MB/file</p>
        <input ref={fileRef} type="file" multiple className="hidden" aria-label="Chọn file tài liệu"
          accept=".pdf,.docx,.ppt,.pptx,.txt,.md,.py,.js,.ts,.java,.c,.cpp,.h,.hpp,.cs,.sql,.json,.html,.css,.csv,image/*"
          onChange={(e) => { if (e.target.files) void uploadFiles(e.target.files); e.target.value = ""; }} />
      </div>
      {uploading.length > 0 && (
        <div role="status" className="space-y-2">
          {uploading.map((u) => (
            <div key={u.name} className="soft-card p-3">
              <p className="flex flex-wrap justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-semibold">{u.name}</span>
                <span className="font-mono text-[12px] text-[var(--dim)]">{u.stage} · {u.pct}%</span>
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-sm bg-[var(--surface2)]" aria-hidden>
                <div className="h-full bg-[#1a1917] transition-all" style={{ width: `${u.pct}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {groups.map(({ week, items }) => (
        <section key={week?.id ?? "none"}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 flex-1 truncate text-lg font-extrabold tracking-tight">{week?.title ?? "Chưa phân tuần"}</h3>
            <span className="font-mono text-[12px] text-[var(--dim)]">{items.length} tài liệu</span>
            {week && (
              <>
                <button type="button" aria-label={`Đổi tên ${week.title}`} className={btnSmall}
                  onClick={() => setWeekForm({ id: week.id, title: week.title })}><Pencil size={14} /></button>
                <button type="button" aria-label={`Xóa ${week.title}`} className={btnSmall}
                  onClick={() => setConfirmDeleteWeek(week)}><Trash2 size={14} /></button>
              </>
            )}
          </div>
          <div className="mt-2 space-y-2">
            {items.map((m) => {
              const st = STATUS_LABEL[m.extractStatus] ?? STATUS_LABEL.pending!;
              return (
                <div key={m.id} className="soft-card p-3.5">
                  <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface2)] text-[#1a1917]"><FileText size={20} strokeWidth={1.7} /></span>
                  <div className="min-w-0 flex-1">
                    <button type="button" className="block max-w-full truncate text-left font-semibold hover:underline"
                      onClick={() => setViewingId(m.id)}>{m.name}</button>
                    <p className="text-xs text-[var(--dim)]">
                      {m.kind.toUpperCase()} · {fmtSize(m.size)}
                      {m.pageCount > 1 ? ` · ${m.pageCount} trang` : ""}
                      {m.charCount > 0 ? ` · ${m.charCount.toLocaleString("vi-VN")} ký tự` : ""}
                      {" · "}{fmtDateTime(m.createdAt)}
                    </p>
                    {m.extractError && <p className="mt-0.5 text-xs text-[var(--amber)]">{m.extractError}</p>}
                  </div>
                  <span className="shrink-0 rounded-sm border px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider" style={{ color: st.color, borderColor: st.color }}>
                    {st.label}
                  </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                  <select aria-label={`Chuyển ${m.name} sang tuần`} className="min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm font-medium sm:flex-none"
                    value={m.weekId ?? ""} onChange={(e) => moveMat.mutate({ id: m.id, weekId: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">Chưa phân tuần</option>
                    {weeks.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
                  </select>
                  <button type="button" className={btnSmall} onClick={() => setViewingId(m.id)}>Xem</button>
                  <button type="button" aria-label={`Xóa ${m.name}`} className={btnSmall} onClick={() => setConfirmDeleteMat(m)}>
                    <Trash2 size={14} />
                  </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {weekForm && (
        <Modal title={weekForm.id ? "Đổi tên tuần/chương" : "Thêm tuần/chương"} onClose={() => setWeekForm(null)}>
          <div className="space-y-3">
            <Field label="Tên tuần/chương">
              <input {...FIELDS.saveWeek.title} aria-label="Tên tuần" className={inputCls} value={weekForm.title} autoFocus
                placeholder="Ví dụ: Tuần 3 · Hash Tables"
                onChange={(e) => setWeekForm({ ...weekForm, title: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => setWeekForm(null)}>Hủy</button>
              <button type="button" className={btnPrimary} disabled={saveWeek.isPending || !weekForm.title.trim()}
                onClick={() => saveWeek.mutate()}>Lưu</button>
            </div>
          </div>
        </Modal>
      )}

      {pasteForm && (
        <Modal title="Dán text làm tài liệu" onClose={() => setPasteForm(null)} wide>
          <div className="space-y-3">
            <Field label="Tên tài liệu">
              <input {...FIELDS.addTextMaterial.name} aria-label="Tên tài liệu text" className={inputCls} value={pasteForm.name}
                placeholder="Ví dụ: Lecture notes week 3 (dán từ slide)"
                onChange={(e) => setPasteForm({ ...pasteForm, name: e.target.value })} />
            </Field>
            <Field label="Nội dung text">
              <textarea {...FIELDS.addTextMaterial.text} aria-label="Nội dung text tài liệu" className={`${inputCls} font-mono text-sm`} rows={12}
                value={pasteForm.text} onChange={(e) => setPasteForm({ ...pasteForm, text: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => setPasteForm(null)}>Hủy</button>
              <button type="button" className={btnPrimary}
                disabled={addText.isPending || !pasteForm.name.trim() || !pasteForm.text.trim()}
                onClick={() => addText.mutate()}>Thêm tài liệu</button>
            </div>
          </div>
        </Modal>
      )}

      {viewingId !== null && (
        <MaterialViewer course={course} materialId={viewingId} notify={notify} onClose={() => setViewingId(null)} />
      )}
      {confirmDeleteWeek && (
        <Confirm text={`Xóa "${confirmDeleteWeek.title}"? Tài liệu trong tuần được giữ lại và chuyển về "Chưa phân tuần".`}
          onCancel={() => setConfirmDeleteWeek(null)}
          onConfirm={() => { deleteWeek.mutate(confirmDeleteWeek.id); setConfirmDeleteWeek(null); }} />
      )}
      {confirmDeleteMat && (
        <Confirm text={`Xóa tài liệu "${confirmDeleteMat.name}" cùng text đã trích xuất? Nội dung đã tạo từ tài liệu này vẫn được giữ.`}
          onCancel={() => setConfirmDeleteMat(null)}
          onConfirm={() => { deleteMat.mutate(confirmDeleteMat.id); setConfirmDeleteMat(null); }} />
      )}
    </div>
  );
}

/* Trình xem slide PPT/PPTX trong tab File gốc: ưu tiên ảnh slide gốc do
   server render bằng PowerPoint/LibreOffice (getSlideRender); máy không có
   bộ render thì hiện bản dựng lại (getSlidePreview) kèm ghi chú rõ ràng. */
function SlideViewer({ materialId }: { materialId: number }) {
  const [preview, setPreview] = useState<any>(null);
  const [render, setRender] = useState<any>(null);
  const [banner, setBanner] = useState("");
  const [error, setError] = useState("");
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fallback = (message: string) => {
      setBanner(message);
      api.getSlidePreview({ id: materialId })
        .then((r: any) => { if (alive) setPreview(r); })
        .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : "Không xem được slide."); });
    };
    const poll = () => {
      api.getSlideRender({ id: materialId })
        .then((r: any) => {
          if (!alive) return;
          if (r.status === "ready" && r.images?.length) { setRender(r); return; }
          if (r.status === "rendering") {
            setBanner(`Đang render slide gốc${r.engine ? ` bằng ${r.engine}` : ""}…`
              + (r.total ? ` (${Math.min(r.done || 0, r.total)}/${r.total} slide)` : ""));
            timer = setTimeout(poll, 1200);
            return;
          }
          fallback(r.status === "error"
            ? `Bản dựng lại — render slide gốc thất bại: ${r.message || "lỗi không rõ"}.`
            : (r.message || "Bản dựng lại — cài PowerPoint hoặc LibreOffice để xem slide gốc."));
        })
        .catch((e: unknown) => {
          if (alive) fallback(`Bản dựng lại — không gọi được bộ render slide gốc (${e instanceof Error ? e.message : "lỗi không rõ"}).`);
        });
    };
    poll();
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [materialId]);
  if (error) return <div className="slide-viewer-msg error">{error}</div>;
  if (render) {
    const images: string[] = render.images;
    const idx = Math.min(current, images.length - 1);
    return (
      <div className="slide-viewer" tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setCurrent((c) => Math.max(0, c - 1));
          if (e.key === "ArrowRight") setCurrent((c) => Math.min(images.length - 1, c + 1));
        }}>
        <div className="slide-viewer-bar">
          <button type="button" className="slide-nav-btn" disabled={idx === 0}
            onClick={() => setCurrent(idx - 1)}>← Trước</button>
          <span className="slide-count">Slide {idx + 1}/{render.totalSlides || images.length}</span>
          <span className="slide-original-badge">Slide gốc{render.engine ? ` · ${render.engine}` : ""}</span>
          <span className="slide-hint">Bấm thumbnail hoặc dùng phím ← → để chuyển slide</span>
          <button type="button" className="slide-nav-btn" disabled={idx >= images.length - 1}
            onClick={() => setCurrent(idx + 1)}>Sau →</button>
        </div>
        <div className="slide-stage slide-stage-original"
          style={render.width && render.height
            ? { aspectRatio: `${render.width} / ${render.height}` } : undefined}>
          <img className="slide-original-img" alt={`Slide ${idx + 1} (bản gốc)`} src={images[idx]} />
        </div>
        {images.length > 1 && (
          <div className="slide-thumbs">
            {images.map((src, i) => (
              <button key={i} type="button" aria-label={`Mở slide ${i + 1}`}
                className={`slide-thumb slide-thumb-original${i === idx ? " active" : ""}`}
                onClick={() => setCurrent(i)}>
                <img alt="" loading="lazy" src={src} />
                <span className="slide-thumb-no">SLIDE {i + 1}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (!preview) return <div className="slide-viewer-msg">{banner || "Đang render slide gốc…"}</div>;
  const slides = preview.slides ?? [];
  if (!slides.length) return <div className="slide-viewer-msg error">File không có slide nào để hiển thị.</div>;
  const slide = slides[Math.min(current, slides.length - 1)];
  const lines = String(slide.text || "").split("\n");
  const titleIdx = lines.findIndex((l: string) => l.trim());
  const titleOf = (sl: any, i: number) =>
    String(sl.text || "").split("\n").map((l: string) => l.trim()).find(Boolean) || `Slide ${i + 1}`;
  return (
    <div className="slide-viewer" tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") setCurrent((c) => Math.max(0, c - 1));
        if (e.key === "ArrowRight") setCurrent((c) => Math.min(slides.length - 1, c + 1));
      }}>
      {banner && <div className="slide-fallback-banner">{banner}</div>}
      <div className="slide-viewer-bar">
        <button type="button" className="slide-nav-btn" disabled={current === 0}
          onClick={() => setCurrent(current - 1)}>← Trước</button>
        <span className="slide-count">Slide {current + 1}/{preview.totalSlides || slides.length}</span>
        <span className="slide-hint">Bấm thumbnail hoặc dùng phím ← → để chuyển slide</span>
        <button type="button" className="slide-nav-btn" disabled={current >= slides.length - 1}
          onClick={() => setCurrent(current + 1)}>Sau →</button>
      </div>
      <div className={`slide-stage${titleIdx < 0 && slide.images?.length ? " only-images" : ""}`}>
        {titleIdx >= 0 && (
          <div className="slide-stage-text">
            <h3 className="slide-stage-title">{lines[titleIdx].trim()}</h3>
            <div className="slide-stage-body">
              {lines.slice(titleIdx + 1).filter((l: string) => l.trim()).map((l: string, i: number) => {
                const line = l.trim();
                const bullet = /^[•·\-–*▪◦]\s*/.test(line);
                return <div key={i} className={bullet ? "slide-bullet" : "slide-line"}>
                  {bullet ? `• ${line.replace(/^[•·\-–*▪◦]\s*/, "")}` : line}
                </div>;
              })}
            </div>
          </div>
        )}
        {slide.images?.length > 0 && (
          <div className={`slide-stage-images count-${Math.min(slide.images.length, 4)}`}>
            {slide.images.map((img: any, i: number) => (
              <img key={i} alt={`Ảnh trong slide ${current + 1}`}
                src={`data:${img.mime};base64,${img.dataBase64}`} />
            ))}
          </div>
        )}
        {titleIdx < 0 && !slide.images?.length && (
          <div className="slide-stage-empty">Slide này không có text hoặc ảnh trích xuất được.</div>
        )}
      </div>
      {slides.length > 1 && (
        <div className="slide-thumbs">
          {slides.map((sl: any, i: number) => (
            <button key={i} type="button" aria-label={`Mở slide ${i + 1}`}
              className={`slide-thumb${i === current ? " active" : ""}`} onClick={() => setCurrent(i)}>
              {sl.images?.[0] && <img alt="" loading="lazy"
                src={`data:${sl.images[0].mime};base64,${sl.images[0].dataBase64}`} />}
              <span className="slide-thumb-no">SLIDE {i + 1}</span>
              <span className="slide-thumb-title">{titleOf(sl, i)}</span>
            </button>
          ))}
        </div>
      )}
      {(preview.warning || preview.omittedImages > 0) && (
        <p className="slide-viewer-note">
          {[preview.warning,
            preview.omittedImages > 0
              ? `${preview.omittedImages} ảnh quá lớn hoặc vượt giới hạn hiển thị đã được bỏ qua; tải file gốc để xem đầy đủ.`
              : ""].filter(Boolean).join(" ")}
        </p>
      )}
    </div>
  );
}

function MaterialViewer({ course, materialId, notify, onClose }: {
  course: Course; materialId: number; notify: (t: string, e?: boolean) => void; onClose: () => void;
}) {
  const qc = useQueryClient();
  const matQ = useQuery({ queryKey: ["material", materialId], queryFn: () => api.getMaterial({ id: materialId }) });
  const [tab, setTab] = useState<"text" | "file" | "edit">("text");
  const [editText, setEditText] = useState<string | null>(null);
  const [selection, setSelection] = useState("");
  const m = matQ.data;

  const updateText = useMutation({
    mutationFn: (text: string) => api.updateMaterialText({ id: materialId, text }),
    onSuccess: (r) => {
      notify(r.message);
      qc.invalidateQueries({ queryKey: ["material", materialId] });
      qc.invalidateQueries({ queryKey: ["materials", course.id] });
      setTab("text");
    },
    onError: (e) => notify(e instanceof Error ? e.message : "Cập nhật text thất bại", true),
  });
  const addHighlight = useMutation({
    mutationFn: (quote: string) => api.addHighlight({ courseId: course.id, materialId, quote }),
    onSuccess: (r) => { notify(r.message); qc.invalidateQueries({ queryKey: ["material", materialId] }); },
    onError: (e) => notify(e instanceof Error ? e.message : "Lưu highlight thất bại", true),
  });
  const deleteHighlight = useMutation({
    mutationFn: (id: number) => api.deleteHighlight({ id }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["material", materialId] }),
  });
  const makeCard = useMutation({
    mutationFn: (quote: string) => api.saveFlashcard({
      id: null, courseId: course.id, weekId: null,
      front: `Giải thích ý sau từ tài liệu: “${quote.slice(0, 220)}”`,
      back: quote, concept: "", source: m?.name ?? "",
    }),
    onSuccess: (r) => { notify(`Đã tạo flashcard từ đoạn đã chọn. ${r.message}`); qc.invalidateQueries({ queryKey: ["flashcards", course.id] }); },
    onError: (e) => notify(e instanceof Error ? e.message : "Tạo flashcard thất bại", true),
  });
  const makeNote = useMutation({
    mutationFn: (quote: string) => api.saveNote({
      id: null, courseId: course.id, weekId: null,
      title: `Trích từ ${m?.name ?? "tài liệu"}`, body: `> ${quote}\n\n`, pinned: false, concept: "",
    }),
    onSuccess: (r) => { notify(`Đã tạo ghi chú từ đoạn đã chọn. ${r.message}`); qc.invalidateQueries({ queryKey: ["notes", course.id] }); },
    onError: (e) => notify(e instanceof Error ? e.message : "Tạo ghi chú thất bại", true),
  });

  return (
    <Modal title={m?.name ?? "Tài liệu"} onClose={onClose} wide>
      {matQ.isPending && <p className="text-[var(--dim)]">Đang tải tài liệu…</p>}
      {m && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Chế độ xem tài liệu">
            {([["text", "Text trích xuất"], ["file", "File gốc"], ["edit", "Sửa/dán text"]] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id}
                onClick={() => { setTab(id); if (id === "edit") setEditText(m.text); }}
                className={`rounded-md border px-4 py-1.5 font-semibold transition ${tab === id ? "border-[#1a1917] bg-[#1a1917] text-white" : "border-[var(--border)] bg-[var(--surface)] hover:border-[#1a1917]"}`}>
                {label}
              </button>
            ))}
          </div>
          {m.extractError && <Notice text={m.extractError} tone="error" />}
          {tab === "text" && (
            <>
              {selection.trim().length >= 8 && (
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface2)] p-2">
                  <span className="max-w-full flex-1 truncate text-sm">Đã chọn: “{selection.trim().slice(0, 90)}…”</span>
                  <button type="button" className={btnSmall} onClick={() => addHighlight.mutate(selection.trim())}>Highlight</button>
                  <button type="button" className={btnSmall} onClick={() => makeCard.mutate(selection.trim())}>Tạo flashcard</button>
                  <button type="button" className={btnSmall} onClick={() => makeNote.mutate(selection.trim())}>Tạo ghi chú</button>
                </div>
              )}
              <div
                className="max-h-[55dvh] space-y-4 overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-4"
                onMouseUp={() => setSelection(window.getSelection()?.toString() ?? "")}
                onTouchEnd={() => setSelection(window.getSelection()?.toString() ?? "")}
              >
                {m.pages.length === 0 && <p className="text-[var(--dim)]">Chưa có text trích xuất. Sang tab “Sửa/dán text” để dán thủ công.</p>}
                {m.pages.map((page, i) => (
                  <div key={i}>
                    {m.pages.length > 1 && <p className="mono-label mb-1">Trang {i + 1}</p>}
                    <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{page}</pre>
                  </div>
                ))}
              </div>
              {m.highlights.length > 0 && (
                <div>
                  <h4 className="font-bold">Đoạn đã highlight</h4>
                  <ul className="mt-1 space-y-1">
                    {m.highlights.map((h) => (
                      <li key={h.id} className="flex items-start gap-2 rounded-md border-l-[3px] border-l-[var(--accent)] bg-[var(--surface2)] p-3 text-sm">
                        <span className="flex-1">{h.quote}</span>
                        <button type="button" aria-label="Xóa highlight" onClick={() => deleteHighlight.mutate(h.id)}>
                          <Trash2 size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
          {tab === "file" && (
            <div>
              {!m.fileUrl && <p className="text-[var(--dim)]">Không có file gốc.</p>}
              {m.fileUrl && m.kind === "pdf" && (
                <PdfViewer src={m.fileUrl} ariaLabel={`Xem PDF ${m.name}`}
                  labels={{
                    loading: "Đang tải PDF…", loadError: "Không tải được PDF", pageError: "Không hiển thị được trang này",
                    previousPage: "Trang trước", nextPage: "Trang sau",
                    pageIndicator: (p: number, t: number) => `Trang ${p}/${t}`,
                  }} />
              )}
              {m.fileUrl && m.kind === "image" && (
                <img src={m.fileUrl} alt={`Ảnh tài liệu ${m.name}`} className="max-h-[60dvh] w-full rounded-md border border-[var(--border)] object-contain" />
              )}
              {m.fileUrl && (m.kind === "ppt" || m.kind === "pptx") && (
                <SlideViewer materialId={materialId} />
              )}
              {m.fileUrl && m.kind !== "pdf" && m.kind !== "image" && (
                <a href={m.fileUrl} target="_blank" rel="noreferrer" className={btnGhost}>
                  <Download size={16} /> Tải file gốc {m.name}
                </a>
              )}
            </div>
          )}
          {tab === "edit" && (
            <div className="space-y-3">
              <p className="text-sm text-[var(--dim)]">Text này là nguồn để tạo nội dung — sửa nếu trích xuất sai.</p>
              <textarea {...FIELDS.updateMaterialText.text} aria-label="Text tài liệu" className={`${inputCls} font-mono text-sm`} rows={14}
                value={editText ?? m.text} onChange={(e) => setEditText(e.target.value)} />
              <div className="flex justify-end">
                <button type="button" className={btnPrimary} disabled={updateText.isPending}
                  onClick={() => updateText.mutate(editText ?? m.text)}>Lưu text</button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/* ================= Course settings ================= */

function CourseSettings({ course, notify, onDeleted, onOpenAi }: {
  course: Course;
  notify: (t: string, e?: boolean) => void; onDeleted: () => void; onOpenAi: () => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    name: course.name, code: course.code, teacher: course.teacher,
    goal: course.goal, language: course.language, examFormat: course.examFormat, depth: course.depth,
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const save = useMutation({
    mutationFn: () => api.saveCourse({ id: course.id, ...form }),
    onSuccess: (r) => { notify(r.message); qc.invalidateQueries({ queryKey: ["state"] }); },
    onError: (e) => notify(e instanceof Error ? e.message : "Lưu môn thất bại", true),
  });
  const del = useMutation({
    mutationFn: () => api.deleteCourse({ id: course.id }),
    onSuccess: (r) => { notify(r.message); qc.invalidateQueries({ queryKey: ["state"] }); onDeleted(); },
    onError: (e) => notify(e instanceof Error ? e.message : "Xóa môn thất bại", true),
  });
  return (
    <div className="max-w-2xl space-y-4">
      <div className="soft-card p-5">
        <CourseFormFields form={form} setForm={(f) => setForm({ ...form, ...(f as typeof form) })} />
        <button type="button" className={`${btnPrimary} mt-5`} disabled={save.isPending || !form.name.trim()}
          onClick={() => save.mutate()}>Lưu</button>
      </div>
      <div className="soft-card flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h3 className="font-bold">AI tạo nội dung</h3>
          <p className="mt-0.5 text-sm text-[var(--dim)]">Chọn Ollama chạy trên máy, Gemini API hoặc nhà cung cấp dự phòng cho mọi môn.</p>
        </div>
        <button type="button" className={btnGhost} onClick={onOpenAi}>
          <Sparkles size={16} /> Cài đặt AI
        </button>
      </div>
      <p className="px-1 text-sm text-[var(--dim)]">
        Nội dung tạo từ tài liệu có kèm nguồn nhưng vẫn có thể sai — đối chiếu trước khi tin. Code chạy trên sandbox Wandbox.
      </p>
      <div className="rounded-md border border-[var(--accent)] bg-[var(--surface)] p-5">
        <h3 className="font-bold text-[var(--red)]">Xóa môn</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">Xóa toàn bộ tài liệu, nội dung, flashcard và ghi chú của môn.</p>
        <button type="button" className="mt-3 rounded-md bg-[var(--accent)] px-5 py-2.5 font-bold text-white transition hover:brightness-110"
          onClick={() => setConfirmDelete(true)}>Xóa môn học này</button>
      </div>
      {confirmDelete && (
        <Confirm text={`Xóa môn "${course.name}" và toàn bộ dữ liệu của môn? Hành động không hoàn tác được.`}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => { del.mutate(); setConfirmDelete(false); }} />
      )}
    </div>
  );
}


/* ================= Cài đặt AI ================= */

type AiSettingsData = Awaited<ReturnType<typeof api.getAiSettings>>;

function AiSettingsPage({ notify, onBack, refresh }: {
  notify: (t: string, e?: boolean) => void; onBack: () => void; refresh: () => void;
}) {
  const settingsQ = useQuery({ queryKey: ["ai-settings"], queryFn: () => api.getAiSettings({}) });
  const data = settingsQ.data;
  return (
    <OneScreen maxWidth="52rem" className="sa-ai-page px-4 pt-6 sm:px-8 lg:pt-8">
      <OneScreen.Fill scroll>
        <button type="button" onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--dim)] transition hover:text-[var(--accent)]">
          <ArrowLeft size={16} /> Môn học
        </button>
        <div className="mt-4 border-b border-[var(--border)] pb-4">
          <h1 className="text-[28px] font-extrabold leading-tight tracking-tight">Cài đặt AI</h1>
          <p className="mt-1 text-sm text-[var(--dim)]">Chọn nhà cung cấp AI dùng để tạo nội dung, hỏi đáp và đọc tài liệu.</p>
        </div>
        {settingsQ.isPending && <p className="mt-8 text-[var(--dim)]">Đang tải…</p>}
        {settingsQ.isError && (
          <p className="mt-8 text-[var(--accent)]">Không tải được cài đặt AI. Tải lại trang rồi thử lại.</p>
        )}
        {data && (
          <AiSettingsForm
            key={`${data.provider}|${data.geminiModel}|${data.fallback}|${data.hasKey}`}
            data={data} notify={notify}
          />
        )}
        <DataTools notify={notify} refresh={refresh} />
      </OneScreen.Fill>
    </OneScreen>
  );
}

function AiSettingsForm({ data, notify }: {
  data: AiSettingsData; notify: (t: string, e?: boolean) => void;
}) {
  const qc = useQueryClient();
  const [provider, setProvider] = useState(data.provider === "gemini" ? "gemini" : "builtin");
  const [model, setModel] = useState(data.geminiModel);
  const [fallback, setFallback] = useState(data.fallback);
  const [apiKey, setApiKey] = useState("");
  const [confirmDeleteKey, setConfirmDeleteKey] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["ai-settings"] });
  const save = useMutation({
    mutationFn: () => api.saveAiSettings({
      provider: provider as "builtin" | "gemini", geminiModel: model, fallback, apiKey: apiKey.trim(),
    }),
    onSuccess: (r) => { notify(r.message); setApiKey(""); refresh(); },
    onError: (e) => notify(e instanceof Error ? e.message : "Lưu cài đặt AI thất bại", true),
  });
  const test = useMutation({
    mutationFn: () => api.testGeminiConnection({ apiKey: apiKey.trim(), geminiModel: model }),
    onSuccess: (r) => setTestResult({ ok: r.ok, message: r.message }),
    onError: (e) => setTestResult({ ok: false, message: e instanceof Error ? e.message : "Kiểm tra kết nối thất bại" }),
  });
  const deleteKey = useMutation({
    mutationFn: () => api.deleteGeminiKey({}),
    onSuccess: (r) => { notify(r.message); setApiKey(""); setTestResult(null); refresh(); },
    onError: (e) => notify(e instanceof Error ? e.message : "Xóa key thất bại", true),
  });

  const optionCls = (active: boolean) =>
    `block w-full rounded-md border p-4 text-left transition ${active ? "border-[#1a1917] bg-[var(--surface)] ring-1 ring-[#1a1917]" : "border-[var(--border)] bg-[var(--surface)] hover:border-[#1a1917]"}`;

  return (
    <div className="space-y-4 py-6">
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Chọn AI">
        <button type="button" role="radio" aria-checked={provider === "builtin"}
          className={optionCls(provider === "builtin")} onClick={() => setProvider("builtin")}>
          <span className="flex items-center gap-2 font-extrabold tracking-tight">
            <Sparkles size={18} className="text-[var(--accent)]" /> {data.builtinLabel}
          </span>
          <span className="mt-1 block text-sm text-[var(--dim)]">{data.builtinDesc}</span>
          {data.provider === "builtin" && (
            <span className="mt-2 inline-block rounded-md border border-[var(--sage,#2F6B45)] px-2 py-0.5 text-[12px] font-semibold text-[var(--sage,#2F6B45)]">Đang dùng</span>
          )}
        </button>
        <button type="button" role="radio" aria-checked={provider === "gemini"}
          className={optionCls(provider === "gemini")} onClick={() => setProvider("gemini")}>
          <span className="flex items-center gap-2 font-extrabold tracking-tight">
            <KeyRound size={18} className="text-[var(--accent)]" /> Gemini API
          </span>
          <span className="mt-1 block text-sm text-[var(--dim)]">
            Dùng API key của bạn; text tài liệu được gửi tới Google. Context lớn hơn nên đọc được nhiều tài liệu hơn mỗi lần tạo.
          </span>
          {data.provider === "gemini" && (
            <span className="mt-2 inline-block rounded-md border border-[var(--sage,#2F6B45)] px-2 py-0.5 text-[12px] font-semibold text-[var(--sage,#2F6B45)]">Đang dùng</span>
          )}
        </button>
      </div>

      <div className="soft-card space-y-4 p-5">
        <Field label="Model Gemini">
          <select aria-label="Model Gemini" className={inputCls} value={model}
            onChange={(e) => setModel(e.target.value)}>
            {data.models.map((m) => (
              <option key={m.id} value={m.id}>{m.label} — {m.desc}</option>
            ))}
            {!data.models.some((m) => m.id === model) && <option value={model}>{model}</option>}
          </select>
        </Field>
        <Field label={data.hasKey ? `Gemini API key (đã lưu ${data.keyHint})` : "Gemini API key"}>
          <input {...FIELDS.saveAiSettings.apiKey} aria-label="Gemini API key" type="password"
            autoComplete="off" spellCheck={false} className={`${inputCls} font-mono text-sm`}
            placeholder={data.hasKey ? "Dán key mới để thay key đã lưu (để trống = giữ nguyên)" : "Dán API key của bạn vào đây"}
            value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
        </Field>
        <p className="text-sm text-[var(--dim)]">
          Lấy key tại Google AI Studio. {data.keyStorageNote}
        </p>
        <label className="flex cursor-pointer items-start gap-2.5">
          <input type="checkbox" aria-label="Gemini lỗi thì dùng AI dự phòng" className="mt-0.5 h-5 w-5 shrink-0 accent-[#B44A1F]"
            checked={fallback} onChange={(e) => setFallback(e.target.checked)} />
          <span>
            <span className="font-semibold">Gemini lỗi thì dùng {data.builtinLabel}</span>
            <span className="block text-sm text-[var(--dim)]">
              Hết quota/lỗi mạng vẫn tạo được nội dung; app sẽ ghi rõ nội dung sinh bằng AI nào.
            </span>
          </span>
        </label>
        {testResult && <Notice text={testResult.message} tone={testResult.ok ? "ok" : "error"} />}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? <Loader2 size={16} className="animate-spin" /> : null} Lưu cài đặt
          </button>
          <button type="button" className={btnGhost} disabled={test.isPending} onClick={() => test.mutate()}>
            {test.isPending ? <Loader2 size={16} className="animate-spin" /> : null} Kiểm tra kết nối
          </button>
          {data.hasKey && (
            <button type="button" className={btnGhost} disabled={deleteKey.isPending}
              onClick={() => setConfirmDeleteKey(true)}>
              <Trash2 size={16} /> Xóa key
            </button>
          )}
        </div>
      </div>

      {confirmDeleteKey && (
        <Confirm confirmLabel="Xóa key"
          text="Xóa Gemini API key đã lưu và chuyển về Ollama (local)?"
          onCancel={() => setConfirmDeleteKey(false)}
          onConfirm={() => { deleteKey.mutate(); setConfirmDeleteKey(false); }} />
      )}
    </div>
  );
}
