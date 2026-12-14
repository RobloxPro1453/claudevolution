// Adaptif niyet mülakatı: ilk isteğin karmaşıklığına göre soru derinliğini
// ayarlar, istekte zaten cevaplanmış soruyu sormaz, söylenmeyen ama beklenen
// ihtiyaçları çıkarır ve kapsam tavanını SHA-256 ile kilitler. Saf ve
// belirlenimcidir: dosya okumaz, ağa çıkmaz, saat kullanmaz. (Kilit dosyasına
// yazma/okuma CLI katmanındadır; buradaki buildSpecLock/verifySpecLock yalnız
// yük nesnesini kurar ve doğrular.)
//
// Akış: assessComplexity -> nextQuestion* -> extractImplicitNeeds ->
//       lockSpec -> buildSpecLock/verifySpecLock -> verifyCoverage.
import { createHash } from "node:crypto";
import { targetFor } from "./target.js";

export const MAX_QUESTIONS = 7;
export const MAX_OPTIONS = 7;
export const LEVELS = Object.freeze(["basit", "orta", "karmasik"]);

const lower = (s) => String(s ?? "").toLocaleLowerCase("tr");
const flat = (v) => (Array.isArray(v) ? v.join("\n") : String(v ?? ""));
const toList = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
const uniq = (list) => [...new Set(list.map((x) => String(x ?? "").trim()).filter(Boolean))];
const round1 = (n) => Math.round(n * 10) / 10;

// Metinde geçen ilk terim (Türkçe küçük harf); yoksa null.
function firstHit(hay, terms) {
    for (const term of terms) {
        const w = lower(term);
        if (w && hay.includes(w)) return term;
    }
    return null;
}

// Aynı terimi iki kez saymayan eşleşme sayısı.
function countHits(hay, terms) {
    let n = 0;
    const seen = new Set();
    for (const term of terms) {
        const w = lower(term);
        if (w && !seen.has(w) && hay.includes(w)) {
            seen.add(w);
            n++;
        }
    }
    return n;
}

// ---------------------------------------------------------------------------
// 1. Karmaşıklık ölçümü
// ---------------------------------------------------------------------------

const FILE_RE = /[\w./-]+\.(?:ts|tsx|js|jsx|mjs|cjs|py|rs|go|java|cs|rb|php|sql|json|csv|tsv|ya?ml|toml|md|html|css|scss|vue|svelte)\b/giu;
const PATH_RE = /(?:^|\s)(?:[\w.-]+\/)+[\w.-]+/gu;
const FORMAT_RE = /\b(?:json|csv|tsv|xml|yaml|yml|excel|xlsx|pdf|markdown|parquet)\b/giu;

const TECH_TERMS = [
    "react", "vue", "svelte", "angular", "next.js", "node", "express", "nest", "django", "flask",
    "fastapi", "python", "rust", "tauri", "electron", "typescript", "javascript", "tailwind", "vite",
    "postgres", "postgresql", "mysql", "sqlite", "mongodb", "redis", "docker", "kubernetes", "aws",
    "azure", "gcp", "firebase", "supabase", "graphql", "grpc", "deno", "bun", "swift", "kotlin",
    "flutter", "react native", "java", "spring", "c#", ".net"
];

const UNCERTAINTY_TERMS = [
    "belki", "galiba", "sanırım", "sanıyorum", "emin değilim", "bilmiyorum", "karar veremedim",
    "muhtemelen", "olabilir", "falan", "filan", "yaklaşık", "bir şekilde", "nasıl olursa",
    "net değil", "tam bilmiyorum", "orası belirsiz", "gibi", "benzeri", "tarzında", "acaba"
];

const INTEGRATION_TERMS = [
    "api", "entegrasyon", "webhook", "oauth", "stripe", "ödeme", "deploy", "dağıt", "yayınla",
    "sunucu", "docker", "kubernetes", "ci/cd", "github actions", "vercel", "netlify", "cloudflare",
    "aws", "firebase", "senkron", "e-posta", "smtp", "imap", "telegram", "slack", "whatsapp",
    "google takvim", "takvim", "notion", "jira"
];

const SECURITY_DATA_TERMS = [
    "şifre", "parola", "giriş", "oturum", "yetki", "rol", "hesap", "gizli", "gizlilik",
    "kişisel veri", "kvkk", "gdpr", "şifrele", "token", "izin", "veritabanı", "veri tabanı",
    "sqlite", "postgres", "mysql", "müşteri", "sağlık", "kredi kartı", "yedek", "kimlik"
];

const PLATFORM_TERMS = {
    windows: ["windows", "win32", "win64"],
    macos: ["macos", "mac os", "osx"],
    linux: ["linux", "ubuntu", "debian"],
    web: ["web", "tarayıcı", "browser", "site"],
    mobil: ["mobil", "android", "ios", "iphone", "ipad"],
    masaustu: ["masaüstü", "masaustu", "desktop", "exe"]
};

