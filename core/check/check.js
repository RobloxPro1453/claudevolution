// `cv check`: the numeric gate for a desktop app, run after a build (craft-anything rebuild/ check rounds,
// MIT OR Apache-2.0). Each check gives { id, passed, note, claims, artifacts, confidence }; a round is saved
// as .evrim/state/checks/round-<n>/check.json and passes when every check does. Round 0 is the builder's own
// check while it works (not counted). A round in which everything passed is kept while nothing it looks at
// changes (HEAD, the working tree's contents, the program file, the check settings), so asking again costs
// nothing (craft-anything kept_check.rs + engine/workspace/progress.rs: by content, never by date).
// Pictures are evidence the main model may look at; the gate is the numbers here (ERRATA E4/E7): blank or
// not, self-test steps, console runs. Likeness to a reference picture is a gate only when check.referenceGate
// is set (a "rebuild this" job); in a greenfield app it is a note.
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import process from "node:process";
import { spawn, spawnSync } from "node:child_process";
import { exists, git, isWindows, readJson, readText, slash, writeJson } from "../lib/util.js";
import { decodePng, parseIco, pngToIco, pngsToIco } from "./png.js";
import { closestReference, diffShare, isBlank } from "./image.js";
import { needsVisual, currentReviewInputs, reviewTemplate } from "./review.js";
import { programFor, checkEvidence, projectMode, TARGET_EVIDENCE_VERSION } from "./program.js";
import { companionDlls, importedDlls, strayDlls } from "./pe.js";
import { launchTarget } from "../lib/process.js";
import { readSelection } from "../skills/selection-state.js";
import { activeScope, exampleConflict, gapMessage, scopeGaps } from "../intent/scope.js";
import { selfTestClaims } from "../intent/expectations.js";
import { SCREENSHOT_CONTRACT, SELF_TEST_CONTRACT, projectSteps, verdict } from "./selftest.js";

export const MAX_CLAIMS = 20;
export const RUN_SECONDS = 90;
export const CASES = [["no arguments", []], ["--help", ["--help"]], ["--version", ["--version"]]];
export const checksDir = (cfg) => path.join(cfg.root, ".evrim", "state", "checks");

// Hard cap on captured child output: a runaway program must not grow memory without bound.
export const MAX_OUTPUT_CHARS = 20000;

// A numeric gate clause: a missing/NaN measurement never passes (it used to compare false and slip by).
export function passesGate(score, gate) {
    return Number.isFinite(score) && Number.isFinite(gate) && score >= gate;
}

