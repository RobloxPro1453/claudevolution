import type { ReactNode } from "react";

/** Dört ana durak + ayarlar. Başka ekran yok. */
export type ViewId = "today" | "brief" | "task" | "fleet" | "settings";

export type EngineId = "claude" | "codex" | "antigravity" | "opencode";

/** Motorun o anki hâli. Renk değil, kelime taşır. */
export type EngineStatus = "working" | "idle" | "paused" | "waiting";

export type ProjectPhase = "brief" | "running" | "paused" | "done";

export type TaskStatus = "queued" | "running" | "review" | "done" | "rejected";

export type Verdict = "approve" | "reject";

export interface Engine {
  id: EngineId;
  name: string;
  vendor: string;
  status: EngineStatus;
  /** Şu an üzerinde çalıştığı görev; boşsa satır sade kalır. */
  taskTitle?: string;
  quotaFive: number;
  quotaWeek: number;
  quotaReset: string;
  spendToday: number;
}

export interface Project {
  id: string;
  name: string;
  path: string;
  phase: ProjectPhase;
  /** Bu projede insan kararı bekleyen iş sayısı. */
  openDecisions: number;
  lastActivity: string;
}

export interface DiffLine {
  kind: "add" | "del" | "context";
  text: string;
}

export interface DiffFile {
  path: string;
  additions: number;
  deletions: number;
  lines: DiffLine[];
}

export interface Check {
  label: string;
  ok: boolean;
}

export interface ReviewComment {
  id: string;
  author: string;
  text: string;
  at: string;
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  status: TaskStatus;
  engineId?: EngineId;
  summary: string;
  files: DiffFile[];
  checks: Check[];
  comments: ReviewComment[];
  requestedAt: string;
}

export interface BriefOption {
  id: string;
  label: string;
  note?: string;
}

export interface BriefQuestion {
  id: string;
  text: string;
  options: BriefOption[];
  answer?: string;
}

export interface ScopeItem {
  id: string;
  label: string;
  note?: string;
  /** İşaretli olan ilk sürüme girer, olmayan sonraya kalır. */
  selected: boolean;
}

export interface BriefState {
  projectId: string;
  /** 1..3; üç adım: kullanım, kapsam, kilit. */
  step: number;
  mode: "new" | "adopt";
  questions: BriefQuestion[];
  scope: ScopeItem[];
  locked: boolean;
}

export interface ActivityEvent {
  id: string;
  at: string;
  text: string;
  projectId: string;
  kind: "done" | "start" | "review" | "note";
}

export interface ArchiveEntry {
  id: string;
  at: string;
  title: string;
  note: string;
}

export interface Quota {
  five: number;
  week: number;
  fiveReset: string;
  weekReset: string;
  spendToday: number;
  dailyCap: number;
}

export interface Settings {
  quotaPolicy: "wait" | "api";
  notifyOnDone: boolean;
  keepAwake: boolean;
}

export interface Snapshot {
  appName: string;
  /** Başlıktaki folio: "Gün 147" ve tarih. */
  folio: number;
  today: string;
  projects: Project[];
  activeProjectId: string;
  engines: Engine[];
  tasks: Task[];
  brief: BriefState | null;
  events: ActivityEvent[];
  quota: Quota;
  settings: Settings;
  archive: ArchiveEntry[];
  /** Açık görev: Bugün ekranından seçilip Görev ekranına taşınır. */
  selectedTaskId?: string;
}

export interface Toast {
  id: string;
  text: string;
  /** Geri alınabilir işlemlerde gösterilir. */
  undo?: boolean;
}

export interface OfficeApi {
  getSnapshot(): Promise<Snapshot>;
  selectProject(id: string): Promise<Snapshot>;
  answerQuestion(questionId: string, optionId: string): Promise<Snapshot>;
  toggleScope(itemId: string): Promise<Snapshot>;
  lockBrief(): Promise<Snapshot>;
  openTask(taskId: string): Promise<Snapshot>;
  reviewTask(taskId: string, verdict: Verdict, comment?: string): Promise<Snapshot>;
  setEngineStatus(engineId: EngineId, status: "pause" | "resume"): Promise<Snapshot>;
  updateSettings(patch: Partial<Settings>): Promise<Snapshot>;
  undoSen(): Promise<Snapshot>;
  startProject(name: string, mode: "new" | "adopt"): Promise<Snapshot>;
}

/** Her görünüm aynı dört şeyi alır; fazlası yok. */
export interface ViewProps {
  snapshot: Snapshot;
  onSnapshot: (s: Snapshot) => void;
  navigate: (v: ViewId) => void;
  toast: (text: string, undo?: boolean) => void;
}

export interface StateGateProps {
  loading?: boolean;
  error?: string | null;
  empty?: boolean;
  children: ReactNode;
}
