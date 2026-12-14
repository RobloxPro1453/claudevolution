// ProMax M4: subtext engine (cv intent), stack choice and the Rust skeleton (cv stack), layer check, contrast,
// one-approval prerequisites, new skills reaching old projects. No network, no model. The real Rust build of
// the skeleton runs only with CV_TEMPLATE_BUILD=1 (minutes; env yoksa atlandığı loglanır, geçersiz değer
// fail-closed reddedilir — bkz. şablon derleme testi).
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { eq, ok, test, throws, tmpDir } from "./harness.js";
import { git, readJson, readText, run, tail, writeJson, writeText } from "../core/lib/util.js";
import { loadConfig } from "../core/lib/config.js";
import { detectPlatforms, init, skillDirsFor } from "../core/cli/init.js";
import { card, classify, coverage, likeWhat, renderIntent } from "../core/intent/intent.js";
import { crateName, scaffold, suggest } from "../core/stack/stack.js";
import { contrastRatio, layersCheck, runChecks } from "../core/check/check.js";
import { install, missing, plan } from "../core/cli/prereq.js";
import { migrate, planUpdate } from "../core/cli/migrate.js";
import { advise } from "../core/cli/kip.js";
import { deliveryLimit } from "../core/intent/delivery.js";
import { recordDecision } from "../core/skills/selection-state.js";
import { main as cliMain } from "../bin/cv.js";
import * as setupTools from "../core/cli/setup.js";
import { whichWin } from "../core/lib/process.js";

function project(label) {
    const dir = tmpDir(label);
    git(["init", "-q", "-b", "main"], dir);
    for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], dir);
    init(dir, { name: label });
    git(["add", "-A"], dir); git(["commit", "-qm", "init"], dir);
    return dir;
}
const quiet = async (argv) => { const o = console.log; const logs = []; console.log = (...a) => logs.push(a.join(" ")); try { return { code: await cliMain(argv), out: logs.join("\n") }; } finally { console.log = o; } };

test("init(V3 diyet): --platform tek kopya yazar, config saklar, update geri eklemez; ortam algılama tek platform", () => {
    eq(skillDirsFor("opencode"), [".opencode/skills"]);
    eq(skillDirsFor("all").length, 4);
    eq(skillDirsFor(null).length, 4);
    eq(detectPlatforms(tmpDir("detect-off"), { OPENCODE: "1", CV_PLATFORM_DETECT: "off" }), null);
    eq(detectPlatforms(tmpDir("detect-oc"), { OPENCODE: "1" }), ["opencode"]);
    const dir = tmpDir("init-single");
    git(["init", "-q", "-b", "main"], dir);
    init(dir, { name: "tek", platforms: "opencode" });
    ok(fs.existsSync(path.join(dir, ".opencode/skills/cv-init/SKILL.md")), "opencode kopyası var");
    ok(!fs.existsSync(path.join(dir, ".claude/skills")), ".claude kopyası yok (diyet)");
    ok(!fs.existsSync(path.join(dir, ".agent/workflows/loop.md")), "agent-only loop.workflow yok");
    eq(readJson(path.join(dir, ".evrim/config.json")).skillPlatforms, ["opencode"]);
    const p = planUpdate(dir);
    ok(!p.items.some((i) => i.rel.startsWith(".claude/skills/")), "update .claude geri eklemez: " + p.items.map((i) => i.rel).join(","));
    ok(p.items.some((i) => i.rel.startsWith(".codex/skills/")) === false, "update başka platform eklemez");
});

