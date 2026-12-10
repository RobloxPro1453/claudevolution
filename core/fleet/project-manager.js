// Çoklu proje yöneticisi: birden fazla proje, her biri tek kesintisiz oturum.
//
// Saf iş mantığıdır: ağ yok, CLI yok. Yalnız `<root>/.evrim/projects.state.json`
// dosyasına dokunur. Sıcak yolda proje başına tek oturum kilidi tutulur; proje
// değişince eski oturum arka planda yaşamaya devam eder, bağlamı yeni projeye
// taşınmaz (her projenin kendi bağlamı vardır), istenirse `handoffContext` ile
// damıtılmış özet açıkça devredilir.
//
// Durum yazımı atomiktir (`writeJson` → geçici dosya + rename) ve her mutasyon
// `withFileLock` altında oku-değiştir-yaz yapar; iki süreç birbirinin güncellemesini
// ezmez. Bozuk dosya fırlatmaz: baytlar `.corrupt` yedeğine kopyalanır, `problems`
// kaydı düşülür, boş durumla devam edilir. Hiçbir proje/ders/arşiv kaydı silinmez;
// `removeProject` kaydı `archive` altına taşır.
//
// Bağlam özeti deterministiktir (LLM yok): atılan kayıtların sayısı, token toplamı,
// ilk/son metin kırpıntısı ve sha256 kısa özeti. Aynı girdi aynı özeti verir.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { readJson, writeJson } from "../lib/util.js";
import { withFileLock } from "../lib/filelock.js";
import { primarySlotCapacity } from "../autonomy/share.js"; // C4: ortak kapasite çekirdeği (share.js)

export const STATE_REL = path.join(".evrim", "projects.state.json");
export const STATE_VERSION = 1;
export const SCOPES = Object.freeze({ PROJECT: "project", UNIVERSAL: "universal" });
export const DEFAULT_PRIORITY = 0;
export const PRIORITY_MAX = 9;
export const DEFAULT_SLICE_MS = 5 * 60 * 1000;
export const DEFAULT_CONTEXT_BUDGET = 1200;
export const COMPACT_KEEP = 6;
export const STARVE_AFTER = 3;
export const DEFAULT_SESSION_TIMEOUT_MS = 30 * 60 * 1000;
export const PROJECT_ID_RE = /^[a-z0-9][a-z0-9._-]*$/i;
export const MAX_PROJECT_ID = 128;

const MAX_INHERITED = 24;
const STAT_KEYS = ["added", "archived", "ticks", "switches", "compactions", "handoffs", "lessons", "slots"];

export const stateFile = (root) => path.join(root, STATE_REL);

