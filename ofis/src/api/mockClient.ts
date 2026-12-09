import { APP_NAME } from "../config/app";
import type {
  ArchiveEntry,
  Brief,
  BriefCheck,
  Complexity,
  DiffFile,
  DiffLine,
  Engine,
  EngineId,
  EvolutionRound,
  GeneralRule,
  ImplicitNeed,
  InterviewMessage,
  InterviewQuestion,
  InterviewState,
  KillSwitchState,
  OfficeApi,
  OfficeSnapshot,
  Project,
  ReviewComment,
  RunAppResult,
  Settings,
  Skill,
  Task,
} from "./types";

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

const clone = <T>(value: T): T => structuredClone(value);

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

let seq = 400;
const nextId = (prefix: string): string => `${prefix}-${++seq}`;

const stamp = (minutes = 0): string => new Date(Date.now() + minutes * 60_000).toISOString();

const truncate = (text: string, max: number): string => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
};

const hashText = (text: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
};

const slugify = (text: string): string => {
  const map: Record<string, string> = {
    ç: "c",
    ğ: "g",
    ı: "i",
    ö: "o",
    ş: "s",
    ü: "u",
  };
  const lower = text.toLocaleLowerCase("tr-TR").replace(/[çğıöşü]/g, (ch) => map[ch] ?? ch);
  const slug = lower.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
  return slug || `proje-${++seq}`;
};

const diffLine = (type: DiffLine["type"], no: number, text: string): DiffLine => ({ type, no, text });

// ---------------------------------------------------------------------------
// Sabit sahte veriler
// ---------------------------------------------------------------------------

const initialSettings: Settings = {
  theme: "dark",
  autoStart: true,
  sleepPrevention: false,
  quotaPolicy: "wait",
  stuckPolicy: "skip",
  notifications: true,
};

const previousSettings: Settings = {
  theme: "light",
  autoStart: true,
  sleepPrevention: false,
  quotaPolicy: "api",
  stuckPolicy: "freeze",
  notifications: false,
};

const previousRules: GeneralRule[] = [
  { id: "rule-old-1", text: "Her görev bitiminde kısa bir özet yazılsın.", at: stamp(-4 * 24 * 60) },
  { id: "rule-old-2", text: "Arşivden hiçbir kayıt silinmez; geri alma yeni kayıt açar.", at: stamp(-3 * 24 * 60) },
];

const previousEvolution: EvolutionRound[] = [
  {
    id: "evo-old-1",
    at: stamp(-6 * 24 * 60),
    title: "İlk verim taraması",
    note: "Aynı iş için ortalama token 18 binden 15 bine indi.",
    delta: { tokens: -12, speed: 4, firstTry: 2, bench: true },
  },
  {
    id: "evo-old-2",
    at: stamp(-4 * 24 * 60),
    title: "Diff inceleme hızlandı",
    note: "Yorumları tek blokta toplama ilk deneme başarısını artırdı.",
    delta: { tokens: -6, speed: 9, firstTry: 5, bench: true },
  },
];

const invoiceDiff: DiffFile[] = [
  {
    path: "src/billing/InvoiceTable.tsx",
    additions: 12,
    deletions: 5,
    hunks: [
      {
        header: "@@ -18,9 +18,12 @@ export function InvoiceTable",
        lines: [
          diffLine("ctx", 18, "  const rows = useMemo(() => sortRows(invoices), [invoices]);"),
          diffLine("del", 19, '  return <table className="w-full text-sm">'),
          diffLine("add", 19, "  return ("),
          diffLine("add", 20, '    <table className="table-fixed w-full text-sm tabular-nums">'),
          diffLine("ctx", 21, "      <thead>"),
          diffLine("ctx", 22, "        <tr>"),
          diffLine("del", 23, "          <th>Tutar</th>"),
          diffLine("add", 23, '          <th className="w-28 text-right">Tutar</th>'),
          diffLine("add", 24, '          <th className="w-36 text-right">Vade</th>'),
          diffLine("ctx", 25, "        </tr>"),
          diffLine("ctx", 26, "      </thead>"),
          diffLine("ctx", 27, "      <tbody>"),
          diffLine("del", 28, "        {rows.map((row) => <InvoiceRow key={row.id} row={row} />)}"),
          diffLine("add", 28, "        {rows.map((row) => ("),
          diffLine("add", 29, "          <InvoiceRow key={row.id} row={row} compact={compact} />"),
          diffLine("add", 30, "        ))}"),
          diffLine("ctx", 31, "      </tbody>"),
          diffLine("ctx", 32, "    </table>"),
          diffLine("add", 33, "  );"),
        ],
      },
      {
        header: "@@ -44,6 +47,9 @@ function InvoiceRow",
        lines: [
          diffLine("ctx", 47, "  return ("),
          diffLine("add", 48, '    <tr className="border-t border-[var(--border-subtle)]">'),
          diffLine("ctx", 49, '      <td className="py-2">{row.customer}</td>'),
          diffLine("del", 50, "      <td>{formatMoney(row.amount)}</td>"),
          diffLine("add", 50, '      <td className="text-right font-mono">{formatMoney(row.amount)}</td>'),
          diffLine("add", 51, '      <td className="text-right font-mono">{formatDate(row.dueAt)}</td>'),
          diffLine("ctx", 52, "    </tr>"),
        ],
      },
    ],
  },
  {
    path: "src/billing/format.ts",
    additions: 4,
    deletions: 2,
    hunks: [
      {
        header: "@@ -7,6 +7,8 @@ export function formatMoney",
        lines: [
          diffLine("ctx", 7, "  const value = amount / 100;"),
          diffLine("del", 8, "  return `${value.toFixed(2)} TL`;"),
          diffLine("add", 8, '  return new Intl.NumberFormat("tr-TR", {'),
          diffLine("add", 9, '    style: "currency", currency: "TRY", minimumFractionDigits: 2'),
          diffLine("add", 10, "  }).format(value);"),
          diffLine("ctx", 11, "}"),
        ],
      },
    ],
  },
];

