// The --self-test contract for desktop apps (craft-anything rebuild/kinds/self_test.rs + engine/src/self_test.rs,
// MIT OR Apache-2.0, generalised from games to any app). The app drives itself with scripted input, measures
// each step of its core use from its own state, saves {"version":1,"steps":[{"step","passed","detail"}]} and
// exits. A greenfield app is held to this, not to looking like a picture (ERRATA E7).
// Note: the local copy of self_test.rs returns its verdict inverted (passes when steps fail, contradicting
// its own tests); this port follows the documented and tested meaning (ERRATA E18).

export const SELF_TEST_VERSION = 1;

export const SELF_TEST_CONTRACT = "Give the program a `--self-test <file.json>` option: start the way a person would, drive the app with scripted input for a few seconds, measure from the app's own state whether each step of its core use works, save the results to that file and exit: {\"version\": 1, \"steps\": [{\"step\": \"create\", \"passed\": true, \"detail\": \"made note 'a'\"}, {\"step\": \"save\", \"passed\": true, \"detail\": \"file on disk, 12 bytes\"}]}. Name the steps as the check asks (config check.selfTest.steps). Measure, never assume: a step passes only when the app's state shows it. Without the option the program starts as usual.";

export const SCREENSHOT_CONTRACT = "Give the program a `--screenshot <file.png>` option: start normally, draw about 120 frames, save the window's picture as a PNG to that file and exit. With the option open the window without taking focus (and on Windows behind other windows), and keep drawing while unfocused. In egui: `ViewportBuilder::with_active(false)` and on Windows `with_window_level(WindowLevel::AlwaysOnBottom)`. Two more runs set the environment: `CV_SHOT_FRAMES` (a frame count, default 120) sets how many frames to draw before saving, and `CV_SHOT_SIZE` like `800x560` sets the window's inner size — one picture cannot show a layout that grows every frame or that does not fit a narrow window. Started without the option, the program opens as usual. A build without the option, or with a blank picture, does not pass.";

// D8 spike decision (2026-12-10, on the spike machine): Tauri screenshot is plan B, not a gate.
// Seen: the WebView2 runtime is installed, and a CDP probe against the machine's Edge (headless,
// --remote-debugging-port) navigated a page and returned a real PNG from Page.captureScreenshot —
// the Chromium CDP mechanism works here. Seen in the cached crate sources (wry 0.58.2, tauri 2.13.0,
// tauri-utils 2.11.0): tauri.conf window `additionalBrowserArgs` (Windows only) reaches wry, which
// passes it to CoreWebView2EnvironmentOptions.set_additional_browser_arguments, so a debugging port
// can be handed to WebView2 as configuration; the same sources warn that setting it replaces wry's
// default --disable-features=... args and that different args need different data directories.
// Not seen: any built Tauri exe captured end to end. This tree has no rust-tauri template yet
// (templates/stacks.json: template:false; the D1 skeleton was still parallel work at spike time) and
// the tauri CLI is not installed here, so no template app existed to attach CDP to. An Edge capture
// is not a Tauri capture; claiming the path works would be assumption, not evidence. Therefore the
// gate below is plan B (self-test + client ping). Exit condition: re-run the spike on a built D1
// exe — CDP attached through additionalBrowserArgs, captured PNG passing decodePng/isBlank in
// check.js — and only then may a Tauri build be held to SCREENSHOT_CONTRACT.
export const TAURI_SCREENSHOT_MODE = "plan-b";

export const PING_STEP = "ping";

// The plan-B contract for a Tauri app until that re-spike passes: no picture is demanded or claimed.
export const TAURI_PLAN_B_CONTRACT = "For a Tauri app there is no --screenshot gate (plan B, see the D8 note above): give the program the same `--self-test <file.json>` option as SELF_TEST_CONTRACT, and always include a `ping` step — the frontend invoke()s the backend `ping` command (#[tauri::command] fn ping() -> String) and the step passes only when the measured reply is the app's own pong, from the running webview. The ping proves the client side is alive; the other steps prove the core use. Without the option the program starts as usual.";

