// Başmimar beyni: dinamik motor seçimi, akıllı görev dağıtımı, takılma kurtarma,
// %85 sıfır kayıplı bayrak devri ve çapraz-aile doğrulama. Saf/Deterministik:
// ağ yok, dosya yazmaz; saat ve rastgelelik enjekte edilir.
//
// Alt katman D modülleri gerçekten kullanılır: band-decision (skor + %85),
// forecast (kota projeksiyonu), quota-pool (429 sınıfı + fırtına rampası) ve
// plugins (motor defteri yedeği). Kararlar rastgelelikten bağımsızdır; `random`
// yalnız devir makbuzundaki nonce içindir. Eşitlik her yerde kimlik artan
// sırayla çözülür, böylece aynı girdi aynı planı verir.

import crypto from "node:crypto";
import {
    HANDOFF_THRESHOLD,
    chooseMaster as bandChooseMaster,
    quotaUsedPctOf,
    scoreEngine,
} from "./band-decision.js";
import { projectUsage } from "./forecast.js";
import { KINDS, classify429, stormRamp } from "./quota-pool.js";
import { defaultRegistry } from "./plugins.js";

// --- varsayılanlar ---

export const WALL_ATTEMPTS = 3; // duvara toslama eşiği

export const DEFAULTS = Object.freeze({
    handoffThreshold: 85, // band-decision ile aynı
    warmBonus: 5, // sıcak bağlama eklenecek puan (0-100 sinyaline)
    maxParallel: 4, // aynı anda açılacak şerit tavanı
    maxAttempts: WALL_ATTEMPTS,
    repeatLimit: 2, // aynı imza kaç kez görülünce tekrar sayılır
    onWall: "skip", // "skip" | "freeze"
    criticalOnWall: "freeze", // kritik görev duvarda dondurur
    verifierCapability: null, // istenirse "verify" gibi bir yetenek süzgeci
    verifierLimit: 4,
    verify: true,
    autoHandoff: true,
    weights: undefined,
});

const SUCCESS_STATUSES = new Set(["done", "complete", "completed", "passed", "ok", "success", "green", "finished"]);
// Açık iş listesi için terminal durumlar (başarı sayılmayanlar dahil).
const DONE_STATUSES = new Set([...SUCCESS_STATUSES, "skipped", "cancelled", "canceled", "blocked", "frozen"]);

const PENDING_STATUSES = new Set(["running", "pending", "started", "queued", "active", "waiting"]);

// --- küçük yardımcılar ---

const text = (v) => {
    if (v == null) return "";
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v).trim();
    return "";
};

const numOr = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
};

const clampNum = (v, lo, hi, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

const intOr = (v, fallback, min = 1) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= min ? n : fallback;
};

const idOf = (v) => {
    if (v == null) return null;
    if (typeof v === "object") {
        const id = v.id ?? v.engine ?? v.master ?? null;
        return id == null || typeof id === "object" ? null : String(id).trim() || null;
    }
    return String(v).trim() || null;
};

const familyOf = (e) => {
    if (!e || typeof e !== "object") return null;
    for (const v of [e.family, e.provider, e.modelFamily, e.vendor]) {
        const s = text(v);
        if (s) return s;
    }
    return null;
};

const capList = (v) => {
    const arr = Array.isArray(v) ? v : v == null ? [] : [v];
    const out = [];
    const seen = new Set();
    for (const raw of arr) {
        const cap = text(raw);
        if (!cap) continue;
        const key = cap.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            out.push(cap);
        }
    }
    return out;
};

const toList = (v) => {
    if (Array.isArray(v)) return v.map(text).filter(Boolean);
    if (v == null) return [];
    if (typeof v === "string") return v.split(/[\s,]+/).map(text).filter(Boolean);
    const one = text(v);
    return one ? [one] : [];
};

const toArray = (v) => {
    if (Array.isArray(v)) return v;
    if (v == null) return [];
    if (typeof v === "object") {
        return Object.entries(v).map(([key, val]) =>
            val && typeof val === "object" ? { path: key, ...val } : { path: key, value: val });
    }
    return [v];
};

const countOf = (v) => {
    if (Array.isArray(v)) return v.length;
    if (v && typeof v === "object") return Object.keys(v).length;
    return v == null ? 0 : 1;
};

const statusOfEntry = (h) => {
    if (!h || typeof h !== "object") return "";
    return text(h.status ?? h.state ?? h.outcome).toLowerCase();
};

const isSuccessEntry = (h) => {
    if (!h || typeof h !== "object") return false;
    if (h.ok === true || h.success === true || h.passed === true) return true;
    if (h.ok === false || h.success === false || h.passed === false) return false;
    return SUCCESS_STATUSES.has(statusOfEntry(h));
};

