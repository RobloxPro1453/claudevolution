import type {
  ActivityEvent,
  ArchiveEntry,
  BriefState,
  Engine,
  OfficeApi,
  Project,
  Quota,
  Settings,
  Snapshot,
  Task,
  Verdict,
} from "./types";

/** Demo verisi tek yerde durur; gerçek motor bağlanınca yalnız client.ts değişir. */

const wait = (ms = 180) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const projects: Project[] = [
  {
    id: "kasa",
    name: "Kasa",
    path: "~/code/kasa",
    phase: "running",
    openDecisions: 0,
    lastActivity: "12 dk önce",
  },
  {
    id: "yordam",
    name: "Yordam",
    path: "~/code/yordam",
    phase: "running",
    openDecisions: 0,
    lastActivity: "1 saat önce",
  },
  {
    id: "saha",
    name: "Saha",
    path: "~/code/saha",
    phase: "brief",
    openDecisions: 0,
    lastActivity: "dün",
  },
];

const engines: Engine[] = [
  {
    id: "claude",
    name: "Claude Code",
    vendor: "Anthropic",
    status: "working",
    taskTitle: "Fatura kalemlerinde KDV oranı seçimi",
    quotaFive: 62,
    quotaWeek: 41,
    quotaReset: "14:20",
    spendToday: 2.4,
  },
  {
    id: "codex",
    name: "Codex",
    vendor: "OpenAI",
    status: "idle",
    quotaFive: 18,
    quotaWeek: 12,
    quotaReset: "13:05",
    spendToday: 0.6,
  },
  {
    id: "antigravity",
    name: "Antigravity",
    vendor: "Google",
    status: "waiting",
    taskTitle: "Eski bağlantıları yönlendir",
    quotaFive: 98,
    quotaWeek: 94,
    quotaReset: "16:00",
    spendToday: 0,
  },
  {
    id: "opencode",
    name: "OpenCode",
    vendor: "Açık kaynak",
    status: "paused",
    quotaFive: 0,
    quotaWeek: 0,
    quotaReset: "—",
    spendToday: 0,
  },
];

