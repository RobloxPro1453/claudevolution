// B2 (MOTOR_V2_PLAN T2): core/cli/delegate.js + intent.js + gate.js sarmalayıcılarının
// doğrudan run() testleri. Gerçek motor/API çağrısı YOK: delegate'in kod-işi alt-komutları
// yalnızca anahtarsız (mode != "api") guard yolunda (çıkış 3) koşulur; verify/train'in
// motorlu yolları çağrılmaz, yalnız kullanım/boş korumaları sınanır. Her test geçici dizinde.
import fs from "node:fs";
import path from "node:path";
import { eq, ok, test, tmpDir } from "./harness.js";
import { git, readJson, readText, writeJson, writeText } from "../core/lib/util.js";
import { init } from "../core/cli/init.js";
import { run as delegateRun } from "../core/cli/delegate.js";
import { run as intentRun } from "../core/cli/intent.js";
import { run as gateRun } from "../core/cli/gate.js";
import { card } from "../core/intent/intent.js";
import { suggest } from "../core/stack/stack.js";

async function capture(fn) {
    const oLog = console.log, oErr = console.error, lines = [], errs = [];
    console.log = (...a) => lines.push(a.join(" "));
    console.error = (...a) => errs.push(a.join(" "));
    try { return { code: await fn(), lines, errs, thrown: null }; }
    catch (e) { return { code: null, lines, errs, thrown: e }; }
    finally { console.log = oLog; console.error = oErr; }
}
const out = (r) => r.lines.join("\n");
function expectThrow(r, pattern, what = "") {
    ok(r.thrown, `${what}: hata bekleniyordu, çıkış=${r.code} çıktı=${out(r).slice(0, 200)}`);
    ok(pattern.test(r.thrown.message), `${what}: beklenmeyen hata metni: ${r.thrown.message}`);
}
async function withEnv(vars, fn) {
    const saved = new Map(Object.keys(vars).map((k) => [k, process.env[k]]));
    for (const [k, v] of Object.entries(vars)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    try { return await fn(); }
    finally { for (const [k, v] of saved) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
}
// tracked: repomap yalnız git-izlenen dosyaları listeler; diğer yollar dosya/config okur,
// git deposu/commit gerektirmez (intent/gate projeleri git'siz de aynı run() yollarını koşar).
function project(label, { gitRepo = true, tracked = false } = {}) {
    const dir = tmpDir(label);
    if (gitRepo) git(["init", "-q", "-b", "main"], dir);
    if (tracked) for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], dir);
    init(dir, { name: label });
    writeText(path.join(dir, "src/a.js"), "export function merhabaA() { return 1; }\nexport const topla = (x) => x + 1;\n");
    writeText(path.join(dir, "docs/tasks/T-001.md"), "# T-001: b ekle\n\nStatus: ready\nBudget: $0.50\nSteps: 20\n\n## Goal\n\nsrc/b.js eklensin.\n");
    if (tracked) { git(["add", "-A"], dir); git(["commit", "-qm", "init"], dir); }
    return dir;
}
function editConfig(dir, fn) {
    const f = path.join(dir, ".evrim/config.json"), c = readJson(f);
    fn(c); writeJson(f, c); return c;
}
const NO_KEY = { DEEPSEEK_API_KEY: undefined };

// ---------- delegate ----------
test("cli delegate: proje yoksa kurulum hatası", async () => {
    const empty = tmpDir("del-yok");
    const r = await capture(() => delegateRun({ _: ["which"], dir: empty }));
    expectThrow(r, /burada claudevolution kurulu değil/, "which");
});

