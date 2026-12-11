// Dinamik beceri kaydı: yetenekler/<kategori>/<ad>/SKILL.md çalışma anında taranır — derleme yok, yeni
// beceri için kod değişikliği yok. Yalnız frontmatter okunur; gövde indekse girmez (token bütçesi).
// Sözleşme: README.md.
import fs from "node:fs";
import path from "node:path";
import { PKG_ROOT } from "../lib/config.js";
import { slash } from "../lib/util.js";

export const DEFAULT_SKILLS_DIR = path.join(PKG_ROOT, "yetenekler");
// Uzun açıklamalar indekste kırpılır: eşleştirme gövdedeki tetikleyicilerle yapılır, bağlama tam metin basılmaz.
export const DESCRIPTION_CAP = 280;

// Türkçe harfleri ASCII'ye indirger; TR ve EN aynı anahtarla eşleşir ("tasarım" = "tasarim").
const FOLD = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" };
export function fold(text) {
    return String(text ?? "").replace(/İ/g, "i").toLowerCase().replace(/[çğıöşüâîû]/g, (c) => FOLD[c]);
}

const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRe = (term) => new RegExp(`(?:^|[^a-z0-9])${esc(term)}(?:[^a-z0-9]|$)`);

// Tetikleyici sezgileri: her grup bir etiket; TR ve EN yazımları aynı gruba düşer.
const GROUPS = [
    { tag: "design", terms: ["tasarim", "dizayn", "arayuz", "gorsel tasarim", "design", "visual design", "ui design", "layout", "landing page", "aesthetic", "gorunum", "ekran", "screen design", "window design"] },
    { tag: "frontend", terms: ["frontend", "on yuz", "react", "tailwind", "css", "component", "bilesen", "web gelistirme"] },
    { tag: "mobile", terms: ["mobil", "ios", "android", "mobile", "telefon uygulamasi"] },
    { tag: "accessibility", terms: ["erisilebilirlik", "wcag", "ekran okuyucu", "accessibility", "a11y", "screen reader", "kontrast"] },
    { tag: "dashboard", terms: ["panel", "gosterge paneli", "kpi", "dashboard", "grafik", "chart", "veri gorsellestirme", "data viz", "gosterici", "gorunum", "force graph", "node graph", "graph view", "cizim"] },
    { tag: "test", terms: ["test", "sinama", "dogrulama", "qa", "audit", "denetim", "kontrol listesi"] },
    { tag: "review", terms: ["incele", "gozden gecir", "elestir", "review", "critique", "geri bildirim", "feedback"] },
    { tag: "migration", terms: ["migrasyon", "goc", "tasma", "migration", "migrate", "port etme", "yukseltme"] },
    { tag: "refactor", terms: ["refactor", "yeniden duzenle", "temizle", "cleanup", "iyilestir"] },
    { tag: "docs", terms: ["dokuman", "belge", "readme", "documentation", "docs", "kilavuz"] },
    { tag: "slides", terms: ["sunum", "slayt", "presentation", "slides", "deck"] },
    { tag: "brand", terms: ["marka", "kurumsal kimlik", "brand", "identity", "logo", "marka kilavuzu"] },
    { tag: "research", terms: ["arastir", "kullanici arastirmasi", "persona", "ux research", "kullanici gorusmesi", "interview"] },
    { tag: "icon", terms: ["ikon", "icon", "svg", "piktogram"] },
    { tag: "theme", terms: ["tema", "theme", "koyu tema", "dark mode"] },
    { tag: "figma", terms: ["figma", "mockup", "handoff", "tasarim dosyasi"] },
    { tag: "3d", terms: ["3d", "three.js", "webgl", "canvas animasyon", "animasyon"] },
    { tag: "security", terms: ["guvenlik", "security", "secret", "anahtar yonetimi", "auth"] },
    { tag: "performance", terms: ["performans", "hiz optimizasyonu", "performance", "speed", "optimize"] },
    { tag: "i18n", terms: ["ceviri", "yerellestirme", "i18n", "localization", "coklu dil"] }
].map((g) => ({ tag: g.tag, terms: g.terms.map((t) => ({ text: fold(t), re: wordRe(fold(t)) })) }));

// Metindeki tetikleyici etiketleri (TR + EN aynı anda).
export function detectTriggers(text) {
    const hay = fold(text);
    const tags = [];
    for (const g of GROUPS) if (g.terms.some((t) => t.re.test(hay))) tags.push(g.tag);
    return tags;
}

function joinFolded(parts) {
    let out = "";
    for (const p of parts) {
        if (p === "") out += "\n";
        else out += (out && !out.endsWith("\n") ? " " : "") + p;
    }
    return out.replace(/\s*\n\s*/g, "\n").trim();
}