const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const textOf = (v) => (typeof v === "string" ? v.trim() : "");
const toMs = (v, fallback = Date.now()) => {
    if (v instanceof Date) return v.getTime();
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
};
const iso = (ms) => new Date(toMs(ms)).toISOString();
const isoOrNull = (v) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);
const numOrNull = (v) => (v === null || v === undefined || v === "" ? null : (Number.isFinite(Number(v)) ? Number(v) : null));
const int = (v, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const round = (v, digits = 1) => {
    const m = 10 ** digits;
    return Math.round((v + Number.EPSILON) * m) / m;
};
const clip = (v, n = 60) => String(v).replace(/\s+/g, " ").trim().slice(0, n);
const safeJson = (v) => {
    try { return JSON.stringify(v) ?? String(v); } catch (_) { return String(v); }
};

// Token tahmini deterministiktir: ~4 karakter = 1 token, en az 1.
export function estimateTokens(value) {
    const text = typeof value === "string" ? value : safeJson(value);
    return Math.max(1, Math.ceil(text.length / 4));
}

function emptyContext() {
    return { items: [], inherited: [], summary: null, dropped: 0, compactedAt: null, updatedAt: null };
}

function normalizeContextItem(raw) {
    const o = typeof raw === "string" ? { text: raw } : obj(raw);
    const text = textOf(o.text ?? o.content ?? o.note);
    if (!text) return null;
    return { kind: textOf(o.kind) || "note", text, tokens: int(o.tokens, estimateTokens(text), 1), at: isoOrNull(o.at) };
}

function normalizeInherited(raw) {
    const o = obj(raw);
    const from = textOf(o.from);
    const summary = textOf(o.summary ?? o.text);
    if (!from || !summary) return null;
    return { from, summary, tokens: int(o.tokens, estimateTokens(summary), 1), at: isoOrNull(o.at), reason: textOf(o.reason) || "handoff" };
}

function normalizeContext(raw) {
    const c = obj(raw);
    const items = Array.isArray(c.items) ? c.items.map(normalizeContextItem).filter(Boolean) : [];
    const inherited = Array.isArray(c.inherited) ? c.inherited.map(normalizeInherited).filter(Boolean) : [];
    return {
        items,
        inherited,
        summary: textOf(c.summary) || null,
        dropped: int(c.dropped, 0, 0),
        compactedAt: isoOrNull(c.compactedAt),
        updatedAt: isoOrNull(c.updatedAt),
    };
}

function normalizeSession(raw) {
    const s = obj(raw);
    const token = textOf(s.token);
    const agentId = textOf(s.agentId);
    const startedAt = numOrNull(s.startedAt);
    if (!token || !agentId || startedAt == null) return null;
    return { token, agentId, pid: int(s.pid, process.pid, 0), startedAt };
}

function normalizeProject(raw, fallbackId = "") {
    const p = obj(raw);
    const id = textOf(fallbackId) || textOf(p.id);
    return {
        id,
        name: textOf(p.name) || id,
        path: textOf(p.path),
        priority: int(p.priority, DEFAULT_PRIORITY, 0, PRIORITY_MAX),
        status: p.status === "archived" ? "archived" : "active",
        createdAt: isoOrNull(p.createdAt),
        updatedAt: isoOrNull(p.updatedAt),
        lastServedAt: numOrNull(p.lastServedAt),
        starved: int(p.starved, 0, 0),
        servedTicks: int(p.servedTicks, 0, 0),
        sliceUntil: numOrNull(p.sliceUntil) ?? 0,
        context: normalizeContext(p.context),
        session: normalizeSession(p.session),
    };
}

function normalizeLesson(raw, key) {
    const l = obj(raw);
    const text = textOf(l.text);
    if (!text) return null;
    const projects = Array.isArray(l.projects) ? [...new Set(l.projects.map(textOf).filter(Boolean))].sort() : [];
    return {
        id: key,
        text,
        scope: l.scope === SCOPES.PROJECT ? SCOPES.PROJECT : SCOPES.UNIVERSAL,
        projects,
        createdAt: isoOrNull(l.createdAt),
        updatedAt: isoOrNull(l.updatedAt),
        hits: int(l.hits, 1, 0),
    };
}

export function emptyState() {
    return {
        version: STATE_VERSION,
        active: null,
        projects: {},
        order: [],
        lessons: {},
        archive: [],
        problems: [],
        stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])),
        updatedAt: null,
    };
}

export function normalizeState(raw) {
    const s = obj(raw);
    const out = emptyState();
    const stats = obj(s.stats);
    for (const k of STAT_KEYS) out.stats[k] = int(stats[k], 0, 0);

    for (const [id, p] of Object.entries(obj(s.projects))) {
        const project = normalizeProject(p, id);
        if (project.id) out.projects[project.id] = project;
    }

    const seen = new Set();
    for (const id of Array.isArray(s.order) ? s.order : []) {
        const pid = textOf(id);
        if (out.projects[pid] && !seen.has(pid)) {
            seen.add(pid);
            out.order.push(pid);
        }
    }
    for (const id of Object.keys(out.projects).filter((x) => !seen.has(x)).sort()) out.order.push(id);

    const activeId = textOf(s.active);
    out.active = activeId && out.projects[activeId] && out.projects[activeId].status === "active" ? activeId : null;

    for (const [key, lesson] of Object.entries(obj(s.lessons))) {
        const normalized = normalizeLesson(lesson, key);
        if (normalized) out.lessons[key] = normalized;
    }

    out.archive = (Array.isArray(s.archive) ? s.archive : []).map((entry) => {
        const project = normalizeProject(entry, entry?.id);
        if (!project.id) return null;
        return { ...project, status: "archived", session: null, archivedAt: isoOrNull(entry.archivedAt), reason: textOf(entry.reason) || "manual" };
    }).filter(Boolean);

    out.problems = (Array.isArray(s.problems) ? s.problems : []).map((raw) => {
        const p = obj(raw);
        const kind = textOf(p.kind);
        if (!kind) return null;
        return { kind, detail: textOf(p.detail) || null, backup: textOf(p.backup) || null, at: isoOrNull(p.at) };
    }).filter(Boolean);
    out.updatedAt = isoOrNull(s.updatedAt);
    return out;
}

function findBackup(file) {
    const base = `${file}.corrupt`;
    if (fs.existsSync(base)) return base;
    try {
        const dir = path.dirname(file), prefix = `${path.basename(file)}.corrupt`;
        const hits = fs.readdirSync(dir).filter((n) => n.startsWith(prefix)).sort();
        return hits.length ? path.join(dir, hits[hits.length - 1]) : null;
    } catch (_) { return null; }
}

