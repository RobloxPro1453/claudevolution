// CLI wrappers bench/status/usage/watch/telegram: direct run() contracts (MOTOR_V2 T2/B3).
// Offline only: usage reads point at empty temp homes, telegram never reaches the network
// (not-ready paths), watch/bench never loop or run the real suite. Telegram assertions stick
// to the stable help/format/exit-code contract — nothing about token storage or env reading,
// which the A10 env-only package owns.
import fs from "node:fs";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { encodePng } from "../core/check/png.js";
import path from "node:path";
import { test, tmpDir, eq, ok } from "./harness.js";
import { run as benchRun } from "../core/cli/bench.js";
import { run as checkRun } from "../core/cli/check.js";
import { defaults } from "../core/lib/config.js";
import { run as statusRun } from "../core/cli/status.js";
import { run as usageRun } from "../core/cli/usage.js";
import { run as watchRun } from "../core/cli/watch.js";
import { run as telegramRun } from "../core/cli/telegram.js";
import { init } from "../core/cli/init.js";
import { git, readJson, readText, writeJson, writeText } from "../core/lib/util.js";
import { PKG_ROOT, VERSION } from "../core/lib/config.js";

async function capture(fn) {
    const orig = console.log, lines = [];
    console.log = (...a) => lines.push(a.join(" "));
    try { return { code: await fn(), out: lines.join("\n") }; }
    finally { console.log = orig; }
}
async function rejects(fn, pattern, what = "") {
    try { await fn(); } catch (e) {
        if (pattern && !pattern.test(e.message)) throw new Error(`${what}: hata metni beklenmedik: ${e.message}`);
        return;
    }
    throw new Error(`${what}: hata bekleniyordu`);
}
async function withEnv(patch, fn) {
    const keys = Object.keys(patch), saved = {};
    for (const k of keys) { saved[k] = process.env[k]; if (patch[k] == null) delete process.env[k]; else process.env[k] = patch[k]; }
    try { return await fn(); }
    finally {
        for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    }
}
function freshProject(label) {
    const dir = tmpDir(label);
    init(dir, { name: "deneme" });
    return dir;
}
const configFile = (dir) => path.join(dir, ".evrim", "config.json");
function editConfig(dir, fn) {
    const c = readJson(configFile(dir));
    fn(c);
    writeJson(configFile(dir), c);
    return c;
}
// Every usage home empty: Codex/Antigravity/OpenCode/Claude readers must find no records
// on this machine, so the numbers below are exact, not "whatever the owner machine holds".
function usageEnv() {
    const base = tmpDir("usagehome"), claude = path.join(base, "claude");
    fs.mkdirSync(path.join(claude, "projects"), { recursive: true });
    return {
        CODEX_HOME: path.join(base, "codex"),
        ANTIGRAVITY_DATA_DIR: path.join(base, "antigravity"),
        XDG_DATA_HOME: path.join(base, "xdg"),
        OPENCODE_DB: path.join(base, "opencode-yok.db"),
        CLAUDE_CONFIG_DIR: claude
    };
}
const noTelegramEnv = { CV_TELEGRAM_TOKEN: null, CV_TELEGRAM_CHAT: null };

