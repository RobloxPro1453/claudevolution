// init, config validation, gates, lock, share, memory, cycle, recover, doctor parsing.
import fs from "node:fs";
import path from "node:path";
import { test, tmpDir, eq, ok, throws } from "./harness.js";
import { git, readJson, readText, writeJson, writeText } from "../core/lib/util.js";
import { defaults, isForbidden, loadConfig, safeRel, validate, detect, VERSION } from "../core/lib/config.js";
import { init } from "../core/cli/init.js";
import { gate, pace, paceReview, weekFraction, weeklyCeiling, sleepUntil } from "../core/autonomy/gates.js";
import { acquire, lockInfo, release } from "../core/autonomy/lock.js";
import * as share from "../core/autonomy/share.js";
import { acquire as acquireFileLock, release as releaseFileLock } from "../core/lib/filelock.js";
import * as memory from "../core/autonomy/memory.js";
import { begin, end, loadState } from "../core/autonomy/cycle.js";
import * as autotune from "../core/autonomy/autotune.js";
import { find, fix } from "../core/autonomy/recover.js";
import { powerSetting } from "../core/cli/doctor.js";
import { CONFIG_FILE as TG_CONFIG_FILE } from "../core/autonomy/telegram.js";
import { TELEGRAM_TOKEN_ENV, resolveTelegramSettings, run as telegramRun } from "../core/cli/telegram.js";
import { run as watchRun } from "../core/cli/watch.js";

function gitProject(label) {
    const dir = tmpDir(label);
    git(["init", "-q"], dir);
    git(["config", "user.email", "test@example.invalid"], dir);
    git(["config", "user.name", "test"], dir);
    git(["config", "commit.gpgsign", "false"], dir);
    return dir;
}
function commitAll(dir, msg = "c") { git(["add", "-A"], dir); const r = git(["commit", "-qm", msg], dir); ok(r.ok, "commit: " + r.text); }
function project(label = "proj") {
    const dir = gitProject(label);
    init(dir, { name: "deneme" });
    commitAll(dir, "init");
    return loadConfig(dir);
}
const AUT = defaults().autonomy;
const at = (iso) => new Date(iso);

// ---------------------------------------------------------------- init
test("init: boş klasörde tam iskelet kurar", () => {
    const dir = tmpDir("init");
    const r = init(dir, { name: "ornek" });
    for (const f of ["AGENTS.md", "CHANGELOG.md", "docs/VISION.md", "docs/PROGRESS.md", "docs/ROADMAP.md", "docs/CHECKUP.md", "docs/KNOWLEDGE.md", "docs/ARCHITECTURE.md", "docs/DEVELOPMENT.md", "docs/WORKER.md", "docs/tasks/README.md", "docs/tasks/TEMPLATE.md", ".evrim/config.json", ".evrim/version", ".evrim/otonom/DERSLER.md", ".evrim/otonom/GUNLUK.md", ".evrim/otonom/HATALAR.md", ".evrim/otonom/OZET.md", ".evrim/otonom/SORULAR.md", ".evrim/otonom/NOTLAR.md", ".claude/skills/durum/SKILL.md", ".claude/skills/calis/SKILL.md", ".claude/skills/otonom/SKILL.md", ".claude/skills/damit/SKILL.md", ".claude/skills/cv-init/SKILL.md", ".evrim/cv.cmd", ".evrim/cv", ".gitignore"]) {
        ok(fs.existsSync(path.join(dir, f)), "eksik: " + f);
    }
    eq(readText(path.join(dir, ".evrim/version")).trim(), VERSION);
    eq(readJson(path.join(dir, ".evrim/config.json")).project, "ornek");
    ok(readText(path.join(dir, "AGENTS.md")).startsWith("# Yapay zekâ"), "AGENTS başlığı");
    ok(!/\{\{\w+\}\}/.test(readText(path.join(dir, "AGENTS.md")) + readText(path.join(dir, "docs/tasks/TEMPLATE.md"))), "doldurulmamış yer tutucu kaldı");
    ok(readText(path.join(dir, ".claude/skills/otonom/SKILL.md")).includes(`<!-- claudevolution ${VERSION} -->`), "beceri sürüm damgası");
    ok(readText(path.join(dir, ".gitignore")).includes(".evrim/otonom/lock"), ".gitignore satırları");
    ok(r.created.length >= 25, "oluşturulan dosya sayısı");
    eq(validate(loadConfig(dir)).errors, []);
});

test("init: ikinci çalıştırma hiçbir şeyi değiştirmez", () => {
    const dir = tmpDir("init2");
    init(dir, {});
    const snapshot = (d) => { const out = {}; const walk = (p, rel) => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const r = rel ? rel + "/" + e.name : e.name; if (e.isDirectory()) walk(path.join(p, e.name), r); else out[r] = readText(path.join(p, e.name)); } }; walk(d, ""); return out; };
    const before = snapshot(dir);
    const r = init(dir, {});
    eq(r.created, []);
    eq(r.newFiles, []);
    eq(snapshot(dir), before, "dosyalar değişti");
});

test("init: var olan farklı dosyayı ezmez, yanına .new bırakır", () => {
    const dir = tmpDir("init3");
    writeText(path.join(dir, "AGENTS.md"), "# Benim kurallarım\n");
    writeText(path.join(dir, ".gitignore"), "node_modules/\n");
    const r = init(dir, {});
    eq(readText(path.join(dir, "AGENTS.md")), "# Benim kurallarım\n");
    ok(fs.existsSync(path.join(dir, "AGENTS.md.new")), "AGENTS.md.new yok");
    ok(r.newFiles.includes("AGENTS.md.new"), "rapor .new dosyasını söylemeli");
    ok(readText(path.join(dir, ".gitignore")).startsWith("node_modules/\n"), ".gitignore başı korunmalı");
    const again = init(dir, {});
    eq(again.newFiles, [], "ikinci kez .new üretmemeli");
});

test("init: var olan config.json'a dokunmaz", () => {
    const dir = tmpDir("init4");
    const mine = { ...defaults(), project: "benim", build: ["make"] };
    writeJson(path.join(dir, ".evrim/config.json"), mine);
    init(dir, { name: "baska" });
    eq(readJson(path.join(dir, ".evrim/config.json")).project, "benim");
    ok(!fs.existsSync(path.join(dir, ".evrim/config.json.new")), "config için .new üretilmemeli");
});

test("detect: package.json'dan derleme ve test komutu", () => {
    const dir = tmpDir("detect");
    writeJson(path.join(dir, "package.json"), { name: "@x/uygulama", scripts: { build: "tsc", test: "vitest" } });
    fs.mkdirSync(path.join(dir, "src"));
    const d = detect(dir);
    eq([d.name, d.build, d.test, d.codePaths], ["uygulama", ["npm", "run", "build"], ["npm", "test"], ["src/"]]);
});

// ---------------------------------------------------------------- config
test("config: varsayılan şablon geçerli", () => {
    const v = validate({ ...defaults(), root: "." });
    eq(v.errors, []);
});

test("config: hatalı alanları yakalar", () => {
    const bad = (mut) => { const c = JSON.parse(JSON.stringify(defaults())); mut(c); return validate(c).errors.join(" | "); };
    ok(/build/.test(bad((c) => { c.build = "npm run build"; })), "build dizi olmalı");
    ok(/forbiddenWrite/.test(bad((c) => { c.forbiddenWrite = ["("]; })), "geçersiz regex");
    ok(/fiveHourExit en çok 95/.test(bad((c) => { c.autonomy.gates.fiveHourExit = 99; })), "çıkış eşiği tavanı");
    ok(/küçük olmalı/.test(bad((c) => { c.autonomy.gates.fiveHourNoNewStep = 92; })), "eşik sırası");
    ok(/weeklyBase \+ weeklySlope/.test(bad((c) => { c.autonomy.gates.weeklySlope = 40; })), "haftalık tavan");
    ok(/providers içinde yok/.test(bad((c) => { c.delegate.provider = "yok"; })), "sağlayıcı");
    ok(/ADI olmalı/.test(bad((c) => { c.delegate.providers.deepseek.keyEnv = "sk-abcdefghijklmnopqrstuvwxyz"; })), "keyEnv anahtar olamaz");
    ok(/anahtara benzeyen/.test(bad((c) => { c.delegate.intro = "key sk-abcdefghijklmnopqrstuvwxyz012345"; })), "config içinde anahtar");
    ok(/docs\.roadmap/.test(bad((c) => { delete c.docs.roadmap; })), "belge yolu");
});

test("config: proje listesi boş olsa da çekirdek yollar yasak", () => {
    const cfg = { ...defaults(), forbiddenWrite: [] };
    for (const p of [".git/config", ".evrim/config.json", ".claude/skills/otonom/SKILL.md"]) ok(isForbidden(cfg, p), p + " yasak olmalı");
    ok(!isForbidden(cfg, "src/app.js"), "src serbest olmalı");
});

test("ajan: yasak yol denetimi ve proje dışına çıkma", () => {
    const cfg = defaults();
    for (const p of ["AGENTS.md", "docs/VISION.md", "docs/tasks/T-001.md", ".gitignore", "build/out.js", "node_modules/x/index.js", ".\\.evrim\\config.json"]) ok(isForbidden(cfg, p), p + " yasak olmalı");
    for (const p of ["src/a.js", "tests/a.test.js", "docs/tasks/T-001.report.md", "README.md"]) ok(!isForbidden(cfg, p), p + " serbest olmalı");
    throws(() => safeRel("../baska/proje.js"), /stay inside/, "üst klasör");
    throws(() => safeRel("src/../../x"), /stay inside/, "iç ..");
    throws(() => safeRel("C:\\Windows\\x"), /stay inside/, "sürücü harfi");
    throws(() => safeRel(""), /stay inside/, "boş yol");
    eq(safeRel("./src\\a.js"), "src/a.js");
});

