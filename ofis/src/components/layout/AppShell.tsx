import { useEffect } from "react";
import type { AppShellProps } from "../../api/types";
import { StationDrawer } from "./StationDrawer";
import { Sidebar } from "./Sidebar";
import { TopKpiBar } from "./TopKpiBar";

export function AppShell({
  snapshot,
  activeView,
  children,
  onNavigate,
  onSelectProject,
  onTogglePriority,
  onCreateProject,
  onAdoptProject,
  onOpenSettings,
  onOpenChat,
  onOpenKill,
  onToggleTheme,
  onToggleSleep,
  selectedEngine,
  onSelectEngine,
  onPauseEngine,
  onResumeEngine,
  onHandoffTask,
  onLeaveNote,
}: AppShellProps) {
  const closeDrawer = () => onSelectEngine(null);

  useEffect(() => {
    if (selectedEngine === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onSelectEngine(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedEngine, onSelectEngine]);

  return (
    <div className="app-shell">
      <TopKpiBar
        snapshot={snapshot}
        onNavigate={onNavigate}
        onToggleSleep={onToggleSleep}
        onOpenKill={onOpenKill}
      />

      <Sidebar
        snapshot={snapshot}
        activeView={activeView}
        onNavigate={onNavigate}
        onSelectProject={onSelectProject}
        onTogglePriority={onTogglePriority}
        onCreateProject={onCreateProject}
        onAdoptProject={onAdoptProject}
        onOpenSettings={onOpenSettings}
        onOpenChat={onOpenChat}
        onToggleTheme={onToggleTheme}
      />

      <main className="main">{children}</main>

      {selectedEngine !== null ? (
        <>
          <div className="drawer-backdrop" onClick={closeDrawer} aria-hidden="true" />
          <StationDrawer
            snapshot={snapshot}
            engineId={selectedEngine}
            tasks={snapshot.tasks}
            onPauseEngine={onPauseEngine}
            onResumeEngine={onResumeEngine}
            onHandoffTask={onHandoffTask}
            onLeaveNote={onLeaveNote}
            onClose={closeDrawer}
          />
        </>
      ) : null}
    </div>
  );
}