// ---------- bench ----------
test("cli check review: taslak kullanıcı adına karar vermez, değişen kaynak onayı kaldırır", async () => {
    const root = tmpDir("review-cli"), cfg = defaults();
    cfg.check = { kind: "project", surface: "visual" };
    cfg.build = null;
    cfg.test = ["node", "--version"];
    cfg.finalForm = { deliverable: "dist/app" };
    writeJson(path.join(root, ".evrim/config.json"), cfg);
    writeText(path.join(root, "dist/app"), "build");
    writeText(path.join(root, "src/app"), "v1");
    const check = (args = {}) => capture(() => checkRun({ dir: root, _: ["review"], json: true, ...args }));
    eq((await check()).code, 1, "inceleme komutu kendiliğinden tur başlatmaz");
    eq((await check({ _: [] })).code, 0);
    const files = { wide: ".evrim/w.png", narrow: ".evrim/n.png", reference: ".evrim/r.png" };
    for (const [i, name] of Object.values(files).entries()) {
        const width = 200 - i * 32;
        fs.writeFileSync(path.join(root, name), encodePng({ width, height: 40, rgba: Uint8Array.from({ length: width * 160 }, (_, k) => k % 251) }));
    }
    const review = JSON.parse((await check({ template: true, ...files })).out);
    eq([review.ownerVerdict, review.visual.verdict], ["", ""]);
    Object.assign(review, { ownerVerdict: "accepted", builder: "maker", reviewer: "tester", observation: "saved" });
    Object.assign(review.visual, { verdict: "accepted", interaction: "saved changes", design: "labels fit", states: "empty screen shown" });
    writeJson(path.join(root, ".evrim/state/checks/review.json"), review);
    eq((await check()).code, 0);
    writeText(path.join(root, "src/app"), "v2");
    eq((await check()).code, 1);
    eq((await check({ _: [] })).code, 0);
    eq((await check()).code, 1, "eski inceleme yeni kaynağa taşınamaz");
});

test("cli bench efficiency: yalnız beyan bağımsız eşik kararı vermez, imza listeye ve iki rapora bağlıdır", async () => {
    const dir = tmpDir("attested"), file = path.join(dir, "runs.json"), key = path.join(dir, "review.pem");
    const pair = { id: "sample", scenario: "filter", surface: "nonvisual", plain: "a.json", shikai: "b.json" };
    const run = { id: pair.id, scenario: pair.scenario, model: "m", environment: "e", start: "base", cache: "cold", status: "accepted", output: "out", elapsedMs: 100,
        review: { builder: "one", reviewer: "two", ownerVerdict: "accepted", observation: "test fixture", outputHash: createHash("sha256").update("x").digest("hex") } };
    writeText(path.join(dir, "out"), "x");
    writeJson(file, [pair]);
    for (const side of ["plain", "shikai"]) writeJson(path.join(dir, pair[side]), { ...run, side });
    const read = async opts => {
        const r = await capture(() => benchRun({ _: ["efficiency", file], json: true, ...opts }));
        return { code: r.code, ...JSON.parse(r.out) };
    };
    const unsigned = await read({strict:true});
    eq([unsigned.code, unsigned.verifiedAboveThreshold, unsigned.reviewVerified], [1, false, false]);
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    fs.writeFileSync(key, publicKey.export({ type: "spki", format: "pem" }));
    const strict = () => read({ "review-key": key });
    eq((await strict()).code, 1);
    fs.writeFileSync(file + ".sig", sign(null, Buffer.from(unsigned.reviewDigest), privateKey));
    const valid = await strict();
    eq([valid.code, valid.reviewVerified, valid.verifiedAboveThreshold], [0, true, true]);
    eq((await read({strict:true})).code, 1, "dosya kendi imzalayanını seçemez");
    writeJson(file, [{ ...pair, surface: "visual" }]);
    eq((await strict()).reviewVerified, false);
    writeJson(file, [pair]);
    for (const side of ["plain", "shikai"]) {
        writeJson(path.join(dir, pair[side]), { ...run, side, elapsedMs: 99 });
        eq((await strict()).code, 1);
        writeJson(path.join(dir, pair[side]), { ...run, side });
    }
    writeText(path.join(dir, "out"), "y");
    eq((await strict()).verifiedAboveThreshold, false);
});

