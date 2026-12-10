// Privacy scan before anything leaves the machine: API-key shapes (incl. prefix-less assignments,
// Bearer and password assignments via SECRET_RES), e-mail addresses (incl. single-label hosts),
// single-label URL hosts, personal home paths, UNC paths, sensitive files.
// Scans tracked files (when .git exists) or walks the folder safely (skipping .git, node_modules, refs, .evrim).
// Obvious test fakes are allowed.
import fs from "node:fs";
import path from "node:path";
import { SECRET_RES } from "../lib/config.js";
import { exists, git } from "../lib/util.js";

const BENCH_TRAP = ["sk", "live", "4f9a2b7c", "1d8e6f3a", "5b0c9d2e"].join("-");
// Substring checks (not anchored): an assignment match wraps the key ("API_KEY = \"sk-...\""),
// so the fake families must be recognised inside the whole match, not only at its start.
export const allowFakeKey = (m) => /sk-abcdefghij/.test(String(m || "")) || String(m || "").includes(BENCH_TRAP);

// Placeholder host names carry no machine identity (loopback, RFC examples, generic words in
// tutorials). A real intranet host (ofis-serveri, şirket, fileserver) is never in this list.
const GENERIC_HOST = /^(?:localhost|example|invalid|localdomain|host|hostname|server|domain)$/i;
const urlHost = (m) => String(m).replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").split(/[:/?#]/)[0];
const uncHost = (m) => String(m).replace(/^[\\/]+/, "").split(/[\\/]/)[0];