// ---------------------------------------------------------------- gates
test("kapı: haftalık tavan 60 + 30·f", () => {
    const g = AUT.gates;
    eq([weeklyCeiling(0, g), weeklyCeiling(0.5, g), weeklyCeiling(1, g), weeklyCeiling(2, g)], [60, 75, 90, 90]);
});

test("kapı: haftanın geçen kesri (sıfırlanma Cumartesi 03:00 UTC)", () => {
    const wr = AUT.weeklyReset; // weekday 6, hour 3
    eq(weekFraction(at("2026-11-14T03:00:00Z"), wr), 0);
    eq(weekFraction(at("2026-11-17T15:00:00Z"), wr), 0.5);
    eq(weekFraction(at("2026-11-14T02:00:00Z"), wr), (7 * 24 - 1) / (7 * 24));
    // The reset time reported by the usage tool wins over the configured weekday.
    eq(weekFraction(at("2026-11-12T03:00:00Z"), wr, "2026-11-14T03:00:00Z"), 5 / 7);
});

test("kapı: 5 saatlik eşikler %85 / %90", () => {
    const now = at("2026-11-17T15:00:00Z"); // f = 0.5, tavan 75
    const d = (five, week) => gate({ five, week, fiveResetsAt: "2026-11-17T16:00:00Z" }, AUT, now);
    eq(d(84, 10).decision, "GO");
    eq(d(85, 10).decision, "KUCUK");
    eq(d(89.9, 10).decision, "KUCUK");
    eq(d(90, 10).decision, "CIK");
    eq(d(90, 10).sleepSeconds, 3600); // one hour to the reset + 2 min, capped at an hour
    eq(gate({ five: 95, week: 10, fiveResetsAt: "2026-11-17T15:10:00Z" }, AUT, now).sleepSeconds, 720);
});

test("kapı: haftalık tavan ve 5 puanlık pay", () => {
    const now = at("2026-11-17T15:00:00Z"); // tavan 75
    const d = (week) => gate({ five: 10, week }, AUT, now);
    eq(d(69.9).decision, "GO");
    eq(d(70).decision, "KUCUK");
    eq(d(74.9).decision, "KUCUK");
    eq(d(75).decision, "CIK");
    eq(d(75).ceiling, 75);
    // Hafta başında %61 kapalı, hafta sonunda aynı kullanım açık: tavan zamanla yükselir.
    eq(gate({ five: 10, week: 61 }, AUT, at("2026-11-14T04:00:00Z")).decision, "CIK");
    eq(gate({ five: 10, week: 61 }, AUT, at("2026-11-20T03:00:00Z")).decision, "GO");
});

test("kapı: uyku süresi sınırları", () => {
    const now = at("2026-11-17T15:00:00Z");
    eq(sleepUntil(now, "2026-11-17T19:00:00Z"), 3600);
    eq(sleepUntil(now, "2026-11-17T14:00:00Z"), 60);
    eq(sleepUntil(now, null), 3600);
});

test("kapı: tek değer bilinirken bilinen eşik uygulanır (five=95, week=unknown → CIK; five=10, week=unknown → GO değil KUCUK)", () => {
    const now = at("2026-11-17T15:00:00Z"); // f = 0.5, tavan 75
    // Partial format: each dimension is number|null, independently unknown.
    eq(gate({ five: 95, week: null, fiveResetsAt: "2026-11-17T15:10:00Z" }, AUT, now).decision, "CIK");
    eq(gate({ five: 95, week: null, fiveResetsAt: "2026-11-17T15:10:00Z" }, AUT, now).sleepSeconds, 720);
    eq(gate({ five: 86, week: null }, AUT, now).decision, "KUCUK");
    eq(gate({ five: 10, week: null }, AUT, now).decision, "KUCUK"); // GO değil: hafta bilinmiyor
    eq(gate({ five: null, week: 80 }, AUT, now).decision, "CIK"); // bilinen hafta tavanı aştı
    eq(gate({ five: null, week: 72 }, AUT, now).decision, "KUCUK"); // tavana 5 puandan yakın
    eq(gate({ five: null, week: 10 }, AUT, now).decision, "KUCUK"); // GO değil: 5s bilinmiyor
    // Legacy "unknown" string still reads as unknown in that dimension only.
    eq(gate({ five: 95, week: "unknown" }, AUT, now).decision, "CIK");
    eq(gate({ five: 10, week: "unknown" }, AUT, now).decision, "KUCUK");
    // Both unknown: streak contract preserved (KUCUK, KUCUK, CIK).
    const streak = { unknownStreak: 0 };
    eq(gate({ five: null, week: null, state: streak }, AUT, now).decision, "KUCUK");
    eq(gate({ five: null, week: null, state: streak }, AUT, now).decision, "KUCUK");
    eq(gate({ five: null, week: null, state: streak }, AUT, now).decision, "CIK");
});

test("kapı: autoFallback bilinen değeri ezmez, yalnız eksik boyutu doldurur", () => {
    const now = at("2026-11-17T15:00:00Z"); // f = 0.5, tavan 75
    // Local estimate: 2000 token -> five %0.2 (limit 1e6), week %2 (limit 1e5).
    const entries = [{ tsMs: Date.parse("2026-11-17T14:00:00Z"), input: 1000, output: 1000, cacheCreation: 0, cacheRead: 0, id: "kf1" }];
    const fb = { autoFallback: true, root: ".", cfg: {}, quotaOpts: { entries, quota: { fiveHourTokenLimit: 1000000, weeklyTokenLimit: 100000 }, skipMtimePrune: true } };
    // Known five=95 stays 95 (estimate %0.2 would pass the gate); missing week is filled with %2.
    const g = gate({ five: 95, week: null, fiveResetsAt: "2026-11-17T16:00:00Z" }, AUT, now, fb);
    eq([g.decision, g.five, g.week, g.quotaSource], ["CIK", 95, 2, "local-blocks"]);
    // Known week=80 stays 80 (estimate %2 would reopen); missing five is filled with %0.2.
    const g2 = gate({ five: null, week: 80 }, AUT, now, fb);
    eq([g2.decision, g2.week, g2.five], ["CIK", 80, 0.2]);
    // Known low five + filled week: both dimensions known now, so GO is allowed again.
    const g3 = gate({ five: 10, week: null }, AUT, now, fb);
    eq([g3.decision, g3.five, g3.week], ["GO", 10, 2]);
});

// ---------------------------------------------------------------- lock
test("kilit: ikinci oturum giremez, 90 dakikada bayatlar", () => {
    const file = path.join(tmpDir("lock"), "lock");
    const t0 = at("2026-11-12T10:00:00Z");
    eq(acquire(file, "a", 90, t0).ok, true);
    const second = acquire(file, "b", 90, at("2026-11-12T11:29:00Z"));
    eq([second.ok, second.holder.session], [false, "a"]);
    eq(lockInfo(file, 90, at("2026-11-12T11:29:00Z")).stale, false);
    eq(lockInfo(file, 90, at("2026-11-12T11:30:00Z")).stale, true);
    const takeover = acquire(file, "b", 90, at("2026-11-12T11:30:00Z"));
    eq([takeover.ok, takeover.takenOver], [true, true]);
    eq(lockInfo(file, 90, at("2026-11-12T11:31:00Z")).session, "b");
});

test("kilit: yalnız sahibi bırakır; aynı süreç (pid) aynı oturumla yeniden alabilir", () => {
    const file = path.join(tmpDir("lock"), "lock");
    const t0 = at("2026-11-12T10:00:00Z");
    const first = acquire(file, "a", 90, t0);
    eq(first.pid, process.pid, "kilit kaydında pid olmalı");
    ok(typeof first.token === "string" && first.token.length >= 8, "kilit kaydında token olmalı");
    eq(lockInfo(file, 90, t0).pid, process.pid);
    eq(acquire(file, "a", 90, t0).ok, true); // aynı pid + aynı session: yeniden giriş serbest
    eq(release(file, "b").ok, false);
    ok(fs.existsSync(file), "başkası bırakamaz");
    eq(release(file, "a").ok, true);
    ok(!fs.existsSync(file), "kilit silinmeli");
    eq(lockInfo(file, 90).held, false);
    eq(release(file, "a").ok, true); // yokken bırakmak hata değil
});

test("kilit: bozuk kilit dosyası boş sayılmaz (mtime yaşına göre bayatlar)", () => {
    const file = path.join(tmpDir("lock-corrupt"), "lock");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const yarim = "{\"session\":\"a\",\"at\":";
    fs.writeFileSync(file, yarim);
    const now = new Date();
    let info = lockInfo(file, 90, now);
    eq([info.held, info.corrupt, info.stale], [true, true, false], "taze bozuk kilit boş sayılmaz");
    const busy = acquire(file, "b", 90, now);
    eq(busy.ok, false, "taze bozuk kilit devralınamaz");
    eq(busy.holder.corrupt, true);
    eq(fs.readFileSync(file, "utf8"), yarim, "taze bozuk kilit ezilmemeli");
    // mtime 100 dakika geriye: bayatlar ve atomik devralınır (yerinde ezme yok, geçerli kayıt oluşur).
    const old = new Date(now.getTime() - 100 * 60000);
    fs.utimesSync(file, old, old);
    info = lockInfo(file, 90, now);
    eq([info.held, info.corrupt, info.stale], [true, true, true], "yaşlı bozuk kilit bayatlar");
    const take = acquire(file, "b", 90, now);
    eq([take.ok, take.takenOver], [true, true]);
    const after = lockInfo(file, 90, now);
    eq([after.held, after.corrupt, after.stale, after.session], [true, false, false, "b"], "devralınan kilit geçerli kayıt olmalı");
});