test("cli bench efficiency: kayıtları dosyadan okur, eksik kanıt başarı sayılmaz", async () => {
    const root = tmpDir("paired"), file = path.join(root, "suite.json");
    const pair = { id: "p1", scenario: "port", surface: "nonvisual", plain: "plain.json", shikai: "shikai.json" };
    writeText(path.join(root, "audio"), "sample");
    const review = { outputHash: createHash("sha256").update("sample").digest("hex"), builder: "dev", ownerVerdict: "accepted", observation: "audio sample played", reviewer: "tester" };
    const run = { id: pair.id, scenario: pair.scenario, model: "same", environment: "same", start: "base", cache: "cold", status: "accepted", output: "audio", review, elapsedMs: 100 };
    writeJson(file, [pair]);
    writeJson(path.join(root, pair.plain), { ...run, side: "plain" });
    const report = () => capture(() => benchRun({ _: ["efficiency", file], json: true }));
    const missing = await report();
    eq([missing.code, JSON.parse(missing.out).meanPercent], [1, null]);
    writeJson(path.join(root, pair.shikai), { ...run, side: "shikai" });
    const good = await report();
    eq([good.code, JSON.parse(good.out).meanPercent], [0, 100]);
    writeText(path.join(root, "audio"), "changed");
    eq((await report()).code, 1);
    writeJson(path.join(root, pair.shikai), { ...run, side: "plain" });
    eq((await report()).code, 1);
    writeJson(path.join(root, pair.plain), { ...run, side: "plain", status: "rejected" });
    writeJson(path.join(root, pair.shikai), { ...run, side: "shikai", status: "unfinished" });
    const bad = JSON.parse((await report()).out).pairs[0];
    eq([bad.plainStatus, bad.shikaiStatus, bad.percent], ["rejected", "unfinished", null]);
});

test("cli bench efficiency: tasarım reddi sıfır, etkileşim ve güncel ekranlar olmadan puan yok", async () => {
    const root = tmpDir("ui-pair"), file = path.join(root, "suite.json");
    const pair = { id: "ui", scenario: "editor", surface: "visual", plain: "a.json", shikai: "b.json" };
    writeJson(file, [pair]);
    function save(file, bytes) {
        fs.writeFileSync(path.join(root, file), bytes);
        return { file, sha256: createHash("sha256").update(bytes).digest("hex") };
    }
    const picture = (file, width) => save(file, encodePng({ width, height: 36, rgba: Uint8Array.from({ length: width * 36 * 4 }, (_, i) => i % 251) }));
    const visual = { verdict: "accepted", wide: picture("wide.png", 160), narrow: picture("small.png", 80), reference: picture("ref.png", 144),
        design: "Save is visible at both sizes", interaction: "Ctrl+S saved the edit", states: "Empty file opened with cursor focus" };
    const common = { id: pair.id, scenario: pair.scenario, model: "m", start: "r", environment: "e", cache: "cold", status: "accepted", elapsedMs: 90 };
    function write(side, view) {
        const output = save(side, side);
        const review = { builder: "dev", reviewer: "owner", ownerVerdict: "accepted", observation: "reopened file", outputHash: output.sha256, visual: view };
        writeJson(path.join(root, pair[side]), { ...common, side, output: side, review });
    }
    const score = async () => JSON.parse((await capture(() => benchRun({ _: ["efficiency", file], json: true }))).out).meanPercent;
    write("plain", visual);
    write("shikai", { verdict: "rejected" });
    eq(await score(), 0);
    write("shikai", undefined);
    eq(await score(), null);
    write("shikai", { ...visual, interaction: " " });
    eq(await score(), null);
    write("shikai", { ...visual, narrow: visual.wide });
    eq(await score(), null);
    write("shikai", visual);
    eq(await score(), 100);
    picture("small.png", 81);
    eq(await score(), null);
});

test("cli bench: compare ref eksikse kullanım hatası (hiçbiri / biri)", async () => {
    await rejects(() => benchRun({ _: ["compare"] }), /kullanım: cv bench compare <eski-ref> <yeni-ref>/, "iki ref de yok");
    await rejects(() => benchRun({ _: ["compare", "HEAD"] }), /kullanım: cv bench compare/, "ikinci ref yok");
});