const quotaWarningDiff: DiffFile[] = [
  {
    path: "src/fleet/quotaGuard.ts",
    additions: 9,
    deletions: 3,
    hunks: [
      {
        header: "@@ -12,7 +12,13 @@ export function checkQuota",
        lines: [
          diffLine("ctx", 12, "  const remaining = 100 - quota.five;"),
          diffLine("del", 13, '  if (quota.five > 95) notify("Kota doldu");'),
          diffLine("add", 13, "  if (quota.five >= 85) {"),
          diffLine("add", 14, '    notify("Kota %85 üstünde", { level: "warn" });'),
          diffLine("add", 15, '    return "wait";'),
          diffLine("add", 16, "  }"),
          diffLine("ctx", 17, "  if (remaining < 10) return \"api\";"),
          diffLine("del", 18, '  return "continue";'),
          diffLine("add", 18, "  notify(\"Kota normal\", { level: \"info\" });"),
          diffLine("add", 19, '  return "continue";'),
        ],
      },
    ],
  },
];

const seededProjects: Project[] = [
  {
    id: "atlas",
    name: "Atlas Paneli",
    path: "C:/projeler/atlas",
    status: "running",
    priority: true,
    engineIds: ["claude", "codex", "opencode"],
  },
  {
    id: "nova",
    name: "Nova Servisi",
    path: "C:/projeler/nova",
    status: "paused",
    priority: false,
    engineIds: ["antigravity", "claude"],
  },
];

const seededEngines: Engine[] = [
  {
    id: "claude",
    name: "Claude Code",
    family: "claude",
    auth: "subscription",
    status: "coding",
    enabled: true,
    isMaster: true,
    task: "Oturum yenileme akışını tamamla",
    worktree: "atlas-auth",
    score: { total: 92, intelligence: 94, efficiency: 90, quota: 78, warmContext: 91 },
    quota: {
      five: 38,
      week: 54,
      fiveResetsAt: stamp(134),
      weekResetsAt: stamp(60 * 24 * 4 + 120),
    },
  },
  {
    id: "antigravity",
    name: "Antigravity",
    family: "other",
    auth: "subscription",
    status: "waiting_quota",
    enabled: true,
    isMaster: false,
    task: "Nova şema göçünü hazırla",
    worktree: "nova-schema",
    score: { total: 81, intelligence: 84, efficiency: 79, quota: 62, warmContext: 76 },
    quota: {
      five: 96,
      week: 63,
      fiveResetsAt: stamp(47),
      weekResetsAt: stamp(60 * 24 * 5 + 30),
    },
  },
  {
    id: "codex",
    name: "Codex CLI",
    family: "gpt",
    auth: "api",
    status: "reviewing",
    enabled: true,
    isMaster: false,
    task: "Fatura tablosu hizalamasını düzelt",
    worktree: "atlas-review",
    score: { total: 84, intelligence: 86, efficiency: 83, quota: 88, warmContext: 74 },
    quota: {
      five: 21,
      week: 35,
      fiveResetsAt: stamp(198),
      weekResetsAt: stamp(60 * 24 * 3 + 300),
    },
  },
  {
    id: "opencode",
    name: "OpenCode",
    family: "other",
    auth: "subscription",
    status: "idle",
    enabled: true,
    isMaster: false,
    score: { total: 76, intelligence: 74, efficiency: 80, quota: 71, warmContext: 66 },
    quota: {
      five: 12,
      week: 27,
      fiveResetsAt: stamp(241),
      weekResetsAt: stamp(60 * 24 * 6),
    },
  },
];