// İsteğin karmaşıklığı: sinyal sayıları, seviye ve soru bütçesi (1-7).
export function assessComplexity(request) {
    const raw = String(request ?? "");
    const t = lower(raw);

    const files = uniq([
        ...(raw.match(FILE_RE) || []),
        ...(raw.match(PATH_RE) || []),
        ...(raw.match(FORMAT_RE) || [])
    ].map((s) => s.trim())).length;
    const tech = countHits(t, TECH_TERMS);
    const uncertainty = countHits(t, UNCERTAINTY_TERMS);
    const integration = countHits(t, INTEGRATION_TERMS);
    const securityData = countHits(t, SECURITY_DATA_TERMS);
    const platforms = Object.keys(PLATFORM_TERMS).filter((id) => PLATFORM_TERMS[id].some((w) => t.includes(lower(w)))).length;

    // Katkılar: dosya 0.5, teknoloji 1, belirsizlik 1, entegrasyon 1.5,
    // güvenlik/veri 1.5, çoklu platform (n-1)*2. Her biri tavanlı.
    const score = round1(
        Math.min(4, files) * 0.5 +
        Math.min(4, tech) * 1 +
        Math.min(3, uncertainty) * 1 +
        Math.min(3, integration) * 1.5 +
        Math.min(3, securityData) * 1.5 +
        Math.min(4, Math.max(0, platforms - 1) * 2)
    );

    const level = score >= 7 ? "karmasik" : score >= 3 ? "orta" : "basit";
    const questionBudget = level === "basit"
        ? (score >= 1 ? 2 : 1)
        : level === "orta"
            ? (score >= 6 ? 4 : 3)
            : Math.min(MAX_QUESTIONS, 5 + Math.min(2, Math.floor((score - 7) / 2)));

    return {
        level,
        score,
        questionBudget,
        signals: { files, tech, uncertainty, integration, securityData, platforms }
    };
}

// ---------------------------------------------------------------------------
// 2. Sıradaki soru
// ---------------------------------------------------------------------------

// "X gibi" / "like X": benzetilen programın adı. Hangi yanının kastedildiği
// ayrı sorulur; adın kendisi cevap değildir.
function likeWhat(request) {
    const m = String(request ?? "").match(/([A-ZÇĞİÖŞÜ][\w.+-]*(?:\s+[A-ZÇĞİÖŞÜ][\w.+-]*)?)\s+(?:gibi|benzeri|tarzı|tarzında)|like\s+([A-Z][\w.+-]*)/u);
    return m ? (m[1] || m[2]).trim() : null;
}

const BANK = [
    {
        id: "goal",
        text: "Bu program en çok hangi işi yapacak?",
        options: [
            "Not ve fikir tutmak",
            "Görev ve plan takibi",
            "Dosya veya içerik düzenlemek",
            "Veri hesaplamak/dönüştürmek",
            "Başka bir iş (yazın)"
        ],
        allowFreeText: true,
        safeDefault: "Not ve fikir tutmak",
        answeredBy: ["not defteri", "notlar", "görev", "plan", "dosya", "dönüştür", "hesap", "takip", "çizim", "tablo", "sohbet"]
    },
    {
        id: "users",
        text: "Kim kullanacak?",
        options: ["Sadece ben", "Ben ve ekibim (2-10)", "Tüm şirket", "Müşteriler / herkese açık", "Başka (yazın)"],
        allowFreeText: true,
        safeDefault: "Sadece ben",
        answeredBy: ["sadece ben", "ekip", "şirket", "müşteri", "herkes", "kullanıcılar"]
    },
    {
        id: "platform",
        text: "Nerede çalışacak?",
        options: ["Windows masaüstü", "macOS", "Linux", "Web (tarayıcı)", "Mobil (Android/iOS)", "Hem masaüstü hem web"],
        allowFreeText: false,
        safeDefault: "Windows masaüstü",
        answeredBy: ["windows", "macos", "linux", "web", "tarayıcı", "android", "ios", "mobil", "masaüstü"]
    },
    {
        id: "data",
        text: "Veriler nerede dursun?",
        options: [
            "Sadece bu bilgisayarda (dosya/SQLite)",
            "Bulutta (hesap açar)",
            "Kendi sunucumda",
            "Paylaşılan ağ klasöründe",
            "Emin değilim, sen seç"
        ],
        allowFreeText: false,
        safeDefault: "Sadece bu bilgisayarda (dosya/SQLite)",
        answeredBy: ["sqlite", "veritabanı", "veri tabanı", "dosya", "bulut", "sunucu", "yerel", "local"]
    },
    {
        id: "security",
        text: "Giriş, şifre veya yetki olacak mı?",
        options: ["Hayır, giriş yok", "Basit şifre", "Kullanıcı hesapları ve roller", "Kurumsal giriş (SSO)", "Emin değilim"],
        allowFreeText: false,
        safeDefault: "Hayır, giriş yok",
        answeredBy: ["giriş", "şifre", "oturum", "yetki", "rol", "sso", "hesap"]
    },
    {
        id: "integration",
        text: "Başka bir sistemle bağlantı gerekli mi?",
        options: ["Hayır, tek başına çalışsın", "E-posta/bildirim", "Ödeme (Stripe vb.)", "Başka bir API/webhook", "Henüz bilmiyorum"],
        allowFreeText: false,
        safeDefault: "Hayır, tek başına çalışsın",
        answeredBy: ["api", "entegrasyon", "webhook", "stripe", "ödeme", "oauth", "e-posta"]
    },
    {
        id: "scope",
        text: "v1'de kesin olması gereken en önemli 3 şey ne?",
        options: [
            "Ana iş akışı + kayıt",
            "Ana iş akışı + arama",
            "Ana iş akışı + dışa aktarma",
            "Hepsi (yazın)"
        ],
        allowFreeText: true,
        safeDefault: "Ana iş akışı + kayıt",
        answeredBy: []
    },
    {
        id: "offline",
        text: "İnternet olmadan da çalışsın mı?",
        options: ["Evet, tamamen çevrimdışı", "Hayır, internet gerekli", "Temel işler çevrimdışı olsun"],
        allowFreeText: false,
        safeDefault: "Evet, tamamen çevrimdışı",
        answeredBy: ["çevrimdışı", "offline", "internetsiz", "internet gerekli"]
    }
];

