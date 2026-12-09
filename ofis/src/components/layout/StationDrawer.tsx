import { useEffect, useState } from "react";
import type { Engine, EngineId, EngineStatus, OfficeSnapshot, Task } from "../../api/types";

export interface StationDrawerProps {
  snapshot: OfficeSnapshot;
  engineId: EngineId;
  tasks: Task[];
  onPauseEngine: (id: EngineId) => void;
  onResumeEngine: (id: EngineId) => void;
  onHandoffTask: (taskId: string, target: EngineId) => void;
  onLeaveNote: (projectId: string, note: string) => void;
  onClose: () => void;
}

type DrawerTab = "summary" | "log" | "note";

const TAB_LABEL: Record<DrawerTab, string> = {
  summary: "Özet ve kontrol",
  log: "Canlı log",
  note: "Masa notu"
};

const STATUS: Record<EngineStatus, { label: string; badge: string; dot: string }> = {
  coding: { label: "Kodluyor", badge: "badge-ok", dot: "dot-ok" },
  reviewing: { label: "Denetliyor", badge: "badge-cobalt", dot: "dot-run" },
  waiting_quota: { label: "Kota bekliyor", badge: "badge-warn", dot: "dot-warn" },
  handoff: { label: "Devrediyor", badge: "badge-cobalt", dot: "dot-run" },
  idle: { label: "Boşta", badge: "", dot: "" },
  paused: { label: "Duraklatıldı", badge: "badge-warn", dot: "dot-warn" }
};

