import { useState } from "react";
import { MessageSquare, Pause, Play, Settings2 } from "lucide-react";
import { client } from "../api/client";
import type { Attachment, Project, ViewProps } from "../api/types";
import { OfficeFloor } from "../components/office/OfficeFloor";
import { ChatPanel } from "../components/chat/ChatPanel";
import { ProjectSettings } from "../components/settings/ProjectSettings";

const chipClass: Record<Project["phase"], string> = {
  running: "phase-chip",
  waiting: "phase-chip is-waiting",
  paused: "phase-chip is-muted",
  done: "phase-chip is-done",
};

const phaseLabel: Record<Project["phase"], string> = {
  running: "Çalışıyor",
  waiting: "Senden bir şey bekliyor",
  paused: "Duraklatıldı",
  done: "Tamamlandı",
};

export function WorkspaceView({ state, onState, toast, chatOpen, toggleChat }: ViewProps) {
  const [sending, setSending] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(
    () => new URLSearchParams(window.location.search).get("open") === "settings",
  );

  const project = state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];

  const send = (text: string, attachments: Attachment[]) => {
    setSending(true);
    void client
      .sendMessage(project.id, text, attachments)
      .then(onState)
      .finally(() => setSending(false));
  };

  const togglePause = () => {
    const next = project.phase === "paused" ? "resume" : "pause";
    void client.setProjectPhase(project.id, next).then((fresh) => {
      onState(fresh);
      toast(next === "pause" ? "Proje duraklatıldı." : "Proje sürdürüldü.");
    });
  };

  return (
    <main className="workspace">
      <header className="topbar">
        <div className="topbar-main">
          <div>
            <h1 className="project-title">{project.name}</h1>
            <div className="project-path">{project.path}</div>
          </div>
          <span className={chipClass[project.phase]}>{phaseLabel[project.phase]}</span>
        </div>

        <div className="topbar-actions">
          <div className="progress" aria-hidden="true">
            <span className="progress-fill" style={{ width: `${project.progress}%` }} />
          </div>
          <span className="progress-label">%{project.progress}</span>

          {project.phase !== "done" ? (
            <>
              <button
                className={`icon-btn${chatOpen ? " is-on" : ""}`}
                onClick={toggleChat}
                title="Başmimar sohbeti"
                aria-label="Başmimar sohbeti"
              >
                <MessageSquare size={16} strokeWidth={1.8} />
              </button>
              <button
                className="icon-btn"
                onClick={togglePause}
                title={project.phase === "paused" ? "Sürdür" : "Duraklat"}
                aria-label={project.phase === "paused" ? "Sürdür" : "Duraklat"}
              >
                {project.phase === "paused" ? (
                  <Play size={16} strokeWidth={1.8} />
                ) : (
                  <Pause size={16} strokeWidth={1.8} />
                )}
              </button>
            </>
          ) : null}

          <button
            className="icon-btn"
            onClick={() => setSettingsOpen(true)}
            title="Proje ayarları"
            aria-label="Proje ayarları"
          >
            <Settings2 size={16} strokeWidth={1.8} />
          </button>
        </div>
      </header>

      {project.phase === "done" ? (
        <div className="stage is-done">
          <ChatPanel project={project} onSend={send} busy={sending} wide />
        </div>
      ) : (
        <div className={`stage${chatOpen ? "" : " is-chat-closed"}`}>
          <OfficeFloor project={project} />
          {chatOpen ? (
            <ChatPanel project={project} onSend={send} busy={sending} onClose={toggleChat} />
          ) : null}
        </div>
      )}

      {settingsOpen ? (
        <ProjectSettings
          project={project}
          engines={state.engines}
          onClose={() => setSettingsOpen(false)}
          onChange={(patch) => {
            void client.updateSettings(project.id, patch).then(onState);
          }}
        />
      ) : null}
    </main>
  );
}