const openQuestion = (id, text, safeDefault, alternative) => ({ id, text, safeDefault, options: [safeDefault, alternative], allowFreeText: true });
const PROJECT = [
    openQuestion("goal", "Hangi örnek girdiden hangi sonucu bekliyorsun?", "İstekteki ana akış", "Başka bir örnek"),
    openQuestion("platform", "Çıktı hangi ortamda kullanılacak?", "Projenin hedef ortamı", "Farklı bir ortam"),
    openQuestion("evidence", "Başarıyı hangi örnekle sınayalım?", "Projenin kendi doğrulaması", "Özel kabul örneği")
];
const bankFor = (request, target = targetFor(request)) => !request || target.check === "window" ? BANK : PROJECT;
export const BANK_IDS = new Set([...BANK, ...PROJECT].map((q) => q.id));
const UNSURE_RE = /^(emin değilim|bilmiyorum|henüz bilmiyorum|karar veremedim|net değil|orası belirsiz)(?:\s*(?:[,;:\-—]\s*)?(sen seç|sen karar ver|fark etmez))?$/iu;

// "Bilmiyorum / emin değilim" cevabı: açık soru değil, soruya uygun güvenli
// varsayılanda geçilebilecek bir cevap.
export function isUnsureAnswer(value) {
    return typeof value === "string" && UNSURE_RE.test(value.trim());
}

// Banka sorusunun (ya da like sorusunun) güvenli varsayılanı; soru yoksa null.
export function safeDefaultFor(id, request, target) {
    if (id === "like") return "Çalışma şekli (dosyalar, kısayollar)";
    const q = bankFor(request, target).find(b => b.id === id) || BANK.find(b => b.id === id);
    return q && q.safeDefault ? q.safeDefault : null;
}

function likeQuestion(name) {
    return {
        id: "like",
        text: `"${name} gibi" derken en çok hangisi önemli?`,
        options: [
            "Görünüşü ve düzeni",
            "Çalışma şekli (dosyalar, kısayollar)",
            "Belirli bir özelliği",
            "Fiyat/abonelik modeli",
            "Hız ve hafiflik",
            "Başka (yazın)"
        ],
        allowFreeText: true,
        safeDefault: "Çalışma şekli (dosyalar, kısayollar)",
        answeredBy: []
    };
}

function questionText(id) {
    if (id === "like") return '"X gibi" derken kastedilen yan';
    const q = BANK.find((b) => b.id === id);
    return q ? q.text : String(id ?? "");
}

function hasAnswer(answers, id) {
    const v = answers[id];
    return v !== undefined && v !== null && String(v).trim() !== "";
}

function countAnswered(answers) {
    return Object.keys(answers).filter((id) => (BANK_IDS.has(id) || id === "like") && hasAnswer(answers, id)).length;
}

function answeredInRequest(q, request) {
    if (!q.answeredBy || !q.answeredBy.length) return false;
    const t = lower(request);
    return q.answeredBy.some((w) => t.includes(lower(w)));
}

