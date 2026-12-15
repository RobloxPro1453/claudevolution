// cv check: two more pictures — the layout must hold still between frame 120 and frame 360 (a sidebar that
// grew every frame passed the old one-picture check) and the app must draw in a narrow window. A scripted
// stand-in runner writes the PNG files: no build, no real program, no window.
import fs from "node:fs";
import path from "node:path";
import { eq, ok, test, tmpDir } from "./harness.js";
import { encodePng } from "../core/check/png.js";
import { diffShare } from "../core/check/image.js";
import { runChecks } from "../core/check/check.js";
import { checkFinalForm } from "../core/autonomy/office.js";
import { writeJson, writeText } from "../core/lib/util.js";
import { projectSelection } from "../core/skills/selection-state.js";

const W = 40, H = 30;

// A small picture. `half` changes the right half far enough that every such pixel counts as moved
// ("the sidebar widens every frame").
function picture({ half = false } = {}) {
    const rgba = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) {
        const o = i * 4, x = i % W, y = (i / W) | 0, moved = half && x >= W / 2;
        rgba[o] = moved ? 250 : (x * 6) & 255;
        rgba[o + 1] = moved ? 10 : (y * 8) & 255;
        rgba[o + 2] = moved ? 10 : 120;
        rgba[o + 3] = 255;
    }
    return { width: W, height: H, rgba };
}

// Stands in for the app: writes a PNG wherever --screenshot points and records the environment it got.
function fakeApp({ late = null } = {}) {
    const calls = [];
    const runProgram = async (_program, args, options = {}) => {
        const env = options.env || {}, at = args.indexOf("--screenshot");
        const file = at < 0 ? null : args[at + 1];
        calls.push({ file, frames: env.CV_SHOT_FRAMES, size: env.CV_SHOT_SIZE, hasPath: !!(env.PATH || env.Path) });
        if (file) fs.writeFileSync(file, encodePng(late && env.CV_SHOT_FRAMES === "360" ? late : picture()));
        return { code: 0, text: "", timedOut: false };
    };
    return { runProgram, calls };
}

const deps = (runProgram) => ({ program: { program: "x", args: [], why: "test" }, skipBuild: true, force: true, runProgram });
const shot = (round) => round.results.find((r) => r.id === "screenshot");

test("check: diffShare (aynı resim 0, yarısı değişmiş 0.5, farklı boyut 1)", () => {
    const a = picture(), b = picture({ half: true });
    eq(diffShare(a, a), 0, "aynı resim");
    eq(diffShare(a, b), 0.5, "yarısı değişmiş");
    eq(diffShare(a, { width: W + 1, height: H, rgba: new Uint8Array((W + 1) * H * 4) }), 1, "farklı boyut");
    // A change of 24 or less in every channel is noise, not a moved layout.
    const near = { width: W, height: H, rgba: Uint8Array.from(a.rgba) };
    for (let i = 0; i < W * H; i++) near.rgba[i * 4] = Math.min(255, near.rgba[i * 4] + 24);
    eq(diffShare(a, near), 0, "24 fark gürültü");
});

test("check: ölçüyü yok sayan uygulama çizim testini geçse de dar pencere kanıtı eksik kalır", async () => {
    const cfg = { root: tmpDir("drift-same"), check: {} };
    const { runProgram, calls } = fakeApp();
    const round = await runChecks(cfg, { deps: deps(runProgram) });
    const r = shot(round);
    eq([round.passed, r.passed], [true, true], "tur geçer");
    eq(r.visual?.status, "incomplete");
    eq(r.visual?.narrowVerified, false);
    ok(!r.claims.some(c => c.title === "Draws in a narrow window" && c.passed));
    eq(calls.length, 3, "bir resim + iki ek resim");
    ok(calls.some((c) => c.frames === "360" && c.hasPath), "CV_SHOT_FRAMES=360, ortam korunur");
    ok(calls.some((c) => c.size === "800x560"), "CV_SHOT_SIZE=800x560");
    ok(r.artifacts.includes(".evrim/state/checks/round-1/screenshot-late.png"), r.artifacts.join(", "));
    ok(r.artifacts.includes(".evrim/state/checks/round-1/screenshot-narrow.png"), r.artifacts.join(", "));
});

test("check: geç gelen resim yarısı farklı — kayma iddiası ve tur kalır", async () => {
    const cfg = { root: tmpDir("drift-moved"), check: {} };
    const { runProgram } = fakeApp({ late: picture({ half: true }) });
    const round = await runChecks(cfg, { deps: deps(runProgram) });
    const r = shot(round);
    eq([round.passed, r.passed], [false, false], "tur kalır");
    const drift = r.claims.find((c) => c.title === "Layout holds still (frame 120 vs 360)");
    ok(drift && !drift.passed && /50%/.test(drift.detail), JSON.stringify(drift));
    eq(r.visual?.status, "failed");
});

