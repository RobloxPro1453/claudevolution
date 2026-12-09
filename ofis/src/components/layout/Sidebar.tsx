import type { CSSProperties } from "react";
import type { AppShellProps, Project } from "../../api/types";
import { VIEWS } from "../../config/viewsRegistry";

type SidebarProps = Pick<
  AppShellProps,
  | "snapshot"
  | "activeView"
  | "onNavigate"
  | "onSelectProject"
  | "onTogglePriority"
  | "onCreateProject"
  | "onAdoptProject"
  | "onOpenSettings"
  | "onOpenChat"
  | "onToggleTheme"
>;

const projectButtonStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  flex: 1,
  minWidth: 0,
  padding: "7px 8px",
  border: 0,
  borderRadius: 6,
  background: "transparent",
  color: "inherit",
  textAlign: "left",
  fontSize: 12,
};

const starButtonStyle: CSSProperties = {
  display: "grid",
  placeItems: "center",
  width: 26,
  height: 26,
  minWidth: 26,
  minHeight: 26,
  padding: 0,
  border: 0,
  borderRadius: 6,
  background: "transparent",
  color: "var(--ink-muted)",
};

const dotOf = (status: Project["status"]): string => {
  switch (status) {
    case "running":
      return "dot dot-ok";
    case "paused":
      return "dot dot-warn";
    case "error":
      return "dot dot-err";
    default:
      return "dot";
  }
};

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    >
      <path d="M12 3.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7z" />
    </svg>
  );
}

export function Sidebar({
  snapshot,
  activeView,
  onNavigate,
  onSelectProject,
  onTogglePriority,
  onCreateProject,
  onAdoptProject,
  onOpenSettings,
  onOpenChat,
  onToggleTheme,
}: SidebarProps) {
  return (
    <aside className="sidebar" aria-label="Gezinme">
      <div className="sidebar-section">
        <div className="sidebar-title">
          <span>Projeler</span>
          <span className="mono tiny muted">{snapshot.projects.length}</span>
        </div>

        {snapshot.projects.length === 0 ? (
          <p className="tiny muted">Henüz proje yok. Yeni proje ile başla.</p>
        ) : (
          <div className="sidebar-list">
            {snapshot.projects.map((project) => {
              const isActive = project.id === snapshot.activeProjectId;
              return (
                <div key={project.id} className={`sidebar-item${isActive ? " active" : ""}`} style={{ padding: 0 }}>
                  <button
                    type="button"
                    className="grow"
                    style={projectButtonStyle}
                    title={project.path}
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => onSelectProject(project.id)}
                  >
                    <span className={dotOf(project.status)} aria-hidden="true" />
                    <span className="name">{project.name}</span>
                  </button>
                  <button
                    type="button"
                    style={starButtonStyle}
                    aria-pressed={project.priority}
                    aria-label={project.priority ? `${project.name} önceliğini kaldır` : `${project.name} öncelikli proje yap`}
                    title={project.priority ? "Önceliği kaldır" : "Öncelikli proje yap"}
                    onClick={() => onTogglePriority(project.id)}
                  >
                    <span style={{ color: project.priority ? "var(--status-warn)" : "inherit" }}>
                      <StarIcon filled={project.priority} />
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="grid grid-2" style={{ marginTop: "var(--space-2)" }}>
          <button type="button" className="btn btn-sm" onClick={onCreateProject}>
            Yeni proje
          </button>
          <button type="button" className="btn btn-sm" onClick={onAdoptProject}>
            Klasör devral
          </button>
        </div>
      </div>

      <nav className="sidebar-nav" aria-label="Görünümler">
        {VIEWS.map((view) => {
          const isActive = view.id === activeView;
          return (
            <button
              key={view.id}
              type="button"
              className={`nav-item${isActive ? " active" : ""}`}
              aria-current={isActive ? "page" : undefined}
              title={view.hint}
              onClick={() => onNavigate(view.id)}
            >
              <span className="nav-dot" aria-hidden="true" />
              <span className="grow">{view.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenChat}>
          Ofis sohbeti
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onToggleTheme}>
          {snapshot.settings.theme === "dark" ? "Aydınlık temaya geç" : "Koyu temaya geç"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenSettings}>
          Ayarlar
        </button>
      </div>
    </aside>
  );
}