test("cli delegate which: anahtarsız self satırı, anahtarlı api satırı; ikisinde de FILO satırı", async () => {
    const dir = project("del-which");
    // PATH="": filo satırının yerel CLI yoklaması (where codex/agy/gemini) makinede saniyeler sürer;
    // satır sözleşmesi yalnız önekle sınandığı için yoklamayı boşa düşürmek yeterli ve deterministiktir.
    await withEnv({ PATH: "" }, async () => {
        const noKey = await withEnv(NO_KEY, () => capture(() => delegateRun({ _: ["which"], dir })));
        eq(noKey.code, 0, out(noKey));
        ok(noKey.lines[0].startsWith("SAGLAYICI: self - DEEPSEEK_API_KEY ortamda yok"), "anahtarsız satır: " + noKey.lines[0]);
        ok(/^FILO:/.test(noKey.lines[1] || ""), "FILO satırı: " + noKey.lines[1]);
        const withKey = await withEnv({ DEEPSEEK_API_KEY: "x" }, () => capture(() => delegateRun({ _: ["which"], dir })));
        eq(withKey.code, 0, out(withKey));
        ok(withKey.lines[0].startsWith("SAGLAYICI: deepseek - DEEPSEEK_API_KEY ortamda var"), "anahtarlı satır: " + withKey.lines[0]);
        ok(/^FILO:/.test(withKey.lines[1] || ""), "FILO satırı: " + withKey.lines[1]);
    });
});

test("cli delegate brief/note/train/map/verify: işsiz yollar motor çağırmadan çalışır", async () => {
    const dir = project("del-yollar", { tracked: true });
    await withEnv(NO_KEY, async () => {
        const brief = await capture(() => delegateRun({ _: ["brief", "T-001"], dir }));
        eq(brief.code, 0, out(brief));
        ok(out(brief).includes("src/b.js eklensin") && out(brief).includes("Yazması yasak"), "brief içeriği");
        expectThrow(await capture(() => delegateRun({ _: ["brief", "T-999"], dir })), /tarif yok/, "brief olmayan iş");

        const note = await capture(() => delegateRun({ _: ["note", "T-001", "önce", "şunu", "oku"], dir }));
        eq(note.code, 0, out(note));
        ok(out(note).includes("Not bırakıldı: T-001"), "note çıktısı");
        ok(readText(path.join(dir, ".evrim/state/delegate/inbox/T-001.md")).includes("önce şunu oku"), "inbox dosyası");

        const train = await capture(() => delegateRun({ _: ["train"], dir }));
        eq(train.code, 0, out(train));
        ok(out(train).includes("Trene binecek onaylı dal yok"), "boş tren");

        const map = await capture(() => delegateRun({ _: ["map"], dir }));
        eq(map.code, 0, out(map));
        ok(out(map).includes("src/a.js") && out(map).includes("merhabaA") && out(map).includes("topla"), "repomap: " + out(map));

        expectThrow(await capture(() => delegateRun({ _: ["verify"], dir })), /kullanım: cv delegate verify/, "verify işsiz");
    });
    // codePaths altında izlenen dosya kalmazsa harita boş mesajı verir (config yeniden okunur).
    editConfig(dir, (c) => { c.codePaths = ["yok/"]; });
    const emptyMap = await capture(() => delegateRun({ _: ["map"], dir }));
    eq(emptyMap.code, 0, out(emptyMap));
    ok(out(emptyMap).includes("(codePaths altında git'in izlediği dosya yok)"), "boş harita: " + out(emptyMap));
});