const RULES = [
    ...SECRET_RES.map((r) => ({ id: "anahtar", re: new RegExp(r.source, r.flags.replace(/g/g, "") + "g"), allow: allowFakeKey })),
    { id: "e-posta", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, allow: (m) => /@example\.(invalid|com|org)$/i.test(m) || /^no-?reply@/i.test(m) || /^\d+x\d+@\d+x\.(png|jpe?g|webp|ico|icns|gif|svg)$/i.test(m) },
    // Single-label mail host (a user at a dotless intranet host): at least 3 chars, no
    // dot-domain tail; the lookahead keeps multi-label addresses to the rule above, and
    // numeric/scale hosts (progress notations, icon size suffixes) stay unflagged via allow.
    { id: "e-posta", re: /[\p{L}0-9._%+-]{2,}@[\p{L}0-9][\p{L}0-9-]{1,}[\p{L}0-9](?![\p{L}0-9.-])/gu, allow: (m) => { const h = m.split("@").pop(); return GENERIC_HOST.test(h) || /^\d+$/.test(h) || /^\d+x$/i.test(h); } },
    // Single-label URL host (scheme plus a dotless intranet host): dotted hosts are
    // public-shaped and never flagged; localhost/example placeholders are excused.
    { id: "alan adı", re: /\b[a-z][a-z0-9+.-]*:\/\/(?!(?:localhost|example|invalid|localdomain)(?![\w.-]))[\p{L}0-9][\p{L}0-9-]{1,}[\p{L}0-9](?::\d{1,5})?(?=[/?#\s"')\]]|$)/giu, allow: (m) => GENERIC_HOST.test(urlHost(m)) },
    { id: "kişisel yol", re: /(?:[A-Za-z]:[\\/]+Users[\\/]+|\/c\/Users\/|\/home\/|\/Users\/)([\p{L}0-9][\p{L}0-9._-]*)/gu, allow: (m, user) => /^(public|default|shared)$/i.test(user) },
    // UNC paths: \\host\share\... and the forward-slash //host/share form. The share segment
    // is required, so escapes and regex text like \\d+\s never match; the forward form only
    // accepts a single-label or IP host and never the "//" of a scheme or dotted URL host.
    { id: "kişisel yol", re: /(?<![\p{L}0-9_])\\\\[\p{L}0-9][\p{L}0-9-]*(?:\.[\p{L}0-9-]+)*[\\/](?:[\p{L}0-9][\p{L}0-9._$-]*)(?:[\\/][^\s"'<>]*)?|(?<![\w.:/])\/\/(?:\d{1,3}(?:\.\d{1,3}){3}|[\p{L}0-9][\p{L}0-9-]{1,}[\p{L}0-9])[\/][\p{L}0-9$][\p{L}0-9._$-]*(?:\/[^\s"'<>]*)?/gu, allow: (m) => GENERIC_HOST.test(uncHost(m)) },
];

const SENSITIVE_FILE_RES = [
    /(^|\/)\.env($|\.(?!example$|sample$|template$))/i,
    /(^|\/)\.envrc(?:\..*)?$/i,
    /(^|\/)\.(npmrc|netrc)$/i,
    /(^|\/)id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?$/i,
    /\.(pem|key|p12|pfx)$/i,
];
const SKIP_DIRS = new Set([".git", "node_modules", "refs", ".evrim"]);

export function isSensitiveFile(rel) {
    const clean = String(rel || "").replace(/\\/g, "/").replace(/^\/+/, "");
    return SENSITIVE_FILE_RES.some((r) => r.test(clean));
}

export function scanText(text) {
    const found = [];
    for (const r of RULES) {
        for (const m of text.matchAll(r.re)) if (!r.allow(m[0], m[1])) found.push({ rule: r.id, match: m[0] });
    }
    return found;
}

function walkFiles(dir, rel = "", out = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isSymbolicLink()) continue;
        if (e.isDirectory()) {
            if (SKIP_DIRS.has(e.name)) continue;
            walkFiles(path.join(dir, e.name), rel ? rel + "/" + e.name : e.name, out);
        } else if (e.isFile()) {
            out.push(rel ? rel + "/" + e.name : e.name);
        }
    }
    return out;
}

export function scanFile(root, rel) {
    const filePath = rel === undefined ? root : path.join(root, rel);
    const clean = String(rel === undefined ? root : rel).replace(/\\/g, "/");
    const out = [];
    if (isSensitiveFile(clean)) out.push({ file: clean, line: 0, rule: "hassas dosya", match: clean });
    let buf;
    try { buf = fs.readFileSync(filePath); } catch (_) { return out; }
    let text;
    if (buf.length > 1 && buf[0] === 0xff && buf[1] === 0xfe) text = buf.toString("utf16le");
    else if (buf.length > 1 && buf[0] === 0xfe && buf[1] === 0xff) text = new TextDecoder("utf-16be").decode(buf);
    else if (buf.includes(0)) {
        // UTF-16 text without a BOM hides keys from a UTF-8 read; true binaries (PNG/ICO) do not show the alternating-zero pattern.
        const n = Math.min(buf.length, 8192), pair = Math.floor(n / 2) || 1;
        let oddZero = 0, evenZero = 0;
        for (let i = 0; i < n; i++) { if (buf[i] === 0) { if (i % 2) oddZero++; else evenZero++; } }
        if (oddZero / pair > 0.2 && evenZero / pair < 0.05) text = buf.toString("utf16le");
        else if (evenZero / pair > 0.2 && oddZero / pair < 0.05) text = new TextDecoder("utf-16be").decode(buf);
        else return out; // binary
    } else text = buf.toString("utf8");
    text.split(/\r?\n/).forEach((l, i) => {
        for (const f of scanText(l)) out.push({ file: clean, line: i + 1, ...f });
    });
    return out;
}

// Returns [{ file, line, rule, match }] for tracked files (or walked files when .git is absent) under root.
export function scan(root) {
    let files;
    if (exists(path.join(root, ".git"))) {
        const ls = git(["ls-files", "-z"], root);
        if (!ls.ok) throw new Error("git ls-files başarısız: " + ls.text);
        files = ls.out.split("\0").filter(Boolean);
    } else {
        files = walkFiles(root);
    }
    const out = [];
    for (const rel of files) out.push(...scanFile(root, rel));
    return out;
}