const seededTasks: Task[] = [
  {
    id: "task-101",
    projectId: "atlas",
    title: "Oturum yenileme akışını tamamla",
    status: "running",
    engineId: "claude",
    worktree: "atlas-auth",
    files: ["src/auth/session.ts", "src/auth/refresh.ts"],
    progress: 62,
    reviewComments: [],
  },
  {
    id: "task-102",
    projectId: "atlas",
    title: "Fatura tablosu hizalamasını düzelt",
    status: "review",
    engineId: "codex",
    worktree: "atlas-review",
    files: ["src/billing/InvoiceTable.tsx", "src/billing/format.ts"],
    progress: 100,
    diff: invoiceDiff,
    reviewComments: [
      {
        id: "rc-102-1",
        taskId: "task-102",
        file: "src/billing/InvoiceTable.tsx",
        line: 24,
        text: "Vade başlığı sağa yaslanınca tarih sütunuyla hizası kayıyor, kontrol eder misin?",
        createdAt: stamp(-38),
      },
      {
        id: "rc-102-2",
        taskId: "task-102",
        file: "src/billing/format.ts",
        line: 9,
        text: "Intl biçimi iyi olmuş; testteki beklenen metni de yeni biçime göre güncelle.",
        createdAt: stamp(-26),
      },
    ],
  },
  {
    id: "task-103",
    projectId: "atlas",
    title: "Kullanıcı ayarları formu",
    status: "done",
    engineId: "opencode",
    worktree: "atlas-settings",
    files: ["src/settings/SettingsForm.tsx"],
    progress: 100,
    reviewComments: [],
  },
  {
    id: "task-104",
    projectId: "atlas",
    title: "Boş durum ekranlarını ekle",
    status: "queued",
    files: ["src/ui/EmptyState.tsx"],
    progress: 0,
    reviewComments: [],
  },
  {
    id: "task-105",
    projectId: "atlas",
    title: "Eski PDF dışa aktarmayı kaldır",
    status: "skipped",
    files: ["src/export/pdf.ts"],
    progress: 0,
    reviewComments: [],
  },
  {
    id: "task-106",
    projectId: "nova",
    title: "Nova şema göçünü hazırla",
    status: "queued",
    engineId: "antigravity",
    worktree: "nova-schema",
    files: ["db/migrations/0003_orders.sql"],
    progress: 0,
    blocked: true,
    reviewComments: [],
  },
  {
    id: "task-107",
    projectId: "nova",
    title: "Servis sağlık uç noktası",
    status: "done",
    engineId: "claude",
    files: ["src/health.ts"],
    progress: 100,
    reviewComments: [],
  },
  {
    id: "task-108",
    projectId: "atlas",
    title: "Kota uyarı bildirimini sıkılaştır",
    status: "review",
    engineId: "codex",
    worktree: "atlas-notify",
    files: ["src/fleet/quotaGuard.ts"],
    progress: 88,
    diff: quotaWarningDiff,
    reviewComments: [
      {
        id: "rc-108-1",
        taskId: "task-108",
        file: "src/fleet/quotaGuard.ts",
        line: 15,
        text: "85 eşiği iyi; bildirimin günde bir kez gitmesi için sayaç da ekleyelim.",
        createdAt: stamp(-12),
      },
    ],
  },
];

const seededSkills: Skill[] = [
  {
    id: "skill-react-form",
    name: "React form iskeleti",
    category: "Arayüz",
    description: "Etiketli alanlar, satır içi doğrulama ve görünür odak halkasıyla form kurar.",
    score: 88,
    triggers: ["form", "input", "validation"],
  },
  {
    id: "skill-token-audit",
    name: "Tasarım token denetimi",
    category: "Arayüz",
    description: "Renk, boşluk ve yazı tipi değerlerini token dosyasına karşı denetler.",
    score: 82,
    triggers: ["token", "css", "renk"],
  },
  {
    id: "skill-api-contract",
    name: "API sözleşme kontrolü",
    category: "Test",
    description: "İstemci tipleriyle sunucu yanıtlarının alan alan eşleşmesini doğrular.",
    score: 79,
    triggers: ["api", "types", "sözleşme"],
  },
  {
    id: "skill-test-first",
    name: "Test önce yazma",
    category: "Test",
    description: "Küçük birim testlerini önce yazıp kırmızıdan yeşile ilerler.",
    score: 84,
    triggers: ["test", "birim", "regresyon"],
  },
  {
    id: "skill-diff-review",
    name: "Diff inceleme rehberi",
    category: "İnceleme",
    description: "Diff satırlarını risk, sadelik ve kenar durum açısından tarar.",
    score: 90,
    triggers: ["diff", "inceleme", "yorum"],
  },
  {
    id: "skill-quota-guard",
    name: "Kota koruma politikası",
    category: "Filo",
    description: "Kota eşiklerinde bekletme ya da API yedeğine geçme kararını uygular.",
    score: 86,
    triggers: ["kota", "429", "bekleme"],
  },
  {
    id: "skill-tauri-window",
    name: "Tauri pencere ayarları",
    category: "Masaüstü",
    description: "Pencere boyutu, tepsi davranışı ve tek örnek kilidini kurar.",
    score: 74,
    triggers: ["tauri", "pencere", "tepsi"],
  },
  {
    id: "skill-changelog",
    name: "Sürüm notu yazımı",
    category: "Belge",
    description: "Değişiklikleri kullanıcı diliyle kısa maddeler hâlinde yazar.",
    score: 81,
    triggers: ["changelog", "sürüm", "not"],
  },
  {
    id: "skill-archive-rollback",
    name: "Arşivden geri alma",
    category: "Evrim",
    description: "Eski ayarı silmeden yeni kayıt açarak güvenli geri alma yapar.",
    score: 87,
    triggers: ["arşiv", "geri alma", "sıfır silme"],
  },
];