// Sıradaki soru. `state`: { answers, asked, questionBudget, exclude? }.
// İstekte ya da `answers` içinde cevaplanmış soru atlanır; bütçe dolunca
// done:true döner. `exclude` listesindeki soru (ör. kartta zaten sorulan
// "like") bütçeden sayılmadan atlanır, iki kez çıkmaz.
// Girdi değiştirilmez (saf).
export function nextQuestion(state = {}, request = "") {
    const s = state && typeof state === "object" ? state : {};
    const answers = s.answers && typeof s.answers === "object" ? s.answers : {};
    const asked = Array.isArray(s.asked) ? s.asked.map((x) => String(x)) : [];
    const excluded = new Set([...(Array.isArray(s.exclude) ? s.exclude : []), ...(Array.isArray(s.excludeIds) ? s.excludeIds : [])].map((x) => String(x)));
    const auto = assessComplexity(request);
    const given = Number(s.questionBudget);
    const budget = Number.isFinite(given)
        ? Math.max(0, Math.min(MAX_QUESTIONS, Math.floor(given)))
        : auto.questionBudget;
    const askedCount = asked.length || countAnswered(answers);
    const base = { id: null, question: null, options: [], allowFreeText: false, safeDefault: null, done: false, budget, asked: askedCount, remaining: Math.max(0, budget - askedCount) };

    if (askedCount >= budget) return { ...base, done: true };

    const like = likeWhat(request);
    const target = s.target || targetFor(request);
    const bank = bankFor(request, target);
    const list = like && bank === BANK ? [likeQuestion(like), ...bank] : bank;

    for (const q of list) {
        if (q.id === "platform" && (target.platform || /\b(?:windows|linux|macos|android|ios)\b/i.test(request))) continue;
        if (excluded.has(q.id)) continue;
        if (asked.includes(q.id)) continue;
        if (hasAnswer(answers, q.id)) continue;
        if (q.id !== "like" && answeredInRequest(q, request)) continue;
        return {
            ...base,
            id: q.id,
            question: q.text,
            options: q.options.slice(0, MAX_OPTIONS),
            allowFreeText: !!q.allowFreeText,
            safeDefault: q.safeDefault ?? null,
            remaining: Math.max(0, budget - askedCount - 1)
        };
    }
    return { ...base, done: true };
}

// ---------------------------------------------------------------------------
// 3. Söylenmeyen ihtiyaçlar
// ---------------------------------------------------------------------------

const UI_TERMS = ["ekran", "arayüz", "pencere", "buton", "form", "sayfa", "tasarım", "görünüm", "uygulama", "masaüstü", "web", "mobil", "tarayıcı", "program"];
const DATA_TERMS = ["kaydet", "not", "dosya", "veri", "veritaban", "sqlite", "json", "günlük", "müşteri", "sipariş", "görev", "liste", "arşiv", "ayar"];
const SENSITIVE_TERMS = ["şifre", "parola", "gizli", "kişisel", "müşteri", "ödeme", "kart", "sağlık", "hesap", "oturum", "token", "kvkk", "gdpr", "e-posta"];
const EDIT_TERMS = ["düzenle", "sil", "taşı", "not", "görev", "liste", "dosya", "kaydet", "form", "değiştir"];
const SCALE_TERMS = ["binlerce", "milyon", "büyük veri", "ölçek", "ekip", "şirket", "herkes", "müşteri", "sipariş", "arşiv", "günlük"];
const BACKUP_TERMS = ["günlük", "uzun", "arşiv", "müşteri", "sipariş", "aylık", "yıllık", "kayıt", "yedek"];

