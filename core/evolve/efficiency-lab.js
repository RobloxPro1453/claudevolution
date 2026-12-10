// Verim laboratuvarı: kendi cıvatasını sıkan robotun LLM'siz (0-token) karar katmanı.
// GEPA (R33, MIT) + openevolve (R34, Apache-2.0) desenlerinin saf JS uyarlaması:
//   - ASI ham iz yansıtması: koşu izlerinden {goal, actions, errors, outcome, metrics} özeti, model çağrısı yok.
//   - Hibrit çok amaçlı Pareto: domine edilmeyenler + sert kalite tabanı (hardFloor) her zaman elenir.
//   - 3-yönlü bileşen birleştirme: base/left/right, çakışmada deterministik ve kayıpsız.
//   - CompositeStopper: tur sınırı, sinyal doygunluğu (patience + minDelta) ve bütçe.
//   - Atomik arşiv: <root>/.evrim/lab/round-<n>.json (tmp + rename); bozuk dosya problems'a yazılır.
// bench/ dokunulmazdır: bu dosyadaki hiçbir fonksiyon bench/ altına yazmaz.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const MAX_ITEMS = 500;

const text = (v) => (v === null || v === undefined ? "" : String(v).trim());
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const listOf = (v) => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);

// ---------------------------------------------------------------------------
// 1. ASI: ham iz yansıtması (LLM yok, ağ yok)
// ---------------------------------------------------------------------------

function actionName(step) {
    if (typeof step === "string") return step.trim();
    if (step && typeof step === "object") {
        const named = step.action ?? step.tool ?? step.name ?? step.type ?? step.kind;
        if (typeof named === "string" && named.trim()) return named.trim();
    }
    return "";
}

function errorText(err) {
    if (typeof err === "string") return err.trim();
    if (err && typeof err === "object") {
        const m = err.message ?? err.error ?? err.reason ?? err.type;
        if (typeof m === "string") return m.trim();
    }
    return "";
}

// Yalnız sonlu sayılar ve boolean'lar ölçü olur; NaN/Infinity/metin ölçü sayılmaz
// (openevolve: başarısız değerlendirme sıfır skor gibi görünmesin).
function normalizeMetrics(metrics) {
    const out = {};
    if (!metrics || typeof metrics !== "object" || Array.isArray(metrics)) return out;
    for (const [k, v] of Object.entries(metrics)) {
        if (finite(v)) out[k] = v;
        else if (typeof v === "boolean") out[k] = v ? 1 : 0;
    }
    return out;
}

function traceSummary(trace, index) {
    const t = trace && typeof trace === "object" ? trace : {};
    const actions = listOf(t.actions).map(actionName).filter(Boolean).slice(0, MAX_ITEMS);

    // Eylem nesnesinde taşınan hata da iz sayılır; aynı metin bir kez yazılır.
    const fromSteps = listOf(t.actions)
        .filter((a) => a && typeof a === "object" && (a.error || a.failed === true))
        .map((a) => errorText(a.error) || actionName(a) || "hata");
    const errors = [...new Set([...listOf(t.errors).map(errorText), ...fromSteps].filter(Boolean))].slice(0, MAX_ITEMS);

    const explicit = typeof t.outcome === "string" ? t.outcome.trim() : "";
    const outcome = explicit || (errors.length ? "failed" : "ok");

    return { index, goal: text(t.goal ?? t.hedef), actions, errors, outcome, metrics: normalizeMetrics(t.metrics) };
}

// Her koşu için tek satır özet; ham izler olduğu gibi geri verilir (sıfır silme).
export function reflectTraces(traces) {
    if (!Array.isArray(traces)) throw new Error("izler dizi olmalı");
    const raw = traces.slice();
    return { count: raw.length, summaries: raw.map(traceSummary), raw };
}

// ---------------------------------------------------------------------------
// 2. Hibrit çok amaçlı Pareto sınırı + sert kalite tabanı
// ---------------------------------------------------------------------------

