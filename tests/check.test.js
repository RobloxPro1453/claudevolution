// ProMax M3: desktop app checks (cv check), pictures, self-test, program choice, licence modes. No network,
// no model: a scripted stand-in app (a small Node/Deno script) plays the program.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { Buffer } from "node:buffer";
import { pathToFileURL } from "node:url";
import { eq, ok, test, throws, tmpDir } from "./harness.js";
import { git, readJson, writeJson, writeText } from "../core/lib/util.js";
import { loadConfig, validate } from "../core/lib/config.js";
import { init } from "../core/cli/init.js";
import { decodePng, encodePng, parseIco, pngToIco, pngsToIco } from "../core/check/png.js";
import { isBlank, likeness, resize, similarity } from "../core/check/image.js";
import { verdict } from "../core/check/selftest.js";
import { builtProgram, cargoPrograms, readToml } from "../core/check/program.js";
import { iconCheck, isConsoleProgram, runChecks, staleExeCheck, summary } from "../core/check/check.js";
import { detectLicense } from "../core/reference/license.js";
import { delivered } from "../core/intent/intent.js";
import { migrate, planUpdate } from "../core/cli/migrate.js";

const solid = (w, h, v = 200) => ({ width: w, height: h, rgba: new Uint8Array(w * h * 4).fill(v) });
function gradient(w, h, phase = 0) {
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; rgba[o] = (x * 255 / w + phase) & 255; rgba[o + 1] = (y * 255 / h) | 0; rgba[o + 2] = ((x ^ y) * 4) & 255; rgba[o + 3] = 255; }
    return { width: w, height: h, rgba };
}

test("check: PNG okuma/yazma (beş süzgeç), boş ekran ve benzerlik ölçüsü", () => {
    const img = gradient(37, 21);
    eq(Buffer.from(decodePng(encodePng(img)).rgba).equals(Buffer.from(img.rgba)), true, "RGBA gidiş-dönüş");
    // Every filter, written by hand (filter byte f on each row, RGB 8-bit), must decode to the same pixels.
    const w = 5, h = 4, rgb = Buffer.alloc(w * h * 3);
    for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 37) & 255;
    for (const f of [0, 1, 2, 3, 4]) {
        const raw = Buffer.alloc((w * 3 + 1) * h);
        for (let y = 0; y < h; y++) {
            raw[y * (w * 3 + 1)] = f;
            for (let x = 0; x < w * 3; x++) {
                const v = rgb[y * w * 3 + x], a = x >= 3 ? rgb[y * w * 3 + x - 3] : 0, b = y ? rgb[(y - 1) * w * 3 + x] : 0, c = x >= 3 && y ? rgb[(y - 1) * w * 3 + x - 3] : 0;
                const p = a + b - c, pr = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
                raw[y * (w * 3 + 1) + 1 + x] = (v - [0, a, b, (a + b) >> 1, pr][f]) & 255;
            }
        }
        const png = encodePng(solid(w, h)); // reuse the signature and IHDR layout, then swap colour type and data
        const ihdr = png.subarray(8, 33);
        const hdr = Buffer.from(ihdr); hdr[17] = 2; // colour type RGB
        const crc = (t, d) => { let c = 0xffffffff; for (const x of Buffer.concat([Buffer.from(t), d])) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xffffffff) >>> 0; };
        const chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(t, 4, "latin1"); d.copy(o, 8); o.writeUInt32BE(crc(t, d), 8 + d.length); return o; };
        const body = hdr.subarray(8, 21);
        const file = Buffer.concat([png.subarray(0, 8), chunk("IHDR", body), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
        const got = decodePng(file);
        const back = Buffer.alloc(w * h * 3);
        for (let i = 0; i < w * h; i++) { back[i * 3] = got.rgba[i * 4]; back[i * 3 + 1] = got.rgba[i * 4 + 1]; back[i * 3 + 2] = got.rgba[i * 4 + 2]; }
        eq(back.equals(rgb), true, `süzgeç ${f}`);
    }
    eq([isBlank(solid(800, 600)), isBlank(gradient(800, 600))], [true, false], "tek renk boş sayılır");
    eq(similarity(gradient(100, 60), gradient(100, 60)), 1);
    const inv = gradient(100, 60); for (let i = 0; i < inv.rgba.length; i += 4) for (let k = 0; k < 3; k++) inv.rgba[i + k] = 255 - inv.rgba[i + k];
    ok(similarity(gradient(100, 60), inv) < 0.5, "ters çevrilmiş resim düşük puan");
    const inv2 = gradient(320, 180); for (let i = 0; i < inv2.rgba.length; i += 4) for (let k = 0; k < 3; k++) inv2.rgba[i + k] = 255 - inv2.rgba[i + k];
    ok(likeness(gradient(320, 180), inv2) < 70, "ters resim aynı sayılmaz");
    const g640 = gradient(640, 360);
    ok(likeness(g640, resize(g640, 1280, 720)) >= 95, "büyütülmüş aynı resim neredeyse aynı");
    eq(likeness(g640, g640), 100);
    eq(resize(solid(4, 4, 10), 2, 2).rgba[0], 10);
});