test("intent: kısa istekten tür, söylenmeyen beklentiler, yalnız gerekli sorular; benzetme ayrı sorulur", () => {
    eq(classify("Obsidian gibi not uygulaması")[0].id, "notes");
    eq(classify("bütçe tablosu, excel gibi")[0].id, "table");
    eq(classify("xyz qqq"), []);
    eq([likeWhat("Obsidian gibi bir şey"), likeWhat("something like Notion"), likeWhat("sade bir araç")], ["Obsidian", "Notion", null]);
    const c = card("Obsidian gibi notlarım için program, her not ayrı dosya olsun");
    eq(c.kind, "notes");
    ok(c.expectations.some((e) => e.id === "no-data-loss") && c.expectations.some((e) => e.id === "search"), "ortak + türe özgü beklentiler");
    eq(c.questions.find((q) => q.id === "storage").answered, 0, "istekte söylenen soru sorulmaz");
    eq(c.questions.find((q) => q.id === "panes").answered, null, "benzetilen ad seçeneği cevaplamaz");
    eq(c.questions[0].id, "like", "benzetmenin hangi yanı soruluyor");
    ok(c.questions.length <= 7);
    eq(c.selfTestSteps.slice(0, 2), ["create", "search"]);
    const md = renderIntent(c, { panes: 1 });
    ok(md.includes("[E:no-data-loss]") && md.includes("Anladığım şu") && md.includes("Obsidian gibi çok panel ve sekme") && md.includes("(istekte söylendi, sorulmadı)"), md.slice(0, 400));
    eq(card("küçük bir dönüştürücü", { kind: "media" }).kind, "media", "sahibin seçtiği tür");
    eq(card("tamamen bilinmeyen bir şey").kind, "custom", "eşleşme yoksa proje belirler");
});

test("intent: --apply INTENT.md + self-test adımları yazar (var olanı ezmez); kapsam [E:] maddelerini planda arar", async () => {
    const dir = project("intent");
    const cfgFile = path.join(dir, ".evrim/config.json"), c = readJson(cfgFile);
    c.finalForm.criteria = ["sahibin ölçütü"];
    writeJson(cfgFile, c);
    const r = await quiet(["intent", "görev listesi ve ajanda", "--apply", "--dir", dir]);
    eq(r.code, 0, r.out);
    ok(readText(path.join(dir, "docs/INTENT.md")).includes("[E:done-toggle]"));
    const after = readJson(cfgFile);
    eq([after.check.selfTest.steps.includes("toggle"), after.finalForm.criteria], [true, ["sahibin ölçütü"]], "boş olanı doldurur, sahibinkini bırakır");
    await quiet(["intent", "görev listesi", "--apply", "--dir", dir]);
    ok(fs.existsSync(path.join(dir, "docs/INTENT.md.new")), "ikinci kez: .new yanına");
    const cfg = loadConfig(dir);
    const before = coverage(cfg);
    ok(before.missing.length === before.ids.length && before.ids.length > 5);
    ok(before.placeholders.length > 0, "tohum «...» alanları dolmadan coverage geçemez (V3/OTOPSI §10)");
    writeText(path.join(dir, "docs/ROADMAP.md"), "# Yol\n" + before.ids.map((id) => `- [ ] iş [E:${id}]`).join("\n") + "\n");
    eq(coverage(cfg).missing, []);
    eq((await quiet(["intent", "coverage", "--dir", dir])).code, 1, "şablon boşken CLI 1 döner");
    writeText(path.join(dir, "docs/INTENT.md"), readText(path.join(dir, "docs/INTENT.md")).replace(/«[^»\n]*»/g, "dolduruldu"));
    eq(coverage(loadConfig(dir)).placeholders, []);
    eq((await quiet(["intent", "coverage", "--dir", dir])).code, 0);
});

test("fastsh: açık yol, kurulu kopya ve PATH sırası yalnız verilen ortamdan gelir", () => {
    const home = tmpDir("fastsh-home"), bin = tmpDir("fastsh-path");
    const name = process.platform === "win32" ? "fastsh.exe" : "fastsh";
    const env = { USERPROFILE: home, HOME: home, PATH: bin };
    const local = path.join(home, ".claudevrim", "fastsh", name), fromPath = path.join(bin, name);
    eq(setupTools.findFastsh(env), null);
    writeText(fromPath, "fixture");
    fs.chmodSync(fromPath, 0o755);
    eq(setupTools.findFastsh(env), fromPath);
    writeText(local, "fixture");
    fs.chmodSync(local, 0o755);
    eq(setupTools.findFastsh(env), local);
    eq(setupTools.findFastsh({ ...env, FASTSH: fromPath }), fromPath);
    eq(setupTools.findFastsh({ ...env, FASTSH: home }), local);
    eq(setupTools.findFastsh({ PATH: bin }), fromPath, "yalıtılmış ortam gerçek kullanıcıya dönmez");
});

