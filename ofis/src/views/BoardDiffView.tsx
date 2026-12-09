import { useState } from "react";
import { client } from "../api/client";
import type { ReviewComment, Task, TaskStatus, ViewProps } from "../api/types";

type Filter = "all" | TaskStatus;

interface ComposerState {
  taskId: string;
  file: string;
  line: number;
}

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Tümü" },
  { id: "queued", label: "Sırada" },
  { id: "running", label: "Çalışıyor" },
  { id: "review", label: "İncelemede" },
  { id: "done", label: "Tamamlandı" },
  { id: "skipped", label: "Atlandı" }
];

const STATUS: Record<TaskStatus, { label: string; badge: string; bar: string }> = {
  queued: { label: "Sırada", badge: "", bar: "" },
  running: { label: "Çalışıyor", badge: "badge-cobalt", bar: "" },
  review: { label: "İncelemede", badge: "badge-warn", bar: "warn" },
  done: { label: "Tamamlandı", badge: "badge-ok", bar: "ok" },
  skipped: { label: "Atlandı", badge: "", bar: "" }
};

let draftSeq = 0;

function draftId(): string {
  draftSeq += 1;
  return `draft-${Date.now()}-${draftSeq}`;
}

function codeRabbit(task: Task): { label: string; tone: string } {
  if (task.blocked) return { label: "CodeRabbit değişiklik istedi", tone: "badge-err" };
  if (task.status === "done") return { label: "CodeRabbit onayladı", tone: "badge-ok" };
  if (task.status === "review") return { label: "CodeRabbit inceliyor", tone: "badge-warn" };
  if (task.status === "skipped") return { label: "CodeRabbit atlandı", tone: "" };
  return { label: "CodeRabbit sırada", tone: "" };
}