test("check: self-test hükmü (eksik adım 'not tested'; başarısız adım asla geçmez — kaynaktaki ters mantık E18)", () => {
    const req = ["create", "save", "reopen"];
    const all = verdict(JSON.stringify({ version: 1, steps: [{ step: "Create", passed: true, detail: "note a" }, { step: "save", passed: true }, { step: "reopen", passed: true }, { step: "export", passed: true }] }), req);
    eq([all.passed, all.claims.length], [true, 4]);
    const part = verdict(JSON.stringify({ steps: [{ step: "create", passed: true }, { step: "save", passed: false, detail: "file empty" }] }), req);
    eq([part.passed, part.claims.map((c) => [c.passed, c.detail])], [false, [[true, ""], [false, "file empty"], [false, "not tested"]]]);
    ok(/2 of 3 steps fail/.test(part.note), part.note);
    eq(verdict("{}", req).passed, false);
    ok(/version 2/.test(verdict(JSON.stringify({ version: 2, steps: [] }), req).note));
    eq(verdict(JSON.stringify({ steps: [] }), []).passed, false, "adımsız rapor geçmez");
});

test("check: başlatılacak program Cargo bildiriminden seçilir, en yeni dosyadan değil", () => {
    const app = tmpDir("cargo-ws");
    writeText(path.join(app, "Cargo.toml"), "[workspace]\nmembers = [\n  \"crates/*\",\n  \"tools\",\n]\n");
    writeText(path.join(app, "crates/core/Cargo.toml"), "[package]\nname = \"core\"\n[dependencies]\nserde = \"1\"\n");
    writeText(path.join(app, "crates/gui/Cargo.toml"), "[package]\nname = \"notlar\"\n\n[[bin]]\nname = \"notlar\"\n\n[target.'cfg(windows)'.dependencies]\neframe = { version = \"0.31\" }\n");
    writeText(path.join(app, "tools/Cargo.toml"), "[package]\nname = \"gen\"\n");
    writeText(path.join(app, "tools/src/main.rs"), "fn main(){}\n");
    eq(cargoPrograms(app), ["notlar", "gen"], "pencere paketi önce");
    eq(readToml("[package]\nname = \"x\" # yorum\ndefault-run = \"y\"\n").package, { name: "x", "default-run": "y" });
    const ext = process.platform === "win32" ? ".exe" : "";
    writeText(path.join(app, "target/release/notlar" + ext), "MZ");
    writeText(path.join(app, "target/debug/gen" + ext), "MZ newer");
    const t = Date.now() / 1000;
    fs.utimesSync(path.join(app, "target/release/notlar" + ext), t - 100, t - 100);
    eq(path.basename(builtProgram(app)), "notlar" + ext, "bildirilen pencere programı, daha yeni araç değil");
    eq(isConsoleProgram(process.execPath), process.platform === "win32", "node.exe konsol programıdır");
});

function appProject(label, mode) {
    const dir = tmpDir(label);
    git(["init", "-q", "-b", "main"], dir);
    for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], dir);
    init(dir, { name: label });
    const png = pathToFileURL(path.resolve("core/check/png.js")).href;
    writeText(path.join(dir, "app.mjs"), `import fs from "node:fs";\nimport process from "node:process";\nimport { encodePng } from ${JSON.stringify(png)};\nconst a = process.argv, mode = ${JSON.stringify(mode)};\nconst at = (f) => { const i = a.indexOf(f); return i < 0 ? null : a[i + 1]; };\nif (at("--screenshot") && mode !== "nohandler") { const w = 320, h = 200, rgba = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { const v = mode === "blank" ? 40 : (i % w) & 255; rgba.set([v, v ^ 90, 128, 255], i * 4); } fs.writeFileSync(at("--screenshot"), encodePng({ width: w, height: h, rgba })); }\nif (at("--self-test") && mode !== "nohandler") fs.writeFileSync(at("--self-test"), JSON.stringify({ version: 1, steps: [{ step: "create", passed: true, detail: "note made" }, { step: "save", passed: mode !== "nosave", detail: mode === "nosave" ? "nothing on disk" : "12 bytes" }] }));\n`);
    const cfgFile = path.join(dir, ".evrim/config.json"), c = readJson(cfgFile);
    c.check = { ...c.check, kind: "window", program: [process.execPath, ...(process.versions.deno ? ["run", "-A"] : []), "app.mjs"], selfTest: { steps: ["create", "save"] }, runSeconds: 60 };
    writeJson(cfgFile, c);
    git(["add", "-A"], dir); git(["commit", "-qm", "app"], dir);
    return loadConfig(dir);
}

test("karma kanıt: uygulamanın kaydetme sınaması ile metin örneği birlikte geçer", async () => {
    const cfg = appProject("mixed-cases", "good");
    const criteria = ["[E:no-data-loss] Kaydet", "[E:blank] Boş girdiyi koru"];
    cfg.finalForm.criteria = criteria;
    cfg.check.cases = [{ id: "blank", input: "", expected: "" }];
    cfg.check.exampleCmd = ["node", "-e", "console.log(process.env.CV_EXAMPLE_INPUT)"];
    writeText(path.join(cfg.root, "docs/INTENT.md"), criteria.join("\n"));
    const r = await runChecks(cfg);
    ok(r.passed, summary(r));
    eq(delivered(cfg, r).totals.pass, 2);
    r.results = r.results.filter(item => item.id !== "self-test");
    eq(delivered(cfg, r).totals.untried, 1, "yalnız ayarda yazılı olması yeterli değil");
});