test("fastsh: önizleme tek platforma gider, uygulama açıkça seçilir, eksik araç kurulumu başlatmaz", () => {
    const dir = tmpDir("fastsh-plan"), env = { HOME: dir, USERPROFILE: dir, PATH: "" };
    const cmd = { _: ["fastsh"], only: "opencode" };
    eq(setupTools.fastshPlan(cmd, env), null);
    env.FASTSH = process.execPath;
    const preview = setupTools.fastshPlan(cmd, env);
    eq(preview.file, process.execPath);
    eq(preview.args, ["install", "--only", "opencode", "--with-rules", "--no-hooks", "--dry-run"]);
    eq(setupTools.fastshPlan({ ...cmd, apply: true }, env).args, preview.args.slice(0, -1));
    throws(() => setupTools.fastshPlan({ ...cmd, only: "unknown" }, env), /only/);
    throws(() => setupTools.fastshPlan({ ...cmd, apply: "false" }, env), /apply/);
});

test("Windows komut araması tırnaklı PATH, uzantı sırası ve kaldırılan dosyayı izler", () => {
    const dir = tmpDir("tools with spaces");
    const env = { Path: `"${dir}"`, PATHEXT: ".CMD;.EXE" };
    const first = path.join(dir, "demo.cmd"), other = path.join(dir, "demo.exe");
    writeText(first, "test"); writeText(other, "test");
    eq(whichWin("demo", env), first);
    fs.unlinkSync(first);
    eq(whichWin("demo", env), other);
    fs.unlinkSync(other);
    eq(whichWin("demo", env), "demo");
});

test("setup done(V3): INTENT şablonu boşken kurulumu kapatmaz, dolunca kurulum:tamam yazar", async () => {
    const dir = project("setup-done");
    await quiet(["intent", "görev listesi ve ajanda", "--apply", "--dir", dir]);
    const bad = await quiet(["setup", "done", "--dir", dir]);
    eq(bad.code, 1, bad.out);
    eq(readJson(path.join(dir, ".evrim/config.json")).kurulum, "bekliyor");
    writeText(path.join(dir, "docs/INTENT.md"), readText(path.join(dir, "docs/INTENT.md")).replace(/«[^»\n]*»/g, "dolduruldu"));
    // Sahibin kendi sözündeki «...» alıntı şablon sayılmaz (CodeRabbit #1): yalnız "Anladığım şu" bölümü taranır.
    writeText(path.join(dir, "docs/INTENT.md"), readText(path.join(dir, "docs/INTENT.md")).replace("İstek:", "İstek: «hazır» —"));
    eq(coverage(loadConfig(dir)).placeholders, [], "istek satırındaki «hazır» engel olmaz");
    const good = await quiet(["setup", "done", "--dir", dir]);
    eq(good.code, 0, good.out);
    eq(readJson(path.join(dir, ".evrim/config.json")).kurulum, "tamam");
});

test("kip(V3 öz-farkındalık): isteği ölçer düz/hafif/tam seçer; tek seferlik işte kurulum önermez, kurulu projeyi hafif altına düşürmez", async () => {
    const empty = tmpDir("kip-empty");
    eq(advise("Kişisel kullanım için masaüstü programı yap: klasör seçeyim, not bağlantılarını Obsidian grafik görünümündeki gibi göstersin; not alma olmasın", { root: empty }).mode, "duz", "benchmark promptu düz kipe düşer (ölçüldü: düz kazandı)");
    eq(advise("gözetimsiz gece boyunca kendi kendine çalışsın; uzun vadeli büyük proje, roadmap olsun, veritabanı senkron panel ve geri dönüşlü silme", { root: empty }).mode, "tam");
    eq(advise("not uygulaması yap, panel ve arama olsun, ileride genişletilecek", { root: empty }).mode, "hafif");
    eq(advise("kişisel program yap: notlarımı Obsidian grafik görünümünde göstersin", { root: empty }).stack.stack, "rust-tauri", "K43: kip, stack önerisini aynı kararda basar (modern bar)");
    ok(advise("basit zamanlayıcı", { root: empty }).stack.stack !== "tkinter", "öneri hiçbir zaman legacy toolkit olmaz");
    eq(advise("overnight long-term quick one-shot", { root: empty }).mode, "hafif", "SMALL indirimi büyüklük tavanıyla sınırlı (CodeRabbit #3): -2 toplam, -4 değil");
    const dir = project("kip-installed");
    eq(advise("basit bir şey", { root: dir }).mode, "hafif", "kurulu proje hafif altına inmez");
    const r = await quiet(["kip", "hızlıca küçük bir hesap makinesi yap", "--dir", empty, "--apply"]);
    eq(r.code, 0, r.out);
    ok(!fs.existsSync(path.join(empty, ".evrim")), "düz kipte --apply bile hiçbir şey kurmaz");
});

