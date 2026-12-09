import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import type { State } from "../../api/types";

interface AppShellProps {
  state: State;
  onSelectProject: (id: string) => void;
  onNewProject: () => void;
  children: ReactNode;
}

function phaseWord(phase: State["projects"][number]["phase"]): string {
  if (phase === "running") return "çalışıyor";
  if (phase === "waiting") return "seni bekliyor";
  if (phase === "paused") return "duraklatıldı";
  return "tamamlandı";
}

export function AppShell({ state, onSelectProject, onNewProject, children }: AppShellProps) {
  const { quota } = state;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <div className="brand-name">Ofis</div>
            <div className="brand-sub">akıllı çalışma alanı</div>
          </div>
        </div>

        <div className="side-label">Projeler</div>
        <div className="project-list">
          {state.projects.map((project) => (
            <button
              key={project.id}
              className={`project-card${project.id === state.activeProjectId ? " is-active" : ""}`}
              onClick={() => onSelectProject(project.id)}
            >
              <span className="project-name">
                <span
                  className={`project-dot is-${project.phase === "waiting" ? "waiting" : project.phase === "done" ? "done" : "running"}`}
                  aria-hidden="true"
                />
                {project.name}
              </span>
              <span className="project-meta">
                {project.phase === "done" ? `${project.days} gün` : `%${project.progress}`}
              </span>
              <span className="project-phase">{phaseWord(project.phase)}</span>
              <span className="project-bar">
                <span className="project-bar-fill" style={{ width: `${project.progress}%` }} />
              </span>
            </button>
          ))}
        </div>

        <button className="new-project" onClick={onNewProject}>
          <Plus size={15} strokeWidth={2} />
          Yeni proje
        </button>

        <div className="side-foot">
          <div className="quota">
            <div className="quota-row">
              <span>Kota · 5 saat</span>
              <span className="num">%{quota.five}</span>
            </div>
            <div className="quota-bar">
              <span className="quota-bar-fill" style={{ width: `${quota.five}%` }} />
            </div>
            <div className="quota-row">
              <span className="num">
                Bugün ${quota.spendToday.toFixed(2)} / ${quota.dailyCap.toFixed(2)}
              </span>
              <span className="num">hafta %{quota.week}</span>
            </div>
          </div>
        </div>
      </aside>

      {children}
    </div>
  );
}