test("check: uçtan uca tur — çizen uygulama geçer, değişmeyince sonuç geçerli kalır, boş ekran ve eksik self-test kalır", async () => {
    const cfg = appProject("app-good", "good");
    eq(validate(cfg).errors, []);
    const r1 = await runChecks(cfg);
    ok(r1.passed, summary(r1));
    // A Windows .exe program also gets the single-exe result (no stray DLL), appended last.
    const exe = process.platform === "win32" ? ["single-exe"] : [];
    eq([r1.round, r1.results.map((r) => r.id), r1.program.why], [1, ["screenshot", "self-test", ...exe], "check.program"]);
    ok(fs.existsSync(path.join(cfg.root, ".evrim/state/checks/round-1/check.json")) && fs.existsSync(path.join(cfg.root, ".evrim/state/checks/round-1/screenshot.png")));
    const r2 = await runChecks(cfg);
    eq([r2.round, r2.kept, r2.passed], [2, 1, true], "hiçbir şey değişmedi: tur 1 geçerli");
    writeText(path.join(cfg.root, "src.txt"), "değişiklik\n");
    eq((await runChecks(cfg)).kept, undefined, "içerik değişince yeniden koşar");
    eq((await runChecks(cfg, { self: true })).round, 0, "--self tur 0");

    const blank = appProject("app-blank", "blank");
    const rb = await runChecks(blank);
    eq([rb.passed, rb.results[0].passed], [false, false]);
    ok(/blank/.test(rb.results[0].note));
    const nosave = appProject("app-nosave", "nosave");
    const rn = await runChecks(nosave);
    ok(!rn.passed && rn.results[1].claims.some((c) => c.title === "Self-test: save" && !c.passed && c.detail === "nothing on disk"), summary(rn));
    const rr = await runChecks(nosave);
    ok(!rr.kept, "başarısız tur saklanmaz, yeniden koşar");
});

test("check(V3): işleyici yokken SETUP sınıfı (tur geçmez ama neden ayrı), bayat exe kapısı içerideki exe'yi yakalar dışarıdakini değil", async () => {
    const cfg = appProject("app-setup", "nohandler");
    const r = await runChecks(cfg);
    eq(r.passed, false);
    eq(r.setupNeeded, ["screenshot", "self-test"]);
    ok(r.results.filter((x) => x.mode === "setup-needed").every((x) => x.confidence === "setup-needed"));
    ok(/kurulum gerekli/.test(summary(r)), summary(r));
    ok(/SETUP NEEDED/.test(r.results[0].note));

    const dir = tmpDir("stale-exe");
    git(["init", "-q", "-b", "main"], dir);
    init(dir, { name: "stale" });
    const exe = path.join(dir, "target", "release", "app.exe");
    writeText(path.join(dir, "src", "main.rs"), "fn main(){}\n");
    writeText(exe, "MZ");
    const t = Date.now() / 1000;
    fs.utimesSync(path.join(dir, "src", "main.rs"), t + 100, t + 100);
    fs.utimesSync(exe, t, t);
    const cfg2 = { root: dir, codePaths: ["src"] };
    const stale = staleExeCheck(cfg2, { program: exe });
    eq([stale.id, stale.passed], ["stale-exe", false]);
    ok(/STALE/.test(stale.note) && /main\.rs/.test(stale.note), stale.note);
    fs.utimesSync(exe, t + 200, t + 200);
    eq(staleExeCheck(cfg2, { program: exe }).passed, true);
    eq(staleExeCheck(cfg2, { program: path.join(dir, "..", "disarida.exe") }), null, "kök dışı exe yargılanmaz");
    eq(staleExeCheck(cfg2, { program: "app.mjs" }), null);
});

test("check: lisans kipleri (uyarla / yalnız fikir / clean-room) ve M3 göçü (check bloğu eski projeye gelir)", () => {
    const d = (files) => { const dir = tmpDir("lic"); for (const [f, t] of Object.entries(files)) writeText(path.join(dir, f), t); return dir; };
    eq(detectLicense(d({ LICENSE: "Permission is hereby granted, free of charge, to any person obtaining a copy" })).mode, "adapt");
    eq(detectLicense(d({ "Cargo.toml": "[package]\nlicense = \"MIT OR Apache-2.0\"\n" })).ids, ["MIT", "Apache-2.0"]);
    eq(detectLicense(d({ COPYING: "GNU GENERAL PUBLIC LICENSE\n Version 3, 29 June 2007" })).mode, "ideas-only");
    eq(detectLicense(d({ "package.json": JSON.stringify({ license: "MPL-2.0" }) })).mode, "ideas-only", "MPL dosya düzeyinde copyleft");
    eq(detectLicense(d({ "README.md": "closed" })).mode, "clean-room");

    const cfg = appProject("mig-check", "good");
    const own = readJson(path.join(cfg.root, ".evrim/config.json"));
    delete own.check;
    writeJson(path.join(cfg.root, ".evrim/config.json"), own);
    git(["add", "-A"], cfg.root); git(["commit", "-qm", "old"], cfg.root);
    const p = planUpdate(cfg.root);
    ok(p.items.find((i) => i.rel === ".evrim/config.json").added.includes("check"));
    migrate(cfg.root, p);
    eq(readJson(path.join(cfg.root, ".evrim/config.json")).check.kind, "auto");
});

