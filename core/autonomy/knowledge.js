// The lasting memory: .evrim/knowledge.jsonl, one fact per line, next to (never instead of) DERSLER.md.
// Schema after metaswarm knowledge/*.jsonl (MIT): { id, type, fact, recommendation, confidence, provenance[],
// tags[], affectedFiles[], createdAt, updatedAt, usageCount, helpfulCount, outdated }. Ideas from zeroshot
// active_memory (MIT): an entry tied to files goes stale when those files are gone (source_guard.rs), and
// retrieval takes the strongest single match, not a count of repeated words (retrieval.rs: exact file 1000,
// folder 800, identifier 700, word 100). Ids are the SHA-256 of the canonical { type, fact } (craft-anything
// evidence canonical ids, H13): the same fact never becomes two entries, on any machine.
import crypto from "node:crypto";
import path from "node:path";
import { exists, lines, readText, writeText } from "../lib/util.js";

export const file = (root) => path.join(root, ".evrim", "knowledge.jsonl");
// Quarantine of lines that do not parse (MOTOR v2 B4), beside the store it came from:
// .evrim/knowledge.jsonl.corrupt.jsonl, one verbatim broken line per line.
export const corruptFile = (root) => `${file(root)}.corrupt.jsonl`;
const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}` : JSON.stringify(v));
const normFact = (t) => String(t || "").replace(/^\s*-\s+/, "").replace(/\s+/g, " ").trim();
export const idOf = (type, fact) => "k-" + crypto.createHash("sha256").update(canonical({ type, fact: normFact(fact).toLowerCase() })).digest("hex").slice(0, 16);

const WORD = /[\p{L}\p{N}_]{3,}/gu;
export const words = (t) => new Set((String(t).toLocaleLowerCase("tr").match(WORD) || []));
export function jaccard(a, b) {
    const A = words(a), B = words(b);
    if (!A.size || !B.size) return 0;
    let inter = 0;
    for (const w of A) if (B.has(w)) inter++;
    return inter / (A.size + B.size - inter);
}
// Paths a fact names ("core/delegate/agent.js:464", "src/ui.rs").
export const pathsIn = (t) => [...new Set((String(t).match(/(?:[\w.-]+\/)+[\w.-]+\.\w{1,6}|\b[\w-]+\.(?:rs|js|ts|py|go|json|toml|md|ps1|cs)\b/g) || []).map((p) => p.replace(/:\d+$/, "")))];

// Reading never throws on a broken line (or a missing file): valid entries come back and the broken
// lines are reported separately, so the next writer can quarantine them instead of rewriting them away.
function parseKnowledge(root) {
    const entries = [], corrupt = [];
    for (const l of lines(readText(file(root), ""))) {
        if (!l.trim()) continue;
        try { entries.push(JSON.parse(l)); } catch (_) { corrupt.push(l); }
    }
    return { entries, corrupt };
}
export function load(root) { return parseKnowledge(root).entries; }

// Writes each broken line verbatim to corruptFile(root), once: dedupe is by the exact raw line,
// against both the lines already quarantined and repeats inside this batch (first-seen order kept).
// No broken line (or none new) -> nothing is written. Runs before the main file is overwritten;
// if it throws, the caller aborts with the main file still untouched.
function quarantine(root, corrupt) {
    if (!corrupt.length) return 0;
    const dest = corruptFile(root), prior = readText(dest, "");
    const seen = new Set(lines(prior));
    const fresh = [...new Set(corrupt)].filter((l) => !seen.has(l));
    if (!fresh.length) return 0;
    writeText(dest, `${prior && !prior.endsWith("\n") ? prior + "\n" : prior}${fresh.join("\n")}\n`);
    return fresh.length;
}
const serialize = (entries) => entries.map((e) => JSON.stringify(e)).join("\n") + (entries.length ? "\n" : "");

export function makeEntry({ type = "lesson", fact, recommendation = "", confidence = "observed", provenance = [], tags = [], affectedFiles = null, now = new Date() }) {
    const f = normFact(fact);
    return { id: idOf(type, f), type, fact: f, recommendation, confidence, provenance, tags, affectedFiles: affectedFiles || pathsIn(f), createdAt: now.toISOString(), updatedAt: now.toISOString(), usageCount: 0, helpfulCount: 0, outdated: false };
}

// Adds entries; an existing id or a near twin (same type, Jaccard >= 0.8) is merged (provenance joined,
// usage counted) instead of written twice. Returns { entries, added, merged }.
export function merge(existing, incoming, { threshold = 0.8, now = new Date() } = {}) {
    const entries = existing.map((e) => ({ ...e }));
    let added = 0, merged = 0;
    for (const n of incoming) {
        const twin = entries.find((e) => e.id === n.id) || entries.find((e) => e.type === n.type && jaccard(e.fact, n.fact) >= threshold);
        if (twin) {
            // Touched only when something is new: merging the same lines again changes no byte (idempotent update).
            const seen = new Set(twin.provenance.map((p) => JSON.stringify(p)));
            const fresh = n.provenance.filter((p) => !seen.has(JSON.stringify(p))), tags = n.tags.filter((t) => !twin.tags.includes(t));
            if (fresh.length || tags.length) { twin.provenance.push(...fresh); twin.tags.push(...tags); twin.updatedAt = now.toISOString(); }
            merged++;
        } else { entries.push(n); added++; }
    }
    return { entries, added, merged };
}

export function add(root, incoming, opts = {}) {
    const { entries, corrupt } = parseKnowledge(root);
    quarantine(root, corrupt);
    const r = merge(entries, [].concat(incoming), opts);
    writeText(file(root), serialize(r.entries));
    return r;
}

// DERSLER.md / HATALAR.md bullet lines as entries (the files are read, never changed).
export function fromMemoryFiles(root, autonomyDir = ".evrim/otonom", now = new Date()) {
    const out = [];
    for (const [name, type] of [["DERSLER.md", "lesson"], ["HATALAR.md", "gotcha"]]) {
        const rel = path.posix.join(autonomyDir.replace(/\\/g, "/"), name);
        const text = readText(path.join(root, rel), "").replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "));
        lines(text).forEach((l, i) => {
            if (!/^\s*-\s+\S/.test(l)) return;
            out.push(makeEntry({ type, fact: l, confidence: "reported", provenance: [{ source: rel, ref: `line ${i + 1}` }], tags: [name === "HATALAR.md" ? "hata" : "ders"], now }));
        });
    }
    return out;
}

// The knowledge file as the update would write it: existing entries kept, the memory files' lines added.
export function migratedText(root, autonomyDir, now = new Date()) {
    const { entries, corrupt } = parseKnowledge(root);
    // The returned text replaces knowledge.jsonl when the update is applied, so its broken lines are
    // quarantined here, in the same step (deduped, so a repeated plan writes nothing new).
    quarantine(root, corrupt);
    const r = merge(entries, fromMemoryFiles(root, autonomyDir, now), { now });
    return serialize(r.entries);
}

// An entry tied to files is outdated when none of them exists any more (zeroshot source guard idea).
export function isOutdated(root, e) {
    if (e.outdated) return true;
    const files = (e.affectedFiles || []).filter((p) => p.includes("/"));
    return files.length > 0 && files.every((p) => !exists(path.join(root, p)));
}

// The entries that best match a query, strongest single match first; outdated ones never.
export function retrieve(root, { files = [], text = "", limit = 8 } = {}) {
    const fileSet = new Set(files.map((f) => String(f).replace(/\\/g, "/")));
    const folders = new Set([...fileSet].map((f) => f.split("/").slice(0, -1).join("/")).filter(Boolean));
    const q = words(text);
    const scored = [];
    for (const e of load(root)) {
        if (isOutdated(root, e)) continue;
        if (e.type === AUTOPSY_TYPE) continue; // a run-end autopsy is a candidate, never a permanent lesson here; prime shows it only in the bounded autopsy summary
        let s = 0;
        for (const p of e.affectedFiles || []) {
            if (fileSet.has(p) || [...fileSet].some((f) => f.endsWith("/" + p))) s = Math.max(s, 1000);
            else if (folders.has(p.split("/").slice(0, -1).join("/"))) s = Math.max(s, 800);
        }
        const ew = words(e.fact);
        let hits = 0;
        for (const w of q) if (ew.has(w)) { hits++; if (/[_.]|[a-z][A-Z]/.test(w) || w.length >= 8) s = Math.max(s, 700); }
        if (hits >= 2) s = Math.max(s, 500); else if (hits === 1) s = Math.max(s, 100);
        if (s > 0) scored.push({ entry: e, score: s + (e.type === "rejected-hypothesis" || e.type === "gotcha" ? 50 : 0) + Math.min(40, e.helpfulCount * 10) });
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function note(root, entry) { return add(root, [makeEntry(entry)]); }

// ---- Run-end autopsy + self-reflection (H33/H34, C8; appended below note(), away from load()'s broken-line region) ----
// A failed or half-finished run becomes a lesson CANDIDATE in this same store: type AUTOPSY_TYPE with
// confidence "aday" (the statements ledger's candidate word), never a permanent "lesson"/"observed"
// entry. retrieve() skips candidates; prime() shows only the bounded summary below, so the candidate
// costs a fixed few lines until it is judged. The source guard is kept: autopsies() drops entries
// whose affected files are all gone (isOutdated), exactly like retrieve().
export const AUTOPSY_TYPE = "autopsy-candidate";
export const AUTOPSY_CONFIDENCE = "aday";
export const MAX_AUTOPSY_SUMMARY = 3;
export const MAX_AUTOPSY_CHARS = 180;

const clip = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length <= n ? t : t.slice(0, Math.max(1, n - 1)).trimEnd() + "…"; };
const STOP_CAUSES = {
    steps: ["adım sınırında yarım kaldı", "işi küçült ya da adım bütçesini gözden geçir; aynı görevi aynı adımla tekrar başlatma"],
    budget: ["bütçe sınırında yarım kaldı", "kapsamı küçültüp yeniden dene; aynı büyüklükte işi aynı bütçeyle tekrar başlatma"],
    loop: ["tekrar döngüsünde durdu", "yaklaşımı değiştir; aynı döngüyü tekrarlama, önce farklı bir kanıt koş"],
    stagnation: ["ilerleme durdu (stagnation)", "ilerleme işaretini değiştir ve ara adımı doğrula; aynı tarifle körlemesine sürme"],
    api: ["API hatasında durdu", "API düzelince aynı işi kaldığı yerden sürdür; bu kesintiyi kök neden sayma"]
};

// Pure candidate extraction from one run record ({ task, status, stopReason, steps, at, apiKind, files };
// autotune.runs() shape). A finished run (stopReason "finish" and status "done", or no failure signal
// at all) yields null — no evidence, no candidate. The fact stays bounded and carries no timestamp,
// so repeated failures of the same run merge in add() (provenance joined) instead of multiplying.
export function autopsyOf(run, { task = "", files = null, source = "", ref = "" } = {}) {
    if (!run || typeof run !== "object") return null;
    const stop = run.stopReason ? String(run.stopReason) : null;
    const status = run.status ? String(run.status) : null;
    if (!((stop && stop !== "finish") || (status && status !== "done"))) return null;
    const label = clip(task || run.task || "koşu", 60) || "koşu";
    const [cause, recommendation] = STOP_CAUSES[stop] || [status ? `durumu ${status} (bitmedi)` : `durma nedeni ${clip(stop, 40)}`, "kök nedeni doğrula; aynı tarifle tekrar deneme, önce küçük bir kanıt koş"];
    const causeText = stop === "api" && run.apiKind ? `${cause} (${clip(run.apiKind, 30)})` : cause;
    const steps = Number.isFinite(Number(run.steps)) && run.steps !== null && run.steps !== undefined && String(run.steps).trim() !== "" ? `${Math.round(Number(run.steps))} adım` : null;
    const detail = [steps, stop ? `durma: ${stop}` : null, status ? `durum: ${status}` : null].filter(Boolean).join(", ");
    const fact = clip(`Otopsi adayı: ${label} ${causeText}${detail ? ` (${detail})` : ""}`, 220);
    const affectedFiles = (Array.isArray(files) ? files : Array.isArray(run.files) ? run.files : []).map((f) => String(f).replace(/\\/g, "/")).filter(Boolean);
    const at = run.at ? String(run.at).slice(0, 19) : "";
    return {
        type: AUTOPSY_TYPE, fact, recommendation, confidence: AUTOPSY_CONFIDENCE,
        provenance: [{ source: source || "koşu kaydı", ref: ref || [label, at].filter(Boolean).join(" ") }],
        tags: ["koşu-sonu-otopsisi"], affectedFiles,
        task: label, stopReason: stop, status, at: run.at || null
    };
}

// Records the candidate through the normal store write (makeEntry + add/merge dedup), so a re-run of
// the same autopsy merges instead of duplicating. Returns { candidate, added, merged }.
export function recordAutopsy(root, run, opts = {}) {
    const a = autopsyOf(run, opts);
    if (!a) return { candidate: null, added: 0, merged: 0 };
    const now = opts.now || new Date();
    const entry = makeEntry({ ...a, now });
    const r = add(root, [entry], { now });
    return { candidate: entry, added: r.added, merged: r.merged };
}

export const isAutopsyCandidate = (e) => !!e && e.type === AUTOPSY_TYPE;

// Previous autopsies, newest first, source guard applied (entries whose files are all gone drop out).
export function autopsies(root, { limit = MAX_AUTOPSY_SUMMARY } = {}) {
    const n = Math.max(0, Number.isFinite(Number(limit)) ? Math.round(Number(limit)) : MAX_AUTOPSY_SUMMARY);
    if (!n) return [];
    return load(root)
        .map((e, i) => ({ e, i }))
        .filter(({ e }) => isAutopsyCandidate(e) && !isOutdated(root, e))
        .sort((a, b) => String(b.e.createdAt || "").localeCompare(String(a.e.createdAt || "")) || b.i - a.i)
        .slice(0, n)
        .map(({ e }) => e);
}

// The prime/self-reflection summary: at most `limit` lines, each at most `maxChars`, date-prefixed.
export function autopsySummary(root, { limit = MAX_AUTOPSY_SUMMARY, maxChars = MAX_AUTOPSY_CHARS } = {}) {
    const n = Math.max(20, Number.isFinite(Number(maxChars)) && Number(maxChars) ? Math.round(Number(maxChars)) : MAX_AUTOPSY_CHARS);
    return autopsies(root, { limit }).map((e) => clip(`${String(e.createdAt || "").slice(0, 10)} ${normFact(e.fact)}`, n));
}
