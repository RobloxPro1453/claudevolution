// 10/10 okuma makbuzu: seçilen becerinin gerçekten okunduğunu (yol + sha256) ve uygulandığını kanıtlar.
// Sessiz vanilla düşüşü (beceri hiç okunmadan iş yapmak) reddedilir. Arayüz: README.md.
import fs from "node:fs";
import path from "node:path";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { buildIndex, fold } from "./registry.js";

export const RECEIPT_VERSION = 1;
export const DEFAULT_MAX_AGE_MS = 30 * 60 * 1000; // 30 dakika: makbuz bu süreden eskiyse yeniden oku

export function hashText(text) {
    return createHash("sha256").update(String(text), "utf8").digest("hex");
}

function findSkill(name, index) {
    const wanted = String(name ?? "").trim();
    if (!wanted) return null;
    return (index.skills || []).find((s) => s.name === wanted)
        || (index.skills || []).find((s) => fold(s.name) === fold(wanted))
        || null;
}

// Beceriyi okuyan tek yol; dönen metin + sha256 makbuzun kanıtıdır.
export function readSkill(name, { root, index } = {}) {
    const idx = index || buildIndex(root);
    const entry = findSkill(name, idx);
    if (!entry) throw new Error(`beceri bulunamadı: ${name}`);
    const text = fs.readFileSync(entry.path, "utf8");
    return { name: entry.name, category: entry.category, path: entry.path, sha256: hashText(text), bytes: Buffer.byteLength(text, "utf8"), text };
}

// Seçilen beceriler için makbuz: her beceri yol + içerik özeti + okuma zamanı taşır.
// names boşsa vanilla düşüşü açıkça işaretlenir (verify reddeder).
export function createReceipt(skillNames, task, opts = {}) {
    const names = [...new Set((Array.isArray(skillNames) ? skillNames : [skillNames]).map((n) => String(n ?? "").trim()).filter(Boolean))];
    const at = (opts.now instanceof Date ? opts.now : new Date()).toISOString();
    const index = opts.index || buildIndex(opts.root);
    const skills = [], problems = [];
    for (const name of names) {
        try {
            const r = readSkill(name, { index });
            if (opts.reads && opts.reads[name]) {
                // Çağıran daha önce okuduğunu beyan ediyorsa onun hash'i esas alınır; doğrulama yine diske bakar.
                const given = String(opts.reads[name].sha256 || "");
                if (given && given !== r.sha256) problems.push({ code: "E_READ_MISMATCH", skill: name, detail: "beyan edilen hash dosyayla uyuşmuyor" });
            }
            skills.push({ name: r.name, category: r.category, path: r.path, sha256: r.sha256, bytes: r.bytes, readAt: at });
        } catch (e) {
            problems.push({ code: "E_SKILL_NOT_FOUND", skill: name, detail: e.message });
        }
    }
    const id = hashText(`${task ?? ""}\n${names.join(",")}\n${at}`).slice(0, 12);
    return { version: RECEIPT_VERSION, id, task: String(task ?? ""), at, skills, problems, vanilla: names.length === 0 };
}

// Uygulama kanıtı: beceri okundu ve işe uygulandı; apply ayrı bir adımdır, sessizce varsayılmaz.
export function markApplied(receipt, name, note = "", now = new Date()) {
    const at = now instanceof Date ? now.toISOString() : String(now);
    const skills = (receipt.skills || []).map((s) => (s.name === name ? { ...s, applied: { note: String(note ?? ""), at } } : s));
    return { ...receipt, skills };
}

function ageMs(iso, now) {
    const t = Date.parse(String(iso ?? ""));
    return Number.isFinite(t) ? now.getTime() - t : null;
}

