import { useEffect, useState } from "react";
import { client } from "./api/client";
import type { State, Toast } from "./api/types";
import { AppShell } from "./components/layout/AppShell";
import { ToastHost } from "./components/common/ToastHost";
import { WorkspaceView } from "./views/WorkspaceView";
import { NewProjectWizard } from "./views/NewProjectView";

export default function App() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(
    () => new URLSearchParams(window.location.search).get("open") === "new",
  );
  const [chatOpen, setChatOpen] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = (text: string) => {
    const id = `t-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setToasts((all) => [...all, { id, text }]);
    window.setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), 4200);
  };

  const load = async () => {
    try {
      setError(null);
      const wanted = new URLSearchParams(window.location.search).get("p");
      const fresh = await client.getState();
      setState(wanted ? await client.selectProject(wanted) : fresh);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (error) {
    return (
      <div className="boot">
        <div className="boot-card">
          <div className="boot-title">Ofis açılamadı</div>
          <div className="boot-text">{error}</div>
          <button className="btn" onClick={() => void load()}>
            Yeniden dene
          </button>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="boot">
        <div className="boot-card">
          <span className="spinner" aria-hidden="true" />
          <div className="boot-title">Ofis hazırlanıyor</div>
          <div className="boot-text">Projeler, ajanlar ve bekleyen kararlar okunuyor.</div>
        </div>
      </div>
    );
  }

  return (
    <>
      <AppShell
        state={state}
        onSelectProject={(id) => {
          void client.selectProject(id).then(setState);
        }}
        onNewProject={() => setWizardOpen(true)}
      >
        <WorkspaceView
          state={state}
          onState={setState}
          toast={toast}
          chatOpen={chatOpen}
          toggleChat={() => setChatOpen((open) => !open)}
        />
      </AppShell>

      {wizardOpen ? (
        <NewProjectWizard
          engines={state.engines}
          onClose={() => setWizardOpen(false)}
          onCreate={async (input) => {
            const fresh = await client.createProject(input);
            setState(fresh);
            setWizardOpen(false);
            toast(`${input.name} başladı; Mirza planı kuruyor.`);
          }}
        />
      ) : null}

      <ToastHost
        toasts={toasts}
        onDismiss={(id) => setToasts((all) => all.filter((t) => t.id !== id))}
      />
    </>
  );
}