test("kaynaklar: kurulum gerektirmeyen istek ve kayıtlı niyet aynı tekniği taşır", async () => {
    const dir = tmpDir("kaynak-istek"), task = "Fotoğraf görüntüleyicisi yap";
    for (const cmd of ["select", "kip", "intent"]) {
        const r = await quiet([cmd, task, "--dir", dir, "--json", ...(cmd === "intent" ? ["--sources"] : [])]);
        eq(r.code, 0, r.out);
        const data = JSON.parse(r.out);
        eq((data.selection || data).sources[0].id, "R17-002", cmd);
    }
    eq(fs.readdirSync(dir), [], "kurulumsuz işte ek dosya yok");
    init(dir, { name: "kaynak" });
    const r = await quiet(["intent", task, "--apply", "--dir", dir]);
    eq(r.code, 0, r.out);
    ok(readText(path.join(dir, "docs/INTENT.md")).includes("R17-002"), "öneri kayıtlı niyette");
    ok(advise(task, { root: dir }).selection.reused, "kip, intent seçimini devralır");
    ok(JSON.parse((await quiet(["select", task, "--dir", dir, "--json"])).out).reused, "select aynı seçimi devralır");
});

test("kaynak kararı: değişiklik, okuma makbuzu ve eleme gerekçesi ayrı tutulur", async () => {
    const root = project("decision"), task = "SQLite migrasyon planı";
    const select = async (...args) => JSON.parse((await quiet(["select", task, "--dir", root, "--json", ...args])).out);
    await select();
    const current = await select(), ref = "dogrulanabilir-plan-tr";
    eq(current.decisions, []);
    const evidence = "Taşıma sonrası örnek kaydın bakiyesi eşit kaldı";
    throws(() => recordDecision(root, task, current, { used: ref, file: "AGENTS.md", evidence }), /değişiklik/);
    throws(() => recordDecision(root, task, current, { reject: "R15-002" }), /reason/);
    throws(() => recordDecision(root, task, current, { reject: "R17-002", reason: "ilgisiz" }), /seçilmedi/);
    writeText(path.join(root, "check.js"), "assert.equal(before.balance, after.balance);\n");
    const applied = await select("--used", ref, "--file", "check.js", "--evidence", evidence);
    const d = applied.decisions[0];
    eq([d.status, d.file, d.note, d.receipt.sha256], ["applied", "check.js", evidence, current.skills.find(s => s.name === ref).sha256]);
    await select("--reject", "R15-002", "--reason", "Salt okunur prova");
    eq((await select()).decisions.map(x => x.status), ["applied", "rejected"]);
    ok(!git(["status", "--porcelain"], root).out.includes(".evrim"), "yerel kanıtlar Git dışında");
});