const seededEvolution: EvolutionRound[] = [
  {
    id: "evo-1",
    at: stamp(-2 * 24 * 60 + 40),
    title: "Token bütçesi sıkılaştırıldı",
    note: "Aynı işi %14 daha az token ile bitirdi; bench yeşil kaldı.",
    delta: { tokens: -14, speed: 6, firstTry: 4, bench: true },
  },
  {
    id: "evo-2",
    at: stamp(-30 * 60),
    title: "Diff yorumları tek blokta",
    note: "Satır içi yorumlar tek markdown bloğuna toplanınca ilk deneme arttı.",
    delta: { tokens: -5, speed: 11, firstTry: 7, bench: true },
  },
  {
    id: "evo-3",
    at: stamp(-20 * 60),
    title: "Kota eşiği %85",
    note: "Erken uyarı sayesinde 429 hatası görülmeden motor değişiyor.",
    delta: { tokens: 2, speed: 9, firstTry: 3, bench: true },
  },
  {
    id: "evo-4",
    at: stamp(-8 * 60),
    title: "Boş durum şablonu",
    note: "Yeni ekranlarda boş ve hata durumu hazır geldiği için düzeltme azaldı.",
    delta: { tokens: -7, speed: 4, firstTry: 6, bench: false },
  },
];

const seededRules: GeneralRule[] = [
  {
    id: "rule-1",
    text: "Kod yazmadan önce kısa bir plan yaz, onay bekleme; plan görünür kalsın.",
    at: stamp(-5 * 24 * 60),
  },
  {
    id: "rule-2",
    text: "Her görünür ekran için boş, yükleme ve hata durumunu birlikte hazırla.",
    at: stamp(-3 * 24 * 60),
  },
  {
    id: "rule-3",
    text: "Kullanıcıya giden metinlerde teknik jargon yerine sade Türkçe kullan.",
    at: stamp(-36 * 60),
  },
];

const seededArchive: ArchiveEntry[] = [
  {
    id: "arc-1",
    at: stamp(-2 * 24 * 60),
    kind: "setting",
    title: "Kota politikası: API yedeği",
    note: "5s kotası dolunca API yedeğine geçiliyordu. Sıfırlanmayı bekleme tercih edildi.",
  },
  {
    id: "arc-2",
    at: stamp(-5 * 24 * 60),
    kind: "doc",
    title: "Genel kurallar v1",
    note: "İlk iki ofis kuralı. Boş durum kuralı henüz yoktu.",
  },
  {
    id: "arc-3",
    at: stamp(-6 * 24 * 60),
    kind: "evolution",
    title: "İlk verim turu",
    note: "İlk ölçüm: token 18 bin, ilk deneme %62, bench yeşil.",
  },
];

const seededOnboarding: OfficeSnapshot["onboarding"] = {
  done: false,
  engines: [
    { id: "claude", name: "Claude Code", installed: true },
    { id: "antigravity", name: "Antigravity", installed: false },
    { id: "codex", name: "Codex CLI", installed: true },
    { id: "opencode", name: "OpenCode", installed: true },
  ],
};

// ---------------------------------------------------------------------------
// Bellek içi durum
// ---------------------------------------------------------------------------

interface MockState {
  projects: Project[];
  activeProjectId: string;
  engines: Engine[];
  kpis: OfficeSnapshot["kpis"];
  tasks: Task[];
  skills: Skill[];
  evolution: EvolutionRound[];
  archive: ArchiveEntry[];
  rules: GeneralRule[];
  settings: Settings;
  onboarding: OfficeSnapshot["onboarding"];
}

interface ArchivePayload {
  settings?: Settings;
  rules?: GeneralRule[];
  evolution?: EvolutionRound[];
}

interface DeskNote {
  projectId: string;
  text: string;
  at: string;
  type: "note" | "handoff";
}

const state: MockState = {
  projects: seededProjects,
  activeProjectId: "atlas",
  engines: seededEngines,
  kpis: {
    master: "Claude Code 92",
    fivePct: 38,
    fiveReset: stamp(134),
    parallel: 3,
    quality: "Tamam, CodeRabbit hazır",
    evolution: "+%18 verim",
  },
  tasks: seededTasks,
  skills: seededSkills,
  evolution: seededEvolution,
  archive: seededArchive,
  rules: seededRules,
  settings: initialSettings,
  onboarding: seededOnboarding,
};

const archivePayloads = new Map<string, ArchivePayload>([
  ["arc-1", { settings: previousSettings }],
  ["arc-2", { rules: previousRules }],
  ["arc-3", { evolution: previousEvolution }],
]);

const deskNotes: DeskNote[] = [];
const interviews = new Map<string, InterviewState>();
let killState: KillSwitchState = { active: false };

const snapshotNow = (): OfficeSnapshot =>
  clone({
    appName: APP_NAME,
    projects: state.projects,
    activeProjectId: state.activeProjectId,
    engines: state.engines,
    kpis: state.kpis,
    tasks: state.tasks,
    skills: state.skills,
    evolution: state.evolution,
    archive: state.archive,
    rules: state.rules,
    settings: state.settings,
    onboarding: state.onboarding,
  });

const findProject = (projectId: string): Project => {
  const project = state.projects.find((p) => p.id === projectId);
  if (!project) throw new Error(`Proje bulunamadı: ${projectId}`);
  return project;
};

const findEngine = (engineId: EngineId): Engine => {
  const engine = state.engines.find((e) => e.id === engineId);
  if (!engine) throw new Error(`Motor bulunamadı: ${engineId}`);
  return engine;
};

