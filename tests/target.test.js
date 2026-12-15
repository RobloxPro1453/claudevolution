import path from "node:path";
import { test, ok, eq, tmpDir } from "./harness.js";
import { writeText, writeJson, readJson, readText } from "../core/lib/util.js";
import { defaults, detect, validate } from "../core/lib/config.js";
import { card, renderIntent } from "../core/intent/intent.js";
import { suggest } from "../core/stack/stack.js";
import { advise } from "../core/cli/kip.js";
import { run as intent } from "../core/cli/intent.js";
import { buildConfig } from "../core/cli/init.js";
import { runChecks } from "../core/check/check.js";
import { programFor, projectEvidence } from "../core/check/program.js";
import { checkFinalForm } from "../core/autonomy/office.js";

const vita = "PS Vitaya oyun protu yaz";
const compiler = "Bir programlama dili için derleyici yaz";
test("pilot: ana giriş bildirmeyen kütüphanede test aracı, sürüm ve paket tüketicisi görünür", () => {
    const root = tmpDir("library");
    const file = path.join(root, "package.json");
    const pkg = { engines: { node: ">= 0.8" }, scripts: { test: "mocha --check-leaks" }, devDependencies: { mocha: "9.2.0" } };
    writeJson(file, pkg);
    const a = advise("Kütüphaneye yeni birim ekle", { root });
    eq([a.mode, a.stack.stack, a.stack.existing], ["duz", "node", true]);
    eq(a.stack.test, ["npm", "test"]);
    eq(a.stack.nodeRange, ">= 0.8");
    ok(a.stack.why.includes("npm test") && a.stack.why.includes(">= 0.8") && a.stack.why.includes("paket") && a.stack.why.includes("tüketici"));
    eq(suggest("Python ile kütüphane yap", root).stack, "python");
    writeJson(file, { ...pkg, scripts: { test: "echo no test specified" } });
    eq(suggest("Kütüphane", root).stack, "open");
    writeJson(file, { scripts: { test: "mocha-something" }, devDependencies: pkg.devDependencies });
    eq(suggest("Kütüphane", root).stack, "open");
});
test("pilot: bildirilen paket yöneticisi kurulumla aynı sınamayı önerir, sahte komutu çalıştırmaz", () => {
    const root = tmpDir("manager"), file = path.join(root, "package.json");
    const pkg = { main: "index.js", packageManager: "pnpm@10.0.0", scripts: { test: "vitest run", build: "tsc" } };
    writeJson(file, pkg);
    const d = detect(root);
    eq([d.test, d.build], [["pnpm", "test"], ["pnpm", "run", "build"]]);
    eq(suggest("Kütüphane", root).test, d.test);
    writeJson(file, { ...pkg, packageManager: "other@1", scripts: { test: "   " } });
    eq(detect(root).test, null);
    writeJson(file, { ...pkg, packageManager: "other@1" });
    eq(detect(root).test, ["npm", "test"]);
    writeJson(file, { ...pkg, packageManager: "yarn@4.0.0" });
    eq(detect(root).test, ["yarn", "test"]);
});
test("bağlam: yalnız test komutu olan Node tüketicisi mevcut aracı kullanır, açık teknoloji seçimini korur", () => {
    const root = tmpDir("consumer");
    writeJson(path.join(root, "package.json"), { scripts: { test: "node test.cjs" }, dependencies: { semver: "7.8.5" } });
    const s = suggest("Sürüm seçerken büyük olanı bul", root);
    eq([s.stack, s.existing], ["node", true]);
    eq(suggest("Python ile CLI yaz", root).stack, "python");
    writeJson(path.join(root, "package.json"), { scripts: { test: "echo no test specified" } });
    eq(suggest("Kütüphane yap", root).stack, "open");
});
test("verim: aynı test ve doğrulama tur başına bir kez çalışır, argüman değişirse ayrılır", async () => {
    const root = tmpDir("once"), log = path.join(root, ".evrim/calls");
    writeText(path.join(root, "verify.cjs"), `require('fs').appendFileSync('.evrim/calls',process.argv[2]);`);
    const cfg = { root, check: { kind: "project" }, test: ["node", "verify.cjs", "a"], finalForm: { verifyCmd: 'node verify.cjs "a"' } };
    const first = await runChecks(cfg);
    eq(readText(log), "a");
    eq(first.results.find(r => r.id === "verify").reusedFrom, "test");
    ok(first.passed && first.timing.testMs >= 0 && first.timing.verifyMs === null);
    cfg.finalForm.verifyCmd = ["node", "verify.cjs", "b"];
    const second = await runChecks(cfg);
    eq(readText(log), "aab");
    ok(second.timing.verifyMs > 0);
});