function unquote(v) {
    const s = String(v).trim();
    if (s.length >= 2 && ((s[0] === '"' && s.endsWith('"')) || (s[0] === "'" && s.endsWith("'")))) {
        const inner = s.slice(1, -1);
        return s[0] === '"' ? inner.replace(/\\(["'\\])/g, "$1") : inner;
    }
    return s;
}

// Bağımlılıksız frontmatter ayrıştırıcı: açılış `---` bir HTML yorumundan sonra da gelebilir (hasat edilen
// beceriler kaynak bağlantısını ilk satıra yazar). `>`, `|`, `>-`, `|-` blok skalerleri ve girintili devam
// satırları desteklenir; YAML kütüphanesi yoktur (skills/skill-creator utils.py deseni).
export function parseFrontmatter(text) {
    const raw = String(text ?? "");
    const lines = raw.split(/\r?\n/);
    let start = -1;
    for (let i = 0; i < Math.min(lines.length, 40); i++) {
        const l = lines[i].trim();
        if (l === "---") { start = i; break; }
        if (l === "" || /^<!--[\s\S]*-->$/.test(l)) continue;
        break; // frontmatter'dan önce gerçek içerik var
    }
    if (start < 0) return { data: {}, body: raw, error: { code: "E_NO_FRONTMATTER", detail: "açılış --- satırı yok" } };
    let end = -1;
    for (let i = start + 1; i < lines.length; i++) if (/^(---|\.\.\.)\s*$/.test(lines[i])) { end = i; break; }
    if (end < 0) return { data: {}, body: raw, error: { code: "E_UNCLOSED_FRONTMATTER", detail: "kapanış --- satırı yok" } };

    const fm = lines.slice(start + 1, end);
    const data = {};
    for (let i = 0; i < fm.length; i++) {
        const line = fm[i];
        if (/^\s*$/.test(line) || /^\s/.test(line)) continue;
        const m = line.match(/^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/);
        if (!m) continue;
        const key = m[1];
        let value = m[2];
        const cont = [];
        let j = i + 1;
        let blanks = 0;
        for (; j < fm.length; j++) {
            const l = fm[j];
            if (/^\s*$/.test(l)) { blanks++; continue; }
            if (!/^\s/.test(l)) break;
            while (blanks > 0) { cont.push(""); blanks--; }
            cont.push(l);
        }
        const trimmed = value.trim();
        if (/^[>|][+-]?$/.test(trimmed)) {
            const parts = cont.map((l) => l.replace(/^\s+/, ""));
            while (parts.length && parts[parts.length - 1] === "") parts.pop();
            value = trimmed[0] === "|" ? parts.join("\n") : joinFolded(parts);
        } else if (trimmed === "" && cont.length) {
            value = joinFolded(cont.map((l) => l.replace(/^\s+/, "")));
        } else if (cont.length && !/^["']/.test(trimmed)) {
            value = [trimmed, ...cont.map((l) => l.replace(/^\s+/, ""))].filter(Boolean).join(" ");
        }
        data[key] = unquote(value);
        i = j - 1;
    }
    return { data, body: lines.slice(end + 1).join("\n"), error: null };
}

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } };
const visible = (name) => !name.startsWith(".") && !name.startsWith("_");

function capDescription(text) {
    const t = String(text ?? "").replace(/\s+/g, " ").trim();
    return t.length > DESCRIPTION_CAP ? t.slice(0, DESCRIPTION_CAP - 1).trimEnd() + "…" : t;
}

function readSkillFile(root, category, dirName) {
    const dir = path.join(root, category, dirName);
    const file = path.join(dir, "SKILL.md");
    if (!isFile(file)) return { problem: { path: slash(dir), code: "E_NO_SKILL_MD", detail: "SKILL.md yok" } };
    let text;
    try { text = fs.readFileSync(file, "utf8"); } catch (e) {
        return { problem: { path: slash(file), code: "E_READ_FAILED", detail: e.message } };
    }
    const fm = parseFrontmatter(text);
    const problems = [];
    if (fm.error) problems.push({ path: slash(file), code: fm.error.code, detail: fm.error.detail });
    const declared = String(fm.data.name ?? "").trim();
    const description = String(fm.data.description ?? "").trim();
    if (!declared) problems.push({ path: slash(file), code: "E_MISSING_NAME", detail: "frontmatter name yok" });
    if (!description) problems.push({ path: slash(file), code: "E_MISSING_DESCRIPTION", detail: "frontmatter description yok" });
    // Dizin/name farkı burada sorun sayılmaz (hasat edilen ağaçta "01-" gibi sıra öneki yaygın); lint düşük
    // önemde bildirir ve puanlar. Kayıt yalnız gerçekten eksik/bozuk meta veriyi raporlar.
    const name = declared || dirName;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) problems.push({ path: slash(file), code: "E_NAME_FORMAT", detail: `geçersiz ad: ${name}` });
    // Bozuk frontmatter sessizce atılmaz: beceri yine indekste, sorun listede.
    const skill = {
        name,
        category,
        path: slash(file),
        description: capDescription(description),
        triggers: detectTriggers(`${name} ${description}`)
    };
    return { skill, problems };
}

// Kategori düzeni: yetenekler/<kategori>/<ad>/SKILL.md. Düz düzen (yetenekler/<ad>/SKILL.md) de taranır;
// orada kategori boş kalır.
export function scanSkills(root = DEFAULT_SKILLS_DIR) {
    const skills = [], problems = [];
    let entries;
    try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch (e) {
        problems.push({ path: slash(root), code: "E_ROOT_UNREADABLE", detail: e.message });
        return { root: slash(root), skills, problems };
    }
    for (const e of entries.filter((x) => x.isDirectory() && visible(x.name)).sort((a, b) => a.name.localeCompare(b.name))) {
        const dir = path.join(root, e.name);
        if (isFile(path.join(dir, "SKILL.md"))) {
            const r = readSkillFile(root, "", e.name);
            if (r.skill) skills.push(r.skill);
            if (r.problems) problems.push(...r.problems);
            continue;
        }
        for (const s of fs.readdirSync(dir, { withFileTypes: true }).filter((x) => x.isDirectory() && visible(x.name)).sort((a, b) => a.name.localeCompare(b.name))) {
            const r = readSkillFile(root, e.name, s.name);
            if (r.skill) skills.push(r.skill);
            if (r.problems) problems.push(...r.problems);
            else if (r.problem) problems.push(r.problem);
        }
    }
    skills.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    return { root: slash(root), skills, problems };
}

const cache = new Map();
// İndeks: { root, at, skills: [{ name, category, path, description, triggers }], problems }.
export function buildIndex(root = DEFAULT_SKILLS_DIR, { refresh = false } = {}) {
    const key = path.resolve(root);
    const hit = cache.get(key);
    if (hit && !refresh) return hit;
    const scan = scanSkills(key);
    const index = { at: new Date().toISOString(), ...scan };
    cache.set(key, index);
    return index;
}
export function clearSkillCache() { cache.clear(); }

const STOP = new Set(["bir", "ile", "için", "icin", "olan", "ve", "the", "and", "for", "with", "this", "that", "your", "you", "gibi", "daha", "when", "use", "user"]);
// TR kelime → EN karşılığı: "tasarım sistemi" ile "design-system" aynı kovaya düşsün.
const WORD_MAP = Object.freeze({
    tasarim: "design", tasarimi: "design", tasarimci: "design", dizayn: "design", arayuz: "ui", arayuzu: "ui",
    gorsel: "visual", sistem: "system", sistemi: "system", bilesen: "component", bileseni: "component",
    erisilebilirlik: "accessibility", erisilebilirligi: "accessibility", panel: "dashboard", paneli: "dashboard",
    gosterge: "dashboard", grafik: "chart", grafigi: "chart", veri: "data", gorsellestirme: "visualization",
    testi: "test", testleri: "test", migrasyon: "migration", goc: "migration", inceleme: "review",
    incelemesi: "review", elestiri: "review", sunum: "slides", sunumu: "slides", slayt: "slides",
    marka: "brand", markasi: "brand", kimlik: "identity", mobil: "mobile", tema: "theme", temasi: "theme",
    ikon: "icon", ikonu: "icon", dokuman: "docs", dokumani: "docs", belge: "docs",
    performans: "performance", guvenlik: "security", ceviri: "i18n", tasarimcilar: "design",
    gosterici: "view", gorunum: "view", gorunumu: "view", ekran: "screen", ekrani: "screen", pencere: "window", pencerenin: "window", cizim: "drawing", cizimi: "drawing"
});
const canon = (w) => WORD_MAP[w] || w;
const words = (t) => fold(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w)).map(canon);

