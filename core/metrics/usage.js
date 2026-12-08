// Token use on all four platforms the package supports, read from the files each one keeps (no network):
//  - Codex: ${CODEX_HOME:-~/.codex}/{sessions,archived_sessions}/**/*.jsonl, event_msg/token_count lines;
//    only the real increase of total_token_usage is counted (last_token_usage is a turn delta that the
//    cumulative total may already hold, so adding both double-counts retries). Ported from ccusage
//    rust/adapters/codex (MIT). Zstandard-compressed rollouts (.jsonl.zst) are counted as skipped.
//  - Antigravity: ~/.gemini/{antigravity,antigravity-cli,antigravity-ide,antigravity-backup,antigravity-acp}/
//    conversations/*.db plus the sixth root ~/.config/antigravity (ccusage R01-004); ANTIGRAVITY_DATA_DIR
//    overrides the roots. Two tables: gen_metadata (chat model = field 1, usage = field 4, input 2,
//    output 3, cache write 4, cache read 5, reasoning 9; time = field 9 -> 4 -> seconds) and steps
//    (usage = field 9; a step time at field 1/8 when the version keeps one). Read with node:sqlite when the
//    runtime has it; else skipped. (The plan's ".../conversation_summaries.db" path was wrong: ERRATA E19.)
//  - OpenCode: ${XDG_DATA_HOME:-~/.local/share}/opencode/opencode.db (session_message rows with
//    type assistant/compaction; tokens {input,output,reasoning,cache{read,write}}, time {created,completed})
//    with the older storage/message/**/*.json layout as a fallback. Unimplemented there: session_v2
//    per-session aggregate fallback, fork-boundary trimming and Claude cross-dedup (`providerID:
//    claude-agent`) — doğrulanamadı.
//  - Claude: core/metrics/blocks.js (already).
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { Buffer } from "node:buffer";
import { home } from "../lib/util.js";

const dayOf = (iso) => String(iso || "").slice(0, 10);
const empty = () => ({ input: 0, cached: 0, output: 0, reasoning: 0, calls: 0 });
const addTo = (acc, u) => { for (const k of ["input", "cached", "output", "reasoning"]) acc[k] += u[k] || 0; acc.calls++; };

function walk(dir, out = []) {
    let es = [];
    try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; }
    for (const e of es) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, out); else out.push(p); }
    return out;
}

// One Codex rollout: [{ day, input, cached, output, reasoning }].
export function codexEvents(text) {
    const out = [];
    let prev = null;
    for (const line of String(text).split(/\r?\n/)) {
        if (!line.includes('"token_count"')) continue;
        let j;
        try { j = JSON.parse(line); } catch (_) { continue; }
        const p = j.payload || {};
        if (j.type !== "event_msg" || p.type !== "token_count" || !p.info) continue;
        const total = p.info.total_token_usage, last = p.info.last_token_usage;
        // The cumulative total is authoritative: count only its real increase since the previous record.
        // When it did not move, last_token_usage still describes a turn (usually a retry) whose tokens the
        // total already holds, so adding it would count them twice. A record with no total falls back to last.
        let u = null;
        if (total) {
            u = prev ? Object.fromEntries(Object.keys(total).map((k) => [k, Math.max(0, (total[k] || 0) - (prev[k] || 0))])) : total;
            prev = total;
            if (!Object.values(u).some((v) => v > 0)) u = null;
        } else if (last) {
            u = last;
        }
        if (!u) continue;
        out.push({ day: dayOf(j.timestamp), input: u.input_tokens || 0, cached: u.cached_input_tokens || 0, output: u.output_tokens || 0, reasoning: u.reasoning_output_tokens || 0 });
    }
    return out;
}

export function codexUsage({ homes = [process.env.CODEX_HOME || path.join(home(), ".codex")] } = {}) {
    const byDay = {}, seen = new Set();
    let files = 0, skipped = 0;
    for (const h of homes) for (const sub of ["sessions", "archived_sessions"]) {
        for (const f of walk(path.join(h, sub))) {
            if (f.endsWith(".jsonl.zst")) { skipped++; continue; }
            if (!f.endsWith(".jsonl")) continue;
            const rel = path.relative(path.join(h, sub), f);
            if (seen.has(rel)) continue; // sessions/ wins over archived_sessions/ for the same rollout
            seen.add(rel);
            files++;
            let text = "";
            try { text = fs.readFileSync(f, "utf8"); } catch (_) { continue; }
            for (const e of codexEvents(text)) addTo(byDay[e.day] || (byDay[e.day] = empty()), e);
        }
    }
    return { platform: "codex", files, skipped, byDay };
}