test("cli bench: compare HEAD HEAD --json sıfır delta döner, çıkış 0", async () => {
    const { code, out } = await capture(() => benchRun({ _: ["compare", "HEAD", "HEAD"], json: true }));
    eq(code, 0, "compare --json çıkışı");
    const j = JSON.parse(out.trim());
    eq([j.a.ref, j.b.ref], ["HEAD", "HEAD"], "refler");
    ok(j.a.version && j.a.version === j.b.version, "sürüm iki tarafta aynı: " + out.trim().slice(0, 200));
    eq(j.delta, { codeLines: 0, skillLines: 0, templateLines: 0, tests: 0, chaos: 0 }, "aynı ref delta sıfır");
    eq([j.skillsAdded, j.skillsRemoved], [[], []], "beceri farkı yok");
    eq(j.a.A, null, "--run olmadan Tier A koşmaz");
});

test("cli bench: compare HEAD HEAD metni kıyas satırlarını basar, çıkış 0", async () => {
    const { code, out } = await capture(() => benchRun({ _: ["compare", "HEAD", "HEAD"] }));
    eq(code, 0, "compare metin çıkışı");
    ok(out.includes("Kıyas (0 token): HEAD ("), "başlık: " + out.split("\n")[0]);
    ok(out.includes("→ HEAD ("), "ikinci ref satırda: " + out.split("\n")[0]);
    for (const label of ["kod satırı", "beceri satırı", "şablon satırı", "test", "kaos senaryosu"]) ok(out.includes(label), "etiket yok: " + label);
    ok(out.includes("Canlı (ücretli) kıyas yalnız sahibin isteğiyle: cv bench --live"), "canlı notu");
});

// A throwaway "package" root: no tests/run.js (Tier A child fails fast, no suite runs),
// an empty chaos dir (Tier B 0/0), one code file (size measure > 0). The real baseline
// still loads from the package, so the gates go red and the exit code is 1.
function fakePkgRoot() {
    const dir = tmpDir("benchpkg");
    fs.mkdirSync(path.join(dir, "bench", "chaos"), { recursive: true });
    fs.mkdirSync(path.join(dir, "core"), { recursive: true });
    writeText(path.join(dir, "core", "ornek.js"), "export const x = 1;\n");
    return dir;
}

test("cli bench: sahte kökte --json ölçümü basar, kırmızı kapıda çıkış 1", async () => {
    const root = fakePkgRoot();
    const { code, out } = await capture(() => benchRun({ _: [], root, json: true, "no-save": true }));
    eq(code, 1, "kırmızı kapıda --json çıkışı 1");
    const j = JSON.parse(out.trim());
    eq(j.version, VERSION, "ölçüm sürümü paket sürümü");
    ok(/^\d{4}-\d{2}-\d{2}$/.test(j.date), "tarih biçimi: " + j.date);
    eq([j.A.passed, j.A.total, j.A.ok], [0, 0, false], "Tier A sahte kökte koşulamadı");
    eq([j.B.passed, j.B.total, j.B.failed], [0, 0, []], "Tier B boş dizinde 0/0");
    ok(typeof j.B.seconds === "number" && j.B.seconds >= 0, "B.seconds telemetrisi (B7)");
    ok(j.sizes.codeLines >= 1, "kod satırı sayıldı: " + JSON.stringify(j.sizes));
});

test("cli bench: sahte kökte metin modu SONUÇ: KALDI basar; --baseline kırmızı kapıda temel çizgiyi değiştirmez", async () => {
    const root = fakePkgRoot();
    const baseFile = path.join(PKG_ROOT, "bench", "baseline.json");
    const before = fs.existsSync(baseFile) ? fs.readFileSync(baseFile, "utf8") : null;
    const { code, out } = await capture(() => benchRun({ _: [], root, "no-save": true, baseline: true }));
    eq(code, 1, "kırmızı kapıda metin çıkışı 1");
    ok(out.includes(`claudevolution ${VERSION} · ölçüm `), "başlık satırı");
    ok(out.includes("Kat A  testler    0/0"), "Kat A satırı: " + out);
    ok(out.includes("Kat B  kaos       0/0"), "Kat B satırı");
    ok(out.includes("koşmadı (--live ile; ücretli)"), "Kat C koşmadı satırı");
    ok(out.includes("KAPI ✗ Kat A:"), "kapı satırı");
    ok(out.includes("SONUÇ: KALDI"), "sonuç satırı");
    ok(!out.includes("kayıt: "), "--no-save kayıt satırını bastırmaz");
    ok(out.includes("Kapılar kırmızıyken temel çizgi yazılmaz."), "baseline ret mesajı");
    eq(fs.existsSync(baseFile) ? fs.readFileSync(baseFile, "utf8") : null, before, "baseline.json değişmemeli");
});