test("check: ajan run(check) ile kendi uygulamasına bakar; görüntü yalnız görebilen sağlayıcıya, kullanıcı mesajında gider (E4)", async () => {
    const agent = await import("../core/delegate/agent.js");
    const cfg = appProject("agent-check", "good");
    cfg.delegate.providers.deepseek.vision = true;
    const ctx = { cfg, wt: cfg.root, readRoot: cfg.root, plugins: [], track: { clock: 0, lastWrite: 0, seen: new Map() } };
    ctx.kit = agent.makeTools(ctx);
    let step = 0, seen = null;
    const fake = async (_c, messages) => {
        step++;
        if (step === 2) seen = messages[messages.length - 1];
        const call = step === 1 ? ["run", { command: "check" }] : ["finish", { status: "blocked", report: "x" }];
        return { message: { content: "", tool_calls: [{ id: "c" + step, type: "function", function: { name: call[0], arguments: JSON.stringify(call[1]) } }] }, cost: 0, tokens: { hit: 0, miss: 0, out: 0 } };
    };
    const msgs = [{ role: "system", content: "s" }, { role: "user", content: "u" }];
    await agent.loop(ctx, msgs, "k", ctx.kit.taskTools, 5, 1, "finish", fake);
    const tool = msgs.find((m) => m.role === "tool");
    ok(/^exit 0\ncv check · tur 0/.test(tool.content), tool.content.slice(0, 200));
    ok(seen && seen.role === "user" && Array.isArray(seen.content) && seen.content[1].image_url.detail === "low" && seen.content[1].image_url.url.startsWith("data:image/png;base64,"), "görüntü kullanıcı mesajında, düşük ayrıntı");
    cfg.delegate.providers.deepseek.vision = false;
    const msgs2 = [{ role: "system", content: "s" }, { role: "user", content: "u" }];
    step = 0;
    await agent.loop(ctx, msgs2, "k", ctx.kit.taskTools, 5, 1, "finish", fake);
    ok(!msgs2.some((m) => Array.isArray(m.content)), "görmeyen sağlayıcıya resim gitmez");
});

// --- D2: cv check Tauri uyarlaması (src-tauri yolu, WebView2Loader, katman dizini; paralel D1 iskeletini varsayar) ---
import { layersCheck, singleExeCheck } from "../core/check/check.js";
import { companionDlls, importedDlls, strayDlls } from "../core/check/pe.js";
import { programFor, tauriDir } from "../core/check/program.js";

const tauriManifest = (name) => `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2021"\n\n[lib]\nname = "${name}_lib"\ncrate-type = ["staticlib", "cdylib", "rlib"]\n\n[build-dependencies]\ntauri-build = "2"\n\n[dependencies]\ntauri = { version = "2", features = ["custom-protocol"] }\nserde = "1"\n`;

test("check(D2): Tauri programı src-tauri altında bulunur (kökte Cargo.toml yok); en yeni yardımcı exe seçilmez", () => {
    const app = tmpDir("tauri-prog");
    writeText(path.join(app, "src-tauri/Cargo.toml"), tauriManifest("defter"));
    writeText(path.join(app, "src-tauri/src/main.rs"), "fn main() { defter_lib::run() }\n");
    writeText(path.join(app, "src-tauri/src/lib.rs"), "pub fn run() {}\n");
    writeText(path.join(app, "src-tauri/tauri.conf.json"), JSON.stringify({ productName: "Defter" }));
    const ext = process.platform === "win32" ? ".exe" : "";
    writeText(path.join(app, `src-tauri/target/release/defter${ext}`), "MZ");
    // Daha yeni bir yardımcı exe: manifestin adı olmadığı için program sayılmaz.
    writeText(path.join(app, `src-tauri/target/release/yardimci${ext}`), "MZ newer");
    const t = Date.now() / 1000;
    fs.utimesSync(path.join(app, `src-tauri/target/release/defter${ext}`), t - 100, t - 100);
    eq(tauriDir(app), path.join(app, "src-tauri"));
    eq(cargoPrograms(app), ["defter"], "src-tauri manifesti programı söyler");
    const built = builtProgram(app);
    eq(path.basename(built), "defter" + ext, "bildirilen Tauri programı, daha yeni yardımcı değil");
    ok(built.includes(path.join("src-tauri", "target", "release")), built);
    const pf = programFor({ root: app, check: {}, finalForm: {} });
    eq([path.basename(pf.program), pf.why], ["defter" + ext, "src-tauri/Cargo.toml"]);
});

test("check(D2): derleme zinciri — build (npm run tauri build) sonrası program src-tauri/target altından bulunur, katman src-tauri/src taranır", async () => {
    const dir = tmpDir("tauri-round");
    git(["init", "-q", "-b", "main"], dir);
    for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], dir);
    init(dir, { name: "tauri-round" });
    const cfgFile = path.join(dir, ".evrim/config.json"), c = readJson(cfgFile);
    c.build = ["npm", "run", "tauri", "build"];
    c.check = { ...c.check, kind: "window", enabled: false, program: null, selfTest: { steps: [] } };
    c.finalForm = { ...c.finalForm, deliverable: null };
    writeJson(cfgFile, c);
    writeText(path.join(dir, "src-tauri/Cargo.toml"), tauriManifest("defter"));
    writeText(path.join(dir, "src-tauri/src/main.rs"), "fn main() {}\n");
    writeText(path.join(dir, "src-tauri/src/engine.rs"), "pub fn add(a: i32, b: i32) -> i32 { a + b }\n");
    writeText(path.join(dir, "src-tauri/src/ui.rs"), "pub fn draw() {}\n");
    writeText(path.join(dir, "package.json"), JSON.stringify({ scripts: { tauri: "tauri" } }));
    git(["add", "-A"], dir); git(["commit", "-qm", "tauri app"], dir);
    const ext = process.platform === "win32" ? ".exe" : "";
    const exe = path.join(dir, "src-tauri/target/release/defter" + ext);
    const calls = [];
    const fake = async (prog, args) => {
        calls.push([prog, ...args].join(" "));
        if (prog === "npm") writeText(exe, "MZ"); // sahte tauri build: exe'yi yerine koyar
        return { code: 0, text: "", timedOut: false };
    };
    const r = await runChecks(loadConfig(dir), { deps: { runProgram: fake, force: true } });
    eq(calls, ["npm run tauri build"], "derleme komutu kökten aynen koşar");
    eq(r.results.find((x) => x.id === "build").passed, true);
    eq([r.program.file, r.program.why], [`src-tauri/target/release/defter${ext}`, "src-tauri/Cargo.toml"], "program build sonrası src-tauri altından bulunur");
    const layers = r.results.find((x) => x.id === "layers");
    ok(layers && layers.passed, JSON.stringify(r.results.map((x) => [x.id, x.passed, x.note])));
});