// Makbuzu denetle: yol var mı, içerik değişmiş mi, okuma taze mi, uygulama işaretli mi.
export function verifyReceipt(receipt, opts = {}) {
    const { requireRead = true, requireApplied = true, maxAgeMs = DEFAULT_MAX_AGE_MS, now = new Date(), requiredSkills = [] } = opts;
    const required = Array.isArray(requiredSkills) ? requiredSkills : (requiredSkills ? [requiredSkills] : []);
    const at = now instanceof Date ? now : new Date(now);
    const reasons = [];
    const bad = (code, detail, skill) => reasons.push({ code, detail, ...(skill ? { skill } : {}) });

    if (!receipt || typeof receipt !== "object") {
        return { ok: false, reasons: [{ code: "E_BAD_RECEIPT", detail: "makbuz nesne değil" }], checked: { skills: 0, applied: 0 } };
    }
    if (receipt.version !== RECEIPT_VERSION) bad("E_VERSION", `beklenen sürüm ${RECEIPT_VERSION}, gelen ${receipt.version ?? "yok"}`);
    const problems = Array.isArray(receipt.problems) ? receipt.problems : [];
    if (problems.length) bad("E_UNRESOLVED", `makbuz sorunları: ${[...new Set(problems.map((p) => p.code))].join(", ")}`);
    const skills = Array.isArray(receipt.skills) ? receipt.skills : null;
    if (!skills || skills.length === 0) bad("E_EMPTY_RECEIPT", "hiç beceri okunmamış: sessiz vanilla düşüşü");
    if (receipt.vanilla === true) bad("E_VANILLA_FALLBACK", "makbuz vanilla düşüşünü beyan ediyor");

    const present = new Set((skills || []).map((s) => s && s.name).filter(Boolean));
    for (const name of required) if (!present.has(name)) bad("E_REQUIRED_MISSING", `zorunlu beceri makbuzda yok: ${name}`);

    let applied = 0, fresh = 0;
    for (const s of skills || []) {
        if (!s || !s.name) { bad("E_BAD_ENTRY", "adsız makbuz satırı"); continue; }
        let file = String(s.path ?? "");
        if (file && opts.root && !path.isAbsolute(file)) file = path.resolve(opts.root, file);
        let text = null;
        try { text = fs.readFileSync(file, "utf8"); } catch (e) {
            bad("E_SKILL_MISSING", `dosya okunamadı: ${e.code || e.message}`, s.name);
        }
        if (text !== null && s.sha256 && hashText(text) !== s.sha256) {
            bad("E_STALE_CONTENT", "dosya makbuzdan sonra değişmiş (içerik hash'i farklı)", s.name);
        }
        if (requireRead && (!s.sha256 || !s.readAt)) bad("E_NOT_READ", "okuma kanıtı yok (sha256 + readAt)", s.name);
        const age = ageMs(s.readAt, at);
        if (age !== null && age > maxAgeMs) bad("E_EXPIRED", `okuma ${Math.round(age / 1000)} sn önce; sınır ${Math.round(maxAgeMs / 1000)} sn`, s.name);
        if (age !== null && age < 0) bad("E_FUTURE", "readAt gelecekte", s.name);
        if (age !== null && age <= maxAgeMs) fresh++;
        if (requireApplied && !s.applied) bad("E_NOT_APPLIED", "beceri okundu ama uygulandı işaretlenmemiş", s.name);
        if (s.applied) applied++;
    }
    return {
        ok: reasons.length === 0,
        reasons,
        message: reasons.length ? `${reasons.length} sorun: ${reasons.map((r) => `${r.code}${r.skill ? "(" + r.skill + ")" : ""}`).join(", ")}` : "tamam",
        checked: { skills: (skills || []).length, applied, fresh, at: at.toISOString() }
    };
}

// Kısa damga: loglarda makbuzu tek satırda anmak için.
export function receiptDigest(receipt) {
    return hashText(JSON.stringify({ task: receipt.task, at: receipt.at, skills: (receipt.skills || []).map((s) => [s.name, s.sha256]) })).slice(0, 16);
}

// Klasör taramasının raporlanabilir özeti (CLI ve UI aynı metni gösterir).
export function describeReceipt(receipt) {
    const names = (receipt.skills || []).map((s) => s.name);
    return `${names.length} beceri okundu (${names.join(", ")}) · makbuz ${receipt.id || "?"}`;
}