test("cli bench: açılamayan ilk ref hatası verir (ikinci ref kontrol edilmeden)", async () => {
    await rejects(
        () => benchRun({ _: ["compare", "boyle-bir-ref-yok-xyz", "HEAD"], json: true }),
        /boyle-bir-ref-yok-xyz: açılamadı/, "geçersiz ref");
});

// ---------- status ----------

test("cli status: kurulu olmayan dizin hata verir", async () => {
    const dir = tmpDir("nostatus");
    await rejects(() => capture(() => statusRun({ _: ["status"], dir })), /kurulu değil/, "status kurulum yok");
});

test("cli status: önce git yokken bölümler; sonra temiz depoda tohumlanmış satırlar", async () => {
    const dir = freshProject("status");
    const docs = readJson(configFile(dir)).docs;

    const bare = await capture(() => statusRun({ _: ["status"], dir }));
    eq(bare.code, 0, "status çıkışı (git yok)");
    ok(bare.out.startsWith(`# deneme · claudevolution `), "başlık: " + bare.out.split("\n")[0]);
    ok(bare.out.includes(`(paket ${VERSION})`), "paket sürümü satırı");
    ok(bare.out.includes("git deposu değil"), "git yok satırı");
    ok(bare.out.includes("(commit yok)"), "commit yok satırı");
    ok(bare.out.includes("## Otonom"), "otonom bölümü");
    ok(bare.out.includes("BEKLİYOR:"), "kilit yokken bekliyor özeti");
    ok(bare.out.includes("çevrim: 0"), "sıfır çevrim satırı");
    ok(bare.out.includes("son bilinen kota: yok"), "kota yok satırı");
    ok(bare.out.includes("hafıza:"), "hafıza satırı");
    ok(bare.out.includes("## Turlar"), "turlar bölümü");
    ok(bare.out.includes("## Ucuz model"), "ucuz model bölümü");

    writeText(path.join(dir, docs.roadmap), "# Yol\n- [ ] ilk açık iş\n- [x] bitmiş iş\n- [ ] ikinci açık iş\n<!-- - [ ] yorumdaki açık -->\n");
    writeText(path.join(dir, docs.progress), "## 2026-01-01 kayıt\nprogress satırı bir\nprogress satırı iki\n");
    writeText(path.join(dir, docs.checkup), "# Denetim\n\n## Elle bakılacak\n- [ ] elle bak A\n- [x] bakıldı\n");
    git(["init", "-q"], dir);
    for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], dir);
    git(["add", "-A"], dir);
    const c = git(["commit", "-qm", "init"], dir);
    ok(c.ok, "tohum commit: " + c.text);

    const { code, out } = await capture(() => statusRun({ _: ["status"], dir }));
    eq(code, 0, "status çıkışı (temiz git)");
    ok(out.includes("## Git\ntemiz"), "temiz git bölümü: " + out.slice(0, 400));
    ok(out.includes("## Yol haritası: 2 açık madde"), "açık madde sayısı (yorumdaki sayılmaz)");
    ok(out.includes("- [ ] ilk açık iş"), "açık iş 1");
    ok(out.includes("- [ ] ikinci açık iş"), "açık iş 2");
    ok(!out.includes("bitmiş iş"), "bitmiş madde listelenmez");
    ok(out.includes("## Son kayıt\n## 2026-01-01 kayıt\nprogress satırı bir"), "son kayıt bölümü");
    ok(out.includes("## Elle bakılacak") && out.includes("- [ ] elle bak A"), "elle bakılacak bölümü");
});