// objectives: ["passRate", {key:"invTokens", direction:"min"}] / {key, minimize:true}
function objectiveSpecs(objectives) {
    if (!Array.isArray(objectives) || objectives.length === 0) throw new Error("en az bir hedef gerekli");
    return objectives.map((o) => {
        const spec = typeof o === "string" ? { key: o } : o && typeof o === "object" ? o : null;
        if (!spec || typeof spec.key !== "string" || !spec.key.trim()) throw new Error("hedef adı (key) gerekli");
        const dir = spec.direction ?? spec.dir ?? (spec.minimize === true ? "min" : "max");
        return { key: spec.key, minimize: /^min/i.test(String(dir)) };
    });
}

function metricOf(candidate, key) {
    if (!candidate || typeof candidate !== "object") return null;
    const nested = candidate.metrics && typeof candidate.metrics === "object" ? candidate.metrics[key] : undefined;
    if (finite(nested)) return nested;
    return finite(candidate[key]) ? candidate[key] : null;
}

// Eksik/ölçülemeyen hedef vektörü null: böyle aday sınırın parçası olamaz (ölçülemedi ≠ iyi).
function valueVector(candidate, specs) {
    const out = [];
    for (const s of specs) {
        const v = metricOf(candidate, s.key);
        if (v === null) return null;
        out.push(v);
    }
    return out;
}

// a, b aynı sıradaki hedef değer dizileri. a, b'yi domine eder: her hedefte en az eşit,
// en az birinde kesin daha iyi.
export function dominates(a, b, objectives) {
    const specs = objectiveSpecs(objectives);
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== specs.length || b.length !== specs.length) return false;
    let strict = false;
    for (let i = 0; i < specs.length; i++) {
        const av = a[i], bv = b[i];
        if (!finite(av) || !finite(bv)) return false;
        const ok = specs[i].minimize ? av <= bv : av >= bv;
        if (!ok) return false;
        if (av !== bv) strict = true;
    }
    return strict;
}

function violatesFloor(vector, specs, hardFloor) {
    if (!hardFloor || typeof hardFloor !== "object") return false;
    for (let i = 0; i < specs.length; i++) {
        const floor = hardFloor[specs[i].key];
        if (!finite(floor)) continue;
        // Kalite tabanı: maximization hedefinde alt sınır, minimization hedefinde üst sınır (bütçe).
        const ok = specs[i].minimize ? vector[i] <= floor : vector[i] >= floor;
        if (!ok) return true;
    }
    return false;
}

function evaluatePareto(candidates, objectives, { hardFloor } = {}) {
    const specs = objectiveSpecs(objectives);
    const list = Array.isArray(candidates) ? candidates : [];
    const points = list.map((candidate, index) => ({ candidate, index, vector: valueVector(candidate, specs) }));

    const belowFloor = [], unmeasured = [], alive = [];
    for (const p of points) {
        if (!p.vector) unmeasured.push(p);
        else if (violatesFloor(p.vector, specs, hardFloor)) belowFloor.push(p);
        else alive.push(p);
    }

    const front = [], dominated = [];
    for (const a of alive) {
        const by = alive.filter((b) => b !== a && dominates(b.vector, a.vector, objectives));
        if (by.length) dominated.push({ candidate: a.candidate, index: a.index, by: by.map((b) => b.index) });
        else front.push(a.candidate);
    }
    return {
        front,
        dominated,
        belowFloor: belowFloor.map((p) => p.candidate),
        unmeasured: unmeasured.map((p) => p.candidate),
    };
}

// Yalnız domine edilmeyenler; hardFloor altındaki aday her zaman elenir.
export function paretoFront(candidates, objectives, opts = {}) {
    return evaluatePareto(candidates, objectives, opts).front;
}

// Tanı için aynı hesap, ayrıntılı: kim kimi domine etti, kim tabanın altında, kim ölçülemedi.
export function paretoReport(candidates, objectives, opts = {}) {
    return evaluatePareto(candidates, objectives, opts);
}

// ---------------------------------------------------------------------------
// 3. 3-yönlü bileşen birleştirme (ortak ata + iki dal)
// ---------------------------------------------------------------------------