// Katalog sırası sabittir: aynı istek aynı E1..En kimliklerini verir.
const NEED_CATALOGUE = [
    {
        text: "Boş sonuç, hata ve yükleme durumu ayrı ayrı, sade dille gösterilir; hiçbiri sessizce geçilmez",
        detect(ctx) {
            const ui = firstHit(ctx, UI_TERMS);
            return ui
                ? { confidence: 0.85, why: `istek "${ui}" diyor: ekranın boş, yükleme ve hata hâli görünür olmalı` }
                : { confidence: 0.65, why: "her teslimde boş ve hata durumu denenir; sessiz hata kabul edilmez" };
        }
    },
    {
        text: "Kapatma, çökme ya da elektrik kesintisinde yazılan veri kaybolmaz (otomatik kayıt, bölünmez yazma)",
        detect(ctx) {
            const hit = firstHit(ctx, DATA_TERMS);
            return hit ? { confidence: 0.85, why: `istek "${hit}" içeriyor: kalıcı veri var, kapanışta kaybolmamalı` } : null;
        }
    },
    {
        text: "Gizli ve kişisel veri ekranda/logda görünmez, izinsiz dışarı çıkmaz",
        detect(ctx) {
            const hit = firstHit(ctx, SENSITIVE_TERMS);
            if (hit) return { confidence: 0.85, why: `istek "${hit}" diyor: hassas veri sızıntısı yasak` };
            const data = firstHit(ctx, DATA_TERMS);
            return data ? { confidence: 0.6, why: `istek "${data}" verisi tutuyor: dışarı sızmamalı, loglarda görünmemeli` } : null;
        }
    },
    {
        text: "Yazılar okunaklı (kontrast yeterli), klavyeyle gezilebilir, ekran okuyucu etiketleri var",
        detect(ctx) {
            const ui = firstHit(ctx, UI_TERMS);
            const cli = /(cli|komut satırı|betik|terminal|script)/u.test(ctx);
            return ui && !cli ? { confidence: 0.75, why: `istek "${ui}" diyor: arayüz herkesin kullanabileceği kadar okunaklı olmalı` } : null;
        }
    },
    {
        text: "Yanlış işlem geri alınabilir (Ctrl+Z / geri al düğmesi); silme önce onay ister",
        detect(ctx) {
            const hit = firstHit(ctx, EDIT_TERMS);
            return hit ? { confidence: 0.75, why: `istek "${hit}" diyor: yanlış bir işlem geri alınabilmeli` } : null;
        }
    },
    {
        text: "Kayıt sayısı binlere çıkınca donmaz; listeler aranır ve sayfalanır",
        detect(ctx) {
            const scale = firstHit(ctx, SCALE_TERMS);
            if (scale) return { confidence: 0.75, why: `istek "${scale}" diyor: veri büyüyecek, liste baştan çökmemeli` };
            const data = firstHit(ctx, DATA_TERMS);
            return data ? { confidence: 0.6, why: `istek "${data}" tutuyor: kayıt sayısı büyüyebilir` } : null;
        }
    },
    {
        text: "Teslim tek .exe dosyasıdır",
        detect(ctx) {
            return /\b(?:tek|single)\s+\.?exe\b(?!\s+(?:olmasın|istemiyorum|gerekmiyor|şart değil))/.test(ctx) ? { confidence: 1, why: "istek tek dosya belirtiyor" } : null;
        }
    },
    {
        text: "İnternet kesilince temel işler sürer; çevrimdışı hata değil normal durumdur",
        detect(ctx, answers) {
            const data = lower(answers.data);
            const offlineAnswer = lower(answers.offline);
            if (/(hayır|internet gerekli)/u.test(offlineAnswer)) return null;
            const local = firstHit(ctx, ["masaüstü", "windows", "yerel", "local", "dosya", "sqlite", "çevrimdışı", "offline", "internetsiz"]);
            if (!local) return null;
            const online = /(bulut|sunucu|çevrimiçi|online)/u.test(ctx) || /(bulut|sunucu)/u.test(data);
            if (online && !/(çevrimdışı|offline|internetsiz)/u.test(ctx)) return null;
            return { confidence: 0.7, why: `istek "${local}" diyor: internet kesintisi işi durdurmamalı` };
        }
    },
    {
        text: "Veriyi dışa aktarma/yedekleme var (JSON/CSV); kilitlenme veriyi hapsetmez",
        detect(ctx) {
            const data = firstHit(ctx, DATA_TERMS);
            if (!data || !firstHit(ctx, BACKUP_TERMS)) return null;
            return { confidence: 0.65, why: `istek "${data}" verisi biriktiriyor: dışa aktarma olmadan veri hapsolmamalı` };
        }
    },
    {
        text: "Her ana akış teslimden önce çalıştırılıp kanıtlanır; 'çalışıyor' demek yetmez",
        detect() {
            return { confidence: 0.6, why: "teslimin parçası: denenmemiş akış bitmiş sayılmaz" };
        }
    }
];

// İstekten (ve cevaplardan) çıkarılabilen, söylenmeyen ihtiyaçlar. Uydurma
// özellik eklenmez: her maddenin `why` alanı istekteki izi gösterir.
export function extractImplicitNeeds(request, answers = {}) {
    if (targetFor(request).check !== "window") return [];
    const ans = answers && typeof answers === "object" ? answers : {};
    const ctx = lower(`${flat(request)} ${Object.values(ans).map((v) => flat(v)).join(" ")}`);
    const out = [];
    for (const entry of NEED_CATALOGUE) {
        let found = null;
        try { found = entry.detect(ctx, ans); } catch (_) { found = null; }
        if (!found) continue;
        out.push({
            id: `E${out.length + 1}`,
            text: entry.text,
            confidence: Math.max(0, Math.min(1, Number(found.confidence) || 0)),
            why: String(found.why || "")
        });
    }
    return out;
}

// ---------------------------------------------------------------------------
// 4. SPEC kilidi
// ---------------------------------------------------------------------------

const sha256Hex = (text) => createHash("sha256").update(String(text), "utf8").digest("hex");