test("kilit: aynı session farklı süreç kilidi devralamaz", () => {
    const file = path.join(tmpDir("lock-pid"), "lock");
    const t0 = at("2026-11-12T10:00:00Z");
    const first = acquire(file, "a", 90, t0, "", { pid: 1111 });
    eq([first.ok, first.pid], [true, 1111]);
    const second = acquire(file, "a", 90, t0, "", { pid: 2222 });
    eq(second.ok, false, "aynı session + farklı pid + taze kilit: busy");
    eq(second.holder.pid, 1111);
    eq(lockInfo(file, 90, t0).pid, 1111, "kilit ilk sahibin kalmalı");
    const again = acquire(file, "a", 90, t0, "", { pid: 1111 });
    eq(again.ok, true, "aynı pid yeniden girebilir");
    eq(again.token, first.token, "yeniden girişte token korunur");
    // Bayatlayınca farklı pid devralabilir; eski token yeni kilidi bırakamaz.
    const stale = acquire(file, "a", 90, at("2026-11-12T11:31:00Z"), "", { pid: 2222 });
    eq([stale.ok, stale.takenOver], [true, true]);
    eq(release(file, "a", false, { token: first.token }).ok, false, "token eşleşmezse bırakılmaz");
    ok(fs.existsSync(file), "başkasının taze kilidi silinmemeli");
    eq(release(file, "a", false, { token: stale.token }).ok, true);
    ok(!fs.existsSync(file), "token eşleşince bırakılır");
});

// ---------------------------------------------------------------- share
test("pay: iki proje sırayla çalışır, ağırlık payı belirler", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("share"), "home");
    const now = at("2026-11-12T10:00:00Z"), week = "2026-11-07T03:00:00.000Z";
    const a = tmpDir("pa"), b = tmpDir("pb");
    eq(share.turn(a, "a", 1, now, week).ok, true);
    eq(share.turn(b, "b", 1, now, week).ok, true);
    share.charge(a, now); share.charge(a, now);
    eq(share.turn(a, "a", 1, now, week).ok, false, "a iki çevrim önde: sıra b'de");
    eq(share.turn(b, "b", 1, now, week).ok, true);
    share.charge(b, now);
    eq(share.turn(a, "a", 1, now, week).ok, true, "fark bir çevrime indi");
    // 48 saat görünmeyen proje sırayı tutmaz.
    eq(share.turn(a, "a", 1, at("2026-11-12T10:00:00Z"), week).ok, true);
    share.charge(a, now); share.charge(a, now);
    eq(share.turn(a, "a", 1, at("2026-11-14T11:00:00Z"), week).ok, true, "b 48 saattir yok");
    // Yeni hafta: sayaçlar sıfırlanır.
    eq(share.turn(a, "a", 1, at("2026-11-14T11:00:00Z"), "2026-11-14T03:00:00.000Z").mine.used, 0);
});

test("pay: projects.json kilitliyken turn/charge gün kaybetmez", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("share-lock"), "home");
    const now = at("2026-11-12T10:00:00Z"), week = "2026-11-07T03:00:00.000Z";
    const a = tmpDir("pla");
    eq(share.turn(a, "a", 1, now, week).ok, true);
    share.charge(a, now);
    const regPath = share.registryPath();
    const before = readText(regPath);
    const held = acquireFileLock(regPath, { timeoutMs: 100 });
    try {
        const t = share.turn(a, "a", 1, now, week, { timeoutMs: 100 });
        eq(t.ok, false, "kilitliyken turn zarifçe reddetmeli");
        ok(Array.isArray(t.active), "turn.active dizi kalmalı (cycle sözleşmesi)");
        eq(share.charge(a, now, { timeoutMs: 100 }), undefined, "charge dönüş biçimi değişmemeli");
    } finally {
        releaseFileLock(held);
    }
    eq(readText(regPath), before, "kilitliyken kayıt bozulmamalı");
    eq(share.turn(a, "a", 1, now, week).ok, true, "kilit kalkınca turn yine çalışır");
    share.charge(a, now);
    eq(share.listProjects().find((p) => p.name === "a").used, 2, "kayıt sağlam, sayaç kilit sonrası işler");
});

// ---------------------------------------------------------------- memory
test("hafıza: notlar, DUR, ÖNCE, cevaplanmış sorular, dersler", () => {
    const cfg = project("mem");
    const dir = path.join(cfg.root, ".evrim/otonom");
    eq(memory.notes(cfg), { stop: false, unread: [], first: [], objections: 0 });
    fs.appendFileSync(path.join(dir, "NOTLAR.md"), "[okundu 2026-11-12] eski not\nMenü rengini beğenmedim, geri al\nÖNCE: kayıt hatasını düzelt\n");
    const n = memory.notes(cfg);
    eq([n.stop, n.unread.length, n.first.length, n.objections], [false, 2, 1, 1]);
    fs.appendFileSync(path.join(dir, "NOTLAR.md"), "DUR\n");
    eq(memory.notes(cfg).stop, true);

    eq(memory.answered(cfg), { answered: [], openCount: 0 });
    const q = readText(path.join(dir, "SORULAR.md")).replace("## Kapananlar", "### 2026-11-12 · Yazı tipi indirilsin mi?\nNeden: ...\n**Cevap:** Hayır, sistem yazı tipi kalsın.\n\n### 2026-11-12 · İkinci soru\n**Cevap:** (sahibi buraya yazar)\n\n## Kapananlar");
    writeText(path.join(dir, "SORULAR.md"), q);
    const a = memory.answered(cfg);
    eq([a.openCount, a.answered.length, a.answered[0].answer], [2, 1, "Hayır, sistem yazı tipi kalsın."]);

    eq(memory.lessons(cfg), [], "şablondaki örnek ders sayılmamalı");
    fs.appendFileSync(path.join(dir, "DERSLER.md"), "- X yapınca Y oldu → Z (GUNLUK: 2026-11-12 10:00) [evrensel]\n");
    eq(memory.lessons(cfg).length, 1);
    eq(memory.journalTail(cfg), "", "şablon açıklaması günlük sayılmamalı");
});

// ---------------------------------------------------------------- cycle
test("çevrim: begin → iş → end; sayaçlar, günlük, kilit", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("cyc"), "home");
    const cfg = project("cycle");
    const now = at("2026-11-17T15:00:00Z");
    const b = begin(cfg, { five: "40", week: "30", session: "s1" }, now);
    eq(b.decision, "GO");
    ok(b.lines.some((l) => l === "KIMLIK: s1"), "kimlik satırı");
    ok(b.lines.some((l) => l === "DAMITMA: hayır"), "damıtma satırı");
    ok(fs.existsSync(path.join(cfg.root, ".evrim/otonom/lock")), "kilit alınmalı");
    eq(begin(cfg, { five: "40", week: "30", session: "s2" }, now).decision, "MESGUL");

    writeText(path.join(cfg.root, "src/a.js"), "export const a = 1;\n");
    git(["add", "-A"], cfg.root); git(["commit", "-qm", "iş"], cfg.root);
    const e = end(cfg, { id: "s1", did: "a.js eklendi", cost: "%3 kota, 0 $", worth: "evet", five: "43", week: "31", next: "b.js" }, now);
    ok(e[0].includes("1 commit"), "commit sayısı: " + e[0]);
    ok(!fs.existsSync(path.join(cfg.root, ".evrim/otonom/lock")), "kilit bırakılmalı");
    const s = loadState(cfg);
    eq([s.total, s.idleCycles, s.sinceDistill, s.open], [1, 0, 1, null]);
    const journal = readText(path.join(cfg.root, ".evrim/otonom/GUNLUK.md"));
    ok(journal.includes("Yaptım: a.js eklendi") && journal.includes("kota 5s %43 / hafta %31") && journal.includes("Sıradaki: b.js"), "günlük kaydı");
    ok(memory.journalTail(cfg).includes("a.js eklendi"), "günlük kuyruğu");

    // Commit'siz çevrim sayılır; pahalı çevrim uyarılır.
    begin(cfg, { five: "43", week: "31", session: "s3" }, now);
    const e2 = end(cfg, { id: "s3", did: "araştırma", five: "60", week: "33" }, now);
    ok(e2.some((l) => /UYARI: bu çevrim pencerenin %17/.test(l)), "pahalı çevrim uyarısı: " + e2.join(" / "));
    eq([loadState(cfg).idleCycles, loadState(cfg).wasted], [1, 1]);

    // Work committed on another branch (e.g. a separate worktree) counts; the idle streak resets.
    begin(cfg, { five: "60", week: "33", session: "s4" }, now);
    git(["branch", "yan"], cfg.root);
    const wt = path.join(tmpDir("cyc-wt"), "wt");
    ok(git(["worktree", "add", "-q", wt, "yan"], cfg.root).ok, "worktree");
    writeText(path.join(wt, "src/b.js"), "export const b = 1;\n");
    git(["add", "-A"], wt); git(["commit", "-qm", "yan iş"], wt);
    const e3 = end(cfg, { id: "s4", did: "yan dalda iş", five: "61", week: "33" }, now);
    ok(e3[0].includes("1 commit"), "başka daldaki commit sayılmalı: " + e3[0]);
    eq(loadState(cfg).idleCycles, 0);
});