const findTask = (taskId: string): Task => {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) throw new Error(`Görev bulunamadı: ${taskId}`);
  return task;
};

// ---------------------------------------------------------------------------
// Mülakat
// ---------------------------------------------------------------------------

const QUESTION_POOL: InterviewQuestion[] = [
  {
    id: "q1",
    text: "Bu projenin tek cümlelik amacı ne?",
    options: [
      "Var olan bir işi hızlandırmak",
      "Yeni bir ekran kurmak",
      "Dağınık bir aracı sadeleştirmek",
      "Rapor ve takip ihtiyacını kapatmak",
    ],
  },
  {
    id: "q2",
    text: "İlk sürümde hangi parça kesin çalışmalı?",
    options: ["Giriş ve oturum akışı", "Liste, filtre ve arama", "Form ve kayıt", "Rapor çıktısı", "Ayarlar ekranı"],
  },
  {
    id: "q3",
    text: "Bu aracı kim kullanacak?",
    options: ["Yalnız ben", "Küçük ekip", "Tüm şirket", "Dış müşteri"],
  },
  {
    id: "q4",
    text: "Veri nereden gelecek?",
    options: ["Yerel dosyalar", "Mevcut REST API", "SQL veritabanı", "Elle girilen kayıtlar", "Henüz belli değil"],
  },
  {
    id: "q5",
    text: "Hedef platform hangisi?",
    options: ["Windows masaüstü", "Web tarayıcı", "Mobil", "Masaüstü ve web birlikte"],
  },
  {
    id: "q6",
    text: "Yetki modeli nasıl olacak?",
    options: [
      "Tek kullanıcı, yetki yok",
      "Basit giriş, herkes aynı",
      "Rol bazlı yetki (yönetici, üye)",
      "Takım ve proje bazlı yetki",
      "Kurumsal SSO",
    ],
  },
  {
    id: "q7",
    text: "En kritik performans sınırı ne?",
    options: [
      "Açılış 1 saniye altında",
      "Liste 10 bin satırı akıcı göstermeli",
      "Kayıt 200 ms altında yazılmalı",
      "Gerçek zamanlı güncelleme",
      "Kesin bir sınır yok",
    ],
  },
];

const DEPTH: Record<Complexity, number> = { basit: 3, orta: 5, karmasik: 7 };

const HEAVY_WORDS = [
  "entegre",
  "api",
  "sso",
  "gerçek zamanlı",
  "senkron",
  "yetki",
  "migrasyon",
  "göç",
  "otomasyon",
  "çoklu",
  "rapor",
  "ihracat",
  "import",
  "rol",
];

const measureComplexity = (text: string, attachmentCount: number): Complexity => {
  const lower = text.toLocaleLowerCase("tr-TR");
  const heavyHits = HEAVY_WORDS.filter((word) => lower.includes(word)).length;
  if (text.length >= 360 || heavyHits >= 4) return "karmasik";
  if (text.length >= 110 || heavyHits >= 1 || attachmentCount > 0) return "orta";
  return "basit";
};

const buildNeeds = (text: string, complexity: Complexity): ImplicitNeed[] => {
  const lower = text.toLocaleLowerCase("tr-TR");
  const bonus = complexity === "karmasik" ? 8 : complexity === "orta" ? 4 : 0;
  const candidates: Array<{ key: string; text: string; base: number; hits: string[] }> = [
    {
      key: "empty",
      text: "Boş, yükleme ve hata durumları için hazır ekranlar",
      base: 62,
      hits: ["liste", "ekran", "form", "tablo", "kayıt"],
    },
    {
      key: "a11y",
      text: "Klavye ile gezinme ve görünür odak halkası",
      base: 58,
      hits: ["form", "giriş", "ayar", "ekip", "ekran"],
    },
    {
      key: "auth",
      text: "Rol bazlı yetki ve oturum yenileme",
      base: 47,
      hits: ["yetki", "rol", "giriş", "oturum", "sso"],
    },
    {
      key: "export",
      text: "Dışa aktarma ve rapor biçimi",
      base: 42,
      hits: ["rapor", "dışa", "pdf", "excel", "çıktı"],
    },
    {
      key: "perf",
      text: "Büyük listelerde sanal kaydırma",
      base: 38,
      hits: ["liste", "tablo", "hızlı", "performans", "bin"],
    },
  ];
  return candidates.map((item) => {
    const hits = item.hits.filter((word) => lower.includes(word)).length;
    const confidence = Math.min(95, item.base + hits * 8 + bonus);
    return {
      id: `need-${item.key}`,
      text: item.text,
      confidence,
      selected: confidence >= 55,
    };
  });
};

const buildScope = (interview: InterviewState, complexity: Complexity): InterviewState["scope"] => {
  const answered = interview.questions.filter((q) => q.answer && q.answer.trim().length > 0);
  const v1 = answered
    .slice(0, 4)
    .map((q) => `${q.text.replace(/\?$/, "")}: ${truncate(q.answer ?? "", 44)}`);
  if (v1.length === 0) v1.push("Ana akışın uçtan uca çalışması");
  v1.push("Boş, yükleme ve hata durumları");
  if (complexity !== "basit") v1.push("Klavye ile gezinme ve görünür odak");
  const parked = ["Tema özelleştirmesi", "Toplu içe aktarma", "Mobil uyum", "Rol bazlı yetki", "Dışa aktarma biçimleri"];
  const v2 = parked.slice(0, complexity === "karmasik" ? 3 : 2);
  return { v1: v1.slice(0, 5), v2 };
};

