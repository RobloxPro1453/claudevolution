import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import { client } from "../api/client";
import type { Brief, Complexity, ImplicitNeed, InterviewState, ViewProps } from "../api/types";
import { StateGate } from "../components/common/StateGate";

type Tab = "interview" | "brief";
type ScopeColumn = "v1" | "v2";

const SCOPE_COLUMNS: ScopeColumn[] = ["v1", "v2"];

const COMPLEXITY_LABEL: Record<Complexity, string> = {
  basit: "Basit",
  orta: "Orta",
  karmasik: "Karmaşık"
};

const COMPLEXITY_BADGE: Record<Complexity, string> = {
  basit: "badge-ok",
  orta: "badge-warn",
  karmasik: "badge-err"
};

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  const text = String(error ?? "").trim();
  return text || "Bilinmeyen bir hata oluştu.";
}

function baseName(path: string): string {
  const cleaned = path.trim().replace(/[\\/]+$/, "");
  if (!cleaned) return "";
  const parts = cleaned.split(/[\\/]/);
  return parts[parts.length - 1] ?? "";
}

function timeLabel(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
}

function uniqueNames(names: string[]): string[] {
  return Array.from(new Set(names.map((name) => name.trim()).filter((name) => name.length > 0)));
}

export function InterviewView({ snapshot, onSnapshot, toast, interviewMode }: ViewProps) {
  const [tab, setTab] = useState<Tab>("interview");

  const [mode, setMode] = useState<"new" | "adopt">(interviewMode ?? "new");
  const [projectName, setProjectName] = useState("");
  const [adoptPath, setAdoptPath] = useState("");
  const [creating, setCreating] = useState(false);

  const [interview, setInterview] = useState<InterviewState | null>(null);
  const [interviewLoading, setInterviewLoading] = useState(true);
  const [interviewError, setInterviewError] = useState<string | null>(null);
  const [interviewKey, setInterviewKey] = useState(0);

  const [attachments, setAttachments] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [locking, setLocking] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [needs, setNeeds] = useState<ImplicitNeed[]>([]);
  const [scope, setScope] = useState<{ v1: string[]; v2: string[] }>({ v1: [], v2: [] });
  const [scopeInput, setScopeInput] = useState<{ v1: string; v2: string }>({ v1: "", v2: "" });
  const scopeEdits = useRef<{
    added: Record<ScopeColumn, Set<string>>;
    removed: Record<ScopeColumn, Set<string>>;
  }>({
    added: { v1: new Set(), v2: new Set() },
    removed: { v1: new Set(), v2: new Set() }
  });

  const [brief, setBrief] = useState<Brief | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [briefKey, setBriefKey] = useState(0);
  const [zoomShot, setZoomShot] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runNote, setRunNote] = useState<string | null>(null);

  const chatScrollRef = useRef<HTMLDivElement>(null);

  const projectId = snapshot.activeProjectId;
  const activeProject = snapshot.projects.find((project) => project.id === projectId) ?? null;

  const resetScopeEdits = () => {
    scopeEdits.current = {
      added: { v1: new Set(), v2: new Set() },
      removed: { v1: new Set(), v2: new Set() }
    };
  };

  // Sunucu kapsamı her mesajda yeniden hesaplanıyor; kullanıcının ekleme ve çıkarmaları
  // üstüne bindirilerek liste sıfırlanmadan korunuyor.
  const applyServerScope = (server: { v1: string[]; v2: string[] }) => {
    const build = (column: ScopeColumn): string[] => {
      const removed = scopeEdits.current.removed[column];
      const added = scopeEdits.current.added[column];
      const list = server[column].filter((item) => !removed.has(item));
      for (const item of added) {
        if (!list.includes(item)) list.push(item);
      }
      return list;
    };
    setScope({ v1: build("v1"), v2: build("v2") });
  };

  useEffect(() => {
    if (!interviewMode) return;
    setMode(interviewMode);
    setTab("interview");
  }, [interviewMode]);

  useEffect(() => {
    if (!projectId) {
      setInterview(null);
      setInterviewLoading(false);
      setInterviewError(null);
      return;
    }
    let alive = true;
    setInterviewLoading(true);
    setInterviewError(null);
    client
      .getInterview(projectId)
      .then((next) => {
        if (!alive) return;
        setInterview(next);
        setNeeds(next.needs);
        resetScopeEdits();
        setScope({ v1: [...next.scope.v1], v2: [...next.scope.v2] });
        setAttachments([]);
        setDraft("");
      })
      .catch((error) => {
        if (!alive) return;
        setInterview(null);
        setInterviewError(errorText(error));
      })
      .finally(() => {
        if (alive) setInterviewLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [projectId, interviewKey]);

  useEffect(() => {
    if (tab !== "brief") return;
    if (!projectId) {
      setBrief(null);
      setBriefLoading(false);
      setBriefError(null);
      return;
    }
    let alive = true;
    setBriefLoading(true);
    setBriefError(null);
    client
      .getBrief(projectId)
      .then((next) => {
        if (alive) setBrief(next);
      })
      .catch((error) => {
        if (!alive) return;
        setBrief(null);
        setBriefError(errorText(error));
      })
      .finally(() => {
        if (alive) setBriefLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [tab, projectId, briefKey]);

  useEffect(() => {
    if (!zoomShot) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setZoomShot(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomShot]);

  useEffect(() => {
    const element = chatScrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [interview?.messages.length]);

  const openQuestions = interview ? interview.questions.filter((question) => !question.answer) : [];
  const answeredQuestions = interview ? interview.questions.filter((question) => Boolean(question.answer)) : [];
  const currentQuestionId = openQuestions[0]?.id ?? null;
  const questionProgress =
    interview && interview.questions.length > 0
      ? Math.round((answeredQuestions.length / interview.questions.length) * 100)
      : 100;

  const lockReason = interviewError
    ? "Mülakat yüklenemediği için sözleşme kilitlenemez."
    : interviewLoading || !interview
      ? "Mülakat yükleniyor."
      : interview.locked
        ? "Sözleşme kilitlendi. Proje çalışma sırasında."
        : interview.questions.length === 0
          ? "Mülakat henüz başlamadı. Önce ilk mesajınızı gönderin."
          : openQuestions.length > 0
            ? `${openQuestions.length} soru yanıtsız. Kilit için önce tüm soruları cevaplayın.`
            : "Açık soru yok. Sözleşme kilide hazır.";

  const canLock =
    Boolean(interview) &&
    !interview?.locked &&
    !interviewLoading &&
    !interviewError &&
    !locking &&
    !sending &&
    Boolean(interview && interview.questions.length > 0) &&
    openQuestions.length === 0;

  const reloadInterview = () => setInterviewKey((current) => current + 1);

  const addFiles = (files: FileList | File[]) => {
    const names = uniqueNames(Array.from(files).map((file) => file.name));
    if (names.length === 0) return;
    setAttachments((current) => uniqueNames([...current, ...names]));
  };

  const removeAttachment = (name: string) => {
    setAttachments((current) => current.filter((item) => item !== name));
  };

  const openFilePicker = () => {
    fileInputRef.current?.click();
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) addFiles(event.target.files);
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (event.dataTransfer.files?.length) addFiles(event.dataTransfer.files);
  };

  const onDropKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openFilePicker();
    }
  };

  const startProject = async () => {
    if (creating) return;
    const path = adoptPath.trim();
    const name = mode === "adopt" ? baseName(path) : projectName.trim();
    if (mode === "adopt" && !path) {
      toast("warn", "Devralınacak klasör yolunu yazın.");
      return;
    }
    if (!name) {
      toast("warn", mode === "adopt" ? "Geçerli bir klasör yolu yazın." : "Proje adı gerekli.");
      return;
    }
    setCreating(true);
    try {
      const next = await client.createOrAdoptProject({
        mode,
        name,
        ...(mode === "adopt" ? { path } : {})
      });
      onSnapshot(next);
      setTab("interview");
      setInterviewKey((current) => current + 1);
      if (mode === "new") setProjectName("");
      toast("success", mode === "adopt" ? `${name} devralındı. Mülakat hazır.` : `${name} oluşturuldu. Mülakat hazır.`);
    } catch (error) {
      toast("error", errorText(error));
    } finally {
      setCreating(false);
    }
  };

  const submitMessage = async (text: string, withAttachments: boolean) => {
    const trimmed = text.trim();
    if (!projectId || !trimmed || sending) return;
    setSending(true);
    try {
      const payload = withAttachments && attachments.length > 0 ? [...attachments] : undefined;
      const next = await client.sendInterviewMessage(projectId, trimmed, payload);
      setInterview(next);
      setNeeds((current) =>
        next.needs.map((need) => {
          const previous = current.find((item) => item.id === need.id);
          return previous ? { ...need, selected: previous.selected } : need;
        })
      );
      applyServerScope(next.scope);
      if (withAttachments) {
        setAttachments([]);
        setDraft("");
      }
    } catch (error) {
      toast("error", errorText(error));
    } finally {
      setSending(false);
    }
  };

  const toggleNeed = (id: string) => {
    setNeeds((current) =>
      current.map((need) => (need.id === id ? { ...need, selected: !need.selected } : need))
    );
  };

  const addScopeItem = (column: ScopeColumn) => {
    const text = scopeInput[column].trim();
    if (!text) return;
    const exists = scope[column].some((item) => item.toLocaleLowerCase("tr") === text.toLocaleLowerCase("tr"));
    if (exists) {
      toast("info", "Bu madde listede zaten var.");
      return;
    }
    scopeEdits.current.added[column].add(text);
    scopeEdits.current.removed[column].delete(text);
    setScope((current) => ({ ...current, [column]: [...current[column], text] }));
    setScopeInput((current) => ({ ...current, [column]: "" }));
  };

  const removeScopeItem = (column: ScopeColumn, index: number) => {
    const item = scope[column][index];
    if (!item) return;
    if (scopeEdits.current.added[column].has(item)) {
      scopeEdits.current.added[column].delete(item);
    } else {
      scopeEdits.current.removed[column].add(item);
    }
    setScope((current) => ({ ...current, [column]: current[column].filter((_, i) => i !== index) }));
  };

  const moveScopeItem = (from: ScopeColumn, index: number) => {
    const item = scope[from][index];
    if (!item) return;
    const target: ScopeColumn = from === "v1" ? "v2" : "v1";
    if (scopeEdits.current.added[from].has(item)) {
      scopeEdits.current.added[from].delete(item);
    } else {
      scopeEdits.current.removed[from].add(item);
    }
    scopeEdits.current.removed[target].delete(item);
    scopeEdits.current.added[target].add(item);
    setScope((current) => {
      const rest = current[from].filter((_, i) => i !== index);
      const targetList = current[target].includes(item) ? current[target] : [...current[target], item];
      return from === "v1" ? { v1: rest, v2: targetList } : { v1: targetList, v2: rest };
    });
  };

  const lockSpec = async () => {
    if (!projectId || !interview || !canLock) {
      toast("warn", lockReason);
      return;
    }
    setLocking(true);
    try {
      const next = await client.lockSpecAndStart(projectId);
      onSnapshot(next);
      const fresh = await client.getInterview(projectId).catch(() => null);
      if (fresh) {
        resetScopeEdits();
        setScope({ v1: [...fresh.scope.v1], v2: [...fresh.scope.v2] });
        setNeeds(fresh.needs);
        setInterview({ ...fresh, locked: true });
      } else {
        setInterview((current) => (current ? { ...current, locked: true } : current));
      }
      setBriefKey((current) => current + 1);
      setTab("brief");
      toast("success", "Sözleşme kilitlendi. Proje başlatıldı.");
    } catch (error) {
      toast("error", errorText(error));
    } finally {
      setLocking(false);
    }
  };

  const runApp = async () => {
    if (!projectId || running) return;
    setRunning(true);
    setRunNote(null);
    try {
      const result = await client.runGeneratedApp(projectId);
      setRunNote(result.message);
      toast(result.ok ? "success" : "error", result.message);
    } catch (error) {
      toast("error", errorText(error));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h1 className="view-title">Mülakat ve Teslim</h1>
          <p className="view-sub">
            Projeyi konuşarak netleştirin, kapsamı kilitleyin; teslim özetini ve canlı ekran görüntülerini aynı yerden izleyin.
          </p>
        </div>
        <div className="row-wrap">
          {activeProject ? (
            <span className="badge badge-cobalt">{activeProject.name}</span>
          ) : (
            <span className="badge badge-warn">Proje seçilmedi</span>
          )}
        </div>
      </div>

      <div className="view-tabs" role="tablist" aria-label="Mülakat ve teslim sekmeleri">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "interview"}
          className={`tab ${tab === "interview" ? "active" : ""}`}
          onClick={() => setTab("interview")}
        >
          Yeni Proje / Devral
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "brief"}
          className={`tab ${tab === "brief" ? "active" : ""}`}
          onClick={() => setTab("brief")}
        >
          Teslim Özeti (Brief)
        </button>
      </div>

      {tab === "interview" ? (
        <div className="stack" style={{ gap: "var(--space-5)" }}>
          <section className="panel">
            <div className="panel-head">
              <div>
                <div className="panel-title">Proje başlangıcı</div>
                <div className="small muted">
                  {activeProject ? `Aktif proje: ${activeProject.name}` : "Önce bir proje oluşturun veya devralın"}
                </div>
              </div>
              <span className="badge">{snapshot.projects.length} proje</span>
            </div>
            <div className="panel-body grid grid-2" style={{ gap: "var(--space-4)" }}>
              <div className="stack">
                <div className="field">
                  <span className="label">Başlangıç kipi</span>
                  <div className="row-wrap">
                    <button
                      type="button"
                      className={`chip chip-btn ${mode === "new" ? "chip-on" : ""}`}
                      style={{ minHeight: 28 }}
                      aria-pressed={mode === "new"}
                      onClick={() => setMode("new")}
                    >
                      Sıfırdan yeni proje
                    </button>
                    <button
                      type="button"
                      className={`chip chip-btn ${mode === "adopt" ? "chip-on" : ""}`}
                      style={{ minHeight: 28 }}
                      aria-pressed={mode === "adopt"}
                      onClick={() => setMode("adopt")}
                    >
                      Mevcut klasörü devral
                    </button>
                  </div>
                </div>

                {mode === "new" ? (
                  <>
                    <div className="field">
                      <label className="label" htmlFor="interview-project-name">
                        Proje adı
                      </label>
                      <input
                        id="interview-project-name"
                        className="input"
                        value={projectName}
                        onChange={(event) => setProjectName(event.target.value)}
                        placeholder="Örnek: Sipariş takip paneli"
                      />
                      <span className="hint">Mülakat bu proje için başlar; adı sonradan değiştirilebilir.</span>
                    </div>
                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={creating || !projectName.trim()}
                        onClick={() => void startProject()}
                      >
                        {creating ? "Oluşturuluyor" : "Projeyi oluştur"}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="field">
                      <label className="label" htmlFor="interview-adopt-path">
                        Klasör yolu
                      </label>
                      <div className="row">
                        <input
                          id="interview-adopt-path"
                          className="input grow"
                          value={adoptPath}
                          onChange={(event) => setAdoptPath(event.target.value)}
                          placeholder="C:/projeler/mevcut-uygulama"
                        />
                        <button
                          type="button"
                          className="btn"
                          disabled={creating || !adoptPath.trim()}
                          onClick={() => void startProject()}
                        >
                          {creating ? "Taranıyor" : "Tara"}
                        </button>
                      </div>
                      <span className="hint">
                        Klasör taranır, yalnız dosya adları listelenir; içerik okunmaz ve token harcanmaz.
                      </span>
                    </div>
                  </>
                )}
              </div>

              <div className="field">
                <span className="label">Görsel ve referanslar</span>
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Dosya seçmek veya sürükleyip bırakmak için alan"
                  className="empty"
                  style={{
                    cursor: "pointer",
                    textAlign: "left",
                    padding: "var(--space-4)",
                    background: dragActive ? "var(--studio-elevated)" : undefined,
                    borderColor: dragActive ? "var(--signal-cobalt)" : undefined
                  }}
                  onClick={openFilePicker}
                  onKeyDown={onDropKey}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={onDrop}
                >
                  <div className="small strong">Dosyaları buraya bırakın</div>
                  <div className="hint">Ekran görüntüsü, PDF veya tasarım görseli. Yalnız dosya adı saklanır.</div>
                </div>
                <input
                  ref={fileInputRef}
                  className="visually-hidden"
                  type="file"
                  multiple
                  onChange={onFileChange}
                  aria-label="Referans dosyası seç"
                />
                {attachments.length > 0 ? (
                  <div className="row-wrap">
                    {attachments.map((name) => (
                      <span key={name} className="chip">
                        {name}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          aria-label={`${name} dosyasını kaldır`}
                          onClick={() => removeAttachment(name)}
                        >
                          Kaldır
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="hint">Henüz ek yok. Dosya seçebilir veya sürükleyebilirsiniz.</span>
                )}
              </div>
            </div>
          </section>

          <StateGate
            loading={interviewLoading}
            error={interviewError}
            empty={!interviewLoading && !interviewError && !interview}
            emptyText="Aktif projede henüz mülakat yok. Yukarıdan proje oluşturun veya bir klasörü devralın."
            onRetry={reloadInterview}
          >
            {interview ? (
              <div className="stack" style={{ gap: "var(--space-5)" }}>
                <div className="grid grid-2" style={{ gap: "var(--space-4)", alignItems: "start" }}>
                  <section className="panel">
                    <div className="panel-head">
                      <div>
                        <div className="panel-title">Mülakat sohbeti</div>
                        <div className="small muted">
                          {interview.messages.length} mesaj, {openQuestions.length} açık soru
                        </div>
                      </div>
                      <span className={`badge ${COMPLEXITY_BADGE[interview.complexity]}`}>
                        {COMPLEXITY_LABEL[interview.complexity]}
                      </span>
                    </div>
                    <div className="panel-body stack">
                      <div
                        ref={chatScrollRef}
                        className="panel"
                        style={{ maxHeight: 320, overflow: "auto", background: "var(--studio-canvas)" }}
                      >
                        {interview.messages.length === 0 ? (
                          <div className="empty small" style={{ border: 0 }}>
                            Henüz mesaj yok. İlk isteğinizi aşağıdaki kutuya yazın.
                          </div>
                        ) : (
                          <div className="list">
                            {interview.messages.map((message, index) => (
                              <div
                                key={`${message.role}-${index}-${message.at}`}
                                className="list-row"
                                style={{ background: message.role === "user" ? "var(--studio-elevated)" : "transparent" }}
                              >
                                <div className="list-main">
                                  <div className="between">
                                    <span className="small strong">{message.role === "user" ? "Siz" : "Sistem"}</span>
                                    <span className="mono tiny muted">{timeLabel(message.at)}</span>
                                  </div>
                                  <div className="small" style={{ whiteSpace: "pre-wrap", marginTop: 2 }}>
                                    {message.text}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {interview.questions.length > 0 ? (
                        <div className="stack">
                          <div className="between">
                            <span className="label">Sistem soruları</span>
                            <span className="badge">
                              {answeredQuestions.length} / {interview.questions.length} yanıtlandı
                            </span>
                          </div>
                          {interview.questions.map((question) => (
                            <div key={question.id} className="panel" style={{ background: "var(--studio-canvas)" }}>
                              <div className="panel-body tight stack">
                                <div className="small strong">{question.text}</div>
                                {question.answer ? (
                                  <div className="row-wrap">
                                    <span className="badge badge-ok">Yanıt</span>
                                    <span className="small">{question.answer}</span>
                                  </div>
                                ) : question.id === currentQuestionId ? (
                                  <>
                                    {question.options.length > 0 ? (
                                      <div className="row-wrap">
                                        {question.options.map((option) => (
                                          <button
                                            key={option}
                                            type="button"
                                            className="chip chip-btn"
                                            style={{ minHeight: 28 }}
                                            disabled={sending}
                                            onClick={() => void submitMessage(option, false)}
                                          >
                                            {option}
                                          </button>
                                        ))}
                                      </div>
                                    ) : null}
                                    <span className="hint">Seçenek uymuyorsa aşağıdaki kutuya kendi cevabınızı yazın.</span>
                                  </>
                                ) : (
                                  <div className="row-wrap">
                                    <span className="badge">Sırada</span>
                                    <span className="hint">Önce üstteki açık soruyu yanıtlayın.</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      <div className="field">
                        <label className="label" htmlFor="interview-draft">
                          Cevabınız
                        </label>
                        <textarea
                          id="interview-draft"
                          className="textarea"
                          value={draft}
                          onChange={(event) => setDraft(event.target.value)}
                          placeholder="Projeyi sade cümlelerle anlatın. Ne, kim için, hangi ekranlar?"
                          disabled={interview.locked || sending}
                        />
                        {!interview.locked ? (
                          <span className="hint">Gönderdiğiniz cevap sıradaki açık soruya işlenir.</span>
                        ) : null}
                      </div>
                      <div className="between">
                        <span className="small muted">
                          {attachments.length > 0 ? `${attachments.length} ek gönderilecek` : "Ek yok"}
                        </span>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={sending || interview.locked || !draft.trim() || !projectId}
                          onClick={() => void submitMessage(draft, true)}
                        >
                          {sending ? "Gönderiliyor" : "Gönder"}
                        </button>
                      </div>
                      {interview.locked ? (
                        <span className="hint">Sözleşme kilitli. Yeni mesaj için yeni bir proje açın.</span>
                      ) : null}
                    </div>
                  </section>

                  <section className="panel">
                    <div className="panel-head">
                      <div className="panel-title">Durum ve ihtiyaçlar</div>
                      <span className="badge">{interview.locked ? "Kilitli" : "Taslak"}</span>
                    </div>
                    <div className="panel-body stack">
                      <div className="stack" style={{ gap: "var(--space-2)" }}>
                        <div className="between">
                          <span className="small">Karmaşıklık</span>
                          <span className={`badge ${COMPLEXITY_BADGE[interview.complexity]}`}>
                            {COMPLEXITY_LABEL[interview.complexity]}
                          </span>
                        </div>
                        <div className="between">
                          <span className="small">Kalan soru</span>
                          <span className="mono small">{openQuestions.length}</span>
                        </div>
                        <div className="bar">
                          <div
                            className={`bar-fill ${questionProgress >= 100 ? "ok" : ""}`}
                            style={{ width: `${questionProgress}%` }}
                          />
                        </div>
                        <div className="hint">
                          {answeredQuestions.length} / {interview.questions.length} soru yanıtlandı
                        </div>
                      </div>

                      <hr className="divider" />

                      <div className="field">
                        <span className="label">Zımni ihtiyaçlar</span>
                        <span className="hint">
                          Sistemin isteğinizden çıkardığı ihtimaller. Seçtikleriniz sözleşmeye girer.
                        </span>
                        {needs.length === 0 ? (
                          <div className="empty small">Henüz ihtiyaç çıkarılmadı.</div>
                        ) : (
                          <div className="stack" style={{ gap: "var(--space-2)" }}>
                            {needs.map((need) => (
                              <label
                                key={need.id}
                                className="row"
                                style={{
                                  alignItems: "flex-start",
                                  gap: "var(--space-2)",
                                  cursor: "pointer",
                                  padding: "var(--space-1) 0"
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={need.selected}
                                  onChange={() => toggleNeed(need.id)}
                                  style={{ marginTop: 3, accentColor: "var(--signal-cobalt)" }}
                                />
                                <span className="grow">
                                  <span className="small">{need.text}</span>
                                  <span className="badge" style={{ marginLeft: 6 }}>
                                    {Math.round(need.confidence * 100)}%
                                  </span>
                                </span>
                              </label>
                            ))}
                          </div>
                        )}
                      </div>

                      {interview.specHash ? (
                        <div className="field">
                          <span className="label">Sözleşme özeti</span>
                          <span className="mono tiny muted" style={{ wordBreak: "break-all" }}>
                            {interview.specHash}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </section>
                </div>

                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <div className="panel-title">Kapsam tavanı</div>
                      <div className="small muted">v1 içinde kesinleşenler, v2 içinde sonraya park edilenler.</div>
                    </div>
                    <span className="badge">
                      {scope.v1.length} v1, {scope.v2.length} v2
                    </span>
                  </div>
                  <div className="panel-body grid grid-2" style={{ gap: "var(--space-4)" }}>
                    {SCOPE_COLUMNS.map((column) => (
                      <div key={column} className="stack">
                        <div className="between">
                          <span className="small strong">
                            {column === "v1" ? "v1 kesin olacaklar" : "v2 park alanı"}
                          </span>
                          <span className="badge">{scope[column].length}</span>
                        </div>
                        {scope[column].length === 0 ? (
                          <div className="empty small">
                            {column === "v1" ? "Henüz kesin madde yok." : "Park alanı boş."}
                          </div>
                        ) : (
                          <div className="list">
                            {scope[column].map((item, index) => (
                              <div key={`${item}-${index}`} className="list-row" style={{ alignItems: "center" }}>
                                <span className="list-main small">{item}</span>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => moveScopeItem(column, index)}
                                >
                                  {column === "v1" ? "v2'ye al" : "v1'e al"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  aria-label={`${item} maddesini çıkar`}
                                  onClick={() => removeScopeItem(column, index)}
                                >
                                  Çıkar
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="row">
                          <input
                            className="input"
                            value={scopeInput[column]}
                            onChange={(event) =>
                              setScopeInput((current) => ({ ...current, [column]: event.target.value }))
                            }
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                addScopeItem(column);
                              }
                            }}
                            placeholder={column === "v1" ? "Kesin olacak madde" : "Sonraya park edilecek madde"}
                            aria-label={column === "v1" ? "v1 kapsamına madde ekle" : "v2 park alanına madde ekle"}
                          />
                          <button
                            type="button"
                            className="btn"
                            disabled={!scopeInput[column].trim()}
                            onClick={() => addScopeItem(column)}
                          >
                            Ekle
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="panel-body" style={{ borderTop: "1px solid var(--border-subtle)" }}>
                    <div className="between" style={{ gap: "var(--space-3)", flexWrap: "wrap" }}>
                      <span className="small muted">{lockReason}</span>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!canLock}
                        onClick={() => void lockSpec()}
                      >
                        {locking
                          ? "Kilitleniyor"
                          : interview.locked
                            ? "Sözleşme kilitli"
                            : "Sözleşmeyi kilitle ve başlat"}
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            ) : (
              <div />
            )}
          </StateGate>
        </div>
      ) : (
        <section className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Teslim özeti</div>
              <div className="small muted">Kısa özet, kontrol rozetleri ve canlı ekran görüntüleri.</div>
            </div>
            <div className="row-wrap">
              {brief ? (
                <span className={`badge ${brief.appReady ? "badge-ok" : "badge-warn"}`}>
                  {brief.appReady ? "Uygulama hazır" : "Uygulama bekliyor"}
                </span>
              ) : null}
              <button
                type="button"
                className="btn btn-ghost"
                disabled={briefLoading || !projectId}
                onClick={() => setBriefKey((current) => current + 1)}
              >
                Yenile
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!brief || briefLoading || running || !projectId}
                onClick={() => void runApp()}
              >
                {running ? "Çalıştırılıyor" : "Üretilen uygulamayı çalıştır"}
              </button>
            </div>
          </div>
          <div className="panel-body stack">
            {runNote ? <div className="small muted">{runNote}</div> : null}
            <StateGate
              loading={briefLoading}
              error={briefError}
              empty={!briefLoading && !briefError && (!brief || brief.lines.length === 0)}
              emptyText="Teslim özeti henüz hazır değil. Mülakatı kilitleyince burada görünecek."
              onRetry={() => setBriefKey((current) => current + 1)}
            >
              {brief ? (
                <div className="stack" style={{ gap: "var(--space-4)" }}>
                  <div className="panel" style={{ background: "var(--studio-canvas)" }}>
                    <div className="panel-body stack">
                      <div className="row-wrap">
                        {brief.checks.map((check) => (
                          <span
                            key={check.id}
                            className={`badge ${check.passed ? "badge-ok" : "badge-err"}`}
                          >
                            <span className={`dot ${check.passed ? "dot-ok" : "dot-err"}`} />
                            {check.label}
                          </span>
                        ))}
                      </div>
                      <div className="stack" style={{ gap: "var(--space-2)" }}>
                        {brief.lines.map((line, index) => (
                          <div key={`${index}-${line}`} className="row" style={{ alignItems: "flex-start" }}>
                            <span className="mono small muted">{String(index + 1).padStart(2, "0")}</span>
                            <span className="small grow">{line}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="field">
                    <div className="between">
                      <span className="label">Canlı ekran görüntüleri</span>
                      <span className="badge">{brief.screenshots.length}</span>
                    </div>
                    {brief.screenshots.length === 0 ? (
                      <div className="empty small">Henüz ekran görüntüsü yok.</div>
                    ) : (
                      <div className="grid grid-3">
                        {brief.screenshots.map((shot, index) => (
                          <button
                            key={`${shot}-${index}`}
                            type="button"
                            className="panel"
                            style={{ padding: 0, textAlign: "left", overflow: "hidden", background: "var(--studio-canvas)" }}
                            aria-label={`${index + 1}. ekran görüntüsünü büyüt`}
                            onClick={() => setZoomShot(shot)}
                          >
                            <div style={{ padding: "var(--space-2)" }}>
                              <ScreenshotImage src={shot} height={120} label={`Ekran ${index + 1}`} />
                            </div>
                            <div className="panel-body tight" style={{ borderTop: "1px solid var(--border-subtle)" }}>
                              <div
                                className="mono tiny muted"
                                style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                              >
                                {shot}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <span className="small muted">
                    {brief.appReady
                      ? "Uygulama çalıştırılmaya hazır. Üstteki düğme ile açabilirsiniz."
                      : "Uygulama henüz hazır değil; yine de çalıştırmayı deneyebilirsiniz."}
                  </span>
                </div>
              ) : (
                <div />
              )}
            </StateGate>
          </div>
        </section>
      )}

      {zoomShot ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Ekran görüntüsü önizlemesi"
          onClick={() => setZoomShot(null)}
        >
          <div className="modal wide" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <div>
                <div className="panel-title">Ekran görüntüsü</div>
                <div className="mono tiny muted" style={{ wordBreak: "break-all" }}>
                  {zoomShot}
                </div>
              </div>
              <button type="button" className="btn btn-ghost" onClick={() => setZoomShot(null)}>
                Kapat
              </button>
            </div>
            <div className="modal-body">
              <ScreenshotImage src={zoomShot} height={360} label="Büyük ekran görüntüsü" />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ScreenshotImage({ src, height, label }: { src: string; height: number; label: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className="center"
        style={{
          height,
          background: "var(--studio-elevated)",
          color: "var(--ink-muted)",
          borderRadius: "var(--radius-sm)"
        }}
      >
        <span className="small">{label}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={label}
      onError={() => setFailed(true)}
      style={{
        width: "100%",
        height,
        objectFit: "cover",
        borderRadius: "var(--radius-sm)",
        background: "var(--studio-elevated)"
      }}
    />
  );
}