test("check(D2): katman taraması src-tauri/src altını tarar (ihlal orada yakalanır); kök src düzeni bozulmaz", () => {
    const dir = tmpDir("tauri-layers");
    eq(layersCheck(dir), null, "motor dosyası yoksa denetim yok");
    writeText(path.join(dir, "src-tauri/src/engine.rs"), "// tauri::Builder yorumda\npub fn add() {}\n");
    writeText(path.join(dir, "src-tauri/src/ui.rs"), "pub fn draw() {}\n");
    eq(layersCheck(dir).passed, true);
    writeText(path.join(dir, "src-tauri/src/engine/io.rs"), "pub fn save() { std::fs::write(\"a\", \"b\").unwrap(); }\n");
    writeText(path.join(dir, "src-tauri/src/ui.rs"), "fn x() { let _ = std::fs::read(\"a\"); }\n");
    const r = layersCheck(dir);
    eq([r.passed, r.claims.filter((x) => !x.passed).map((x) => x.title.split(":")[0])], [false, ["src-tauri/src/engine/io.rs", "src-tauri/src/ui.rs"]]);
    const egui = tmpDir("egui-layers");
    writeText(path.join(egui, "src/engine.rs"), "pub fn add() {}\n");
    writeText(path.join(egui, "src/ui.rs"), "fn x() { let _ = std::fs::read(\"a\"); }\n");
    eq([layersCheck(egui).passed, layersCheck(egui).claims.filter((x) => !x.passed).map((x) => x.title.split(":")[0])], [false, ["src/ui.rs"]], "egui kök src düzeni aynen çalışır");
});

// Minimal PE32+ image importing the given DLL names (layout mirrors tests/pe.test.js, kept local: D2 owns only this file's tail).
function peWithImports(second) {
    const b = Buffer.alloc(0x300);
    b.write("MZ", 0, "latin1");
    b.writeUInt32LE(0x40, 0x3c);
    b.write("PE\0\0", 0x40, "latin1");
    b.writeUInt16LE(1, 0x46);
    b.writeUInt16LE(240, 0x54); // SizeOfOptionalHeader (PE32+)
    b.writeUInt16LE(0x20b, 0x58);
    b.writeUInt32LE(16, 0x58 + 108);
    b.writeUInt32LE(0x1040, 0x58 + 112 + 8);
    const sec = 0x58 + 240;
    b.write("data", sec, "latin1");
    b.writeUInt32LE(0x200, sec + 8);
    b.writeUInt32LE(0x1000, sec + 12);
    b.writeUInt32LE(0x200, sec + 16);
    b.writeUInt32LE(0x200, sec + 20);
    b.writeUInt32LE(0x1080, 0x240 + 12);
    b.writeUInt32LE(0x10a0, 0x240 + 20 + 12);
    b.write("KERNEL32.dll\0", 0x280, "latin1");
    b.write(second + "\0", 0x2a0, "latin1");
    return b;
}

test("check(D2): PE denetimi WebView2Loader bilgisini danışma amaçlı verir — yanında olsun ya da olmasın kapı değildir (K40), statik-CRT tavsiyesi vermez", () => {
    const dir = tmpDir("tauri-pe");
    const names = importedDlls(peWithImports("WebView2Loader.dll"));
    eq(names, ["kernel32.dll", "webview2loader.dll"]);
    eq(companionDlls(names), ["webview2loader.dll"]);
    ok(strayDlls(names).includes("webview2loader.dll"), "Windows'un taşımadığı DLL stray sayılmaya devam eder");
    const exe = path.join(dir, "defter.exe");
    fs.writeFileSync(exe, peWithImports("WebView2Loader.dll"));
    const missing = singleExeCheck({ program: exe });
    eq(missing.passed, true, missing.note);
    ok(missing.note.includes("webview2loader.dll") && missing.note.includes("WebView2Loader.dll beside the .exe"), missing.note);
    ok(!/crt-static/.test(missing.note), "WebView2Loader yokluğunda statik C çalışma zamanı tavsiyesi verilmez: " + missing.note);
    writeText(path.join(dir, "webview2loader.dll"), "MZ");
    const present = singleExeCheck({ program: exe });
    eq(present.passed, true, present.note);
    ok(/webview2loader\.dll.*next to the \.exe/.test(present.note), present.note);
    // Başka bir stray DLL'de statik CRT tavsiyesi bilgi notunda aynen durur; sonuç yine danışmadır (K40).
    const other = path.join(dir, "diger.exe");
    fs.writeFileSync(other, peWithImports("libunwind.dll"));
    const missed = singleExeCheck({ program: other });
    eq(missed.passed, true);
    ok(/crt-static/.test(missed.note) && missed.note.includes("libunwind.dll"), missed.note);
});

// --- D3: kind:"web" (appended block; the coordinator merges this with D2's check.test.js block) ---
const webCmd = (file) => [process.execPath, ...(process.versions.deno ? ["run", "-A"] : []), file];
function webProject(label, files, tune) {
    const dir = tmpDir(label);
    git(["init", "-q", "-b", "main"], dir);
    for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], dir);
    init(dir, { name: label });
    for (const [rel, text] of Object.entries(files)) writeText(path.join(dir, rel), text);
    const cfgFile = path.join(dir, ".evrim/config.json"), c = readJson(cfgFile);
    c.check = { ...c.check, kind: "web", program: null, runSeconds: 30 };
    c.build = null; c.test = null;
    c.finalForm = { deliverable: "dist/index.html", verifyCmd: null, criteria: [] };
    if (tune) tune(dir, c);
    writeJson(cfgFile, c);
    git(["add", "-A"], dir); git(["commit", "-qm", "web app"], dir);
    return loadConfig(dir);
}
const webPidFile = (root) => path.join(root, ".evrim/state/web-server.json");
const pidDead = (pid) => { try { process.kill(pid, 0); return false; } catch (_) { return true; } };
async function portClosed(url) { try { await fetch(url); return false; } catch (_) { return true; } }