const tasks: Task[] = [
  {
    id: "T-105",
    projectId: "kasa",
    title: "Ödeme hatırlatma e-postası",
    status: "review",
    engineId: "claude",
    summary:
      "Gecikme gününe göre üç ton seçen hatırlatma üretildi. Kapanmış faturalar artık mektup almıyor; testler 6/6 geçti.",
    requestedAt: "09:41",
    checks: [
      { label: "Tip denetimi", ok: true },
      { label: "Birim testleri (6/6)", ok: true },
      { label: "Metinlerin Türkçesi", ok: true },
    ],
    comments: [
      {
        id: "c1",
        author: "Sen",
        text: "Gecikmiş fatura için “son uyarı” ifadesi fazla sert; ikinci tonu yumuşat.",
        at: "dün 17:20",
      },
    ],
    files: [
      {
        path: "src/mail/reminders.ts",
        additions: 18,
        deletions: 5,
        lines: [
          { kind: "context", text: "import type { Invoice } from \"../billing/types\";" },
          { kind: "context", text: "import { daysUntil } from \"../time\";" },
          { kind: "del", text: "export function buildReminder(invoice: Invoice): Mail {" },
          { kind: "del", text: "  return {" },
          { kind: "del", text: "    to: invoice.customer.email," },
          { kind: "del", text: "    body: \"Ödemeniz gecikti.\"" },
          { kind: "del", text: "  };" },
          { kind: "add", text: "type Tone = \"late\" | \"soon\" | \"calm\";" },
          { kind: "add", text: "" },
          { kind: "add", text: "const subjects: Record<Tone, (i: Invoice) => string> = {" },
          { kind: "add", text: "  late: (i) => `Fatura ${i.no} hâlâ ödenmedi`," },
          { kind: "add", text: "  soon: (i) => `Fatura ${i.no} üç gün içinde`," },
          { kind: "add", text: "  calm: (i) => `Fatura ${i.no} hatırlatması`" },
          { kind: "add", text: "};" },
          { kind: "add", text: "" },
          { kind: "add", text: "export function buildReminder(invoice: Invoice): Mail {" },
          { kind: "add", text: "  const due = daysUntil(invoice.dueDate);" },
          { kind: "add", text: "  const tone: Tone = due < 0 ? \"late\" : due <= 3 ? \"soon\" : \"calm\";" },
          { kind: "add", text: "  return { to: invoice.customer.email, subject: subjects[tone](invoice), body: bodyFor(tone, invoice) };" },
          { kind: "add", text: "}" },
        ],
      },
      {
        path: "src/mail/copy.ts",
        additions: 9,
        deletions: 0,
        lines: [
          { kind: "add", text: "export function bodyFor(tone: Tone, invoice: Invoice): string {" },
          { kind: "add", text: "  if (tone === \"late\") return `Fatura ${invoice.no} için yeni bir ödeme tarihi belirleyebiliriz.`;" },
          { kind: "add", text: "  if (tone === \"soon\") return `Fatura ${invoice.no} bu hafta içinde ödenebilir.`;" },
          { kind: "add", text: "  return `Fatura ${invoice.no} bilginize.`;" },
          { kind: "add", text: "}" },
        ],
      },
    ],
  },
  {
    id: "T-108",
    projectId: "yordam",
    title: "Eski bağlantıları yeni adreslere yönlendir",
    status: "review",
    engineId: "antigravity",
    summary:
      "42 eski bağlantı yeni yapıya eşlendi. Üç tanesi birden çok hedefe gittiği için tabloda işaretli; yönlendirme kuralı sıraya göre çalışıyor.",
    requestedAt: "10:12",
    checks: [
      { label: "Bağlantı taraması (42/42)", ok: true },
      { label: "Çift hedef kontrolü", ok: false },
    ],
    comments: [],
    files: [
      {
        path: "src/routing/redirects.ts",
        additions: 26,
        deletions: 2,
        lines: [
          { kind: "context", text: "export const redirects: Record<string, string> = {" },
          { kind: "del", text: "  \"/eski/giris\": \"/giris\"," },
          { kind: "add", text: "  \"/eski/giris\": \"/giris\"," },
          { kind: "add", text: "  \"/eski/belge/:id\": \"/belgeler/:id\"," },
          { kind: "add", text: "  \"/eski/ayar\": \"/ayarlar\"," },
          { kind: "add", text: "  \"/eski/ekip\": \"/ekip\"," },
          { kind: "add", text: "  \"/eski/yardim\": \"/destek\"," },
          { kind: "add", text: "  \"/eski/yardim/sss\": \"/destek\"," },
          { kind: "context", text: "};" },
        ],
      },
    ],
  },
  {
    id: "T-104",
    projectId: "kasa",
    title: "Fatura kalemlerinde KDV oranı seçimi",
    status: "running",
    engineId: "claude",
    summary: "Kalem satırına oran seçici ekleniyor; %20, %10 ve %1 arasında geçiş yapılacak.",
    requestedAt: "11:02",
    checks: [],
    comments: [],
    files: [],
  },
  {
    id: "T-103",
    projectId: "kasa",
    title: "Ayarlar ekranında para birimi",
    status: "done",
    engineId: "codex",
    summary: "TRY, USD ve EUR arasında seçim; seçim fatura toplamlarına anında yansıyor.",
    requestedAt: "08:05",
    checks: [{ label: "Birim testleri (9/9)", ok: true }],
    comments: [],
    files: [],
  },
  {
    id: "T-106",
    projectId: "kasa",
    title: "CSV dışa aktarma",
    status: "done",
    engineId: "claude",
    summary: "Müşteri listesi, fatura listesi ve kalem dökümü ayrı sayfalar hâlinde indirilebiliyor.",
    requestedAt: "dün 16:40",
    checks: [{ label: "Birim testleri (4/4)", ok: true }],
    comments: [],
    files: [],
  },
  {
    id: "T-107",
    projectId: "saha",
    title: "Saha formu: çevrimdışı kuyruk",
    status: "queued",
    summary: "Brief kilitlenince ilk sıraya girecek.",
    requestedAt: "—",
    checks: [],
    comments: [],
    files: [],
  },
];