function percent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function BoardDiffView(props: ViewProps) {
  const { snapshot, onSnapshot, toast } = props;

  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composer, setComposer] = useState<ComposerState | null>(null);
  const [draftText, setDraftText] = useState("");
  const [drafts, setDrafts] = useState<Record<string, ReviewComment[]>>({});
  const [submitting, setSubmitting] = useState(false);

  const project = snapshot.projects.find((p) => p.id === snapshot.activeProjectId);
  const projectTasks = snapshot.tasks.filter((t) => t.projectId === snapshot.activeProjectId);
  const filtered = filter === "all" ? projectTasks : projectTasks.filter((t) => t.status === filter);
  const selected = filtered.find((t) => t.id === selectedId) ?? filtered[0] ?? null;

  const pending = selected ? drafts[selected.id] ?? [] : [];
  const allComments = selected ? [...(selected.reviewComments ?? []), ...pending] : [];
  const selectedEngine = selected
    ? snapshot.engines.find((e) => e.id === selected.engineId)
    : undefined;
  const selectedRabbit = selected ? codeRabbit(selected) : null;
  const reviewCount = projectTasks.filter((t) => t.status === "review").length;

  const countFor = (id: Filter): number =>
    id === "all" ? projectTasks.length : projectTasks.filter((t) => t.status === id).length;

  const pickTask = (taskId: string) => {
    setSelectedId(taskId);
    setComposer(null);
    setDraftText("");
  };

  const toggleComposer = (taskId: string, file: string, line: number) => {
    if (
      composer &&
      composer.taskId === taskId &&
      composer.file === file &&
      composer.line === line
    ) {
      setComposer(null);
    } else {
      setComposer({ taskId, file, line });
    }
    setDraftText("");
  };

  const addComment = () => {
    if (!selected || !composer) return;
    const text = draftText.trim();
    if (!text) return;
    const comment: ReviewComment = {
      id: draftId(),
      taskId: selected.id,
      file: composer.file,
      line: composer.line,
      text,
      createdAt: new Date().toISOString()
    };
    setDrafts((prev) => ({
      ...prev,
      [selected.id]: [...(prev[selected.id] ?? []), comment]
    }));
    setComposer(null);
    setDraftText("");
  };

  const removeDraft = (taskId: string, commentId: string) => {
    setDrafts((prev) => ({
      ...prev,
      [taskId]: (prev[taskId] ?? []).filter((c) => c.id !== commentId)
    }));
  };

  const submitReviews = async () => {
    if (!selected || pending.length === 0 || submitting) return;
    const taskId = selected.id;
    const count = pending.length;
    setSubmitting(true);
    try {
      const next = await client.submitInlineReviews(taskId, pending);
      onSnapshot(next);
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[taskId];
        return copy;
      });
      setComposer(null);
      setDraftText("");
      toast("success", `${count} yorum ajana gönderildi.`);
    } catch (error) {
      toast("error", `Yorumlar gönderilemedi: ${String((error as Error)?.message || error)}`);
    } finally {
      setSubmitting(false);
    }
  };

  const selectedFiles = selected?.diff ?? [];

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h1 className="view-title">Görev ve Diff</h1>
          <p className="view-sub">
            Aktif projenin görev akışını izleyin, dosya farklarını okuyun ve satır içi yorumları
            ajana gönderin.
          </p>
        </div>
        <div className="row-wrap">
          {project ? <span className="badge badge-cobalt">{project.name}</span> : null}
          <span className="badge">{projectTasks.length} görev</span>
          <span className="badge">{reviewCount} incelemede</span>
        </div>
      </div>

      <div className="view-tabs" role="tablist" aria-label="Görev durumu">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            className={filter === item.id ? "tab active" : "tab"}
            onClick={() => {
              setFilter(item.id);
              setSelectedId(null);
              setComposer(null);
              setDraftText("");
            }}
          >
            {item.label} <span className="muted">{countFor(item.id)}</span>
          </button>
        ))}
      </div>

      <div
        className="grid"
        style={{ gridTemplateColumns: "minmax(280px, 380px) minmax(0, 1fr)", alignItems: "start" }}
      >
        <section className="panel" aria-label="Görev listesi">
          <div className="panel-head">
            <div className="panel-title">Görevler</div>
            <span className="small muted">
              {filtered.length} / {projectTasks.length}
            </span>
          </div>

          {filtered.length === 0 ? (
            <div className="panel-body">
              <div className="empty">
                <div>
                  {projectTasks.length === 0
                    ? "Aktif projede henüz görev yok."
                    : "Bu durumda görev yok."}
                </div>
                {filter !== "all" ? (
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setFilter("all");
                        setSelectedId(null);
                      }}
                    >
                      Tüm görevleri göster
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="list">
              {filtered.map((task) => {
                const meta = STATUS[task.status];
                const engine = snapshot.engines.find((e) => e.id === task.engineId);
                const rabbit = codeRabbit(task);
                const active = selected?.id === task.id;
                return (
                  <div
                    key={task.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={active}
                    className="list-row"
                    style={{
                      cursor: "pointer",
                      background: active ? "var(--studio-elevated)" : "transparent",
                      borderLeft: active
                        ? "2px solid var(--signal-cobalt)"
                        : "2px solid transparent",
                      paddingLeft: 10
                    }}
                    onClick={() => pickTask(task.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        pickTask(task.id);
                      }
                    }}
                  >
                    <div className="grow">
                      <div className="between" style={{ gap: 8 }}>
                        <span className="list-title">{task.title}</span>
                        <span className={meta.badge ? `badge ${meta.badge}` : "badge"}>
                          {meta.label}
                        </span>
                      </div>

                      <div className="list-sub row-wrap">
                        <span>{engine ? engine.name : "Motor atanmadı"}</span>
                        <span
                          className="mono"
                          style={{
                            maxWidth: "100%",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap"
                          }}
                        >
                          {task.worktree ?? "worktree yok"}
                        </span>
                        <span className={rabbit.tone ? `badge ${rabbit.tone}` : "badge"}>
                          {rabbit.label}
                        </span>
                      </div>

                      <div className="row" style={{ marginTop: 6 }}>
                        <div className="bar bar-sm grow">
                          <div
                            className={meta.bar ? `bar-fill ${meta.bar}` : "bar-fill"}
                            style={{ width: `${percent(task.progress)}%` }}
                          />
                        </div>
                        <span className="small mono muted">{percent(task.progress)}%</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="stack">
          {!selected ? (
            <section className="panel">
              <div className="panel-body">
                <div className="empty">Görev seçildiğinde diff burada açılır.</div>
              </div>
            </section>
          ) : (
            <>
              <section className="panel">
                <div className="panel-head">
                  <div className="grow">
                    <div className="panel-title">{selected.title}</div>
                    <div className="small muted row-wrap" style={{ marginTop: 4 }}>
                      <span>{selectedEngine ? selectedEngine.name : "Motor atanmadı"}</span>
                      <span className="mono">{selected.worktree ?? "worktree yok"}</span>
                      <span>{STATUS[selected.status].label}</span>
                    </div>
                  </div>
                  <div className="row-wrap">
                    {selectedRabbit ? (
                      <span
                        className={
                          selectedRabbit.tone ? `badge ${selectedRabbit.tone}` : "badge"
                        }
                      >
                        {selectedRabbit.label}
                      </span>
                    ) : null}
                    <span className="badge">{selected.files.length} dosya</span>
                  </div>
                </div>
              </section>

              {selectedFiles.length === 0 ? (
                <section className="panel">
                  <div className="panel-body">
                    <div className="empty">
                      {selected.status === "queued"
                        ? "Görev sırada bekliyor. Ajan başladığında dosya farkları burada görünecek."
                        : "Bu görev için henüz dosya farkı yok."}
                    </div>
                  </div>
                </section>
              ) : (
                selectedFiles.map((file) => (
                  <section className="panel" key={file.path}>
                    <div className="panel-head">
                      <span className="mono small">{file.path}</span>
                      <span className="small mono">
                        <span style={{ color: "var(--status-running)" }}>+{file.additions}</span>{" "}
                        <span style={{ color: "var(--status-error)" }}>-{file.deletions}</span>
                      </span>
                    </div>
                    <div className="diff">
                      {file.hunks.map((hunk, hunkIndex) => (
                        <div key={`${file.path}-hunk-${hunkIndex}`}>
                          <div
                            className="diff-line"
                            style={{ background: "var(--studio-elevated)" }}
                          >
                            <span className="diff-no mono" />
                            <span className="diff-mark" />
                            <span className="muted">{hunk.header}</span>
                          </div>

                          {hunk.lines.map((line, lineIndex) => {
                            const open =
                              composer !== null &&
                              composer.taskId === selected.id &&
                              composer.file === file.path &&
                              composer.line === line.no;
                            return (
                              <div key={`${file.path}-${hunkIndex}-${lineIndex}`}>
                                <div
                                  role="button"
                                  tabIndex={0}
                                  title="Yorum bırakmak için tıklayın"
                                  className={`diff-line ${line.type}`}
                                  style={{ cursor: "pointer" }}
                                  onClick={() =>
                                    toggleComposer(selected.id, file.path, line.no)
                                  }
                                  onKeyDown={(event) => {
                                    if (event.key === "Enter" || event.key === " ") {
                                      event.preventDefault();
                                      toggleComposer(selected.id, file.path, line.no);
                                    }
                                  }}
                                >
                                  <span className="diff-no mono">{line.no}</span>
                                  <span className="diff-mark">
                                    {line.type === "add" ? "+" : line.type === "del" ? "-" : " "}
                                  </span>
                                  <span>{line.text}</span>
                                </div>

                                {open ? (
                                  <div
                                    style={{
                                      whiteSpace: "normal",
                                      padding: "8px 10px 10px",
                                      borderLeft: "2px solid var(--signal-cobalt)",
                                      background: "var(--studio-canvas)"
                                    }}
                                  >
                                    <div className="small">
                                      <span className="mono">
                                        {file.path}:{line.no}
                                      </span>{" "}
                                      <span className="muted">satırına yorum</span>
                                    </div>
                                    <textarea
                                      className="textarea"
                                      style={{ marginTop: 6, minHeight: 68 }}
                                      autoFocus
                                      value={draftText}
                                      placeholder="Bu satır için ajana ne söylemek istersiniz?"
                                      onChange={(event) => setDraftText(event.target.value)}
                                      onKeyDown={(event) => {
                                        if (
                                          (event.ctrlKey || event.metaKey) &&
                                          event.key === "Enter"
                                        ) {
                                          event.preventDefault();
                                          addComment();
                                        }
                                      }}
                                    />
                                    <div className="row" style={{ marginTop: 8 }}>
                                      <button
                                        type="button"
                                        className="btn btn-primary btn-sm"
                                        disabled={draftText.trim().length === 0}
                                        onClick={addComment}
                                      >
                                        Yorumu ekle
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        onClick={() => {
                                          setComposer(null);
                                          setDraftText("");
                                        }}
                                      >
                                        Vazgeç
                                      </button>
                                      <span className="small muted">
                                        Ctrl ve Enter ile de ekleyebilirsiniz.
                                      </span>
                                    </div>
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </section>
                ))
              )}

              <section className="panel">
                <div className="panel-head">
                  <div className="panel-title">
                    Satır içi yorumlar{" "}
                    <span className="small muted">({allComments.length})</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={pending.length === 0 || submitting}
                    onClick={() => void submitReviews()}
                  >
                    {submitting
                      ? "Gönderiliyor"
                      : `Yorumları ajana gönder (${pending.length})`}
                  </button>
                </div>
                <div className="panel-body">
                  {allComments.length === 0 ? (
                    <p className="muted small">
                      Henüz yorum yok. Diff içinde bir satıra tıklayarak ajana not bırakabilirsiniz.
                    </p>
                  ) : (
                    <div className="list">
                      {allComments.map((comment) => {
                        const isDraft =
                          comment.id.startsWith("draft-") ||
                          pending.some((item) => item.id === comment.id);
                        return (
                          <div
                            key={comment.id}
                            className="list-row"
                            style={{ alignItems: "flex-start" }}
                          >
                            <div className="grow">
                              <div className="row-wrap">
                                <span className="mono small">
                                  {comment.file}:{comment.line}
                                </span>
                                <span className={isDraft ? "badge badge-cobalt" : "badge badge-ok"}>
                                  {isDraft ? "taslak" : "ajana iletildi"}
                                </span>
                              </div>
                              <p
                                className="small"
                                style={{ marginTop: 4, whiteSpace: "pre-wrap" }}
                              >
                                {comment.text}
                              </p>
                            </div>
                            {isDraft ? (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => removeDraft(selected.id, comment.id)}
                              >
                                Sil
                              </button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