test("check D3: kind:web config'de kabul edilir, bilinmeyen kind reddedilir; health.js turu geçer ve saklanır", async () => {
    const cfg = webProject("web-static", {
        "dist/index.html": '<!doctype html><html><head><link rel="stylesheet" href="style.css"></head><body>merhaba<script src="app.js"></script></body></html>\n',
        "dist/app.js": "console.log(1);\n",
        "dist/style.css": "body{margin:0}\n",
    });
    eq(validate(cfg).errors.filter((e) => /check\.kind/.test(e)), [], "kind:web validation'dan geçer");
    ok(validate({ ...cfg, check: { ...cfg.check, kind: "webb" } }).errors.some((e) => /check\.kind/.test(e)), "bilinmeyen kind hâlâ reddedilir");
    const r1 = await runChecks(cfg);
    ok(r1.passed, summary(r1));
    eq(r1.results.map((r) => r.id), ["web"], "web turu yalnız web sonucu verir (screenshot/self-test yok)");
    ok(r1.results[0].claims.some((c) => c.title === "GET / 200" && c.passed), "health iddiaları tura girdi");
    const r2 = await runChecks(cfg);
    eq([r2.round, r2.kept, r2.passed], [2, 1, true], "hiçbir şey değişmedi: web turu da geçerli kalır");
});

test("check D3: health referans asset'i bulamazsa web turu kalır", async () => {
    const cfg = webProject("web-missing-asset", {
        "dist/index.html": '<!doctype html><html><body>x<script src="missing.js"></script></body></html>\n',
    });
    const r = await runChecks(cfg);
    eq([r.passed, r.results.map((x) => x.id)], [false, ["web"]]);
    ok(r.results[0].claims.some((c) => c.title === "referenced-assets" && !c.passed), summary(r));
});

test("check D3: check.program server'ı PORT ile başlar, verifyCmd CV_CHECK_URL ile sınar, tur sonunda süreç ve port sızıntısı kalmaz", async () => {
    const server = [
        'import fs from "node:fs";', 'import http from "node:http";', 'import path from "node:path";',
        'const i = process.argv.indexOf("--pid-file"), pidFile = i < 0 ? null : process.argv[i + 1];',
        'const port = Number(process.env.PORT || process.env.CV_CHECK_PORT);',
        'if (pidFile) { fs.mkdirSync(path.dirname(pidFile), { recursive: true }); fs.writeFileSync(pidFile, JSON.stringify({ pid: process.pid, port, url: `http://127.0.0.1:${port}/` })); }',
        'http.createServer((req, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end("<!doctype html><html><body>web-ok</body></html>"); }).listen(port, "127.0.0.1");',
    ].join("\n") + "\n";
    const verify = [
        'const url = process.env.CV_CHECK_URL || ""; let ok = false, detail = "";',
        'import fs from "node:fs"; fs.appendFileSync(".evrim/calls", "x");',
        'try { const r = await fetch(url); const b = await r.text(); ok = r.status === 200 && b.includes("web-ok"); detail = "HTTP " + r.status; } catch (e) { detail = String((e && e.message) || e); }',
        'if(process.env.CV_TEST_REPORT) fs.writeFileSync(process.env.CV_TEST_REPORT,JSON.stringify({steps:[{step:"home",passed:ok,detail}]}));',
        'console.log(JSON.stringify({ ok, mode: "web", url, checks: [{ name: "GET / web-ok", ok, detail }] }));',
        'process.exitCode = ok ? 0 : 1;',
    ].join("\n") + "\n";
    const cfg = webProject("web-server", { "server.mjs": server, "verify.mjs": verify }, (dir, c) => {
        c.check.program = [...webCmd("server.mjs"), "--pid-file", webPidFile(dir)];
        c.finalForm.verifyCmd = webCmd("verify.mjs");
        c.finalForm.deliverable = null;
    });
    const r = await runChecks(cfg);
    ok(r.passed, summary(r));
    eq(r.results.map((x) => x.id), ["web"]);
    ok(r.results[0].claims.some((c) => c.title === "GET / web-ok" && c.passed), summary(r));
    const seen = readJson(webPidFile(cfg.root));
    ok(seen && seen.pid && seen.port, "server pid/port dosyası yazdı");
    eq(pidDead(seen.pid), true, "server süreci tur sonunda öldü (sızıntı yok)");
    eq(await portClosed(seen.url), true, "server portu tur sonunda kapalı");
    cfg.test = cfg.finalForm.verifyCmd;
    cfg.check.testSteps = ["home"];
    cfg.finalForm.criteria = ["[E:home] Ana sayfa açılır"];
    cfg.kurulum = "tamam";
    cfg.check.surface = "nonvisual";
    writeText(path.join(cfg.root, cfg.docs.roadmap), "- [x] Web");
    const shared = await runChecks(cfg);
    const { checkFinalForm } = await import("../core/autonomy/office.js");
    ok(checkFinalForm(cfg).done, "doğrulama sunucu kapandıktan sonra yeniden çalıştırılmamalı");
    eq(fs.readFileSync(path.join(cfg.root, ".evrim/calls"), "utf8"), "xx", "her turda yalnız sunucu açıldıktan sonra bir kez");
    ok(shared.passed && shared.results.find(x => x.id === "test-steps")?.passed, summary(shared));
});

