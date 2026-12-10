// Receipt HMAC signing (MOTOR v2 A1, split from verify.js for the 1000-line architecture brake).
// Re-exported from verify.js; behavior identical.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { home } from "../lib/util.js";

// --- Receipt HMAC (MOTOR v2 B1/A1): receipts are signed with a machine-local HMAC-SHA256 key so a
// hand-edited or hand-written receipt cannot pass. Key resolution, in order:
//   1. opts.receiptKey (Buffer/Uint8Array/hex-or-text string) — programmatic/test use.
//   2. opts.receiptKeyPath or env CV_RECEIPT_KEY_PATH — explicit key file (e.g. a temp dir in tests).
//   3. <state home>/receipt-hmac.key, created on first use (32 random bytes, hex, mode 0600 best effort).
// The state home mirrors core/autonomy/share.js stateHome (CV_STATE_HOME, else ~/.claudevolution): one
// machine-wide key for every project, never inside a repo (so it is never committed), and already
// sandbox-redirected by tests/harness.js. A raw secret env var is deliberately not supported: child
// build/test processes inherit the environment, a key file does not leak that way.
// Threat model: this stops fabricated/edited receipt JSON; a process running as the same OS user that
// reads the key can still forge — HMAC here is tamper evidence, not a sandbox boundary.
export const RECEIPT_KEY_FILE = "receipt-hmac.key";
const receiptStateHome = () => process.env.CV_STATE_HOME || path.join(home(), ".claudevolution");
export function receiptKeyPath(opts = {}) {
    return opts.receiptKeyPath || process.env.CV_RECEIPT_KEY_PATH || path.join(receiptStateHome(), RECEIPT_KEY_FILE);
}
function keyBytesFromText(text) {
    const t = String(text || "").trim();
    if (!t) return null;
    if (/^[0-9a-fA-F]+$/.test(t) && t.length >= 32 && t.length % 2 === 0) return Buffer.from(t, "hex");
    const b = Buffer.from(t, "utf8");
    return b.length >= 16 ? b : null;
}
export function loadReceiptKey(opts = {}) {
    try {
        if (opts.receiptKey !== undefined && opts.receiptKey !== null) {
            if (Buffer.isBuffer(opts.receiptKey) || opts.receiptKey instanceof Uint8Array) return opts.receiptKey.length >= 16 ? Buffer.from(opts.receiptKey) : null;
            return keyBytesFromText(opts.receiptKey);
        }
        const p = receiptKeyPath(opts);
        try { return keyBytesFromText(fs.readFileSync(p, "utf8")); }
        catch (_) { /* create below */ }
        const generated = crypto.randomBytes(32);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        try {
            fs.writeFileSync(p, generated.toString("hex") + "\n", { encoding: "utf8", mode: 0o600, flag: "wx" });
            return generated;
        } catch (e) {
            if (e && e.code === "EEXIST") return keyBytesFromText(fs.readFileSync(p, "utf8"));
            throw e;
        }
    } catch (_) { return null; }
}
function canonicalValue(v) {
    if (Array.isArray(v)) return v.map(canonicalValue);
    if (v && typeof v === "object") {
        const out = {};
        for (const k of Object.keys(v).sort()) { if (v[k] !== undefined) out[k] = canonicalValue(v[k]); }
        return out;
    }
    return v;
}
// Canonical payload: every receipt field except `hmac` itself, keys sorted at every depth, so any
// edited field (treeSha, buildOk, testsBy, ...) changes the signature and is rejected.
export function receiptPayloadString(receipt) {
    const { hmac, ...rest } = receipt || {};
    return "cv-receipt-hmac-v1\n" + JSON.stringify(canonicalValue(rest));
}
export function signReceipt(receipt, key) {
    if (!key) return null;
    return crypto.createHmac("sha256", key).update(receiptPayloadString(receipt), "utf8").digest("hex");
}
// "ok" | "missing" (legacy/agent-written, no hmac) | "invalid" (tampered or wrong key) | "no-key"
export function verifyReceiptSignature(receipt, key) {
    const sig = receipt && typeof receipt.hmac === "string" ? receipt.hmac.trim().toLowerCase() : "";
    if (!sig) return "missing";
    if (!key) return "no-key";
    const a = Buffer.from(sig, "utf8"), b = Buffer.from(signReceipt(receipt, key), "utf8");
    if (a.length !== b.length) return "invalid";
    return crypto.timingSafeEqual(a, b) ? "ok" : "invalid";
}
