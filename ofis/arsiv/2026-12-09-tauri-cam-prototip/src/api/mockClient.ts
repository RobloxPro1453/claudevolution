import type {
  Agent,
  Attachment,
  ChatMessage,
  NewProjectInput,
  OfficeApi,
  Project,
  ProjectEvent,
  ProjectSettings,
  State,
} from "./types";

/** Demo verisi: tek yerde durur, gerçek motor bağlanınca yalnız client.ts değişir. */

const wait = (ms = 220) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const now = (): string => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

const uid = (p = "id"): string => `${p}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;

const defaultSettings: ProjectSettings = {
  autonomy: "otomatik",
  engine: "claude",
  quotaPolicy: "wait",
  notifyDone: true,
  notifyBlocked: true,
  keepAwake: true,
};

const agents = {
  kasa: [
    {
      id: "a-mirza",
      name: "Mirza",
      role: "Başmimar",
      engine: "Claude Code",
      status: "thinking",
      task: "Teslim planını ve açık kararları güncelliyor",
      progress: 46,
      tone: "violet",
      x: 50,
      y: 15,
      lead: true,
    },
    {
      id: "a-deniz",
      name: "Deniz",
      role: "Kod",
      engine: "Claude Code",
      status: "working",
      task: "Fatura kalemine KDV oranı seçicisini bağlıyor",
      progress: 72,
      tone: "cyan",
      x: 28,
      y: 48,
    },
    {
      id: "a-ada",
      name: "Ada",
      role: "Test",
      engine: "Codex",
      status: "working",
      task: "Fatura ve ödeme testlerini genişletiyor",
      progress: 51,
      tone: "green",
      x: 28,
      y: 83,
    },
    {
      id: "a-efe",
      name: "Efe",
      role: "Arayüz",
      engine: "Antigravity",
      status: "waiting",
      task: "Sırada: para birimi seçici ve boş durum ekranı",
      progress: 24,
      tone: "amber",
      x: 72,
      y: 83,
    },
    {
      id: "a-can",
      name: "Can",
      role: "İnceleme",
      engine: "OpenCode",
      status: "working",
      task: "Ödeme hatırlatma diff'ini okuyor",
      progress: 33,
      tone: "pink",
      x: 72,
      y: 48,
    },
  ] as Agent[],
  yordam: [
    {
      id: "b-mirza",
      name: "Mirza",
      role: "Başmimar",
      engine: "Claude Code",
      status: "waiting",
      task: "Sana bir soru sordu: üç çift bağlantı hangi hedefe gitsin?",
      progress: 42,
      tone: "violet",
      x: 50,
      y: 15,
      lead: true,
    },
    {
      id: "b-deniz",
      name: "Deniz",
      role: "Kod",
      engine: "Codex",
      status: "idle",
      task: "Yönlendirme tablosunu bekliyor",
      progress: 18,
      tone: "cyan",
      x: 30,
      y: 52,
    },
    {
      id: "b-ada",
      name: "Ada",
      role: "Test",
      engine: "Codex",
      status: "idle",
      task: "Bağlantı taraması hazır, kuyrukta",
      progress: 30,
      tone: "green",
      x: 50,
      y: 83,
    },
    {
      id: "b-efe",
      name: "Efe",
      role: "Arayüz",
      engine: "Antigravity",
      status: "waiting",
      task: "404 sayfası taslağı onay bekliyor",
      progress: 55,
      tone: "amber",
      x: 70,
      y: 52,
    },
  ] as Agent[],
  saha: [
    {
      id: "c-mirza",
      name: "Mirza",
      role: "Başmimar",
      engine: "Claude Code",
      status: "idle",
      task: "Özet yazıldı, proje arşivde",
      progress: 100,
      tone: "violet",
      x: 50,
      y: 15,
      lead: true,
    },
    {
      id: "c-deniz",
      name: "Deniz",
      role: "Kod",
      engine: "Codex",
      status: "idle",
      task: "İş emri listesi ve imza akışı",
      progress: 100,
      tone: "cyan",
      x: 30,
      y: 52,
    },
    {
      id: "c-ada",
      name: "Ada",
      role: "Test",
      engine: "Codex",
      status: "idle",
      task: "34 test, hepsi geçti",
      progress: 100,
      tone: "green",
      x: 50,
      y: 83,
    },
    {
      id: "c-efe",
      name: "Efe",
      role: "Arayüz",
      engine: "Antigravity",
      status: "idle",
      task: "Saha formu tek elle kullanılabilir",
      progress: 100,
      tone: "amber",
      x: 70,
      y: 52,
    },
  ] as Agent[],
};

const kasaChat: ChatMessage[] = [
  {
    id: "k1",
    from: "architect",
    text: "Kasa açıldı. Bugünün sırası: KDV oranı seçimi, ödeme hatırlatması, CSV dışa aktarma. İlk ikisi bitince seni durdurmadan ilerliyorum.",
    at: "09:12",
  },
  {
    id: "k2",
    from: "user",
    text: "Hatırlatma e-postasında ikinci ton fazla sert olmasın, müşteriyi korkutmasın.",
    at: "09:20",
  },
  {
    id: "k3",
    from: "architect",
    text: "Not aldım. “Gecikti” tonunu “yeni bir ödeme tarihi belirleyebiliriz” diye yumuşattım; metinler görev notunda duruyor.",
    at: "09:21",
  },
  {
    id: "k4",
    from: "architect",
    text: "Efe para birimi seçicide bekliyor, Deniz'in işi bitince sıraya girecek. Bu arada Ada testleri genişletiyor.",
    at: "10:02",
  },
];

const yordamChat: ChatMessage[] = [
  {
    id: "y1",
    from: "architect",
    text: "42 eski bağlantıyı yeni yapıya eşledim. Üçü iki ayrı hedefe gidiyor: /eski/yardim, /eski/yardim/sss ve /eski/destek.",
    at: "09:48",
  },
  {
    id: "y2",
    from: "architect",
    text: "Hangisine yönlendireyim? “Hepsi /destek” dersen üçünü de oraya alır, kalan 39'a dokunmam.",
    at: "09:49",
  },
];

const sahaChat: ChatMessage[] = [
  {
    id: "s1",
    from: "architect",
    text: "Saha bitti. İş emri listesi, tek elle imza akışı ve çevrimdışı kuyruk çalışıyor. Tip denetimi temiz, 34 testin tamamı geçti.",
    at: "Dün 17:40",
  },
  {
    id: "s2",
    from: "architect",
    text: "İlk sürümde olmayan tek şey harita görünümü. Onu sonraki tura bıraktım, brief'e not düştüm.",
    at: "Dün 17:41",
  },
  {
    id: "s3",
    from: "user",
    text: "Harita sonraki tura kalsın, iyi iş.",
    at: "Dün 18:02",
  },
  {
    id: "s4",
    from: "architect",
    text: "Aldım. Proje arşivde; devam etmek istersen buraya yazman yeter, kaldığımız yerden açarım.",
    at: "Dün 18:03",
  },
];

const kasaEvents: ProjectEvent[] = [
  { id: "e1", at: "10:32", text: "Deniz: KDV seçici bağlandı, test bekliyor", tone: "info" },
  { id: "e2", at: "10:14", text: "Ada: 6 yeni fatura testi eklendi", tone: "ok" },
  { id: "e3", at: "09:58", text: "Can: ödeme hatırlatma diff'i incelendi, 1 not", tone: "info" },
  { id: "e4", at: "09:41", text: "Mirza: yarınki teslim için iki karar çıkardı", tone: "warn" },
];

const yordamEvents: ProjectEvent[] = [
  { id: "f1", at: "09:49", text: "Mirza senden karar bekliyor: üç bağlantı", tone: "warn" },
  { id: "f2", at: "09:31", text: "Ada: 42 bağlantının taraması bitti", tone: "ok" },
];

const projects: Project[] = [
  {
    id: "kasa",
    name: "Kasa",
    path: "~/projeler/kasa",
    phase: "running",
    progress: 64,
    days: 3,
    agents: clone(agents.kasa),
    chat: clone(kasaChat),
    settings: { ...defaultSettings },
    events: clone(kasaEvents),
  },
  {
    id: "yordam",
    name: "Yordam",
    path: "~/projeler/yordam",
    phase: "waiting",
    progress: 31,
    days: 2,
    agents: clone(agents.yordam),
    chat: clone(yordamChat),
    settings: { ...defaultSettings, engine: "codex", quotaPolicy: "api" },
    events: clone(yordamEvents),
  },
  {
    id: "saha",
    name: "Saha",
    path: "~/projeler/saha",
    phase: "done",
    progress: 100,
    days: 12,
    agents: clone(agents.saha),
    chat: clone(sahaChat),
    settings: { ...defaultSettings, engine: "codex" },
    events: [
      { id: "g1", at: "Dün 17:40", text: "Proje tamamlandı, 34 test geçti", tone: "ok" },
      { id: "g2", at: "Dün 16:22", text: "Çevrimdışı kuyruk son kez denendi", tone: "ok" },
    ],
  },
];

const state: State = {
  user: { name: "Yasin", initials: "Y" },
  projects: clone(projects),
  activeProjectId: "kasa",
  engines: [
    { id: "claude", name: "Claude Code", vendor: "Anthropic" },
    { id: "codex", name: "Codex", vendor: "OpenAI" },
    { id: "antigravity", name: "Antigravity", vendor: "Google" },
    { id: "opencode", name: "OpenCode", vendor: "Açık kaynak" },
  ],
  quota: { five: 62, week: 41, spendToday: 2.4, dailyCap: 5 },
};

function snapshot(): State {
  return clone(state);
}

function active(): Project | undefined {
  return state.projects.find((p) => p.id === state.activeProjectId);
}

function pushChat(project: Project, message: ChatMessage): void {
  project.chat.push(message);
}

function pushEvent(project: Project, text: string, tone: ProjectEvent["tone"]): void {
  project.events.unshift({ id: uid("e"), at: now(), text, tone });
}

export const mockClient: OfficeApi = {
  async getState() {
    await wait(320);
    return snapshot();
  },

  async selectProject(id) {
    await wait(90);
    if (state.projects.some((p) => p.id === id)) state.activeProjectId = id;
    return snapshot();
  },

  async createProject(input: NewProjectInput) {
    await wait(420);
    const chosen = Object.values(input.answers);
    const project: Project = {
      id: uid("p"),
      name: input.name.trim(),
      path: input.path.trim() || `~/projeler/${input.name.trim().toLowerCase()}`,
      phase: "running",
      progress: 4,
      days: 0,
      agents: [
        {
          id: uid("a"),
          name: "Mirza",
          role: "Başmimar",
          engine: "Claude Code",
          status: "thinking",
          task: "Kapsamı üç işe böldü, sırayı kuruyor",
          progress: 12,
          tone: "violet",
          x: 50,
          y: 15,
          lead: true,
        },
        {
          id: uid("a"),
          name: "Deniz",
          role: "Kod",
          engine: "Codex",
          status: "working",
          task: "İlk dilimi yazıyor",
          progress: 20,
          tone: "cyan",
          x: 28,
          y: 48,
        },
        {
          id: uid("a"),
          name: "Ada",
          role: "Test",
          engine: "Codex",
          status: "idle",
          task: "İlk teste hazırlanıyor",
          progress: 8,
          tone: "green",
          x: 50,
          y: 83,
        },
        {
          id: uid("a"),
          name: "Efe",
          role: "Arayüz",
          engine: "Antigravity",
          status: "idle",
          task: "Ekran taslağını çıkaracak",
          progress: 6,
          tone: "amber",
          x: 72,
          y: 48,
        },
      ],
      chat: [
        {
          id: uid("m"),
          from: "architect",
          text: `${input.name.trim()} için kapsamı çıkardım. ${chosen[0] ? `Hedef kitle: ${chosen[0]}.` : ""} ${chosen[1] ? `İlk sürüm: ${chosen[1]}.` : ""} Klasörü ve planı hazırladım; Deniz ilk dilimi yazıyor.`,
          at: now(),
        },
        ...(input.note?.trim()
          ? [
              {
                id: uid("m"),
                from: "architect" as const,
                text: `Notunu plana ekledim: “${input.note.trim()}”. İş sırasını buna göre güncelledim.`,
                at: now(),
              },
            ]
          : []),
      ],
      settings: { ...defaultSettings },
      events: [
        { id: uid("e"), at: now(), text: "Proje oluşturuldu, ilk dilim başladı", tone: "ok" },
      ],
    };
    state.projects = [project, ...state.projects];
    state.activeProjectId = project.id;
    return snapshot();
  },

  async sendMessage(projectId, text: string, attachments?: Attachment[]) {
    await wait(260);
    const project = state.projects.find((p) => p.id === projectId);
    if (!project) return snapshot();

    pushChat(project, {
      id: uid("m"),
      from: "user",
      text,
      at: now(),
      attachments: attachments?.length ? attachments : undefined,
    });

    const answer = ((): string => {
      if (project.phase === "done") {
        return "Ekledim. Proje arşivde ama bu notu bir sonraki turun başına aldım; devam dediğinde ilk bu maddeyle açacağım.";
      }
      if (project.phase === "paused") {
        return "Notu kuyruğa aldım. Proje duraklatılmış durumda; sürdürdüğünde ilk bu maddeye bakacağım.";
      }
      if (project.phase === "waiting") {
        project.phase = "running";
        project.progress = Math.min(99, project.progress + 4);
        return "Anlaşıldı, yönü buna göre düzeltiyorum. Seni durdurmadan devam ediyorum; iş bitince özet geçeceğim.";
      }
      const lower = text.toLowerCase();
      project.progress = Math.min(99, project.progress + 1);
      if (lower.includes("durdur") || lower.includes("bekle")) {
        project.phase = "paused";
        return "Durdurdum. Açık işler güvenli noktada bekliyor; devam dediğinde kaldığı yerden sürerim.";
      }
      if (lower.includes("hız") || lower.includes("acele")) {
        return "Sırayı sıkıştırdım: arayüz işini öne aldım, testleri paralel koşturuyorum.";
      }
      return "Not aldım. En yakın işin kabul ölçütlerine ekledim; sonuç çıkınca burada göreceksin.";
    })();

    pushChat(project, { id: uid("m"), from: "architect", text: answer, at: now() });
    pushEvent(project, "Sen bir not bıraktın, plan güncellendi", "info");
    return snapshot();
  },

  async setProjectPhase(projectId, phase) {
    await wait(160);
    const project = state.projects.find((p) => p.id === projectId);
    if (!project || project.phase === "done") return snapshot();
    if (phase === "pause" && project.phase !== "paused") {
      project.phase = "paused";
      pushEvent(project, "Proje duraklatıldı", "warn");
    }
    if (phase === "resume" && project.phase === "paused") {
      project.phase = "running";
      pushEvent(project, "Proje sürdürüldü", "ok");
    }
    return snapshot();
  },

  async updateSettings(projectId, patch) {
    await wait(120);
    const project = state.projects.find((p) => p.id === projectId);
    if (project) project.settings = { ...project.settings, ...patch };
    return snapshot();
  },
};

/** Eski sürümden kalan yardımcı: aktif projeyi dışa açmak gerekirse. */
export function activeProject(): Project | undefined {
  return active();
}