const ensureInterview = (projectId: string): InterviewState => {
  const existing = interviews.get(projectId);
  if (existing) return existing;
  const project = findProject(projectId);
  const questions = QUESTION_POOL.slice(0, DEPTH.basit).map((q) => clone(q));
  const welcome: InterviewMessage = {
    role: "system",
    text: `${project.name} için kısa bir mülakat yapacağım. İlk üç soruyla kapsamı netleştirelim; cevap uzadıkça daha fazla soru ekleyeceğim.`,
    at: stamp(),
  };
  const draft: InterviewState = {
    projectId,
    mode: "new",
    complexity: "basit",
    messages: [welcome],
    questions,
    needs: buildNeeds("", "basit"),
    scope: { v1: ["Ana akışın uçtan uca çalışması", "Boş, yükleme ve hata durumları"], v2: ["Tema özelleştirmesi", "Toplu içe aktarma"] },
    locked: false,
  };
  interviews.set(projectId, draft);
  return draft;
};

const applyAdaptive = (interview: InterviewState, text: string, attachmentCount: number): void => {
  const complexity = measureComplexity(text, attachmentCount);
  interview.complexity = complexity;
  const depth = DEPTH[complexity];
  for (let i = 0; i < depth; i += 1) {
    const seed = QUESTION_POOL[i];
    if (!interview.questions.some((q) => q.id === seed.id)) {
      interview.questions.push(clone(seed));
    }
  }
  interview.needs = buildNeeds(text, complexity);
  interview.scope = buildScope(interview, complexity);
};

// ---------------------------------------------------------------------------
// mockClient
// ---------------------------------------------------------------------------