// --- minimal protobuf reader: fields of one message as [{ number, wire, value }] ---
export function decodeFields(buf) {
    const out = [];
    let i = 0;
    const varint = () => { let v = 0n, shift = 0n; for (;;) { if (i >= buf.length) throw new Error("cut varint"); const b = buf[i++]; v |= BigInt(b & 0x7f) << shift; if (!(b & 0x80)) return v; shift += 7n; } };
    while (i < buf.length) {
        const key = Number(varint()), number = key >> 3, wire = key & 7;
        if (wire === 0) out.push({ number, wire, value: Number(varint()) });
        else if (wire === 2) { const len = Number(varint()); out.push({ number, wire, value: buf.subarray(i, i + len) }); i += len; }
        else if (wire === 1) i += 8;
        else if (wire === 5) i += 4;
        else throw new Error(`wire type ${wire}`);
    }
    return out;
}
const fBytes = (fs_, n) => (fs_.find((f) => f.number === n && f.wire === 2) || {}).value;
const fVar = (fs_, n) => (fs_.find((f) => f.number === n && f.wire === 0) || {}).value || 0;
// Epoch seconds or milliseconds -> "YYYY-MM-DD" (ccusage adapters mix both).
const dayOfEpoch = (v) => {
    const n = Number(v) || 0;
    if (n <= 0) return null;
    return new Date(n > 1e11 ? n : n * 1000).toISOString().slice(0, 10);
};
// One identity key per generation so the gen_metadata and steps tables cannot count the same turn twice
// (ccusage R01-004 tries response:, provider:, message:). Field 6 is a provider ENUM in the verified field
// map (3=Vertex, 24=Gemini, 30=Evergreen), so it cannot identify one turn; only the response/message ids
// are used here. Retry-info mirror copies stay unverified (doğrulanamadı).
function antigravityKey(u, fallback) {
    for (const [name, n] of [["response", 11], ["message", 7]]) {
        const f = u.find((x) => x.number === n && (x.wire === 2 || x.wire === 0));
        if (!f) continue;
        const v = f.wire === 2 ? Buffer.from(f.value).toString("utf8") : String(f.value);
        if (v) return `${name}:${v}`;
    }
    return fallback;
}

export function antigravityGeneration(blob) {
    const root = decodeFields(blob);
    const chat = fBytes(root, 1);
    if (!chat) return null;
    const cm = decodeFields(chat);
    const usageBlob = fBytes(cm, 4);
    if (!usageBlob) return null;
    const u = decodeFields(usageBlob);
    let day = null;
    const gen = fBytes(cm, 9);
    if (gen) { const ts = fBytes(decodeFields(gen), 4); if (ts) day = dayOfEpoch(fVar(decodeFields(ts), 1)); }
    return { day, input: fVar(u, 2), output: fVar(u, 3), cacheWrite: fVar(u, 4), cached: fVar(u, 5), reasoning: fVar(u, 9), key: antigravityKey(u, "gen") };
}

// One row of the second table (steps): usage blob at field 9. Its per-step time lives at field 1/8; the
// exact nesting differs between Antigravity builds (doğrulanamadı), so try a bare epoch and the
// gen_metadata-style nested timestamp, then let the conversation day stand in.
export function antigravityStep(blob) {
    const root = decodeFields(blob);
    const usageBlob = fBytes(root, 9);
    if (!usageBlob) return null;
    const u = decodeFields(usageBlob);
    let day = null;
    for (const n of [1, 8]) {
        const f = root.find((x) => x.number === n && (x.wire === 0 || x.wire === 2));
        if (!f) continue;
        if (f.wire === 0) day = dayOfEpoch(f.value);
        else {
            const inner = decodeFields(f.value);
            const ts = fBytes(inner, 4);
            const s = ts ? fVar(decodeFields(ts), 1) : fVar(inner, 1);
            day = dayOfEpoch(s);
        }
        if (day) break;
    }
    return { day, input: fVar(u, 2), output: fVar(u, 3), cacheWrite: fVar(u, 4), cached: fVar(u, 5), reasoning: fVar(u, 9), key: antigravityKey(u, "step") };
}