// Reads a report; throws a plain reason when it cannot be used.
export function readReport(text, { strict = false } = {}) {
    let r;
    try { r = JSON.parse(String(text)); } catch (e) { throw new Error(`the --self-test file is not JSON (${e.message})`); }
    if (!r || !Array.isArray(r.steps) || !r.steps.every((s) => s && typeof s.step === "string" && typeof s.passed === "boolean")) throw new Error("the --self-test file has no valid steps ({step, passed, detail})");
    const version = r.version === undefined ? SELF_TEST_VERSION : r.version;
    if (version > SELF_TEST_VERSION || (strict && version !== SELF_TEST_VERSION)) throw new Error(`the --self-test file says version ${version}; this package reads version ${SELF_TEST_VERSION}`);
    return { version, steps: r.steps.map((s) => ({ step: s.step.trim(), passed: s.passed,
        detail: strict && typeof s.detail !== "string" ? "" : String(s.detail || "").trim() })) };
}

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// A project test can publish observations for explicit criteria without implementing a desktop CLI.
export function projectSteps(text, required) {
    let steps;
    try { steps = readReport(text, { strict: true }).steps; }
    catch { return { passed: false, claims: [], note: "CV_TEST_REPORT dosyası eksik veya geçersiz.", mode: "setup-needed", confidence: "unverified" }; }
    const claims = [], missing = [];
    for (const id of required) {
        const matches = steps.filter(s => s.step === id);
        if (matches.length !== 1 || !matches[0].detail) { missing.push(id); continue; }
        const { passed, detail } = matches[0];
        claims.push({ title: `[E:${id}]`, expectation: id, passed, detail: detail.slice(0, 500) });
    }
    if (missing.length) return { passed: false, claims, note: `Tek bir gözlem gerekli → ${missing.join(", ")}`, mode: "setup-needed", confidence: "unverified" };
    return { passed: claims.length > 0 && claims.every(c => c.passed), claims, note: "Proje testinde ölçülen kullanıcı akışları" };
}

export function measuredCase(round, id) {
    if (!round?.evidence || !Array.isArray(round.results)) return null;
    const rows = round.results.filter(r => r?.id === `case:${id}`);
    const row = rows[0];
    return rows.length === 1 && typeof row.passed === "boolean" && row.confidence === "observed" && !row.mode ? row : null;
}

export function measuredStep(round, id) {
    if (!round?.evidence || !Array.isArray(round.results)) return null;
    const reports = round.results.filter(r => r?.id === "test-steps");
    if (reports.length !== 1 || !Array.isArray(reports[0].claims)) return null;
    const matches = reports[0].claims.filter(c => c?.expectation === id);
    const c = matches[0];
    return matches.length === 1 && typeof c.passed === "boolean" && typeof c.detail === "string" && c.detail.trim() ? c : null;
}

// One claim per required step (a step the app did not test fails as "not tested"), then up to 20 of the
// app's own extra steps. passed = every required step passed (and at least one step exists).
export function verdict(text, required = []) {
    let report;
    try { report = readReport(text); } catch (e) { return { passed: false, note: `${e.message}. ${SELF_TEST_CONTRACT}`, claims: [] }; }
    const claims = required.map((step) => {
        const s = report.steps.find((x) => same(x.step, step));
        return s ? { title: `Self-test: ${step}`, passed: s.passed, detail: s.passed ? s.detail : s.detail || "the app says it failed" } : { title: `Self-test: ${step}`, passed: false, detail: "not tested" };
    });
    for (const s of report.steps.filter((x) => !required.some((r) => same(r, x.step))).slice(0, 20)) claims.push({ title: `Self-test: ${s.step}`, passed: s.passed, detail: s.detail || (s.passed ? "" : "failed") });
    const failing = claims.filter((c) => !c.passed);
    const passed = claims.length > 0 && failing.length === 0;
    const note = passed
        ? `The self-test passes: ${claims.map((c) => c.title.replace(/^Self-test: /, "") + (c.detail ? ` (${c.detail})` : "")).join(", ")}.`
        : claims.length ? `The self-test does not pass yet: ${failing.length} of ${claims.length} steps fail (${failing.map((c) => `${c.title.replace(/^Self-test: /, "")}: ${c.detail}`).join("; ")}).` : "The self-test file lists no steps.";
    return { passed, note, claims };
}

// Plan-B gate for Tauri apps (D8 decision above): the self-test verdict with the client `ping` step
// always required, even when the caller's step list omits it. A missing or failed ping fails the
// gate ("not tested" / the app's own detail); no screenshot is looked for and none is claimed.
// mode is returned so a caller (check.js, D2) can record which gate judged the app.
export function tauriVerdict(text, required = []) {
    const need = required.some((s) => same(s, PING_STEP)) ? required : [PING_STEP, ...required];
    const v = verdict(text, need);
    return { ...v, mode: TAURI_SCREENSHOT_MODE, note: `Plan B (Tauri screenshot not gated): ${v.note}` };
}