function ensureBackup(file) {
    let target = `${file}.corrupt`;
    if (fs.existsSync(target)) target = `${target}.${Date.now()}`;
    try { fs.copyFileSync(file, target); return target; } catch (_) { return null; }
}

function readFileState(file) {
    let raw;
    try { raw = fs.readFileSync(file, "utf8"); } catch (_) { return emptyState(); }

    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) {
        // readJson aynı baytları `.corrupt` yedeğine kopyalar; biz onu bir kez çağırırız.
        let backup = findBackup(file);
        if (!backup) {
            readJson(file, null);
            backup = findBackup(file);
        }
        const state = emptyState();
        state.problems.push({ kind: "corrupt", detail: "bozuk JSON; dosya yedeğe alındı", backup, at: iso(Date.now()) });
        return state;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        const state = emptyState();
        state.problems.push({ kind: "shape", detail: "kök nesne değil; dosya yedeğe alındı", backup: ensureBackup(file), at: iso(Date.now()) });
        return state;
    }
    return normalizeState(parsed);
}

export function loadState(root) {
    return readFileState(stateFile(root));
}

// --- bağlam yardımcıları ---

function contextUsed(context) {
    const c = normalizeContext(context);
    let used = c.items.reduce((n, item) => n + item.tokens, 0);
    if (c.summary) used += estimateTokens(c.summary);
    used += c.inherited.reduce((n, h) => n + h.tokens, 0);
    return used;
}

function budgetOfContext(context, budget) {
    const used = contextUsed(context);
    const c = normalizeContext(context);
    return {
        limit: budget,
        used,
        free: Math.max(0, budget - used),
        pct: budget > 0 ? round((used / budget) * 100, 1) : 0,
        over: used > budget,
        items: c.items.length,
        inherited: c.inherited.length,
        hasSummary: !!c.summary,
    };
}

function summarizeDropped(dropped) {
    const tokens = dropped.reduce((n, item) => n + item.tokens, 0);
    const digest = crypto.createHash("sha256").update(dropped.map((i) => i.text).join("\n")).digest("hex").slice(0, 12);
    const first = clip(dropped[0].text, 60);
    const last = clip(dropped[dropped.length - 1].text, 60);
    return `[özet] ${dropped.length} kayıt (${tokens} token) damıtıldı; ilk: "${first}"; son: "${last}"; sha256: ${digest}`;
}

function summarizeTail(items) {
    if (!items.length) return null;
    const last = items.slice(-3).map((i) => clip(i.text, 50));
    return `[devir] ${items.length} kayıttan son ${last.length}: ${last.join(" | ")}`;
}

// Bağlam taşınca son `keep` kaydı tut, gerisini deterministik özete indir.
function compactProject(project, { budget, keep = COMPACT_KEEP, force = false, nowMs }) {
    const c = project.context;
    const before = contextUsed(c);
    if (!force && before <= budget) return { compacted: false, reason: "fits", budget: budgetOfContext(c, budget) };
    if (c.items.length === 0) {
        return { compacted: false, reason: c.inherited.length ? "inherited-only" : "empty", budget: budgetOfContext(c, budget) };
    }
    const inheritedTokens = c.inherited.reduce((n, h) => n + h.tokens, 0);
    const target = Math.max(1, Math.floor(budget * 0.9));
    let cut = Math.max(0, c.items.length - Math.max(1, keep));
    let dropped = [];
    let kept = c.items;
    let summary = null;
    for (;;) {
        dropped = c.items.slice(0, cut);
        kept = c.items.slice(cut);
        summary = dropped.length ? summarizeDropped(dropped) : null;
        const used = kept.reduce((n, i) => n + i.tokens, 0) + (summary ? estimateTokens(summary) : 0) + inheritedTokens;
        if (used <= target || cut >= c.items.length) break;
        cut += 1;
    }
    if (cut === 0 || !summary) return { compacted: false, reason: "cannot-fit", budget: budgetOfContext(c, budget) };
    c.items = kept;
    c.summary = summary;
    c.dropped += dropped.length;
    c.compactedAt = iso(nowMs);
    c.updatedAt = iso(nowMs);
    return {
        compacted: true,
        dropped: dropped.length,
        kept: kept.length,
        summary,
        budget: budgetOfContext(c, budget),
    };
}

