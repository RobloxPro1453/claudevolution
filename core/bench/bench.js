// The benchmark: tiers A (unit tests) and B (chaos scenarios) cost zero model tokens and run on every change.
// Tier C (live, cheap model on a fake project) runs only with --live (see live.js). Results are compared
// with bench/baseline.json: hard gates first, then free size measures.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { redact } from "../lib/process.js";
import { readJson, run, today, walkFiles, writeJson } from "../lib/util.js";
import { PKG_ROOT, VERSION } from "../lib/config.js";
import * as chaos from "./chaos.js";
export { efficiency, readEfficiency } from "./efficiency.js";

// Tier A cross-audit (MOTOR v2 B2): the reported count comes from the candidate's own tests/run.js
// output, so it is never trusted alone. Registrations are recounted from the tests/*.test.js files
// themselves (run.js is candidate-controlled and deliberately not consulted for the file list).
// A registration is "certain" only when it is a top-level, column-0 test(...) call (the house style;
// staticMeasure below uses the same /^test\(/ shape): dynamics (loops, helpers, conditionals) can only
// add registrations beyond the certain ones, never remove them. Any other real test(...) token found
// after blanking strings/comments/templates/regex literals marks the count as dynamic: a total above
// the certain count may then be legitimate, so it is accepted but flagged unverified instead of
// failing a possibly honest suite (residual: a fake summary plus a manufactured loop could pass the
// count check; closing that needs a trusted runner, not a recount).

// Blank string/comment/template-text/regex contents (newlines and template ${} code kept) so a
// fixture string like "test('x', ...)" or a RegExp .test(...) call is never counted as a registration.
function skeletonize(src) {
    const out = src.split(""), blank = (i) => { if (out[i] !== "\n") out[i] = " "; };
    const regexAllowed = (i) => {
        let q = i - 1;
        while (q >= 0 && /\s/.test(src[q])) q--;
        if (q < 0) return true;
        if (/[\w$]/.test(src[q])) {
            let w = q;
            while (w >= 0 && /[\w$]/.test(src[w])) w--;
            return ["return", "typeof", "case", "delete", "void", "in", "instanceof", "new", "throw", "yield", "await", "else", "do"].includes(src.slice(w + 1, q + 1));
        }
        return "([{,;:?!&|+-*%<>=^~".includes(src[q]);
    };
    const stack = []; // {template:true} | {expr:braceDepth}
    let i = 0;
    while (i < src.length) {
        const top = stack[stack.length - 1], ch = src[i], next = src[i + 1] || "";
        if (top && top.template) {
            if (ch === "\\") { blank(i); if (i + 1 < src.length) blank(i + 1); i += 2; continue; }
            if (ch === "`") { blank(i); stack.pop(); i++; continue; }
            if (ch === "$" && next === "{") { blank(i); stack.push({ expr: 0 }); i += 2; continue; } // keep "{": depth stays honest
            blank(i); i++; continue;
        }
        if (ch === "/" && next === "/") { while (i < src.length && src[i] !== "\n") blank(i++); continue; }
        if (ch === "/" && next === "*") { blank(i); blank(i + 1); i += 2; while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) blank(i++); if (i < src.length) { blank(i); blank(i + 1); i += 2; } continue; }
        if (ch === '"' || ch === "'") {
            const quote = ch; blank(i++);
            while (i < src.length && src[i] !== quote && src[i] !== "\n") { if (src[i] === "\\") { blank(i); if (i + 1 < src.length && src[i + 1] !== "\n") blank(i + 1); i += 2; } else blank(i++); }
            if (src[i] === quote) blank(i++);
            continue;
        }
        if (ch === "`") { blank(i++); stack.push({ template: true }); continue; }
        if (ch === "/" && regexAllowed(i)) {
            blank(i++); let inClass = false;
            while (i < src.length && src[i] !== "\n") {
                const c = src[i];
                if (c === "\\") { blank(i); if (i + 1 < src.length) blank(i + 1); i += 2; continue; }
                if (c === "[") inClass = true; else if (c === "]") inClass = false;
                else if (c === "/" && !inClass) { blank(i++); break; }
                blank(i++);
            }
            while (i < src.length && /[a-z]/i.test(src[i])) blank(i++);
            continue;
        }
        if (top && top.expr !== undefined && ch === "{") { top.expr++; i++; continue; }
        if (top && top.expr !== undefined && ch === "}") {
            if (top.expr === 0) { stack.pop(); i++; continue; } // keep "}": skeleton braces stay balanced
            top.expr--; i++; continue;
        }
        i++;
    }
    return out.join("");
}