test("check: farklı genişlik ve referans görsel incelemeye hazır, otomatik kabul yok", async () => {
    const cfg = { root: tmpDir("visual"), kurulum: "tamam", check: { kind: "window" }, finalForm: { deliverable: "dist/app" } };
    writeText(path.join(cfg.root, "docs/ROADMAP.md"), "- [x] Edit");
    const app = path.join(cfg.root, "dist/app");
    writeText(app, "v1");
    const refs = path.join(cfg.root, "references/shots");
    fs.mkdirSync(refs, { recursive: true });
    const wide = { width: 1000, height: 600, rgba: Uint8Array.from({ length: 1000 * 600 * 4 }, (_, i) => i % 251) };
    const reference = encodePng(wide);
    fs.writeFileSync(path.join(refs, "main.png"), reference);
    const narrow = encodePng({ width: 800, height: 560, rgba: wide.rgba.slice(0, 800 * 560 * 4) });
    const run = async (_, args, options) => {
        fs.writeFileSync(args.at(-1), options.env?.CV_SHOT_SIZE ? narrow : reference);
        return { code: 0, text: "" };
    };
    const round = await runChecks(cfg, { deps: { skipBuild: true, runProgram: run } });
    const r = shot(round);
    eq(r.visual?.status, "ready-for-review");
    eq([r.visual.reference, r.visual.narrowVerified, r.similarity], ["references/shots/main.png", true, 100]);
    eq(checkFinalForm(cfg).done, false, "benzerlik kabul değildir");
    const review = { ...round.reviewTemplate, builder: "dev", reviewer: "owner", ownerVerdict: "accepted", observation: "dosya yeniden açıldı" };
    Object.assign(review.visual, { verdict: "accepted", design: "iki boyutta yazı okunuyor", interaction: "kaydet dosyayı yazdı", states: "boş dosyada odak editörde" });
    const file = path.join(cfg.root, ".evrim/state/checks/review.json");
    writeJson(file, review);
    eq(checkFinalForm(cfg).done, true);
    writeJson(file, { ...review, ownerVerdict: "rejected" });
    eq(checkFinalForm(cfg).done, false);
    writeJson(file, review);
    writeText(app, "v2");
    eq(checkFinalForm(cfg).done, false, "çıktı değişti");
    writeText(app, "v1");
    eq(checkFinalForm(cfg).done, true);
    fs.writeFileSync(path.join(cfg.root, r.artifacts[2]), reference);
    eq(checkFinalForm(cfg).done, false, "görüntü değişti");
    const changed = await runChecks(cfg, { deps: { skipBuild: true, runProgram: run } });
    eq(changed.kept, undefined, "değişmiş ekran görüntüsü yeniden alınmalı");
    fs.unlinkSync(path.join(refs, "main.png"));
    cfg.check.referenceGate = 80;
    const missing = await runChecks(cfg, { deps: deps(run) });
    ok(!missing.passed, "açık referans şartı görsel olmadan geçemez");
});

test("teslim: görsel proje kendi testini geçse de kullanıcı kabulü bekler, HTTP hizmeti ekran istemez", async () => {
    const root = tmpDir("visual-project"), cfg = { root, kurulum: "tamam", check: { kind: "project", surface: "visual" }, test: ["node", "--version"] };
    writeText(path.join(root, "docs/ROADMAP.md"), "- [x] İş");
    ok((await runChecks(cfg)).passed);
    eq(checkFinalForm(cfg).done, false);
    cfg.check = { kind: "web", surface: "nonvisual" };
    const lastRound = () => ({ passed: true, results: [{ id: "web", passed: true }] });
    eq(checkFinalForm(cfg, null, { lastRound }).done, true);
});

test("teslim: web çıktısının stili değişince önceki inceleme ve teknik tur geçersiz", async () => {
    const root = tmpDir("web-style"), css = path.join(root, "dist/assets/main.css");
    const cfg = { root, check: { kind: "web" }, finalForm: { deliverable: "dist/index.html", verifyCmd: ["node", "--version"] } };
    writeText(path.join(root, "dist/index.html"), '<link rel="stylesheet" href="assets/main.css">');
    writeText(css, "body { color: red }");
    const first = await runChecks(cfg);
    ok(first.passed);
    writeText(css, "body { color: tan }");
    const second = await runChecks(cfg);
    eq(second.kept, undefined);
    ok(first.reviewTemplate.sourceHash !== second.reviewTemplate.sourceHash);
});

test("check: başarısız derleme ilk çalıştırma sayılmaz, sonraki tur ilk başarıyı korur", async () => {
    const cfg = { root: tmpDir("timing"), check: {}, build: ["build"] };
    const { runProgram } = fakeApp();
    const run = (at, code) => runChecks(cfg, { now: new Date(at), deps: { ...deps(runProgram), skipBuild: false, runProgram: async (p, a, o) => p === "build" ? { code, text: "" } : runProgram(p, a, o) } });
    const first = await run(100000, 1);
    eq(first.timing?.firstWorkingAt, null);
    const working = await run(110000, 0);
    ok(working.timing?.buildMs >= 0 && working.timing.firstWorkingMs >= 10000, "başlangıçtan ilk çalışmaya kadar geçen süre");
    const again = await run(130000, 0);
    eq(again.timing.firstWorkingAt, working.timing.firstWorkingAt);
});

test("check: kayıtlı görevde başlangıç seçim zamanıdır, farklı iş eski başarıyı devralmaz", async () => {
    const cfg = { root: tmpDir("task-time"), check: {} }, task = "Markdown okuyucu";
    fs.mkdirSync(path.join(cfg.root, ".evrim"));
    fs.writeFileSync(path.join(cfg.root, ".evrim/config.json"), "{}");
    projectSelection(cfg.root, task, { persist: true });
    const { runProgram } = fakeApp();
    const opts = { now: new Date(Date.now() + 60000), deps: { ...deps(runProgram), force: false } };
    const r = await runChecks(cfg, { ...opts, task });
    ok(r.timing.firstWorkingMs >= 60000, "seçim ile kontrol arası süre dahil");
    const kept = await runChecks(cfg, { ...opts, task });
    eq(kept.kept, 1);
    eq(kept.timing.buildMs, null);
    projectSelection(cfg.root, "başka iş", { persist: true });
    const other = await runChecks(cfg, { ...opts, task: "başka iş" });
    eq(other.kept, undefined);
    ok(other.timing.taskHash !== r.timing.taskHash, "işler ayrı");
});