const LOG_TEXT: Record<EngineStatus, string[]> = {
  coding: [
    "Worktree hazır, çalışma dalı açıldı",
    "Brief ve kapsam sınırları okundu",
    "Değişiklikler dosya dosya uygulanıyor",
    "Testler çalıştırıldı, 12/12 geçti",
    "Bağlam notları güncellendi",
    "Diff kalite kapısına gönderildi"
  ],
  reviewing: [
    "Diff kalite kapısından alındı",
    "CodeRabbit incelemesi başladı",
    "Üç satır içi yorum işaretlendi",
    "Kodlama motoruna geri bildirim hazırlandı",
    "Denetim özeti yazıldı, karar bekleniyor"
  ],
  waiting_quota: [
    "Kota eşiğine ulaşıldı, görev korundu",
    "Sıfırlanma zamanı izleniyor",
    "Sıcak bağlam donduruldu",
    "API yedeği seçeneği değerlendirildi",
    "Otomatik devam planlandı"
  ],
  handoff: [
    "Devir paketi hazırlandı",
    "Görev bağlamı hedefe aktarılıyor",
    "Worktree kilitleri bırakıldı",
    "Hedef motor hazır bildirdi",
    "Devir tamamlanmayı bekliyor"
  ],
  idle: [
    "Kuyrukta bekleyen görev yok",
    "Son bağlam arşivlendi",
    "Kota durumu sağlıklı",
    "Yeni görev bekleniyor"
  ],
  paused: [
    "Duraklatma isteği alındı",
    "Dosya kilitleri bırakıldı",
    "Worktree korunuyor",
    "Bağlam donduruldu",
    "Devam komutu bekleniyor"
  ]
};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function timeString(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600) % 24;
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function buildLog(engine: Engine): Array<{ at: string; text: string }> {
  const seed = Array.from(engine.id).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const base = 9 * 3600 + (seed % 1800);
  return LOG_TEXT[engine.status].map((text, index) => ({
    at: timeString(base + index * 41),
    text
  }));
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

export function StationDrawer(props: StationDrawerProps) {
  const { snapshot, engineId, tasks, onPauseEngine, onResumeEngine, onHandoffTask, onLeaveNote, onClose } =
    props;

  const [tab, setTab] = useState<DrawerTab>("summary");
  const [taskId, setTaskId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [note, setNote] = useState("");
  const [noteSent, setNoteSent] = useState(false);

  useEffect(() => {
    setTab("summary");
    setTaskId("");
    setTargetId("");
    setNote("");
    setNoteSent(false);
  }, [engineId]);

  const engine = snapshot.engines.find((item) => item.id === engineId) ?? null;
  if (!engine) return null;

  const status = STATUS[engine.status];
  const activeProject =
    snapshot.projects.find((project) => project.id === snapshot.activeProjectId) ??
    snapshot.projects[0] ??
    null;

  const openTasks = tasks.filter(
    (task) =>
      task.engineId === engine.id && task.status !== "done" && task.status !== "skipped"
  );
  const targets = snapshot.engines.filter((item) => item.id !== engine.id && item.enabled);

  const effectiveTaskId = openTasks.some((task) => task.id === taskId)
    ? taskId
    : (openTasks[0]?.id ?? "");
  const effectiveTargetId = targets.some((item) => item.id === targetId)
    ? targetId
    : (targets[0]?.id ?? "");

  const logLines = buildLog(engine);
  const scoreParts: Array<{ label: string; value: number }> = [
    { label: "Zekâ", value: engine.score.intelligence },
    { label: "Verim", value: engine.score.efficiency },
    { label: "Kota", value: engine.score.quota },
    { label: "Sıcak bağlam", value: engine.score.warmContext }
  ];

  const submitHandoff = () => {
    if (!effectiveTaskId || !effectiveTargetId) return;
    onHandoffTask(effectiveTaskId, effectiveTargetId as EngineId);
    setTaskId("");
    setTargetId("");
  };

  const submitNote = () => {
    if (!activeProject || !note.trim()) return;
    onLeaveNote(activeProject.id, note.trim());
    setNote("");
    setNoteSent(true);
  };

  return (
    <aside className="drawer" role="dialog" aria-modal="true" aria-label={`${engine.name} istasyonu`}>
      <div className="drawer-head">
        <div className="grow">
          <div className="row-wrap">
            <h2 className="panel-title">{engine.name}</h2>
            <span className={status.badge ? `badge ${status.badge}` : "badge"}>
              {status.dot && <span className={`dot ${status.dot}`} aria-hidden="true" />}
              {status.label}
            </span>
            {engine.isMaster && <span className="badge badge-cobalt">Başmimar</span>}
          </div>
          <div
            className="small muted"
            style={{ marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          >
            {engine.task ?? "Açık görev yok"}
          </div>
        </div>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
          Kapat
        </button>
      </div>

      <div className="view-tabs" role="tablist" aria-label="İstasyon sekmeleri" style={{ padding: "0 16px" }}>
        {(Object.keys(TAB_LABEL) as DrawerTab[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? "tab active" : "tab"}
            onClick={() => setTab(key)}
          >
            {TAB_LABEL[key]}
          </button>
        ))}
      </div>

      <div className="drawer-body">
        {tab === "summary" && (
          <div className="stack">
            <div className="grid grid-2">
              <div className="field">
                <span className="label">Görev</span>
                <span className="small">{engine.task ?? "Görev yok"}</span>
              </div>
              <div className="field">
                <span className="label">Worktree</span>
                <span className="small mono">{engine.worktree ?? "Yok"}</span>
              </div>
            </div>

            <div className="field">
              <div className="between">
                <span className="label">5 saatlik kota</span>
                <span className="small mono tabular">%{engine.quota.five}</span>
              </div>
              <div className="bar">
                <div
                  className={engine.quota.five >= 85 ? "bar-fill warn" : "bar-fill"}
                  style={{ width: `${clampPercent(engine.quota.five)}%` }}
                />
              </div>
              <span className="hint">
                Sıfırlanma: <span className="mono tabular">{engine.quota.fiveResetsAt}</span>
              </span>
            </div>

            <div className="field">
              <div className="between">
                <span className="label">Başmimar skoru</span>
                <span className="small mono tabular strong">{engine.score.total}</span>
              </div>
              {scoreParts.map((part) => (
                <div className="score-row" key={part.label}>
                  <span className="muted">{part.label}</span>
                  <span className="score-bar">
                    <span
                      className="score-fill"
                      style={{ display: "block", width: `${clampPercent(part.value)}%` }}
                    />
                  </span>
                  <span className="mono tabular">{part.value}</span>
                </div>
              ))}
            </div>

            <hr className="divider" />

            <div className="row-wrap">
              {engine.status === "paused" ? (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onResumeEngine(engine.id)}
                >
                  Devam ettir
                </button>
              ) : (
                <button type="button" className="btn btn-sm" onClick={() => onPauseEngine(engine.id)}>
                  Duraklat
                </button>
              )}
              <span className="hint">Duraklatma worktree'yi silmez, yalnız akışı durdurur.</span>
            </div>

            <div className="field">
              <span className="label">Başka motora devret</span>
              {openTasks.length === 0 ? (
                <span className="hint">Bu motorda devredilebilecek açık görev yok.</span>
              ) : targets.length === 0 ? (
                <span className="hint">Devredilebilecek etkin motor yok.</span>
              ) : (
                <>
                  <select
                    className="select"
                    value={effectiveTaskId}
                    onChange={(event) => setTaskId(event.target.value)}
                    aria-label="Devredilecek görev"
                  >
                    {openTasks.map((task) => (
                      <option key={task.id} value={task.id}>
                        {task.title}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select"
                    value={effectiveTargetId}
                    onChange={(event) => setTargetId(event.target.value)}
                    aria-label="Hedef motor"
                  >
                    {targets.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-sm" onClick={submitHandoff}>
                    Görevi devret
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {tab === "log" && (
          <div className="stack">
            <span className="hint">
              Bu istasyonun son akışı. Gerçek bağlantıda kayıtlar Tauri olaylarından gelir.
            </span>
            <div className="list">
              {logLines.map((line) => (
                <div className="list-row" key={`${line.at}-${line.text}`}>
                  <span className="mono tabular tiny muted">{line.at}</span>
                  <span className="grow small">{line.text}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "note" && (
          <div className="stack">
            <span className="hint">
              {activeProject
                ? `Not "${activeProject.name}" projesine bırakılır; motor durdurulmaz.`
                : "Aktif proje bulunamadı."}
            </span>
            <textarea
              className="textarea"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                setNoteSent(false);
              }}
              placeholder="Örn. Oturum süresini artır, testleri atlama, dosya adlarını koru."
              disabled={!activeProject}
              aria-label="Masa notu"
            />
            <div className="between">
              <span className="tiny muted">{note.trim().length} karakter</span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={submitNote}
                disabled={!activeProject || !note.trim()}
              >
                Notu bırak
              </button>
            </div>
            {noteSent && <span className="badge badge-ok">Not iletildi</span>}
          </div>
        )}
      </div>

      <div className="drawer-foot between">
        <span className="small muted">Aktif proje: {activeProject?.name ?? "yok"}</span>
        <span className="mono tabular small">Skor {engine.score.total}</span>
      </div>
    </aside>
  );
}
