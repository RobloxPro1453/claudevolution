import path from "node:path";
import { readJson, readText } from "../lib/util.js";
import { fold } from "../skills/registry.js";

// Hints for a first example. Only the project's commands define how to build and verify it.
const hints = {
    compiler: ["Derleyici", "Geçerli örnek beklenen hedef çıktısını üretir.", "Hatalı kaynak konumu ve nedeni gösteren bir tanı üretir."],
    cli: ["Komut satırı", "Örnek girdinin çıktısı ve çıkış kodu beklenenle eşleşir.", "Hatalı girdi anlaşılır bir hata ve başarısız çıkış kodu üretir."],
    library: ["Kütüphane", "Örnek bir tüketici yayımlanacak arayüzü kullanır ve beklenen sonucu alır.", "Sınır değerleri ve hata davranışı sınanır."],
    service: ["Servis", "Örnek istek beklenen durum ve yanıtı üretir.", "Geçersiz istek reddedilir, sonraki geçerli istek çalışır."],
    web: ["Web", "Ana sayfa ve bağımlılıkları yüklenir.", "Asıl işlem tarayıcıda gerçek girdilerle sınanır."],
    game: ["Oyun", "Oynanabilir bir bölümde girdi, görüntü ve ses hedef ortamda sınanır."],
    custom: ["Projeye özgü teslim", "Temsilî girdiyle beklenen sonuç ve bir sınır durumu projenin kendi yöntemiyle sınanır."]
};

export function targetFor(request, root, kind) {
    const t = fold(request);
    const cmake = root ? readText(path.join(root, "CMakeLists.txt"), "") : "";
    const cfg = root ? readJson(path.join(root, ".evrim/config.json"), {}) : {};
    const vita = /\b(?:ps\s*vita|playstation vita|vitasdk|vpk)/.test(t) || /VITASDK|vita_create_vpk/i.test(cmake);
    const cross = vita || /\b(?:cross[- ]compil|capraz derle|firmware|embedded|gomulu sistem|hedef cihaz|oyun port|game port|port the game|android|ios\b|mobil uygulama|mobile app)/.test(t);
    const configured = cfg?.check?.kind;
    const explicit = configured && configured !== "auto" ? configured : null;
    const type = kind || [
        [/\b(?:derleyici|compiler|transpiler)/, "compiler"],
        [/\b(?:cli\b|command.line|komut satiri|terminal araci|headless|arayuzsuz)/, "cli"],
        [/\b(?:kutuphane|library\b|crate\b|npm paketi|shared lib)/, "library"],
        [/\b(?:servis|service|backend|rest api|http api|daemon|sunucu|webhook)/, "service"],
        [/\b(?:oyun|game\b)/, "game"],
        [/\b(?:web sitesi|web uygulama|web app|website|frontend|landing page|tarayici tabanli)/, "web"]
    ].find(([re]) => re.test(t))?.[1];
    const desktop = /\b(?:masaustu|desktop|egui|tauri|electron|gui\b|zamanlayici|timer\b|hesap makinesi|not defteri|notlar|not alma|obsidian|markdown (?:oku|goruntule|viewer|editor)|veresiye|gorev liste|ajanda|takvim|cizim program|goruntuleyici|viewer\b|html editor|dosya yonetici|muzik calar|sohbet uygulama|stok takip|tablo program)/.test(t);
    const check = explicit || (cross ? "target" : type === "web" ? "web" : (!type && desktop) || (kind && !Object.hasOwn(hints, kind)) ? "window" : "project");
    return { type: type || (check === "window" ? "desktop" : check === "web" ? "web" : "custom"),
        platform: vita ? "PS Vita" : null, check };
}

export function projectCard(target) {
    const [title, ...lines] = hints[target.type] || hints.custom;
    if (target.check === "target") lines.push("Hedef çıktı ve paket içeriği doğrulanır.", "Hedef ortamda ana akış ayrıca çalıştırılır, denenmediyse açıkça belirtilir.");
    return { id: target.type, title, questions: [], expectations: lines.map((text, i) => ({ id: `${target.type}-${i + 1}`, text })) };
}