// --- kota / öncelik ---

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
function rowOf(raw) {
    const p = obj(raw);
    return {
        id: textOf(p.id),
        priority: int(p.priority, DEFAULT_PRIORITY, 0, PRIORITY_MAX),
        starved: int(p.starved, 0, 0),
        status: textOf(p.status) || "active",
        active: p.active !== false,
    };
}

function slotList(slotsEnum) {
    if (Array.isArray(slotsEnum)) return slotsEnum.slice();
    const o = obj(slotsEnum);
    if (Array.isArray(o.slots)) return o.slots.slice();
    if (Array.isArray(o.list)) return o.list.slice();
    const n = Number(slotsEnum);
    return Number.isFinite(n) && n > 0 ? Array.from({ length: Math.floor(n) }, (_, i) => `slot-${i + 1}`) : [];
}

function slotId(slot, index) {
    if (typeof slot === "string") return slot;
    const o = obj(slot);
    return textOf(o.id) || textOf(o.name) || `slot-${index + 1}`;
}

// `mode: "priority"` (varsayılan): öncelikli proje birincil slotları alır, kalan
// slotlar diğer projelere dağıtılır. `mode: "equal"`: slotlar sırayla eşit bölünür.
// Açlık çeken proje (starved >= starveAfter) kalan slotlarda öne alınır.
export function assignSlots(projects, slotsEnum, opts = {}) {
    const o = opts && typeof opts === "object" ? opts : {};
    const mode = o.mode === "equal" ? "equal" : "priority";
    const starveAfter = int(o.starveAfter, STARVE_AFTER, 0);
    const shareRaw = o.primaryShare === undefined ? 0.5 : Number(o.primaryShare);
    const share = Number.isFinite(shareRaw) ? Math.min(1, Math.max(0, shareRaw)) : 0.5;
    const slots = slotList(slotsEnum).map(slotId);
    const order = (Array.isArray(projects) ? projects : []).map(rowOf)
        .filter((p) => p.id && p.status !== "archived" && p.active)
        .sort((a, b) => b.priority - a.priority || b.starved - a.starved || byId(a, b));

    const assigned = {};
    const give = (pid, slot) => {
        if (!assigned[pid]) assigned[pid] = [];
        assigned[pid].push(slot);
    };
    const counts = () => Object.fromEntries(Object.entries(assigned).map(([id, list]) => [id, list.length]));

    if (!order.length) {
        return { mode, primary: null, slots: {}, counts: {}, unassigned: slots, order: [], served: [], starved: [], slotCount: slots.length };
    }
    if (!slots.length) {
        return { mode, primary: mode === "priority" ? order[0].id : null, slots: {}, counts: {}, unassigned: [], order: order.map((p) => p.id), served: [], starved: order.filter((p) => p.starved >= starveAfter).map((p) => p.id), slotCount: 0 };
    }

    if (mode === "equal") {
        slots.forEach((slot, i) => give(order[i % order.length].id, slot));
    } else {
        const primary = order[0];
        if (order.length === 1) {
            slots.forEach((slot) => give(primary.id, slot));
        } else {
            const receivers = order.slice(1).sort((a, b) => {
                const sa = a.starved >= starveAfter ? 0 : 1;
                const sb = b.starved >= starveAfter ? 0 : 1;
                return sa - sb || b.priority - a.priority || b.starved - a.starved || byId(a, b);
            });
            // C4 çekirdeği: birincil payı + açlıkta son-slot rezervi tek kaynaktan (share.js
            // primarySlotCapacity); sıralama/politika bu dosyada kalır.
            const primaryCount = primarySlotCapacity(slots.length, share, receivers.some((p) => p.starved >= starveAfter));
            slots.slice(0, primaryCount).forEach((slot) => give(primary.id, slot));
            slots.slice(primaryCount).forEach((slot, i) => give(receivers[i % receivers.length].id, slot));
        }
    }

    return {
        mode,
        primary: mode === "priority" ? order[0].id : null,
        slots: assigned,
        counts: counts(),
        unassigned: [],
        order: order.map((p) => p.id),
        served: Object.keys(assigned),
        starved: order.filter((p) => p.starved >= starveAfter).map((p) => p.id),
        slotCount: slots.length,
    };
}

const planSlots = assignSlots;

// --- proje yöneticisi ---