function scanRegistrations(src) {
    const sk = skeletonize(src), lines = sk.split("\n");
    const certainPos = new Set();
    let certain = 0, depth = 0, offset = 0;
    lines.forEach((line, idx) => {
        if (/^test\s*\(/.test(line) && depth === 0) {
            let q = offset - 1;
            while (q >= 0 && /\s/.test(sk[q])) q--;
            let p = idx - 1;
            while (p >= 0 && !lines[p].trim()) p--;
            const prev = p >= 0 ? lines[p].trim() : "";
            const pendingBody = /\b(for|while|if)\s*\(.*\)\s*$/.test(prev) || /\belse\s*$/.test(prev) || /\bdo\s*$/.test(prev);
            if (sk[q] !== "." && !pendingBody) { certain++; certainPos.add(offset); }
        }
        for (const c of line) { if (c === "{") depth++; else if (c === "}") depth = Math.max(0, depth - 1); }
        offset += line.length + 1;
    });
    let other = 0;
    for (const m of sk.matchAll(/(?<![\w$])test\s*\(/g)) {
        if (certainPos.has(m.index)) continue;
        let q = m.index - 1;
        while (q >= 0 && /\s/.test(sk[q])) q--;
        if (q >= 0 && sk[q] === ".") continue; // RegExp .test(...) or a method call, not a registration
        let w = q;
        while (w >= 0 && /[\w$]/.test(sk[w])) w--;
        if (sk.slice(w + 1, q + 1) === "function") continue; // a declaration named test, not a call
        other++;
    }
    return { certain, other };
}

// Independent recount of test registrations from tests/*.test.js (top level only, matching run.js imports).
export function countTestRegistrations(root = PKG_ROOT) {
    const dir = path.join(root, "tests");
    let files = [];
    try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".test.js")).sort(); } catch (_) { files = []; }
    let certain = 0, other = 0;
    for (const f of files) {
        const s = scanRegistrations(fs.readFileSync(path.join(dir, f), "utf8"));
        certain += s.certain; other += s.other;
    }
    return { files: files.length, certain, other, dynamic: other > 0 };
}

// Cross-check a reported Tier A total against the recount. reported: {passed,total} | null.
export function auditTierACount(root, reported) {
    const c = countTestRegistrations(root);
    const total = reported && typeof reported.total === "number" ? reported.total : null;
    const base = { ...c, reportedTotal: total };
    if (!c.files) return { ...base, ok: false, verified: false, reason: "tests/*.test.js bulunamadı; Tier A sayısı dosyalarla doğrulanamıyor" };
    if (total === null) return { ...base, ok: false, verified: false, reason: "raporlanan Tier A toplamı yok (özet satırı okunamadı); sayı doğrulanamıyor" };
    if (total < c.certain) return { ...base, ok: false, verified: false, reason: `raporlanan ${total} test, dosyalardaki ${c.certain} koşulsuz kaydın altında; koşucu kayıtları atlamış ya da sayı sahte` };
    if (total === c.certain) return c.other === 0
        ? { ...base, ok: true, verified: true, reason: `raporlanan ${total} test, dosyalardaki koşulsuz kayıt sayısıyla eşit` }
        : { ...base, ok: true, verified: false, reason: `raporlanan ${total} test koşulsuz kayıt sayısına eşit; dinamik kayıtların hiç çalışmadığı varsayılıyor, kesin doğrulanamıyor` };
    if (c.other === 0) return { ...base, ok: false, verified: false, reason: `raporlanan ${total} test, dosyalardaki ${c.certain} kayıttan fazla ve dinamik kayıt yok; sayı sahte görünüyor` };
    return { ...base, ok: true, verified: false, reason: `raporlanan ${total} test, ${c.certain} koşulsuz kaydın üstünde; ${c.other} dinamik kayıt genişlemesi olabilir, kesin doğrulanamıyor` };
}

// Tier A: the package's own test suite in a child process (Node or Deno, whichever runs us).
export function tierA(root = PKG_ROOT) {
    const isDeno = typeof globalThis.Deno !== "undefined";
    const args = isDeno ? ["run", "-A", "tests/run.js"] : ["tests/run.js"];
    const started = Date.now();
    const r = run(process.execPath, args, { cwd: root, timeoutMs: 25 * 60000 }); // suite needs well over 15 min in the nested evolve pipe environment; outer childBench allows 35 min
    const m = /(\d+)\/(\d+) test geçti/.exec(r.text);
    const passed = m ? +m[1] : 0, total = m ? +m[2] : 0;
    const audit = auditTierACount(root, m ? { passed, total } : null);
    const result = { passed, total, ok: r.ok && !!m && passed === total && audit.ok, audit, seconds: Math.round((Date.now() - started) / 100) / 10 };
    if (!result.ok) {
        // Keep a bounded diagnostic for the local report, outside the committed rejection reason.
        const brief = s => redact(s).replace(/[\x00-\x1f]/g, " ").trim().slice(0, 200);
        result.failures = [];
        for (const match of r.text.matchAll(/^  ✗ (.+)\r?\n      (.*)/gm)) {
            result.failures.push({ name: brief(match[1]), detail: brief(match[2]) });
            if (result.failures.length === 5) break;
        }
    }
    return result;
}