const brief: BriefState = {
  projectId: "saha",
  step: 2,
  mode: "new",
  locked: false,
  questions: [
    {
      id: "q1",
      text: "Bu uygulamayı gün içinde kim açacak?",
      answer: "teknisyen",
      options: [
        { id: "teknisyen", label: "Sahadaki teknisyen", note: "Tek elle, eldivenle, güneş altında" },
        { id: "ofis", label: "Ofisteki koordinatör", note: "Müşteri kaydını takip eden kişi" },
        { id: "ikisi", label: "İkisi de aynı ekrandan" },
      ],
    },
    {
      id: "q2",
      text: "Teknisyen için iş ne zaman “bitti” sayılır?",
      options: [
        { id: "imza", label: "Müşteri imzayı attığında", note: "Fotoğraflar sonradan eklenebilir" },
        { id: "foto", label: "Son fotoğraf yüklendiğinde" },
        { id: "gonder", label: "Form ofise gönderildiğinde" },
      ],
    },
    {
      id: "q3",
      text: "Bağlantı kesilince ne olsun?",
      options: [
        { id: "kuyruk", label: "Kayıt kuyruğa girsin, ekran devam etsin", note: "Bağlantı gelince kendiliğinden gönderilir" },
        { id: "hata", label: "Kırmızı uyarı çıksın, kayıt beklesin" },
      ],
    },
  ],
  scope: [
    { id: "s1", label: "İş emri listesi", note: "Bugünün işleri, en yakın önce", selected: true },
    { id: "s2", label: "İş emri detayı", note: "Müşteri, adres, yapılacaklar", selected: true },
    { id: "s3", label: "Fotoğraf ekleme", note: "Kamera ve galeri", selected: true },
    { id: "s4", label: "Müşteri imzası", note: "Parmakla, ekranda", selected: true },
    { id: "s5", label: "Çevrimdışı kuyruk", note: "Bağlantı kesilince kayıt beklemez", selected: false },
    { id: "s6", label: "Harita üzerinde işler", selected: false },
    { id: "s7", label: "Gün sonu özeti bildirimi", selected: false },
  ],
};

const events: ActivityEvent[] = [
  {
    id: "e5",
    at: "11:03",
    text: "Saha için üç soruluk brief hazır",
    projectId: "saha",
    kind: "note",
  },
  {
    id: "e4",
    at: "10:12",
    text: "Yordam: 42 bağlantı yönlendirmesi onaya sunuldu",
    projectId: "yordam",
    kind: "review",
  },
  {
    id: "e3",
    at: "09:41",
    text: "Kasa: ödeme hatırlatma e-postası onaya sunuldu",
    projectId: "kasa",
    kind: "review",
  },
  {
    id: "e2",
    at: "08:05",
    text: "Kasa: CSV dışa aktarma tamamlandı",
    projectId: "kasa",
    kind: "done",
  },
  {
    id: "e1",
    at: "07:50",
    text: "Claude Code güne KDV oranı göreviyle başladı",
    projectId: "kasa",
    kind: "start",
  },
];

const quota: Quota = {
  five: 62,
  week: 41,
  fiveReset: "14:20",
  weekReset: "Cuma 09:00",
  spendToday: 2.4,
  dailyCap: 5,
};

const settings: Settings = {
  quotaPolicy: "wait",
  notifyOnDone: true,
  keepAwake: true,
};

const archive: ArchiveEntry[] = [
  { id: "a3", at: "Dün 18:20", title: "Kota politikası “bekle” oldu", note: "Haftalık kota %80'i geçince yeni iş başlatılmıyor." },
  { id: "a2", at: "Dün 15:02", title: "Ayarlar testi Codex'e devredildi", note: "Claude kotası %90'daydı." },
  { id: "a1", at: "8 Aralık", title: "v1.0.33 yayınlandı", note: "Ölçüm takımı 12/12 geçti." },
];

const state: Snapshot = {
  appName: "Akıllı Ofis",
  folio: 147,
  today: "9 Aralık 2026, Salı",
  projects: clone(projects),
  activeProjectId: "kasa",
  engines: clone(engines),
  tasks: clone(tasks),
  brief: clone(brief),
  events: clone(events),
  quota: { ...quota },
  settings: { ...settings },
  archive: clone(archive),
  selectedTaskId: "T-105",
};

let lastSnapshot: Snapshot | null = null;

