import { useEffect, useState } from "react";
import { client } from "./api/client";
import type { EngineId, OfficeSnapshot, Settings, Toast, ViewId } from "./api/types";
import { APP_NAME } from "./config/app";
import { viewById } from "./config/viewsRegistry";
import { AppShell } from "./components/layout/AppShell";
import { StateGate } from "./components/common/StateGate";
import { ToastHost } from "./components/common/ToastHost";
import { OnboardingModal } from "./components/modals/OnboardingModal";
import { KillSwitchModal } from "./components/modals/KillSwitchModal";
import { SettingsModal } from "./components/modals/SettingsModal";
import { GeneralChatDrawer } from "./components/modals/GeneralChatDrawer";

export default function App() {
  const [snapshot, setSnapshot] = useState<OfficeSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewId>("office");
  const [selectedEngine, setSelectedEngine] = useState<EngineId | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [killOpen, setKillOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [interviewMode, setInterviewMode] = useState<"new" | "adopt">("new");
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = (kind: Toast["kind"], text: string) => {
    const id = `t-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setToasts((all) => [...all, { id, kind, text }]);
    window.setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), 4200);
  };

  const refresh = async () => {
    try {
      setError(null);
      setSnapshot(await client.getSnapshot());
    } catch (e) {
      setError(String((e as Error)?.message || e));
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (snapshot) document.documentElement.dataset.theme = snapshot.settings.theme;
  }, [snapshot]);

  useEffect(() => {
    if (snapshot && !snapshot.onboarding.done) setOnboardingOpen(true);
  }, [snapshot]);

  const apply = async (p: Promise<OfficeSnapshot>) => {
    try {
      setSnapshot(await p);
    } catch (e) {
      toast("error", String((e as Error)?.message || e));
    }
  };

  const toggleTheme = () => {
    if (!snapshot) return;
    const theme = snapshot.settings.theme === "dark" ? "light" : "dark";
    setSnapshot({ ...snapshot, settings: { ...snapshot.settings, theme } });
    void client.updateSettings({ theme }).then(setSnapshot).catch(() => toast("error", "Tema değiştirilemedi"));
  };

  const toggleSleep = () => {
    if (!snapshot) return;
    const sleepPrevention = !snapshot.settings.sleepPrevention;
    setSnapshot({ ...snapshot, settings: { ...snapshot.settings, sleepPrevention } });
    void client.updateSettings({ sleepPrevention }).then(setSnapshot).catch(() => toast("error", "Uyku ayarı değiştirilemedi"));
  };

  if (error) {
    return (
      <div className="view">
        <StateGate error={error} onRetry={() => void refresh()}>
          <div />
        </StateGate>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="view">
        <StateGate loading>
          <div />
        </StateGate>
      </div>
    );
  }

  const Current = viewById(view).component;

  return (
    <>
      <AppShell
        snapshot={snapshot}
        activeView={view}
        onNavigate={setView}
        onSelectProject={(id) => void apply(client.selectProject(id))}
        onTogglePriority={(id) => void apply(client.togglePriorityProject(id))}
        onCreateProject={() => { setInterviewMode("new"); setView("interview"); }}
        onAdoptProject={() => { setInterviewMode("adopt"); setView("interview"); }}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenChat={() => setChatOpen(true)}
        onOpenKill={() => setKillOpen(true)}
        onToggleTheme={toggleTheme}
        onToggleSleep={toggleSleep}
        selectedEngine={selectedEngine}
        onSelectEngine={setSelectedEngine}
        onPauseEngine={(id) => void apply(client.pauseEngine(id))}
        onResumeEngine={(id) => void apply(client.resumeEngine(id))}
        onHandoffTask={(taskId, target) => void apply(client.handoffTask(taskId, target))}
        onLeaveNote={(projectId, note) => void apply(client.leaveDeskNote(projectId, note))}
      >
        <Current
          snapshot={snapshot}
          onSnapshot={setSnapshot}
          navigate={setView}
          toast={toast}
          openEngine={setSelectedEngine}
          interviewMode={interviewMode}
        />
      </AppShell>

      <OnboardingModal
        open={onboardingOpen}
        snapshot={snapshot}
        onClose={() => setOnboardingOpen(false)}
        onRescan={() => void apply(client.rescanCliEngines())}
        onFinish={() => { void apply(client.completeOnboarding()); setOnboardingOpen(false); }}
      />
      <KillSwitchModal
        open={killOpen}
        onClose={() => setKillOpen(false)}
        onConfirm={() => {
          void client.triggerKillSwitch().then(() => {
            toast("warn", "Acil durdurma istendi. Başmimar güvenli noktada duracak.");
            setKillOpen(false);
          }).catch(() => toast("error", "Durdurma isteği iletilemedi"));
        }}
      />
      <SettingsModal
        open={settingsOpen}
        settings={snapshot.settings}
        onClose={() => setSettingsOpen(false)}
        onSave={(patch: Partial<Settings>) => { void apply(client.updateSettings(patch)); setSettingsOpen(false); }}
      />
      <GeneralChatDrawer
        open={chatOpen}
        rules={snapshot.rules}
        onClose={() => setChatOpen(false)}
        onSend={(text) => { void apply(client.sendGeneralOfficeRule(text)); toast("success", "Kural kaydedildi"); }}
      />
      <ToastHost toasts={toasts} onDismiss={(id) => setToasts((all) => all.filter((t) => t.id !== id))} />
    </>
  );
}
