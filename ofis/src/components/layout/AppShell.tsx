import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Snapshot, ViewId } from "../../api/types";
import { VIEWS } from "../../config/viewsRegistry";

interface AppShellProps {
  snapshot: Snapshot;
  activeView: ViewId;
  onNavigate: (v: ViewId) => void;
  onSelectProject: (id: string) => void;
  children: ReactNode;
}

export function AppShell({
  snapshot,
  activeView,
  onNavigate,
  onSelectProject,
  children,
}: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const switchRef = useRef<HTMLDivElement>(null);

  const activeProject =
    snapshot.projects.find((p) => p.id === snapshot.activeProjectId) ?? snapshot.projects[0];
  const reviewCount = snapshot.tasks.filter((t) => t.status === "review").length;
  const working = snapshot.engines.filter((e) => e.status === "working").length;

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: MouseEvent) => {
      if (!switchRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <div className="shell">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true" />
        <span className="brand-name">{snapshot.appName}</span>
      </div>

      <header className="header">
        <div className="project-switch" ref={switchRef}>
          <button
            className="project-button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            <span className="project-name">{activeProject?.name}</span>
            <span className="project-path">{activeProject?.path}</span>
          </button>

          {menuOpen ? (
            <ul className="project-menu" role="menu">
              {snapshot.projects.map((project) => (
                <li key={project.id} role="none">
                  <button
                    role="menuitem"
                    onClick={() => {
                      onSelectProject(project.id);
                      setMenuOpen(false);
                    }}
                  >
                    <span>
                      {project.name}
                      {project.id === snapshot.activeProjectId ? (
                        <span className="muted"> · açık</span>
                      ) : null}
                    </span>
                    <span className="project-menu-meta">
                      {project.openDecisions > 0
                        ? `${project.openDecisions} karar`
                        : project.phase === "brief"
                          ? "brief"
                          : project.lastActivity}
                    </span>
                  </button>
                </li>
              ))}
              <li role="none">
                <button
                  role="menuitem"
                  className="project-menu-new"
                  onClick={() => {
                    onNavigate("brief");
                    setMenuOpen(false);
                  }}
                >
                  Yeni proje…
                  <span className="project-menu-meta">brief açar</span>
                </button>
              </li>
            </ul>
          ) : null}
        </div>

        <div className="header-meta">
          <div className="quota-mini" title={`Haftalık kota %${snapshot.quota.week}`}>
            <span>5 saat</span>
            <div className="bar">
              <span
                className={`bar-fill${snapshot.quota.five > 80 ? " is-high" : ""}`}
                style={{ width: `${snapshot.quota.five}%` }}
              />
            </div>
            <span className="num">%{snapshot.quota.five}</span>
          </div>
          <span className="meta-date">{snapshot.today}</span>
        </div>
      </header>

      <nav className="rail" aria-label="Bölümler">
        <div className="nav">
          {VIEWS.map((view) => (
            <button
              key={view.id}
              className={`nav-item${activeView === view.id ? " is-active" : ""}`}
              aria-current={activeView === view.id ? "page" : undefined}
              onClick={() => onNavigate(view.id)}
            >
              <span className="nav-num">{view.index}</span>
              <span>
                {view.label}
                {view.id === "today" && reviewCount > 0 ? (
                  <span className="nav-count num">{reviewCount}</span>
                ) : null}
              </span>
            </button>
          ))}
        </div>

        <div className="rail-foot">
          <p className="rail-note">
            {working} motor çalışıyor.
            <br />
            Kota {snapshot.quota.weekReset} sıfırlanır.
          </p>
          <button
            className={`nav-item${activeView === "settings" ? " is-active" : ""}`}
            aria-current={activeView === "settings" ? "page" : undefined}
            onClick={() => onNavigate("settings")}
          >
            <span className="nav-num">05</span>
            <span>Ayarlar</span>
          </button>
        </div>
      </nav>

      <main className="main">{children}</main>
    </div>
  );
}