test("check D3: hiç cevap vermeyen server runSeconds ile sınırlanır ve yine de öldürülür", async () => {
    const hang = [
        'import fs from "node:fs";', 'import path from "node:path";',
        'const i = process.argv.indexOf("--pid-file"), pidFile = i < 0 ? null : process.argv[i + 1];',
        'const port = Number(process.env.PORT || process.env.CV_CHECK_PORT);',
        'if (pidFile) { fs.mkdirSync(path.dirname(pidFile), { recursive: true }); fs.writeFileSync(pidFile, JSON.stringify({ pid: process.pid, port })); }',
        'setInterval(() => {}, 1000);',
    ].join("\n") + "\n";
    const cfg = webProject("web-hang", { "server-hang.mjs": hang }, (dir, c) => {
        c.check.program = [...webCmd("server-hang.mjs"), "--pid-file", webPidFile(dir)];
        c.finalForm.deliverable = null;
    });
    cfg.check.runSeconds = 2; // runChecks sınırı doğrudan kullanır; validate en az 5 ister, o ayrı sözleşme
    const started = Date.now();
    const r = await runChecks(cfg);
    const elapsed = Date.now() - started;
    eq([r.passed, r.results[0].id], [false, "web"]);
    ok(/did not answer within 2s/.test(r.results[0].note), r.results[0].note);
    // The note above carries the 2s contract; this bound only guards an unbounded hang. It must stay loose:
    // on a slow Windows box spawn+taskkill alone measured ~9s (2026-12-10 diag), while ignoring
    // runSeconds would take the 90s default and blow past it.
    ok(elapsed < 45000, `süre sınırı aşıldı: ${elapsed}ms`);
    const seen = readJson(webPidFile(cfg.root));
    ok(seen && seen.pid, "asılı server pid yazdı");
    eq(pidDead(seen.pid), true, "asılı server da tur sonunda öldürüldü");
});

// D4: intent --apply, web yığı seçimde health verifyCmd'i config'e otomatik yazar (D3 kind:"web" kapısının tükettiği alan finalForm.verifyCmd).
test("check: intent web yığında health verifyCmd'i otomatik yazar; web dışında ve sahip değeri varken dokunmaz (D4)", async () => {
    const { main: cliMain } = await import("../bin/cv.js");
    const quiet = async (argv) => { const o = console.log; const logs = []; console.log = (...a) => logs.push(a.join(" ")); try { return { code: await cliMain(argv), out: logs.join("\n") }; } finally { console.log = o; } };
    const projectDir = (label) => {
        const dir = tmpDir(label);
        git(["init", "-q", "-b", "main"], dir);
        for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], dir);
        init(dir, { name: label });
        return dir;
    };
    // Web yığını (rust-tauri): health verifyCmd yazılır; hedef betik şablondan projeye gelmiştir.
    const webDir = projectDir("intent-web");
    const webCfg = path.join(webDir, ".evrim/config.json");
    ok(fs.existsSync(path.join(webDir, "tests/health.js")), "health.js şablonu projede var");
    eq((await quiet(["intent", "içinde web sayfası gösteren html editörü", "--apply", "--dir", webDir])).code, 0);
    eq(readJson(webCfg).finalForm.verifyCmd, ["node", "tests/health.js"], "web: health verifyCmd");
    ok(!validate(loadConfig(webDir)).errors.some((e) => e.includes("verifyCmd")), "verifyCmd config doğrulamasından geçer");
    // Sahibin kendi verifyCmd'i varken ikinci --apply ezmez.
    const ownCfg = readJson(webCfg); ownCfg.finalForm.verifyCmd = ["ozel", "dogrula"]; writeJson(webCfg, ownCfg);
    await quiet(["intent", "içinde web sayfası gösteren html editörü", "--apply", "--dir", webDir]);
    eq(readJson(webCfg).finalForm.verifyCmd, ["ozel", "dogrula"], "sahibin verifyCmd değeri kalır");
    // Web dışı yığın (rust-egui): verifyCmd şablon varsayılanındaki gibi null kalır, hiçbir şey yazılmaz.
    const eguiDir = projectDir("intent-egui");
    eq((await quiet(["intent", "görev listesi ve ajanda", "--apply", "--dir", eguiDir])).code, 0);
    eq(readJson(path.join(eguiDir, ".evrim/config.json")).finalForm.verifyCmd, null, "web dışı: verifyCmd yazılmaz");
});