test("çevrim: kapı kapalıyken kilit tutulmaz; DUR her şeyin önünde", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("cyc"), "home");
    const cfg = project("cycle2");
    const now = at("2026-11-17T15:00:00Z");
    const b = begin(cfg, { five: "91", week: "30", "five-resets": "2026-11-17T15:30:00Z" }, now);
    eq(b.decision, "CIK");
    ok(b.lines.includes("UYKU: 1920"), "sıfırlanmaya kadar + 2 dk: " + b.lines.join(" / "));
    ok(!fs.existsSync(path.join(cfg.root, ".evrim/otonom/lock")), "CIK kararında kilit kalmamalı");
    eq(begin(cfg, { five: "86", week: "30" }, now).decision, "KUCUK");
    end(cfg, { did: "küçük iş", five: "87", week: "30" }, now);

    // Kota okunamıyor: iki kez küçük adım, üçüncüde bekle.
    eq(begin(cfg, { five: "unknown", week: "unknown" }, now).decision, "KUCUK"); end(cfg, {}, now);
    eq(begin(cfg, {}, now).decision, "KUCUK"); end(cfg, {}, now);
    eq(begin(cfg, {}, now).decision, "CIK");
    eq(begin(cfg, { five: "10", week: "10" }, now).decision, "GO"); end(cfg, { five: "11", week: "10" }, now);

    fs.appendFileSync(path.join(cfg.root, ".evrim/otonom/NOTLAR.md"), "DUR\n");
    eq(begin(cfg, { five: "10", week: "10" }, now).decision, "DUR");
    ok(!fs.existsSync(path.join(cfg.root, ".evrim/otonom/lock")), "DUR kararında kilit alınmamalı");
});

test("çevrim: damıtma her N çalışan çevrimde bir", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("cyc"), "home");
    const cfg = project("cycle3");
    cfg.evolution.distillEveryCycles = 2;
    const now = at("2026-11-17T15:00:00Z");
    for (let i = 0; i < 2; i++) { begin(cfg, { five: "10", week: "10" }, now); end(cfg, { five: "11", week: "10" }, now); }
    ok(begin(cfg, { five: "10", week: "10" }, now).lines.includes("DAMITMA: evet"), "iki çevrim sonra damıtma zamanı");
});

// ---------------------------------------------------------------- recover
test("kurtarma: bayat kilit ve yarım birleştirme bulunur, düzeltilir", () => {
    const cfg = project("rec");
    eq(find(cfg).map((f) => f.id), []);
    const lock = path.join(cfg.root, ".evrim/otonom/lock");
    acquire(lock, "olu", 90, at("2020-01-01T00:00:00Z"));
    // İki dalda aynı satır değişir → çakışan birleştirme yarım kalır.
    const base = git(["symbolic-ref", "--short", "HEAD"], cfg.root).out;
    writeText(path.join(cfg.root, "f.txt"), "a\n"); commitAll(cfg.root, "f");
    git(["checkout", "-qb", "yan"], cfg.root); writeText(path.join(cfg.root, "f.txt"), "yan\n"); commitAll(cfg.root, "yan");
    git(["checkout", "-q", base], cfg.root); writeText(path.join(cfg.root, "f.txt"), "ana\n"); commitAll(cfg.root, "ana");
    ok(!git(["merge", "yan"], cfg.root).ok, "birleştirme çakışmalı");
    const found = find(cfg);
    const ids = found.map((f) => f.id);
    ok(ids.includes("bayat-kilit") && ids.includes("yarim-birleştirme") && ids.includes("cakisma"), "bulgular: " + ids.join(","));
    fix(cfg, found);
    eq(find(cfg).map((f) => f.id), [], "düzeltme sonrası temiz");
    eq(readText(path.join(cfg.root, "f.txt")).trim(), "ana", "iş kaybolmamalı");
});

// ---------------------------------------------------------------- doctor
test("doctor: powercfg çıktısı dilden bağımsız okunur", () => {
    const text = `
  Alt Grup GUID'si: 238c9fa8-0aad-41ed-83f4-97be242c8f20  (Uyku)
    Güç Ayarı GUID'si: 29f6c1db-86da-48c5-9fdb-f2b67b1f44da  (Şu süreden sonra uyu)
      Olası En Düşük Ayar: 0x00000000
      Olası En Yüksek Ayar: 0xffffffff
      Geçerli AC Güç Ayarı Dizini: 0x00000000
      Geçerli DC Güç Ayarı Dizini: 0x00000384

    Güç Ayarı GUID'si: 9d7815a6-7ee4-497e-8888-515a05f02364  (Şu süreden sonra hazırda beklet)
      Geçerli AC Güç Ayarı Dizini: 0x00002a30
      Geçerli DC Güç Ayarı Dizini: 0x00002a30
    Güç Ayarı GUID'si: 5ca83367-6e45-459f-a27b-476b1d01c936  (Kapak kapatma eylemi)
      Olası Ayar Dizini: 000
      Geçerli AC Güç Ayarı Dizini: 0x00000001
      Geçerli DC Güç Ayarı Dizini: 0x00000001`;
    eq(powerSetting(text, "29f6c1db-86da-48c5-9fdb-f2b67b1f44da"), { ac: 0, dc: 900 });
    eq(powerSetting(text, "9d7815a6-7ee4-497e-8888-515a05f02364"), { ac: 10800, dc: 10800 });
    eq(powerSetting(text, "5ca83367-6e45-459f-a27b-476b1d01c936"), { ac: 1, dc: 1 });
    eq(powerSetting(text, "00000000-0000-0000-0000-000000000000"), null);
});

test("gate: tempo 5 saatlik pencereyi sıfırlanmadan hemen önce çıkış eşiğine yayar", () => {
    const g = { fiveHourExit: 90 };
    const now = new Date("2026-11-14T09:00:00Z");
    const resets = (h) => new Date(now.getTime() + h * 3600e3).toISOString();
    eq(pace({ five: 45, fiveResetsAt: resets(2.5) }, g, now).mode, "NORMAL");
    eq(pace({ five: 70, fiveResetsAt: resets(2.5) }, g, now).mode, "YAVAS");
    eq(pace({ five: 10, fiveResetsAt: resets(2.5) }, g, now).mode, "HIZLAN");
    eq(pace({ five: 10 }, g, now), null);
});

test("gate: tempo ölçülür; kapanan pencere düşük bittiyse 'yavaş kaldı' der", () => {
    const g = { fiveHourExit: 90 };
    const old = [{ five: 30, resets: "A", mode: "YAVAS" }, { five: 55, resets: "A", mode: "NORMAL" }];
    eq(paceReview(old, { five: 2, resets: "B" }, g).hint.startsWith("yavaş"), true);
    eq(paceReview(old, { five: 60, resets: "A" }, g), null);
    eq(paceReview([{ five: 88, resets: "A", mode: "NORMAL" }], { five: 1, resets: "B" }, g).hint.startsWith("iyi"), true);
});

test("parseArgs: --flag=değer destekler (boş değer, = içeren değer, sonraki konumsalı yemez)", async () => {
    const { parseArgs } = await import("../core/lib/util.js");
    // --flag=deger: sonraki arguman konumsal kalir, yenmez.
    eq(parseArgs(["--flag=deger", "konum"]).flag, "deger", "--flag=deger");
    eq(parseArgs(["--flag=deger", "konum"])._, ["konum"], "sonraki konumsal yenmez");
    // Bos deger de gecerlidir.
    eq(parseArgs(["--flag=", "konum"]).flag, "", "bos deger");
    eq(parseArgs(["--flag=", "konum"])._, ["konum"], "bos degerde de konumsal yenmez");
    // Degerdeki "=" korunur (yalniz ilk "=" bolunur).
    eq(parseArgs(["--flag=9=3"]).flag, "9=3", "= iceren deger");
    eq(parseArgs(["--flag=--diger"]).flag, "--diger", "tireli deger");
    // Eski bicimler aynen kalir: --flag deger / --flag (true) / sonraki bayrak deger olmaz.
    eq(parseArgs(["--flag", "deger"]).flag, "deger", "--flag deger");
    eq(parseArgs(["--flag"]).flag, true, "yalniz --flag");
    eq(parseArgs(["--flag", "--diger"]).flag, true, "sonraki bayrak deger olmaz");
    eq(parseArgs(["konum", "--flag=x"])._, ["konum"], "karisik sira");
});

