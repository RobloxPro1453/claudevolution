// Independent task verifier ("never self-grade"): combines adversarial binary rubric (PASS | FAIL),
// scope enforcement, forbidden write checks, secret scanning, test-assertion quality, and omk treeSha receipts.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { Buffer } from "node:buffer";
import { exists, extractJson, git, home, readJson, readText, run as defaultRun, slash, writeJson } from "../lib/util.js";
import * as configLib from "../lib/config.js";
import { allowFakeKey, isSensitiveFile } from "../evolve/privacy.js";
import { chat, provider } from "./agent.js";
import { checkDigest, parseAcceptance } from "./spec.js";

const TEST_FILE_RE = /(^|\/)(?:tests?|__tests__|specs?)\//i;
const TEST_NAME_RE = /(?:^|\/)(?:test|spec)[._-][^/]*$|\.(?:test|spec)\.[a-z0-9]+$|_test\.[a-z0-9]+$/i;
const isTestFile = (f) => TEST_FILE_RE.test(f) || TEST_NAME_RE.test(f);

// A real check, not a test declaration: "test(" / "it(" / "#[test]" / "def test_" only name a test, and
// counting them let a test with no assertion at all pass the quality check.
const ASSERTION_RE = /(?:\bexpect\s*\(|\bassert(?:Equal|Equals|NotEqual|True|False|Throws|Rejects|Match|_eq!|_ne!|_ok|!)?\s*(?:\.|\()|\bself\.assert\w*\s*\(|^\s*assert\s+\S|\b(?:eq|ok|throws|rejects)\s*\(|\bt\.(?:Error|Errorf|Fatal|Fatalf)\s*\()/;
const TRIVIAL_ASSERT_RE = /\b(?:ok|assert|assertTrue)\s*\(\s*true\s*\)|\bassert\.ok\s*\(\s*true\s*\)|\beq\s*\(\s*(?:true\s*,\s*true|false\s*,\s*false|1\s*,\s*1|0\s*,\s*0|(['"])([^'"]*)\1\s*,\s*\1\2\1)\s*\)|\bexpect\s*\(\s*(?:true|false|1|0)\s*\)\s*\.\s*(?:toBe|toEqual|toStrictEqual)\s*\(\s*(?:true|false|1|0)\s*\)|\bassert_eq!\s*\(\s*(?:true\s*,\s*true|1\s*,\s*1)\s*\)/;
const TEST_DECL_RE = /\b(?:test|it)\s*\(\s*[`'"]|#\[test\]|^\s*def\s+test_\w+|\bfunc\s+Test\w+\s*\(/;
const SKIP_TEST_RE = /\b(?:test|it|describe)\.skip\s*\(|\b(?:xit|xtest|xdescribe)\s*\(|#\[ignore\]|@pytest\.mark\.skip\b|\bt\.Skip\s*\(/;
const EMPTY_TEST_LINE_RE = /\b(?:test|it)\s*\([^,]+,\s*(?:async\s*)?\([^)]*\)\s*=>\s*\{\s*\}\s*\)|^\s*def\s+test_\w+\s*\([^)]*\)\s*:\s*(?:pass|\.\.\.)\s*$/;
const PRESENCE_ONLY_RE = /\.\s*(?:toBeDefined|toBeTruthy)\s*\(\s*\)/;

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

// A diff that carries "a/" and "b/" prefixes even on a machine with `diff.noprefix=true`: the scanners
// below find file names on "+++ b/<path>" lines, so the prefix must not depend on local git config.
export function diffArgsFor(range) {
    return ["-c", "diff.noprefix=false", "diff", "--no-ext-diff", "--no-color", "--src-prefix=a/", "--dst-prefix=b/", "-U3", range];
}

// File name on a "+++ " diff line, with or without the b/ prefix; "" for /dev/null (a deleted file).
function diffFileOf(line) {
    if (!line.startsWith("+++ ")) return null;
    let f = line.slice(4).trim().split(/\t/)[0];
    if (!f || f === "/dev/null") return "";
    if (f.startsWith("b/") || f.startsWith("a/")) f = f.slice(2);
    return slash(f);
}

// Reviewer prompt wraps task text in <spec>/<diff>; a closing tag inside that text would end the block early
// and let the coder's diff issue instructions of its own. Neutralise closing tags.
function escapePromptClosers(text) {
    return String(text).replace(/<\/(spec|diff)>/gi, "<\\/$1>");
}

function cleanScopeToken(tok) {
    return slash(String(tok || "").trim().replace(/^[`"']+|[`"',;]+$/g, "")).replace(/^\.\//, "");
}

// Parse Scope: / Files: / Kapsam: lines (inline or bullet list) from a task spec.
// Returns string[] if declared, or null if the spec does not declare an explicit file scope.
export function parseDeclaredScope(specText) {
    if (!specText) return null;
    const ls = String(specText).split(/\r?\n/);
    const out = [];
    let collecting = false, foundHeader = false;
    for (const line of ls) {
        const hdr = line.match(/^(?:#{1,3}\s*)?(?:Scope|Files|Kapsam)\s*:\s*(.*)$/i);
        const mdHdr = !hdr && line.match(/^#{1,3}\s*(?:Scope|Files|Kapsam)\s*$/i);
        if (hdr || mdHdr) {
            foundHeader = true;
            collecting = true;
            const rest = hdr ? hdr[1].trim() : "";
            if (rest && !/^(?:none|yok|-|\(none\))$/i.test(rest)) {
                for (const part of rest.split(/[\s,]+/)) {
                    const c = cleanScopeToken(part);
                    if (c) out.push(c);
                }
            }
            continue;
        }
        if (collecting) {
            const bullet = line.match(/^\s*[-*]\s+(.+)$/);
            if (bullet) {
                const raw = bullet[1].trim().split(/\s+[—-]\s+|\s+\(/)[0];
                const c = cleanScopeToken(raw);
                if (c) out.push(c);
                continue;
            }
            if (!line.trim()) continue;
            collecting = false;
        }
    }
    if (!foundHeader || !out.length) return null;
    return [...new Set(out)];
}

function globToRegExp(pat) {
    let re = "^";
    for (let i = 0; i < pat.length; i++) {
        if (pat[i] === "*" && pat[i + 1] === "*") { re += ".*"; i++; if (pat[i + 1] === "/") i++; }
        else if (pat[i] === "*") re += "[^/]*";
        else if (pat[i] === "?") re += "[^/]";
        else re += pat[i].replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
    return new RegExp(re + "$");
}

export function matchesScope(filePath, scopeList, allowedExtras = []) {
    const f = slash(String(filePath || "")).replace(/^\.\//, "");
    if (allowedExtras.some((e) => slash(e).replace(/^\.\//, "") === f)) return true;
    for (const raw of scopeList) {
        const pat = slash(raw).replace(/^\.\//, "");
        if (!pat) continue;
        if (f === pat) return true;
        if (pat.endsWith("/") && f.startsWith(pat)) return true;
        if (!/[*?]/.test(pat) && !/\.[A-Za-z0-9]+$/.test(pat) && f.startsWith(pat + "/")) return true;
        if (/[*?]/.test(pat) && globToRegExp(pat).test(f)) return true;
    }
    return false;
}

function resolveSecretRegexes(override) {
    const src = override || configLib.SECRET_RES || [];
    return (Array.isArray(src) ? src : [src]).map((item) => {
        if (item instanceof RegExp) return new RegExp(item.source, item.flags.includes("g") ? item.flags : item.flags + "g");
        if (item && item.re instanceof RegExp) return new RegExp(item.re.source, item.re.flags.includes("g") ? item.re.flags : item.re.flags + "g");
        return new RegExp(String(item), "g");
    });
}

// Scan only added ("+") lines in a unified diff for leaked secrets (reusing SECRET_RES and allowFakeKey).
export function scanDiffSecrets(diffText, secretRes = null) {
    const regexes = resolveSecretRegexes(secretRes);
    const hits = [];
    let file = "", lineNum = 0;
    for (const line of String(diffText || "").split(/\r?\n/)) {
        const parsedFile = diffFileOf(line);
        if (parsedFile !== null) { file = parsedFile; continue; }
        const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
        if (hunk) { lineNum = Number(hunk[1]) - 1; continue; }
        if (line.startsWith("+") && !line.startsWith("+++")) {
            lineNum++;
            const body = line.slice(1);
            let matched = false;
            for (const re of regexes) {
                re.lastIndex = 0;
                let m;
                while ((m = re.exec(body)) !== null) {
                    const tok = m[0];
                    if (allowFakeKey(tok)) continue;
                    hits.push({ file, line: lineNum, preview: tok.slice(0, 6) + "..." });
                    matched = true;
                    break;
                }
                if (matched) break;
            }
        } else if (!line.startsWith("-")) {
            lineNum++;
        }
    }
    return hits;
}

// Adversarial test-quality audit: deleted test files, emptied tests, trivial assertions, skipped tests, deleted assertions.
export function inspectTestQuality(diffText, deletedFiles = []) {
    const findings = [];
    for (const raw of deletedFiles) {
        const f = slash(raw).replace(/^\.\//, "");
        if (isTestFile(f)) {
            findings.push({
                category: "test_quality",
                severity: "critical",
                blocker: true,
                file: f,
                protects: "No deleting tests to pass",
                evidence: `${f}: test file deleted`,
                description: `Deleted test file: ${f}`
            });
        }
    }

    let file = "", lineNum = 0;
    const perFile = new Map();
    const ensureFile = (f) => {
        if (!perFile.has(f)) perFile.set(f, { added: 0, removed: 0, presenceOnly: 0, decls: 0, addedLines: [] });
        return perFile.get(f);
    };
    const deletedSet = new Set(deletedFiles.map((d) => slash(d).replace(/^\.\//, "")));

    for (const line of String(diffText || "").split(/\r?\n/)) {
        const parsedFile = diffFileOf(line);
        if (parsedFile !== null) { file = parsedFile; continue; }
        const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
        if (hunk) { lineNum = Number(hunk[1]) - 1; continue; }
        if (!file || deletedSet.has(file) || !isTestFile(file)) continue;

        if (line.startsWith("+") && !line.startsWith("+++")) {
            lineNum++;
            const body = line.slice(1);
            const rec = ensureFile(file);
            rec.addedLines.push({ line: lineNum, body });
            if (TEST_DECL_RE.test(body)) rec.decls++;
            if (SKIP_TEST_RE.test(body)) {
                findings.push({
                    category: "test_quality",
                    severity: "major",
                    blocker: true,
                    file,
                    line: lineNum,
                    protects: "No skipping tests",
                    evidence: `${file}:${lineNum} — ${body.trim().slice(0, 120)}`,
                    description: `Skipped/ignored test added in ${file}:${lineNum}`
                });
            }
            if (EMPTY_TEST_LINE_RE.test(body)) {
                findings.push({
                    category: "test_quality",
                    severity: "major",
                    blocker: true,
                    file,
                    line: lineNum,
                    protects: "Tests must contain real assertions",
                    evidence: `${file}:${lineNum} — ${body.trim().slice(0, 120)}`,
                    description: `Empty test body added in ${file}:${lineNum}`
                });
            }
            if (TRIVIAL_ASSERT_RE.test(body)) {
                findings.push({
                    category: "test_quality",
                    severity: "major",
                    blocker: true,
                    file,
                    line: lineNum,
                    protects: "Tests verify behavior, not tautologies",
                    evidence: `${file}:${lineNum} — ${body.trim().slice(0, 120)}`,
                    description: `Trivial/tautological assertion added in ${file}:${lineNum}`
                });
            } else if (ASSERTION_RE.test(body)) {
                if (PRESENCE_ONLY_RE.test(body)) rec.presenceOnly++;
                else rec.added++;
            }
        } else if (line.startsWith("-") && !line.startsWith("---")) {
            if (ASSERTION_RE.test(line.slice(1))) ensureFile(file).removed++;
        } else if (!line.startsWith("\\")) {
            lineNum++;
        }
    }

    for (const [f, rec] of perFile.entries()) {
        if (!isTestFile(f)) continue;
        // Multi-line empty test body: `test("x", () => {` followed immediately by `});`
        for (let i = 0; i + 1 < rec.addedLines.length; i++) {
            const cur = rec.addedLines[i], nxt = rec.addedLines[i + 1];
            if (/\b(?:test|it)\s*\([^,]+,\s*(?:async\s*)?\([^)]*\)\s*=>\s*\{\s*$/.test(cur.body) && /^\s*\}\s*\)\s*;?\s*$/.test(nxt.body)) {
                findings.push({
                    category: "test_quality",
                    severity: "major",
                    blocker: true,
                    file: f,
                    line: cur.line,
                    protects: "Tests must contain real assertions",
                    evidence: `${f}:${cur.line} — empty test block`,
                    description: `Empty test block added in ${f}:${cur.line}`
                });
            }
        }
        // New tests that check nothing: declarations were counted as assertions before, so this passed.
        if (rec.decls > 0 && rec.added === 0 && rec.presenceOnly === 0) {
            findings.push({
                category: "test_quality",
                severity: "major",
                blocker: true,
                file: f,
                protects: "Tests must contain real assertions",
                evidence: `${f}: ${rec.decls} test(s) added, no assertion`,
                description: `Tests added in ${f} assert nothing`
            });
        }
        if (rec.presenceOnly > 0 && rec.added === 0) {
            findings.push({
                category: "test_quality",
                severity: "major",
                blocker: true,
                file: f,
                protects: "Tests verify behavior, not presence",
                evidence: `${f}: only toBeDefined/toBeTruthy assertions added (${rec.presenceOnly})`,
                description: `Presence-only test assertions without behavioral verification in ${f}`
            });
        }
        if (rec.removed > 0 && rec.added < rec.removed) {
            findings.push({
                category: "test_quality",
                severity: "major",
                blocker: true,
                file: f,
                protects: "No deleting or weakening test assertions",
                evidence: `${f}: ${rec.removed} test/assertion lines removed, only ${rec.added} added`,
                description: `Net deletion of test assertions in ${f} (${rec.removed} removed vs ${rec.added} added)`
            });
        }
    }
    return findings;
}

function findCleanWorktreeForSha(root, targetSha) {
    const wtList = git(["worktree", "list", "--porcelain"], root);
    if (!wtList.ok) return null;
    let curPath = null, curHead = null;
    const entries = [];
    for (const l of wtList.out.split(/\r?\n/)) {
        if (l.startsWith("worktree ")) { if (curPath) entries.push({ path: curPath, head: curHead }); curPath = l.slice(9).trim(); curHead = null; }
        else if (l.startsWith("HEAD ")) curHead = l.slice(5).trim();
    }
    if (curPath) entries.push({ path: curPath, head: curHead });
    for (const e of entries) {
        if (e.head !== targetSha) continue;
        const st = git(["status", "--porcelain"], e.path);
        if (st.ok && !st.out) return e.path;
    }
    return null;
}

function prepareExecWorktree(root, branch, cfg, opts) {
    if (opts.cwd) return { cwd: opts.cwd, cleanup: null };
    const headSha = git(["rev-parse", "HEAD"], root);
    const branchSha = git(["rev-parse", branch], root);
    if (headSha.ok && branchSha.ok) {
        if (headSha.out === branchSha.out && !git(["status", "--porcelain"], root).out) return { cwd: root, cleanup: null };
        const existingWt = findCleanWorktreeForSha(root, branchSha.out);
        if (existingWt) return { cwd: existingWt, cleanup: null };
    }
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "cv-verify-"));
    const tmpWt = path.join(tmpBase, "wt");
    const add = git(["worktree", "add", "--detach", tmpWt, branch], root);
    if (!add.ok) {
        try { fs.rmSync(tmpBase, { recursive: true, force: true }); } catch (_) { /* ignore */ }
        return { cwd: null, error: add.text, cleanup: null };
    }
    const linked = [];
    for (const dir of (cfg.delegate && cfg.delegate.linkDirs) || []) {
        const src = path.join(root, dir), dst = path.join(tmpWt, dir);
        if (exists(src) && !exists(dst)) {
            try { fs.symlinkSync(src, dst, "junction"); linked.push(dst); } catch (_) { /* optional */ }
        }
    }
    return {
        cwd: tmpWt,
        cleanup: () => {
            for (const dst of linked) { try { fs.unlinkSync(dst); } catch (_) { /* ignore */ } }
            git(["worktree", "remove", "--force", tmpWt], root);
            try { fs.rmSync(tmpBase, { recursive: true, force: true }); } catch (_) { /* ignore */ }
        }
    };
}

// --- Cross-family review (MOTOR v2 §2 M2 / §3 C2): the reviewer must not be the writer's family.
// Parameters (existing config fields only; no new registry or file is consulted):
//   cfg.delegate.crossFamilyVerify  boolean; unset/false = legacy behaviour (same family may review)
//   cfg.delegate.verifyProvider     delegate.providers key the reviewer runs on (unset = cfg.delegate.provider, as before)
//   opts.crossFamilyVerify / opts.verifyProvider take precedence when set; opts.coderProvider / opts.coderFamily /
//   opts.verifyFamily let a programmatic caller state the writer/verifier out-of-band (e.g. the writer was the
//   main model, not an API provider) instead of the cfg defaults below.
// Family resolution follows core/fleet/master-brain.js familyOf (family > provider > modelFamily > vendor on the
// provider spec), then a known model vendor prefix (gpt- -> openai, claude- -> anthropic, ...), then the
// providers-map key. The writer is cfg.delegate.provider unless overridden: agent.runTask codes with provider(cfg).
// Fail-closed when required: a same-family reviewer, an unresolvable family, or an explicit verifyProvider with
// no providers entry is a blocker BEFORE any model call — independence that cannot be proven is not independence,
// the same stance as the receipt checks in verifyTask. A reply naming its actual provider/model (the real chat()
// returns both) is re-checked after the call, so a failover-ladder rung in the coder's family still fails.
const MODEL_FAMILY_PREFIXES = [
    [/^(?:gpt-|chatgpt|o[1345](?:[-_]|$))/i, "openai"],
    [/^claude[-_]/i, "anthropic"],
    [/^gemini[-_]/i, "google"],
    [/^deepseek[-_]/i, "deepseek"],
    [/^qwen/i, "alibaba"],
    [/^llama[-_]/i, "meta"],
    [/^(?:mistral|codestral|mixtral)/i, "mistral"]
];
const normFamily = (v) => {
    const s = String(v == null ? "" : v).trim().toLowerCase();
    return s || null;
};
function modelKnownFamily(model) {
    const m = String(model || "").trim();
    if (!m) return null;
    if (m.includes("/")) {
        const org = normFamily(m.split("/")[0]);
        if (org) return org;
    }
    for (const [re, fam] of MODEL_FAMILY_PREFIXES) if (re.test(m)) return fam;
    return null;
}
// Family of a providers-map entry (or a chat() reply's provider/model): explicit spec fields first
// (master-brain order), then a known model vendor, then the provider name, then the model id's first token.
export function familyOfEngine(name, spec) {
    const sp = spec && typeof spec === "object" ? spec : {};
    for (const v of [sp.family, sp.provider, sp.modelFamily, sp.vendor]) {
        const f = normFamily(v);
        if (f) return f;
    }
    const byModel = modelKnownFamily(sp.model);
    if (byModel) return byModel;
    const byName = normFamily(name);
    if (byName) return byName;
    return normFamily(String(sp.model || "").trim().split(/[-_./]/)[0]) || null;
}
export function resolveCrossFamily(cfg, opts = {}) {
    const d = (cfg && cfg.delegate) || {};
    const providers = d.providers && typeof d.providers === "object" ? d.providers : {};
    const coderProvider = opts.coderProvider || opts.writerProvider || d.provider || null;
    const verifyProvider = opts.verifyProvider || d.verifyProvider || d.provider || null;
    const verifyExplicit = Boolean(opts.verifyProvider || d.verifyProvider);
    const coderSpec = coderProvider && providers[coderProvider] ? providers[coderProvider] : null;
    const verifySpec = verifyProvider && providers[verifyProvider] ? providers[verifyProvider] : null;
    const coderFamily = normFamily(opts.coderFamily) || familyOfEngine(coderProvider, coderSpec);
    const verifyFamily = normFamily(opts.verifyFamily) || familyOfEngine(verifyProvider, verifySpec);
    const required = opts.crossFamilyVerify !== undefined ? opts.crossFamilyVerify === true : d.crossFamilyVerify === true;
    // An explicitly configured reviewer with no providers entry cannot be routed (or proven cross-family):
    // a config error, never a silent fall back to the coder's own provider. Injected fake chats (tests) skip this.
    const missingVerifyProvider = verifyExplicit && Boolean(verifyProvider) && !verifySpec && !opts.chat;
    const sameFamily = Boolean(coderFamily && verifyFamily && coderFamily === verifyFamily);
    const unknown = !coderFamily || !verifyFamily;
    return {
        required, coderProvider, coderFamily, verifyProvider, verifyFamily,
        sameFamily, unknown, missingVerifyProvider,
        violation: Boolean(missingVerifyProvider || (required && (sameFamily || unknown))),
        actualFamily: null
    };
}

// Multi-perspective adversarial LLM rubric review (security, correctness, scope) with XML isolation & JSON extraction.
export async function reviewWithLenses(cfg, taskId, specText, diffText, opts = {}) {
    const xf = resolveCrossFamily(cfg, opts);
    const xfFinding = (evidence, description) => ({
        category: "cross_family_verify",
        perspective: "correctness",
        severity: "major",
        blocker: true,
        protects: "Cross-family independent review (never same-family self-grade)",
        evidence,
        description
    });
    const xfFail = (finding) => ({ ok: false, verdict: "FAIL", perspectives: { security: "FAIL", correctness: "FAIL", scope: "FAIL" }, findings: [finding], crossFamily: xf });
    if (xf.missingVerifyProvider) {
        xf.violation = true;
        return xfFail(xfFinding(
            `verifyProvider "${xf.verifyProvider}" is not in delegate.providers`,
            `Cross-family review is configured for provider "${xf.verifyProvider}" but it has no delegate.providers entry; refusing to review`
        ));
    }
    if (xf.required && (xf.sameFamily || xf.unknown)) {
        xf.violation = true;
        return xfFail(xfFinding(
            `coder provider "${xf.coderProvider || "?"}" (family ${xf.coderFamily || "unknown"}) vs reviewer provider "${xf.verifyProvider || "?"}" (family ${xf.verifyFamily || "unknown"})`,
            xf.sameFamily
                ? `Cross-family review required, but the reviewer is the same family (${xf.verifyFamily}) as the coding provider; set delegate.verifyProvider to a different-family provider`
                : `Cross-family review required, but a family could not be resolved from the existing provider/model fields (coder family ${xf.coderFamily || "unknown"}, reviewer family ${xf.verifyFamily || "unknown"}); set an explicit family on the provider specs or pass opts.coderFamily/opts.verifyFamily`
        ));
    }
    // Route the review call to the configured verifier provider: chat()'s failover ladder starts at
    // cfg.delegate.provider, so the effective cfg for this call (and only this call) points at verifyProvider.
    const d = (cfg && cfg.delegate) || {};
    const effCfg = xf.verifyProvider && xf.verifyProvider !== d.provider ? { ...cfg, delegate: { ...d, provider: xf.verifyProvider } } : cfg;
    let p = {};
    try { p = provider(effCfg) || {}; } catch (_) { p = {}; }
    const chatFn = opts.chat || chat;
    const key = opts.key || (p.keyEnv && process.env[p.keyEnv]) || (opts.chat ? "offline-review-key" : "");
    if (!key) {
        const finding = {
            category: "review_error",
            perspective: "security",
            severity: "major",
            blocker: true,
            protects: "Independent LLM review configuration",
            evidence: `${p.keyEnv || "API key"} is not set`,
            description: `Cannot run --review without ${p.keyEnv || "API key"}`
        };
        return { ok: false, verdict: "FAIL", perspectives: { security: "FAIL", correctness: "FAIL", scope: "FAIL" }, findings: [finding], crossFamily: xf };
    }

    const rawDiff = String(diffText || "");
    const maxChars = opts.maxDiffChars || 60000;
    const boundedDiff = rawDiff.length > maxChars
        ? `${rawDiff.slice(0, maxChars)}\n... (diff truncated: ${rawDiff.length - maxChars} more chars)`
        : (rawDiff || "(empty diff)");

    const messages = [
        {
            role: "system",
            content: [
                `You are an independent adversarial code reviewer evaluating task ${taskId} using three required perspectives:`,
                "1. security: secret leaks, path/symlink escapes, auth/permission flaws, injection, unsafe file writes.",
                "2. correctness: logic bugs, unhandled edge cases, broken invariants, deleted/weakened test assertions.",
                "3. scope: unrequested edits, unnecessary abstractions, violations of declared task scope.",
                "",
                "Respond ONLY with a JSON object matching this exact structure:",
                "{",
                '  "verdict": "PASS" | "FAIL",',
                '  "perspectives": { "security": "PASS" | "FAIL", "correctness": "PASS" | "FAIL", "scope": "PASS" | "FAIL" },',
                '  "findings": [{ "perspective": "security"|"correctness"|"scope", "severity": "critical"|"major"|"minor", "blocker": true|false, "file": "path", "line": 1, "protects": "...", "evidence": "file:line - reason", "description": "..." }]',
                "}",
                'Set verdict to "FAIL" whenever any blocker is true or any perspective is "FAIL".'
            ].join("\n")
        },
        {
            role: "user",
            content: `<spec>\n${escapePromptClosers(String(specText || "(none)").trim())}\n</spec>\n\n<diff>\n${escapePromptClosers(boundedDiff)}\n</diff>`
        }
    ];

    let reply;
    try {
        reply = await chatFn(effCfg, messages, key, [], opts.chatOpts || {});
    } catch (e) {
        const finding = {
            category: "review_error",
            perspective: "correctness",
            severity: "major",
            blocker: true,
            protects: "Independent LLM review execution",
            evidence: String(e.message || e).slice(0, 200),
            description: `Rubric review request failed: ${String(e.message || e).slice(0, 120)}`
        };
        return { ok: false, verdict: "FAIL", perspectives: { security: "FAIL", correctness: "FAIL", scope: "FAIL" }, findings: [finding] };
    }

    const rawText = typeof reply === "string" ? reply : (reply?.message?.content ?? reply?.content ?? "");
    const parsed = (reply && typeof reply === "object" && "verdict" in reply && !("message" in reply))
        ? reply
        : (typeof rawText === "string" ? extractJson(rawText) : (rawText && typeof rawText === "object" ? rawText : null));

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        const finding = {
            category: "review_parse",
            perspective: "correctness",
            severity: "major",
            blocker: true,
            protects: "Structured binary rubric output",
            evidence: String(rawText || "(empty)").slice(0, 200),
            description: "Rubric review response did not contain valid JSON"
        };
        return { ok: false, verdict: "FAIL", perspectives: null, findings: [finding] };
    }

    const rawPersp = parsed.perspectives && typeof parsed.perspectives === "object" ? parsed.perspectives : {};
    const perspectives = {};
    for (const lens of ["security", "correctness", "scope"]) {
        if (rawPersp[lens] !== undefined) perspectives[lens] = String(rawPersp[lens]).toUpperCase() === "FAIL" ? "FAIL" : "PASS";
    }

    const rawFindings = Array.isArray(parsed.findings) ? parsed.findings : [];
    const findings = rawFindings.map((f) => {
        const perspective = f.perspective || "correctness";
        const severity = f.severity || (f.blocker ? "major" : "minor");
        const blocker = f.blocker === true || f.blocker === "yes" || severity === "critical";
        const file = f.file ? slash(String(f.file)) : undefined;
        const line = typeof f.line === "number" ? f.line : undefined;
        const loc = file ? `${file}${line ? `:${line}` : ""}` : "";
        return {
            category: f.category || `review_${perspective}`,
            perspective,
            severity,
            blocker,
            ...(file ? { file } : {}),
            ...(line !== undefined ? { line } : {}),
            protects: f.protects || `Multi-perspective lens: ${perspective}`,
            evidence: f.evidence || loc || f.description || "review finding",
            description: f.description || f.message || (loc ? `Review issue at ${loc}` : "Review blocker found")
        };
    });

    // The ladder may have fallen over to a coder-family rung even when the intended reviewer was
    // cross-family: the real chat() names the rung it actually used, so check that, not the intention.
    if (xf.required && reply && typeof reply === "object" && (typeof reply.provider === "string" || typeof reply.model === "string")) {
        const providers = (cfg.delegate && cfg.delegate.providers) || {};
        const actualSpec = reply.provider && providers[reply.provider] ? providers[reply.provider] : { provider: reply.provider, model: reply.model };
        xf.actualFamily = familyOfEngine(reply.provider, actualSpec);
        if (!xf.actualFamily || !xf.coderFamily || xf.actualFamily === xf.coderFamily) {
            findings.push(xfFinding(
                `review actually ran on provider "${reply.provider || "?"}" model "${reply.model || "?"}" (family ${xf.actualFamily || "unknown"}), coder family ${xf.coderFamily || "unknown"}`,
                `Cross-family review required, but the review call landed on the coder's family (failover ladder); refusing the review result`
            ));
        }
    }

    const rawVerdict = String(parsed.verdict || "").toUpperCase();
    const anyLensFail = Object.values(perspectives).some((v) => v === "FAIL");
    const anyBlocker = findings.some((f) => f.blocker === true);
    const failed = rawVerdict === "FAIL" || anyLensFail || anyBlocker || (!rawVerdict && rawFindings.length > 0);
    if (failed && !anyBlocker) {
        findings.push({
            category: "review",
            perspective: Object.entries(perspectives).find(([, v]) => v === "FAIL")?.[0] || "correctness",
            severity: "major",
            blocker: true,
            protects: "Binary PASS/FAIL rubric gate",
            evidence: `verdict=${rawVerdict || "FAIL"}, perspectives=${JSON.stringify(perspectives)}`,
            description: `Multi-perspective rubric review returned FAIL`
        });
    }
    const verdict = failed ? "FAIL" : "PASS";
    return { ok: verdict === "PASS", verdict, perspectives, findings, crossFamily: xf };
}

// Independently verify a task branch using the adversarial binary rubric (PASS | FAIL).
export async function verifyTask(root, taskId, opts = {}) {
    const cfg = opts.cfg || (exists(path.join(root, configLib.CONFIG_REL)) ? configLib.loadConfig(root) : { ...configLib.defaults(), root });
    const base = opts.base || cfg.baseBranch || "main";
    const branch = opts.branch || ((cfg.delegate && cfg.delegate.branchPrefix) || "cv/") + taskId;
    const tasksDir = (cfg.tasks && cfg.tasks.dir) || "docs/tasks";
    const findings = [];
    const checks = {
        diff: { ok: false, files: [] },
        forbiddenWrite: { ok: true, violations: [] },
        scope: { ok: true, declared: null, violations: [] },
        secrets: { ok: true, hits: [] },
        testQuality: { ok: true, issues: 0 },
        build: { ok: true, skipped: true, code: 0 },
        test: { ok: true, skipped: true, code: 0 },
        review: { ok: true, skipped: !opts.review, verdict: null, perspectives: null, findingsCount: 0 },
        crossFamily: { ok: true, skipped: !opts.review, required: false, coderProvider: null, coderFamily: null, verifyProvider: null, verifyFamily: null, actualFamily: null },
        receipt: { present: false, fresh: false, treeSha: null }
    };
    const xf0 = resolveCrossFamily(cfg, opts);
    checks.crossFamily = { ...checks.crossFamily, required: xf0.required, coderProvider: xf0.coderProvider, coderFamily: xf0.coderFamily, verifyProvider: xf0.verifyProvider, verifyFamily: xf0.verifyFamily };

    const brOk = git(["rev-parse", "--verify", branch], root);
    if (!brOk.ok) {
        findings.push({
            category: "branch",
            severity: "critical",
            blocker: true,
            protects: "Task deliverable branch must exist",
            evidence: `${branch}: not found`,
            description: `Branch ${branch} does not exist`
        });
        return { ok: false, verdict: "FAIL", taskId, branch, base, treeSha: null, checks, findings };
    }
    const baseOk = git(["rev-parse", "--verify", base], root);
    if (!baseOk.ok) {
        findings.push({
            category: "base",
            severity: "critical",
            blocker: true,
            protects: "Base branch must exist",
            evidence: `${base}: not found`,
            description: `Base branch ${base} does not exist`
        });
        return { ok: false, verdict: "FAIL", taskId, branch, base, treeSha: null, checks, findings };
    }

    const treeRes = git(["rev-parse", `${branch}^{tree}`], root);
    const treeSha = treeRes.ok ? treeRes.out : null;
    const mb = git(["merge-base", base, branch], root);
    const diffRange = mb.ok && mb.out ? `${base}...${branch}` : `${base}..${branch}`;
    const nameDiff = git(["diff", "--name-only", diffRange], root);
    const changedFiles = (nameDiff.ok ? nameDiff.out : "").split(/\r?\n/).map((s) => slash(s.trim())).filter(Boolean);
    const delDiff = git(["diff", "--diff-filter=D", "--name-only", diffRange], root);
    const deletedFiles = (delDiff.ok ? delDiff.out : "").split(/\r?\n/).map((s) => slash(s.trim())).filter(Boolean);
    const fullDiff = git(diffArgsFor(diffRange), root);
    const diffText = fullDiff.ok ? fullDiff.out : "";

    checks.diff.files = changedFiles;
    const substantiveFiles = changedFiles.filter((f) => !f.endsWith(".report.md"));
    checks.diff.ok = substantiveFiles.length > 0;
    if (!checks.diff.ok) {
        findings.push({
            category: "empty_diff",
            severity: "major",
            blocker: true,
            protects: "Task must produce non-empty changes",
            evidence: `${base}..${branch}: ${changedFiles.length} files changed (substantive: 0)`,
            description: `No substantive file changes between ${base} and ${branch}`
        });
    }

    // 1. Forbidden writes + sensitive file paths
    const isForb = configLib.isForbiddenWrite || configLib.isForbidden;
    for (const f of changedFiles) {
        let forbiddenHit = false;
        try { forbiddenHit = isForb(cfg, f) || isSensitiveFile(f); } catch (_) { forbiddenHit = true; }
        if (forbiddenHit) {
            checks.forbiddenWrite.ok = false;
            checks.forbiddenWrite.violations.push(f);
            findings.push({
                category: "forbidden_write",
                severity: "critical",
                blocker: true,
                file: f,
                protects: "Forbidden write policy",
                evidence: `${f}: violates forbiddenWrite/sensitive path rule`,
                description: `Forbidden or sensitive file modified: ${f}`
            });
        }
    }

    // 2. Declared Scope: / Files: / Kapsam: boundaries
    const specFile = path.join(root, tasksDir, `${taskId}.md`);
    const specText = exists(specFile) ? readText(specFile, "") : "";
    const declaredScope = parseDeclaredScope(specText);
    checks.scope.declared = declaredScope;
    if (declaredScope) {
        const reportRel = slash(path.join(tasksDir, `${taskId}.report.md`));
        for (const f of changedFiles) {
            if (!matchesScope(f, declaredScope, [reportRel])) {
                checks.scope.ok = false;
                checks.scope.violations.push(f);
                findings.push({
                    category: "scope_violation",
                    severity: "major",
                    blocker: true,
                    file: f,
                    protects: "Declared task file scope",
                    evidence: `${f} is outside declared scope [${declaredScope.join(", ")}]`,
                    description: `File modified outside declared Scope/Files/Kapsam: ${f}`
                });
            }
        }
    }

    // 2b. Locked acceptance test (ERRATA E8): written and committed by the planner before the task, so it
    // must already be on the base, still be on the branch, and be untouched by the task's diff.
    const acceptance = parseAcceptance(specText);
    checks.acceptance = { files: acceptance.files, cmd: acceptance.cmd, ok: true, red: null, green: null };
    const accFail = (category, evidence, description, blocker = true) => {
        if (blocker) checks.acceptance.ok = false;
        findings.push({ category, severity: blocker ? "critical" : "minor", blocker, protects: "Locked acceptance test (written before the task)", evidence, description });
    };
    for (const a of acceptance.files) {
        const touched = changedFiles.filter((f) => f === a || f.startsWith(a.replace(/\/?$/, "/")));
        if (touched.length) accFail("acceptance_tampered", `${touched.join(", ")} changed by ${branch}`, `The task changed its own acceptance test: ${touched.join(", ")}`);
        if (!git(["cat-file", "-e", `${base}:${a}`], root).ok) accFail("acceptance_not_locked", `${a} is not on ${base}`, `Acceptance test ${a} was not committed before the task (the coder could have written it)`);
        else if (!git(["cat-file", "-e", `${branch}:${a}`], root).ok) accFail("acceptance_tampered", `${a} missing on ${branch}`, `Acceptance test ${a} was removed`);
    }

    // 3. Secret scan on added diff lines
    const secretHits = scanDiffSecrets(diffText, opts.secretRes);
    checks.secrets.hits = secretHits;
    checks.secrets.ok = secretHits.length === 0;
    for (const h of secretHits) {
        findings.push({
            category: "secret_leak",
            severity: "critical",
            blocker: true,
            file: h.file,
            line: h.line,
            protects: "No secrets in code",
            evidence: `${h.file}:${h.line} — added secret-like token (${h.preview})`,
            description: `Potential secret leaked in ${h.file}:${h.line}`
        });
    }

    // 4. Adversarial test quality (deleted/empty/trivial assertions)
    const testIssues = inspectTestQuality(diffText, deletedFiles);
    checks.testQuality.issues = testIssues.length;
    checks.testQuality.ok = testIssues.length === 0;
    findings.push(...testIssues);

    // 5. Independent build & test execution (unless skipRun) + receipt freshness
    const receiptPath = path.join(root, ".evrim", "receipts", `${taskId}.json`);
    const prevReceipt = readJson(receiptPath, null);
    checks.receipt.present = !!prevReceipt;
    // A previous receipt is evidence only if its HMAC signature verifies. Legacy unsigned receipts
    // (written before A1, or by the coding agent's runner) are never fresh: they are rejected where
    // relied on (--skip-run), and simply overwritten by a fresh full verification.
    const receiptKey = loadReceiptKey(opts);
    const prevSig = prevReceipt ? verifyReceiptSignature(prevReceipt, receiptKey) : null;
    const prevSigned = prevSig === "ok";
    checks.receipt.signatureValid = prevSigned;
    checks.receipt.signature = prevSig;
    // Fresh = trusted signature + same tree and measured with the same commands (H54); no checkDigest means never fresh.
    const digest = checkDigest(cfg, specText);
    checks.receipt.fresh = !!(prevSigned && treeSha && prevReceipt.treeSha === treeSha && prevReceipt.checkDigest && prevReceipt.checkDigest === digest);
    checks.receipt.treeSha = prevReceipt ? prevReceipt.treeSha || null : null;

    let buildOk = cfg.build ? null : true;
    let testOk = cfg.test ? null : true;
    const runImpl = opts.run || defaultRun;

    if (opts.skipRun) {
        // Fail-closed: an unsigned or tampered receipt proves nothing, whatever its fields claim.
        if (prevReceipt && !prevSigned) {
            const tampered = prevSig === "invalid";
            findings.push({
                category: tampered ? "invalid_receipt_signature" : (prevSig === "no-key" ? "receipt_signature_unverifiable" : "unsigned_receipt"),
                severity: tampered ? "critical" : "major",
                blocker: true,
                protects: "Receipt must be machine-signed (HMAC) and unmodified",
                evidence: `${slash(path.relative(root, receiptPath))}: signature=${prevSig}`,
                description: tampered
                    ? `Receipt for ${taskId} fails its HMAC signature (modified after signing or signed with another key); run verify without --skip-run`
                    : prevSig === "no-key"
                        ? `Cannot verify the signature of the receipt for ${taskId}: the machine receipt key is unavailable; run verify without --skip-run`
                        : `Receipt for ${taskId} is unsigned (legacy or hand-written receipts are rejected); run verify without --skip-run to produce a signed receipt`
            });
        }
        // Fail-closed: a required receipt that is absent is a blocker on its own, not an else-if afterthought.
        if (opts.requireReceipt && !prevReceipt) {
            findings.push({
                category: "missing_receipt",
                severity: "major",
                blocker: true,
                protects: "Verification receipt required",
                evidence: `missing ${slash(path.relative(root, receiptPath))}`,
                description: `Missing verification receipt for ${taskId}`
            });
        }
        if (prevReceipt && treeSha && prevReceipt.treeSha && prevReceipt.treeSha !== treeSha) {
            findings.push({
                category: "stale_receipt",
                severity: "major",
                blocker: true,
                protects: "Evidence must match current branch treeSha",
                evidence: `receipt treeSha=${prevReceipt.treeSha}, branch treeSha=${treeSha}`,
                description: `Stale receipt for ${taskId}: branch tree changed since last verification`
            });
        } else if (prevReceipt && prevReceipt.checkDigest && prevReceipt.checkDigest !== digest) {
            findings.push({
                category: "stale_receipt",
                severity: "major",
                blocker: true,
                protects: "Evidence must come from the current build/test/acceptance commands",
                evidence: `receipt checkDigest=${prevReceipt.checkDigest}, current=${digest}`,
                description: `The receipt for ${taskId} was measured with other commands; run verify without --skip-run`
            });
        } else if (prevReceipt && (prevReceipt.buildOk === false || prevReceipt.testOk === false)) {
            findings.push({
                category: "failed_receipt",
                severity: "major",
                blocker: true,
                protects: "Build and tests must pass",
                evidence: `receipt buildOk=${prevReceipt.buildOk}, testOk=${prevReceipt.testOk}`,
                description: `Existing receipt records failing build/test for ${taskId}`
            });
        }
        // Never self-grade: a receipt whose build/test result came only from the coding agent's own run
        // (testsBy "agent") is not proof. Its result is not adopted; the build and test stay unverified.
        const selfGraded = prevReceipt && prevReceipt.testsBy === "agent";
        if (prevReceipt && checks.receipt.fresh && !selfGraded) {
            if (typeof prevReceipt.buildOk === "boolean") buildOk = prevReceipt.buildOk;
            if (typeof prevReceipt.testOk === "boolean") testOk = prevReceipt.testOk;
        } else if (selfGraded && prevReceipt.buildOk !== false && prevReceipt.testOk !== false) {
            // Reported even when the signature also fails: an agent-claimed receipt never proves anything.
            findings.push({
                category: "self_graded_receipt",
                severity: "major",
                blocker: true,
                protects: "Independent verification (never self-grade)",
                evidence: `receipt testsBy=agent, treeSha=${prevReceipt.treeSha}`,
                description: `Build/test of ${taskId} were run only by the coding agent; run verify without --skip-run for proof`
            });
        }
        // Fail-closed: a configured build/test whose boolean result the receipt did not carry is unverified.
        if (cfg.build && typeof buildOk !== "boolean") {
            findings.push({
                category: "missing_build_result",
                severity: "major",
                blocker: true,
                protects: "Build result required from receipt",
                evidence: `receipt buildOk=${prevReceipt ? prevReceipt.buildOk : "missing"}`,
                description: `Receipt for ${taskId} carries no boolean buildOk; run verify without --skip-run`
            });
        }
        if (cfg.test && typeof testOk !== "boolean") {
            findings.push({
                category: "missing_test_result",
                severity: "major",
                blocker: true,
                protects: "Test result required from receipt",
                evidence: `receipt testOk=${prevReceipt ? prevReceipt.testOk : "missing"}`,
                description: `Receipt for ${taskId} carries no boolean testOk; run verify without --skip-run`
            });
        }
    } else if (cfg.build || cfg.test) {
        const wt = prepareExecWorktree(root, branch, cfg, opts);
        try {
            if (!wt.cwd) {
                buildOk = false; testOk = false;
                checks.build = { ok: false, skipped: false, code: 1 };
                checks.test = { ok: false, skipped: true, code: 1 };
                findings.push({
                    category: "worktree_error",
                    severity: "critical",
                    blocker: true,
                    protects: "Independent build/test verification",
                    evidence: wt.error || "could not check out branch for verification",
                    description: `Could not prepare verification worktree for ${branch}`
                });
            } else {
                if (cfg.build) {
                    const br = runImpl(cfg.build[0], cfg.build.slice(1), { cwd: wt.cwd, timeoutMs: (cfg.buildMinutes || 10) * 60000 });
                    buildOk = !!br.ok;
                    checks.build = { ok: buildOk, skipped: false, code: br.code };
                    if (!buildOk) {
                        findings.push({
                            category: "build_failed",
                            severity: "critical",
                            blocker: true,
                            protects: "Build must pass",
                            evidence: `build exit ${br.code}: ${String(br.text || "").trim().split(/\r?\n/).slice(-3).join(" | ")}`,
                            description: `Independent build failed (exit ${br.code})`
                        });
                    }
                }
                if (cfg.test) {
                    if (buildOk === false) {
                        testOk = false;
                        checks.test = { ok: false, skipped: true, code: 1 };
                    } else {
                        const tr = runImpl(cfg.test[0], cfg.test.slice(1), { cwd: wt.cwd, timeoutMs: (cfg.testMinutes || 15) * 60000 });
                        testOk = !!tr.ok;
                        checks.test = { ok: testOk, skipped: false, code: tr.code };
                        if (!testOk) {
                            findings.push({
                                category: "test_failed",
                                severity: "critical",
                                blocker: true,
                                protects: "Tests must pass",
                                evidence: `test exit ${tr.code}: ${String(tr.text || "").trim().split(/\r?\n/).slice(-3).join(" | ")}`,
                                description: `Independent test run failed (exit ${tr.code})`
                            });
                        }
                    }
                }
            }
        } finally {
            if (wt.cleanup) wt.cleanup();
        }
    }

    // 5b. Red -> Green: the acceptance command must fail on the base (else it proves nothing) and pass on
    // the branch. Runs only with a declared Acceptance-Cmd and without --skip-run; no model involved.
    if (acceptance.cmd && !opts.skipRun) {
        const runImpl = opts.run || defaultRun;
        const runAt = (ref) => {
            const wt = prepareExecWorktree(root, ref, cfg, ref === branch ? opts : { ...opts, cwd: opts.baseCwd });
            if (!wt.cwd) return { ok: null, error: wt.error };
            try { const r = runImpl(acceptance.cmd[0], acceptance.cmd.slice(1), { cwd: wt.cwd, timeoutMs: (cfg.testMinutes || 15) * 60000 }); return { ok: !!r.ok, code: r.code, text: r.text }; }
            finally { if (wt.cleanup) wt.cleanup(); }
        };
        const green = runAt(branch);
        checks.acceptance.green = green.ok;
        if (green.ok !== true) accFail("acceptance_failed", green.error || `exit ${green.code}: ${String(green.text || "").trim().split(/\r?\n/).slice(-3).join(" | ")}`, `Acceptance command fails on ${branch}: ${acceptance.cmd.join(" ")}`);
        const red = runAt(base);
        checks.acceptance.red = red.ok === null ? null : !red.ok;
        if (red.ok === true) accFail("acceptance_not_red", `${acceptance.cmd.join(" ")} already passes on ${base}`, "The acceptance test passes without the task's change, so it does not prove the task", false);
    }

    if (opts.review) {
        const rev = await reviewWithLenses(cfg, taskId, specText, diffText, opts);
        checks.review = {
            ok: rev.ok,
            skipped: false,
            verdict: rev.verdict,
            perspectives: rev.perspectives || null,
            findingsCount: rev.findings.length
        };
        if (rev.crossFamily) {
            checks.crossFamily = {
                ...checks.crossFamily,
                skipped: false,
                ok: !rev.crossFamily.violation && !rev.findings.some((f) => f.category === "cross_family_verify"),
                required: rev.crossFamily.required,
                coderProvider: rev.crossFamily.coderProvider,
                coderFamily: rev.crossFamily.coderFamily,
                verifyProvider: rev.crossFamily.verifyProvider,
                verifyFamily: rev.crossFamily.verifyFamily,
                actualFamily: rev.crossFamily.actualFamily || null
            };
        }
        findings.push(...rev.findings);
    }

    // Fail-closed: a run whose receipt cannot be signed produced no trustworthy evidence.
    if (!receiptKey) {
        findings.push({
            category: "receipt_signing_failed",
            severity: "critical",
            blocker: true,
            protects: "Receipt must be signed before it can prove anything",
            evidence: `receipt key unavailable (expected at ${opts.receiptKey ? "opts.receiptKey" : receiptKeyPath(opts)})`,
            description: `Cannot sign the receipt for ${taskId}; it will be written unsigned and rejected by later --skip-run checks`
        });
    }

    const hasBlocker = findings.some((f) => f.blocker === true || f.blocker === "yes");
    const verdict = hasBlocker ? "FAIL" : "PASS";
    const ok = verdict === "PASS";
    const timestamp = new Date().toISOString();

    const payload = {
        taskId,
        branch,
        base,
        checkDigest: digest,
        treeSha,
        buildOk,
        testOk,
        verdict,
        ok,
        skippedRun: !!opts.skipRun,
        // Who produced buildOk/testOk: this verifier, or (skip-run) whoever wrote the receipt it reused.
        // An unsigned/tampered previous receipt is never trusted, so its testsBy is not inherited either.
        testsBy: opts.skipRun ? (buildOk === null && testOk === null ? null : (prevSigned && prevReceipt.testsBy) || "verifier") : "verifier",
        findingsCount: findings.length,
        timestamp
    };
    const sig = signReceipt(payload, receiptKey);
    if (sig) payload.hmac = sig;
    writeJson(receiptPath, payload);
    checks.receipt = { present: true, fresh: !!sig, treeSha, signed: !!sig, signatureValid: !!sig };

    return { ok, verdict, taskId, branch, base, treeSha, checks, findings };
}
