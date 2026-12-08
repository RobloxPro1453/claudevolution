// Filo kota havuzu: 5 saatlik ve 7 günlük iki kova, 429 sınıflandırması,
// fırtına-rampası ve atomik durum dosyası.
//
// Kova: { used, limit, resetsAt } — `used`/`limit` aynı birimde (yüzde ya da
// token), `resetsAt` ms epoch. `consume`/`remaining`/`resetIfDue` saftır: yeni
// kova döndürür, girdiyi değiştirmez.
//
// Durum `<root>/.evrim/fleet.state.json` dosyasında durur. `saveState` atomik
// yazar (`core/lib/util.js` writeJson → geçici dosya + rename); `updateState`
// `withFileLock` ile oku-değiştir-yaz yapar, böylece iki süreç birbirinin
// güncellemesini ezmez. Bozuk/eksik dosya boş duruma düşer, fırlatmaz.

import path from "node:path";
import { readJson, writeJson } from "../lib/util.js";
import { withFileLock } from "../lib/filelock.js";
import { FIVE_HOUR_MS, WEEK_MS } from "./forecast.js";

export const STATE_REL = path.join(".evrim", "fleet.state.json");
export const STATE_VERSION = 1;
export const WINDOW_MS = Object.freeze({ five: FIVE_HOUR_MS, week: WEEK_MS });

// 429 dört sınıfı. `retryable`: başlıksız 429'un tek güvenli denemesi (2 sn);
// `rate_limit`: dakikalık hız sınırı, aynı hesapta bekle; `quota_exhausted`:
// kova tükendi, bayrak devri; `hard_error`: istek/model hatası, tekrar etme.
export const KINDS = Object.freeze({
    RATE_LIMIT: "rate_limit",
    QUOTA_EXHAUSTED: "quota_exhausted",
    RETRYABLE: "retryable",
    HARD_ERROR: "hard_error",
});

// Fırtına-rampası varsayılanları: 1 sn taban, her denemede 2×, 60 sn tavan,
// ±%20 jitter. Jitter eşzamanlı istemcileri aynı anda geri göndermesin diye.
export const RAMP_BASE_MS = 1000;
export const RAMP_FACTOR = 2;
export const RAMP_MAX_MS = 60 * 1000;
export const RAMP_JITTER = 0.2;

export const stateFile = (root) => path.join(root, STATE_REL);
export const emptyState = () => ({
    version: STATE_VERSION,
    five: { used: 0, limit: 0, resetsAt: null },
    week: { used: 0, limit: 0, resetsAt: null },
    updatedAt: null,
});

const numberOr = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
};
const round = (v, digits = 6) => {
    const m = 10 ** digits;
    return Math.round((v + Number.EPSILON) * m) / m;
};

export function normalizeBucket(raw) {
    const b = raw && typeof raw === "object" ? raw : {};
    const resetsAt = Number(b.resetsAt);
    return {
        used: Math.max(0, numberOr(b.used, 0)),
        limit: Math.max(0, numberOr(b.limit, 0)),
        resetsAt: Number.isFinite(resetsAt) && resetsAt > 0 ? resetsAt : null,
    };
}

export function normalizeState(raw) {
    const s = raw && typeof raw === "object" ? raw : {};
    return {
        version: STATE_VERSION,
        five: normalizeBucket(s.five),
        week: normalizeBucket(s.week),
        updatedAt: typeof s.updatedAt === "string" ? s.updatedAt : null,
    };
}

// --- kova işlemleri (saf) ---

// `limit` bilinmiyorsa (<=0) kalan miktar da bilinmez: null döner, 0 değil.
export function remaining(bucket) {
    const b = normalizeBucket(bucket);
    if (b.limit <= 0) return null;
    return round(Math.max(0, b.limit - b.used), 4);
}

export function consume(bucket, amount = 1) {
    const b = normalizeBucket(bucket);
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) return b;
    return { ...b, used: round(b.used + n, 6) };
}

// Süresi geçmiş kovayı sıfırla. `windowMs` verilirse `resetsAt` geleceğe
// taşınır (birden çok pencere atlanmış olabilir); verilmezse null kalır.
export function resetIfDue(bucket, now = Date.now(), windowMs = null) {
    const b = normalizeBucket(bucket);
    const n = Number(now);
    if (b.resetsAt == null || !Number.isFinite(n) || n < b.resetsAt) return b;
    let resetsAt = null;
    const w = Number(windowMs);
    if (Number.isFinite(w) && w > 0) {
        resetsAt = b.resetsAt + w;
        let guard = 0;
        while (resetsAt <= n && guard++ < 10000) resetsAt += w;
    }
    return { used: 0, limit: b.limit, resetsAt };
}

// --- 429 sınıflandırması ---

function headerMap(headers) {
    const out = {};
    if (!headers) return out;
    if (headers instanceof Map) {
        for (const [k, v] of headers) out[String(k).toLowerCase()] = String(v);
        return out;
    }
    if (typeof headers.entries === "function" && typeof headers.get === "function") {
        for (const [k, v] of headers.entries()) out[String(k).toLowerCase()] = String(v);
        return out;
    }
    if (Array.isArray(headers)) {
        for (const [k, v] of headers) out[String(k).toLowerCase()] = String(v);
        return out;
    }
    if (typeof headers === "object") {
        for (const [k, v] of Object.entries(headers)) out[String(k).toLowerCase()] = String(v);
    }
    return out;
}