// Kill a child and its descendants. On Windows taskkill /T walks the tree; elsewhere the child runs in its
// own process group (spawn detached) and a negative pid kills the whole group (a launcher's grandchildren
// used to survive when only the direct child was killed).
export function killProcessTree(child, { windows = isWindows, spawnSync: spawnSyncImpl = spawnSync, killGroup } = {}) {
    if (!child || !child.pid) return false;
    if (windows) {
        try { spawnSyncImpl("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true }); return true; } catch (_) { /* fall back */ }
    }
    if (typeof killGroup === "function") return Boolean(killGroup(child));
    try { process.kill(-child.pid, "SIGKILL"); return true; } catch (_) { try { child.kill("SIGKILL"); return true; } catch (_) { return false; } }
}

// Start a program with a time limit; on Windows the whole tree is killed (a launcher's child once kept a
// build output locked); elsewhere the child leads its own process group so the group can be killed.
// Resolves { code, text, timedOut }; text keeps only the last MAX_OUTPUT_CHARS characters. Waits for nothing else.
export function runProgram(program, args, { cwd, seconds = RUN_SECONDS, env, stdoutOnly = false, spawn: spawnImpl = spawn, spawnSync: spawnSyncImpl = spawnSync, platform = process.platform, killGroup } = {}) {
    return new Promise((resolve) => {
        const windows = platform === "win32";
        let text = "", done = false, child;
        const append = (d) => { text = (text + String(d)).slice(-MAX_OUTPUT_CHARS); };
        const finish = (code, timedOut = false) => { if (!done) { done = true; clearTimeout(timer); resolve({ code, text, timedOut }); } };
        // An npm .cmd shim starts through its interpreter (no cmd.exe quoting limits; core/lib/process.js).
        const [prog, ...argv] = windows ? launchTarget(program, args) : [program, ...args];
        try { child = spawnImpl(prog, argv, { cwd, windowsHide: true, env: env || process.env, detached: !windows }); } catch (e) { return resolve({ code: 127, text: String(e.message), timedOut: false }); }
        const kill = () => {
            killProcessTree(child, { windows, spawnSync: spawnSyncImpl, killGroup });
        };
        const timer = setTimeout(() => { kill(); finish(124, true); }, seconds * 1000);
        if (stdoutOnly) child.stdout.setEncoding("utf8");
        child.stdout.on("data", append);
        child.stderr.on("data", stdoutOnly ? () => {} : append);
        child.on("error", (e) => { append(e.message); finish(127); });
        child.on("close", (code) => finish(code === null ? 1 : code));
    });
}

// A Windows program marked for the console (PE optional header subsystem 3) prints instead of drawing.
export function isConsoleProgram(file) {
    try {
        const b = fs.readFileSync(file);
        if (b[0] !== 0x4d || b[1] !== 0x5a) return false;
        const pe = b.readUInt32LE(0x3c);
        if (b.toString("latin1", pe, pe + 4) !== "PE\0\0") return false;
        return b.readUInt16LE(pe + 24 + 68) === 3;
    } catch (_) { return false; }
}

const claim = (title, passed, detail = "") => ({ title, passed, detail: passed ? "" : detail });
const result = (id, passed, note, extra = {}) => ({ id, passed, note, claims: [], artifacts: [], confidence: "observed", ...extra });

// What the checks look at, as one digest: kept rounds are reused only while it is the same.
export const CHECK_CONTRACT_VERSION = 4; // invalidate rounds without viewport evidence
const referenceDir = cfg => path.resolve(cfg.root, cfg.reference?.dir || "references/shots");
function captureHash(file) {
    try { return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex"); }
    catch { return null; }
}
function referenceFiles(cfg) {
    const dir = referenceDir(cfg);
    try { return fs.readdirSync(dir).filter(f => /\.png$/i.test(f)).sort().map(f => path.join(dir, f)); }
    catch { return []; }
}
export function fingerprint(cfg, program) {
    const h = crypto.createHash("sha1");
    h.update(`check-contract:v${CHECK_CONTRACT_VERSION}\0`);
    h.update(git(["rev-parse", "HEAD"], cfg.root).out + "\0");
    const st = git(["status", "--porcelain", "-uall"], cfg.root);
    h.update(st.out + "\0");
    // .text, not .out: .out is trimmed and loses the first line's leading status column (path cut by one).
    for (const line of st.text.split(/\r?\n/).filter(Boolean)) {
        const rel = line.slice(3).replace(/^"(.*)"$/, "$1").split(" -> ").pop();
        if (rel.startsWith(".evrim/")) continue;
        try { const p = path.join(cfg.root, rel); if (fs.statSync(p).isFile()) h.update(rel + ":" + crypto.createHash("sha1").update(fs.readFileSync(p)).digest("hex") + "\n"); } catch (_) { h.update(rel + ":gone\n"); }
    }
    if (program) { try { const s = fs.statSync(program.program); h.update(`${program.program}:${s.size}:${s.mtimeMs}`); } catch (_) { h.update("no-program"); } }
    h.update(JSON.stringify({ check: cfg.check || {}, build: cfg.build, test: cfg.test }));
    for (const file of referenceFiles(cfg)) {
        try { const s = fs.statSync(file); h.update(`${file}:${s.size}:${s.mtimeMs}`); } catch { h.update("missing-reference"); }
    }
    // Web rounds also look at finalForm (verifyCmd/deliverable), which the line above never hashed; hashing
    // it only for kind:"web" keeps every other kind's fingerprint byte-identical.
    if (cfg.check && cfg.check.kind === "web") h.update("\0web:" + JSON.stringify({ verifyCmd: (cfg.finalForm || {}).verifyCmd ?? null, deliverable: (cfg.finalForm || {}).deliverable ?? null }));
    return h.digest("hex");
}

export function rounds(cfg) {
    let names = [];
    try { names = fs.readdirSync(checksDir(cfg)).filter((n) => /^round-\d+$/.test(n)); } catch (_) { /* none */ }
    return names.map((n) => Number(n.slice(6))).sort((a, b) => a - b);
}
export const lastRound = (cfg) => { const r = rounds(cfg).filter((n) => n > 0); return r.length ? readJson(path.join(checksDir(cfg), `round-${r[r.length - 1]}`, "check.json"), null) : null; };

async function screenshotCheck(cfg, prog, dir, deps) {
    const shot = path.join(dir, "screenshot.png");
    const run = deps.runProgram || runProgram, seconds = (cfg.check && cfg.check.runSeconds) || RUN_SECONDS;
    const r = await run(prog.program, [...prog.args, "--screenshot", shot], { cwd: cfg.root, seconds });
    const rel = slash(path.relative(cfg.root, shot));
    if (!exists(shot)) {
        // CodeRabbit #1: a crash/timeout/launch failure is an execution failure, not missing setup.
        // Only a run that ended normally without producing the artifact counts as setup-needed.
        const cleanExit = r.code === 0 && !r.timedOut;
        return cleanExit
            ? result("screenshot", false, `SETUP NEEDED (the --screenshot handler is not implemented yet, so there is no picture to judge): the program exited normally but saved no picture. ${SCREENSHOT_CONTRACT}`, { mode: "setup-needed", confidence: "setup-needed" })
            : result("screenshot", false, `The program did not save a picture with --screenshot (exit ${r.code}${r.timedOut ? ", time limit" : ""}). ${SCREENSHOT_CONTRACT}`);
    }
    let img;
    try { img = decodePng(fs.readFileSync(shot)); } catch (e) { return result("screenshot", false, `The --screenshot file is not a readable PNG: ${e.message}`, { artifacts: [rel] }); }
    if (isBlank(img)) return result("screenshot", false, "The screenshot is blank (one colour): nothing was drawn. Draw the first frames before saving.", { artifacts: [rel], claims: [claim("The window draws something", false, "blank picture")] });
    const claims = [claim("The window draws something", true)];
    let note = `The program starts and draws (${img.width}x${img.height}).`, passed = true, similarity = null;
    const refs = referenceFiles(cfg);
    const best = refs.length ? closestReference(img, refs) : null;
    if (best) {
        similarity = best.score;
        note += ` It looks about ${best.score}% like ${best.name}.`;
        const gate = cfg.check && cfg.check.referenceGate;
        if (typeof gate === "number") {
            const ok = passesGate(best.score, gate);
            claims.push(claim(`Looks like the reference (>= ${gate}%)`, ok, `${best.score}% like ${best.name}`));
            if (!ok) passed = false;
        }
    } else if (typeof cfg.check?.referenceGate === "number") {
        claims.push(claim("Readable reference image", false, "No readable reference PNG for the configured gate"));
        passed = false;
    }
    // Two more pictures of the same app, steered by the environment (SCREENSHOT_CONTRACT): a layout that
    // grows every frame looks fine in one picture and fails the second, and the app must draw narrow too.
    const artifacts = [rel];
    const read = (file) => { try { return decodePng(fs.readFileSync(file)); } catch (_) { return null; } };
    const late = path.join(dir, "screenshot-late.png");
    const later = await run(prog.program, [...prog.args, "--screenshot", late], { cwd: cfg.root, seconds, env: { ...process.env, CV_SHOT_FRAMES: "360" } });
    artifacts.push(slash(path.relative(cfg.root, late)));
    const lateImg = read(late);
    const share = lateImg ? diffShare(img, lateImg) : 1, still = !!lateImg && share <= 0.03;
    claims.push(claim("Layout holds still (frame 120 vs 360)", still, lateImg ? `${Math.round(share * 100)}% of pixels moved` : "no readable picture with CV_SHOT_FRAMES=360"));
    if (!still) passed = false;
    const narrow = path.join(dir, "screenshot-narrow.png");
    const smaller = await run(prog.program, [...prog.args, "--screenshot", narrow], { cwd: cfg.root, seconds, env: { ...process.env, CV_SHOT_SIZE: "800x560" } });
    artifacts.push(slash(path.relative(cfg.root, narrow)));
    const narrowImg = read(narrow), fits = !!narrowImg && !isBlank(narrowImg);
    const narrowVerified = fits && narrowImg.width === 800 && narrowImg.height === 560 && img.width > narrowImg.width;
    claims.push(claim(narrowVerified ? "Draws in a narrow window" : "Second capture draws content", fits, narrowImg ? "blank picture" : "no readable picture with CV_SHOT_SIZE=800x560"));
    if (!fits) passed = false;
    if ([r, later, smaller].some(run => run.code !== 0 || run.timedOut)) {
        passed = false;
        claims.push(claim("Screenshot runs exited normally", false, "A capture failed or timed out"));
    }
    const visual = {
        status: !passed ? "failed" : narrowVerified && best ? "ready-for-review" : "incomplete",
        reference: best ? slash(path.relative(cfg.root, path.join(referenceDir(cfg), best.name))) : null,
        original: `${img.width}x${img.height}`, narrow: narrowImg ? `${narrowImg.width}x${narrowImg.height}` : null,
        narrowVerified, movedPercent: Math.round(share * 1000) / 10
    };
    const hashes = [shot, late, narrow].map(captureHash);
    return result("screenshot", passed, note, { artifacts, hashes, claims, similarity, visual });
}

async function selfTestCheck(cfg, prog, dir, deps) {
    const file = path.join(dir, "self-test.json");
    const required = (cfg.check && cfg.check.selfTest && cfg.check.selfTest.steps) || [];
    const r = await (deps.runProgram || runProgram)(prog.program, [...prog.args, "--self-test", file], { cwd: cfg.root, seconds: (cfg.check && cfg.check.runSeconds) || RUN_SECONDS });
    if (!exists(file)) {
        const cleanExit = r.code === 0 && !r.timedOut;
        const claims = required.map((s) => claim(`Self-test: ${s}`, false, "not tested"));
        return cleanExit
            ? result("self-test", false, `SETUP NEEDED (the --self-test handler is not implemented yet, so no step was measured): the program exited normally but saved no report. ${SELF_TEST_CONTRACT}`, { mode: "setup-needed", confidence: "setup-needed", claims })
            : result("self-test", false, `The program did not save a report with --self-test (exit ${r.code}${r.timedOut ? ", time limit" : ""}). ${SELF_TEST_CONTRACT}`, { claims });
    }
    const v = verdict(readText(file), required);
    return result("self-test", v.passed, v.note, { claims: v.claims, artifacts: [slash(path.relative(cfg.root, file))] });
}

// Console programs: each case is run twice; a program that prints differently for the same input is
// flagged (a check that sees noise cannot gate anything). Exit code and non-empty output are claimed.
async function runsCheck(cfg, prog, deps) {
    const norm = (t) => String(t).replace(/\d{1,2}:\d{2}(:\d{2})?(\.\d+)?|\b\d+(\.\d+)?\s*(ms|s)\b/g, "#").trim();
    const claims = [];
    let passed = true;
    for (const [name, args] of CASES) {
        const a = await (deps.runProgram || runProgram)(prog.program, [...prog.args, ...args], { cwd: cfg.root, seconds: 8 });
        const b = await (deps.runProgram || runProgram)(prog.program, [...prog.args, ...args], { cwd: cfg.root, seconds: 8 });
        if (name !== "no arguments") { const ok = a.code === 0 && a.text.trim().length > 0; claims.push(claim(`${name} prints and exits 0`, ok, `exit ${a.code}, ${a.text.trim().length} characters`)); if (!ok) passed = false; }
        if (!a.timedOut && norm(a.text) !== norm(b.text)) claims.push(claim(`${name} prints the same twice`, false, "two runs printed different text"));
    }
    return result("runs", passed, passed ? "The console program answers --help and --version." : "The console program does not answer every case.", { claims });
}

// "One .exe, no install": the import table may not need a DLL Windows does not ship. A stray DLL lying next
// to the .exe still starts but is not one file; one that is missing means the build needs the static C runtime.
// Exception: a Tauri .exe imports the WebView2 loader (COMPANION_DLLS in pe.js), which is not a runtime
// problem — it must simply sit next to the .exe or be bundled into its installer, so its absence beside the
// .exe fails with that reason, never with static-C-runtime advice.
// K40 (2026-12-11): this is ADVISORY information, not a quality gate — single-file portability no longer
// blocks "done" (the bar is enterprise-grade product quality; extra DLLs/files shipped with the product
// are the owner's/agent's free choice). The note still tells the truth about what a bare copy needs.
export function singleExeCheck(prog) {
    let names = null;
    try { names = importedDlls(fs.readFileSync(prog.program)); } catch (_) { /* unreadable: noted below */ }
    if (!names) return result("single-exe", true, "The .exe's import table could not be read, so its DLLs are unknown.");
    const stray = strayDlls(names);
    const companion = companionDlls(names);
    const dir = path.dirname(prog.program);
    const here = stray.filter((d) => exists(path.join(dir, d)));
    const missing = stray.filter((d) => !here.includes(d));
    const missingCompanion = missing.filter((d) => companion.includes(d));
    const missingOther = missing.filter((d) => !companion.includes(d));
    if (!stray.length) return result("single-exe", true, `One .exe: it imports only DLLs Windows ships (${names.length} names read).`);
    if (!missing.length) return result("single-exe", true, `Not one file, but it starts: ${stray.join(", ")} ${stray.length === 1 && companion.includes(stray[0]) ? "sits" : "sit"} next to the .exe and must be installed with it.`);
    if (missingCompanion.length && !missingOther.length) return result("single-exe", true, `The .exe needs ${missingCompanion.join(", ")}, which must sit next to the .exe (or be bundled into its installer), so a bare copy will not start on another machine. Ship WebView2Loader.dll beside the .exe and copy both together. (Advisory only — K40: single-file portability is not a quality gate.)`);
    let note = `The .exe needs ${missing.join(", ")}, which Windows does not ship, so a bare copy will not start on another machine. Build with the static C runtime (for example \`-C target-feature=+crt-static\`) so the .exe needs nothing beside it.`;
    if (missingCompanion.length) note += ` (Except ${missingCompanion.join(", ")}: that is not a C-runtime problem — ship it beside the .exe or bundle it.)`;
    return result("single-exe", true, note + " (Advisory only — K40: single-file portability is not a quality gate.)");
}

// Stale-exe gate (V3, OT-topsis §4): a delivered .exe older than the sources it was built from is a lie
// waiting to be opened. Only project-built executables (inside the project root) are judged; a
// runtime like node.exe outside the root is never "stale". Sources = cfg.codePaths (default src/) plus
// root build manifests; build outputs and VCS/state dirs are skipped.
const STALE_SKIP = new Set(["target", "node_modules", ".git", ".evrim", "dist", "build", "__pycache__", ".venv"]);
export function staleExeCheck(cfg, prog) {
    const exe = prog && prog.program;
    if (!exe || !/\.exe$/i.test(exe)) return null;
    const relExe = path.relative(cfg.root, path.resolve(exe));
    if (!relExe || relExe.startsWith(".." + path.sep) || path.isAbsolute(relExe)) return null;
    let exeMtime = 0;
    try { exeMtime = fs.statSync(exe).mtimeMs; } catch (_) { return result("stale-exe", false, "The .exe could not be read (it vanished during the round?)."); }
    const roots = (cfg.codePaths && cfg.codePaths.length ? cfg.codePaths : ["src"]).map((r) => path.join(cfg.root, r));
    // A Tauri project's backend (src-tauri/) changes the .exe even when cfg.codePaths names only the
    // frontend src/ (CodeRabbit #1): include backend sources + its manifest when present.
    if (exists(path.join(cfg.root, "src-tauri"))) roots.push(path.join(cfg.root, "src-tauri", "src"), path.join(cfg.root, "src-tauri", "Cargo.toml"));
    let csproj = [];
    try { csproj = fs.readdirSync(cfg.root).filter((n) => /\.csproj$/i.test(n)).map((n) => path.join(cfg.root, n)); } catch (_) { /* root unreadable: manifests below still judged */ }
    const manifests = ["Cargo.toml", "package.json", "pyproject.toml", "requirements.txt", "build.gradle", "pom.xml"].map((n) => path.join(cfg.root, n)).concat(csproj);
    const newestOf = (p, acc) => {
        let st; try { st = fs.statSync(p); } catch (_) { return acc; }
        if (st.isFile()) return st.mtimeMs > acc.mtime ? { mtime: st.mtimeMs, file: p } : acc;
        if (!st.isDirectory()) return acc;
        let entries = []; try { entries = fs.readdirSync(p, { withFileTypes: true }); } catch (_) { return acc; }
        let best = acc;
        for (const e of entries) { if (STALE_SKIP.has(e.name)) continue; const r = newestOf(path.join(p, e.name), best); if (r.mtime > best.mtime) best = r; }
        return best;
    };
    let newest = { mtime: 0, file: null };
    for (const r of roots) newest = newestOf(r, newest);
    for (const f of manifests) newest = newestOf(f, newest);
    if (newest.file && newest.mtime > exeMtime + 1000)
        return result("stale-exe", false, `STALE .exe: ${slash(newest.file.replace(cfg.root + path.sep, ""))} is newer than the .exe, so the .exe does not contain the latest sources. Rebuild, then re-run cv check.`);
    return result("stale-exe", true, newest.file ? `The .exe is newer than every source file checked (newest: ${slash(newest.file.replace(cfg.root + path.sep, ""))}).` : "The .exe is newer than every source file checked.");
}

// PNG -> ICO gate (H27; the packer itself is pngToIco/pngsToIco in png.js). Only when check.icon names
// the app's icon PNG(s): a path, a list of paths (one multi-size .ico), true for icon.png at the root, or
// { from, to }. The .ico lands next to the first PNG (or at `to`), is parsed back here, and a missing or
// broken PNG fails the round with the reason. Unconfigured projects get no icon result at all.
export function iconCheck(cfg) {
    const spec = cfg.check && cfg.check.icon;
    let sources = null, outRel = null;
    if (spec === true) sources = ["icon.png"];
    else if (typeof spec === "string") sources = [spec];
    else if (Array.isArray(spec)) sources = spec;
    else if (spec && typeof spec === "object") {
        sources = spec.from ?? spec.pngs ?? spec.png;
        if (typeof sources === "string") sources = [sources];
        outRel = spec.to || spec.out || null;
    }
    if (!Array.isArray(sources) || !sources.length || sources.some((s) => typeof s !== "string" || !s.trim()))
        return result("icon", false, "check.icon: name the icon PNG path(s), or true for icon.png at the project root (a list packs one multi-size .ico).", { claims: [claim("Icon PNG packs into a valid .ico", false, "no icon PNG configured")] });
    const inside = (rel) => { const abs = path.resolve(cfg.root, rel), r = path.relative(cfg.root, abs); return r && r !== ".." && !r.startsWith(".." + path.sep) && !path.isAbsolute(r) ? abs : null; };
    const bufs = [];
    for (const rel of sources) {
        const abs = inside(rel);
        if (!abs) return result("icon", false, `Icon PNG ${rel} is outside the project.`, { claims: [claim("Icon PNG packs into a valid .ico", false, `${rel}: outside the project`)] });
        try { bufs.push(fs.readFileSync(abs)); } catch (_) { return result("icon", false, `The icon PNG ${rel} could not be read (missing?).`, { claims: [claim("Icon PNG packs into a valid .ico", false, `${rel} not readable`)] }); }
    }
    let ico;
    try { ico = bufs.length === 1 ? pngToIco(bufs[0]) : pngsToIco(bufs); }
    catch (e) { return result("icon", false, `PNG->ICO failed for ${sources.join(", ")}: ${e.message}`, { claims: [claim("Icon PNG packs into a valid .ico (PNG-compressed)", false, e.message)] }); }
    let parsed;
    try { parsed = parseIco(ico); }
    catch (e) { return result("icon", false, `The packed .ico did not parse back: ${e.message}`, { claims: [claim("ICO parses back with the same PNG(s) inside", false, e.message)] }); }
    const destRel0 = outRel || sources[0].replace(/\.png$/i, ".ico");
    const destRel = /\.ico$/i.test(destRel0) ? destRel0 : destRel0 + ".ico";
    const dest = inside(destRel);
    if (!dest) return result("icon", false, `The .ico path ${destRel} is outside the project.`, { claims: [claim("Icon PNG packs into a valid .ico", false, `${destRel}: outside the project`)] });
    try { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, ico); }
    catch (e) { return result("icon", false, `The .ico ${destRel} could not be written: ${e.message}`, { claims: [claim("Icon PNG packs into a valid .ico", false, e.message)] }); }
    return result("icon", true, `Packed ${sources.join(", ")} into ${slash(destRel)} (${parsed.entries.length} size(s): ${parsed.entries.map((x) => x.width).join(", ")}; PNG-compressed entries).`, { artifacts: [slash(destRel)], claims: [claim("Icon PNG packs into a valid .ico (PNG-compressed)", true), claim("ICO parses back with the same PNG(s) inside", true)] });
}

// Layer boundary (clean-architecture skill): Engine -> Tools/Storage -> thin UI. Engine files may not use a
// window library or the disk; UI files may not touch the disk. Read from the Rust source only (comments and
// strings are skipped roughly: lines starting with //). Applies when an engine.rs or engine/ exists under a
// Rust source root: src/ for a plain Cargo (egui) app, src-tauri/src/ for a Tauri app (both are scanned
// when a project carries Rust sources in each).
export function layersCheck(root) {
    const files = (dir, rel) => { const out = []; let es = []; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; } for (const e of es) { const r = `${rel}/${e.name}`; if (e.isDirectory()) out.push(...files(path.join(dir, e.name), r)); else if (e.name.endsWith(".rs")) out.push(r); } return out; };
    const all = [...files(path.join(root, "src"), "src"), ...files(path.join(root, "src-tauri", "src"), "src-tauri/src")];
    const engine = all.filter((f) => /^(?:src|src-tauri\/src)\/engine(\.rs|\/)/.test(f)), ui = all.filter((f) => /^(?:src|src-tauri\/src)\/ui(\.rs|\/)/.test(f));
    if (!engine.length) return null;
    const claims = [];
    const scan = (list, re, what) => {
        for (const f of list) {
            const lines = readText(path.join(root, f), "").split(/\r?\n/);
            const at = lines.findIndex((l) => !l.trim().startsWith("//") && re.test(l));
            claims.push(claim(`${f}: ${what}`, at < 0, at < 0 ? "" : `line ${at + 1}: ${lines[at].trim().slice(0, 100)}`));
        }
    };
    scan(engine, /\b(?:eframe|egui|tauri|winit)::|\buse\s+(?:eframe|egui|tauri|winit)\b|\bstd::fs\b|\bFile::(?:open|create)\b/, "no window library, no disk");
    scan(ui, /\bstd::fs\b|\bFile::(?:open|create)\b/, "no disk in the UI");
    const bad = claims.filter((c) => !c.passed);
    return result("layers", !bad.length, bad.length ? `Layer boundary broken in ${bad.length} file(s): rules and disk belong to engine/storage, drawing to the UI.` : `Engine -> Storage -> UI boundary holds (${engine.length + ui.length} files).`, { claims });
}

// WCAG 2.x contrast ratio of two "#rrggbb" colours (desktop-design: text >= 4.5, edges >= 3).
export function contrastRatio(a, b) {
    const lum = (hex) => {
        const n = parseInt(String(hex).replace("#", ""), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100;
}

// --- kind:"web" gate (MOTOR v2 P3/D3): the product server's life cycle, not a discovery tool (no CDP/study) ---
// Contract (existing config fields only; nothing new to validate):
//   check.program          long-running server [program, ...args], optional. It is started on a free
//                          127.0.0.1 port handed over as PORT/CV_CHECK_PORT (CV_CHECK_URL carries the URL),
//                          waited on until it answers HTTP, and killed with its whole tree in `finally`
//                          (timeout, early exit and a throwing verify included) so no port/process leaks.
//   finalForm.verifyCmd    [program, ...args] or "program args..." (the BITTI gate's split, office.js),
//                          run while the server is up, bounded by check.runSeconds, tree-killed on timeout.
//   neither verifyCmd      the project's own tests/health.js (template): it serves finalForm.deliverable
//                          (or dist/index.html) on 127.0.0.1:0 itself and closes that server before exiting;
//                          runProgram's timeout tree-kill is the backstop if it ever hung.
// A web round with no server command and no verify command fails outright; a bare "it answered" passes
// only when a server was started and answered but no verify command exists. Claims come from the verify
// output when it prints health JSON ({ ok, checks: [{ name, ok, detail }] }), else from its exit code.
function webVerifyParts(cmd) {
    if (Array.isArray(cmd) && cmd.length > 0 && cmd.every((s) => typeof s === "string" && s)) return [...cmd];
    if (typeof cmd === "string" && cmd.trim()) {
        const tokens = (cmd.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((t) => ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")) ? t.slice(1, -1) : t));
        if (tokens.length) return tokens;
    }
    return null;
}

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function freePort() {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.once("error", reject);
        srv.listen(0, "127.0.0.1", () => { const port = srv.address().port; srv.close(() => resolve(port)); });
    });
}

// Any HTTP answer (even 404) means the server is listening; the verify command judges the content.
function webAnswers(url) {
    return new Promise((resolve) => {
        const req = http.get(url, { agent: false }, (res) => { res.resume(); res.on("end", () => resolve(true)); res.on("error", () => resolve(true)); });
        req.setTimeout(400, () => req.destroy());
        req.on("error", () => resolve(false));
    });
}

function startWebServer(cfg, prog, port, deps) {
    const windows = process.platform === "win32";
    const [p, ...argv] = windows ? launchTarget(prog.program, prog.args) : [prog.program, ...prog.args];
    let text = "", child = null;
    const spawnImpl = deps.spawn || spawn;
    try {
        child = spawnImpl(p, argv, { cwd: cfg.root, windowsHide: true, env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), CV_CHECK_PORT: String(port) }, detached: !windows });
    } catch (e) {
        return { child: null, done: true, code: 127, error: e, text: () => String((e && e.message) || e), exited: Promise.resolve({ code: 127 }) };
    }
    let settle;
    const exited = new Promise((resolve) => { settle = resolve; });
    const server = { child, done: false, code: null, error: null, text: () => text, exited };
    const append = (d) => { text = (text + String(d)).slice(-MAX_OUTPUT_CHARS); };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    const finish = (code, e) => { if (!server.done) { server.done = true; server.code = code; if (e) server.error = e; settle({ code }); } };
    child.on("error", (e) => finish(127, e));
    child.on("close", (code) => finish(code === null ? 1 : code));
    return server;
}

async function stopWebServer(server) {
    if (!server || !server.child || server.done) return;
    killProcessTree(server.child);
    let timer;
    const grace = new Promise((resolve) => { timer = setTimeout(resolve, 3000); if (timer.unref) timer.unref(); });
    await Promise.race([server.exited, grace]);
    clearTimeout(timer);
}

async function waitForWebServer(url, seconds, server) {
    const deadline = Date.now() + seconds * 1000;
    while (Date.now() < deadline) {
        if (server.done) return false;
        if (await webAnswers(url)) return true;
        await sleepMs(100);
    }
    return !server.done && (await webAnswers(url));
}

async function webCheck(cfg, prog, dir, deps) {
    const run = deps.runProgram || runProgram, seconds = (cfg.check && cfg.check.runSeconds) || RUN_SECONDS;
    const serverCmd = prog && prog.why === "check.program" ? prog : null;
    let verify = webVerifyParts(cfg.finalForm && cfg.finalForm.verifyCmd), verifyWhy = "finalForm.verifyCmd";
    if (!verify) {
        const health = path.join(cfg.root, "tests", "health.js");
        if (exists(health)) {
            verify = process.versions.deno ? [process.execPath, "run", "-A", health] : [process.execPath, health];
            verifyWhy = "tests/health.js";
        }
    }
    if (!serverCmd && !verify) return result("web", false, "Web check has nothing to run: set check.program (the server command) or finalForm.verifyCmd / a project tests/health.js. Nothing was started, so nothing passes.");
    let server = null, url = null;
    try {
        if (serverCmd) {
            const port = await freePort();
            url = `http://127.0.0.1:${port}/`;
            server = startWebServer(cfg, serverCmd, port, deps);
            if (!server.child) return result("web", false, `The web server could not be started: ${server.text()}`, { claims: [claim("server starts", false, server.text())] });
            if (!(await waitForWebServer(url, seconds, server))) {
                const tail = server.text().trim().split(/\r?\n/).slice(-3).join(" | ");
                const why = server.done ? `it exited (code ${server.code}) first` : `it did not answer within ${seconds}s`;
                return result("web", false, `The web server did not come up on ${url}: ${why}.${tail ? ` Output: ${tail}` : ""}`, { claims: [claim("server answers HTTP", false, why)] });
            }
        }
        if (!verify) return result("web", true, `The web server answers on ${url} (no verify command was set).`, { claims: [claim("server answers HTTP", true)] });
        const env = { ...process.env, ...(url ? { CV_CHECK_URL: url } : {}) };
        const r = await run(verify[0], verify.slice(1), { cwd: cfg.root, seconds, env });
        const artifacts = [];
        try { const f = path.join(dir, "web-verify.txt"); fs.writeFileSync(f, r.text); artifacts.push(slash(path.relative(cfg.root, f))); } catch (_) { /* evidence is a nicety, never the gate */ }
        let passed = r.code === 0 && !r.timedOut, claims = null;
        const open = r.text.indexOf("{"), close = r.text.lastIndexOf("}");
        let parsed = null;
        try { parsed = open >= 0 && close > open ? JSON.parse(r.text.slice(open, close + 1)) : null; } catch (_) { /* not health JSON: the exit code below decides */ }
        if (parsed && Array.isArray(parsed.checks) && parsed.checks.length) {
            claims = parsed.checks.map((ch) => claim(String(ch.name || "check"), !!ch.ok, String((ch && ch.detail) ?? "")));
            if (parsed.ok === false) passed = false;
        }
        if (!claims) claims = [claim(`${verifyWhy} exits 0`, passed, r.timedOut ? `time limit ${seconds}s` : `exit ${r.code}`)];
        return result("web", passed, `Web verify (${verifyWhy}) ${passed ? "passed" : "failed"} (exit ${r.code}${r.timedOut ? ", time limit" : ""})${url ? ` against ${url}` : ""}.`, { claims, artifacts });
    } finally {
        await stopWebServer(server); // the server dies with the round, whatever happened above
    }
}

const sameCommand = (a, b) => Array.isArray(a) && a.length === b?.length && a.every((part, i) => part === b[i]);

// Use resolved executable identities only to reject duplicate evidence. Test reuse stays exact.
function commandIdentity(cmd, root) {
    if (!cmd?.length) return null;
    const [file, ...args] = isWindows ? launchTarget(cmd[0], cmd.slice(1)) : cmd;
    const dirs = file.includes(path.sep) || file.includes("/") ? [root] : (process.env.PATH || "").split(path.delimiter);
    for (const dir of dirs) {
        const candidate = path.resolve(root, dir, file);
        try {
            fs.accessSync(candidate, fs.constants.X_OK);
            const resolved = fs.realpathSync(candidate);
            return [isWindows ? resolved.toLowerCase() : resolved, ...args];
        } catch { /* next PATH entry */ }
    }
    return [isWindows ? file.toLowerCase().replace(/\.exe$/, "") : file, ...args];
}

async function verifyProject(cfg, mode, results, deps, timing) {
    const missing = (id, note) => result(id, false, note, { mode: "setup-needed", confidence: "unverified" });
    const file = cfg.finalForm?.deliverable;
    const evidenceStart = performance.now();
    const evidence = await checkEvidence(cfg);
    timing.evidenceMs = Math.round(performance.now() - evidenceStart);
    if (file) results.push(result("artifact", !!evidence, evidence ? `Output: ${file}` : `Missing, empty or invalid output: ${file}`));
    else if (mode === "target") results.push(missing("artifact", "Set finalForm.deliverable to the target package."));
    else if (!evidence) results.push(result("evidence", false, "Project files could not be read."));
    const verify = webVerifyParts(cfg.finalForm?.verifyCmd);
    const run = async (id, cmd) => {
        const start = performance.now();
        const r = await (deps.runProgram || runProgram)(cmd[0], cmd.slice(1), { cwd: cfg.root, seconds: cfg.check?.runSeconds || (cfg.testMinutes || 15) * 60 });
        timing[`${id}Ms`] = Math.round(performance.now() - start);
        return result(id, r.code === 0, `Exit ${r.code}. ${r.text.trim().slice(-500)}`);
    };
    if (!verify && (mode === "target" || (!cfg.check?.example && !cfg.check?.cases?.length && !results.some(r => r.id === "test"))))
        results.push(missing("verify", mode === "target" ? "Set finalForm.verifyCmd to validate the package." : "Set test or finalForm.verifyCmd to check the expected behavior."));
    else if (verify && results.every(r => r.passed)) {
        if (sameCommand(verify, cfg.test) && results.some(r => r.id === "test" && r.passed))
            results.push(result("verify", true, "Same command passed in this round's test step.", { reusedFrom: "test" }));
        else results.push(await run("verify", verify));
    }
    if (mode === "target") {
        const target = webVerifyParts(cfg.check?.targetCmd);
        if (!target) results.push(missing("target", "Target runtime unverified. Set check.targetCmd to the project's device test."));
        else if ([verify, cfg.build, cfg.test].some(cmd => cmd && (sameCommand(target, cmd) ||
            sameCommand(commandIdentity(target, cfg.root), commandIdentity(cmd, cfg.root)))))
            results.push(missing("target", "Target runtime unverified. Use a distinct device command in check.targetCmd."));
        else if (results.every(r => r.passed)) results.push(await run("target", target));
        else results.push(result("target", false, "Target runtime unverified: prerequisite failed.", { confidence: "unverified" }));
    }
    return evidence;
}

async function checkExample(cfg, deps, example = cfg.check.example, id = "example") {
    const cmd = cfg.check.exampleCmd;
    if (!cmd?.length) return result("example", false, "Kabul örneği denenmedi. check.exampleCmd gerekli.", { mode: "setup-needed", confidence: "unverified" });
    const run = await (deps.runProgram || runProgram)(cmd[0], cmd.slice(1), {
        cwd: cfg.root, seconds: cfg.check.runSeconds || RUN_SECONDS, stdoutOnly: true,
        env: { ...process.env, CV_EXAMPLE_INPUT: example.input }
    });
    const normalize = text => text.replace(/\r\n/g, "\n").replace(/\n$/, "");
    const passed = run.code === 0 && !run.timedOut && normalize(run.text) === normalize(example.expected);
    const note = passed ? "Kabul örneği beklenen sonucu verdi." : run.code !== 0 ? `Örnek komutu çıkış ${run.code}` : "Kabul örneğinin çıktısı beklenenle eşleşmedi.";
    return result(id, passed, note);
}

// Runs one round. self = round 0 (the builder's own look, not counted). deps: injectable runner/build.
export async function runChecks(cfg, { task = null, self = false, deps = {}, now = new Date() } = {}) {
    const start = performance.now();
    const c = cfg.check || {};
    const mode = projectMode(cfg);
    const scope = activeScope(cfg.root);
    const scopeHash = scope?.digest ?? null;
    const conflict = exampleConflict(cfg, c.example, scope);
    let prog = mode ? null : deps.program !== undefined ? deps.program : programFor(cfg);
    const selection = task && readSelection(cfg.root, task);
    const taskHash = selection?.taskHash || (task ? crypto.createHash("sha256").update(task).digest("hex") : null);
    const timingFile = path.join(checksDir(cfg), taskHash ? `timing-${taskHash}.json` : "timing.json");
    const fp = mode ? null : fingerprint(cfg, prog) + (taskHash ? `:${taskHash}` : "");
    const last = lastRound(cfg);
    const n = self ? 0 : (rounds(cfg).filter((x) => x > 0).pop() || 0) + 1;
    const dir = path.join(checksDir(cfg), `round-${n}`);
    const shots = last?.results?.find(r => r.id === "screenshot");
    if (!mode && !c.example && !conflict && !c.testSteps?.length && !c.cases?.length && last && last.passed && (last.scopeHash ?? null) === scopeHash && last.fingerprint === fp && !deps.force &&
        !scopeGaps(cfg, scope, selfTestClaims(last.results)).length &&
        (!needsVisual(cfg, shots) || currentReviewInputs(cfg, last)) &&
        (!shots || (shots.artifacts.length === 3 &&
        shots.artifacts.every((file, i) => shots.hashes?.[i] && captureHash(path.resolve(cfg.root, file)) === shots.hashes[i])))) {
        const kept = { ...last, round: n, at: now.toISOString(), kept: last.keptFrom || last.round, keptFrom: last.keptFrom || last.round,
            timing: { ...last.timing, buildMs: null, testMs: null, evidenceMs: null, verifyMs: null, targetMs: null, checkMs: null } };
        writeJson(path.join(dir, "check.json"), kept);
        return { ...kept, note: "Nothing the check looks at has changed since it last passed, so its results stand." };
    }
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const results = [];
    const previous = readJson(timingFile, null);
    const timing = {
        taskHash, origin: previous?.origin || (selection ? "selection" : "check"),
        startedAt: previous?.startedAt || selection?.selectedAt || now.toISOString(),
        firstWorkingAt: previous?.firstWorkingAt || null, firstWorkingMs: previous?.firstWorkingMs ?? null,
        buildMs: null, testMs: null, evidenceMs: null, verifyMs: null, targetMs: null
    };
    let buildOk = true;
    if (cfg.build && !deps.skipBuild) {
        const buildStart = performance.now();
        const b = await (deps.runProgram || runProgram)(cfg.build[0], cfg.build.slice(1), { cwd: cfg.root, seconds: (cfg.buildMinutes || 10) * 60 });
        timing.buildMs = Math.round(performance.now() - buildStart);
        const tail = b.text.trim().split(/\r?\n/).slice(-6).join(" | ");
        buildOk = b.code === 0;
        results.push(result("build", buildOk, buildOk ? `\`${cfg.build.join(" ")}\` passed.` : `Build failed (exit ${b.code}): ${tail}`));
    }
    // The project's own tests are a gate too, bounded by testMinutes like the build by buildMinutes; the
    // result lands in check.json. A failed build makes it pointless to run them (or the program).
    const runTest = async (env, limit) => {
        const testStart = performance.now();
        const testSeconds = (cfg.testMinutes || 15) * 60;
        const report = c.testSteps?.length && path.resolve(dir, "test-steps.json");
        const options = { cwd: cfg.root, seconds: Math.min(testSeconds, limit || testSeconds) };
        if (env || report) options.env = { ...(env || process.env), ...(report ? { CV_TEST_REPORT: report } : {}) };
        const t = await (deps.runProgram || runProgram)(cfg.test[0], cfg.test.slice(1), options);
        timing.testMs = Math.round(performance.now() - testStart);
        const tail = t.text.trim().split(/\r?\n/).slice(-6).join(" | ");
        const passed = t.code === 0 && !t.timedOut;
        results.push(result("test", passed, passed ? `\`${cfg.test.join(" ")}\` passed.` : `Tests failed (exit ${t.code}): ${tail}`));
        if (report) {
            const steps = projectSteps(readText(report, ""), c.testSteps);
            const artifacts = exists(report) ? [slash(path.relative(cfg.root, report))] : [];
            results.push(result("test-steps", steps.passed, steps.note, { ...steps, artifacts }));
        }
        return t;
    };
    const shared = sameCommand(cfg.test, webVerifyParts(cfg.finalForm?.verifyCmd));
    const webTest = shared && c.kind === "web" && c.enabled !== false && !deps.skipTest;
    if (cfg.test && !deps.skipTest && buildOk) {
        if (!webTest) await runTest(null, mode && shared ? c.runSeconds : null);
    } else if (buildOk && c.testSteps?.length) {
        results.push(result("test-steps", false, "Kullanıcı akışları için test komutunu çalıştırın.", { mode: "setup-needed", confidence: "unverified" }));
    }
    const layers = !mode && layersCheck(cfg.root);
    if (layers) results.push(layers);
    if (!mode && c.icon) results.push(iconCheck(cfg));
    const built = buildOk;
    // The program is looked for again after the build: a fresh project has no .exe before its first build
    // (found by the real template build test: "No program to start" right after "build passed").
    if (built && deps.program === undefined) prog = programFor(cfg);
    let evidence;
    if (built && mode) evidence = await verifyProject(cfg, mode, results, deps, timing);
    else if (built && c.enabled !== false) {
        const kind = c.kind && c.kind !== "auto" ? c.kind : prog && isConsoleProgram(prog.program) ? "console" : "window";
        // kind:"web" (D3 web region above): server life cycle + verify, never screenshot/self-test/single-exe.
        if (kind === "web") {
            // Shared web tests need the live server URL and the report path in the same invocation.
            const runner = webTest ? { ...deps, runProgram: (_file, _args, opts) => runTest(opts.env, opts.seconds) } : deps;
            results.push(await webCheck(cfg, prog, dir, runner));
        }
        else if (!prog) results.push(result("program", false, "No program to start: set finalForm.deliverable or check.program, or build a Cargo project (its default-run / window package is used; a Tauri app is looked for under src-tauri/target/)."));
        else {
            if (kind === "console") results.push(await runsCheck(cfg, prog, deps));
            else results.push(await screenshotCheck(cfg, prog, dir, deps));
            if (kind !== "console" && (c.selfTest && (c.selfTest.steps || []).length || c.selfTest === true)) results.push(await selfTestCheck(cfg, prog, dir, deps));
            if (/\.exe$/i.test(prog.program)) results.push(singleExeCheck(prog));
            const stale = staleExeCheck(cfg, prog);
            if (stale) results.push(stale);
        }
    }
    if (conflict) results.push(result("example", false, "Etkin kapsam, check.example ve finalForm.criteria içindeki kullanıcı örneğini eşleştirin.", { mode: "setup-needed", confidence: "unverified" }));
    else if (c.example && built && results.every(r => r.passed)) results.push(await checkExample(cfg, deps));
    if (c.cases?.length && built) {
        if (!c.exampleCmd?.length) results.push(result("cases", false, "Sınır örnekleri denenmedi. check.exampleCmd gerekli.", { mode: "setup-needed", confidence: "unverified" }));
        else if (results.every(r => r.passed)) {
            for (const item of c.cases) results.push(await checkExample(cfg, deps, item, `case:${item.id}`));
        }
    }
    // At most MAX_CLAIMS claims in all: a capped list says so (a cut list must never look complete).
    let left = MAX_CLAIMS;
    for (const r of results) { if (r.claims.length > left) { r.note += ` (${r.claims.length - left} more claims not listed)`; r.claims = r.claims.slice(0, left); } left -= r.claims.length; }
    const gaps = scopeGaps(cfg, scope, selfTestClaims(results));
    if (gaps.length) results.push(result("scope", false, gapMessage(gaps), { mode: "setup-needed", confidence: "unverified" }));
    const out = { version: 1, round: n, at: now.toISOString(), fingerprint: fp, program: prog ? { file: slash(path.relative(cfg.root, prog.program)), why: prog.why } : null, passed: results.length > 0 && results.every((r) => r.passed), setupNeeded: results.filter((r) => r.mode === "setup-needed").map((r) => r.id), results };
    if (scopeHash) out.scopeHash = scopeHash;
    if (mode) out.evidence = evidence || null;
    if ((c.example || c.testSteps?.length || c.cases?.length) && !mode) out.evidence = await checkEvidence(cfg);
    if (!self && out.passed && needsVisual(cfg, results.find(r => r.id === "screenshot"))) out.reviewTemplate = reviewTemplate(cfg, out);
    timing.checkMs = Math.round(performance.now() - start);
    if (mode === "target") out.evidenceVersion = TARGET_EVIDENCE_VERSION;
    if (!timing.firstWorkingAt && out.passed && results.some(r => r.id.startsWith("case:") || ["screenshot", "runs", "web", "target", "example", "test-steps"].includes(r.id))) {
        const observed = now.getTime() + timing.checkMs;
        timing.firstWorkingAt = new Date(observed).toISOString();
        timing.firstWorkingMs = Math.max(0, observed - Date.parse(timing.startedAt));
    }
    out.timing = timing;
    writeJson(timingFile, timing);
    writeJson(path.join(dir, "check.json"), out);
    return out;
}

// One block of plain text for the owner/model (no picture is read here).
export function summary(round) {
    const setup = (round.setupNeeded && round.setupNeeded.length) ? round.setupNeeded : (round.results || []).filter((r) => r.mode === "setup-needed").map((r) => r.id);
    const lines = [`cv check · tur ${round.round}${round.kept ? ` (tur ${round.kept} sonucu geçerli: hiçbir şey değişmedi)` : ""} · ${round.passed ? "GEÇTİ" : "KALDI"}${setup.length ? ` (kurulum gerekli: ${setup.join(", ")} — uygulama hatası değil, işleyici adımı)` : ""}`];
    if (round.program?.file) lines.push(`  Program yolu → ${round.program.file}`);
    if (round.timing) {
        const t = round.timing;
        if (!round.kept && t.buildMs != null) lines.push(`  Derleme ${t.buildMs} ms`);
        for (const [key, label] of [["testMs", "Test"], ["evidenceMs", "Dosya denetimi"], ["verifyMs", "Doğrulama"], ["targetMs", "Hedefte çalıştırma"]]) {
            if (!round.kept && t[key] != null) lines.push(`  ${label} ${t[key]} ms`);
        }
        if (t.firstWorkingAt) lines.push(`  ${t.origin === "selection" ? "Kaynak seçiminden" : "İlk denetimden"} çalışan ilk tura ${t.firstWorkingMs} ms`);
    }
    for (const r of round.results) {
        lines.push(`  ${r.passed ? "✓" : "✗"} ${r.id}${r.mode === "setup-needed" ? " [SETUP]" : ""}: ${r.note}`);
        if (r.visual) {
            const v = r.visual;
            lines.push(`      Görsel inceleme ${v.status} · ${v.original} → ${v.narrow || "eksik"} · ${v.reference || "referans yok"}`);
            if (!v.narrowVerified) lines.push("      Dar pencere doğrulanmadı. Geniş pencere ve 800x560 görüntüsü gerekli.");
            lines.push("      Görüntüleri açıp hiyerarşiyi, yazıyı, renkleri ve taşmayı karşılaştır. Ana etkileşimi uygulamada dene.");
        } else if (["web", "screenshot"].includes(r.id)) lines.push("      Görsel inceleme için kanıt eksik.");
        for (const c of r.claims) lines.push(`      ${c.passed ? "✓" : "✗"} ${c.title}${c.detail ? ` — ${c.detail}` : ""}`);
        for (const a of r.artifacts) lines.push(`      dosya: ${a}`);
    }
    if (round.reviewTemplate) lines.push("  Teknik denetim tamamlandı. Ürün kabulünü ayrıca kontrol et → cv check review");
    return lines.join("\n");
}