// Göreve en yakın beceriler: tetikleyici etiketi örtüşmesi (3), ad eşleşmesi (2), açıklama eşleşmesi (1).
export function matchSkills(task, limit = 3, index = buildIndex()) {
    const text = String(task ?? "").trim();
    if (!text) return [];
    const taskTags = new Set(detectTriggers(text));
    const taskWords = new Set(words(text));
    const scored = [];
    for (const skill of index.skills || []) {
        let score = 0;
        for (const t of skill.triggers || []) if (taskTags.has(t)) score += 3;
        const nameWords = new Set(words(skill.name.replace(/-/g, " ")));
        for (const w of nameWords) if (taskWords.has(w)) score += 2;
        const desc = fold(skill.description);
        // Canonicalize description tokens with the SAME synonym map (CodeRabbit #3): task word
        // "pencere" folds to "window", so a description saying "Pencere yönetimi" must match too —
        // checking only the folded text would lose the point the synonym was meant to grant.
        const descCanon = words(skill.description).join(" ");
        let hits = 0;
        for (const w of taskWords) if (hits < 4 && (wordRe(w).test(desc) || wordRe(w).test(descCanon))) hits++;
        score += hits;
        // V3: a design-category skill answers a design/dashboard-flavoured task even when its
        // description never says "grafik" (OTOPSI §6: keyword-only matching missed the design set).
        const cat = fold(skill.category);
        if ((cat.includes("tasarim") || cat.includes("design")) && (taskTags.has("design") || taskTags.has("dashboard") || taskTags.has("frontend"))) score += 2;
        if (score > 0) scored.push({ ...skill, score });
    }
    scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return scored.slice(0, Math.max(0, Number(limit) || 0));
}