test("cli delegate status/api-ok: devir durumu görünür, api-ok kaldırır, ikinci çağrı boş der", async () => {
    const dir = project("del-apiok");
    const stateDir = path.join(dir, ".evrim/state/delegate");
    writeJson(path.join(stateDir, "T-001.json"), { task: "T-001", status: "done", runs: [{ stopReason: "budget", steps: 3 }], cost: 0.123, tests: "test geçti", summary: { files: ["src/b.js +1 -0"] } });

    const clean = await capture(() => delegateRun({ _: ["status"], dir }));
    eq(clean.code, 0, out(clean));
    ok(out(clean).includes("T-001: done, 1 koşu, $0.123, test: test geçti, durma: budget"), "durum satırı: " + out(clean));
    ok(out(clean).includes("gözden geçirilmeyi bekleyen dal yok") && out(clean).includes("bugünkü harcama: $0.000"), "temiz durum");

    const noHandoff = await capture(() => delegateRun({ _: ["api-ok"], dir }));
    eq(noHandoff.code, 0); ok(out(noHandoff).includes("Açık API devri yok."), "devrisiz api-ok");

    const handoffFile = path.join(stateDir, "api-handoff.json");
    writeJson(handoffFile, { kind: "billing", task: "T-001", detail: "", at: new Date().toISOString() });
    const handed = await capture(() => delegateRun({ _: ["status"], dir }));
    eq(handed.code, 0, out(handed));
    ok(out(handed).includes("API DEVRİ: bakiye bitti"), "devirli durum: " + out(handed));

    const cleared = await capture(() => delegateRun({ _: ["api-ok"], dir }));
    eq(cleared.code, 0); ok(out(cleared).includes("API devri kaldırıldı (billing)"), "api-ok: " + out(cleared));
    ok(!fs.existsSync(handoffFile), "devir dosyası silinmeli");
    const again = await capture(() => delegateRun({ _: ["api-ok"], dir }));
    eq(again.code, 0); ok(out(again).includes("Açık API devri yok."), "ikinci api-ok boş der");
});

test("cli delegate stop: kayıtsız şerit söylenir, kayıtlı şerit durduruldu yazılır; bilinmeyen alt-komut kullanım hatası", async () => {
    const dir = project("del-stop");
    const missing = await capture(() => delegateRun({ _: ["stop", "9"], dir }));
    eq(missing.code, 0, out(missing));
    ok(out(missing).includes("şerit 9 kaydı yok"), "kayıtsız stop");

    const laneFile = path.join(dir, ".evrim/state/delegate/lanes/lane-3.json");
    writeJson(laneFile, { lane: 3, pid: 999999, tasks: ["T-001"], state: "stopped", current: "T-001", done: [] });
    const stopped = await capture(() => delegateRun({ _: ["stop", "3"], dir }));
    eq(stopped.code, 0, out(stopped));
    ok(out(stopped).includes("şerit 3 durduruldu"), "kayıtlı stop: " + out(stopped));
    eq(readJson(laneFile).state, "stopped");

    expectThrow(await capture(() => delegateRun({ _: ["bilinmeyen-is"], dir })), /kullanım: cv delegate batch/, "bilinmeyen alt-komut");
    expectThrow(await capture(() => delegateRun({ _: [], dir })), /kullanım: cv delegate batch/, "alt-komutsuz");
});

test("cli delegate: anahtar yokken kod işi alt-komutları çıkış 3 (motor/şerit başlamaz); yalniz-api bekle metni", async () => {
    const dir = project("del-guard");
    const jobs = [["batch", "T-001"], ["run", "T-001"], ["fix", "T-001"], ["scout", "T-001"], ["auto", "T-001"], ["ask", "src/a.js nedir?"]];
    await withEnv(NO_KEY, async () => {
        for (const job of jobs) {
            const r = await capture(() => delegateRun({ _: job, dir }));
            eq(r.code, 3, `${job[0]}: ` + out(r));
            ok(out(r).includes("SAGLAYICI: self") && out(r).includes("API işi başlatılmadı.") && out(r).includes("cv delegate brief"), `${job[0]} guard metni: ` + out(r));
        }
        // fix'in not-dosya kullanım denetimi guard'dan SONRA gelir: anahtarsızda önce 3 döner (yukarıda kanıtlı).
        ok(!fs.existsSync(path.join(dir, ".evrim/state/delegate/lanes")), "şerit süreci başlamamalı");
        editConfig(dir, (c) => { c.delegate.policy = "yalniz-api"; });
        const bekle = await capture(() => delegateRun({ _: ["run", "T-001"], dir }));
        eq(bekle.code, 3, out(bekle));
        ok(out(bekle).includes("SAGLAYICI: bekle") && out(bekle).includes("Kod işi yapılmaz (delegate.policy yalniz-api)") && out(bekle).includes("SORULAR.md'ye yaz"), "bekle metni: " + out(bekle));
    });
});

// ---------- intent ----------
const SIMPLE = "Bir not defteri yap.";
const MEDIUM = "Node.js ile bir CLI aracı; JSON dosyalarını CSV'ye dönüştürsün, belki klasör de seçilebilsin.";

