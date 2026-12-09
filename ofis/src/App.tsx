import { useEffect, useState } from "react";
import { client } from "./api/client";
import type { Snapshot, Toast, ViewId } from "./api/types";
import { AppShell } from "./components/layout/AppShell";
import { ToastHost } from "./components/common/ToastHost";
import { Sheet } from "./components/common/Sheet";
import { viewById } from "./config/viewsRegistry";

const VIEW_IDS: ViewId[] = ["today", "brief", "task", "fleet", "settings"];

function initialView(): ViewId {
  const requested = new URLSearchParams(window.location.search).get("v");
  return requested && VIEW_IDS.includes(requested as ViewId) ? (requested as ViewId) : "today";
}

export default function App() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewId>(initialView);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = (text: string, undo = false) => {
    const id = `t-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setToasts((all) => [...all, { id, text, undo }]);
    window.setTimeout(
      () => setToasts((all) => all.filter((t) => t.id !== id)),
      undo ? 8000 : 4200,
    );
  };

  const load = async () => {
    try {
      setError(null);
      const next = await client.getSnapshot();
      setSnapshot(next);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const apply = async (promise: Promise<Snapshot>) => {
    try {
      setSnapshot(await promise);
    } catch (e) {
      toast(String((e as Error)?.message ?? e));
    }
  };

  if (error) {
    return (
      <div className="page">
        <Sheet index="00" kicker="Hata">
          <h1 className="page-title">Ofis açılamadı.</h1>
          <p className="page-lede">{error}</p>
          <div className="btn-row" style={{ marginTop: 24 }}>
            <button className="btn btn--primary" onClick={() => void load()}>
              Yeniden dene
            </button>
          </div>
        </Sheet>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="page">
        <Sheet index="00" kicker="Yükleniyor">
          <h1 className="page-title">Ofis hazırlanıyor.</h1>
          <p className="page-lede">Projeler, motorlar ve bekleyen kararlar okunuyor.</p>
        </Sheet>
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
      >
        <Current
          snapshot={snapshot}
          onSnapshot={setSnapshot}
          navigate={setView}
          toast={toast}
        />
      </AppShell>

      <ToastHost
        toasts={toasts}
        onDismiss={(id) => setToasts((all) => all.filter((t) => t.id !== id))}
        onUndo={() => void apply(client.undoSen())}
      />
    </>
  );
}