export class ProjectManager {
    constructor({ root = null, now = () => Date.now(), sliceMs = DEFAULT_SLICE_MS, budget = DEFAULT_CONTEXT_BUDGET, sessionTimeoutMs = DEFAULT_SESSION_TIMEOUT_MS, agentId = null } = {}) {
        this.root = root ? path.resolve(String(root)) : null;
        this.now = typeof now === "function" ? now : () => now;
        this.sliceMs = int(sliceMs, DEFAULT_SLICE_MS, 1);
        this.budget = int(budget, DEFAULT_CONTEXT_BUDGET, 1);
        this.sessionTimeoutMs = int(sessionTimeoutMs, DEFAULT_SESSION_TIMEOUT_MS, 0);
        this.agentId = textOf(agentId) || `pm-${crypto.randomBytes(6).toString("hex")}`;
        this.state = this.root ? loadState(this.root) : emptyState();
    }

    _nowMs(explicit) {
        if (explicit !== undefined && explicit !== null) return toMs(explicit, toMs(this.now()));
        return toMs(this.now());
    }

    // Tek yazma yolu: `fn(state)` `{ state, result, dirty }` döndürür. Kilit altında
    // dosyadan taze durum okunur, değişiklik atomik yazılır; değişiklik yoksa yazılmaz.
    _apply(fn, nowMs) {
        const now = toMs(nowMs, toMs(this.now()));
        const run = (state) => {
            const out = fn(state) || {};
            if (out.dirty === false) return { state, result: out.result, dirty: false };
            const next = out.state || state;
            next.updatedAt = iso(now);
            return { state: normalizeState(next), result: out.result, dirty: true };
        };
        if (!this.root) {
            const r = run(normalizeState(this.state));
            this.state = r.state;
            return r.result;
        }
        const file = stateFile(this.root);
        return withFileLock(file, () => {
            const current = loadState(this.root);
            const r = run(current);
            if (r.dirty) writeJson(file, r.state);
            this.state = r.state;
            return r.result;
        });
    }

    _newSession(nowMs) {
        return { token: crypto.randomBytes(8).toString("hex"), agentId: this.agentId, pid: process.pid, startedAt: nowMs };
    }

    _stale(session, nowMs) {
        const startedAt = numOrNull(session?.startedAt);
        if (startedAt == null) return true;
        return nowMs - startedAt >= this.sessionTimeoutMs;
    }

    // Bizim oturumumuz varsa onu döndür; başkasının taze oturumu varsa null (kilitli).
    _ensureSession(project, nowMs) {
        const existing = project.session;
        if (existing && existing.agentId === this.agentId && existing.token) return existing;
        if (existing && !this._stale(existing, nowMs)) return null;
        const session = this._newSession(nowMs);
        project.session = session;
        project.updatedAt = iso(nowMs);
        return session;
    }

    _selectionOrder(state) {
        return state.order.map((id) => state.projects[id]).filter((p) => p && p.status === "active")
            .sort((a, b) => b.priority - a.priority || b.starved - a.starved
                || (a.lastServedAt ?? -Infinity) - (b.lastServedAt ?? -Infinity) || byId(a, b));
    }

    addProject(spec) {
        const s = obj(spec);
        const id = textOf(s.id);
        if (!id) throw new Error("proje kimliği gerekli");
        if (id.length > MAX_PROJECT_ID) throw new Error(`proje kimliği çok uzun: ${id.length} > ${MAX_PROJECT_ID}`);
        if (!PROJECT_ID_RE.test(id)) throw new Error(`geçersiz proje kimliği: ${id}`);
        const projectPath = textOf(s.path);
        if (!projectPath) throw new Error("proje yolu gerekli");
        const nowMs = this._nowMs();
        const nowIso = iso(nowMs);
        return this._apply((state) => {
            if (state.projects[id]) throw new Error(`proje zaten kayıtlı: ${id}`);
            const project = {
                id,
                name: textOf(s.name) || id,
                path: projectPath,
                priority: int(s.priority, DEFAULT_PRIORITY, 0, PRIORITY_MAX),
                status: "active",
                createdAt: nowIso,
                updatedAt: nowIso,
                lastServedAt: null,
                starved: 0,
                servedTicks: 0,
                sliceUntil: 0,
                context: emptyContext(),
                session: null,
            };
            state.projects[id] = project;
            if (!state.order.includes(id)) state.order.push(id);
            state.stats.added += 1;
            return { state, result: clone(project) };
        }, nowMs);
    }

    // Sıfır silme: proje kaydı `archive` altına taşınır, hiçbir alan atılmaz.
    removeProject(id, opts = {}) {
        const pid = textOf(id);
        const reason = textOf(opts.reason) || "manual";
        const nowMs = this._nowMs();
        return this._apply((state) => {
            const project = state.projects[pid];
            if (!project) return { dirty: false, result: { ok: false, id: pid, reason: "not-found" } };
            const archived = { ...clone(project), status: "archived", session: null, archivedAt: iso(nowMs), reason };
            delete state.projects[pid];
            state.order = state.order.filter((x) => x !== pid);
            state.archive.push(archived);
            if (state.active === pid) state.active = null;
            state.stats.archived += 1;
            return { state, result: { ok: true, id: pid, archivedAt: archived.archivedAt } };
        }, nowMs);
    }

