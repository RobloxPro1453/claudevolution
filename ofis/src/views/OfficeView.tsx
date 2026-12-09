import type {
  Engine,
  EngineStatus,
  OfficeSnapshot,
  Project,
  Task,
  TaskStatus,
  ViewProps
} from "../api/types";
import { StateGate } from "../components/common/StateGate";

const ENGINE_STATUS_LABEL: Record<EngineStatus, string> = {
  coding: "Kodluyor",
  reviewing: "Denetliyor",
  waiting_quota: "Kota bekliyor",
  handoff: "Bayrak devrediyor",
  idle: "Boşta",
  paused: "Duraklatıldı"
};

const ENGINE_STATUS_DOT: Record<EngineStatus, string> = {
  coding: "dot-run",
  reviewing: "dot-ok",
  waiting_quota: "dot-warn",
  handoff: "dot-warn",
  idle: "",
  paused: ""
};

const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  queued: "Sırada",
  running: "Çalışıyor",
  review: "İncelemede",
  done: "Tamamlandı",
  skipped: "Atlandı"
};

const PROJECT_STATUS_LABEL: Record<Project["status"], string> = {
  running: "Çalışıyor",
  paused: "Duraklatıldı",
  done: "Tamamlandı",
  error: "Hata"
};

const PROJECT_STATUS_TONE: Record<Project["status"], string> = {
  running: "badge-ok",
  paused: "badge-warn",
  done: "badge-cobalt",
  error: "badge-err"
};

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function quotaTone(percent: number): string {
  if (percent >= 85) return "err";
  if (percent >= 70) return "warn";
  return "ok";
}

function progressTone(status: TaskStatus): string {
  if (status === "done") return "ok";
  if (status === "review") return "warn";
  return "";
}

function CrownMark() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 8.4 7.6 12 12 5.4 16.4 12 21 8.4v8.1a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5V8.4Z" />
    </svg>
  );
}

function EngineStation({ engine, onOpen }: { engine: Engine; onOpen: () => void }) {
  const percent = clampPercent(engine.quota.five);
  const tone = quotaTone(percent);
  const statusDot = ENGINE_STATUS_DOT[engine.status];

  return (
    <button
      type="button"
      className={[
        "station",
        engine.isMaster ? "is-master" : "",
        engine.status === "paused" ? "is-paused" : ""
      ]
        .filter(Boolean)
        .join(" ")}
      onClick={onOpen}
      aria-label={`${engine.name} istasyonunu aç`}
    >
      <div className="station-head">
        <div className="stack" style={{ gap: 4 }}>
          <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <span className="station-name">{engine.name}</span>
            {engine.isMaster && (
              <span className="badge badge-cobalt">
                <CrownMark />
                Başmimar
              </span>
            )}
          </span>
          <span className="row small muted">
            <span className={["dot", statusDot].filter(Boolean).join(" ")} />
            {ENGINE_STATUS_LABEL[engine.status]}
          </span>
        </div>
      </div>

      <div className="station-task">
        {engine.task ? engine.task : "Görev yok"}
        {engine.worktree && (
          <span className="tiny mono muted" style={{ display: "block", marginTop: 2 }}>
            {engine.worktree}
          </span>
        )}
      </div>

      <div className="stack" style={{ gap: 6 }}>
        <div className="station-meta">
          <span className="tiny">5 saat kotası</span>
          <span className="tiny tabular">{percent}%</span>
        </div>
        <div className="bar bar-sm" aria-hidden="true">
          <div className={`bar-fill ${tone}`} style={{ width: `${percent}%` }} />
        </div>
      </div>
    </button>
  );
}

function TaskRow({ task, engineName }: { task: Task; engineName: string }) {
  const progress = clampPercent(task.progress);

  return (
    <div className="list-row">
      <span className="dot dot-run" style={{ marginTop: 6 }} aria-hidden="true" />
      <div className="list-main">
        <div className="between" style={{ gap: 8 }}>
          <span className="list-title">{task.title}</span>
          <span className="badge">{TASK_STATUS_LABEL[task.status]}</span>
        </div>
        <div className="list-sub row" style={{ gap: 8, flexWrap: "wrap" }}>
          <span>{engineName}</span>
          {task.worktree && <span className="mono tiny">{task.worktree}</span>}
        </div>
        <div className="bar bar-sm" style={{ marginTop: 6 }} aria-hidden="true">
          <div
            className={["bar-fill", progressTone(task.status)].filter(Boolean).join(" ")}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
      <span className="tiny tabular muted" style={{ minWidth: 34, textAlign: "right" }}>
        {progress}%
      </span>
    </div>
  );
}

export function OfficeView(props: ViewProps) {
  const snapshot = props.snapshot as OfficeSnapshot | undefined;

  if (!snapshot) {
    return (
      <div className="view">
        <StateGate loading>
          <div />
        </StateGate>
      </div>
    );
  }

  const activeProject =
    snapshot.projects.find((project) => project.id === snapshot.activeProjectId) ?? null;
  const engines = snapshot.engines ?? [];
  const engineNames = new Map(engines.map((engine) => [engine.id, engine.name]));
  const activeTasks = (snapshot.tasks ?? [])
    .filter((task) => task.status === "running" || task.status === "review")
    .slice(0, 4);

  return (
    <div className="view">
      <header className="view-head">
        <div>
          <h1 className="view-title">Canlı Ofis Katı</h1>
          <p className="view-sub">
            Motorların şu anki durumu ve akan işler. Ayrıntı için bir istasyona tıkla.
          </p>
        </div>
        <div className="stack" style={{ gap: 3, alignItems: "flex-end", textAlign: "right" }}>
          <span className="tiny muted">Aktif proje</span>
          <span className="strong">{activeProject ? activeProject.name : "Proje seçilmedi"}</span>
          {activeProject && (
            <span className="row small">
              <span className="muted">Şu an</span>
              <span className={`badge ${PROJECT_STATUS_TONE[activeProject.status]}`}>
                {PROJECT_STATUS_LABEL[activeProject.status]}
              </span>
            </span>
          )}
        </div>
      </header>

      <StateGate
        empty={engines.length === 0}
        emptyText="Henüz kurulu motor yok. Kurulum ekranından tarama başlatabilirsin."
      >
        <section className="grid grid-4" aria-label="Çalışma istasyonları">
          {engines.map((engine) => (
            <EngineStation
              key={engine.id}
              engine={engine}
              onOpen={() => props.openEngine(engine.id)}
            />
          ))}
        </section>
      </StateGate>

      <section className="panel">
        <div className="panel-head">
          <h2 className="panel-title">Şu an akan işler</h2>
          <span className="badge">{activeTasks.length} görev</span>
        </div>
        {activeTasks.length === 0 ? (
          <div className="panel-body">
            <div className="empty">Şu an akan bir görev yok.</div>
          </div>
        ) : (
          <div className="list">
            {activeTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                engineName={
                  task.engineId
                    ? engineNames.get(task.engineId) ?? task.engineId
                    : "Motor atanmadı"
                }
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