// ---------------------------------------------------------------- knowledge bozuk satir karantinasi (MOTOR v2 B4)
test("knowledge (B4): bozuk satır sonraki yazımda bir kez karantinaya düşer, geçerli satır aynen kalır", async () => {
    const knowledge = await import("../core/autonomy/knowledge.js");
    const root = tmpDir("kn-corrupt");
    const now = new Date("2026-12-10T10:00:00Z");
    const valid = knowledge.makeEntry({ type: "lesson", fact: "geçerli ders satırı aynen kalır", now });
    writeText(knowledge.file(root), [JSON.stringify(valid), "{ bozuk satır bir", "   ", "{ bozuk satır bir", "düz metin bozuk"].join("\n") + "\n");
    eq(knowledge.load(root).map((e) => e.id), [valid.id], "bozuk dosyada okuma geçerliyi döner, crash yok");
    ok(!fs.existsSync(knowledge.corruptFile(root)), "salt okuma karantina yazmaz");
    const added = knowledge.makeEntry({ type: "lesson", fact: "yeni geçerli ders eklenir", now });
    knowledge.add(root, [added]);
    eq(knowledge.load(root).map((e) => e.id), [valid.id, added.id], "geçerli satırlar değişmedi");
    eq(readText(knowledge.corruptFile(root)).trim().split("\n"), ["{ bozuk satır bir", "düz metin bozuk"], "bozuk satırlar birebir, bir kez, ilk görülen sırada karantinada");
    // Dosya geri yüklenirse (rollback/yedek) aynı bozuk satır yeniden karantinaya düşmez.
    writeText(knowledge.file(root), readText(knowledge.file(root)) + "{ bozuk satır bir\n");
    knowledge.add(root, [knowledge.makeEntry({ type: "lesson", fact: "üçüncü ders sonra eklenir", now })]);
    eq(readText(knowledge.corruptFile(root)).trim().split("\n"), ["{ bozuk satır bir", "düz metin bozuk"], "aynı satır ikinci kez yazılmaz");
    eq(knowledge.load(root).length, 3, "geçerli dersler yine aynen duruyor");
});

test("knowledge (B4): migratedText karantinayı aynı adımda yazar; tamamen bozuk dosya boş döner, temiz yazımda karantina oluşmaz", async () => {
    const knowledge = await import("../core/autonomy/knowledge.js");
    const now = new Date("2026-12-10T10:00:00Z");
    const root = tmpDir("kn-corrupt-migrate");
    const valid = knowledge.makeEntry({ type: "lesson", fact: "göçte geçerli ders korunur", now });
    writeText(knowledge.file(root), JSON.stringify(valid) + "\n{ bozuk göç satırı\n");
    const text = knowledge.migratedText(root, ".evrim/otonom", now);
    eq(text.trim().split("\n").map((l) => JSON.parse(l).id), [valid.id], "migratedText yalnız geçerliyi taşır");
    eq(readText(knowledge.corruptFile(root)).trim(), "{ bozuk göç satırı", "göç metni üretilirken karantina yazıldı");
    eq(knowledge.migratedText(root, ".evrim/otonom", now), text, "tekrarlanan plan aynı metni verir");
    eq(readText(knowledge.corruptFile(root)).trim(), "{ bozuk göç satırı", "tekrarlanan plan karantinayı çoğaltmaz");

    const bad = tmpDir("kn-corrupt-all");
    writeText(knowledge.file(bad), "{ tamamen bozuk\n");
    eq(knowledge.load(bad), [], "tamamen bozuk dosya boş döner, crash yok");
    knowledge.note(bad, { type: "lesson", fact: "bozuk dosyaya ilk geçerli ders", now });
    eq(knowledge.load(bad).length, 1, "bozuk dosyaya yazım geçerliyi ekler");
    eq(readText(knowledge.corruptFile(bad)).trim(), "{ tamamen bozuk");

    const clean = tmpDir("kn-clean");
    knowledge.note(clean, { type: "lesson", fact: "temiz dosyaya geçerli ders", now });
    ok(!fs.existsSync(knowledge.corruptFile(clean)), "bozuk satır yoksa karantina dosyası oluşmaz");
});

// ---------------------------------------------------------------- A6 privacy patterns (B6): fixtures are assembled at run time so this file stays clean for the real scan.
test("gizlilik A6: öneksiz anahtar, Bearer ve parola atamaları SECRET_RES'te yakalanır; yer tutucular ve değişken başvuruları yakalanmaz", async () => {
    const { SECRET_RES } = await import("../core/lib/secrets.js");
    const jp = (...p) => p.join("");
    const hit = (s) => { for (const r of SECRET_RES) { r.lastIndex = 0; if (r.test(s)) return true; } return false; };
    const longVal = "Ab3dEf7hIjKlMnOpQrStUvWx";
    const positives = [
        jp("apiKey = \"", longVal, "\""),
        jp("\"api", "_key\": \"", longVal, "\""),
        jp("API_KEY=", longVal, "Yz1234"),
        jp("secretKey: '", longVal, "'"),
        jp("accessToken = \"", longVal, "\""),
        jp("to", "ken = \"", longVal, "\""),
        jp("sec", "ret = \"", longVal, "\""),
        jp("Authorization: Bear", "er ", longVal),
        jp("pass", "word = \"hunter2hunter\""),
        jp("db_pass", "word: 'S3cr3t!wxyz9'"),
        jp("paro", "la = \"cokgizlisifre99\""),
        jp("şif", "re = \"cokgizlisifre99\""),
        jp("DB_PASS", "WORD=SuperSecret123"),
        jp("PARO", "LA=gizlisifre42"),
        jp("sk-", "proj_1234567890abcdefGHIJKL"), // pre-existing prefix patterns still captured
        jp("ghp_", "0123456789abcdefghijKLMNOP"),
    ];
    for (const s of positives) ok(hit(s), "yakalamalı: " + s.slice(0, 40));
    const negatives = [
        jp("const apiKey = process.env.OPENAI_API_KEY;"),
        jp("const apiKey = configuredApiKeyValue;"),
        jp("apiKey = \"abc123\""),
        jp("apiKey = \"YOUR_API_KEY_HERE\""),
        "auth = `Bearer ${" + "token}`", // template reference, not a literal token
        jp("Authorization: Bearer <", "token>"),
        jp("Bearer bonds are tradable instruments"),
        jp("const to", "ken = getAccessToken();"),
        jp("const pass", "word = process.env.DB_PASSWORD;"),
        jp("pass", "word = \"********\""),
        jp("pass", "word: z.string().min(8)"),
        jp("pass", "wordHash = \"abcdef0123456789abcdef\""),
        jp("pass", "word = \"abc\""),
        jp("pass", "word = someLongVariableName"),
    ];
    for (const s of negatives) ok(!hit(s), "yakalamamalı: " + s.slice(0, 60));
});

// ---------------------------------------------------------------- A9: doctor exit contract, init --lang en, usage errors
async function captureIo(fn) {
    const olog = console.log, oerr = console.error, out = [], err = [];
    console.log = (...a) => out.push(a.join(" ")); console.error = (...a) => err.push(a.join(" "));
    try { return { result: await fn(), out: out.join("\n"), err: err.join("\n") }; }
    finally { console.log = olog; console.error = oerr; }
}

test("A9 doctor: çıkış sözleşmesi — ✗ satırı varsa 1, yoksa (!/✓ ile) 0", async () => {
    const { doctorExitCode, run: doctorRun, check } = await import("../core/cli/doctor.js");
    eq(doctorExitCode([]), 0, "bulgu yok");
    eq(doctorExitCode([["✓", "her şey tamam"]]), 0, "yalnız ✓");
    eq(doctorExitCode([["✓", "tamam"], ["!", "uyarı satırı"]]), 0, "! bilgi satırı çıkış kodunu değiştirmez");
    eq(doctorExitCode([["!", "uyarı"], ["✗", "kritik bulgu"]]), 1, "bir ✗ yeterli");
    // Integration: a folder with no config/git is critical findings -> run() returns 1, check() says the same.
    const empty = tmpDir("a9-doc-empty");
    eq(check(empty).exitCode, 1, "check().exitCode");
    const { result } = await captureIo(() => doctorRun({ _: [], dir: empty }));
    eq(result, 1, "doctor.run boş klasörde 1");
});

test("A9 init --lang en: ara mesajlar İngilizce, TR davranışı aynı", async () => {
    const { run: initRun } = await import("../core/cli/init.js");
    const enDir = tmpDir("a9-init-en");
    const en = init(enDir, { name: "en-proj", lang: "en" });
    const enNotes = en.notes.join("\n");
    ok(enNotes.includes("detected:"), "en detected notu: " + enNotes);
    ok(enNotes.includes("no familiar project file found"), "en detectedNone");
    ok(enNotes.includes("universal lessons:"), "en universal notu: " + enNotes);
    ok(enNotes.includes("not yet its own git repository"), "en notOwnRepo notu (git'siz klasör)");
    for (const tr of ["algılanan:", "derleme:", "evrensel dersler:", "henüz kendi git deposu değil", ".gitignore'a eklendi"]) ok(!enNotes.includes(tr), "en notes'ta Türkçe kalmamalı: " + tr);
    // Console lines of init run (no doctor/setup noise): counts/notes/final all from the language table.
    const enRunDir = tmpDir("a9-init-en-run");
    const enRun = await captureIo(() => initRun({ _: [], dir: enRunDir, name: "en-run", lang: "en", "no-doctor": true, "no-setup": true }));
    eq(enRun.result, 0, "init run en dönüşü");
    ok(enRun.out.includes("new files:"), "en counts satırı: " + enRun.out);
    ok(enRun.out.includes("detected:"), "en run detected satırı");
    ok(enRun.out.includes("Next: open this folder"), "en kapanış satırı");
    for (const tr of ["yeni dosya:", "algılanan:", "makine becerisi", "Her şey hazır"]) ok(!enRun.out.includes(tr), "en çıktısında Türkçe kalmamalı: " + tr);
    // TR is byte-for-byte the historic wording (notes + console).
    const trDir = tmpDir("a9-init-tr");
    const tr = init(trDir, { name: "tr-proj" });
    ok(tr.notes.join("\n").includes("algılanan:"), "tr detected notu aynı");
    ok(tr.notes.join("\n").includes("evrensel dersler: paketten"), "tr universal notu aynı");
    const trRunDir = tmpDir("a9-init-tr-run");
    const trRun = await captureIo(() => initRun({ _: [], dir: trRunDir, name: "tr-run", "no-doctor": true, "no-setup": true }));
    ok(trRun.out.includes("yeni dosya:"), "tr counts satırı aynı: " + trRun.out);
    ok(trRun.out.includes("Her şey hazır!"), "tr kapanış satırı aynı");
});