    select(id) {
        const pid = textOf(id);
        const nowMs = this._nowMs();
        return this._apply((state) => {
            const project = state.projects[pid];
            if (!project || project.status !== "active") return { dirty: false, result: { ok: false, id: pid, reason: "not-found" } };
            const session = this._ensureSession(project, nowMs);
            if (!session) return { dirty: false, result: { ok: false, id: pid, reason: "locked" } };
            state.active = pid;
            project.lastServedAt = nowMs;
            project.starved = 0;
            project.sliceUntil = nowMs + this.sliceMs;
            project.updatedAt = iso(nowMs);
            return { state, result: { ok: true, id: pid, session: session.token } };
        }, nowMs);
    }

    // Aktif projeyi seçer; dilim dolmadıkça aynı proje kesintisiz sürer. Başka bir
    // proje açlık eşiğini geçtiyse dilim ortasında devralır. Aynı projede tek oturum.
    tick(now) {
        const nowMs = this._nowMs(now);
        return this._apply((state) => {
            const order = this._selectionOrder(state);
            if (!order.length) return { dirty: false, result: { project: null, switched: false, from: null, reason: "empty", context: null } };

            const current = state.active && state.projects[state.active] && state.projects[state.active].status === "active" ? state.projects[state.active] : null;
            const tryEnsure = (p) => (this._ensureSession(p, nowMs) ? p : null);
            let chosen = null;
            let reason = "selected";

            if (current && current.sliceUntil > nowMs) {
                const starving = order.filter((p) => p.id !== current.id && p.starved >= STARVE_AFTER)
                    .sort((a, b) => b.starved - a.starved || b.priority - a.priority || byId(a, b));
                if (starving.length) {
                    chosen = tryEnsure(starving[0]) || tryEnsure(current);
                    reason = chosen && chosen.id !== current.id ? "starvation" : "continue";
                } else {
                    chosen = tryEnsure(current);
                    reason = "continue";
                }
            }
            if (!chosen) {
                for (const project of order) {
                    if (tryEnsure(project)) {
                        chosen = project;
                        reason = state.active ? "switch" : "selected";
                        break;
                    }
                }
            }
            if (!chosen) {
                return { dirty: false, result: { project: null, switched: false, from: state.active, reason: "all-locked", context: null } };
            }

            const from = state.active;
            const switched = from !== chosen.id;
            state.active = chosen.id;
            chosen.lastServedAt = nowMs;
            chosen.servedTicks += 1;
            chosen.starved = 0;
            chosen.sliceUntil = nowMs + this.sliceMs;
            chosen.updatedAt = iso(nowMs);
            for (const project of order) {
                if (project.id !== chosen.id) {
                    project.starved += 1;
                    project.updatedAt = iso(nowMs);
                }
            }
            state.stats.ticks += 1;
            if (switched) state.stats.switches += 1;

            let compacted = false;
            if (contextUsed(chosen.context) > this.budget) {
                const result = compactProject(chosen, { budget: this.budget, keep: COMPACT_KEEP, nowMs });
                compacted = result.compacted;
                if (compacted) state.stats.compactions += 1;
            }
            return {
                state,
                result: {
                    project: chosen.id,
                    switched,
                    from: switched ? from : null,
                    reason,
                    session: chosen.session ? chosen.session.token : null,
                    context: budgetOfContext(chosen.context, this.budget),
                    compacted,
                },
            };
        }, nowMs);
    }

    acquireSession(id, now) {
        const pid = textOf(id);
        const nowMs = this._nowMs(now);
        return this._apply((state) => {
            const project = state.projects[pid];
            if (!project || project.status !== "active") return { dirty: false, result: { acquired: false, id: pid, reason: "not-found" } };
            const existing = project.session;
            if (existing && existing.agentId === this.agentId) {
                return { dirty: false, result: { acquired: false, id: pid, reason: "already-held", token: existing.token } };
            }
            if (existing && !this._stale(existing, nowMs)) {
                return { dirty: false, result: { acquired: false, id: pid, reason: "locked" } };
            }
            const session = this._newSession(nowMs);
            project.session = session;
            project.updatedAt = iso(nowMs);
            return { state, result: { acquired: true, id: pid, token: session.token } };
        }, nowMs);
    }

