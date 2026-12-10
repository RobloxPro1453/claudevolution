// Failure classification + retry/backoff helpers (split from agent.js for the 1000-line brake).
// Re-exported from agent.js (backoffDelay/classifyFailure/retryAfterMs); behavior identical.
import { KINDS as FLEET_KINDS, classify429 } from "../fleet/quota-pool.js";

export function backoffDelay(attempt, baseMs = 1500, maxMs = 60000, rand = Math.random) {
    const exp = Math.min(maxMs, Math.max(0, baseMs) * Math.pow(2, Math.max(0, attempt)));
    const jitter = Math.floor(exp * 0.25 * Math.max(0, Math.min(1, Number(rand()) || 0)));
    return Math.min(maxMs, exp + jitter);
}

const isUnavailableMsg = (status, text) => status === 404 || /model.*not[ _-]?found|does not exist|unavailable|not available/i.test(String(text || ""));

// Why a call failed, from the status and the provider's error code, never from display words alone
// (craft-anything ai/src/failure.rs + OMK specs/090-quota-no-retry, MIT/Apache-2.0):
//   billing  402 / insufficient balance or quota: waiting cannot help -> next rung at once, no wait
//   auth     401 / 403 / invalid key: this key will not work -> next rung at once
//   rate     429: wait (Retry-After if given, at most 60 s) and retry
//   transient 408 / 5xx / network: wait with backoff and retry
//   unavailable model or service -> next rung at once;  config  other 4xx: the request itself is wrong
export function classifyFailure(status, text = "") {
    const t = String(text || "");
    if (status === 402 || /insufficient[ _-]?(?:balance|quota|funds|credit)|billing|quota[ _-]?exceeded|payment required/i.test(t)) return "billing";
    if (status === 401 || status === 403 || /invalid[ _-]?api[ _-]?key|authentication|unauthori[sz]ed|permission[ _-]?denied/i.test(t)) return "auth";
    if (isUnavailableMsg(status, t)) return "unavailable";
    if (status === 429) return "rate";
    if (status === 408 || status >= 500 || !status) return "transient";
    return "config";
}
// A provider's wait hint (Retry-After header or "retry after N s" in the text), bounded to 60 s.
export function retryAfterMs(headerValue, text = "") {
    let s = null;
    const h = String(headerValue ?? "").trim();
    if (/^\d+(\.\d+)?$/.test(h)) s = Number(h);
    else if (h) { const at = Date.parse(h); if (Number.isFinite(at)) s = (at - Date.now()) / 1000; }
    if (s === null) {
        const m = String(text || "").match(/(?:retry[- ]after(?:-ms)?|try again in)\s*:?\s*(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec|seconds?|m|min|minutes?)?/i);
        if (m) s = Number(m[1]) * (/^ms|^milli/i.test(m[2] || "") || /retry-after-ms/i.test(m[0]) ? 0.001 : /^m/i.test(m[2] || "") ? 60 : 1);
    }
    if (s === null || !Number.isFinite(s) || s < 0) return null;
    return Math.min(60000, Math.round(s * 1000));
}

// Response headers as a plain map for the fleet 429 classifier: a real Headers
// (entries) or a plain object passes through; a get()-only header set is probed
// for the names the fleet classifier reads (quota rejection, codex use, no-retry).
export function responseHeaders(res) {
    const h = res && res.headers;
    if (!h) return {};
    const out = {};
    if (typeof h.entries === "function" && typeof h.get === "function") {
        try { for (const [k, v] of h.entries()) out[String(k).toLowerCase()] = String(v); } catch (_) { /* fall through */ }
        if (Object.keys(out).length) return out;
    }
    if (typeof h === "object") for (const [k, v] of Object.entries(h)) if (typeof v !== "function") out[String(k).toLowerCase()] = String(v);
    if (typeof h.get === "function") {
        for (const name of ["retry-after", "x-should-retry", "anthropic-ratelimit-unified-5h-status", "anthropic-ratelimit-unified-7d-status", "anthropic-ratelimit-unified-7d_oi-status", "anthropic-ratelimit-requests-remaining", "x-codex-primary-used-percent", "x-codex-secondary-used-percent"]) {
            if (name in out) continue;
            try { const v = h.get(name); if (v != null) out[name] = String(v); } catch (_) { /* ignore */ }
        }
    }
    return out;
}
