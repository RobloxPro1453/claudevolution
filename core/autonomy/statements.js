// The owner's statement ledger (beyan defteri): .evrim/beyanlar.jsonl, append-only, one statement per
// line, next to (never instead of) the notes and lessons. Schema: { id, kind, text, actor, supersedes,
// possibleConflicts, source: { oturum, tur, kanal }, confidence, createdAt }. Status is derived, never
// stored: a statement is old (superseded) when some other statement's supersedes list names it.
// Ids are the SHA-256 of the canonical { kind, text, supersedes } (the knowledge.idOf pattern): the same
// statement never becomes two lines, on any machine. A torn/corrupt line is skipped on load and the file
// is never rewritten. The one write path is appendStatement -> appendText, after a privacy scan.
// Outbox (A2): if the ledger append itself fails (I/O), the fully validated entry is queued as one JSON
// line (same schema) in .evrim/beyanlar.outbox.jsonl in the same directory and replayOutbox appends it
// on a later opening/cycle once the ledger is writable again. Validation/privacy failures are never
// queued (a retry could never pass). appendStatement returns only after the ledger OR the outbox holds
// the entry; if both fail it throws — only then may no one say "biliyorum" (the skill rule).
// VISION derivation (A3): syncVision regenerates only the marked "Sahibinin kararlari" section of
// docs/VISION.md from the ledger, one-way (jsonl -> md); hand edits inside the marked range are
// overwritten, everything outside the section is left byte-for-byte untouched, and md is never read back.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { appendText, lines, readText, writeText } from "../lib/util.js";
import { scanText } from "../evolve/privacy.js";
import { jaccard } from "./knowledge.js";

export const KINDS = ["karar", "kural", "tercih", "red"];
export const CONFIDENCES = ["beyan", "aday"];
export const MAX_STATEMENT_SUMMARY = 20;
export const MAX_TEXT = 500;
export const file = (root) => path.join(root, ".evrim", "beyanlar.jsonl");
export const outboxFile = (root) => path.join(root, ".evrim", "beyanlar.outbox.jsonl");
export const VISION_BEGIN = "<!-- cv:vision-kararlar baslangic -->";
export const VISION_END = "<!-- cv:vision-kararlar bitis -->";
export const VISION_HEADING = "Sahibinin kararları";