function answerLabel(id, value, request) {
    if (typeof value === "number") {
        const q = id === "like" ? null : bankFor(request).find((b) => b.id === id);
        if (q && q.options[value] !== undefined) return q.options[value];
    }
    return flat(value);
}

function openEntry(o) {
    if (typeof o === "string") return o.trim();
    if (o && typeof o === "object") return String(o.text || o.question || o.id || "").trim();
    return "";
}

function collectOpenQuestions(answers, scope, unsureAsDefault = false) {
    const out = [];
    for (const o of [...toList(scope.openQuestions), ...toList(answers.openQuestions)]) {
        const v = openEntry(o);
        if (v) out.push(v);
    }
    for (const [id, value] of Object.entries(answers)) {
        if (id === "openQuestions") continue;
        const label = questionText(id);
        if (value === null || value === undefined || (typeof value === "string" && !value.trim())) {
            out.push(`${label} — cevap yok`);
        } else if (isUnsureAnswer(value) && !unsureAsDefault) {
            out.push(`${label} — ${value.trim()}`);
        }
    }
    return uniq(out);
}

// Güvenli varsayılanla geçilen sorular: "bilmiyorum" açık soru değildir,
// soruya uygun güvenli varsayılan yazılır ve kilidi bloklamaz.
function collectDefaultedQuestions(answers, unsureAsDefault = false, request) {
    if (!unsureAsDefault) return [];
    const out = [];
    for (const [id, value] of Object.entries(answers)) {
        if (id === "openQuestions") continue;
        if (!isUnsureAnswer(value)) continue;
        const label = questionText(id);
        const safe = safeDefaultFor(id, request) || "güvenli varsayılan";
        out.push(`${label} — ${value.trim()} → varsayılan: ${safe} (varsayılanla geçildi)`);
    }
    return uniq(out);
}

function renderSpec({ request, answers, needs, v1, v2, openQuestions, defaultedQuestions = [], locked }) {
    const answerRows = Object.keys(answers)
        .filter((id) => id !== "openQuestions")
        .sort()
        .map((id) => `- ${questionText(id)} → ${answerLabel(id, answers[id], request)}`);
    const needRows = needs.map((n) => `- [E:${n.id}] ${n.text}`);
    return [
        `# ${locked ? "Kilitli SPEC" : "SPEC (kilit bekliyor)"}`,
        ``,
        `İstek: "${flat(request)}"`,
        ``,
        `## Kapsam (v1 — kesin)`,
        ...(v1.length ? v1.map((x) => `- ${x}`) : ["- (tanımlanmadı)"]),
        ``,
        `## Park (v2 — sonra)`,
        ...(v2.length ? v2.map((x) => `- ${x}`) : ["- (boş)"]),
        ``,
        `## Cevaplar`,
        ...(answerRows.length ? answerRows : ["- (henüz cevap yok)"]),
        ``,
        `## Söylenmeyen ama beklenen ihtiyaçlar`,
        ...(needRows.length ? needRows : ["- (yok)"]),
        ``,
        `## Açık sorular`,
        ...(openQuestions.length ? openQuestions.map((q) => `- ${q}`) : ["- (yok)"]),
        ``,
        `## Varsayılanla geçildi`,
        ...(defaultedQuestions.length ? defaultedQuestions.map((q) => `- ${q}`) : ["- (yok)"]),
        ``,
        `## Durum`,
        `- Kilit: ${locked ? "kilitli (SHA-256)" : `açık — ${openQuestions.length} soru cevapsız`}`,
        ``
    ].join("\n");
}

// SPEC'i kilitler. Açık soru varsa locked:false ve sha256:null; hepsi
// kapalıysa spec SHA-256 ile mühürlenir. Kapsam eksiği onayı durdurur
// (coverageOk:false) ama kilidi tek başına açmaz.
// unsureAsDefault (varsayılan:true; scope.unsureAsDefault da olur):
// "emin değilim/bilmiyorum" cevapları açık soru sayılmaz, soruya uygun
// güvenli varsayılanla "varsayılanla geçildi" listesine düşer ve kilidi
// bloklamaz. false verilirse eski davranış (açık soru, kilit yok) korunur.
export function lockSpec({ request = "", answers = {}, needs = [], scope = {}, unsureAsDefault } = {}) {
    const req = flat(request);
    const ans = answers && typeof answers === "object" ? answers : {};
    const s = scope && typeof scope === "object" ? scope : {};
    const useDefault = unsureAsDefault !== undefined
        ? !!unsureAsDefault
        : typeof s.unsureAsDefault === "boolean" ? s.unsureAsDefault : true;
    const list = Array.isArray(needs) && needs.length ? needs.filter(Boolean) : extractImplicitNeeds(req, ans);

    const v1 = uniq([...toList(s.v1), ...toList(s.items), ...toList(s.ceiling && s.ceiling.v1)]);
    const v2 = uniq([...toList(s.v2), ...toList(s.park), ...toList(s.ceiling && s.ceiling.v2)]);
    const planText = flat(s.plan ?? s.planText ?? s.text ?? "");
    const openQuestions = collectOpenQuestions(ans, s, useDefault);
    const defaultedQuestions = collectDefaultedQuestions(ans, useDefault, req);
    const locked = openQuestions.length === 0;
    const displayAnswers = { ...ans };
    if (useDefault) {
        for (const [id, value] of Object.entries(ans)) {
            if (isUnsureAnswer(value)) {
                const safe = safeDefaultFor(id, req);
                if (safe) displayAnswers[id] = safe;
            }
        }
    }
    const spec = renderSpec({ request: req, answers: displayAnswers, needs: list, v1, v2, openQuestions, defaultedQuestions, locked });
    const coverage = verifyCoverage(planText.trim() ? planText : spec, list);
    const sha256 = locked ? sha256Hex(spec) : null;

    return {
        spec,
        sha256,
        locked,
        openQuestions,
        defaultedQuestions,
        defaulted: defaultedQuestions,
        scopeCeiling: { v1, v2 },
        coverageOk: coverage.ok,
        coverage
    };
}