test("check: PNG->ICO paketleyici (H27) — tek/çok boyut, 256 baytı, bozuk/küçük/karesiz PNG ve kopya boyut açık hatada", () => {
    const png32 = encodePng(gradient(32, 32));
    const one = pngToIco(png32);
    eq([one.readUInt16LE(0), one.readUInt16LE(2), one.readUInt16LE(4)], [0, 1, 1], "ICO başlığı: ayrılmış 0, tip ikon, tek görüntü");
    const p1 = parseIco(one);
    eq(p1.entries.map((e) => [e.width, e.height, e.planes, e.bitCount, e.isPng]), [[32, 32, 1, 32, true]], "tek giriş: boyut, düzlem, 32bpp, PNG-sıkıştırmalı");
    eq([p1.entries[0].bytesInRes, p1.entries[0].imageOffset, p1.entries[0].data.equals(png32)], [png32.length, 22, true], "PNG baytları olduğu gibi gömülü, dizin sonrası");
    eq(decodePng(p1.entries[0].data).width, 32, "gömülü PNG geri okunuyor");
    eq(parseIco(pngToIco(gradient(24, 24))).entries[0].width, 24, "rgba nesnesi de kabul");

    const p16 = encodePng(gradient(16, 16)), p48 = encodePng(gradient(48, 48)), p256 = encodePng(gradient(256, 256));
    const multi = pngsToIco([p256, p16, p48]);
    const pm = parseIco(multi);
    eq(pm.entries.map((e) => e.width), [16, 48, 256], "çok boyut küçükten büyüğe dizilir");
    eq(multi[6 + 16 * 2], 0, "256 boyutu dizinde 0 baytıdır");
    eq(pm.entries.map((e) => e.data.equals(e.width === 16 ? p16 : e.width === 48 ? p48 : p256)), [true, true, true], "her giriş kendi PNG'sini taşıyor");
    eq(pm.entries[1].imageOffset, 54 + p16.length, "görüntü ofsetleri ardışık");

    throws(() => pngToIco(Buffer.from("definitely not a png")), /broken PNG.*not a PNG/, "bozuk PNG açık hatayla");
    throws(() => pngToIco(encodePng(gradient(16, 16)).subarray(0, 40)), /broken PNG/, "kesik PNG açık hatayla");
    throws(() => pngToIco(encodePng(gradient(8, 8))), /outside 16\.\.256/, "16 altı ikon reddedilir");
    throws(() => pngToIco(encodePng(gradient(257, 257))), /outside 16\.\.256/, "256 üstü ikon reddedilir");
    throws(() => pngToIco(encodePng(gradient(32, 16))), /must be square/, "karesiz ikon reddedilir");
    throws(() => pngsToIco([png32, png32]), /duplicate icon size 32/, "kopya boyut reddedilir");
    throws(() => pngsToIco([]), /at least one icon PNG/, "boş liste reddedilir");
    throws(() => parseIco(Buffer.from("junk")), /not an ICO/, "ICO olmayan geri okunamaz");
});

test("check: ikon kapısı turda — check.icon varken .ico üretilir ve geri okunur; bozuk/eksik PNG turu bırakır", async () => {
    const cfg = appProject("app-icon", "good");
    const iconPng = encodePng(gradient(32, 32));
    fs.writeFileSync(path.join(cfg.root, "icon.png"), iconPng);
    cfg.check = { ...cfg.check, icon: "icon.png" };
    const r = await runChecks(cfg);
    const icon = r.results.find((x) => x.id === "icon");
    ok(icon && icon.passed, summary(r));
    ok(fs.existsSync(path.join(cfg.root, "icon.ico")), "tur icon.ico üretti");
    const parsed = parseIco(fs.readFileSync(path.join(cfg.root, "icon.ico")));
    eq([parsed.count, parsed.entries[0].width, parsed.entries[0].data.equals(iconPng)], [1, 32, true], "üretilen ICO geri okunuyor, PNG aynı");

    fs.writeFileSync(path.join(cfg.root, "icon.png"), Buffer.from("not a png at all"));
    const bad = iconCheck(cfg);
    eq([bad.passed, /broken PNG/.test(bad.note)], [false, true], "bozuk ikon PNG'si kapıyı açıkça bırakır: " + bad.note);
    cfg.check = { ...cfg.check, icon: "yok.png" };
    const missing = iconCheck(cfg);
    eq([missing.passed, /could not be read/.test(missing.note)], [false, true], "eksik ikon PNG'si kapıyı bırakır");
});

test("check: D8 plan B kapısı — Tauri'de ping adımı zorunlu, ekran görüntüsü iddia edilmez (koordinatör ekledi)", async () => {
    const { tauriVerdict, TAURI_SCREENSHOT_MODE, TAURI_PLAN_B_CONTRACT } = await import("../core/check/selftest.js");
    const pingOk = { step: "ping", passed: true, detail: "pong" };
    const good = tauriVerdict(JSON.stringify({ version: 1, steps: [pingOk, { step: "create", passed: true, detail: "note made" }] }), ["create"]);
    eq([good.passed, good.mode], [true, "plan-b"]);
    ok(good.claims.some((c) => c.title === "Self-test: ping" && c.passed), "ping iddiası var ve geçti");
    ok(/^Plan B \(Tauri screenshot not gated\):/.test(good.note), good.note);
    const noPing = tauriVerdict(JSON.stringify({ steps: [{ step: "create", passed: true }] }), ["create"]);
    eq([noPing.passed, noPing.claims.find((c) => c.title === "Self-test: ping")], [false, { title: "Self-test: ping", passed: false, detail: "not tested" }]);
    const pingFail = tauriVerdict(JSON.stringify({ steps: [{ step: "ping", passed: false, detail: "no reply in 5s" }, { step: "create", passed: true }] }), ["create"]);
    eq([pingFail.passed, pingFail.claims.find((c) => c.title === "Self-test: ping").passed], [false, false]);
    eq(tauriVerdict("{}", ["create"]).passed, false, "geçersiz rapor geçmez");
    const dup = tauriVerdict(JSON.stringify({ steps: [pingOk, { step: "create", passed: true }] }), ["Ping", "create"]);
    eq([dup.passed, dup.claims.filter((c) => /^Self-test: ping$/i.test(c.title)).length], [true, 1], "Ping listede zaten varsa tekilleştirilir");
    eq(TAURI_SCREENSHOT_MODE, "plan-b");
    ok(/ping/.test(TAURI_PLAN_B_CONTRACT) && /pong/.test(TAURI_PLAN_B_CONTRACT) && /no --screenshot gate/.test(TAURI_PLAN_B_CONTRACT), "plan B sözleşmesi ping+pong ister, screenshot kapısı koymaz");
});