const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}` : JSON.stringify(v));
export const normText = (t) => String(t || "").replace(/\s+/g, " ").trim();
const normList = (v) => [...new Set((Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).flatMap((x) => String(x).split(",")).map((x) => x.trim()).filter(Boolean))];
export const idOf = (kind, text, supersedes = []) => "s-" + crypto.createHash("sha256").update(canonical({ kind, text: normText(text).toLowerCase(), supersedes: [...normList(supersedes)].sort() })).digest("hex").slice(0, 16);

function parseEntries(text) {
    const out = [];
    for (const l of lines(text)) {
        if (!l.trim()) continue;
        try {
            const e = JSON.parse(l);
            if (e && typeof e === "object" && typeof e.id === "string" && typeof e.text === "string") out.push(e);
        } catch (_) { /* a broken/torn line is skipped, never rewritten away */ }
    }
    return out;
}
export function load(root) {
    return parseEntries(readText(file(root), ""));
}
// The outbox queue: same one-entry-per-line JSON shape as the ledger, in the same directory. An entry
// here is durable (appendStatement already returned) but not yet in the ledger; replayOutbox drains it.
export function loadOutbox(root) {
    return parseEntries(readText(outboxFile(root), ""));
}
// Append one entry as one line, starting a fresh line after a torn final line (no trailing newline).
function appendLine(p, entry) {
    const raw = readText(p, "");
    const prefix = raw && !raw.endsWith("\n") ? "\n" : "";
    appendText(p, prefix + JSON.stringify(entry) + "\n");
}
// C6+C7 merge seam: the candidate queue (cycle.js statementCandidate) shares THIS
// outbox file and entry shape. enqueueOutbox normalizes a candidate event (or a ready
// entry) into a ledger-shaped entry and queues it once per canonical id; drainOutbox
// moves the queue out (read + clear) so the caller re-offers each entry to
// appendStatement and re-queues only what still fails. One queue, one file.
export function enqueueOutbox(root, item) {
    if (!item || typeof item !== "object" || typeof item.id !== "string" || typeof item.text !== "string") throw new Error("kuyruğa yalnız kimlikli beyan kaydı girer");
    const entry = {
        id: item.id,
        kind: String(item.kind || "karar").trim().toLocaleLowerCase("tr"),
        text: normText(item.text),
        actor: String(item.actor || "owner"),
        supersedes: normList(item.supersedes || []),
        possibleConflicts: normList(item.possibleConflicts || []),
        source: normSource(item.source || {}),
        confidence: CONFIDENCES.includes(item.confidence) ? item.confidence : "aday",
        createdAt: isoNow(item.createdAt || item.at)
    };
    if (loadOutbox(root).some((e) => e.id === entry.id)) return entry;
    appendLine(outboxFile(root), entry);
    return entry;
}
export function drainOutbox(root) {
    const entries = loadOutbox(root);
    if (!entries.length) return entries;
    try { fs.unlinkSync(outboxFile(root)); } catch (_) { try { writeText(outboxFile(root), ""); } catch (_) { /* next drain retries */ } }
    return entries;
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
    if (existing) return { entry: existing, added: false, duplicate: true, queued: false, warnings: [] };
    // Already queued by an earlier failed ledger write: the same statement must not queue a second line.
    const queuedExisting = loadOutbox(root).find((e) => e.id === id);
    if (queuedExisting) return { entry: queuedExisting, added: false, duplicate: true, queued: true, warnings: [] };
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
    const warnings = conflicts.length ? [`UYARI: olası çelişki — aynı türde benzer etkin beyanlar: ${conflicts.join(", ")} (otomatik supersede yok; yine de geçerliyse supersede edin)`] : [];
    // Ledger append failed (I/O only — validation/privacy above already passed): queue the very same
    // entry in the outbox of the same directory. Returning normally (queued: true) is what makes
    // "biliyorum" legitimate; if the outbox also fails, throw so nobody can claim it.
    try {
        appendLine(file(root), entry);
    } catch (ledgerErr) {
        try {
            appendLine(outboxFile(root), entry);
        } catch (outboxErr) {
            throw new Error(`beyan yazılamadı: defter (${ledgerErr.message}) ve kuyruk (${outboxErr.message}) de yazılamadı; yazılmayan beyan "biliyorum" denemez`);
        }
        return { entry, added: false, duplicate: false, queued: true, warnings: [...warnings, `UYARI: beyan defterine yazılamadı (${ledgerErr.message}); kuyruğa alındı, sonraki açılışta/çevrimde replay edilecek`] };
    }
    return { entry, added: true, duplicate: false, queued: false, warnings };
}

// Drain the outbox into the ledger, oldest first. Idempotent by canonical id: an entry already in the
// ledger is a duplicate (dropped from the queue), an entry whose append still fails stays queued.
// Unparseable outbox lines never became entries (their appendLine never returned, so no "biliyorum" was
// possible for them) and drop out with the queue rewrite; nothing already in the ledger is ever rewritten.
// opts.onEntry(entry) fires right after each *new* entry lands in the ledger — this is the C7 hook:
// the `statement.candidate` event (for confidence "aday" entries) connects here, emitted at replay time
// for queued entries and at append time for direct ones. C6 deliberately emits no candidate event.
export function replayOutbox(root, opts = {}) {
    const pending = loadOutbox(root);
    if (!pending.length) return { replayed: [], duplicates: [], failed: [], remaining: 0 };
    const known = new Set(load(root).map((e) => e.id));
    const replayed = [], duplicates = [], failed = [], remaining = [];
    for (const entry of pending) {
        if (known.has(entry.id)) { duplicates.push(entry); continue; }
        // Queued entries were scanned before queueing on the appendStatement path, but a
        // candidate event queued unscanned (cycle.js) must never reach the ledger through
        // replay: re-scan here, poison stays queued and is reported, never landed.
        const bad = scanText(entry.text || "");
        if (bad.length) {
            failed.push({ id: entry.id, error: `gizlilik reddi: kuyruktaki kayıt taranamadı (${bad.map((b) => b.rule).join(", ")})` });
            remaining.push(entry);
            continue;
        }
        try {
            appendLine(file(root), entry);
            known.add(entry.id);
            replayed.push(entry);
            if (typeof opts.onEntry === "function") { try { opts.onEntry(entry); } catch (_) { /* a hook error never un-writes a landed entry */ } }
        } catch (e) {
            failed.push({ id: entry.id, error: e.message });
            remaining.push(entry);
        }
    }
    // Rewrite the queue with only what is still pending. If this rewrite itself fails, the old queue
    // still holds everything and the next replay deduplicates by id — landed entries stay safe.
    try {
        if (remaining.length) writeText(outboxFile(root), remaining.map((e) => JSON.stringify(e)).join("\n") + "\n");
        else { try { fs.unlinkSync(outboxFile(root)); } catch (_) { writeText(outboxFile(root), ""); } }
    } catch (_) { /* next replay retries; ledger copies already landed are durable */ }
    return { replayed, duplicates, failed, remaining: remaining.length };
}

// The VISION "Sahibinin kararlari" lines derived from ledger entries: confidence "aday" never enters
// (same rule as the cycle summary), newest first, superseded entries struck through but kept (the
// template's "eskisini silmeyin, üstünü çizin" rule), each dated from createdAt and carrying its id.
export function visionDecisionLines(entries) {
    const old = supersededIds(entries);
    const shown = entries.filter((e) => e.confidence !== "aday").slice().reverse();
    if (!shown.length) return ["(henüz kayıtlı beyan yok)"];
    return shown.map((e) => {
        const date = /^\d{4}-\d{2}-\d{2}/.test(String(e.createdAt || "")) ? String(e.createdAt).slice(0, 10) : null;
        const head = date ? `${date}: ` : "";
        return old.has(e.id)
            ? `- ~~${head}[${e.kind}] ${e.text}~~ (${e.id}, eski)`
            : `- ${head}[${e.kind}] ${e.text} (${e.id})`;
    });
}

// One-way derivation (jsonl -> md): regenerate the marked range of the "Sahibinin kararlari" section
// from the ledger. With markers present only the lines between them change; without markers the whole
// section body (up to the next "## " heading) is replaced and markers are inserted. Everything outside
// the section is preserved byte-for-byte. A missing file or missing section is a no-op, never an error
// the opening may trip on; the markdown is never parsed back into the ledger.
export function syncVision(root, vision = "docs/VISION.md") {
    const p = path.isAbsolute(vision) ? vision : path.join(root, vision);
    let raw;
    try { raw = readText(p); } catch (_) { return { changed: false, reason: "vision-yok", path: p }; }
    const body = visionDecisionLines(load(root));
    const beginIdx = raw.indexOf(VISION_BEGIN), endIdx = raw.indexOf(VISION_END);
    let next;
    if (beginIdx >= 0 && endIdx > beginIdx) {
        next = raw.slice(0, beginIdx + VISION_BEGIN.length) + "\n" + body.join("\n") + "\n" + raw.slice(endIdx);
    } else {
        const m = new RegExp(`^##[ \\t]+${VISION_HEADING}[ \\t]*\\r?$`, "m").exec(raw);
        if (!m) return { changed: false, reason: "bolum-yok", path: p };
        const headEnd = m.index + m[0].length;
        const rest = raw.slice(headEnd);
        const nh = /\r?\n##[ \t]/.exec(rest);
        const suffixStart = nh ? headEnd + nh.index + (nh[0].startsWith("\r") ? 2 : 1) : raw.length;
        next = raw.slice(0, headEnd) + "\n\n" + VISION_BEGIN + "\n" + body.join("\n") + "\n" + VISION_END + "\n"
            + (suffixStart < raw.length ? "\n" + raw.slice(suffixStart) : "");
    }
    if (next === raw) return { changed: false, path: p, lines: body.length };
    writeText(p, next);
    return { changed: true, path: p, lines: body.length };
}

export const loadStatements = load;
export const activeStatements = active;
export const summaryStatements = summary;
export const loadOutboxEntries = loadOutbox;
export const flushOutbox = replayOutbox;
export const deriveVision = syncVision;