test("verim: paket doğrulayıcısı tek başına cihaz testi yerine geçmez", async () => {
    const root = tmpDir("device-distinct");
    writeText(path.join(root, "game.vpk"), "sample");
    const cfg = { root, check: { kind: "target", targetCmd: ["node", "-v"] }, finalForm: { deliverable: "game.vpk", verifyCmd: "node -v" } };
    const out = await runChecks(cfg);
    eq([out.passed, out.setupNeeded, out.timing.firstWorkingMs], [false, ["target"], null]);
    eq(out.timing.targetMs, null);
    cfg.check.targetCmd = [process.platform === "win32" ? "node.exe" : process.execPath, "-v"];
    const alias = await runChecks(cfg);
    eq(alias.setupNeeded, ["target"], "aynı çalıştırıcının diğer adı");
});
test("teslim: kaynak değişince eski proje testi geçersizdir", async () => {
    const root = tmpDir("project-fresh"), cfg = { root, kurulum: "tamam", check: { kind: "project" }, test: ["node", "src/sample.js"] };
    writeText(path.join(root, "docs/ROADMAP.md"), "- [x] Teslim\n");
    writeText(path.join(root, "src/sample.js"), "process.exit(0)");
    await runChecks(cfg);
    eq(checkFinalForm(cfg).done, true);
    writeText(path.join(root, "src/sample.js"), "process.exit(1)");
    eq(checkFinalForm(cfg).done, false);
});

test("verim: toplu okuma büyük dosyanın sonunu, boş dosyayı ve farklı dizinleri kapsar", async () => {
    const root = tmpDir("evidence-batch");
    const cfg = { root, check: { kind: "project" }, test: ["node", "-v"], finalForm: { deliverable: "dist" } };
    for (let i = 0; i < 35; i++) writeText(path.join(root, `src/${i}.js`), "a".repeat(i));
    const file = path.join(root, "dist/large.dat"), prefix = "b".repeat(1024 * 1024);
    writeText(file, prefix + "x");
    const checked = await runChecks(cfg);
    ok(checked.passed && Number.isFinite(checked.timing.evidenceMs), "kanıtın süresi ayrı görünmeli");
    eq(checked.evidence, projectEvidence(cfg));
    writeText(file, prefix + "y");
    ok(checked.evidence !== projectEvidence(cfg));
    writeText(file, prefix + "x");
    writeText(path.join(root, "src/0.js"), "z");
    ok(checked.evidence !== projectEvidence(cfg));
});

test("teslim: web denetimi kalınca bitmez", async () => {
    const root = tmpDir("web-failed"), cfg = { root, kurulum: "tamam", check: { kind: "web" } };
    writeText(path.join(root, "docs/ROADMAP.md"), "- [x] Teslim\n");
    eq((await runChecks(cfg)).passed, false);
    eq(checkFinalForm(cfg).done, false);
});

test("hedef: açık yerel doğrulayıcı uzantı tahmininden öncelikli", () => {
    const root = tmpDir("compiler-hex");
    const cfg = { root, check: { kind: "console", program: ["compiler"] }, finalForm: { deliverable: "sample.hex" } };
    eq(programFor(cfg)?.program, path.join(root, "compiler"));
});

test("teslim: dizin içeriği değişince önceki doğrulama yetmez", async () => {
    const root = tmpDir("output-dir"), cfg = { root, kurulum: "tamam", check: { kind: "project" }, test: ["node", "-v"], finalForm: { deliverable: "dist" } };
    writeText(path.join(root, "docs/ROADMAP.md"), "- [x] Teslim\n");
    writeText(path.join(root, "dist/output"), "one");
    await runChecks(cfg);
    eq(checkFinalForm(cfg).done, true);
    writeText(path.join(root, "dist/output"), "two");
    eq(checkFinalForm(cfg).done, false);
});
const gui = /pencere|--self-test|sistem tepsisi|Windows masaüstü|maket görüntüsü|Not ve fikir tutmak/i;
test("hedef: derleyici ve CLI örnek girdiyle değerlendirilir, dosya sözcüğü türü değiştirmez", () => {
    const c = card(compiler);
    eq(c.kind, "compiler");
    ok(/geçerli/i.test(c.acceptance.join()) && /hatalı/i.test(c.acceptance.join()));
    for (const [task, kind] of [["CSV dosyası okuyan CLI", "cli"], ["Markdown library", "library"], ["HTTP API servisi", "service"], ["spektral örnekleyici", "custom"], [compiler, "compiler"]]) {
        const spec = card(task);
        eq(spec.kind, kind);
        eq(spec.selfTestSteps, []);
        ok(!gui.test(renderIntent(spec)) && !/egui|tauri/.test(suggest(task).stack), task);
    }
    eq(suggest("Python ile CLI yaz").stack, "python");
    eq(card("Masaüstü not defteri").kind, "notes");
});

test("hedef: Vita ve özel çapraz hedefler ana makineye göre seçilmez", () => {
    const root = tmpDir("port");
    eq(suggest(vita, root).stack, "vitasdk");
    writeText(path.join(root, "CMakeLists.txt"), "include($ENV{VITASDK}/share/vita.cmake)\nvita_create_vpk(game.vpk)\n");
    const { cfg } = buildConfig(root, "demo", "tr");
    eq(cfg.check.kind, "target");
    eq(suggest("ses yüklemeyi düzelt", root).stack, "vitasdk");
    eq(card("Cross-compile for my custom board").target.check, "target");
    eq(card("Web sitesi yap").target.check, "web");
});