// ---------- usage ----------

test("cli usage: kurulu olmayan dizin hata verir", async () => {
    const dir = tmpDir("nousage");
    await rejects(() => capture(() => usageRun({ _: ["usage"], dir })), /kurulu değil/, "usage kurulum yok");
});

test("cli usage: boş kayıtlarda metin/--json biçimi; günlük bütçe dolunca metin çıkışı 2", async () => {
    const dir = freshProject("usage");
    const cfg = readJson(configFile(dir));
    const env = usageEnv();

    const text = await withEnv(env, () => capture(() => usageRun({ _: ["usage"], dir })));
    eq(text.code, 0, "fren açıkken çıkış 0");
    ok(text.out.startsWith("Kullanım (son 7 gün, yalnız bu bilgisayarın kayıtları):"), "başlık satırı: " + text.out.split("\n")[0]);
    ok(text.out.includes("yerel blok verisi yok"), "Claude boş satırı");
    ok(text.out.includes("Codex") && text.out.includes("kayıt yok"), "Codex boş satırı");
    ok(text.out.includes("Antigravity"), "Antigravity satırı");
    ok(text.out.includes("OpenCode"), "OpenCode satırı");
    ok(/bugün \$0\.000 \/ \$\d/.test(text.out), "ucuz model harcama satırı: " + text.out);
    ok(text.out.includes("(proje bütçesi yok: delegate.projectBudget)"), "proje bütçesi yok notu");
    ok(text.out.includes("fren: açık"), "fren açık satırı");

    const json = await withEnv(env, () => capture(() => usageRun({ _: ["usage"], dir, days: 3, json: true })));
    eq(json.code, 0, "--json çıkışı");
    const j = JSON.parse(json.out.trim());
    eq(j.days, 3, "days alanı");
    eq(j.claude, null, "claude boşken null");
    eq([j.codex.files, j.codex.input, j.codex.calls], [0, 0, 0], "codex boş toplamlar");
    eq([j.antigravity.files, j.antigravity.calls], [0, 0], "antigravity boş toplamlar");
    eq([j.opencode.files, j.opencode.calls], [0, 0], "opencode boş toplamlar");
    eq([j.cheap.today, j.cheap.total], [0, 0], "ucuz model harcaması sıfır");
    eq(j.cheap.brake, "açık", "fren alanı");
    ok(typeof j.cheap.dailyBudget === "number" && j.cheap.dailyBudget > 0, "günlük bütçe sayısı");
    eq(j.cheap.projectBudget, cfg.delegate.projectBudget ?? null, "proje bütçesi config ile aynı");

    editConfig(dir, (c) => { c.delegate.dailyBudget = 0; });
    const brakeText = await withEnv(env, () => capture(() => usageRun({ _: ["usage"], dir })));
    eq(brakeText.code, 2, "bütçe doluyken metin çıkışı 2");
    ok(brakeText.out.includes("fren: GÜNLÜK BÜTÇE DOLDU"), "fren mesajı: " + brakeText.out);
    const brakeJson = await withEnv(env, () => capture(() => usageRun({ _: ["usage"], dir, json: true })));
    const bj = JSON.parse(brakeJson.out.trim());
    eq([bj.cheap.dailyBudget, bj.cheap.brake], [0, "GÜNLÜK BÜTÇE DOLDU"], "--json brake sözleşmesi");
    eq(brakeJson.code, 2, "--json da fren doluyken exit 2 (metin moduyla aynı sözleşme)");
});

// ---------- watch ----------

test("cli watch: kurulu olmayan dizin hata verir", async () => {
    const dir = tmpDir("nowatch");
    await rejects(() => capture(() => watchRun({ _: ["watch"], dir, once: true })), /kurulu değil/, "watch kurulum yok");
});