    releaseSession(id, token = null) {
        const pid = textOf(id);
        const nowMs = this._nowMs();
        return this._apply((state) => {
            const project = state.projects[pid];
            if (!project || !project.session) return { dirty: false, result: false };
            if (project.session.agentId !== this.agentId) return { dirty: false, result: false };
            if (token && project.session.token !== token) return { dirty: false, result: false };
            project.session = null;
            project.updatedAt = iso(nowMs);
            return { state, result: true };
        }, nowMs);
    }

    addContext(id, entry) {
        const pid = textOf(id);
        const nowMs = this._nowMs();
        return this._apply((state) => {
            const project = state.projects[pid];
            if (!project) return { dirty: false, result: { ok: false, id: pid, reason: "not-found" } };
            const o = typeof entry === "string" ? { text: entry } : obj(entry);
            const text = textOf(o.text ?? o.content ?? o.note);
            if (!text) return { dirty: false, result: { ok: false, id: pid, reason: "empty" } };
            const tokens = int(o.tokens, estimateTokens(text), 1);
            project.context.items.push({ kind: textOf(o.kind) || "note", text, tokens, at: iso(nowMs) });
            project.context.updatedAt = iso(nowMs);
            project.updatedAt = iso(nowMs);
            let compacted = false;
            if (contextUsed(project.context) > this.budget) {
                const result = compactProject(project, { budget: this.budget, keep: COMPACT_KEEP, nowMs });
                compacted = result.compacted;
                if (compacted) state.stats.compactions += 1;
            }
            return {
                state,
                result: { ok: true, id: pid, added: true, tokens, compacted, budget: budgetOfContext(project.context, this.budget) },
            };
        }, nowMs);
    }

    contextBudget(id) {
        const project = this.state.projects[textOf(id)];
        return project ? budgetOfContext(project.context, this.budget) : null;
    }

    compactContext(id, opts = {}) {
        const pid = textOf(id);
        const nowMs = this._nowMs(opts.now);
        const keep = int(opts.keep, COMPACT_KEEP, 1);
        return this._apply((state) => {
            const project = state.projects[pid];
            if (!project) return { dirty: false, result: null };
            const result = compactProject(project, { budget: this.budget, keep, force: opts.force === true, nowMs });
            if (result.compacted) {
                state.stats.compactions += 1;
                return { state, result };
            }
            return { dirty: false, result };
        }, nowMs);
    }

    // Kaynak projenin bağlamı korunur; hedefe yalnız damıtılmış özet eklenir.
    handoffContext(fromId, toId, opts = {}) {
        const from = textOf(fromId);
        const to = textOf(toId);
        const nowMs = this._nowMs(opts.now);
        return this._apply((state) => {
            if (from === to) return { dirty: false, result: { ok: false, from, to, reason: "same-project" } };
            const source = state.projects[from];
            if (!source) return { dirty: false, result: { ok: false, from, to, reason: "from-not-found" } };
            const target = state.projects[to];
            if (!target) return { dirty: false, result: { ok: false, from, to, reason: "to-not-found" } };

            if (contextUsed(source.context) > this.budget) {
                const compacted = compactProject(source, { budget: this.budget, keep: COMPACT_KEEP, nowMs });
                if (compacted.compacted) state.stats.compactions += 1;
            }
            const summary = source.context.summary || summarizeTail(source.context.items) || "(bağlam boş)";
            const tokens = estimateTokens(summary);
            target.context.inherited.push({ from, summary, tokens, at: iso(nowMs), reason: textOf(opts.reason) || "handoff" });
            if (target.context.inherited.length > MAX_INHERITED) target.context.inherited = target.context.inherited.slice(-MAX_INHERITED);
            target.context.updatedAt = iso(nowMs);
            target.updatedAt = iso(nowMs);
            state.stats.handoffs += 1;
            return {
                state,
                result: { ok: true, from, to, tokens, summary, budget: budgetOfContext(target.context, this.budget) },
            };
        }, nowMs);
    }

