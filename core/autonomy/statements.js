// The owner's statement ledger (beyan defteri): .evrim/beyanlar.jsonl, append-only, one statement per
// line, next to (never instead of) the notes and lessons. Schema: { id, kind, text, actor, supersedes,
// possibleConflicts, source: { oturum, tur, kanal }, confidence, createdAt }. Status is derived, never
// stored: a statement is old (superseded) when some other statement's supersedes list names it.
// Ids are the SHA-256 of the canonical { kind, text, supersedes } (the knowledge.idOf pattern): the same
// statement never becomes two lines, on any machine. A torn/corrupt line is skipped on load and the file
// is never rewritten. The one write path is appendStatement -> appendText, after a privacy scan.
import crypto from "node:crypto";
import path from "node:path";
import { appendText, lines, readText } from "../lib/util.js";
import { scanText } from "../evolve/privacy.js";
import { jaccard } from "./knowledge.js";

export const KINDS = ["karar", "kural", "tercih", "red"];
export const CONFIDENCES = ["beyan", "aday"];
export const MAX_STATEMENT_SUMMARY = 20;
export const MAX_TEXT = 500;
export const file = (root) => path.join(root, ".evrim", "beyanlar.jsonl");

const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}` : JSON.stringify(v));
export const normText = (t) => String(t || "").replace(/\s+/g, " ").trim();
const normList = (v) => [...new Set((Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).flatMap((x) => String(x).split(",")).map((x) => x.trim()).filter(Boolean))];
export const idOf = (kind, text, supersedes = []) => "s-" + crypto.createHash("sha256").update(canonical({ kind, text: normText(text).toLowerCase(), supersedes: [...normList(supersedes)].sort() })).digest("hex").slice(0, 16);

export function load(root) {
    const out = [];
    for (const l of lines(readText(file(root), ""))) {
        if (!l.trim()) continue;
        try {
            const e = JSON.parse(l);
            if (e && typeof e === "object" && typeof e.id === "string" && typeof e.text === "string") out.push(e);
        } catch (_) { /* a broken/torn line is skipped, never rewritten away */ }
    }
    return out;
}

// Derived status: an entry is superseded when any loaded entry names it in supersedes.
export function supersededIds(entries) {
    const out = new Set();
    for (const e of entries) for (const id of normList(e.supersedes)) out.add(id);
    return out;
}
export function activeEntries(entries) {
    const old = supersededIds(entries);
    return entries.filter((e) => !old.has(e.id));
}
export const isSuperseded = (entry, entries) => supersededIds(entries).has(entry.id);
export const active = (root) => activeEntries(load(root));

// The opening summary: active statements the owner actually declared (confidence "aday" never enters
// it), newest first, at most MAX_STATEMENT_SUMMARY.
export function summary(root, limit = MAX_STATEMENT_SUMMARY) {
    const n = Math.max(1, Number(limit) || MAX_STATEMENT_SUMMARY);
    return activeEntries(load(root)).filter((e) => e.confidence !== "aday").slice(-n).reverse();
}

function normSource(source = {}, opts = {}) {
    const extra = {};
    for (const k of ["oturum", "tur", "kanal"]) if (opts[k] !== undefined) extra[k] = opts[k];
    const s = { ...(source && typeof source === "object" ? source : {}), ...extra };
    const tur = s.tur === undefined || s.tur === null || s.tur === "" ? null : (Number.isFinite(Number(s.tur)) && String(s.tur).trim() !== "" && /^-?\d+(\.\d+)?$/.test(String(s.tur).trim()) ? Number(s.tur) : s.tur);
    return {
        oturum: s.oturum === undefined || s.oturum === null || s.oturum === "" ? null : String(s.oturum),
        tur,
        kanal: s.kanal ? String(s.kanal) : "sohbet"
    };
}
const isoNow = (now) => (now instanceof Date ? now.toISOString() : now ? String(now) : new Date().toISOString());

// The only write path. Validates, privacy-scans, de-duplicates by canonical id, then appends one line.
// Possible conflicts (same kind, active, Jaccard >= 0.5, not already superseded by this statement) are
// recorded on the new entry and returned as warnings; nothing is superseded automatically.
// Returns { entry, added, duplicate, warnings }.
export function appendStatement(root, { kind = "karar", text, supersedes = [], possibleConflicts, source = {}, confidence = "beyan", actor = "owner", now, oturum, tur, kanal } = {}) {
    const k = String(kind || "").trim().toLocaleLowerCase("tr");
    if (!KINDS.includes(k)) throw new Error(`geçersiz kind: ${kind} (karar | kural | tercih | red olmalı)`);
    const c = String(confidence || "beyan").trim().toLocaleLowerCase("tr");
    if (!CONFIDENCES.includes(c)) throw new Error(`geçersiz confidence: ${confidence} (beyan | aday olmalı)`);
    const t = normText(text);
    if (!t) throw new Error("beyan metni boş olamaz");
    if (t.length > MAX_TEXT) throw new Error(`beyan metni en çok ${MAX_TEXT} karakter olabilir (gelen: ${t.length})`);
    // Privacy before anything is written: a key shape, an e-mail or a personal home path means no write.
    // (No project-name check by design: a statement may name its own project.)
    const bad = scanText(t);
    if (bad.length) throw new Error(`gizlilik reddi: beyan yazılmadı (${bad.map((b) => `${b.rule}: ${b.match}`).join(", ")} bulundu)`);
    const sup = normList(supersedes);
    const entries = load(root);
    const id = idOf(k, t, sup);
    const existing = entries.find((e) => e.id === id);
    if (existing) return { entry: existing, added: false, duplicate: true, warnings: [] };
    const oldIds = supersededIds(entries);
    const conflicts = possibleConflicts !== undefined ? normList(possibleConflicts)
        : entries.filter((e) => e.kind === k && !oldIds.has(e.id) && !sup.includes(e.id) && jaccard(e.text, t) >= 0.5).map((e) => e.id);
    const entry = {
        id,
        kind: k,
        text: t,
        actor: String(actor || "owner"),
        supersedes: sup,
        possibleConflicts: conflicts,
        source: normSource(source, { oturum, tur, kanal }),
        confidence: c,
        createdAt: isoNow(now)
    };
    // A torn final line (crash mid-append) has no trailing newline: start this line fresh so the new
    // entry is not glued onto the broken one. Still append-only; nothing is rewritten.
    const raw = readText(file(root), "");
    const prefix = raw && !raw.endsWith("\n") ? "\n" : "";
    appendText(file(root), prefix + JSON.stringify(entry) + "\n");
    const warnings = conflicts.length ? [`UYARI: olası çelişki — aynı türde benzer etkin beyanlar: ${conflicts.join(", ")} (otomatik supersede yok; yine de geçerliyse supersede edin)`] : [];
    return { entry, added: true, duplicate: false, warnings };
}

export const loadStatements = load;
export const activeStatements = active;
export const summaryStatements = summary;
