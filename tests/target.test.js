import path from "node:path";
import { test, ok, eq, tmpDir } from "./harness.js";
import { writeText, writeJson, readJson, readText } from "../core/lib/util.js";
import { defaults, validate } from "../core/lib/config.js";
import { card, renderIntent } from "../core/intent/intent.js";
import { suggest } from "../core/stack/stack.js";
import { advise } from "../core/cli/kip.js";
import { run as intent } from "../core/cli/intent.js";
import { buildConfig } from "../core/cli/init.js";
import { runChecks } from "../core/check/check.js";
import { programFor } from "../core/check/program.js";
import { checkFinalForm } from "../core/autonomy/office.js";

const vita = "PS Vitaya oyun protu yaz";
const compiler = "Bir programlama dili için derleyici yaz";
test("teslim: kaynak değişince eski proje testi geçersizdir", async () => {
    const root = tmpDir("project-fresh"), cfg = { root, kurulum: "tamam", check: { kind: "project" }, test: ["node", "src/sample.js"] };
    writeText(path.join(root, "docs/ROADMAP.md"), "- [x] Teslim\n");
    writeText(path.join(root, "src/sample.js"), "process.exit(0)");
    await runChecks(cfg);
    eq(checkFinalForm(cfg).done, true);
    writeText(path.join(root, "src/sample.js"), "process.exit(1)");
    eq(checkFinalForm(cfg).done, false);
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
    const root = tmpDir("target-done"), cfg = { root, kurulum: "tamam", check: { kind: "target", targetCmd: ["node", "-v"] }, finalForm: { deliverable: "sample.dat", verifyCmd: ["node", "-v"] } };
    writeText(path.join(root, "docs/ROADMAP.md"), "- [x] Teslim\n");
    writeText(path.join(root, "sample.dat"), "one");
    eq(checkFinalForm(cfg).done, false);
    await runChecks(cfg);
    eq(checkFinalForm(cfg).done, true);
    writeText(path.join(root, "sample.dat"), "two");
    eq(checkFinalForm(cfg).done, false);
});