// ---------------------------------------------------------------------------
// 4b. Kilit dosyası yükü (CLI'ın .evrim/intent-spec.json'a yazdığı nesne)
// ---------------------------------------------------------------------------

export const SPEC_LOCK_VERSION = 1;
export const SPEC_LOCK_NAME = "intent-spec-lock";

const SHA256_RE = /^[0-9a-f]{64}$/i;

// Anahtar sıralı kanonik JSON: aynı içerik her koşuda aynı özeti verir.
function canonicalValue(v) {
    if (Array.isArray(v)) return v.map(canonicalValue);
    if (v && typeof v === "object") {
        const out = {};
        for (const k of Object.keys(v).sort()) {
            if (v[k] !== undefined) out[k] = canonicalValue(v[k]);
        }
        return out;
    }
    return v;
}
const canonicalJson = (v) => JSON.stringify(canonicalValue(v));

// İhtiyaç listesini kilit yüküne girecek {id, text} biçimine indirger.
function needListOf(needs) {
    const out = [];
    for (const n of Array.isArray(needs) ? needs : []) {
        if (!n) continue;
        if (typeof n === "string") {
            if (n.trim()) out.push({ id: n.trim(), text: "" });
            continue;
        }
        const id = String(n.id ?? "").trim();
        if (id) out.push({ id, text: String(n.text || "") });
    }
    return out;
}

function lockPayloadCore(p) {
    return {
        version: p.version,
        lock: p.lock,
        request: p.request,
        answers: p.answers,
        needs: p.needs,
        cardKind: p.cardKind,
        spec: p.spec,
        sha256: p.sha256
    };
}

// Kilit yükünü kurar: spec, spec'in SHA-256'sı ve çekirdeğin (istek+cevaplar+
// ihtiyaçlar+tür+spec+sha256) kanonik payload SHA-256'sı. Açık soru varsa
// locked:false ve özetler null; CLI bu durumda dosya yazmaz.
export function buildSpecLock({ request = "", answers = {}, needs = [], kind = null } = {}) {
    const req = flat(request);
    const ans = answers && typeof answers === "object" && !Array.isArray(answers) ? { ...answers } : {};
    let needList = needListOf(needs);
    if (!needList.length) needList = needListOf(extractImplicitNeeds(req, ans));
    const result = lockSpec({ request: req, answers: ans, needs: needList });
    const core = {
        version: SPEC_LOCK_VERSION,
        lock: SPEC_LOCK_NAME,
        request: req,
        answers: ans,
        needs: needList,
        cardKind: kind === null || kind === undefined ? null : String(kind),
        spec: result.spec,
        sha256: result.sha256
    };
    const payloadSha256 = result.locked ? sha256Hex(canonicalJson(core)) : null;
    return {
        payload: { ...core, payloadSha256 },
        locked: result.locked,
        openQuestions: result.openQuestions,
        defaultedQuestions: result.defaultedQuestions,
        coverageOk: result.coverageOk,
        spec: result.spec,
        sha256: result.sha256,
        payloadSha256
    };
}