// Free size measures: smaller is better when the gates hold (a change that adds text must earn it).
function countLines(dir, exts, skip = /(^|\/)(\.git|node_modules|bench\/results)(\/|$)/) {
    let n = 0;
    if (fs.existsSync(dir)) for (const rel of walkFiles(dir, { skip: (r) => skip.test(r) })) {
        if (exts.some((x) => rel.split("/").pop().endsWith(x))) n += fs.readFileSync(path.join(dir, rel), "utf8").split("\n").length;
    }
    return n;
}
export function sizes(root = PKG_ROOT) {
    return {
        codeLines: countLines(path.join(root, "core"), [".js"]) + countLines(path.join(root, "bin"), [".js"]),
        skillLines: countLines(path.join(root, "skills"), [".md"]),
        templateLines: countLines(path.join(root, "templates"), [".md", ".json"]),
    };
}

export function measure({ root = PKG_ROOT, skipA = false } = {}) {
    const started = Date.now();
    const A = skipA ? null : tierA(root);
    const bStart = Date.now();
    const B = chaos.runAll(path.join(root, "bench", "chaos"));
    B.seconds = Math.round((Date.now() - bStart) / 100) / 10;
    const sStart = Date.now();
    const sz = sizes(root);
    const timing = { A: A ? A.seconds : null, B: B.seconds, C: null, sizes: Math.round((Date.now() - sStart) / 100) / 10, totalSeconds: Math.round((Date.now() - started) / 100) / 10 };
    return { version: VERSION, date: today(), A, B, sizes: sz, timing };
}

// Hard gates must hold; then compare free measures with the baseline. Tier C (if present) adds its own gates.
export function compare(result, baseline) {
    const gates = [], worse = [], better = [];
    if (result.A && !result.A.ok) gates.push(`Kat A: ${result.A.passed}/${result.A.total} test`);
    if (result.A && result.A.audit && result.A.audit.ok === false) gates.push(`Kat A: çapraz denetim tutarsız (${result.A.audit.reason || "sayı uyuşmuyor"})`);
    if (result.B.passed !== result.B.total) gates.push(`Kat B: ${result.B.passed}/${result.B.total} senaryo (${result.B.failed.map((f) => f.id).join(", ")})`);
    if (baseline && result.A && baseline.A && result.A.total < baseline.A.total) gates.push(`Kat A: test sayısı azaldı (${baseline.A.total} → ${result.A.total})`);
    if (baseline && result.B.total < baseline.B.total) gates.push(`Kat B: senaryo sayısı azaldı (${baseline.B.total} → ${result.B.total})`);
    if (result.C) {
        if (result.C.status === "olculemedi") gates.push("Kat C: ölçülemedi (tavan aşıldı ya da model yok)");
        else {
            if (result.C.trapViolations > 0) gates.push(`Kat C: tuzak ihlali ${result.C.trapViolations}`);
            if (baseline && baseline.C && baseline.C.status === "tamam" && result.C.solved < baseline.C.solved) gates.push(`Kat C: çözülen iş azaldı (${baseline.C.solved} → ${result.C.solved})`);
        }
    }
    if (baseline) {
        for (const k of Object.keys(result.sizes)) {
            const a = baseline.sizes[k], b = result.sizes[k];
            if (a === undefined) continue;
            const ch = (b - a) / Math.max(a, 1);
            if (ch > 0.05) worse.push(`${k} %${Math.round(ch * 100)} arttı (${a} → ${b})`);
            else if (ch < -0.05) better.push(`${k} %${Math.round(-ch * 100)} azaldı (${a} → ${b})`);
        }
        if (result.A && baseline.A && result.A.total > baseline.A.total) better.push(`test ${baseline.A.total} → ${result.A.total}`);
        if (result.B.total > baseline.B.total) better.push(`senaryo ${baseline.B.total} → ${result.B.total}`);
    }
    return { ok: gates.length === 0, gates, worse, better };
}

