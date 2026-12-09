import type { ReactNode } from "react";

export type ProjectPhase = "running" | "waiting" | "paused" | "done";

export type AgentStatus = "working" | "thinking" | "waiting" | "idle";

export type AgentTone = "violet" | "cyan" | "green" | "amber" | "pink";

export type EngineId = "claude" | "codex" | "antigravity" | "opencode";

export type Autonomy = "sor" | "otomatik" | "serbest";

export interface Agent {
  id: string;
  name: string;
  role: string;
  engine: string;
  status: AgentStatus;
  task: string;
  progress: number;
  tone: AgentTone;
  /** Ofis katındaki masa konumu, yüzde. */
  x: number;
  y: number;
  /** Başmimar. */
  lead?: boolean;
}

export interface Attachment {
  id: string;
  name: string;
  kind: "image" | "file";
}

export interface ChatMessage {
  id: string;
  from: "user" | "architect";
  text: string;
  at: string;
  attachments?: Attachment[];
}

export interface ProjectSettings {
  autonomy: Autonomy;
  engine: EngineId;
  quotaPolicy: "wait" | "api";
  notifyDone: boolean;
  notifyBlocked: boolean;
  keepAwake: boolean;
}

export interface ProjectEvent {
  id: string;
  at: string;
  text: string;
  tone: "ok" | "info" | "warn";
}

export interface Project {
  id: string;
  name: string;
  path: string;
  phase: ProjectPhase;
  progress: number;
  days: number;
  agents: Agent[];
  chat: ChatMessage[];
  settings: ProjectSettings;
  events: ProjectEvent[];
}

export interface Engine {
  id: EngineId;
  name: string;
  vendor: string;
}

export interface Quota {
  five: number;
  week: number;
  spendToday: number;
  dailyCap: number;
}

export interface State {
  user: { name: string; initials: string };
  projects: Project[];
  activeProjectId: string;
  engines: Engine[];
  quota: Quota;
}

export interface NewProjectInput {
  name: string;
  path: string;
  answers: Record<string, string>;
  note?: string;
}

export interface Toast {
  id: string;
  text: string;
  undo?: boolean;
}

export interface OfficeApi {
  getState(): Promise<State>;
  selectProject(id: string): Promise<State>;
  createProject(input: NewProjectInput): Promise<State>;
  sendMessage(projectId: string, text: string, attachments?: Attachment[]): Promise<State>;
  setProjectPhase(projectId: string, phase: "pause" | "resume"): Promise<State>;
  updateSettings(projectId: string, patch: Partial<ProjectSettings>): Promise<State>;
}

export interface ViewProps {
  state: State;
  onState: (s: State) => void;
  toast: (text: string) => void;
  toggleChat: () => void;
  chatOpen: boolean;
}

export interface ChatPanelProps {
  project: Project;
  onSend: (text: string, attachments: Attachment[]) => void;
  busy?: boolean;
  wide?: boolean;
  onClose?: () => void;
}

export interface OfficeFloorProps {
  project: Project;
}

export interface NewProjectWizardProps {
  engines: Engine[];
  onClose: () => void;
  onCreate: (input: NewProjectInput) => Promise<void>;
}

export interface ProjectSettingsProps {
  project: Project;
  engines: Engine[];
  onClose: () => void;
  onChange: (patch: Partial<ProjectSettings>) => void;
}

export interface StateGateProps {
  loading?: boolean;
  error?: string | null;
  children: ReactNode;
}
