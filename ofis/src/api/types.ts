import type { ReactNode } from "react";

export type EngineId = "claude" | "antigravity" | "codex" | "opencode";
export type EngineFamily = "claude" | "gpt" | "other";
export type ViewId = "office" | "interview" | "board" | "fleet" | "skills";
export type EngineStatus = "coding" | "reviewing" | "waiting_quota" | "handoff" | "idle" | "paused";
export type TaskStatus = "queued" | "running" | "review" | "done" | "skipped";
export type Complexity = "basit" | "orta" | "karmasik";
export type Theme = "dark" | "light";

export interface EngineScore {
  total: number;
  intelligence: number;
  efficiency: number;
  quota: number;
  warmContext: number;
}

export interface EngineQuota {
  five: number;
  week: number;
  fiveResetsAt: string;
  weekResetsAt: string;
}

export interface Engine {
  id: EngineId;
  name: string;
  family: EngineFamily;
  auth: "subscription" | "api";
  status: EngineStatus;
  enabled: boolean;
  isMaster: boolean;
  task?: string;
  worktree?: string;
  score: EngineScore;
  quota: EngineQuota;
}

export interface Project {
  id: string;
  name: string;
  path: string;
  status: "running" | "paused" | "done" | "error";
  priority: boolean;
  engineIds: EngineId[];
}

export interface ReviewComment {
  id: string;
  taskId: string;
  file: string;
  line: number;
  text: string;
  createdAt: string;
}

export interface DiffLine {
  type: "add" | "del" | "ctx";
  no: number;
  text: string;
}

export interface DiffHunk {
  header: string;
  lines: DiffLine[];
}

export interface DiffFile {
  path: string;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  status: TaskStatus;
  engineId?: EngineId;
  worktree?: string;
  files: string[];
  progress: number;
  blocked?: boolean;
  diff?: DiffFile[];
  reviewComments: ReviewComment[];
}

export interface Skill {
  id: string;
  name: string;
  category: string;
  description: string;
  score: number;
  triggers: string[];
}

export interface EvolutionRound {
  id: string;
  at: string;
  title: string;
  note: string;
  delta: { tokens: number; speed: number; firstTry: number; bench: boolean };
}

export interface ArchiveEntry {
  id: string;
  at: string;
  kind: "setting" | "doc" | "evolution";
  title: string;
  note: string;
}

export interface GeneralRule {
  id: string;
  text: string;
  at: string;
}

export interface Settings {
  theme: Theme;
  autoStart: boolean;
  sleepPrevention: boolean;
  quotaPolicy: "wait" | "api";
  stuckPolicy: "skip" | "freeze";
  notifications: boolean;
}

export interface KpiSummary {
  master: string;
  fivePct: number;
  fiveReset: string;
  parallel: number;
  quality: string;
  evolution: string;
}

export interface OnboardingEngine {
  id: EngineId;
  name: string;
  installed: boolean;
}

export interface OnboardingState {
  done: boolean;
  engines: OnboardingEngine[];
}

export interface OfficeSnapshot {
  appName: string;
  projects: Project[];
  activeProjectId: string;
  engines: Engine[];
  kpis: KpiSummary;
  tasks: Task[];
  skills: Skill[];
  evolution: EvolutionRound[];
  archive: ArchiveEntry[];
  rules: GeneralRule[];
  settings: Settings;
  onboarding: OnboardingState;
}

export interface InterviewMessage {
  role: "system" | "user";
  text: string;
  at: string;
}

export interface InterviewQuestion {
  id: string;
  text: string;
  options: string[];
  answer?: string;
}

export interface ImplicitNeed {
  id: string;
  text: string;
  confidence: number;
  selected: boolean;
}

export interface InterviewState {
  projectId: string;
  mode: "new" | "adopt";
  complexity: Complexity;
  messages: InterviewMessage[];
  questions: InterviewQuestion[];
  needs: ImplicitNeed[];
  scope: { v1: string[]; v2: string[] };
  locked: boolean;
  specHash?: string;
}

export interface BriefCheck {
  id: string;
  label: string;
  passed: boolean;
}

export interface Brief {
  projectId: string;
  lines: string[];
  checks: BriefCheck[];
  screenshots: string[];
  appReady: boolean;
}