function stamp(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function countDecisions(): void {
  for (const project of state.projects) {
    project.openDecisions = state.tasks.filter(
      (t) => t.projectId === project.id && t.status === "review",
    ).length;
  }
}

function pushEvent(text: string, projectId: string, kind: ActivityEvent["kind"]): void {
  state.events = [{ id: `e-${Date.now()}`, at: stamp(), text, projectId, kind }, ...state.events].slice(0, 8);
}

function snapshot(): Snapshot {
  countDecisions();
  return clone(state);
}

function remember(): void {
  lastSnapshot = clone(state);
}

/** Onay/red sonrası kuyruğun bir sonraki maddesine geçmek için kullanılır. */
function findNextReview(excludeId: string): string | null {
  const next = state.tasks.find((t) => t.status === "review" && t.id !== excludeId);
  return next ? next.id : null;
}

export const mockClient: OfficeApi = {
  async getSnapshot() {
    await wait(220);
    return snapshot();
  },

  async selectProject(id) {
    await wait(90);
    if (state.projects.some((p) => p.id === id)) state.activeProjectId = id;
    return snapshot();
  },

  async answerQuestion(questionId, optionId) {
    await wait(120);
    const q = state.brief?.questions.find((item) => item.id === questionId);
    if (q) q.answer = optionId;
    if (state.brief && state.brief.questions.every((item) => item.answer) && !state.brief.locked) {
      state.brief.step = 3;
    }
    return snapshot();
  },

  async toggleScope(itemId) {
    await wait(80);
    const item = state.brief?.scope.find((s) => s.id === itemId);
    if (item) item.selected = !item.selected;
    return snapshot();
  },

  async lockBrief() {
    await wait(260);
    if (!state.brief) return snapshot();
    remember();
    state.brief.locked = true;
    const project = state.projects.find((p) => p.id === state.brief?.projectId);
    if (project) {
      project.phase = "running";
      project.lastActivity = "şimdi";
    }
    state.tasks = state.tasks.map((t) =>
      t.projectId === state.brief?.projectId && t.status === "queued"
        ? { ...t, status: "running", engineId: "codex", requestedAt: stamp() }
        : t,
    );
    const engine = state.engines.find((e) => e.id === "codex");
    if (engine) {
      engine.status = "working";
      engine.taskTitle = "Saha formu: çevrimdışı kuyruk";
    }
    pushEvent("Saha brief'i kilitlendi, ilk görev Codex'e verildi", "saha", "start");
    return snapshot();
  },

  async openTask(taskId) {
    await wait(70);
    state.selectedTaskId = taskId;
    return snapshot();
  },

  async reviewTask(taskId, verdict: Verdict, comment) {
    await wait(200);
    remember();
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return snapshot();
    task.status = verdict === "approve" ? "done" : "rejected";
    if (comment && comment.trim()) {
      task.comments = [
        ...task.comments,
        { id: `c-${Date.now()}`, author: "Sen", text: comment.trim(), at: stamp() },
      ];
    }
    if (verdict === "approve") {
      pushEvent(`${task.title} onaylandı`, task.projectId, "done");
      const project = state.projects.find((p) => p.id === task.projectId);
      if (project) project.lastActivity = "şimdi";
      const engine = state.engines.find((e) => e.id === task.engineId);
      if (engine && engine.status === "waiting") engine.status = "idle";
    } else {
      pushEvent(`${task.title} reddedildi, not eklendi`, task.projectId, "review");
    }
    const next = findNextReview(taskId);
    if (next) state.selectedTaskId = next;
    return snapshot();
  },

  async setEngineStatus(engineId, status) {
    await wait(140);
    const engine = state.engines.find((e) => e.id === engineId);
    if (!engine) return snapshot();
    const turnOff = status === "pause";
    engine.status = turnOff ? "paused" : engine.quotaWeek > 90 ? "waiting" : "idle";
    if (turnOff) engine.taskTitle = undefined;
    pushEvent(
      `${engine.name} ${turnOff ? "duraklatıldı" : "çalışmaya hazır"}`,
      state.activeProjectId,
      "note",
    );
    return snapshot();
  },

  async updateSettings(patch) {
    await wait(120);
    Object.assign(state.settings, patch);
    return snapshot();
  },

  async undoSen() {
    await wait(120);
    if (lastSnapshot) {
      Object.assign(state, clone(lastSnapshot));
      lastSnapshot = null;
    }
    return snapshot();
  },

  async startProject(name, mode) {
    await wait(200);
    remember();
    const id = `p-${Date.now()}`;
    state.projects = [
      ...state.projects,
      {
        id,
        name,
        path: `~/code/${name.toLowerCase().replace(/\s+/g, "-")}`,
        phase: "brief",
        openDecisions: 0,
        lastActivity: "şimdi",
      },
    ];
    state.activeProjectId = id;
    state.brief = {
      ...clone(brief),
      projectId: id,
      step: mode === "new" ? 1 : 2,
      mode,
      locked: false,
      questions: clone(brief.questions).map((q, i) => (i === 0 && mode === "adopt" ? { ...q, answer: undefined } : q)),
    };
    pushEvent(`${name} için brief açıldı`, id, "note");
    return snapshot();
  },
};