test("cli intent kinds: türler listelenir; coverage projesis isteyince kurulum hatası; boş istek kullanım hatası", async () => {
    const r = await capture(() => intentRun({ _: ["kinds"] }));
    eq(r.code, 0, out(r));
    ok(r.lines.length >= 8 && r.lines.some((l) => l.startsWith("notes") && l.includes("12 beklenti")), "kinds satırları: " + r.lines.join(" / "));
    const empty = tmpDir("int-yok");
    expectThrow(await capture(() => intentRun({ _: ["coverage"], dir: empty })), /kurulu değil/, "coverage projesis");
    expectThrow(await capture(() => intentRun({ _: [] })), /kullanım: cv intent/, "boş istek");
});

test("cli intent düz/json/kind/adaptive: proje istemeden kart çıkar, --json sözleşmesi korunur", async () => {
    const plain = await capture(() => intentRun({ _: [SIMPLE] }));
    eq(plain.code, 0, out(plain));
    ok(out(plain).startsWith("# Niyet kartı") && out(plain).includes("Yığın önerisi:") && out(plain).includes("Yazmak için: --apply"), "düz kart");

    const j = JSON.parse(out(await capture(() => intentRun({ _: [SIMPLE], json: true }))));
    eq(j, { ...card(SIMPLE), stack: suggest(SIMPLE) }, "json eski biçim");
    ok(!("complexity" in j) && !("next" in j), "adaptive yokken yeni alan yok");

    const byKind = JSON.parse(out(await capture(() => intentRun({ _: [SIMPLE], json: true, kind: "table" }))));
    eq(byKind.kind, "table", "açık kind kartı seçer");
    const boolKind = JSON.parse(out(await capture(() => intentRun({ _: [SIMPLE], json: true, kind: true }))));
    eq(boolKind.kind, card(SIMPLE).kind, "string olmayan kind sınıflandırmaya düşer");

    const adapt = await capture(() => intentRun({ _: [SIMPLE], adaptive: true }));
    eq(adapt.code, 0, out(adapt));
    ok(out(adapt).includes("Karmaşıklık:") && out(adapt).includes("soru bütçesi 1") && out(adapt).includes("Yazmak için: --apply"), "adaptive düz metin: " + out(adapt).slice(-400));
});

test("cli intent --answers-file: bozuk/yok/dizi reddedilir; iç içe state ve düz biçim çözülür", async () => {
    const dir = tmpDir("int-ans");
    expectThrow(await capture(() => intentRun({ _: [MEDIUM], json: true, "answers-file": "" })), /--answers-file <json>/, "boş yol");
    expectThrow(await capture(() => intentRun({ _: [MEDIUM], json: true, "answers-file": path.join(dir, "yok.json") })), /okunamadı ya da JSON nesnesi değil/, "olmayan dosya");
    const arrFile = path.join(dir, "dizi.json"); writeJson(arrFile, [1, 2]);
    expectThrow(await capture(() => intentRun({ _: [MEDIUM], json: true, "answers-file": arrFile })), /okunamadı ya da JSON nesnesi değil/, "dizi JSON");
    const badFile = path.join(dir, "bozuk.json"); writeText(badFile, "{bozuk");
    expectThrow(await capture(() => intentRun({ _: [MEDIUM], json: true, "answers-file": badFile })), /okunamadı ya da JSON nesnesi değil/, "bozuk JSON");

    const nested = path.join(dir, "nested.json");
    writeJson(nested, { state: { answers: { users: "Bilmiyorum" }, asked: ["users"] } });
    const j = JSON.parse(out(await capture(() => intentRun({ _: [MEDIUM], json: true, adaptive: true, "answers-file": nested }))));
    eq(j.answers.users, "Sadece ben", "nested state'te bilmiyorum güvenli varsayılana çözülür");
    ok(j.next.every((q) => q.id !== "users"), "sorulan soru next'te olmamalı");

    const flat = path.join(dir, "flat.json"); writeJson(flat, { panes: 1 });
    const plain = await capture(() => intentRun({ _: ["Obsidian gibi notlarım için program"], "answers-file": flat }));
    eq(plain.code, 0, out(plain));
    ok(out(plain).includes("Obsidian gibi çok panel ve sekme"), "düz biçim cevabı karta işlenir");
});

