// Sıfır-LLM statik beceri kalite denetçisi (`agents` R40-003 uyarlaması, MIT). 7 ağırlıklı alt-puan +
// 6 anti-desen; sıfır bağımlılık, sıfır ağ, 33 beceri < 2 sn. Hedef: kabul kapısı, LLM harcamadan ölçüm.
// Arayüz: README.md.
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_SKILLS_DIR, fold, parseFrontmatter, scanSkills } from "./registry.js";
import { slash } from "../lib/util.js";

export const WEIGHTS = Object.freeze({
    frontmatter_quality: 0.32,
    orchestration_wiring: 0.23,
    progressive_disclosure: 0.14,
    structural_completeness: 0.10,
    token_efficiency: 0.09,
    ecosystem_coherence: 0.06,
    harness_portability: 0.06
});

export const ANTI_PATTERNS = Object.freeze([
    "OVER_CONSTRAINED",
    "EMPTY_DESCRIPTION",
    "MISSING_TRIGGER",
    "BLOATED_SKILL",
    "ORPHAN_REFERENCE",
    "DEAD_CROSS_REF"
]);

export const ANTI_PENALTY = 0.05;   // her anti-desen çarpanı -%5
export const ANTI_FLOOR = 0.5;      // çarpan tabanı
export const MAX_LINES_WITHOUT_REFS = 800;
export const MIN_DESCRIPTION = 20;
export const MAX_DESCRIPTION = 1024;
export const MAX_MUST = 15;
export const LONG_PARAGRAPH_WORDS = 120;

// TR + EN tetikleyici kalıbı (açıklama "ne zaman" sorusunu yanıtlıyor mu?).
export const TRIGGER_RE = /(?:use (?:this|when|if)|trigger(?:s|ed)? when|when the user|use for|kullan(?:in|ilir|ma|mali)?|ne zaman|tetikle|cagir|gerektiginde|gerekli oldugunda)/;

const TR_CHARS = /[çğıöşüâîû]/i;
const TR_WORDS = /\b(ve|için|icin|bir|ile|değil|degil|zaman|kullan|yap|olarak|sonra|gerekir)\b/gi;

const clamp = (n) => Math.max(0, Math.min(1, n));
const round = (n) => Math.round(n * 1000) / 1000;
// Dizin adı "01-frontend-design" olabilir (hasat sırası öneki); ad eşleşmesi öneki hoş görür.
const nameMatchesDir = (name, dirName) => !dirName || name === dirName || dirName.endsWith("-" + name);
// GitHub başlık bağlantısı kuralı: küçük harf, noktalama atılır ("Next.js Optimization" → nextjs-optimization).
const slugify = (t) => fold(t).replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-");