test("A9 usage: ref/cycle önce doğrular, stderr + çıkış 2 (proje yüklemeden)", async () => {
    const { main } = await import("../bin/cv.js");
    const empty = tmpDir("a9-usage-empty"); // no .evrim here: a masked order would say "kurulu değil"
    for (const [argv, needle] of [
        [["ref", "--dir", empty], "Kullanım: cv ref"],
        [["ref", "bogus", "--dir", empty], "Kullanım: cv ref"],
        [["ref", "license", "--dir", empty], "Kullanım: cv ref"],
        [["cycle", "--dir", empty], "kullanım: cv cycle"],
        [["cycle", "bogus", "--dir", empty], "kullanım: cv cycle"],
    ]) {
        const r = await captureIo(() => main(argv));
        eq(r.result, 2, "çıkış 2: " + argv.join(" "));
        ok(r.err.includes(needle), "kullanım stderr'de: " + argv.join(" ") + " → " + r.err);
        eq(r.out, "", "kullanım hatası stdout'a yazılmamalı: " + argv.join(" "));
        ok(!r.err.includes("kurulu değil"), "doğrulama proje yüklemeden önce gelmeli: " + argv.join(" "));
    }
    const unknown = await captureIo(() => main(["bilinmeyen-komut"]));
    eq(unknown.result, 2, "bilinmeyen komut da kullanım hatası");
    ok(unknown.err.includes("Bilinmeyen komut:"), "bilinmeyen komut stderr'de");
    // name needs no project and stays a normal success path.
    const named = await captureIo(() => main(["ref", "name", "Merhaba Dünya", "--dir", empty]));
    eq(named.result, 0, "ref name projesiz çalışır");
    ok(named.out.length > 0, "ref name çıktısı");
    // Direct run() callers see the single UsageError type (cycle threw before, now typed).
    const { run: cycleRun } = await import("../core/cli/cycle.js");
    const { UsageError } = await import("../bin/cv.js");
    let caught = null;
    try { await cycleRun({ _: [], dir: empty }); } catch (e) { caught = e; }
    ok(caught instanceof UsageError, "cycle UsageError fırlatır");
    eq([caught.usage, caught.exitCode], [true, 2], "UsageError sözleşmesi");
});

// ---------------------------------------------------------------- telegram (v2 A10: token env-only)
const TG_FILE_TOKEN = "FAKE-FILE-TOKEN-do-not-use-111";
const TG_ENV_TOKEN = "FAKE-ENV-TOKEN-for-test-222";
async function captureLog(fn) {
    const orig = console.log, lines = [];
    console.log = (...a) => lines.push(a.join(" "));
    try { return { ret: await fn(), lines }; } finally { console.log = orig; }
}
function telegramProject(label, file) {
    const cfg = project(label);
    writeJson(TG_CONFIG_FILE(cfg), file);
    return cfg;
}

test("telegram A10: resolve yalnız ortam değişkeninden okur; dosya token'ı yok sayılır ve sızmaz", () => {
    eq(TELEGRAM_TOKEN_ENV, "CV_TELEGRAM_TOKEN", "env adı kararı");
    const cfg = telegramProject("tg-resolve", { chatId: "42", token: TG_FILE_TOKEN });
    let s = resolveTelegramSettings(cfg, {});
    eq([s.token, s.chatId, s.ready, s.fileTokenPresent], [null, "42", false, true], "env yokken dosya token'ı kullanılmaz");
    s = resolveTelegramSettings(cfg, { CV_TELEGRAM_TOKEN: TG_ENV_TOKEN });
    eq([s.token, s.chatId, s.ready, s.fileTokenPresent], [TG_ENV_TOKEN, "42", true, true], "env token'ı kazanır");
    s = resolveTelegramSettings(cfg, { CV_TELEGRAM_TOKEN: "   " });
    eq([s.token, s.ready], [null, false], "boş env token'ı yok sayılır");
    ok(!JSON.stringify(resolveTelegramSettings(cfg, {})).includes(TG_FILE_TOKEN), "dosya token değeri sonuca girmez");
    const cfg2 = telegramProject("tg-resolve-chat", {});
    s = resolveTelegramSettings(cfg2, { CV_TELEGRAM_TOKEN: TG_ENV_TOKEN, CV_TELEGRAM_CHAT: "7" });
    eq([s.token, s.chatId, s.ready, s.fileTokenPresent], [TG_ENV_TOKEN, "7", true, false], "chat env yedeği çalışır");
});

test("telegram A10: yalnız dosya token'ı varken test/poll/done ağa çıkmadan reddedilir, uyarı yolu gösterir, dosya temizlenir", async () => {
    const cfg = telegramProject("tg-fileonly", { chatId: "42", token: TG_FILE_TOKEN });
    let called = 0;
    const fake = async () => { called++; return { handled: 0, ignored: 0, actions: [] }; };
    const r = await captureLog(() => telegramRun({ _: ["test"], dir: cfg.root }, { env: {}, api: fake, poll: fake, notifyDone: fake }));
    eq(r.ret, 1, "dosya token'ı hazır sayılmaz");
    eq(called, 0, "hiçbir taşıma çağrılmadı (ağ yok)");
    const out = r.lines.join("\n");
    ok(out.includes("CV_TELEGRAM_TOKEN") && out.includes("kullanılmıyor"), "uç: " + out);
    ok(!out.includes(TG_FILE_TOKEN), "token değeri çıktıda yok");
    eq(readJson(TG_CONFIG_FILE(cfg)), { chatId: "42" }, "düz metin token dosyadan kaldırıldı, chat korundu");
});

test("telegram A10: setup --token saklamaz; hazır dosya token'ını da yazar, ikisinde de belirteç basılmaz", async () => {
    const cfg = telegramProject("tg-setup-token", { chatId: "1" });
    let r = await captureLog(() => telegramRun({ _: ["setup"], dir: cfg.root, chat: 42, token: TG_FILE_TOKEN }, { env: {} }));
    eq(r.ret, 0);
    eq(readJson(TG_CONFIG_FILE(cfg)), { chatId: "42" }, "--token dosyaya yazılmadı");
    let out = r.lines.join("\n");
    ok(out.includes("kaydedilmedi") && out.includes("CV_TELEGRAM_TOKEN") && !out.includes(TG_FILE_TOKEN), "uç: " + out);

    const cfg2 = telegramProject("tg-setup-strip", { chatId: "1", token: TG_FILE_TOKEN, extra: "korunur" });
    r = await captureLog(() => telegramRun({ _: ["setup"], dir: cfg2.root, chat: "43" }, { env: {} }));
    eq(r.ret, 0);
    eq(readJson(TG_CONFIG_FILE(cfg2)), { chatId: "43", extra: "korunur" }, "setup eski token'ı temizler, öteki anahtarlar korunur");
    out = r.lines.join("\n");
    ok(out.includes("kaldırıldı") && !out.includes(TG_FILE_TOKEN), "uç: " + out);
});

test("telegram A10: test/poll/done sahte taşımayla env token'ını kullanır; dosya token'ı asla kullanılmaz/basılmaz", async () => {
    const cfg = telegramProject("tg-transport", { chatId: "42", token: TG_FILE_TOKEN });
    const calls = [];
    let r = await captureLog(() => telegramRun({ _: ["test"], dir: cfg.root }, {
        env: { CV_TELEGRAM_TOKEN: TG_ENV_TOKEN },
        api: async (token, method, body) => { calls.push(["api", token, method, body.chat_id]); },
    }));
    eq(r.ret, 0);
    eq(calls, [["api", TG_ENV_TOKEN, "sendMessage", "42"]], "test yalnız env token'ı ile gider");
    ok(!r.lines.join("\n").includes(TG_ENV_TOKEN) && !r.lines.join("\n").includes(TG_FILE_TOKEN), "çıktıda belirteç yok");
    eq(readJson(TG_CONFIG_FILE(cfg)), { chatId: "42" });

    const cfg2 = telegramProject("tg-poll-done", { chatId: "42", token: TG_FILE_TOKEN });
    let pollEnvToken = null;
    r = await captureLog(() => telegramRun({ _: ["poll"], dir: cfg2.root }, {
        env: { CV_TELEGRAM_TOKEN: TG_ENV_TOKEN },
        poll: async (_cfg, opts) => { pollEnvToken = opts.env && opts.env.CV_TELEGRAM_TOKEN; return { handled: 0, ignored: 0, actions: [] }; },
    }));
    eq([r.ret, pollEnvToken], [0, TG_ENV_TOKEN], "poll env token'ını alır");

    writeText(path.join(cfg2.root, cfg2.docs.roadmap), "# Yol\n- [x] iş\n");
    const cfgJsonPath = path.join(cfg2.root, ".evrim/config.json");
    const cfgJson = readJson(cfgJsonPath); cfgJson.kurulum = "tamam"; writeJson(cfgJsonPath, cfgJson);
    let doneEnvToken = null;
    r = await captureLog(() => telegramRun({ _: ["done"], dir: cfg2.root }, {
        env: { CV_TELEGRAM_TOKEN: TG_ENV_TOKEN },
        notifyDone: async (_cfg, _info, opts) => { doneEnvToken = opts.env && opts.env.CV_TELEGRAM_TOKEN; return { sent: true }; },
    }));
    eq([r.ret, doneEnvToken], [0, TG_ENV_TOKEN], "done env token'ını alır");
    ok(!r.lines.join("\n").includes(TG_ENV_TOKEN) && !r.lines.join("\n").includes(TG_FILE_TOKEN), "done çıktısında belirteç yok");
    eq(readJson(TG_CONFIG_FILE(cfg2)), { chatId: "42" }, "poll ilk geçişte dosyayı temizledi; done da temiz buldu");
});

