import type { ReactNode } from "react";
import type { OfficeSnapshot, Project, ViewId } from "../../api/types";
import { APP_NAME } from "../../config/app";

export interface TopKpiBarProps {
  snapshot: OfficeSnapshot;
  onNavigate: (view: ViewId) => void;
  onToggleSleep: () => void;
  onOpenKill: () => void;
}

const PROJECT_STATUS: Record<Project["status"], { label: string; cls: string }> = {
  running: { label: "Çalışıyor", cls: "badge-ok" },
  paused: { label: "Duraklatıldı", cls: "badge-warn" },
  done: { label: "Tamamlandı", cls: "badge-cobalt" },
  error: { label: "Hata", cls: "badge-err" }
};

const NAV_HINT: Record<string, string> = {
  office: "Ofis katına git",
  fleet: "Kota ve filo görünümüne git",
  board: "Görev ve diff görünümüne git",
  skills: "Yetenekler ve evrim görünümüne git"
};

function KpiButton(props: {
  label: string;
  value: ReactNode;
  target: ViewId;
  onNavigate: (view: ViewId) => void;
}) {
  return (
    <button
      type="button"
      className="kpi"
      onClick={() => props.onNavigate(props.target)}
      title={NAV_HINT[props.target] ?? "İlgili görünüme git"}
    >
      <span className="kpi-label">{props.label}</span>
      <span className="kpi-value mono tabular">{props.value}</span>
    </button>
  );
}

export function TopKpiBar(props: TopKpiBarProps) {
  const { snapshot, onNavigate, onToggleSleep, onOpenKill } = props;

  const activeProject =
    snapshot.projects.find((project) => project.id === snapshot.activeProjectId) ??
    snapshot.projects[0] ??
    null;
  const projectStatus = activeProject ? PROJECT_STATUS[activeProject.status] : null;
  const master = snapshot.engines.find((engine) => engine.isMaster) ?? null;

  const liveWorktrees = new Set(
    snapshot.engines
      .filter(
        (engine) =>
          engine.enabled &&
          engine.worktree &&
          engine.status !== "idle" &&
          engine.status !== "paused"
      )
      .map((engine) => engine.worktree)
  ).size;
  const parallelCount = liveWorktrees || snapshot.kpis.parallel;

  const sleepOn = snapshot.settings.sleepPrevention;
  const masterValue: ReactNode = master
    ? `${master.name} ${master.score.total}`
    : snapshot.kpis.master;

  return (
    <header className="topbar">
      <div className="topbar-brand">
        <span className="brand-mark" aria-hidden="true">
          {APP_NAME.slice(0, 1)}
        </span>
        <span className="brand-name">{APP_NAME}</span>
        {activeProject && (
          <span
            className="small secondary"
            title={activeProject.path}
            style={{
              maxWidth: 150,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap"
            }}
          >
            {activeProject.name}
          </span>
        )}
        {projectStatus && (
          <span className={`badge ${projectStatus.cls}`}>
            <span
              className={
                projectStatus.cls === "badge-ok"
                  ? "dot dot-ok"
                  : projectStatus.cls === "badge-warn"
                    ? "dot dot-warn"
                    : projectStatus.cls === "badge-err"
                      ? "dot dot-err"
                      : "dot dot-run"
              }
              aria-hidden="true"
            />
            {projectStatus.label}
          </span>
        )}
      </div>

      <div className="kpi-strip" role="group" aria-label="Ofis göstergeleri">
        <KpiButton
          label="Başmimar"
          value={masterValue}
          target="office"
          onNavigate={onNavigate}
        />
        <KpiButton
          label="Kota (5s)"
          value={
            <>
              %{snapshot.kpis.fivePct}{" "}
              <span className="tiny muted">{snapshot.kpis.fiveReset}</span>
            </>
          }
          target="fleet"
          onNavigate={onNavigate}
        />
        <KpiButton
          label="Paralel iş"
          value={`${parallelCount} alan`}
          target="office"
          onNavigate={onNavigate}
        />
        <KpiButton
          label="Kalite kapısı"
          value={snapshot.kpis.quality}
          target="board"
          onNavigate={onNavigate}
        />
        <KpiButton
          label="Öz-evrim"
          value={snapshot.kpis.evolution}
          target="skills"
          onNavigate={onNavigate}
        />
      </div>

      <div className="topbar-actions">
        <button
          type="button"
          className={sleepOn ? "chip chip-btn chip-on" : "chip chip-btn"}
          onClick={onToggleSleep}
          aria-pressed={sleepOn}
          title={sleepOn ? "Uyku engellemeyi kapat" : "Uyku engellemeyi aç"}
        >
          <span className={sleepOn ? "dot dot-ok" : "dot"} aria-hidden="true" />
          {sleepOn ? "Uyku engelleme açık" : "Uyku engelleme kapalı"}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-danger"
          onClick={onOpenKill}
          title="Onay penceresini açar, motorları doğrudan durdurmaz"
        >
          Acil durdur
        </button>
      </div>
    </header>
  );
}