test("cli intent coverage: INTENT yoksa 1, eksik madde 1, tamamsa 0", async () => {
    const dir = project("int-cov", { gitRepo: false });
    fs.rmSync(path.join(dir, "docs/INTENT.md"), { force: true });
    const noIntent = await capture(() => intentRun({ _: ["coverage"], dir }));
    eq(noIntent.code, 1, out(noIntent)); ok(out(noIntent).includes("docs/INTENT.md yok"), "intentsiz coverage");

    writeText(path.join(dir, "docs/INTENT.md"), "# Niyet\n- [E:alpha] ilk madde\n- [E:beta] ikinci madde\n");
    writeText(path.join(dir, "docs/ROADMAP.md"), "# Yol\n- [ ] ilk iş [E:alpha]\n");
    const missing = await capture(() => intentRun({ _: ["coverage"], dir }));
    eq(missing.code, 1, out(missing));
    ok(out(missing).includes("KAPSAM EKSİK: 1/2") && out(missing).includes("[E:beta]"), "eksik coverage: " + out(missing));

    writeText(path.join(dir, "docs/ROADMAP.md"), "# Yol\n- [ ] ilk iş [E:alpha]\n- [ ] ikinci iş [E:beta]\n");
    const full = await capture(() => intentRun({ _: ["coverage"], dir }));
    eq(full.code, 0, out(full)); ok(out(full).includes("KAPSAM TAMAM: 2/2"), "tam coverage");
});

test("cli intent coverage --delivered: tur yokken rapor 0; tohumlu turda pass/fail/untried eşlemesi", async () => {
    const dir = project("int-delivered", { gitRepo: false });
    const none = JSON.parse(out(await capture(() => intentRun({ _: ["coverage"], dir, delivered: true, json: true }))));
    eq(none, { items: [], totals: { pass: 0, fail: 0, untried: 0 } }, "tur yok + ölçüt yok: boş rapor, çıkış 0");

    editConfig(dir, (c) => {
        c.finalForm.criteria = ["[E:no-data-loss] veri kaybı yok", "[E:search] arama hızlı", "[E:theme] tema var", "cv check geçer"];
    });
    writeJson(path.join(dir, ".evrim/state/checks/round-1/check.json"), {
        passed: true,
        results: [{ claims: [
            { title: "Self-test: save", passed: true, detail: "" },
            { title: "Self-test: search", passed: false, detail: "yavaş" }
        ] }]
    });
    const r = await capture(() => intentRun({ _: ["coverage"], dir, delivered: true, json: true }));
    eq(r.code, 0, out(r));
    const d = JSON.parse(out(r));
    eq(d.items.map((i) => i.state), ["pass", "fail", "untried", "pass"], "no-data-loss->save, search->search, theme claimsiz, cv-check geçen tur");
    eq(d.totals, { pass: 2, fail: 1, untried: 1 });

    const plain = await capture(() => intentRun({ _: ["coverage"], dir, delivered: true }));
    eq(plain.code, 0, out(plain));
    ok(out(plain).includes("Karşılanan: 2/4 · denenmedi: 1 · kalan: 1") && out(plain).includes("yavaş"), "düz delivered raporu: " + out(plain));
});