function bodyInfo(body) {
    if (body == null) return { text: "", type: "" };
    if (typeof body === "string") {
        let type = "";
        try {
            const j = JSON.parse(body);
            type = String(j?.error?.type || j?.type || "").toLowerCase();
        } catch (_) { /* düz metin */ }
        return { text: body.toLowerCase(), type };
    }
    if (typeof body === "object") {
        let text = "";
        try { text = JSON.stringify(body).toLowerCase(); } catch (_) { /* döngüsel gövde */ }
        return { text, type: String(body.error?.type || body.type || "").toLowerCase() };
    }
    return { text: String(body).toLowerCase(), type: "" };
}

function parseInput(input) {
    if (input == null) return {};
    if (typeof input === "number") return { status: input };
    if (typeof input === "string") return { body: input };
    if (typeof input !== "object") return {};
    if ("status" in input || "headers" in input || "body" in input) return input;
    return { headers: input }; // çıplak başlık nesnesi
}

// Girdi: { status?, headers?, body? } | başlık nesnesi | gövde metni | durum kodu.
export function classify429(input = {}) {
    const req = parseInput(input);
    const status = Number(req.status);
    if (Number.isFinite(status) && status >= 500) return KINDS.RETRYABLE;
    if ([400, 401, 403, 404, 422].includes(status)) return KINDS.HARD_ERROR;

    const h = headerMap(req.headers);
    const { text, type } = bodyInfo(req.body);

    const rejected = ["5h", "7d", "7d_oi"].some(
        (w) => h[`anthropic-ratelimit-unified-${w}-status`] === "rejected",
    );
    const codexSpent = Object.entries(h).some(([k, v]) =>
        k.startsWith("x-codex-") && /used|utilization/.test(k) && Number.parseFloat(v) >= 100);
    const quotaBody = /quota|usage limit|credit balance|insufficient_quota|out of credits|exceeded your current/.test(text);
    if (rejected || codexSpent || type === "insufficient_quota" || quotaBody) return KINDS.QUOTA_EXHAUSTED;

    // Kota değil ama tekrar denemek boşuna: açık no-retry ya da istek/model hatası.
    if ((h["x-should-retry"] || "").trim().toLowerCase() === "false") return KINDS.HARD_ERROR;
    if (["invalid_request_error", "authentication_error", "permission_error", "not_found_error"].includes(type)) {
        return KINDS.HARD_ERROR;
    }

    const hasRetryAfter = h["retry-after"] != null;
    const hasRateHeaders = Object.keys(h).some((k) => k.startsWith("anthropic-ratelimit-") || k.startsWith("x-codex-"));
    const rateBody = type === "rate_limit_error" || /rate.?limit|too many requests|slow down/.test(text);
    if (hasRetryAfter || hasRateHeaders || rateBody) return KINDS.RATE_LIMIT;

    // Başlıksız 429: istek kapsamlı olabilir; tek güvenli deneme (2 sn) yapılır.
    return KINDS.RETRYABLE;
}

// Deterministik jitter: aynı seed+deneme aynı değeri verir. seed yoksa Math.random.
function seededUnit(seed, step) {
    let x = ((Number(seed) >>> 0) ^ Math.imul(step + 1, 0x9e3779b1)) >>> 0;
    x = Math.imul(x ^ (x >>> 15), 0x85ebca6b) >>> 0;
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
    x = (x ^ (x >>> 16)) >>> 0;
    return x / 4294967296;
}

// Üstel geri çekilme + jitter. `attempt` 0'dan başlar; 16'nın üstü tavana oturur.
export function stormRamp(attempt, opts = {}) {
    const { seed = null, baseMs = RAMP_BASE_MS, factor = RAMP_FACTOR, maxMs = RAMP_MAX_MS, jitter = RAMP_JITTER } = opts;
    const n = Number(attempt);
    const step = Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 16) : 0;
    const base = numberOr(baseMs, RAMP_BASE_MS);
    const growth = numberOr(factor, RAMP_FACTOR) > 1 ? numberOr(factor, RAMP_FACTOR) : RAMP_FACTOR;
    const cap = numberOr(maxMs, RAMP_MAX_MS);
    const raw = Math.min(cap > 0 ? cap : RAMP_MAX_MS, base * growth ** step);
    const j = Math.min(1, Math.max(0, numberOr(jitter, RAMP_JITTER)));
    if (j === 0) return Math.max(1, Math.round(raw));
    const unit = seed == null ? Math.random() : seededUnit(seed, step);
    return Math.max(1, Math.round(raw * (1 - j + 2 * j * unit)));
}

// --- durum dosyası ---

export function loadState(root) {
    return normalizeState(readJson(stateFile(root), null));
}

// Atomik yazma; kilit tek yazıcıyı değil, oku-değiştir-yaz yarışını korur.
export function saveState(root, state) {
    const file = stateFile(root);
    const next = normalizeState(state);
    withFileLock(file, () => writeJson(file, next));
    return next;
}

// Oku-değiştir-yaz: `fn(state)` yeni durumu (ya da aynı nesneyi) döndürür.
export function updateState(root, fn) {
    const file = stateFile(root);
    return withFileLock(file, () => {
        const current = normalizeState(readJson(file, null));
        const proposed = typeof fn === "function" ? fn(current) : current;
        const next = normalizeState(proposed || current);
        next.updatedAt = new Date().toISOString();
        writeJson(file, next);
        return next;
    });
}