const clean = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined;

// Derin eşitlik (B5): String() zorlaması yok — 1≠"1", null≠"null", []≠"", iki farklı
// nesne "[object Object]" diye eşit sanılmaz. İlkeller Object.is (SameValue) ile:
// NaN=NaN, -0≠+0. Diziler uzunluk + eleman sırasıyla, düz nesneler anahtar sırasından
// bağımsız (aynı anahtar kümesi + derin eşit değerler) karşılaştırılır; dizi≠nesne ve
// düz olmayan nesne yalnız aynı başvuruyla eşittir. Döngüsel yapıda görülen (x,y) çifti
// bu karşılaştırma boyunca yeniden eşit sayılır (sonsuz özyineleme yok).
function deepSame(x, y, seen = new Map()) {
    if (Object.is(x, y)) return true;
    if (typeof x !== typeof y || x === null || y === null || typeof x !== "object") return false;
    if (Array.isArray(x) !== Array.isArray(y)) return false;
    let partners = seen.get(x);
    if (partners?.has(y)) return true;
    if (!partners) { partners = new Set(); seen.set(x, partners); }
    partners.add(y);
    if (Array.isArray(x)) {
        if (x.length !== y.length) return false;
        return x.every((v, i) => deepSame(v, y[i], seen));
    }
    const plain = (o) => { const p = Object.getPrototypeOf(o); return p === Object.prototype || p === null; };
    if (!plain(x) || !plain(y)) return false;
    const keys = Object.keys(x);
    if (keys.length !== Object.keys(y).length) return false;
    return keys.every((k) => Object.prototype.hasOwnProperty.call(y, k) && deepSame(x[k], y[k], seen));
}
const same = deepSame;

// Çakışma bloğu: iki taraf da korunur (hiçbir metin sessizce düşmez).
const both = (key, left, right) => `<<<<<<< left (${key})\n${left}\n=======\n${right}\n>>>>>>> right (${key})`;

// base, left, right: bileşen adı → metin. Dönen: {merged, conflicts, clean}.
// Kural: değişmeyen taraf temel alınır; iki taraf da değiştiyse çakışma.
// Çakışma seçimi deterministik: önce içerik kapsama (uzun olan, kısa olanı içeriyorsa o),
// yoksa opts.onConflict ("left" varsayılan; "right" / "both" / "throw").
export function mergeThreeWayComponents(base = {}, left = {}, right = {}, opts = {}) {
    const b = clean(base), l = clean(left), r = clean(right);
    const onConflict = opts.onConflict ?? "left";
    if (!["left", "right", "both", "throw"].includes(onConflict)) throw new Error(`bilinmeyen çakışma kuralı: ${onConflict}`);
    const keys = [...new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)])].sort();
    const merged = {}, conflicts = [];

    for (const key of keys) {
        const bv = has(b, key) ? b[key] : undefined;
        const lv = has(l, key) ? l[key] : undefined;
        const rv = has(r, key) ? r[key] : undefined;

        if (same(lv, rv)) {
            if (lv !== undefined) merged[key] = lv;
            continue;
        }
        if (same(lv, bv)) { // yalnız sağ değişti
            if (rv !== undefined) merged[key] = rv;
            continue;
        }
        if (same(rv, bv)) { // yalnız sol değişti
            if (lv !== undefined) merged[key] = lv;
            continue;
        }

        // İki taraf da değişti: deterministik çözüm.
        let chosen;
        if (typeof lv === "string" && typeof rv === "string" && lv.includes(rv) && !rv.includes(lv)) chosen = "left";
        else if (typeof lv === "string" && typeof rv === "string" && rv.includes(lv) && !lv.includes(rv)) chosen = "right";
        else chosen = onConflict;
        if (chosen === "throw") throw new Error(`bileşen çakışması: ${key}`);

        if (chosen === "both") merged[key] = both(key, lv ?? "", rv ?? "");
        else if (chosen === "left") merged[key] = lv === undefined ? rv : lv;
        else merged[key] = rv === undefined ? lv : rv;

        conflicts.push({ component: key, base: bv ?? null, left: lv ?? null, right: rv ?? null, chosen });
    }
    return { merged, conflicts, clean: conflicts.length === 0 };
}