test("cli intent --apply: INTENT yazılır, boş config alanları dolar; ikinci yazışta mevcut INTENT + sahip değerleri korunur", async () => {
    const empty = tmpDir("int-apply-yok");
    expectThrow(await capture(() => intentRun({ _: [SIMPLE], apply: true, dir: empty })), /burada claudevolution kurulu değil: önce cv init/, "apply projesis");

    const dir = project("int-apply", { gitRepo: false });
    const first = await capture(() => intentRun({ _: [SIMPLE], apply: true, dir }));
    eq(first.code, 0, out(first));
    ok(readText(path.join(dir, "docs/INTENT.md")).startsWith("# Niyet kartı"), "INTENT.md yazılmalı");
    let cfg = readJson(path.join(dir, ".evrim/config.json"));
    eq(cfg.check.selfTest.steps, card(SIMPLE).selfTestSteps, "boş selfTest.steps karttan dolar");
    ok(cfg.finalForm.criteria.includes(card(SIMPLE).acceptance[0]) && cfg.finalForm.criteria.some((x) => x.includes("cv check geçer")), "boş criteria dolar");

    writeText(path.join(dir, "docs/INTENT.md"), "SAHİP NOTU\n");
    editConfig(dir, (c) => { c.check.selfTest.steps = ["sahip-adımı"]; c.finalForm.criteria = ["sahip ölçütü"]; });
    const second = await capture(() => intentRun({ _: [SIMPLE], apply: true, dir }));
    eq(second.code, 0, out(second));
    ok(out(second).includes("var olan INTENT.md'ye dokunulmadı"), "ikinci apply metni");
    eq(readText(path.join(dir, "docs/INTENT.md")), "SAHİP NOTU\n", "mevcut INTENT'e dokunulmamalı");
    ok(readText(path.join(dir, "docs/INTENT.md.new")).startsWith("# Niyet kartı"), "yeni kart .new'e yazılmalı");
    cfg = readJson(path.join(dir, ".evrim/config.json"));
    eq([cfg.check.selfTest.steps, cfg.finalForm.criteria], [["sahip-adımı"], ["sahip ölçütü"]], "sahip değerleri korunmalı");
});

// ---------- gate ----------
test("cli gate: proje yoksa hata; kota yok/okunamadı/auto-boş yolları KUCUK der ve tempo yazmaz", async () => {
    expectThrow(await capture(() => gateRun({ _: [], dir: tmpDir("gate-yok") })), /kurulu değil/, "gate projesis");
    const dir = project("gate-yoklar", { gitRepo: false });
    const noUsage = await capture(() => gateRun({ _: [], dir }));
    eq(noUsage.code, 0, out(noUsage));
    ok(out(noUsage).includes("KARAR: KUCUK") && out(noUsage).includes("kota verilmedi ya da okunamadı") && out(noUsage).includes("UYKU: 1800"), "kotasız gate");

    const garbage = await capture(() => gateRun({ _: [], dir, five: "abc", week: "def" }));
    eq(garbage.code, 0, out(garbage));
    ok(out(garbage).includes("kota verilmedi ya da okunamadı"), "sayısal olmayan kota da yok sayılır");

    const emptyClaude = path.join(tmpDir("gate-auto"), "claude-empty");
    fs.mkdirSync(path.join(emptyClaude, "projects"), { recursive: true });
    const auto = await withEnv({ CLAUDE_CONFIG_DIR: emptyClaude }, () => capture(() => gateRun({ _: [], dir, auto: true })));
    eq(auto.code, 0, out(auto));
    ok(out(auto).includes("KARAR: KUCUK") && out(auto).includes("yerel Claude oturum bloğu bulunamadı"), "auto-boş gate: " + out(auto));
    ok(!fs.existsSync(path.join(dir, ".evrim/state/tempo.jsonl")), "erken dönen yollarda tempo satırı yazılmamalı");
    ok(!fs.existsSync(path.join(dir, ".evrim/state/quota.json")), "erken dönen yollarda kota saklanmamalı");
});