export const mockClient: OfficeApi = {
  async getSnapshot(): Promise<OfficeSnapshot> {
    await wait(120);
    return snapshotNow();
  },

  async selectProject(id: string): Promise<OfficeSnapshot> {
    findProject(id);
    state.activeProjectId = id;
    await wait(20);
    return snapshotNow();
  },

  async togglePriorityProject(id: string): Promise<OfficeSnapshot> {
    const project = findProject(id);
    project.priority = !project.priority;
    await wait(20);
    return snapshotNow();
  },

  async createOrAdoptProject(payload): Promise<OfficeSnapshot> {
    const name = payload.name.trim();
    if (!name) throw new Error("Proje adı boş olamaz.");
    const id = slugify(name);
    if (state.projects.some((p) => p.id === id)) {
      throw new Error(`Bu adda bir proje zaten var: ${name}`);
    }
    const project: Project = {
      id,
      name,
      path: payload.path?.trim() || `C:/projeler/${id}`,
      status: "paused",
      priority: false,
      engineIds: [],
    };
    state.projects.push(project);
    state.activeProjectId = id;
    const interview = ensureInterview(id);
    interview.mode = payload.mode;
    interview.messages.push({
      role: "system",
      text:
        payload.mode === "adopt"
          ? "Klasör devralma kipindesin. Mevcut yapıyı koruyup yalnız eksik parçaları soracağım."
          : "Sıfırdan başlıyoruz. Kapsamı küçük tutup ilk sürümü hızlı kapatacağız.",
      at: stamp(),
    });
    await wait(90);
    return snapshotNow();
  },

  async sendInterviewMessage(projectId: string, text: string, attachments: string[] = []): Promise<InterviewState> {
    const interview = ensureInterview(projectId);
    if (interview.locked) {
      throw new Error("Sözleşme kilitli. Değişiklik için yeni bir mülakat turu açılmalı.");
    }
    const message = text.trim();
    if (!message) throw new Error("Boş mesaj gönderilemez.");

    interview.messages.push({ role: "user", text: message, at: stamp() });

    const pending = interview.questions.find((q) => !q.answer || q.answer.trim().length === 0);
    if (pending) pending.answer = message;

    const userText = interview.messages
      .filter((m) => m.role === "user")
      .map((m) => m.text)
      .join(" ");
    applyAdaptive(interview, userText, attachments.length);

    const next = interview.questions.find((q) => !q.answer || q.answer.trim().length === 0);
    interview.messages.push({
      role: "system",
      text: next
        ? `Sıradaki soru: ${next.text}`
        : "Açık soru kalmadı. Kapsam listesini kontrol edip sözleşmeyi kilitleyebilirsin.",
      at: stamp(),
    });

    interviews.set(projectId, interview);
    await wait(90);
    return clone(interview);
  },

  async getInterview(projectId: string): Promise<InterviewState> {
    const interview = ensureInterview(projectId);
    await wait(40);
    return clone(interview);
  },

  async lockSpecAndStart(projectId: string): Promise<OfficeSnapshot> {
    const interview = ensureInterview(projectId);
    const project = findProject(projectId);
    const openQuestions = interview.questions.filter((q) => !q.answer || q.answer.trim().length === 0);
    if (interview.questions.length === 0) {
      throw new Error("Mülakat henüz başlamadı; önce bir mesaj gönder.");
    }
    if (openQuestions.length > 0) {
      throw new Error(
        `Önce ${openQuestions.length} soruya yanıt ver. Açık soru: "${openQuestions[0].text}"`,
      );
    }

    const fingerprint = hashText(
      JSON.stringify({
        projectId,
        answers: interview.questions.map((q) => [q.id, q.answer]),
        v1: interview.scope.v1,
      }),
    );
    interview.locked = true;
    interview.specHash = `spec-${fingerprint}`;
    interview.messages.push({
      role: "system",
      text: `Sözleşme kilitlendi (${interview.scope.v1.length} kapsam maddesi). ${project.name} çalışmaya başlıyor.`,
      at: stamp(),
    });

    project.status = "running";
    if (!project.engineIds.includes("claude")) project.engineIds.push("claude");

    const taskTitle = `Sözleşmeyi uygula: ${project.name}`;
    if (!state.tasks.some((t) => t.projectId === projectId && t.title === taskTitle)) {
      state.tasks.unshift({
        id: nextId("task"),
        projectId,
        title: taskTitle,
        status: "queued",
        engineId: "claude",
        files: [],
        progress: 0,
        reviewComments: [],
      });
    }

    const master = state.engines.find((engine) => engine.isMaster);
    if (master && master.status === "idle") {
      master.status = "coding";
      master.task = taskTitle;
      master.worktree = `${project.id}-spec`;
    }

    await wait(120);
    return snapshotNow();
  },

  async getBrief(projectId: string): Promise<Brief> {
    const project = findProject(projectId);
    const tasks = state.tasks.filter((t) => t.projectId === projectId);
    const done = tasks.filter((t) => t.status === "done").length;
    const active = tasks.filter((t) => t.status === "running" || t.status === "review").length;

    const lines = [
      `${project.name} ${project.status === "running" ? "şu an çalışıyor" : "duraklatılmış durumda"}; ${tasks.length} görevin ${done} tanesi tamamlandı.`,
      active > 0
        ? `${active} görev kodlama ya da inceleme aşamasında, açık iş sırası dolu.`
        : "Açık görev kalmadı; sıradaki iş sözleşme kapsamından seçilecek.",
      "Ana akış uçtan uca açılıyor; liste ve kayıt ekranları boş durumla birlikte geliyor.",
      "Bilinen eksik: toplu içe aktarma ve tema özelleştirmesi v2 park alanında.",
      "Sonraki adım: ekran görüntülerini kontrol et, üretilen uygulamayı çalıştır.",
    ];

    const checks: BriefCheck[] = [
      { id: "build", label: "Derleme hatasız", passed: true },
      { id: "test", label: "Testler yeşil", passed: done >= 1 },
      { id: "a11y", label: "Erişilebilirlik AA", passed: projectId === "atlas" },
      { id: "states", label: "Boş ve hata durumları", passed: true },
      { id: "shots", label: "Ekran görüntüleri alındı", passed: done >= 1 },
    ];

    const screenshots = [
      `${project.path}/.evrim/brief/ana-ekran.png`,
      `${project.path}/.evrim/brief/ayarlar-ekrani.png`,
    ];

    const brief: Brief = {
      projectId,
      lines,
      checks,
      screenshots,
      appReady: project.status === "running" && done >= 1,
    };
    await wait(60);
    return clone(brief);
  },

  async pauseEngine(engineId: EngineId): Promise<OfficeSnapshot> {
    const engine = findEngine(engineId);
    engine.status = "paused";
    await wait(30);
    return snapshotNow();
  },

  async resumeEngine(engineId: EngineId): Promise<OfficeSnapshot> {
    const engine = findEngine(engineId);
    engine.status = "idle";
    engine.task = undefined;
    engine.worktree = undefined;
    await wait(30);
    return snapshotNow();
  },

  async handoffTask(taskId: string, targetEngineId: EngineId): Promise<OfficeSnapshot> {
    const task = findTask(taskId);
    const target = findEngine(targetEngineId);
    const previousEngineId = task.engineId;

    if (previousEngineId && previousEngineId !== targetEngineId) {
      const previous = findEngine(previousEngineId);
      if (!previous.isMaster) {
        previous.status = "idle";
        previous.task = undefined;
        previous.worktree = undefined;
      }
    }

    task.engineId = targetEngineId;
    task.status = task.status === "queued" ? "running" : task.status;
    task.blocked = false;
    task.progress = Math.max(task.progress, 5);
    task.worktree = task.worktree || `${targetEngineId}-${task.id}`;

    target.status = "coding";
    target.task = task.title;
    target.worktree = task.worktree;

    const project = state.projects.find((p) => p.id === task.projectId);
    if (project && !project.engineIds.includes(targetEngineId)) project.engineIds.push(targetEngineId);

    await wait(45);
    return snapshotNow();
  },

  async leaveDeskNote(projectId: string, note: string): Promise<OfficeSnapshot> {
    findProject(projectId);
    const text = note.trim();
    if (!text) throw new Error("Masa notu boş olamaz.");
    deskNotes.push({ projectId, text, at: stamp(), type: "note" });
    await wait(25);
    return snapshotNow();
  },

  async submitInlineReviews(taskId: string, comments: ReviewComment[]): Promise<OfficeSnapshot> {
    const task = findTask(taskId);
    const normalized = comments.map((comment) => ({
      ...comment,
      id: comment.id || nextId("rc"),
      taskId,
      createdAt: comment.createdAt || stamp(),
    }));
    task.reviewComments = [...task.reviewComments, ...normalized];
    task.status = "review";
    task.progress = 100;
    await wait(70);
    return snapshotNow();
  },

  async updateEngineConfig(engineId: EngineId, patch: Partial<Engine>): Promise<OfficeSnapshot> {
    const index = state.engines.findIndex((e) => e.id === engineId);
    if (index < 0) throw new Error(`Motor bulunamadı: ${engineId}`);
    const current = state.engines[index];
    const merged: Engine = {
      ...current,
      ...patch,
      id: current.id,
      score: patch.score ? { ...current.score, ...patch.score } : current.score,
      quota: patch.quota ? { ...current.quota, ...patch.quota } : current.quota,
    };
    state.engines[index] = merged;

    if (merged.isMaster) {
      state.engines.forEach((engine) => {
        if (engine.id !== merged.id) engine.isMaster = false;
      });
    }
    await wait(30);
    return snapshotNow();
  },

  async updateSettings(patch: Partial<Settings>): Promise<OfficeSnapshot> {
    state.settings = { ...state.settings, ...patch };
    await wait(25);
    return snapshotNow();
  },

  async sendGeneralOfficeRule(text: string): Promise<OfficeSnapshot> {
    const rule = text.trim();
    if (!rule) throw new Error("Kural metni boş olamaz.");
    state.rules.push({ id: nextId("rule"), text: rule, at: stamp() });
    await wait(30);
    return snapshotNow();
  },

  async addSkillPackage(meta: { name: string; category: string }): Promise<OfficeSnapshot> {
    const name = meta.name.trim();
    const category = meta.category.trim() || "Genel";
    if (!name) throw new Error("Beceri adı boş olamaz.");
    const slug = slugify(`${name}-${category}`);
    if (state.skills.some((skill) => skill.id === `skill-${slug}`)) {
      throw new Error(`Bu beceri zaten var: ${name}`);
    }
    const score = 68 + (hashText(name).charCodeAt(0) % 21);
    state.skills.push({
      id: `skill-${slug}`,
      name,
      category,
      description: `${name}, ${category.toLocaleLowerCase("tr-TR")} alanında yeni eklenen beceri paketi.`,
      score: Math.min(96, score),
      triggers: name
        .toLocaleLowerCase("tr-TR")
        .split(/\s+/)
        .filter((word) => word.length > 2)
        .slice(0, 4),
    });
    await wait(45);
    return snapshotNow();
  },

  async rollbackArchiveEntry(entryId: string): Promise<OfficeSnapshot> {
    const entry = state.archive.find((item) => item.id === entryId);
    if (!entry) throw new Error(`Arşiv kaydı bulunamadı: ${entryId}`);

    const currentPayload: ArchivePayload =
      entry.kind === "setting"
        ? { settings: clone(state.settings) }
        : entry.kind === "doc"
          ? { rules: clone(state.rules) }
          : { evolution: clone(state.evolution) };

    const backup: ArchiveEntry = {
      id: nextId("arc"),
      at: stamp(),
      kind: entry.kind,
      title: `Geri alma öncesi kayıt: ${entry.title}`,
      note: `Mevcut ${entry.kind} hâli silinmeden arşive eklendi.`,
    };
    state.archive.unshift(backup);
    archivePayloads.set(backup.id, currentPayload);

    const target = archivePayloads.get(entryId);
    if (target?.settings) state.settings = clone(target.settings);
    if (target?.rules) state.rules = clone(target.rules);
    if (target?.evolution) state.evolution = clone(target.evolution);

    await wait(70);
    return snapshotNow();
  },

  async triggerKillSwitch(): Promise<KillSwitchState> {
    killState = { active: true, reason: "Kullanıcı acil durdurma istedi" };
    state.engines.forEach((engine) => {
      engine.status = "paused";
    });
    state.projects.forEach((project) => {
      if (project.status === "running") project.status = "paused";
    });
    await wait(50);
    return clone(killState);
  },

  async runGeneratedApp(projectId: string): Promise<RunAppResult> {
    const project = findProject(projectId);
    project.status = "running";
    await wait(80);
    return {
      ok: true,
      message: `${project.name} açıldı. Pencere birkaç saniye içinde görünecek.`,
    };
  },

  async rescanCliEngines(): Promise<OfficeSnapshot> {
    const found: Record<EngineId, boolean> = {
      claude: true,
      antigravity: true,
      codex: true,
      opencode: true,
    };
    state.onboarding.engines = state.onboarding.engines.map((engine) => ({
      ...engine,
      installed: found[engine.id],
    }));
    state.engines.forEach((engine) => {
      if (found[engine.id]) engine.enabled = true;
    });
    await wait(110);
    return snapshotNow();
  },

  async completeOnboarding(): Promise<OfficeSnapshot> {
    state.onboarding.done = true;
    await wait(30);
    return snapshotNow();
  },
};