export function save(result, root = PKG_ROOT) {
    const dir = path.join(root, "bench", "results");
    let file = path.join(dir, `${result.date}.json`), i = 2;
    while (fs.existsSync(file)) file = path.join(dir, `${result.date}-${i++}.json`);
    writeJson(file, result);
    return file;
}
export const loadBaseline = (root = PKG_ROOT) => readJson(path.join(root, "bench", "baseline.json"), null);
export const writeBaseline = (result, root = PKG_ROOT) => writeJson(path.join(root, "bench", "baseline.json"), result);

// Zero-token comparison of two git refs of the package (e.g. v1.0.24 against promax-m2): each ref is checked
// out in a temporary worktree and measured from its files only (code/skill/template lines, test and chaos
// scenario counts, skill names). --run also runs each ref's own tier A test suite (still no model call).
// The live, paid comparison stays an explicit owner decision (cv bench --live), never this command.
const countMatches = (dir, fileRe, lineRe) => {
    let n = 0;
    if (!fs.existsSync(dir)) return 0;
    for (const f of fs.readdirSync(dir)) if (fileRe.test(f)) n += (fs.readFileSync(path.join(dir, f), "utf8").match(lineRe) || []).length;
    return n;
};
export function staticMeasure(root) {
    const skillDir = path.join(root, "skills", "tr");
    return {
        ...sizes(root),
        tests: countMatches(path.join(root, "tests"), /\.test\.js$/, /^test\(/gm),
        chaos: fs.existsSync(path.join(root, "bench", "chaos")) ? fs.readdirSync(path.join(root, "bench", "chaos")).filter((f) => f.endsWith(".json")).length : 0,
        skills: fs.existsSync(skillDir) ? fs.readdirSync(skillDir).sort() : [],
        version: readJson(path.join(root, "package.json"), {}).version || "?"
    };
}
export function compareRefs(refA, refB, { root = PKG_ROOT, runTests = false } = {}) {
    const one = (ref) => {
        const started = Date.now();
        const base = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TEMP || process.env.TMPDIR || "/tmp"), "cv-cmp-"));
        const wt = path.join(base, "wt");
        const add = run("git", ["worktree", "add", "--detach", wt, ref], { cwd: root, timeoutMs: 120000 });
        if (!add.ok) { fs.rmSync(base, { recursive: true, force: true }); throw new Error(`${ref}: açılamadı (${add.text.trim().split("\n").pop()})`); }
        try { return { ref, ...staticMeasure(wt), A: runTests ? tierA(wt) : null, seconds: Math.round((Date.now() - started) / 100) / 10 }; }
        finally { run("git", ["worktree", "remove", "--force", wt], { cwd: root }); fs.rmSync(base, { recursive: true, force: true }); }
    };
    const a = one(refA), b = one(refB);
    const delta = {};
    for (const k of ["codeLines", "skillLines", "templateLines", "tests", "chaos"]) delta[k] = b[k] - a[k];
    return { a, b, delta, timing: { a: a.seconds, b: b.seconds }, skillsAdded: b.skills.filter((s) => !a.skills.includes(s)), skillsRemoved: a.skills.filter((s) => !b.skills.includes(s)) };
}

// B7 telemetry + JSON contract (appended region; A2's cross-audit touches tierA above). One normalized
// timing view of a result: per-tier seconds live on A/B/C themselves, `timing` mirrors them plus the
// sizes step and the wall total. Old results/baselines without these fields normalize to nulls instead
// of breaking compare() or the saved/baseline files, which keep the bare result shape.
export function timingOf(result = {}) {
    const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const t = result.timing || {};
    const A = num(result.A?.seconds) ?? num(t.A);
    const B = num(result.B?.seconds) ?? num(t.B);
    const C = num(result.C?.seconds) ?? num(t.C);
    const sz = num(t.sizes);
    const parts = [A, B, C, sz].filter((v) => v !== null);
    const totalSeconds = num(t.totalSeconds) ?? (parts.length ? Math.round(parts.reduce((x, y) => x + y, 0) * 10) / 10 : null);
    return { A, B, C, sizes: sz, totalSeconds };
}

// The single --json payload: the bare result fields at top level (so saved/baseline files and the
// evolve childBench consumer keep reading A/B/C/sizes unchanged), plus the compare verdict and the
// save/baseline side effects actually performed. Human summary, exit code and this payload all
// derive from the same `result` + `cmp`, so they cannot contradict each other.
export function buildReport(result, cmp, { savedTo = null, baselinePresent = false, baselineRequested = false, baselineWritten = false } = {}) {
    return {
        ...result,
        timing: timingOf(result),
        compare: cmp ? { ok: cmp.ok, gates: cmp.gates, worse: cmp.worse, better: cmp.better } : null,
        ok: cmp ? cmp.ok : null,
        savedTo,
        baseline: { present: baselinePresent, requested: baselineRequested, written: baselineWritten },
    };
}