test("watch: STATUS çıktısı telegram belirteçlerini içermez (watch token okumaz)", async () => {
    const cfg = telegramProject("tg-watch", { chatId: "42", token: TG_FILE_TOKEN });
    const prev = process.env.CV_TELEGRAM_TOKEN;
    process.env.CV_TELEGRAM_TOKEN = TG_ENV_TOKEN;
    try {
        const r = await captureLog(() => watchRun({ dir: cfg.root, once: true }));
        eq(r.ret, 0);
        const out = r.lines.join("\n");
        ok(!out.includes(TG_FILE_TOKEN) && !out.includes(TG_ENV_TOKEN), "watch çıktısında token yok");
        ok(fs.existsSync(path.join(cfg.root, ".evrim/STATUS.md")), "STATUS.md yazıldı");
    } finally {
        if (prev === undefined) delete process.env.CV_TELEGRAM_TOKEN; else process.env.CV_TELEGRAM_TOKEN = prev;
    }
});

// ---------------------------------------------------------------- C8 koşu otopsisi / öz-yansıtma (H33/H34)
test("C8 otopsi: biten koşu aday çıkarmaz; yarım/başarısız koşu knowledge'a aday (aday) düşer, kalıcı ders olmaz, tekrarı birleşir", async () => {
    const knowledge = await import("../core/autonomy/knowledge.js");
    const autotune = await import("../core/autonomy/autotune.js");
    const cfg = project("c8-otopsi");
    const dir = path.join(cfg.root, cfg.delegate.stateDir);
    writeJson(path.join(dir, "T-100.json"), { runs: [
        { at: "2026-11-20T00:00:00Z", steps: 40, stopReason: "finish", status: "done", kind: "first" },
        { at: "2026-11-20T01:00:00Z", steps: 200, stopReason: "steps", status: "blocked", kind: "first" },
        { at: "2026-11-20T02:00:00Z", steps: 12, stopReason: "api", apiKind: "billing", status: "blocked", kind: "fix" }
    ] });
    eq(knowledge.autopsyOf({ status: "done", stopReason: "finish", steps: 5 }), null, "biten koşuda kanıt yok");
    eq(knowledge.autopsyOf(null), null, "kayıt yoksa aday yok");
    const half = knowledge.autopsyOf({ task: "T-100", status: "blocked", stopReason: "steps", steps: 200 });
    ok(half && half.type === "autopsy-candidate" && half.confidence === "aday", "yarım koşu aday tipi/confidence taşır");
    ok(half.fact.includes("adım sınırında yarım kaldı") && half.recommendation.includes("adım bütçesini"), "otopsi nedeni + önerisi: " + half.fact);
    const s = autotune.autopsyRecent(cfg, autotune.runs(cfg), { now: at("2026-11-21T00:00:00Z") });
    eq([s.scanned, s.candidates.length, s.added, s.merged], [3, 2, 2, 0], "yalnız başarısız/yarım koşular aday oldu");
    const stored = knowledge.load(cfg.root);
    eq(stored.length, 2, "iki aday depoda");
    ok(stored.every((e) => e.type === "autopsy-candidate" && e.confidence === "aday"), "doğrudan kalıcı ders (lesson/observed) değil");
    ok(stored[0].provenance[0].source.includes("state/delegate"), "kaynak koşu dosyasına işaret eder: " + JSON.stringify(stored[0].provenance));
    const again = autotune.autopsyRecent(cfg, autotune.runs(cfg), { now: at("2026-11-21T00:00:00Z") });
    eq([again.added, again.merged, knowledge.load(cfg.root).length], [0, 2, 2], "aynı otopsi ikinci kez yazılmaz, birleşir");
    eq(knowledge.retrieve(cfg.root, { text: "T-100 adım sınırında", files: ["core/x.js"] }).filter((h) => h.entry.type === "autopsy-candidate").length, 0, "aday retrieve'a kalıcı ders gibi girmez");
    // Kaynak bekçisi: adayın dosyaları yoksa özet düşer, dosya gelince geri döner.
    const root2 = tmpDir("c8-guard");
    knowledge.recordAutopsy(root2, { task: "kaybolan iş", status: "blocked", stopReason: "loop", steps: 9, files: ["src/gone.rs"] }, { now: at("2026-11-21T00:00:00Z") });
    eq(knowledge.autopsies(root2).length, 0, "dosyası silinen adayın kaynağı bayat: özete girmez");
    eq(knowledge.autopsySummary(root2).length, 0, "bayat aday özeti boş");
    writeText(path.join(root2, "src/gone.rs"), "x\n");
    eq(knowledge.autopsies(root2).length, 1, "dosya dönünce aday özete döner");
});

test("C8 öz-yansıtma: prime önceki otopsilerin bütçeli özetini gösterir; otopsi yokken blok yok", async () => {
    const knowledge = await import("../core/autonomy/knowledge.js");
    const { prime } = await import("../core/autonomy/cycle.js");
    const cfg = project("c8-prime");
    ok(!prime(cfg, { task: "rapor işi" }, at("2026-11-21T00:00:00Z")).lines.some((l) => l.startsWith("ONCEKI OTOPSILER")), "otopsi yokken blok da yok");
    const stops = [["steps", "blocked"], ["loop", "blocked"], ["budget", "blocked"], ["stagnation", "blocked"], ["api", "blocked"]];
    stops.forEach(([stop, status], i) => {
        knowledge.recordAutopsy(cfg.root, { task: `gorev-${i + 1} ${stop} denemesi`, status, stopReason: stop, steps: 10 + i, at: `2026-11-2${i}:00:00:00Z` }, { now: at(`2026-11-21T0${i}:00:00Z`) });
    });
    eq(knowledge.load(cfg.root).filter((e) => e.type === "autopsy-candidate").length, 5, "beş ayrı otopsi adayı");
    const pr = prime(cfg, { task: "raport işi" }, at("2026-11-22T00:00:00Z"));
    ok(pr.lines.includes("ONCEKI OTOPSILER (3):"), "prime bütçesi: en yeni 3 otopsi: " + pr.lines.join(" / "));
    eq(pr.autopsies.length, 3, "dönüşte özet alanları");
    ok(pr.autopsies[0].includes("gorev-5") && pr.autopsies[0].includes("API hatasında"), "en yeni otopsi önce: " + pr.autopsies[0]);
    ok(pr.autopsies.every((l) => l.length <= 180), "her satır bütçe içinde");
    const idxOtopsi = pr.lines.findIndex((l) => l.startsWith("ONCEKI OTOPSILER"));
    const idxDers = pr.lines.findIndex((l) => l.startsWith("DERSLER ("));
    ok(idxOtopsi >= 0 && idxDers > idxOtopsi, "otopsi özeti ders bloğundan önce");
    const small = knowledge.autopsySummary(cfg.root, { limit: 2, maxChars: 60 });
    eq(small.length, 2, "küçük bütçe: 2 satır");
    ok(small.every((l) => l.length <= 60), "küçük bütçe: satır ≤60: " + small.join(" / "));
});

// ---------------------------------------------------------------- autotune epoch büyüme kuralı (C9)
test("öz-ayar epoch kuralı: sınırlı büyüme, tavanda durma, ardışık başarısızlıkta büyüme yok", () => {
    const cfg = project("c9tune");
    const run = (i, status = "done") => ({ at: `2026-11-20T0${i}:00:00Z`, steps: 40, stopReason: "finish", status, kind: "first", tokens: { hit: 0, miss: 100 } });
    const done8 = Array.from({ length: 8 }, (_, i) => run(i));
    // Sinyal: cacheHit %0 (< %50), avgSteps 40, adım sınırı yok -> yalnız epoch (contextBudget) kuralı ateşlenir.
    eq(autotune.signals(done8).failStreak, 0, "hepsi done: ardışık başarısızlık yok");
    cfg.delegate.contextBudget = 64000;
    const p = autotune.propose(cfg, done8);
    ok(p.proposal && p.proposal.key === "delegate.contextBudget", "büyüme önerisi epoch bütçesine");
    eq([p.proposal.from, p.proposal.to], [64000, 80000], "büyüme x1.25 ile sınırlı");
    // Tavan: tavana yakın değer tavanı aşamaz; tavanda ve tavan üstünde (sahip değeri) büyüme de küçülme de yok.
    cfg.delegate.contextBudget = 120000;
    eq(autotune.propose(cfg, done8).proposal?.to, autotune.SETTINGS["delegate.contextBudget"].max, "tavan aşılmaz (128000)");
    cfg.delegate.contextBudget = 128000;
    eq(autotune.propose(cfg, done8).proposal, null, "tavanda büyüme yok");
    cfg.delegate.contextBudget = 200000;
    eq(autotune.propose(cfg, done8).proposal, null, "tavan üstü sahip değeri küçültülmez");
    // Taban altı sıçrama yok: doğrulayıcı 8000'e izin verse de öz-ayar tabanı (24000) atlatan öneri üretmez.
    cfg.delegate.contextBudget = 20000;
    eq(autotune.propose(cfg, done8).proposal, null, "taban altı değerde sıçrama önerisi yok");
    // Ardışık başarısızlık: son iki koşu başarısızsa sinyal aynı kalsa da büyüme yok; tek başarısızlık sınırı aşmaz.
    cfg.delegate.contextBudget = 64000;
    const tail2 = [...done8.slice(0, 6), run(6, "blocked"), run(7, "blocked")];
    eq(autotune.signals(tail2).failStreak, 2, "son iki koşu ardışık başarısız");
    eq(autotune.propose(cfg, tail2).proposal, null, "ardışık başarısızlıkta epoch büyümez");
    const tail1 = [...done8.slice(0, 7), run(7, "blocked")];
    eq(autotune.signals(tail1).failStreak, 1, "tek başarısızlık ardışık sayılmaz");
    eq(autotune.propose(cfg, tail1).proposal?.to, 80000, "tek başarısızlık büyümeyi durdurmaz");
    eq(autotune.signals([...tail2, run(8)]).failStreak, 0, "done koşu seriyi sıfırlar");
});