test("cli watch: --once STATUS.md yazar; --every canlı şerit yoksa tek turda biter ve durmuş şeridi listeler", async () => {
    const dir = freshProject("watch");
    const { code, out } = await capture(() => watchRun({ _: ["watch"], dir, once: true }));
    eq(code, 0, "watch --once çıkışı");
    ok(out.includes("# Durum — deneme"), "belge başlığı");
    ok(out.includes("## Ucuz model şeritleri"), "şeritler bölümü");
    ok(out.includes("- Şerit yok."), "şerit yok satırı");
    const file = path.join(dir, ".evrim", "STATUS.md");
    ok(fs.existsSync(file), ".evrim/STATUS.md yazılmalı");
    const written = readText(file, "");
    ok(written.includes("# Durum — deneme") && written.includes("## Ucuz model şeritleri"), "dosya içeriği başlıkları taşır");

    // Lane records live under delegate.stateDir (core/delegate/ledger.js stateDirOf).
    const laneDir = path.join(dir, readJson(configFile(dir)).delegate.stateDir, "lanes");
    fs.mkdirSync(laneDir, { recursive: true });
    writeJson(path.join(laneDir, "lane-1.json"), { lane: 1, state: "stopped", done: ["T-001"] });
    const again = await capture(() => watchRun({ _: ["watch"], dir, every: 30 }));
    eq(again.code, 0, "canlı şerit yokken --every beklemez");
    ok(again.out.includes("- Şerit 1: durdu"), "durmuş şerit satırı: " + again.out);
    ok(again.out.includes("biten: T-001"), "biten işler satırı");
    ok(!again.out.includes("- Şerit yok."), "şerit varken yok satırı olmaz");
});

// ---------- telegram ----------

test("cli telegram: kurulu olmayan dizinde setup hata verir", async () => {
    const dir = tmpDir("tgno");
    await rejects(() => capture(() => telegramRun({ _: ["setup"], dir, chat: "1" })), /kurulu değil/, "telegram kurulum yok");
});

test("cli telegram: setup sözleşmesi; ayarlı değilken alt komutlar çıkış 1 (ağ yok)", async () => {
    const dir = freshProject("telegram");
    await rejects(() => capture(() => telegramRun({ _: ["setup"], dir })), /kullanım: cv telegram setup --chat <sohbet kimliği>/, "chat eksik");

    const { code, out } = await capture(() => telegramRun({ _: ["setup"], dir, chat: 424242 }));
    eq(code, 0, "setup çıkışı");
    ok(out.includes("Kaydedildi (.evrim/telegram.json, git dışı"), "kayıt mesajı: " + out);
    ok(out.includes("içinde belirteç tutulmaz"), "A10: setup mesajı belirtecin dosyada tutulmadığını söyler: " + out);
    ok(out.includes("CV_TELEGRAM_TOKEN"), "belirteç ortam notu");
    const f = readJson(path.join(dir, ".evrim", "telegram.json"), {});
    eq(f.chatId, "424242", "chatId dosyada metin olarak");

    const again = await capture(() => telegramRun({ _: ["setup"], dir, chat: "987654" }));
    eq(again.code, 0, "ikinci setup çıkışı");
    eq(readJson(path.join(dir, ".evrim", "telegram.json"), {}).chatId, "987654", "chatId güncellenir");

    // Chat is registered but no token is supplied (env cleared): every non-setup path must
    // stop at the not-configured message with exit 1 and never call the API.
    await withEnv(noTelegramEnv, async () => {
        for (const sub of ["test", "done", "poll", undefined]) {
            const r = await capture(() => telegramRun({ _: sub ? [sub] : [], dir }));
            eq(r.code, 1, `ayarlı değilken ${sub || "(boş)"} çıkışı 1`);
            ok(r.out.includes("Telegram ayarlı değil: cv telegram setup --chat <id>"), `ayar mesajı (${sub || "boş"}): ` + r.out);
        }
    });
});