export interface KillSwitchState {
  active: boolean;
  reason?: string;
}

export interface Toast {
  id: string;
  kind: "info" | "success" | "warn" | "error";
  text: string;
  action?: string;
}

export interface RunAppResult {
  ok: boolean;
  message: string;
}

export interface OfficeApi {
  getSnapshot(): Promise<OfficeSnapshot>;
  selectProject(id: string): Promise<OfficeSnapshot>;
  togglePriorityProject(id: string): Promise<OfficeSnapshot>;
  createOrAdoptProject(payload: { mode: "new" | "adopt"; name: string; path?: string }): Promise<OfficeSnapshot>;
  sendInterviewMessage(projectId: string, text: string, attachments?: string[]): Promise<InterviewState>;
  getInterview(projectId: string): Promise<InterviewState>;
  lockSpecAndStart(projectId: string): Promise<OfficeSnapshot>;
  getBrief(projectId: string): Promise<Brief>;
  pauseEngine(engineId: EngineId): Promise<OfficeSnapshot>;
  resumeEngine(engineId: EngineId): Promise<OfficeSnapshot>;
  handoffTask(taskId: string, targetEngineId: EngineId): Promise<OfficeSnapshot>;
  leaveDeskNote(projectId: string, note: string): Promise<OfficeSnapshot>;
  submitInlineReviews(taskId: string, comments: ReviewComment[]): Promise<OfficeSnapshot>;
  updateEngineConfig(engineId: EngineId, patch: Partial<Engine>): Promise<OfficeSnapshot>;
  updateSettings(patch: Partial<Settings>): Promise<OfficeSnapshot>;
  sendGeneralOfficeRule(text: string): Promise<OfficeSnapshot>;
  addSkillPackage(meta: { name: string; category: string }): Promise<OfficeSnapshot>;
  rollbackArchiveEntry(entryId: string): Promise<OfficeSnapshot>;
  triggerKillSwitch(): Promise<KillSwitchState>;
  runGeneratedApp(projectId: string): Promise<RunAppResult>;
  rescanCliEngines(): Promise<OfficeSnapshot>;
  completeOnboarding(): Promise<OfficeSnapshot>;
}

export interface ViewProps {
  snapshot: OfficeSnapshot;
  onSnapshot: (s: OfficeSnapshot) => void;
  navigate: (v: ViewId) => void;
  toast: (kind: Toast["kind"], text: string) => void;
  openEngine: (id: EngineId) => void;
  interviewMode?: "new" | "adopt";
}

export interface AppShellProps {
  snapshot: OfficeSnapshot;
  activeView: ViewId;
  children: ReactNode;
  onNavigate: (v: ViewId) => void;
  onSelectProject: (id: string) => void;
  onTogglePriority: (id: string) => void;
  onCreateProject: () => void;
  onAdoptProject: () => void;
  onOpenSettings: () => void;
  onOpenChat: () => void;
  onOpenKill: () => void;
  onToggleTheme: () => void;
  onToggleSleep: () => void;
  selectedEngine: EngineId | null;
  onSelectEngine: (id: EngineId | null) => void;
  onPauseEngine: (id: EngineId) => void;
  onResumeEngine: (id: EngineId) => void;
  onHandoffTask: (taskId: string, target: EngineId) => void;
  onLeaveNote: (projectId: string, note: string) => void;
}

export interface OnboardingModalProps {
  open: boolean;
  snapshot: OfficeSnapshot;
  onClose: () => void;
  onRescan: () => void;
  onFinish: () => void;
}

export interface KillSwitchModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export interface SettingsModalProps {
  open: boolean;
  settings: Settings;
  onClose: () => void;
  onSave: (patch: Partial<Settings>) => void;
}

export interface GeneralChatDrawerProps {
  open: boolean;
  rules: GeneralRule[];
  onClose: () => void;
  onSend: (text: string) => void;
}

export interface StateGateProps {
  loading?: boolean;
  error?: string | null;
  empty?: boolean;
  emptyText?: string;
  onRetry?: () => void;
  children: ReactNode;
}

export interface ToastHostProps {
  toasts: Toast[];
  onDismiss: (id: string) => void;
}