// ---------------------------------------------------------------------------
// 4. CompositeStopper: tur / doygunluk / bütçe
// ---------------------------------------------------------------------------

const numOr = (v, fallback) => (finite(v) ? v : fallback);

function entryScore(entry, score) {
    if (typeof score === "function") return numOr(score(entry), null);
    if (finite(entry)) return entry;
    if (!entry || typeof entry !== "object") return null;
    for (const key of ["score", "value"]) if (finite(entry[key])) return entry[key];
    const m = entry.metrics && typeof entry.metrics === "object" ? entry.metrics : {};
    for (const key of ["combinedScore", "combined_score", "score"]) if (finite(m[key])) return m[key];
    return null;
}

function entryCost(entry, cost) {
    if (typeof cost === "function") return numOr(cost(entry), 0);
    if (!entry || typeof entry !== "object") return 0;
    if (finite(entry.cost)) return entry.cost;
    if (finite(entry.usd)) return entry.usd;
    const m = entry.metrics && typeof entry.metrics === "object" ? entry.metrics : {};
    return finite(m.cost) ? m.cost : 0;
}

// history: sayı dizisi ya da [{score|value|metrics, cost}] tur kayıtları.
// opts: {maxRounds, patience, minDelta, budget, score?, cost?}. patience<=0 doygunluk kapalı.
export function shouldStop(history = [], opts = {}) {
    const rounds = Array.isArray(history) ? history : [];
    const maxRounds = Math.max(0, numOr(opts.maxRounds, Infinity));
    const patience = Math.max(0, numOr(opts.patience, 3));
    const minDelta = Math.max(0, numOr(opts.minDelta, 0));
    const budget = Math.max(0, numOr(opts.budget, Infinity));

    if (rounds.length >= maxRounds) return { stop: true, reason: "maxRounds", detail: { rounds: rounds.length, maxRounds } };

    const spent = rounds.reduce((sum, entry) => sum + Math.max(0, entryCost(entry, opts.cost)), 0);
    if (spent >= budget) return { stop: true, reason: "budget", detail: { spent, budget } };

    // Sinyal doygunluğu: en iyi skordan minDelta kadar ilerleme yoksa sayaç artar.
    let best = null, stale = 0, seen = 0;
    for (const entry of rounds) {
        const score = entryScore(entry, opts.score);
        if (score === null) continue;
        seen++;
        if (best === null || (score > best && score - best >= minDelta)) { best = score; stale = 0; }
        else stale++;
    }
    if (patience > 0 && stale >= patience) {
        return { stop: true, reason: "patience", detail: { stale, patience, best, seen } };
    }
    return { stop: false, reason: null, detail: { rounds: rounds.length, stale, best, spent, seen } };
}

export class CompositeStopper {
    constructor(opts = {}) { this.opts = { ...opts }; }
    shouldStop(history = []) { return shouldStop(history, this.opts); }
}

// ---------------------------------------------------------------------------
// 5. Atomik arşiv: <root>/.evrim/lab/round-<n>.json
// ---------------------------------------------------------------------------

export const LAB_SUBDIR = path.join(".evrim", "lab");
const ROUND_RE = /^round-(\d+)\.json$/;

export const labDir = (root) => path.join(path.resolve(root), LAB_SUBDIR);
export const labFile = (root, n) => path.join(labDir(root), `round-${n}.json`);

function sleepSync(ms) {
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (_) { /* bekleme yok */ }
}

function renameRetry(from, to, tries = 12) {
    for (let i = 0; ; i++) {
        try { fs.renameSync(from, to); return; } catch (e) {
            const retry = process.platform === "win32" && ["EPERM", "EACCES", "EBUSY"].includes(e.code);
            if (!retry || i >= tries) throw e;
            sleepSync(Math.min(200, 10 * 2 ** i));
        }
    }
}

