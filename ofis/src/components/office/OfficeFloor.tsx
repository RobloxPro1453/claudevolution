import type { Agent, AgentStatus, OfficeFloorProps } from "../../api/types";

const statusLabel: Record<AgentStatus, string> = {
  working: "Çalışıyor",
  thinking: "Düşünüyor",
  waiting: "Bekliyor",
  idle: "Boşta",
};

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toLocaleUpperCase("tr-TR"))
    .join("");
}

function Desk({ agent }: { agent: Agent }) {
  return (
    <article
      className={`desk${agent.lead ? " is-architect" : ""} tone-${agent.tone}`}
      style={{ left: `${agent.x}%`, top: `${agent.y}%` }}
      aria-label={`${agent.name}, ${agent.role}`}
    >
      <div className="desk-top">
        <span className="desk-avatar" aria-hidden="true">
          {initials(agent.name)}
        </span>
        <div>
          <div className="desk-name">{agent.name}</div>
          <div className="desk-role">{agent.lead ? "Başmimar" : agent.role}</div>
        </div>
      </div>
      <div className="desk-status">
        <span className={`status-dot is-${agent.status}`} />
        {statusLabel[agent.status]}
      </div>
      <div className="desk-task">{agent.task}</div>
      <div className="desk-bar">
        <span className="desk-bar-fill" style={{ width: `${agent.progress}%` }} />
      </div>
    </article>
  );
}

export function OfficeFloor({ project }: OfficeFloorProps) {
  const workingCount = project.agents.filter((agent) => agent.status === "working").length;
  const note =
    project.phase === "waiting"
      ? "Mirza senden bir cevap bekliyor."
      : `${workingCount} ajan çalışıyor · ${project.days} gün`;
  const events = project.events.slice(0, 3);

  return (
    <section className="office">
      <div className="office-head">
        <span className="office-title">Ofis</span>
        <span className="office-note">{note}</span>
      </div>

      <div className="desks">
        {project.agents.map((agent) => (
          <Desk key={agent.id} agent={agent} />
        ))}
      </div>

      {events.length > 0 ? (
        <div className="office-log">
          {events.map((event) => (
            <div
              className={`log-row${event.tone === "warn" ? " is-warn" : ""}`}
              key={event.id}
            >
              <span className="log-time num">{event.at}</span>
              <span>{event.text}</span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