test("hedef: kurulu projede intent, görüşme ve doğrulama ayarları uyumlu", async () => {
    const root = tmpDir("custom"), file = path.join(root, ".evrim/config.json");
    const cfg = defaults();
    cfg.finalForm.verifyCmd = ["node", "examples.js"];
    writeJson(file, cfg);
    const log = console.log, lines = [];
    try {
        console.log = s => lines.push(s);
        await intent({ _: [compiler], dir: root, adaptive: true, apply: true, json: true });
    } finally { console.log = log; }
    const after = readJson(file), data = JSON.parse(lines.join(""));
    eq(after.check.kind, "project");
    eq(after.finalForm.verifyCmd, cfg.finalForm.verifyCmd);
    ok(!gui.test(JSON.stringify(data.next) + readText(path.join(root, "docs/INTENT.md"))));
    eq(validate(after).errors, []);
});

test("hedef: yerel bağımlılık ve kanıt yöntemi, arayüzle ilgisiz önerileri eler", () => {
    const root = tmpDir("component");
    writeText(path.join(root, "Cargo.toml"), '[dependencies]\nnom = "7"\n');
    const source = advise("Markdown dosyası için nom ile derleyici yaz", { root }).selection;
    eq(source.components.map(c => c.name), ["nom"]);
    eq(source.components[0].mode, "unverified");
    ok(source.skills.some(s => s.name === "kanitli-tamamlama-tr"));
    writeText(path.join(root, "requirements.txt"), "lark==1.2.2\n");
    eq(advise("lark ile dil ayrıştırıcı yaz", { root }).selection.components[0].name, "lark");
});

test("check: proje kendi doğrulayıcısını kullanır, salt derleme ve eksik çıktı geçmez", async () => {
    const root = tmpDir("custom-check"), cfg = { root, check: { kind: "project" }, build: ["node", "-v"], finalForm: {} };
    const first = await runChecks(cfg);
    ok(!first.passed && first.setupNeeded.includes("verify"));
    cfg.build = null;
    cfg.finalForm.verifyCmd = ["node", "-e", "process.exit(0)"];
    cfg.finalForm.deliverable = "table.dat";
    ok(!(await runChecks(cfg)).passed);
    writeText(path.join(root, "table.dat"), "sample");
    const pass = await runChecks(cfg);
    ok(pass.passed && pass.results.some(r => r.id === "verify" && r.passed));
    eq(pass.program, null);
    cfg.finalForm.verifyCmd[2] = "process.exit(3)";
    ok(!(await runChecks(cfg)).passed);
    cfg.finalForm = {};
    cfg.test = ["node", "-v"];
    ok((await runChecks(cfg)).passed);
});

test("check: paket ve cihaz ayrı, hedef dosyası asla yerel program olmaz", async () => {
    const root = tmpDir("target-check"), cfg = { root, check: { kind: "auto" }, finalForm: { deliverable: "demo.vpk" } };
    writeText(path.join(root, "demo.vpk"), "fixture");
    eq(programFor(cfg), null);
    cfg.check.kind = "target";
    cfg.finalForm.verifyCmd = ["node", "-v"];
    const pending = await runChecks(cfg);
    eq([pending.passed, pending.timing.firstWorkingMs, pending.setupNeeded], [false, null, ["target"]]);
    ok(pending.results.some(r => r.id === "verify" && r.passed));
    cfg.check.targetCmd = ["node", "-e", "process.exit(0)"];
    const done = await runChecks(cfg);
    ok(done.passed && done.timing.firstWorkingMs !== null);
    cfg.check.targetCmd[2] = "process.exit(1)";
    ok(!(await runChecks(cfg)).passed);
    delete cfg.finalForm.verifyCmd;
    cfg.check.targetCmd[2] = "process.exit(0)";
    ok(!(await runChecks(cfg)).passed);
});

test("teslim: yol haritası bitse bile hedef kontrolü ve güncel paket gerekir", async () => {
    const root = tmpDir("target-done"), cfg = { root, kurulum: "tamam", check: { kind: "target", targetCmd: ["node", "-e", "process.exit(0)"] }, finalForm: { deliverable: "sample.dat", verifyCmd: ["node", "-v"] } };
    writeText(path.join(root, "docs/ROADMAP.md"), "- [x] Teslim\n");
    writeText(path.join(root, "sample.dat"), "one");
    eq(checkFinalForm(cfg).done, false);
    const verified = await runChecks(cfg);
    eq(checkFinalForm(cfg).done, true);
    const previous = { ...verified };
    delete previous.evidenceVersion;
    eq(checkFinalForm(cfg, null, { lastRound: () => previous }).done, false, "önceki kuralla onaylanmış cihaz turu");
    writeText(path.join(root, "sample.dat"), "two");
    eq(checkFinalForm(cfg).done, false);
});