// ANTIGRAVITY_DATA_DIR (comma separated) or the six default roots; the plan carried five and missed
// ~/.config/antigravity (ccusage R01-004).
export function antigravityRoots(env = process.env) {
    const homeDir = env.USERPROFILE || env.HOME || home();
    const expand = (s) => (s === "~" ? homeDir : s.startsWith("~/") || s.startsWith("~\\") ? path.join(homeDir, s.slice(2)) : s);
    const raw = String(env.ANTIGRAVITY_DATA_DIR || "").trim();
    if (raw) return raw.split(/[,;]/).map((s) => expand(s.trim())).filter(Boolean);
    return [
        ...["antigravity", "antigravity-cli", "antigravity-ide", "antigravity-backup", "antigravity-acp"].map((r) => path.join(homeDir, ".gemini", r)),
        path.join(homeDir, ".config", "antigravity")
    ];
}

export async function antigravityUsage({ roots = null, env = process.env, openDb = null } = {}) {
    const byDay = {};
    let files = 0, skipped = 0, steps = 0, why = null;
    const seen = new Set();
    const dirs = Array.isArray(roots) ? roots : antigravityRoots(env);
    let open = openDb;
    if (!open) {
        try { const { DatabaseSync } = await import("node:sqlite"); open = (f) => new DatabaseSync(f, { readOnly: true }); } catch (_) { why = "bu çalışma ortamında node:sqlite yok"; }
    }
    const count = (g, day) => {
        if (!g) { skipped++; return; }
        if (g.key) { if (seen.has(g.key)) return; seen.add(g.key); }
        addTo(byDay[day || "?"] || (byDay[day || "?"] = empty()), g);
    };
    for (const r of dirs) {
        for (const f of walk(path.join(r, "conversations")).filter((p) => p.endsWith(".db"))) {
            if (!open) { skipped++; continue; }
            let db;
            try {
                db = open(f);
                files++;
                // Newer versions keep no time per generation: the conversation's own time (trajectory blob, field 2
                // -> seconds) dates its rows instead (ccusage parse_trajectory_timestamp).
                let convDay = null;
                try {
                    const t = db.prepare("SELECT data FROM trajectory_metadata_blob ORDER BY rowid ASC LIMIT 1").get();
                    const ts = t && fBytes(decodeFields(Buffer.from(t.data)), 2);
                    const s = ts ? fVar(decodeFields(ts), 1) : 0;
                    convDay = dayOfEpoch(s);
                } catch (_) { /* older layout */ }
                let gens = [];
                try { gens = db.prepare("SELECT data FROM gen_metadata ORDER BY idx ASC").all(); } catch (_) { /* table yok */ }
                for (const row of gens) {
                    let g = null;
                    try { g = antigravityGeneration(Buffer.from(row.data)); } catch (_) { /* unreadable row */ }
                    count(g, g && (g.day || convDay));
                }
                let st = [];
                try { st = db.prepare("SELECT metadata FROM steps WHERE metadata IS NOT NULL ORDER BY idx ASC").all(); } catch (_) { /* table yok */ }
                for (const row of st) {
                    steps++;
                    let g = null;
                    try { g = antigravityStep(Buffer.from(row.metadata)); } catch (_) { /* unreadable row */ }
                    count(g, g && (g.day || convDay));
                }
            } catch (_) { skipped++; } finally { try { db && db.close(); } catch (_) { /* closed */ } }
        }
    }
    return { platform: "antigravity", files, skipped, steps, why, byDay };
}

// --- OpenCode: <data>/opencode.db ---
// Data dir: XDG_DATA_HOME/opencode, else ~/.local/share/opencode (the same path on Windows; verified in
// packages/util/test/global-roots.test.ts). Current DB rows: session_message (type assistant/compaction,
// data JSON with tokens {input,output,reasoning,cache{read,write}} and time {created,completed}; verified in
// packages/schema/src/{token-usage,session-message}.ts and core/src/session/sql.ts). Older installs left
// JSON files under storage/message/<sessionID>/<messageID>.json; those are read only when the DB counts
// nothing, so one message is never counted twice.
export function opencodeDataDir(env = process.env) {
    const homeDir = env.USERPROFILE || env.HOME || home();
    const xdg = String(env.XDG_DATA_HOME || "").trim();
    return path.join(xdg || path.join(homeDir, ".local", "share"), "opencode");
}