test("cli gate usage: düşük kota GO + quota/tempo kaydı; eşikler CIK/KUCUK; kısmi okuma KUCUK tavanı", async () => {
    const dir = project("gate-usage", { gitRepo: false });
    const go = await capture(() => gateRun({ _: [], dir, five: "10", week: "10" }));
    eq(go.code, 0, out(go));
    ok(out(go).includes("KARAR: GO") && out(go).includes("UYKU: 90") && /HAFTALIK_TAVAN: %\d/.test(out(go)), "GO gate: " + out(go));
    eq(readJson(path.join(dir, ".evrim/state/quota.json")).five, 10, "kota hatırlanmalı");
    const tempoPath = path.join(dir, ".evrim/state/tempo.jsonl");
    let rows = readText(tempoPath).trim().split("\n").map((l) => JSON.parse(l));
    eq(rows.length, 1); eq([rows[0].five, rows[0].week, rows[0].decision, rows[0].source], [10, 10, "GO", "args"]);

    const cik = await capture(() => gateRun({ _: [], dir, five: "95", week: "10" }));
    eq(cik.code, 0, out(cik));
    ok(out(cik).includes("KARAR: CIK") && out(cik).includes("çıkış eşiği %90") && out(cik).includes("UYKU: 3600"), "CIK gate: " + out(cik));

    const kucuk = await capture(() => gateRun({ _: [], dir, five: "87", week: "10" }));
    eq(kucuk.code, 0, out(kucuk));
    ok(out(kucuk).includes("KARAR: KUCUK") && out(kucuk).includes("yeni adım eşiği %85"), "KUCUK gate: " + out(kucuk));

    const partial = await capture(() => gateRun({ _: [], dir, five: "10" }));
    eq(partial.code, 0, out(partial));
    ok(out(partial).includes("KARAR: KUCUK") && out(partial).includes("kota kısmen okunamadı"), "kısmi okuma GO olamaz: " + out(partial));

    rows = readText(tempoPath).trim().split("\n").map((l) => JSON.parse(l));
    eq(rows.length, 4, "her usage çağrısı tempo'ya bir satır ekler");
    eq(rows[3].week, null, "kısmi okumanın hafta yanı null saklanır");
});

test("cli gate pace: sıfırlama gelecekteyse TEMPO satırı; önceki pencere GEÇEN_PENCERE özeti", async () => {
    const dir = project("gate-pace", { gitRepo: false });
    const now = Date.now();
    const oldReset = new Date(now - 2 * 3600e3).toISOString();
    const newReset = new Date(now + 2.5 * 3600e3).toISOString();
    const tempoPath = path.join(dir, ".evrim/state/tempo.jsonl");
    writeText(tempoPath, [
        { at: new Date(now - 3600e3).toISOString(), five: 80, week: 10, resets: oldReset, decision: "GO", mode: "NORMAL", source: "args" },
        { at: new Date(now - 600e3).toISOString(), five: 88, week: 12, resets: oldReset, decision: "GO", mode: "YAVAS", source: "args" }
    ].map((r) => JSON.stringify(r)).join("\n") + "\n");

    const r = await capture(() => gateRun({ _: [], dir, five: "10", week: "10", "five-resets": newReset }));
    eq(r.code, 0, out(r));
    ok(out(r).includes("KARAR: GO") && out(r).includes("TEMPO: HIZLAN") && out(r).includes("UYKU: 300"), "pace satırı: " + out(r));
    ok(out(r).includes("GEÇEN_PENCERE: son %88, 2 tur (YAVAS 1, HIZLAN 0, CIK 0)"), "önceki pencere özeti: " + out(r));
    const rows = readText(tempoPath).trim().split("\n").map((l) => JSON.parse(l));
    eq(rows.length, 3, "yeni satır eklenmeli");
    eq([rows[2].resets, rows[2].mode], [newReset, "HIZLAN"]);
});

// Not (kapsam dışı, motorlu yollar): delegate verify <iş> / train <iş> motoru çağırır,
// ask/run/batch anahtarlı yolda süreç başlatır; bu dosyada bilinçli olarak koşulmaz.

test("cli intent --json --apply: yazar ve JSON'a applied ekler (sessiz atlama yok)", async () => {
    const dir = project("intent-json-apply");
    const r = await capture(() => intentRun({ _: [SIMPLE], json: true, apply: true, dir }));
    eq(r.code, 0, out(r));
    const j = JSON.parse(out(r));
    eq(j.applied, "docs/INTENT.md");
    ok(fs.existsSync(path.join(dir, "docs/INTENT.md")), "INTENT.md yazıldı");
});