// Gövdeyi çit-farkındalıklı böler: ``` içindeki kod başlık/paragraf sayılmaz (CommonMark deseni).
function analyzeBody(body) {
    const lines = String(body ?? "").split(/\r?\n/);
    const headings = [], paragraphs = [], plain = [], fenced = [];
    let fence = false, cur = [];
    const flush = () => {
        if (cur.length) {
            const text = cur.join(" ").replace(/\s+/g, " ").trim();
            if (text) paragraphs.push({ text, words: text.split(/\s+/).filter(Boolean).length });
            cur = [];
        }
    };
    for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (/^\s*(```|~~~)/.test(l)) { flush(); fence = !fence; continue; }
        if (fence) { fenced.push(l); continue; }
        plain.push(l);
        const h = l.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
        if (h) { flush(); headings.push({ level: h[1].length, text: h[2].trim(), slug: slugify(h[2]), line: i + 1 }); continue; }
        if (/^\s*$/.test(l)) flush();
        else cur.push(l.trim());
    }
    flush();
    return { lines, headings, paragraphs, plain, fenced };
}

function countMust(text) {
    const caps = text.match(/\b(?:MUST|ALWAYS|NEVER|REQUIRED|DO NOT)\b/g) || [];
    const tr = text.match(/\b(?:ASLA|ZORUNLU|MUTLAKA|HER ZAMAN)\b/g) || [];
    return caps.length + tr.length;
}

function languageOf(text) {
    const trChars = (String(text).match(/[çğıöşüâîû]/gi) || []).length;
    const trWords = (String(text).match(TR_WORDS) || []).length;
    return { trChars, trWords, tr: trChars >= 5 || trWords >= 3 };
}

// Beceri dizininde references/ var mı, gövde ona işaret ediyor mu?
function disclosure(body, dir) {
    const refDir = dir ? path.join(dir, "references") : null;
    const hasRefDir = !!refDir && (() => { try { return fs.statSync(refDir).isDirectory(); } catch (_) { return false; } })();
    const pointsToRefs = /(?:^|[^\w])references\//m.test(body);
    return { hasRefDir, pointsToRefs };
}

// Gövdedeki bağlantılar: CommonMark çitleri dışında `[metin](hedef)` ve satır içi `references/...` yolları.
function links(plain) {
    const out = [];
    for (const l of plain) {
        for (const m of l.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) out.push(m[1]);
        for (const m of l.matchAll(/`((?:references|scripts|assets|templates)\/[^`\s]+)`/g)) out.push(m[1]);
    }
    return out;
}

function resolveRef(target, dir) {
    const t = target.split("#")[0];
    if (!t || /^(?:https?:|mailto:|tel:|#)/.test(t)) return null;
    if (!dir) return null;
    return { abs: path.resolve(dir, t), rel: t };
}

function frontmatterScore(fm, dirName, findings) {
    if (fm.error) {
        findings.push({ code: fm.error.code, severity: "high", detail: fm.error.detail, remediation: "YAML frontmatter bloğunu --- çitleriyle ekle." });
        return 0;
    }
    const name = String(fm.data.name ?? "").trim();
    const desc = String(fm.data.description ?? "").trim();
    let s = 0;
    if (name) s += 0.3;
    else findings.push({ code: "MISSING_NAME", severity: "high", detail: "name yok", remediation: "name: <dizin-adı> ekle." });
    if (name && nameMatchesDir(name, dirName)) s += 0.1;
    else if (name && dirName) findings.push({ code: "NAME_MISMATCH", severity: "low", detail: `name "${name}" ≠ dizin "${dirName}"`, remediation: "Adı dizinle eşitle (SKILL-05)." });
    if (desc) s += 0.2;
    else findings.push({ code: "MISSING_DESCRIPTION", severity: "high", detail: "description yok", remediation: "5-8 kelimelik özet + 'Use when...' ekle." });
    if (desc.length >= MIN_DESCRIPTION) s += 0.15;
    if (TRIGGER_RE.test(fold(desc))) s += 0.15;
    if (desc.length <= MAX_DESCRIPTION) s += 0.1;
    return clamp(s);
}

function orchestrationScore(desc, body, headings) {
    const d = fold(desc);
    const b = fold(body);
    let s = 0;
    if (TRIGGER_RE.test(d)) s += 0.35;
    if (/(instead|yerine|devret|hand ?off|sonraki beceri|another skill|baska bir beceri)/.test(b)) s += 0.25;
    const refs = (body.match(/`[a-z0-9]+(?:-[a-z0-9]+){1,}`/g) || []).length;
    if (refs >= 2) s += 0.25;
    const steps = body.match(/^\s*\d+[.)]\s+/gm) || [];
    if (steps.length >= 3 || headings.some((h) => /process|workflow|surec|akis/i.test(h.text))) s += 0.15;
    return clamp(s);
}

function disclosureScore(body, bodyLines, headings, disc) {
    let s = 0;
    if (disc.hasRefDir || disc.pointsToRefs) s += 0.35;
    if (bodyLines <= 400) s += 0.25;
    else if (bodyLines <= MAX_LINES_WITHOUT_REFS) s += 0.15;
    if (headings.length >= 2) s += 0.2;
    const lens = [];
    let cur = 0;
    for (const l of body.split(/\r?\n/)) { if (/^#{1,6}\s/.test(l)) { lens.push(cur); cur = 0; } else cur++; }
    lens.push(cur);
    if (lens.length && Math.max(...lens) <= 120) s += 0.2;
    return clamp(s);
}

function structureScore(body, headings, desc) {
    let s = 0;
    if (headings.some((h) => h.level === 1)) s += 0.3;
    if (headings.filter((h) => h.level === 2).length >= 2) s += 0.3;
    if (headings.some((h) => /when|ne zaman|kullanim|usage|trigger|tetik/i.test(h.text)) || TRIGGER_RE.test(fold(desc))) s += 0.2;
    if (/(\bavoid\b|kacin|anti-?pattern|checklist|kontrol listesi)/.test(fold(body)) || (body.match(/^\s*\d+[.)]\s+/gm) || []).length >= 3) s += 0.2;
    return clamp(s);
}

function tokenScore(body, paragraphs) {
    const tokens = Math.round(String(body).length / 4);
    let s = 0;
    if (tokens <= 1200) s += 0.5;
    else if (tokens <= 2500) s += 0.38;
    else if (tokens <= 5000) s += 0.25;
    else s += 0.12;
    const maxWords = paragraphs.reduce((m, p) => Math.max(m, p.words), 0);
    s += maxWords <= LONG_PARAGRAPH_WORDS ? 0.3 : 0.3 * clamp(LONG_PARAGRAPH_WORDS / maxWords);
    const seen = new Map();
    let dup = 0;
    for (const l of String(body).split(/\r?\n/)) {
        const k = l.trim();
        if (k.length < 20) continue;
        if (seen.has(k)) dup++;
        seen.set(k, 1);
    }
    s += dup === 0 ? 0.2 : 0;
    return { score: clamp(s), tokens };
}

function ecosystemScore(name, dirName, desc, body, known) {
    let s = 0;
    if (name && nameMatchesDir(name, dirName) && /^[a-z0-9][a-z0-9-]*$/.test(name)) s += 0.4;
    const d = languageOf(desc), b = languageOf(body);
    if (d.tr === b.tr) s += 0.3;
    else s += 0.15;
    const siblings = known ? [...known].filter((n) => n !== name && new RegExp(`(?:^|[^a-z0-9])${n}(?:[^a-z0-9]|$)`).test(fold(body))) : [];
    if (siblings.length) s += 0.3;
    else if (known && known.size === 0) s += 0.3;
    return clamp(s);
}

function portabilityScore(body) {
    let s = 0;
    if (!/(?:~\/|\bC:\\|\/Users\/|\/home\/)/.test(body)) s += 0.4;
    if (!/installed_path/.test(body)) s += 0.2;
    if (!/\b(powershell|cmd\.exe|apt-get|brew install)\b/i.test(body)) s += 0.2;
    if (!/\b(Read|Edit|Bash|Write)\(|\bmcp__/.test(body)) s += 0.2;
    return clamp(s);
}

function antiPatternsOf(ctx) {
    const { text, body, bodyLines, desc, dir, headings, plain, known } = ctx;
    const found = [];
    const must = countMust(text);
    if (must > MAX_MUST) found.push({ code: "OVER_CONSTRAINED", detail: `${must} MUST/ALWAYS/NEVER (>${MAX_MUST})` });
    if (desc.trim().length < MIN_DESCRIPTION) found.push({ code: "EMPTY_DESCRIPTION", detail: `açıklama ${desc.trim().length} karakter (<${MIN_DESCRIPTION})` });
    if (!TRIGGER_RE.test(fold(desc)) && !TRIGGER_RE.test(fold(text))) found.push({ code: "MISSING_TRIGGER", detail: "açıklamada 'Use when / kullan / ne zaman' kalıbı yok" });
    const disc = disclosure(body, dir);
    if (bodyLines > MAX_LINES_WITHOUT_REFS && !disc.hasRefDir) found.push({ code: "BLOATED_SKILL", detail: `${bodyLines} satır ve references/ yok` });
    const orphans = [];
    for (const target of links(plain)) {
        const r = resolveRef(target, dir);
        if (!r) continue;
        if (!fs.existsSync(r.abs)) orphans.push(r.rel);
    }
    if (orphans.length) found.push({ code: "ORPHAN_REFERENCE", detail: `olmayan dosya: ${[...new Set(orphans)].slice(0, 3).join(", ")}` });
    const anchors = [...String(plain.join("\n")).matchAll(/\]\(#([^)\s]+)\)/g)].map((m) => m[1]);
    const slugs = new Set(headings.map((h) => h.slug));
    const deadAnchors = anchors.filter((a) => !slugs.has(a));
    if (deadAnchors.length) found.push({ code: "DEAD_CROSS_REF", detail: `ölü başlık bağlantısı: ${[...new Set(deadAnchors)].slice(0, 3).join(", ")}` });
    if (known && known.size) {
        for (const m of String(plain.join("\n")).matchAll(/skill:([a-z0-9][a-z0-9-]*)/g)) {
            if (!known.has(m[1])) found.push({ code: "DEAD_CROSS_REF", detail: `bilinmeyen beceri: ${m[1]}` });
        }
    }
    // Aynı kod birden çok nedenden gelirse tek satırda birleştir.
    const merged = new Map();
    for (const f of found) {
        if (!merged.has(f.code)) merged.set(f.code, { code: f.code, detail: f.detail });
        else if (!merged.get(f.code).detail.includes(f.detail)) merged.get(f.code).detail += "; " + f.detail;
    }
    return [...merged.values()];
}

const grade = (score) => (score >= 0.85 ? "A" : score >= 0.7 ? "B" : score >= 0.5 ? "C" : "D");

// Tek beceri: text = SKILL.md içeriği; opts: { dir, name, known:Set, path }.
export function lintSkill(text, opts = {}) {
    const fm = parseFrontmatter(text);
    const dirName = opts.name || (opts.dir ? path.basename(opts.dir) : "");
    const body = fm.body ?? "";
    const a = analyzeBody(body);
    const desc = String(fm.data.description ?? "");
    const findings = [];
    const subscores = {
        frontmatter_quality: frontmatterScore(fm, dirName, findings),
        orchestration_wiring: orchestrationScore(desc, body, a.headings),
        progressive_disclosure: disclosureScore(body, a.lines.length, a.headings, disclosure(body, opts.dir)),
        structural_completeness: structureScore(body, a.headings, desc),
        token_efficiency: 0,
        ecosystem_coherence: ecosystemScore(String(fm.data.name ?? dirName), dirName, desc, body, opts.known),
        harness_portability: portabilityScore(body)
    };
    const tok = tokenScore(body, a.paragraphs);
    subscores.token_efficiency = tok.score;

    const anti = antiPatternsOf({ text, body, bodyLines: a.lines.length, desc, dir: opts.dir, headings: a.headings, plain: a.plain, known: opts.known });
    let weighted = 0;
    for (const [k, w] of Object.entries(WEIGHTS)) weighted += w * subscores[k];
    const multiplier = Math.max(ANTI_FLOOR, Math.pow(1 - ANTI_PENALTY, anti.length));
    const score = round(clamp(weighted * multiplier));
    for (const p of anti) findings.push({ code: p.code, severity: "medium", detail: p.detail, remediation: "Anti-desen: düzeltilmezse puan çarpanı düşer." });
    return {
        name: String(fm.data.name ?? dirName),
        path: slash(opts.path || ""),
        score,
        percent: Math.round(score * 100),
        grade: grade(score),
        lines: a.lines.length,
        tokens: tok.tokens,
        subscores: Object.fromEntries(Object.entries(subscores).map(([k, v]) => [k, round(v)])),
        antiPatterns: anti,
        findings
    };
}

// Klasör: tüm yetenekler; ortalama puan + en zayıf üç (kapı için).
export function lintSkills(root = DEFAULT_SKILLS_DIR) {
    const scan = scanSkills(root);
    const known = new Set(scan.skills.map((s) => s.name));
    const results = [];
    for (const s of scan.skills) {
        let text = "";
        try { text = fs.readFileSync(s.path, "utf8"); } catch (_) { /* okunamayan beceri puanlanamaz */ }
        results.push(lintSkill(text, { dir: path.dirname(s.path), name: s.name, known, path: s.path }));
    }
    const average = results.length ? round(results.reduce((t, r) => t + r.score, 0) / results.length) : 0;
    const worst = [...results].sort((a, b) => a.score - b.score || a.name.localeCompare(b.name)).slice(0, 3)
        .map((r) => ({ name: r.name, score: r.score, antiPatterns: r.antiPatterns.map((p) => p.code) }));
    return { root: slash(root), at: new Date().toISOString(), count: results.length, average, grade: grade(average), skills: results, worst, problems: scan.problems };
}