export function opencodeDbPath(env = process.env) {
    const raw = String(env.OPENCODE_DB || "").trim();
    if (raw && raw !== ":memory:") return raw;
    const dir = opencodeDataDir(env);
    const exact = path.join(dir, "opencode.db");
    if (fs.existsSync(exact)) return exact;
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => /^opencode-.*\.db$/i.test(n)).sort(); } catch (_) { /* yok */ }
    return names.length ? path.join(dir, names[0]) : exact;
}

// One assistant/compaction record -> { day, input, cached, output, reasoning }. Accepts the message itself
// or a { type, data } row wrapper. cache.write is left out of `cached` like the antigravity reader (cached
// means cache read everywhere in this file).
function opencodeRecord(input) {
    if (!input || typeof input !== "object") return null;
    const j = input.tokens ? input : (input.data && typeof input.data === "object" ? { ...input.data, type: input.data.type || input.type } : input);
    if (j.type && j.type !== "assistant" && j.type !== "compaction") return null;
    if (j.type === "compaction" && j.status !== "completed") return null;
    const t = j.tokens;
    if (!t || typeof t !== "object") return null;
    const at = Number((j.time && (j.time.completed ?? j.time.created)) ?? j.timeCompleted ?? j.timeCreated);
    const n = (v) => Number(v) || 0;
    return {
        day: Number.isFinite(at) && at > 0 ? new Date(at).toISOString().slice(0, 10) : null,
        input: n(t.input),
        cached: n(t.cache && t.cache.read),
        output: n(t.output),
        reasoning: n(t.reasoning)
    };
}

export function opencodeEvents(text) {
    const out = [];
    for (const line of String(text).split(/\r?\n/)) {
        const s = line.trim();
        if (!s) continue;
        let j;
        try { j = JSON.parse(s); } catch (_) { continue; }
        const e = opencodeRecord(j);
        if (e) out.push(e);
    }
    return out;
}

export async function opencodeUsage({ db = null, dataDir = null, openDb = null, env = process.env } = {}) {
    const dir = dataDir || opencodeDataDir(env);
    const file = db || opencodeDbPath(env);
    const byDay = {};
    let files = 0, skipped = 0, why = null, read = 0;
    const count = (e) => { if (!e) { skipped++; return; } read++; addTo(byDay[e.day || "?"] || (byDay[e.day || "?"] = empty()), e); };
    let open = openDb;
    if (!open) {
        try { const { DatabaseSync } = await import("node:sqlite"); open = (f) => new DatabaseSync(f, { readOnly: true }); } catch (_) { why = "bu çalışma ortamında node:sqlite yok"; }
    }
    if (open && fs.existsSync(file)) {
        let dbh;
        try {
            dbh = open(file);
            files++;
            const rows = dbh.prepare("SELECT type, data FROM session_message WHERE type IN ('assistant','compaction')").all();
            for (const row of rows) {
                let j;
                try { j = typeof row.data === "string" ? JSON.parse(row.data) : row.data; } catch (_) { skipped++; continue; }
                count(opencodeRecord({ ...(j || {}), type: row.type || (j && j.type) }));
            }
        } catch (e) {
            skipped++;
            why = why || `OpenCode veritabanı okunamadı: ${(e && e.message) || e}`;
        } finally { try { dbh && dbh.close(); } catch (_) { /* closed */ } }
    }
    if (!read) {
        for (const f of walk(path.join(dir, "storage", "message")).filter((p) => p.endsWith(".json"))) {
            files++;
            let j;
            try { j = JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { skipped++; continue; }
            count(opencodeRecord(j));
        }
    }
    if (!files && !why) why = "OpenCode kaydı yok";
    return { platform: "opencode", files, skipped, db: file, why, byDay };
}

export const sumDays = (byDay, days) => days.reduce((acc, d) => { const x = byDay[d]; if (x) for (const k of Object.keys(acc)) acc[k] += x[k] || 0; return acc; }, empty());
export const lastDays = (n, now = new Date()) => Array.from({ length: n }, (_, i) => new Date(now.getTime() - i * 86400e3).toISOString().slice(0, 10));