test("teslim: konuşma dilindeki hedef işi durdurmaz, özellik süreleri teslim hedefi olmaz", async () => {
    const dir = tmpDir("soft-time");
    for (const [task, expected] of [["bi saatte yapsan iyi olur", 3600], ["yarım saatte bitirsen güzel olur", 1800], ["60 dakikada bitirsen iyi olur", 3600], ["yaklaşık 20 dakikada hazırla", 1200], ["bir saate yetişse iyi olur", 3600]]) {
        const a = advise(task, { root: dir });
        eq([a.targetSeconds, a.deadlineSeconds], [expected, null], task);
    }
    for (const cmd of ["select", "kip", "intent"]) {
        const r = await quiet([cmd, "bi saatte yapsan iyi olur", "--dir", dir]);
        ok(r.out.includes("Esnek hedef") && !r.out.includes("dolduğunda dur"), cmd);
    }
    for (const task of ["her bir saatte yenile", "bir saatlik video", "sayacı 60 dakikada bir çalıştır", "bir saatte kaç kayıt var", "grafik yap"]) {
        const a = advise(task, { root: dir });
        eq([a.targetSeconds, a.deadlineSeconds], [null, null], task);
    }
    eq(deliveryLimit("1 saati geçme"), 3600);
    eq(advise("1 saat içinde yapabilir misin?", { root: dir }).targetSeconds, 3600);
    eq(advise("bir saatte bitse iyi olur", { root: dir }).targetSeconds, 3600);
    eq(advise("10 dakikada yaparsan sevinirim", { root: dir }).targetSeconds, 600);
    eq(advise("10 dakikalık yapılacaklar listesi", { root: dir }).deadlineSeconds, null);
    eq(advise("an hour would be great", { root: dir }).targetSeconds, 3600);
    eq(deliveryLimit("Son bir saatte yapılan işlemleri göster"), null);
    eq(deliveryLimit("bir saatte tamamlanan işler"), null);
});

test("bileşen: kurulu Markdown motorunun sürümü ve lisansı, bilinmeyen adaydan ayrılır", async () => {
    const dir = tmpDir("components"), task = "Markdown görüntüleyici yap";
    writeJson(path.join(dir, "package.json"), { dependencies: { marked: "^15.0.0" } });
    writeJson(path.join(dir, "node_modules/marked/package.json"), { name: "marked", version: "15.0.1", license: "MIT" });
    for (const cmd of ["kip", "select", "intent"]) {
        const data = JSON.parse((await quiet([cmd, task, "--dir", dir, "--json", "--sources"])).out);
        const items = (data.selection || data).components;
        ok(items?.some(c => c.name === "marked" && c.version === "15.0.1" && c.license === "MIT" && c.mode === "adapt"), cmd);
    }
    writeJson(path.join(dir, "node_modules/marked/package.json"), { name: "marked", version: "15.0.1", license: "MIT + Commons Clause" });
    ok(advise(task, { root: dir }).selection.components[0].mode !== "adapt", "ek koşullu lisans");
    fs.unlinkSync(path.join(dir, "node_modules/marked/package.json"));
    const candidate = advise(task, { root: dir }).selection.components.find(c => c.name === "marked");
    eq([candidate.version, candidate.mode], [null, "unverified"]);
    eq(advise("metni düzelt", { root: dir }).selection.components, []);
});

test("teslim: işletme boyutu kapsamı küçültmez, mevcut yığın ve açık süre karara girer", async () => {
    const root = tmpDir("existing"), task = "Küçük bir nalbur için veritabanı ve yedekleme ekle, 10 dakikayı geçme";
    const before = advise(task, { root });
    eq(before.mode, "hafif");
    eq(before.score, advise(task.replace("Küçük bir ", ""), { root }).score);
    eq(before.deadlineSeconds, 600);
    for (const t of ["10 dk süren var", "10 dakikada bitir", "en fazla 10 dakika", "finish within 10 minutes"]) eq(deliveryLimit(t), 600, t);
    for (const t of ["10 dakikalık video", "her 10 dakikada bir yenile", "10 dakika önce", "10 dakika zamanlayıcı"]) eq(deliveryLimit(t), null, t);
    writeJson(path.join(root, "package.json"), { dependencies: { react: "18" }, devDependencies: { electron: "30" } });
    eq(advise(task, { root }).stack.stack, "electron");
    eq(suggest("Tauri ile yap", root).stack, "rust-tauri");
    eq(suggest("Electron projesini Tauri ile yenile", root).stack, "rust-tauri");
    eq(suggest("Tauri kullanma", root).stack, "electron");
    init(root, { name: "existing" });
    const result = await quiet(["intent", task, "--dir", root, "--apply", "--json"]);
    eq(JSON.parse(result.out).stack.stack, "electron");
    const selected = JSON.parse((await quiet(["select", task, "--dir", root, "--json"])).out);
    eq([selected.stack.stack, selected.deadlineSeconds, selected.reused], ["electron", 600, true]);
    ok(readText(path.join(root, "docs/INTENT.md")).includes("600 saniye"), "teslim sınırı saklanır");
});