// Kilit yükünün bütünlüğü: sürüm/ad, alan biçimleri, spec SHA-256, payload
// SHA-256 ve spec'in istek+cevap+ihtiyaçlardan yeniden üretilebilmesi.
// Biri bile tutmazsa ok:false döner; çağıran kilitsiz devam etmemeli.
export function verifySpecLock(payload) {
    const problems = [];
    const bad = (m) => problems.push(m);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        return { ok: false, problems: ["kilit yükü bir JSON nesnesi değil"], sha256: null, payloadSha256: null };
    }
    if (payload.version !== SPEC_LOCK_VERSION) bad(`desteklenmeyen kilit sürümü: ${payload.version ?? "yok"}`);
    if (payload.lock !== SPEC_LOCK_NAME) bad(`kilit adı uyuşmuyor: ${payload.lock ?? "yok"}`);
    if (typeof payload.request !== "string") bad("istek alanı metin değil");
    if (!payload.answers || typeof payload.answers !== "object" || Array.isArray(payload.answers)) bad("cevaplar alanı nesne değil");
    if (!Array.isArray(payload.needs)) bad("ihtiyaçlar alanı liste değil");
    if (payload.cardKind !== null && payload.cardKind !== undefined && typeof payload.cardKind !== "string") bad("kart türü alanı metin değil");
    if (typeof payload.spec !== "string" || !payload.spec.trim()) bad("spec metni yok");
    const specHashOk = typeof payload.sha256 === "string" && SHA256_RE.test(payload.sha256);
    const payloadHashOk = typeof payload.payloadSha256 === "string" && SHA256_RE.test(payload.payloadSha256);
    if (!specHashOk) bad("spec SHA-256 geçersiz");
    if (!payloadHashOk) bad("payload SHA-256 geçersiz");
    if (specHashOk && typeof payload.spec === "string" && sha256Hex(payload.spec) !== payload.sha256.toLowerCase()) {
        bad("spec SHA-256 uyuşmuyor (spec ya da sha256 alanı değiştirilmiş)");
    }
    if (specHashOk && payloadHashOk && sha256Hex(canonicalJson(lockPayloadCore(payload))) !== payload.payloadSha256.toLowerCase()) {
        bad("payload SHA-256 uyuşmuyor (kilit alanlarından biri değiştirilmiş)");
    }
    if (typeof payload.request === "string" && payload.answers && typeof payload.answers === "object" && !Array.isArray(payload.answers) && Array.isArray(payload.needs)) {
        try {
            const recomputed = lockSpec({ request: payload.request, answers: payload.answers, needs: needListOf(payload.needs) });
            if (!recomputed.locked) bad("kilit açık soru içeriyor (kilitli spec değil)");
            else if (recomputed.spec !== payload.spec) bad("spec, istek/cevap/ihtiyaç alanlarından yeniden üretilemiyor");
        } catch (e) {
            bad(`spec yeniden üretilemedi (${e.message})`);
        }
    }
    return {
        ok: problems.length === 0,
        problems: [...new Set(problems)],
        sha256: typeof payload.sha256 === "string" ? payload.sha256 : null,
        payloadSha256: typeof payload.payloadSha256 === "string" ? payload.payloadSha256 : null
    };
}

// Aday yük kilitli yükten farklı mı? Fark gerekçeleriyle döner; sessiz
// geçme yok: çağıran çelişi açıkça hata yapmalı.
export function specLockConflict(lockedPayload, candidatePayload) {
    const reasons = [];
    if (!lockedPayload || !candidatePayload) return { conflict: true, reasons: ["kilit karşılaştırması yapılamadı"] };
    if (lockedPayload.request !== candidatePayload.request) reasons.push("istek metni değişti");
    if (canonicalJson(lockedPayload.answers ?? null) !== canonicalJson(candidatePayload.answers ?? null)) reasons.push("cevaplar değişti");
    if (canonicalJson(lockedPayload.needs ?? null) !== canonicalJson(candidatePayload.needs ?? null)) reasons.push("söylenmeyen ihtiyaç listesi değişti");
    if ((lockedPayload.cardKind ?? null) !== (candidatePayload.cardKind ?? null)) reasons.push("kart türü değişti");
    if (lockedPayload.spec !== candidatePayload.spec) reasons.push("üretilen spec değişti");
    if (lockedPayload.sha256 !== candidatePayload.sha256) reasons.push("spec SHA-256 değişti");
    return { conflict: reasons.length > 0, reasons };
}

// ---------------------------------------------------------------------------
// 5. Kapsam denetimi
// ---------------------------------------------------------------------------

// Her ihtiyaç `[E:id]` olarak planda geçmeli; eksik varsa onay durur.
export function verifyCoverage(specText, needs = []) {
    const plan = String(specText ?? "");
    const seen = new Set();
    const covered = [];
    const missing = [];
    for (const n of Array.isArray(needs) ? needs : []) {
        const item = typeof n === "string" ? { id: n } : n;
        if (!item || item.id === undefined || item.id === null) continue;
        const id = String(item.id);
        if (seen.has(id)) continue;
        seen.add(id);
        if (plan.includes(`[E:${id}]`)) covered.push(id);
        else missing.push({ id, text: String(item.text || "") });
    }
    return { ok: missing.length === 0, covered, missing, missingIds: missing.map((m) => m.id) };
}