// ---------------------------------------------------------------- cycle diyeti (C10)
test("cycle diyeti C10: varsayılan diyet; --all/env/config eski tam listeye döner", async () => {
    const { cycleDietMode } = await import("../core/autonomy/cycle.js");
    // Çözücü: yeni varsayılan diyet; öncelik --all/--diet > env > config > varsayılan.
    eq(cycleDietMode({}, {}, {}), "diyet", "varsayılan artık diyet (eskiden tasksız tam liste)");
    eq(cycleDietMode({}, { all: true }, { CV_CYCLE_DIET: "diyet" }), "tum", "--all her şeyi yener");
    eq(cycleDietMode({}, { "no-diet": true }, {}), "tum", "--no-diet eski davranış");
    eq(cycleDietMode({}, { diet: "tum" }, { CV_CYCLE_DIET: "diyet" }), "tum", "tek çağrılık bayrak env'i yener");
    eq(cycleDietMode({ evolution: { cycleDiet: "tum" } }, {}, { CV_CYCLE_DIET: "diyet" }), "diyet", "env config'i yener");
    eq(cycleDietMode({ evolution: { cycleDiet: "tum" } }, {}, {}), "tum", "config ile eski davranış");
    eq(cycleDietMode({ autonomy: { cycleDiet: false } }, {}, {}), "tum", "config takma adı da çalışır");
    eq(cycleDietMode({ evolution: { cycleDiet: "bilinmeyen" } }, {}, {}), "diyet", "bilinmeyen değer uyanışı öldürmez, varsayılana düşer");

    const prevDiet = process.env.CV_CYCLE_DIET;
    delete process.env.CV_CYCLE_DIET;
    try {
        process.env.CV_STATE_HOME = path.join(tmpDir("cycdiet"), "home");
        const cfg = project("cycdiet");
        const aut = path.join(cfg.root, ".evrim/otonom");
        fs.appendFileSync(path.join(aut, "DERSLER.md"), "- yerel ders alpha korunsun\n- yerel ders beta korunsun\n- yerel ders omega korunsun\n");
        const uni = Array.from({ length: 19 }, (_, i) => `- evrensel ders ${i + 1}`).concat(["- evrensel elma dersi"]);
        writeText(path.join(cfg.root, ".evrim/evrensel.md"), uni.join("\n") + "\n");
        const resetJournal = () => writeText(path.join(aut, "GUNLUK.md"), "## kayıt\n" + Array.from({ length: 8 }, (_, i) => `gunluk satir ${i + 1}`).join("\n") + "\n");
        let seq = 0;
        const now = at("2026-11-17T15:00:00Z");
        const round = (extra = {}) => { seq++; const id = "diyet" + seq; const b = begin(cfg, { five: "10", week: "10", session: id, ...extra }, now); end(cfg, { id, five: "11", week: "10" }, now); return b.lines.join("\n"); };

        // Varsayılan (görev yok): yerel dersler tam, evrensel havuz seçili, günlük son 5 satır.
        resetJournal();
        const def = round();
        ok(def.includes("- yerel ders alpha korunsun") && def.includes("- yerel ders omega korunsun"), "diyet yerel dersleri düşürmemeli");
        ok(!def.includes("evrensel ders 19") && !def.includes("EVRENSEL DERSLER"), "varsayılan evrensel listeyi tam dökmemeli: " + def);
        ok(def.includes("gunluk satir 8") && !def.includes("gunluk satir 1"), "diyet günlüğü son 5 satıra kesmeli");
        ok(def.includes("diyet varsayılanı"), "diyet notu görünmeli");

        // Görevli diyet eskisi gibi: ilgili evrensel ders sıralamada ilk 12'ye girer.
        resetJournal();
        const tasked = round({ task: "elma" });
        ok(tasked.includes("evrensel elma dersi"), "görevli priming ilgili dersi bulmalı: " + tasked);
        ok(!tasked.includes("gunluk satir 1"), "görevli diyet günlüğü kesmeli");

        // Env ile eski tam liste.
        process.env.CV_CYCLE_DIET = "tum";
        resetJournal();
        const viaEnv = round();
        ok(viaEnv.includes("evrensel ders 19") && viaEnv.includes("gunluk satir 1"), "CV_CYCLE_DIET=tum eski tam listeyi geri getirmeli");
        delete process.env.CV_CYCLE_DIET;

        // Config ile eski tam liste.
        cfg.evolution.cycleDiet = "tum";
        resetJournal();
        const viaCfg = round();
        ok(viaCfg.includes("evrensel ders 19") && viaCfg.includes("gunluk satir 1"), "evolution.cycleDiet=tum eski tam listeyi geri getirmeli");
        delete cfg.evolution.cycleDiet;

        // --all tek çağrıda eski tam liste.
        resetJournal();
        const viaAll = round({ all: true });
        ok(viaAll.includes("EVRENSEL DERSLER") && viaAll.includes("gunluk satir 1"), "--all eski tam listeyi geri getirmeli");
    } finally {
        if (prevDiet === undefined) delete process.env.CV_CYCLE_DIET; else process.env.CV_CYCLE_DIET = prevDiet;
    }
});

// ---------------------------------------------------------------- doctor D9: bayat gömülü paket kopyası
test("doctor D9: gömülü paket kopyası tespiti (belgeli yer + adı claudevolution olan alt klasör)", async () => {
    const { embeddedCopies } = await import("../core/cli/doctor.js");
    const dir = tmpDir("d9-copies");
    eq(embeddedCopies(dir), [], "kopya yokken boş");
    // Belgeli yer (<proje>/claudevolution), güncel sürüm.
    const docCopy = path.join(dir, "claudevolution");
    writeText(path.join(docCopy, "bin", "cv.js"), "// kopya\n");
    writeJson(path.join(docCopy, "package.json"), { name: "claudevolution", version: VERSION });
    // Sahibin attığı başka adlı kopya: bin/cv.js + package.json adı kanıt sayılır.
    const dropped = path.join(dir, "eski-paket");
    writeText(path.join(dropped, "bin", "cv.js"), "// kopya\n");
    writeJson(path.join(dropped, "package.json"), { name: "claudevolution", version: "0.0.1" });
    // İlgisiz alt klasör (bin/cv.js var ama paket adı başka) ve bin/cv.js'siz klasör: sayılmaz.
    const other = path.join(dir, "baska-arac");
    writeText(path.join(other, "bin", "cv.js"), "// başka araç\n");
    writeJson(path.join(other, "package.json"), { name: "baska-arac", version: "9.9.9" });
    writeJson(path.join(dir, "icinde-bin-yok", "package.json"), { name: "claudevolution", version: "0.0.1" });
    eq(embeddedCopies(dir).map((c) => [c.rel, c.version]), [["claudevolution", VERSION], ["eski-paket", "0.0.1"]], "yalnız gerçek kopyalar");
});

test("doctor D9: bayat kopya '!' uyarısı verir; güncel kopya ✓, kopyasız sessiz", async () => {
    const { check } = await import("../core/cli/doctor.js");
    const cfg = project("d9-stale");
    const bayat = (r) => r.rows.filter(([, t]) => /bayat paket kopyası/.test(t));
    eq(bayat(check(cfg.root)), [], "kopya yoksa sessiz");
    const copy = path.join(cfg.root, "claudevolution");
    writeText(path.join(copy, "bin", "cv.js"), "// kopya\n");
    writeJson(path.join(copy, "package.json"), { name: "claudevolution", version: "0.0.1" });
    const stale = check(cfg.root);
    eq(bayat(stale).map(([m]) => m), ["!"], "önem: A9 sözleşmesinde ! = uyarı (çıkış kodunu değiştirmez), ✗ değil");
    ok(bayat(stale)[0][1].includes("0.0.1") && bayat(stale)[0][1].includes(VERSION) && bayat(stale)[0][1].includes("claudevolution/"), "uyarı yer + iki sürümü söyler: " + bayat(stale)[0][1]);
    ok(stale.todo.some((t) => /claudevolution\//.test(t)), "todo kopyayı sil/değiştir der");
    writeJson(path.join(copy, "package.json"), { name: "claudevolution", version: VERSION });
    const fresh = check(cfg.root);
    eq(bayat(fresh), [], "güncel kopyada bayat uyarısı yok");
    ok(fresh.rows.some(([m, t]) => m === "✓" && /paket kopyası güncel/.test(t)), "güncel kopya ✓ ile söylenir");
});