test("stack: öneri sahibin sözüne uyar; iskelet yer tutucuları doldurur, var olan dosyaya dokunmaz", () => {
    eq(suggest("basit zamanlayıcı").stack, "rust-egui");
    eq(suggest("içinde web sayfası gösteren html editörü").stack, "rust-tauri");
    eq(suggest("web sayfası gösteren ama egui ile olsun").stack, "rust-egui", "söz varsayılandan üstün");
    eq(suggest("notlarımın bağlantılarını Obsidian grafik görünümündeki gibi göstersin, arayüzü benzesin").stack, "rust-tauri", "V3 benchmark dersi: görsel ağırlıklı iş web yığınında başlar");
    eq([crateName("Deneme Notlar!"), crateName("Işık Ölçer"), crateName("2048")], ["deneme-notlar", "isik-olcer", "app-2048"]);
    const dir = tmpDir("scaffold");
    writeText(path.join(dir, "src/engine.rs"), "// sahibinin dosyası\n");
    const r = scaffold("rust-egui", dir, { name: "Deneme Notlar", title: "Deneme Notlar" });
    eq([r.crate, r.kept], ["deneme_notlar", ["src/engine.rs"]]);
    eq(readText(path.join(dir, "src/engine.rs")), "// sahibinin dosyası\n");
    const cargo = readText(path.join(dir, "Cargo.toml")), main = readText(path.join(dir, "src/main.rs"));
    ok(cargo.includes('name = "deneme_notlar"') && cargo.includes('default-run = "deneme_notlar"') && !/\{\{/.test(cargo + main), "yer tutucu kalmadı");
    ok(main.includes('windows_subsystem = "windows"') && main.includes("--self-test") && main.includes("with_active(false)") && readText(path.join(dir, ".cargo/config.toml")).includes("+crt-static"));
});

test("stack new: katalog build/test/deliverable/check alanları config'e yalnız boşsa yazılır, sahibin değeri kalır", async () => {
    const dir = project("stack-new");
    const cfgFile = path.join(dir, ".evrim/config.json");
    const before = readJson(cfgFile);
    before.build = ["make", "ozel-build"];
    writeJson(cfgFile, before);
    const r = scaffold("rust-egui", dir, { name: "Deneme Notlar", title: "Deneme Notlar" });
    const after = readJson(cfgFile);
    eq(after.build, ["make", "ozel-build"], "sahibin build'i ezilmez");
    eq(after.test, ["cargo", "test"], "boş test katalogdan gelir");
    eq(after.finalForm.deliverable, `target/release/deneme_notlar${process.platform === "win32" ? ".exe" : ""}`, "teslim yolu crate adıyla");
    eq(after.check.kind, "window", "şablon varsayılanı auto yığının türüyle dolar");
    eq(after.check.selfTest.steps, ["create", "save", "reopen", "search"], "denetim adımları katalogdan");
    ok(r.filled.includes("test") && r.filled.includes("finalForm.deliverable") && !r.filled.includes("build"), "yazılan alanlar: " + r.filled.join(","));
    // Sahip sonradan değiştirirse ikinci scaffold da ezmez.
    const own = readJson(cfgFile);
    own.finalForm.deliverable = "dist/benim.exe";
    own.check.selfTest.steps = ["ozel-adim"];
    writeJson(cfgFile, own);
    scaffold("rust-egui", dir, { name: "Deneme Notlar", title: "Deneme Notlar" });
    const again = readJson(cfgFile);
    eq([again.finalForm.deliverable, again.check.selfTest.steps], ["dist/benim.exe", ["ozel-adim"]]);
    // CLI mesajı derleme komutunu katalogdan üretir.
    const cli = await quiet(["stack", "new", "rust-egui", "--name", "Deneme Notlar", "--dir", dir]);
    ok(cli.out.includes("cargo build --release"), cli.out);
});

test("intent --apply: 'Tek .exe' ölçütü yazılmaz (K40: taşınabilirlik kalite çıtası değildir)", async () => {
    const eguiDir = project("intent-exe");
    await quiet(["intent", "görev listesi ve ajanda", "--apply", "--dir", eguiDir]);
    const eguiCfg = readJson(path.join(eguiDir, ".evrim/config.json"));
    ok(!eguiCfg.finalForm.criteria.includes("Tek .exe çift tıkla açılır, kurulum istemez"), eguiCfg.finalForm.criteria.join("\n"));
    ok(eguiCfg.finalForm.criteria.some((c) => c.includes("cv check geçer")), "cv check ölçütü yazılır");
    const tauriDir = project("intent-tauri");
    await quiet(["intent", "içinde web sayfası gösteren html editörü", "--apply", "--dir", tauriDir]);
    const tauriCfg = readJson(path.join(tauriDir, ".evrim/config.json"));
    ok(!tauriCfg.finalForm.criteria.includes("Tek .exe çift tıkla açılır, kurulum istemez"), "Tauri'de ek ölçüt satırı yazılmaz ([E:single-exe] maddesi katalogdan gelir, o ayrı): " + tauriCfg.finalForm.criteria.join("\n"));
    ok(tauriCfg.finalForm.criteria.some((c) => c.includes("cv check geçer")), "cv check ölçütü yine de yazılır");
});

test("check: katman sınırı (motorda pencere/disk yok, arayüzde disk yok) ve WCAG kontrastı", () => {
    const dir = tmpDir("layers");
    eq(layersCheck(dir), null, "motor dosyası yoksa denetim yok");
    writeText(path.join(dir, "src/engine.rs"), "// egui::Context burada yorum\npub fn add() {}\n");
    writeText(path.join(dir, "src/ui.rs"), "use eframe::egui;\n");
    eq(layersCheck(dir).passed, true);
    writeText(path.join(dir, "src/engine/io.rs"), "pub fn save() { std::fs::write(\"a\", \"b\").unwrap(); }\n");
    writeText(path.join(dir, "src/ui.rs"), "fn x() { let _ = std::fs::read(\"a\"); }\n");
    const r = layersCheck(dir);
    eq([r.passed, r.claims.filter((c) => !c.passed).map((c) => c.title.split(":")[0])], [false, ["src/engine/io.rs", "src/ui.rs"]]);
    eq([contrastRatio("#000000", "#ffffff"), contrastRatio("#ffffff", "#000000")], [21, 21]);
    ok(contrastRatio("#777777", "#ffffff") < 4.5 && contrastRatio("#595959", "#ffffff") >= 7, "gri metin sınırları");
});

test("prereq: eksik araç planı tek soru; --yes olmadan hiçbir şey kurulmaz; Rust yoksa C++ araçları da", async () => {
    const dir = tmpDir("prereq");
    writeText(path.join(dir, "Cargo.toml"), "[package]\nname = \"x\"\n[dependencies]\ntauri = \"2\"\n");
    const items = missing(dir, {}, { have: (c) => c === "git", webview2: () => false, platform: "win32" });
    eq(items.map((i) => i.id), ["rust", "vs-build-tools", "webview2"]);
    ok(/Şunlar eksik \(3\), senin yerine kurayım mı\?/.test(plan(items)) && plan(items).includes("--install-deps --yes"));
    eq(plan([]), "Eksik araç yok: her şey kurulu.");
    eq(missing(dir, {}, { have: () => true, webview2: () => true, platform: "win32" }), []);
    const calls = [];
    const res = install(items.slice(0, 1), { runner: (cmd, args) => { calls.push([cmd, ...args].join(" ")); return { ok: true, code: 0, text: "" }; } });
    if (process.platform === "win32") eq([res[0].ok, calls[1]], [true, "winget install --id Rustlang.Rustup -e --silent --accept-package-agreements --accept-source-agreements"]);
    else ok(!res[0].ok && /elle kurun/.test(res[0].note));
});

test("göç: M4 becerileri (desktop-design, clean-architecture, rust-desktop) eski projeye üç platformda eklenir, sahibinkiler kalır", () => {
    const dir = project("mig-m4");
    for (const base of [".claude/skills", ".codex/skills", ".agent/skills"]) for (const s of ["desktop-design", "clean-architecture", "rust-desktop"]) fs.rmSync(path.join(dir, base, s), { recursive: true, force: true });
    writeText(path.join(dir, ".claude/skills/benim/SKILL.md"), "---\nname: benim\n---\nbenim\n");
    git(["add", "-A"], dir); git(["commit", "-qm", "old"], dir);
    const p = planUpdate(dir);
    for (const base of [".claude/skills", ".codex/skills", ".agent/skills"]) ok(p.items.some((i) => i.rel === `${base}/rust-desktop/SKILL.md` && i.kind === "yeni"), base);
    ok(p.kept.some((k) => k.includes("benim")));
    migrate(dir, p);
    ok(fs.existsSync(path.join(dir, ".agent/skills/desktop-design/SKILL.md")) && readText(path.join(dir, ".claude/skills/benim/SKILL.md")).includes("benim"));
});

test("şablon gerçek derleme kanıtı (CV_TEMPLATE_BUILD=1 gerekir; yoksa atlandığı loglanır)", async () => {
    // Kapı: env yoksa/"" /"0" ise derleme koşulmaz ama sessizce ✓ de yazılmaz — atlama logda görünür,
    // yoksa env'siz koşu "derleme kanıtı var" diye okunur (sahte kanıt). Tanınmayan değer ("true" yazım
    // yanlışı gibi) fail-closed reddedilir: koşmak isteyen kişi koştuğunu sanıp atlanmış sayılmaz.
    const gate = process.env.CV_TEMPLATE_BUILD;
    if (gate !== "1") {
        if (gate !== undefined && gate !== "" && gate !== "0") throw new Error(`CV_TEMPLATE_BUILD değeri tanınmıyor (${JSON.stringify(gate)}): gerçek derleme için "1" ver ya da hiç verme`);
        console.log("  ⊘ şablon derleme atlandı: CV_TEMPLATE_BUILD=1 değil — gerçek derleme koşulmadı");
        return;
    }
    console.log("  … şablon gerçek derleme başlıyor (cargo test --release + cv check) — dakikalar sürebilir");
    const dir = project("tmpl-build");
    scaffold("rust-egui", dir, { name: "Tmpl Deneme" });
    const c = readJson(path.join(dir, ".evrim/config.json"));
    Object.assign(c, { build: ["cargo", "build", "--release"], finalForm: { ...c.finalForm, deliverable: `target/release/tmpl_deneme${process.platform === "win32" ? ".exe" : ""}` } });
    c.check.selfTest = { steps: ["create", "save", "reopen", "search"] };
    writeJson(path.join(dir, ".evrim/config.json"), c);
    const started = Date.now();
    const build = run("cargo", ["test", "--release"], { cwd: dir, timeoutMs: 20 * 60000 });
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    // Hata metni kanıtın parçası: timeout / cargo yok / derleme hatası birbirinden ayrılır, kuyruk rapora girer.
    if (!build.ok) {
        const why = build.timedOut ? "zaman aşımı (çevre yükü olabilir)" : build.missing ? "cargo bulunamadı" : `cargo test çıkış kodu ${build.code}`;
        throw new Error(`şablon derlemesi başarısız (${why}, ${secs} sn):\n${tail(build.text, 40)}`);
    }
    console.log(`  … cargo test geçti (${secs} sn); cv check koşuluyor`);
    const r = await runChecks(loadConfig(dir));
    ok(r.passed, JSON.stringify(r.results.map((x) => [x.id, x.passed, x.note])));
    console.log(`  … şablon derleme kanıtı tamam: cargo test + cv check geçti (cargo ${secs} sn, toplam ${((Date.now() - started) / 1000).toFixed(1)} sn)`);
});