const statusOfTask = (t) => {
    if (!t || typeof t !== "object") return "";
    const raw = text(t.status ?? t.state ?? t.outcome);
    if (raw) return raw.toLowerCase();
    return t.done === true ? "done" : "";
};

const taskIdOf = (t) => {
    if (t == null) return null;
    if (typeof t === "string" || typeof t === "number") return text(t) || null;
    if (typeof t !== "object") return null;
    return text(t.id ?? t.task ?? t.name) || null;
};

const taskListOf = (v) => {
    if (Array.isArray(v)) {
        return v.map((t, i) => {
            if (typeof t === "string" || typeof t === "number") return { id: String(t) };
            return t && typeof t === "object" ? t : { id: `task-${i + 1}` };
        });
    }
    if (v && typeof v === "object") {
        return Object.entries(v).map(([id, t]) =>
            t && typeof t === "object" ? { id, ...t } : { id, status: t });
    }
    return [];
};

// Devirde veri kaybı olmasın diye derin kopya; Date ve döngüsel bağlantı korunur.
function clone(value, seen = new Map()) {
    if (value === null || typeof value !== "object") return value;
    if (seen.has(value)) return seen.get(value);
    if (value instanceof Date) return new Date(value.getTime());
    if (Array.isArray(value)) {
        const out = [];
        seen.set(value, out);
        for (const item of value) out.push(clone(item, seen));
        return out;
    }
    const out = {};
    seen.set(value, out);
    for (const [key, val] of Object.entries(value)) out[key] = clone(val, seen);
    return out;
}
// Anahtar sırasından bağımsız, deterministik serileştirme (makbuz özeti için).
function stableStringify(value, seen = new Set()) {
    if (value === null) return "null";
    const kind = typeof value;
    if (kind === "undefined") return "null";
    if (kind === "number") return Number.isFinite(value) ? String(value) : "null";
    if (kind === "boolean" || kind === "string") return JSON.stringify(value);
    if (kind !== "object") return JSON.stringify(String(value));
    if (seen.has(value)) return JSON.stringify("[Circular]");
    seen.add(value);
    let out;
    if (Array.isArray(value)) {
        out = `[${value.map((v) => stableStringify(v, seen)).join(",")}]`;
    } else {
        const keys = Object.keys(value).sort();
        out = `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k], seen)}`).join(",")}}`;
    }
    seen.delete(value);
    return out;
}
const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

function hashString(s) {
    let h = 2166136261;
    const str = String(s);
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}
function isoOf(v) {
    if (v == null) return null;
    if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.toISOString() : null;
    if (typeof v === "number") return Number.isFinite(v) ? new Date(v).toISOString() : null;
    const n = Date.parse(String(v));
    return Number.isFinite(n) ? new Date(n).toISOString() : null;
}
// --- ayarlar ---

function settingsWith(raw) {
    const o = raw && typeof raw === "object" ? raw : {};
    const nested = o.settings && typeof o.settings === "object" ? o.settings : {};
    const s = { ...DEFAULTS, ...o, ...nested };
    return {
        handoffThreshold: clampNum(s.handoffThreshold, 0, 100, DEFAULTS.handoffThreshold),
        warmBonus: clampNum(s.warmBonus, 0, 100, DEFAULTS.warmBonus),
        maxParallel: intOr(s.maxParallel, DEFAULTS.maxParallel, 0),
        maxAttempts: intOr(s.maxAttempts, DEFAULTS.maxAttempts, 1),
        repeatLimit: intOr(s.repeatLimit, DEFAULTS.repeatLimit, 1),
        onWall: s.onWall === "freeze" ? "freeze" : "skip",
        criticalOnWall: s.criticalOnWall === "skip" ? "skip" : "freeze",
        verifierCapability: text(s.verifierCapability) || null,
        verifierLimit: intOr(s.verifierLimit, DEFAULTS.verifierLimit, 0),
        verify: s.verify !== false,
        autoHandoff: s.autoHandoff !== false,
        weights: s.weights && typeof s.weights === "object" ? s.weights : undefined,
    };
}
// --- motor normalizasyonu ---

function normalizeEngines(rawList) {
    const list = Array.isArray(rawList) ? rawList : [];
    const out = [];
    const seen = new Set();
    for (const raw of list) {
        if (!raw || typeof raw !== "object" || raw.id == null || typeof raw.id === "object") continue;
        const id = String(raw.id).trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        // `signals` alt nesnesi de kabul edilir; düz alanlar onu ezer.
        const base = raw.signals && typeof raw.signals === "object" ? { ...raw.signals, ...raw } : raw;
        out.push({
            ...base,
            id,
            family: familyOf(base),
            capabilities: capList(base.capabilities ?? base.skills),
        });
    }
    return out;
}
// Kota projeksiyonu (varsa) — seçim değiştirmez, sıralamada bilgi olarak taşınır.
function projectionOf(engine) {
    const q = engine && typeof engine === "object" ? engine.quota : null;
    if (!q || typeof q !== "object") return null;
    return projectUsage({
        usedPct: quotaUsedPctOf(engine),
        elapsedMs: q.elapsedMs,
        windowMs: q.windowMs,
    });
}
// İki bildirilmiş kapsam (dosya/klasör/glob) aynı dosyaya dokunabilir mi?
const scopeStem = (s) => String(s).replace(/\\/g, "/").replace(/^\.\//, "").split(/[*?[{]/)[0];

export function scopesOverlap(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || !a.length || !b.length) return false;
    for (const x of a) for (const y of b) {
        const p = scopeStem(x);
        const q = scopeStem(y);
        if (!p || !q || p === q || p.startsWith(q.endsWith("/") ? q : q + "/") || q.startsWith(p.endsWith("/") ? p : p + "/")) {
            return true;
        }
    }
    return false;
}
// Tek API çekirdeği (C1/M1): `planTasks` ve `planLanes` ortak gruplaması.
// Anahtarlar girdi sırasıyla verilir; `depsOf`/`scopesOf` anahtardan bağımlılık
// kimliklerini ve kapsam listesini verir. Bilinen bağımlılık ya da örtüşen
// kapsam aynı gruba girer, bilinmeyen bağımlılık yoksayılır; kapsam kararı
// yukarıdaki tek `scopesOverlap`'tan verilir. Gruplar, ilk üyenin girdi
// sırasında; üyeler girdi sırasında dizilir. Çekirdek burada (saf modülde)
// yaşar: şerit `lanes.js`, `choose.js` üzerinden zaten buraya bağlıdır;
// tersi (filonun şeridi çekmesi) döngü yaratırdı.
export function planGroups(keys, opts = {}) {
    const o = opts && typeof opts === "object" ? opts : {};
    const depsOf = typeof o.depsOf === "function" ? o.depsOf : () => [];
    const scopesOf = typeof o.scopesOf === "function" ? o.scopesOf : () => undefined;
    const parent = new Map(keys.map((k) => [k, k]));
    const find = (t) => { while (parent.get(t) !== t) { parent.set(t, parent.get(parent.get(t))); t = parent.get(t); } return t; };
    const union = (a, b) => { const x = find(a), y = find(b); if (x !== y) parent.set(y, x); };
    for (const t of keys) for (const d of depsOf(t) || []) if (parent.has(d)) union(t, d);
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) if (scopesOverlap(scopesOf(keys[i]), scopesOf(keys[j]))) union(keys[i], keys[j]);
    const groups = new Map();
    for (const t of keys) { const r = find(t); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(t); }
    return [...groups.values()];
}
function covers(engine, requires) {
    if (!requires || requires.length === 0) return true;
    const caps = new Set((engine.capabilities || []).map((c) => c.toLowerCase()));
    return requires.every((r) => caps.has(r.toLowerCase()));
}
// --- 1. dinamik Başmimar seçimi ---

// `band-decision` skorunu kullanır. `previous`/`warmEngine` motoru sıcak bağlam
// bonusu alır (gereksiz devirle önbellek yakmama). Dönüş, seçilen motorun
// ailesini ve önceki Başmimardan farklı aileye geçilip geçilmediğini taşır.
export function chooseMaster(engines, opts = {}) {
    const o = opts && typeof opts === "object" ? opts : {};
    const s = settingsWith(o);
    const threshold = o.threshold != null
        ? clampNum(o.threshold, 0, 100, HANDOFF_THRESHOLD)
        : s.handoffThreshold;

    const list = normalizeEngines(engines);
    const previous = o.previous ?? o.from ?? null;
    const previousId = idOf(previous);

    const warmIds = new Set();
    const warmRefs = [];
    for (const ref of [o.warmEngine, o.warmEngines]) {
        if (Array.isArray(ref)) warmRefs.push(...ref);
        else if (ref != null) warmRefs.push(ref);
    }
    for (const ref of warmRefs) {
        const id = idOf(ref);
        if (id) warmIds.add(id);
    }
    if (!warmIds.size && previousId) warmIds.add(previousId);
    for (const e of list) if (e.warm === true) warmIds.add(e.id);

    const scored = list.map((e) => {
        if (!warmIds.has(e.id)) return e;
        return { ...e, warmContext: Math.min(100, Math.max(0, numOr(e.warmContext, 0)) + s.warmBonus) };
    });

    const result = bandChooseMaster(scored, { threshold, weights: s.weights });
    const families = new Map(list.map((e) => [e.id, e.family]));
    const projections = new Map(list.map((e) => [e.id, projectionOf(e)]));
    const chosenFamily = result.engine ? familyOf(result.engine) : null;
    const previousFamily = previous
        ? (typeof previous === "object" ? familyOf(previous) : null) || families.get(previousId) || null
        : null;

    return {
        master: result.master,
        engine: result.engine,
        score: result.score,
        handoff: result.handoff,
        reason: result.reason,
        threshold: result.threshold,
        exhausted: result.exhausted === true,
        family: chosenFamily,
        crossFamily: previousId && previousFamily && chosenFamily
            ? {
                from: previousId,
                to: result.master,
                fromFamily: previousFamily,
                toFamily: chosenFamily,
                different: previousFamily !== chosenFamily,
            }
            : null,
        warm: { bonus: s.warmBonus, engines: [...warmIds].sort() },
        ranked: result.ranked.map((r) => {
            const projection = projections.get(r.id) || null;
            return {
                ...r,
                family: familyOf(r.engine),
                eligible: r.quotaUsedPct == null || r.quotaUsedPct < result.threshold,
                warm: warmIds.has(r.id),
                projectedPct: projection ? projection.projectedPct : null,
                willExceed: projection ? projection.willExceed : false,
            };
        }),
    };
}
// --- 2. akıllı görev dağıtımı ---

function normalizeTask(raw, index) {
    if (raw == null) return null;
    if (typeof raw === "string" || typeof raw === "number") return { id: String(raw), index };
    if (typeof raw !== "object") return null;
    const id = text(raw.id ?? raw.task ?? raw.name) || `task-${index + 1}`;
    return {
        id,
        priority: clampNum(raw.priority, 0, 9, 5),
        files: toList(raw.files ?? raw.scope ?? raw.paths ?? raw.touches),
        requires: capList(raw.requires ?? raw.skills ?? raw.capabilities ?? raw.needs),
        dependsOn: toList(raw.dependsOn ?? raw.depends ?? raw.dependencies),
        critical: raw.critical === true || raw.onWall === "freeze",
        raw,
        index,
    };
}
// Görevleri motorlara dağıtır. Aynı dosyaya/klasöre dokunan ya da birbirine
// bağımlı görevler aynı gruba (dolayısıyla aynı motor + aynı şerit) girer.
// Öncelik yüksek olan önce; kota tükenmiş motor yeni iş almaz; `maxParallel`
// aynı anda açılan şerit sayısını sınırlar, kalanlar `queued` olur.
export function planTasks(tasks, engines, opts = {}) {
    const s = settingsWith(opts);
    const list = normalizeEngines(engines);
    const quota = new Map(list.map((e) => [e.id, quotaUsedPctOf(e)]));
    const eligible = new Map(list.map((e) => [e.id, quota.get(e.id) == null || quota.get(e.id) < s.handoffThreshold]));
    const fit = new Map(list.map((e) => [e.id, scoreEngine(e, { weights: s.weights })]));

    const order = [];
    const seenIds = new Set();
    const duplicates = [];
    const rawTasks = Array.isArray(tasks) ? tasks : [];
    rawTasks.forEach((raw, index) => {
        const task = normalizeTask(raw, index);
        if (!task) return;
        if (seenIds.has(task.id)) {
            duplicates.push({ taskId: task.id, reason: "duplicate-id" });
            return;
        }
        seenIds.add(task.id);
        order.push(task);
    });
    order.sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) || a.index - b.index);

    // Birleştir-bul: bağımlılık ve dosya çakışması aynı gruba (tek çekirdek: planGroups).
    const taskById = new Map(order.map((t) => [t.id, t]));
    const indexById = new Map(order.map((t, i) => [t.id, i]));
    const groups = planGroups(order.map((t) => t.id), {
        depsOf: (id) => taskById.get(id)?.dependsOn || [],
        scopesOf: (id) => taskById.get(id)?.files,
    }).map((ids) => {
        const gtasks = ids.map((id) => taskById.get(id));
        return {
            tasks: gtasks,
            taskIds: [...ids],
            files: capList(gtasks.flatMap((t) => t.files)),
            requires: capList(gtasks.flatMap((t) => t.requires)),
            first: indexById.get(ids[0]),
            priority: gtasks.reduce((m, t) => Math.max(m, t.priority), gtasks[0].priority),
        };
    }).sort((a, b) => b.priority - a.priority || b.tasks.length - a.tasks.length || a.first - b.first);

    const load = new Map(list.map((e) => [e.id, 0]));
    const assignmentById = new Map();
    const lanes = [];
    let started = 0;

    for (let gi = 0; gi < groups.length; gi++) {
        const group = groups[gi];
        const capable = list.filter((e) => covers(e, group.requires));
        const candidates = capable.filter((e) => eligible.get(e.id));

        if (candidates.length === 0) {
            const reason = list.length === 0 ? "no-engine" : capable.length === 0 ? "capability" : "quota";
            group.engine = null;
            group.lane = null;
            group.status = "unassigned";
            group.reason = reason;
            for (const task of group.tasks) {
                assignmentById.set(task.id, {
                    taskId: task.id,
                    engine: null,
                    family: null,
                    lane: null,
                    status: "unassigned",
                    reason,
                    priority: task.priority,
                });
            }
            continue;
        }
        candidates.sort((a, b) => {
            const la = load.get(a.id) || 0;
            const lb = load.get(b.id) || 0;
            if (la !== lb) return la - lb;
            const sa = fit.get(a.id) || 0;
            const sb = fit.get(b.id) || 0;
            if (Math.abs(sa - sb) > 1e-9) return sb - sa;
            return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
        });

        const engine = candidates[0];
        load.set(engine.id, (load.get(engine.id) || 0) + 1);
        const ready = started < s.maxParallel;
        const lane = ready ? ++started : null;
        const status = ready ? "ready" : "queued";

        group.engine = engine.id;
        group.lane = lane;
        group.status = status;

        if (ready) {
            lanes.push({
                lane,
                engine: engine.id,
                family: engine.family,
                tasks: group.taskIds,
                files: group.files,
                requires: group.requires,
                priority: group.priority,
            });
        }
        for (const task of group.tasks) {
            assignmentById.set(task.id, {
                taskId: task.id,
                engine: engine.id,
                family: engine.family,
                lane,
                status,
                priority: task.priority,
            });
        }
    }
    const assignments = order.map((t) => assignmentById.get(t.id)).filter(Boolean);

    return {
        assignments,
        lanes,
        queued: assignments.filter((a) => a.status === "queued"),
        unassigned: assignments.filter((a) => a.status === "unassigned").map((a) => ({ taskId: a.taskId, reason: a.reason })),
        conflicts: groups
            .filter((g) => g.tasks.length > 1)
            .map((g) => ({ tasks: g.taskIds, files: g.files, engine: g.engine ?? null, lane: g.lane ?? null })),
        groups: groups.map((g) => ({
            tasks: g.taskIds,
            files: g.files,
            requires: g.requires,
            priority: g.priority,
            engine: g.engine ?? null,
            lane: g.lane ?? null,
            status: g.status || "unassigned",
            ...(g.reason ? { reason: g.reason } : {}),
        })),
        duplicates,
        engines: list.map((e) => ({
            id: e.id,
            family: e.family,
            quotaUsedPct: quota.get(e.id),
            eligible: eligible.get(e.id),
            score: fit.get(e.id),
            load: load.get(e.id) || 0,
        })).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
        maxParallel: s.maxParallel,
        lanesUsed: lanes.length,
        threshold: s.handoffThreshold,
    };
}
// --- 3. takılma kurtarma ---

function signatureOf(entry) {
    if (!entry || typeof entry !== "object") return "";
    for (const v of [entry.signature, entry.fingerprint, entry.hash, entry.fingerprintKey, entry.error?.code, entry.error?.type]) {
        const s = text(v);
        if (s) return s;
    }
    return "";
}
// `retry | skip | freeze`. 3 başarısız deneme duvardır; aynı imza
// `repeatLimit` kez görülürse tekrar dedektörü devreye girer. Kalıcı hata
// (400/401/403/422, `x-should-retry: false`) tekrar denenmez; kota tükenmesi
// bayrak devri isteğidir. Dönen `mark`, çağıranın görevi `blocked` işaretlemesi
// içindir; girdi değiştirilmez.
export function recoverStuck(task, history, opts = {}) {
    const s = settingsWith(opts);
    const t = task && typeof task === "object" ? task : { id: task };
    const taskId = text(t.id ?? t.task) || "task";
    const critical = t.critical === true || t.onWall === "freeze";

    const raw = Array.isArray(history)
        ? history
        : history && typeof history === "object" && Array.isArray(history.attempts)
            ? history.attempts
            : [];
    const entries = raw.map((h) => (typeof h === "string" ? { status: h } : h && typeof h === "object" ? h : { status: "error" }));
    const effective = entries.filter((h) => !PENDING_STATUSES.has(statusOfEntry(h)));
    const last = effective.length ? effective[effective.length - 1] : null;
    const done = Boolean(last && isSuccessEntry(last));
    const failures = effective.filter((h) => !isSuccessEntry(h));
    const attempts = failures.length;

    const lastFailure = attempts ? failures[attempts - 1] : null;
    let kind = text(lastFailure?.kind).toLowerCase();
    if (!Object.values(KINDS).includes(kind)) kind = null;
    if (!kind && lastFailure) {
        const err = lastFailure.error;
        const statusNum = Number(lastFailure.status);
        if (err != null && (typeof err === "string" || typeof err === "number"
            || (typeof err === "object" && ("status" in err || "headers" in err || "body" in err)))) {
            kind = classify429(err);
        } else if (Number.isFinite(statusNum) && statusNum >= 400) {
            kind = classify429(lastFailure);
        }
    }
    const signatures = failures.map(signatureOf).filter(Boolean);
    const lastSignature = signatures.length ? signatures[signatures.length - 1] : "";
    const repeats = lastSignature ? signatures.filter((sig) => sig === lastSignature).length : 0;
    const wall = attempts >= s.maxAttempts;
    const repeated = Boolean(lastSignature) && repeats >= s.repeatLimit;
    const freezeMode = critical ? s.criticalOnWall === "freeze" : s.onWall === "freeze";

    let action;
    let reason;
    if (done) {
        action = "skip";
        reason = "görev zaten tamamlandı; kurtarma gerekmez";
    } else if (kind === KINDS.HARD_ERROR) {
        action = freezeMode ? "freeze" : "skip";
        reason = "kalıcı hata; tekrar denemek boşuna";
    } else if (kind === KINDS.QUOTA_EXHAUSTED) {
        action = freezeMode ? "freeze" : "skip";
        reason = "kota tükendi; bayrak devri gerekli";
    } else if (wall || repeated) {
        action = freezeMode ? "freeze" : "skip";
        reason = wall
            ? `${attempts} başarısız denemede duvara tosladı`
            : `aynı hata ${repeats} kez tekrarlandı`;
    } else {
        action = "retry";
        reason = attempts === 0 ? "ilk deneme" : `deneme ${attempts + 1}`;
    }
    const seed = Number.isFinite(Number(opts.seed)) ? Number(opts.seed) : hashString(taskId);
    const ramp = opts.ramp && typeof opts.ramp === "object" ? opts.ramp : {};
    const waitMs = action === "retry" && attempts > 0 ? stormRamp(attempts, { seed, ...ramp }) : 0;
    const blocked = action !== "retry" && !done;

    return {
        task: taskId,
        action,
        stuck: !done && attempts > 0,
        done,
        blocked,
        freeze: action === "freeze",
        handoff: kind === KINDS.QUOTA_EXHAUSTED,
        attempts,
        nextAttempt: action === "retry" ? attempts + 1 : null,
        waitMs,
        repeats,
        repeated,
        wall,
        kind,
        signature: lastSignature || null,
        reason,
        mark: {
            task: taskId,
            blocked,
            action,
            attempts,
            signature: lastSignature || null,
            reason,
        },
    };
}
// --- 4. %85 sıfır kayıplı bayrak devri ---

function openTasksOf(state) {
    if (Array.isArray(state.openTasks)) return clone(state.openTasks);
    return taskListOf(state.tasks)
        .filter((t) => !DONE_STATUSES.has(statusOfTask(t)))
        .map((t) => clone(t));
}
// Bağlam özeti, açık işler, dosya/worktree kilitleri ve tüm ek durum `to`
// motoruna devredilir. Girdi derin kopyalanır; `payload.state` ile kaynak aynı
// kalır, `losses` boşsa veri kaybı yoktur. `receipt` denetim izidir.
export function handoff(from, to, state = {}, opts = {}) {
    const o = opts && typeof opts === "object" ? opts : {};
    const fromId = idOf(from);
    const toId = idOf(to);

    if (!fromId || !toId) {
        return {
            ok: false,
            reason: "missing-engine",
            from: fromId,
            to: toId,
            noop: false,
            crossFamily: null,
            summary: "",
            context: null,
            tasks: [],
            openTasks: [],
            locks: [],
            worktrees: [],
            payload: null,
            receipt: null,
            lossless: true,
            losses: [],
        };
    }
    const src = state && typeof state === "object" ? state : {};
    const taskList = taskListOf(src.tasks);
    const openTasks = openTasksOf(src);
    const locks = toArray(src.locks ?? src.fileLocks ?? src.lock);
    const worktrees = toArray(src.worktrees ?? src.worktree ?? src.branches);
    const ctx = src.context && typeof src.context === "object" ? src.context : null;
    const summary = text(ctx?.summary ?? (typeof src.context === "string" ? src.context : src.summary))
        || `${openTasks.length} açık iş, ${countOf(locks)} kilit, ${countOf(worktrees)} worktree devredildi`;

    const familyRefOf = (ref) => {
        if (ref && typeof ref === "object") return familyOf(ref);
        const id = text(ref);
        if (!id) return null;
        if (typeof o.familyOf === "function") return text(o.familyOf(id)) || null;
        if (o.families && typeof o.families === "object") return text(o.families[id]) || null;
        return null;
    };
    const fromFamily = familyRefOf(from);
    const toFamily = familyRefOf(to);
    const crossFamily = fromFamily && toFamily ? fromFamily !== toFamily : null;

    const at = isoOf(o.now);
    const payload = {
        version: 1,
        from: fromId,
        to: toId,
        at,
        summary,
        context: clone(ctx),
        tasks: clone(taskList),
        openTasks: clone(openTasks),
        locks: clone(locks),
        worktrees: clone(worktrees),
        state: clone(src),
    };

    const losses = [];
    if (stableStringify(src) !== stableStringify(payload.state)) losses.push("state-mismatch");
    const lossless = losses.length === 0;
    const digest = sha256(stableStringify(payload));
    const nonce = typeof o.random === "function" ? String(o.random()).slice(0, 16) : null;
    const receipt = {
        version: 1,
        id: `ho-${digest.slice(0, 12)}`,
        from: fromId,
        to: toId,
        at,
        digest,
        bytes: stableStringify(payload).length,
        counts: {
            tasks: taskList.length,
            openTasks: openTasks.length,
            locks: countOf(locks),
            worktrees: countOf(worktrees),
        },
        crossFamily,
        lossless,
        noop: fromId === toId,
        nonce,
    };

    return {
        ok: true,
        reason: fromId === toId ? "same-engine" : "ok",
        noop: fromId === toId,
        from: fromId,
        to: toId,
        fromFamily,
        toFamily,
        crossFamily,
        summary,
        context: clone(ctx),
        tasks: clone(taskList),
        openTasks: clone(openTasks),
        locks: clone(locks),
        worktrees: clone(worktrees),
        payload,
        receipt,
        handoffReceipt: receipt,
        lossless,
        losses,
    };
}
// --- 5. çapraz-aile doğrulama ---

// Görevi yapan aileden farklı bir motor seçer. Aynı aile/aynı motor dışlanır;
// yetenek ve kota süzgeçleri uygulanır. Uygun yoksa `verifier: null` ve gerekçe.
export function pickVerifier(task, engines, opts = {}) {
    const o = opts && typeof opts === "object" ? opts : {};
    const s = settingsWith(o);
    const threshold = o.handoffThreshold != null
        ? clampNum(o.handoffThreshold, 0, 100, HANDOFF_THRESHOLD)
        : s.handoffThreshold;

    const list = normalizeEngines(engines);
    const raw = task && typeof task === "object" ? task : { id: task };
    const executorId = text(raw.engine ?? raw.engineId ?? raw.doneBy ?? raw.by ?? raw.executor) || null;
    let executorFamily = text(raw.family ?? raw.executorFamily ?? o.executorFamily) || null;
    if (!executorFamily && executorId) {
        const found = list.find((e) => e.id === executorId);
        if (found) executorFamily = found.family;
    }
    const result = (verifier, engine, reason) => ({
        verifier,
        engine,
        family: engine ? engine.family : null,
        executor: executorId,
        executorFamily,
        crossFamily: verifier ? (executorFamily ? true : null) : null,
        reason,
    });

    if (list.length === 0) return result(null, null, "no-engines");
    if (!executorFamily && o.allowUnknownFamily !== true) return result(null, null, "executor-unknown");

    const excluded = new Set([executorId, ...toList(o.exclude)].filter(Boolean));
    let pool = list.filter((e) => !excluded.has(e.id));
    if (executorFamily) pool = pool.filter((e) => e.family !== executorFamily);
    if (pool.length === 0) return result(null, null, "no-cross-family");

    const requirement = text(o.requireCapability ?? o.capability);
    if (requirement) {
        const capable = pool.filter((e) => covers(e, [requirement]));
        if (capable.length === 0) return result(null, null, "no-capable");
        pool = capable;
    }
    if (o.ignoreQuota !== true) {
        const healthy = pool.filter((e) => {
            const used = quotaUsedPctOf(e);
            return used == null || used < threshold;
        });
        if (healthy.length === 0) return result(null, null, "no-quota");
        pool = healthy;
    }
    pool.sort((a, b) => {
        const sa = scoreEngine(a, { weights: s.weights });
        const sb = scoreEngine(b, { weights: s.weights });
        if (Math.abs(sa - sb) > 1e-9) return sb - sa;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    const pick = pool[0];
    return result(pick.id, pick, "ok");
}
// --- 6. MasterBrain ---

// Tek `tick(snapshot)` içinde seçim → kurtarma → dağıtım → devir → doğrulama
// akışını birleştirir. `now`, `random` ve `settings` dışarıdan verilebilir;
// motor listesi boşsa `plugins` defterindeki `kind: "engine"` kayıtları okunur.
export class MasterBrain {
    constructor(opts = {}) {
        const o = opts && typeof opts === "object" ? opts : {};
        this.settings = settingsWith(o);
        this.now = typeof o.now === "function" ? o.now : () => (o.now == null ? Date.now() : o.now);
        this.random = typeof o.random === "function"
            ? o.random
            : typeof o.random === "number"
                ? () => o.random
                : Math.random;
        this.registry = o.registry && typeof o.registry.list === "function" ? o.registry : defaultRegistry;
        this.currentMaster = idOf(o.currentMaster);
        this.currentFamily = text(o.currentFamily) || null;
        this.ticks = 0;
        this.last = null;
    }
    nowMs() {
        const v = this.now();
        if (v instanceof Date) return v.getTime();
        const n = Number(v);
        return Number.isFinite(n) ? n : Date.now();
    }
    registryEngines() {
        try {
            const list = typeof this.registry?.list === "function" ? this.registry.list("engine") : [];
            return list.map((p) => ({
                id: p.id,
                family: p.family ?? null,
                capabilities: p.capabilities || [],
            }));
        } catch (_) {
            return [];
        }
    }
    tick(snapshot = {}) {
        const o = snapshot && typeof snapshot === "object" ? snapshot : {};
        const at = this.nowMs();
        const engines = normalizeEngines(Array.isArray(o.engines) ? o.engines : this.registryEngines());
        const previous = this.currentMaster;
        const previousFamily = this.currentFamily
            || (previous ? familyOf(engines.find((e) => e.id === previous)) : null);

        const selection = chooseMaster(engines, {
            settings: this.settings,
            previous,
            warmEngine: o.warmEngine,
        });

        const tasks = Array.isArray(o.tasks) ? o.tasks : [];
        const byId = new Map();
        for (const t of tasks) {
            const id = taskIdOf(t);
            if (id) byId.set(id, t);
        }
        const history = o.history && typeof o.history === "object" && !Array.isArray(o.history) ? o.history : {};
        const recovery = Object.keys(history).sort().map((id) =>
            recoverStuck(byId.get(id) ?? { id }, history[id], {
                settings: this.settings,
                seed: hashString(id),
                now: at,
            }));

        const blocked = recovery.filter((r) => r.blocked).map((r) => r.task).sort();
        const done = recovery.filter((r) => r.done).map((r) => r.task);
        const skip = new Set([...blocked, ...done]);
        const plan = planTasks(tasks.filter((t) => !skip.has(taskIdOf(t))), engines, { settings: this.settings });

        // Hepsi doluyken (all-exhausted) devir yok: hedef de dolu bir motordur,
        // bayrağı ona vermek sıfır kayıplı devir olmaz. Son iyi master yerinde kalır.
        const exhaustedPick = selection.exhausted === true || selection.reason === "all-exhausted";
        let handoffResult = null;
        if (this.settings.autoHandoff && !exhaustedPick && previous && selection.master && previous !== selection.master) {
            const families = {};
            for (const e of engines) if (e.family) families[e.id] = e.family;
            if (previousFamily) families[previous] = previousFamily;
            if (selection.family) families[selection.master] = selection.family;
            handoffResult = handoff(previous, selection.master, o.state ?? {}, {
                now: at,
                random: this.random,
                families,
            });
        }
        const verifications = [];
        if (this.settings.verify && this.settings.verifierLimit > 0) {
            const ready = plan.assignments.filter((a) => a.status === "ready").slice(0, this.settings.verifierLimit);
            for (const assignment of ready) {
                const task = byId.get(assignment.taskId) ?? { id: assignment.taskId };
                verifications.push({
                    taskId: assignment.taskId,
                    ...pickVerifier(task, engines, {
                        settings: this.settings,
                        requireCapability: this.settings.verifierCapability,
                    }),
                });
            }
        }
        // Hepsi doluyken seçim en az doluyu gösterse de son iyi master korunur:
        // dolu hedefe geçmek "devir" değildir, koltuk boşalınca seçim yeniden yapılır.
        if (!(exhaustedPick && previous)) {
            this.currentMaster = selection.master;
            this.currentFamily = selection.family;
        }
        this.ticks += 1;

        const result = {
            at: isoOf(at),
            tick: this.ticks,
            engines: engines.map((e) => {
                const used = quotaUsedPctOf(e);
                return {
                    id: e.id,
                    family: e.family,
                    quotaUsedPct: used,
                    eligible: used == null || used < this.settings.handoffThreshold,
                    score: scoreEngine(e, { weights: this.settings.weights }),
                };
            }),
            selection,
            plan,
            recovery,
            blocked,
            handoff: handoffResult,
            verifications,
            state: {
                currentMaster: this.currentMaster,
                currentFamily: this.currentFamily,
                blocked,
            },
        };
        this.last = result;
        return result;
    }
}