    // Ortak evrensel ders havuzu. Kanonik kimlik (NFKC + küçük harf + boşluk/punkt
    // normalizasyonu + sha256) sayesinde aynı ders iki kez yazılmaz; evrensel ders
    // proje kapsamına yükseltilir, proje listesi birleşir.
    shareLesson(lesson, opts = {}) {
        const o = obj(opts);
        const text = textOf(typeof lesson === "string" ? lesson : obj(lesson).text ?? obj(lesson).lesson);
        if (!text) throw new Error("ders metni gerekli");
        const scope = o.scope === SCOPES.PROJECT ? SCOPES.PROJECT : SCOPES.UNIVERSAL;
        const project = textOf(o.project);
        if (o.scope !== undefined && o.scope !== SCOPES.PROJECT && o.scope !== SCOPES.UNIVERSAL) throw new Error(`geçersiz ders kapsamı: ${o.scope}`);
        if (scope === SCOPES.PROJECT && !project) throw new Error("proje kapsamı için proje kimliği gerekli");
        const canonical = canonicalLesson(text);
        const nowMs = this._nowMs();
        const nowIso = iso(nowMs);
        return this._apply((state) => {
            if (scope === SCOPES.PROJECT && !state.projects[project]) throw new Error(`bilinmeyen proje: ${project}`);
            const existing = state.lessons[canonical.id];
            if (existing) {
                if (scope === SCOPES.UNIVERSAL) existing.scope = SCOPES.UNIVERSAL;
                if (project && !existing.projects.includes(project)) {
                    existing.projects.push(project);
                    existing.projects.sort();
                }
                existing.hits += 1;
                existing.updatedAt = nowIso;
                return {
                    state,
                    result: { added: false, id: canonical.id, scope: existing.scope, text: existing.text, projects: [...existing.projects], hits: existing.hits },
                };
            }
            const record = {
                id: canonical.id,
                text,
                scope,
                projects: project ? [project] : [],
                createdAt: nowIso,
                updatedAt: nowIso,
                hits: 1,
            };
            state.lessons[canonical.id] = record;
            state.stats.lessons += 1;
            return { state, result: { added: true, id: canonical.id, scope, text: record.text, projects: [...record.projects], hits: 1 } };
        }, nowMs);
    }

    // Proje listesine slot dağıtır; açlık sayaçlarını günceller (sunulan sıfırlanır).
    assignSlots(slots, opts = {}) {
        const nowMs = this._nowMs(opts.now);
        return this._apply((state) => {
            const list = state.order.map((id) => state.projects[id]).filter(Boolean);
            const plan = planSlots(list, slots, opts);
            const served = new Set(plan.served);
            for (const project of list) {
                if (served.has(project.id)) {
                    project.starved = 0;
                    project.lastServedAt = nowMs;
                    project.servedTicks += 1;
                } else if (plan.slotCount > 0) {
                    project.starved += 1;
                }
                project.updatedAt = iso(nowMs);
            }
            state.stats.slots += 1;
            return { state, result: plan };
        }, nowMs);
    }

    snapshot() {
        const state = normalizeState(this.state);
        const projects = state.order.map((id) => {
            const project = state.projects[id];
            if (!project) return null;
            return {
                id: project.id,
                name: project.name,
                path: project.path,
                priority: project.priority,
                status: project.status,
                createdAt: project.createdAt,
                updatedAt: project.updatedAt,
                lastServedAt: project.lastServedAt,
                starved: project.starved,
                servedTicks: project.servedTicks,
                sliceUntil: project.sliceUntil,
                session: project.session
                    ? { active: true, mine: project.session.agentId === this.agentId, since: project.session.startedAt }
                    : { active: false, mine: false, since: null },
                context: budgetOfContext(project.context, this.budget),
            };
        }).filter(Boolean);
        const lessons = Object.values(state.lessons).sort(byId);
        return clone({
            version: state.version,
            active: state.active,
            updatedAt: state.updatedAt,
            order: [...state.order],
            projects,
            lessons: {
                total: lessons.length,
                universal: lessons.filter((l) => l.scope === SCOPES.UNIVERSAL).length,
                project: lessons.filter((l) => l.scope === SCOPES.PROJECT).length,
                items: lessons,
            },
            archive: state.archive.map((entry) => ({
                id: entry.id,
                name: entry.name,
                priority: entry.priority,
                archivedAt: entry.archivedAt,
                reason: entry.reason,
                servedTicks: entry.servedTicks,
            })),
            problems: state.problems,
            stats: { ...state.stats },
        });
    }
}

// Kanonik ders kimliği: aynı anlam/aynı metin aynı kimliği verir.
export function canonicalLesson(text) {
    const normalized = String(text).normalize("NFKC").toLowerCase().replace(/\s+/g, " ").replace(/^[\s.!?,;:]+|[\s.!?,;:]+$/g, "").trim();
    if (!normalized) throw new Error("ders metni gerekli");
    const digest = crypto.createHash("sha256").update(normalized).digest("hex");
    return { id: digest.slice(0, 16), text: normalized, digest };
}