// bench/ dokunulmazlığı: hedef yol bench/ altına düşerse yazım reddedilir (Goodhart kapısı).
function assertOutsideBench(root, file) {
    const rel = path.relative(path.resolve(root), path.resolve(file)).replace(/\\/g, "/");
    if (/(^|\/)bench(\/|$)/i.test(rel)) throw new Error("bench/ dokunulmaz: laboratuvar arşivi bench altına yazmaz");
}

function atomicWriteJson(file, value) {
    const dir = path.dirname(file);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, `.${path.basename(file)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`);
    let fd = null;
    try {
        fd = fs.openSync(tmp, "wx");
        fs.writeFileSync(fd, JSON.stringify(value, null, 2) + "\n", "utf8");
        try { fs.fsyncSync(fd); } catch (_) { /* fsync desteklenmeyebilir; rename yine korur */ }
        fs.closeSync(fd);
        fd = null;
        renameRetry(tmp, file);
    } catch (e) {
        if (fd !== null) { try { fs.closeSync(fd); } catch (_) { /* kapanış */ } }
        try { fs.unlinkSync(tmp); } catch (_) { /* en iyi çaba */ }
        throw e;
    }
}

const roundNumberOf = (v) => {
    const n = v && typeof v === "object" ? (v.round ?? v.n ?? v.tur) : v;
    const value = typeof n === "number" ? n : parseInt(n, 10);
    return Number.isInteger(value) && value > 0 ? value : null;
};

// Turu atomik yaz. Aynı tur zaten arşivdeyse üzerine yazmaz (sıfır silme);
// bilinçli yeniden yazım için opts.overwrite.
export function saveRound(root, round, opts = {}) {
    if (!root) throw new Error("kök klasör gerekli");
    if (!round || typeof round !== "object" || Array.isArray(round)) throw new Error("tur nesnesi gerekli");
    const n = roundNumberOf(round);
    if (n === null) throw new Error("tur numarası (round) pozitif tam sayı olmalı");
    const file = labFile(root, n);
    assertOutsideBench(root, file);
    if (!opts.overwrite && fs.existsSync(file)) throw new Error(`tur zaten arşivde: round-${n}.json (üzerine yazmak için overwrite)`);
    atomicWriteJson(file, { ...round, round: n });
    return { file, round: n };
}

// Tüm turlar (numara sırasıyla) + okunamayan dosyalar. Bozuk dosya sessizce atılmaz.
export function loadHistory(root) {
    const dir = labDir(root);
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) {
        if (e.code === "ENOENT") return { rounds: [], problems: [] };
        throw e;
    }
    const rounds = [], problems = [];
    const files = entries.filter((e) => e.isFile() && ROUND_RE.test(e.name))
        .map((e) => ({ name: e.name, n: Number(ROUND_RE.exec(e.name)[1]) }))
        .sort((a, b) => a.n - b.n);
    for (const { name, n } of files) {
        const file = path.join(dir, name);
        let raw;
        try { raw = fs.readFileSync(file, "utf8"); } catch (e) {
            problems.push({ file, name, error: e.code || e.message });
            continue;
        }
        let data;
        try { data = JSON.parse(raw); } catch (e) {
            problems.push({ file, name, error: "bozuk JSON: " + e.message });
            continue;
        }
        if (!data || typeof data !== "object" || Array.isArray(data)) {
            problems.push({ file, name, error: "nesne değil" });
            continue;
        }
        if (data.round !== undefined && Number(data.round) !== n) {
            problems.push({ file, name, error: `round alanı dosya adıyla uyuşmuyor (${data.round} ≠ ${n})` });
        }
        rounds.push({ ...data, round: n });
    }
    return { rounds, problems };
}

// En yüksek numaralı tur; arşiv boşsa null. Ayrıntı/bozuk dosya için loadHistory.
export function latestRound(root) {
    const { rounds } = loadHistory(root);
    return rounds.length ? rounds[rounds.length - 1] : null;
}
