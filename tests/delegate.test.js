// The cheap-model agent with a scripted (offline) model: tools, forbidden paths, loop guard, pricing, lanes.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { test, tmpDir, eq, ok, throws } from "./harness.js";
import { LockBusyError, acquire as acquireLock, release as releaseLock } from "../core/lib/filelock.js";
import { run as delegateRun } from "../core/cli/delegate.js";
import { git, readJson, readText, writeJson, writeText } from "../core/lib/util.js";
import { loadConfig, defaults, validate } from "../core/lib/config.js";
import { init } from "../core/cli/init.js";
import * as agent from "../core/delegate/agent.js";
import { brief } from "../core/delegate/choose.js";
import { projectSelection } from "../core/skills/selection-state.js";
import { buildSpecLock } from "../core/intent/adaptive-interview.js";
import { split, statusText } from "../core/delegate/lanes.js";
import crlf from "../core/delegate/plugins/crlf.js";

function project() {
    const dir = tmpDir("del");
    git(["init", "-q"], dir);
    for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], dir);
    init(dir, { name: "deneme" });
    const cfgFile = path.join(dir, ".evrim/config.json"), c = readJson(cfgFile);
    c.delegate.worktreeRoot = "../" + path.basename(dir) + "-lanes"; // keep lanes inside the test sandbox
    writeJson(cfgFile, c);
    writeText(path.join(dir, "src/a.js"), "export const a = 1;\n");
    writeText(path.join(dir, "docs/tasks/T-001.md"), "# T-001: b ekle\n\nStatus: ready\nBudget: $0.50\nSteps: 20\n\n## Goal\n\nsrc/b.js eklensin.\n");
    git(["add", "-A"], dir); git(["commit", "-qm", "init"], dir);
    return loadConfig(dir);
}
// A model that replays a fixed list of tool calls, one per step.
function scripted(calls) {
    let i = 0;
    return async () => {
        const c = calls[Math.min(i++, calls.length - 1)];
        return { message: { content: "", tool_calls: [{ id: "c" + i, function: { name: c[0], arguments: JSON.stringify(c[1]) } }] }, cost: 0.01, tokens: { hit: 10, miss: 5, out: 3 } };
    };
}
const silent = () => {};

test("ajan: görev baştan sona (dal, commit, rapor, durum kaydı)", async () => {
    const cfg = project();
    const lock = buildSpecLock({ request: "Görseli aç, 10 dakikayı geçme", answers: { outOfScope: "Fotoğrafı değiştirme" } });
    writeJson(path.join(cfg.root, ".evrim/intent-spec.json"), lock.payload);
    fs.appendFileSync(path.join(cfg.root, "docs/tasks/T-001.md"), "\nFotoğraf görüntüleyicisinde titreme kontrolü.\n");
    projectSelection(cfg.root, readText(path.join(cfg.root, "docs/tasks/T-001.md")), { persist: true, lang: cfg.lang });
    const instructions = brief(cfg, "T-001");
    ok(instructions.includes("R17-002") && instructions.includes("yeniden doğrulandı"), "tarifte kayıtlı hasat");
    const ctx = await agent.newCtx(cfg, 1, silent);
    await agent.ensureLane(ctx);
    eq(await agent.syncForTask(ctx, "T-001"), false, "yeni iş: devam değil");
    const reply = scripted([
        ["read_file", { path: "src/a.js" }],
        ["write_file", { path: "src/b.js", content: "export const b = 2;\n" }],
        ["run", { command: "build" }],
        ["run", { command: "test" }],
        ["finish", { status: "done", report: "Added src/b.js.\nChecked with build and test." }]
    ]);
    let prompt;
    const r = await agent.runTask(ctx, "T-001", null, { key: "test", chat: (_, messages) => {
        prompt ??= messages[1].content;
        return reply();
    } });
    ok(prompt.includes("R17-002") && prompt.includes("ardışık kare") && !prompt.includes(cfg.root), "model uygulanabilir kısa notu alır");
    ok(prompt.includes("yeniden doğrulandı"), "kod yazan ajan aynı seçimi devralır");
    for (const text of [prompt, instructions]) ok(text.includes("Fotoğrafı değiştirme") && text.includes("600 saniye"), "kapsam ve kesin süre aynı");
    eq([r.status, r.stopReason], ["done", "finish"]);
    const branch = git(["rev-parse", "--abbrev-ref", "HEAD"], ctx.wt).out;
    eq(branch, "cv/T-001");
    eq(git(["rev-list", "--count", `${cfg.baseBranch}..cv/T-001`], cfg.root).out, "1");
    ok(readText(path.join(ctx.wt, "src/b.js")).includes("b = 2"), "dosya yazılmalı");
    ok(readText(path.join(ctx.wt, "docs/tasks/T-001.report.md")).includes("Status: done"), "rapor");
    ok(!fs.existsSync(path.join(cfg.root, "src/b.js")), "ana klasöre dokunulmamalı");
    const state = readJson(path.join(cfg.root, cfg.delegate.stateDir, "T-001.json"));
    eq([state.status, state.runs.length, state.runs[0].steps, state.summary.testsBy, state.summary.files], ["done", 1, 5, "agent", ["src/b.js +1 -0"]]);
    ok(Math.abs(state.cost - 0.05) < 1e-9, "maliyet toplamı");
    ok(statusText(cfg).includes("cv/T-001 (+1)"), "bekleyen dal durumda görünmeli");
    // Yarım kalmış dal sıfırlanmaz, sürdürülür.
    await ctx.git(["checkout", "--detach"]);
    eq(await agent.syncForTask(ctx, "T-001"), true, "ilerideki dal sürdürülmeli");
});

test("ajan: yasak yola yazamaz, aynı hatada döngü durdurulur", async () => {
    const cfg = project();
    const ctx = await agent.newCtx(cfg, 2, silent);
    await agent.ensureLane(ctx);
    await agent.syncForTask(ctx, "T-001");
    const { tools } = ctx.kit;
    for (const p of ["AGENTS.md", ".evrim/config.json", ".git/config", "docs/VISION.md", "docs/tasks/T-002.md"]) {
        let err = ""; try { await tools.write_file.run({ path: p, content: "x" }); } catch (e) { err = e.message; }
        ok(/not allowed/.test(err), p + " reddedilmeli: " + err);
    }
    let err = ""; try { await tools.write_file.run({ path: "../disari.txt", content: "x" }); } catch (e) { err = e.message; }
    ok(/stay inside/.test(err), "proje dışı reddedilmeli");
    ok(readText(path.join(ctx.wt, "AGENTS.md")).startsWith("# Yapay"), "AGENTS değişmemeli");

    const r = await agent.runTask(ctx, "T-001", null, { key: "test", chat: scripted([["edit_file", { path: "AGENTS.md", old_text: "a", new_text: "b" }]]) });
    eq([r.status, r.stopReason], ["blocked", "loop"]);
    eq(readJson(path.join(cfg.root, cfg.delegate.stateDir, "T-001.json")).runs[0].steps, 4, "4. aynı hatada durmalı");
});

test("ajan: bütçe dolunca durur", async () => {
    const cfg = project();
    const ctx = await agent.newCtx(cfg, 3, silent);
    await agent.ensureLane(ctx);
    await agent.syncForTask(ctx, "T-001");
    const pricey = async () => ({ message: { content: "", tool_calls: [{ id: "x", function: { name: "list_files", arguments: "{\"path\":\"\"}" } }] }, cost: 0.2, tokens: { hit: 0, miss: 0, out: 0 } });
    const r = await agent.runTask(ctx, "T-001", null, { key: "test", chat: pricey });
    eq([r.status, r.stopReason], ["blocked", "budget"]);
    eq(readJson(path.join(cfg.root, cfg.delegate.stateDir, "T-001.json")).runs[0].steps, 3, "0.50 $ bütçe, adım başına 0.20 $");
});

test("ajan: yoğun saat penceresi ve fiyat", () => {
    const p = { peakUtc: "01:00-04:00,06:00-10:00", offpeakFactor: 0.5, price: { input: 0.3, cached: 0.006, output: 1.2 } };
    const at = (iso) => new Date(iso);
    eq(agent.peakUntil(p, at("2026-11-12T02:30:00Z")).toISOString(), "2026-11-12T04:00:00.000Z"); // Perşembe
    eq(agent.peakUntil(p, at("2026-11-12T04:00:00Z")), null);
    eq(agent.peakUntil(p, at("2026-11-12T09:59:00Z")).toISOString(), "2026-11-12T10:00:00.000Z");
    eq(agent.peakUntil(p, at("2026-11-14T02:30:00Z")), null, "Cumartesi yoğun saat yok");
    const tokens = { hit: 1e6, miss: 1e6, out: 1e6 };
    eq(Math.round(agent.costOf(p, tokens, at("2026-11-12T02:30:00Z")) * 1000) / 1000, 1.506);
    eq(Math.round(agent.costOf(p, tokens, at("2026-11-12T12:00:00Z")) * 1000) / 1000, 0.753);
});

test("şerit: işler şeritlere sırayla dağılır; CRLF eklentisi", () => {
    eq(split(["a", "b", "c", "d", "e"], 2), [["a", "c", "e"], ["b", "d"]]);
    eq(split(["a"], 5), [["a"]]);
    eq(crlf.beforeEdit("x\r\ny\r\nz\r\n", "x\ny", "x\nq"), { old_text: "x\r\ny", new_text: "x\r\nq" });
    eq(crlf.beforeEdit("x\ny\n", "x\ny", "x\nq"), { old_text: "x\ny", new_text: "x\nq" });
});

// --- fallback when the cheap-model key is missing (owner decision 2026-11-12)
import * as choose from "../core/delegate/choose.js";
import { validate as validateCfg } from "../core/lib/config.js";
test("yedek: anahtar varsa API, yoksa varsayılan self; subagent yalnız açıkça seçilirse", () => {
    const cfg = project();
    eq(choose.choose(cfg, { DEEPSEEK_API_KEY: "x" }).mode, "api", "anahtar var");
    const fb = choose.choose(cfg, {});
    eq(fb.mode, "self", "anahtar yok: ana model");
    ok(/^SAGLAYICI: self - DEEPSEEK_API_KEY ortamda yok$/.test(choose.line(fb)), "satır: " + choose.line(fb));
    const sub = choose.choose({ ...cfg, delegate: { ...cfg.delegate, policy: undefined, fallback: ["claude-subagent", "self"] } }, {});
    eq([sub.mode, sub.model], ["claude-subagent", "haiku"], "açıkça seçilen subagent");
    eq(choose.choose({ ...cfg, delegate: { ...cfg.delegate, fallback: ["self"] } }, {}).mode, "self", "yalnız self");
    eq(choose.choose({ ...cfg, delegate: { ...cfg.delegate, fallback: [] } }, {}).mode, "self", "boş liste");
});
test("yedek: brief aynı kuralları, yasak yolları, testi ve tarifi taşır", () => {
    const cfg = project(), b = choose.brief(cfg, "T-001");
    for (const s of ["## Kurallar", "Yazması yasak", "evrim", "Test kırmızıysa", "cv/T-001", "src/b.js eklensin", cfg.delegate.commitTrailer]) ok(b.includes(s), "briefte yok: " + s);
    let threw = false; try { choose.brief(cfg, "T-999"); } catch (_) { threw = true; } ok(threw, "olmayan tarif");
});
test("yedek: config yanlış fallback değerini reddeder", () => {
    const cfg = project();
    const bad = { ...cfg, delegate: { ...cfg.delegate, fallback: ["gpt"] } };
    const msg = validateCfg(bad).errors.join(" | ");
    ok(/delegate\.fallback/.test(msg), "hata metni: " + msg);
    eq(validateCfg(cfg).errors.filter((e) => /fallback|subagent/.test(e)), [], "şablon geçerli");
});

test("iş dağıtımı: delegate.policy sahibinin seçimini uygular; eski fallback çalışır", () => {
    const base = defaults();
    const pol = (policy, env = {}) => choose.choose({ ...base, delegate: { ...base.delegate, policy } }, env);
    eq(pol("kendisi", { DEEPSEEK_API_KEY: "x" }).mode, "self", "kendisi: anahtar olsa bile dağıtma");
    eq(pol("yalniz-api", { DEEPSEEK_API_KEY: "x" }).mode, "api", "yalniz-api: anahtar var");
    eq(pol("yalniz-api").mode, "bekle", "yalniz-api: anahtar yok, bekle");
    eq(pol("api-yoksa-kendisi").mode, "self", "varsayılan yedek");
    eq([pol("api-yoksa-subagent").mode, pol("api-yoksa-subagent").model], ["claude-subagent", "haiku"], "subagent yalnız açıkça");
    eq(base.delegate.policy, "api-yoksa-kendisi", "şablon varsayılanı");
    const old = { ...base.delegate, fallback: ["claude-subagent"] }; delete old.policy;
    eq(choose.choose({ ...base, delegate: old }, {}).mode, "claude-subagent", "eski fallback listesi");
    ok(validate({ ...base, delegate: { ...base.delegate, policy: "haiku" } }).errors.some((e) => e.includes("delegate.policy")), "geçersiz policy reddedilir");
});

test("filo vetosu: api kotası %85 üstündeyse politika dallarına düşülür; kota yoksa davranış aynı", () => {
    const base = defaults();
    const env = { DEEPSEEK_API_KEY: "x" };
    const pol = (policy, opts = {}, e = env) => choose.choose({ ...base, delegate: { ...base.delegate, policy } }, e, { checkCmd: () => false, ...opts });
    // Veto: api yerine mevcut bekle/subagent/self dalları + filo gerekçesi.
    const bekle = pol("yalniz-api", { apiUsedPct: 90 });
    eq(bekle.mode, "bekle", "yalniz-api vetoda bekler (filo master'ı seçilmez)");
    ok(bekle.reason.includes("filo kotası %90 ≥ %85"), "veto gerekçesi: " + bekle.reason);
    const sub = pol("api-yoksa-subagent", { apiUsedPct: 90 });
    eq(sub.mode, "claude-subagent", "api-yoksa-subagent vetoda subagent");
    ok(sub.reason.includes("filo kotası %90 ≥ %85"), "veto gerekçesi: " + sub.reason);
    const self = pol("api-yoksa-kendisi", { apiUsedPct: 90 });
    eq(self.mode, "self", "api-yoksa-kendisi vetoda self");
    ok(self.reason.includes("filo kotası %90 ≥ %85"), "veto gerekçesi: " + self.reason);
    // Veto yok: kota eşik altında ya da ölçülmemişse api dönüşü aynen.
    eq(pol("api-yoksa-kendisi", { apiUsedPct: 50 }).mode, "api", "%50 vetosuz");
    eq(pol("api-yoksa-kendisi", { apiUsedPct: 50 }).reason, "DEEPSEEK_API_KEY ortamda var", "api gerekçesi değişmez");
    eq(pol("api-yoksa-kendisi").mode, "api", "kota opts'ta yoksa eski davranış");
    eq(pol("api-yoksa-kendisi", { apiUsedPct: null, planUsedPct: 99 }).mode, "api", "api kotası bilinmiyorsa veto yok");
    eq(choose.choose({ ...base, delegate: { ...base.delegate } }, env).mode, "api", "opts hiç yoksa eski davranış");
    // Politika üstte: kendisi veto öncesi, gerekçesine filo metni eklenmez.
    const ken = pol("kendisi", { apiUsedPct: 90 });
    eq(ken.mode, "self", "kendisi veto öncesi");
    ok(!ken.reason.includes("filo kotası"), "kendisi gerekçesine veto eklenmez");
    // Sınır: %85 tam eşiği vetolar, %84.99 vetolamaz.
    eq(pol("api-yoksa-kendisi", { apiUsedPct: 85 }).mode, "self", "%85 vetolar");
    eq(pol("api-yoksa-kendisi", { apiUsedPct: 84.99 }).mode, "api", "%84.99 vetolamaz");
});

test("filo satırı: fleetLine master skor/neden/kota gösterir; hepsi doluysa bekle satırı", () => {
    const base = defaults();
    const env = { DEEPSEEK_API_KEY: "x" };
    const noCli = () => false;
    eq(choose.fleetLine(base, env, { apiUsedPct: 50, planUsedPct: 10, checkCmd: noCli }),
        "FILO: claude-subagent skor 51 neden top kota %10", "filo master satırı");
    eq(choose.fleetLine(base, env, { apiUsedPct: 90, planUsedPct: 95, checkCmd: noCli }),
        "FILO: tum motorlar %85 ustu; en az dolu: api %90 — yeni is baslatma (bekle)", "tükenen filo satırı");
    ok(/^FILO: api skor 45 neden top kota %\?$/.test(choose.fleetLine(base, env, { checkCmd: noCli })), "kota bilinmiyor işareti");
});

test("yuva: makine çapında en çok n eşzamanlı build/test; bekleme bütçeden sayılmaz; bayat yuva temizlenir", async () => {
    const slots = await import("../core/delegate/slots.js");
    const dir = path.join(tmpDir("slot"), "slots");
    let now = 0, peak = 0;
    const job = async () => { now++; peak = Math.max(peak, now); await new Promise((r) => setTimeout(r, 30)); now--; return "ok"; };
    const opts = { dir, pollMs: 5, staleMs: 1e9 };
    const out = await Promise.all(Array.from({ length: 6 }, () => slots.withSlot("test", 2, 10, job, opts)));
    eq(out, Array(6).fill("ok"), "hepsi koştu");
    eq(peak, 2, "aynı anda en çok 2");
    eq(fs.readdirSync(dir).length, 0, "yuvalar geri verildi");
    // iki eşzamanlı tryTake aynı yuvayı alamaz
    const a = slots.tryTake("build", 1, dir), b = slots.tryTake("build", 1, dir);
    ok(a && !b, "ikinci alım reddedilir"); fs.unlinkSync(a);
    // bayat: pid ölü ya da süre aşımı
    fs.writeFileSync(path.join(dir, "test-1.lock"), JSON.stringify({ pid: 999999, at: Date.now() }));
    fs.writeFileSync(path.join(dir, "test-2.lock"), JSON.stringify({ pid: process.pid, at: Date.now() - 20 * 60000 }));
    fs.writeFileSync(path.join(dir, "test-3.lock"), JSON.stringify({ pid: process.pid, at: Date.now() }));
    eq(slots.clearStale("test", 10, dir, { alive: (p) => p === process.pid }), 2, "ölü pid + eski yuva silinir, canlı kalır");
    eq(fs.readdirSync(dir), ["test-3.lock"], "canlı yuva duruyor");
    // dolu makinede bayat yuva temizlenince iş başlar
    fs.writeFileSync(path.join(dir, "test-1.lock"), JSON.stringify({ pid: 999999, at: Date.now() }));
    fs.unlinkSync(path.join(dir, "test-3.lock"));
    eq(await slots.withSlot("test", 1, 10, async () => "geçti", { dir, pollMs: 5, staleMs: 0, alive: () => false }), "geçti", "bayat yuva beklemeyi kilitlemez");
    // ayar: delegate.slots, varsayılan 2
    eq(slots.slotCount({ delegate: {} }, "test"), 2, "varsayılan");
    eq(slots.slotCount({ delegate: { slots: { test: 4 } } }, "test"), 4, "config");
    ok(validate({ ...defaults(), delegate: { ...defaults().delegate, slots: { test: 0 } } }).errors.some((e) => e.includes("delegate.slots")), "geçersiz slots reddedilir");
    eq(defaults().delegate.slots, { test: 2, build: 2 }, "şablon");
});

test("yuva: ajanın build/test komutu yuva alır, beklerken adım sayılmaz", async () => {
    const cfg = project();
    cfg.build = [process.execPath, process.versions.deno ? "eval" : "-e", "setTimeout(()=>{},50)"];
    const ctx = await agent.newCtx(cfg, 1, silent);
    await agent.ensureLane(ctx);
    const dir = path.join(tmpDir("slot2"), "slots");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "build-1.lock"), JSON.stringify({ pid: process.pid, at: Date.now() }));
    ctx.slotOpts = { dir, pollMs: 5, staleMs: 1e9 };
    cfg.delegate.slots = { build: 1 };
    setTimeout(() => fs.unlinkSync(path.join(dir, "build-1.lock")), 60);
    const steps = ctx.track.step;
    const r = await ctx.kit.tools.run.run({ command: "build" });
    ok(/^exit 0/.test(r), "build koştu: " + r);
    eq(ctx.track.step, steps, "bekleme adım değil");
    eq(fs.readdirSync(dir).length, 0, "yuva bırakıldı");
});

test("delegate ask: yoğun saatte başlamaz (çıkış 2, API çağrısı yok); CV_PEAK_OK=1 ile geçer", async () => {
    // Sahte sağlayıcı: yoğun saat pencereli yerel sunucu, her istek sayılır ve answer aracıyla yanıt verir.
    let calls = 0;
    const server = http.createServer((req, res) => {
        calls++;
        req.resume();
        req.on("end", () => {
            const body = JSON.stringify({
                choices: [{ message: { content: "", tool_calls: [{ id: "c1", function: { name: "answer", arguments: JSON.stringify({ answer: "src/a.js:1 export const a = 1;" }) } }] } }],
                usage: { prompt_tokens: 10, completion_tokens: 5, prompt_cache_hit_tokens: 0, prompt_cache_miss_tokens: 10 }
            });
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(body);
        });
    });
    const cfg0 = project(), dir = cfg0.root;
    const RealDate = globalThis.Date;
    // Sabit Perşembe 02:30 UTC: hafta sonu/zaman farkı testi oynak yapmasın (peakUtc 01:00-04:00 açıkça içinde).
    const fixedMs = RealDate.parse("2026-11-12T02:30:00Z");
    class FakeDate extends RealDate {
        constructor(...a) { super(...(a.length ? a : [fixedMs])); }
        static now() { return fixedMs; }
    }
    const savedPeak = process.env.CV_PEAK_OK, savedKey = process.env.CV_FAKE_PEAK_KEY;
    const logs = [], origLog = console.log;
    try {
        await new Promise((r) => server.listen(0, "127.0.0.1", r));
        const cfgFile = path.join(dir, ".evrim/config.json"), c = readJson(cfgFile);
        c.delegate.provider = "fakepeak";
        c.delegate.providers = { fakepeak: { apiBase: `http://127.0.0.1:${server.address().port}`, model: "fake-model", keyEnv: "CV_FAKE_PEAK_KEY", price: { input: 0.3, cached: 0.006, output: 1.2 }, peakUtc: "01:00-04:00", offpeakFactor: 0.5 } };
        writeJson(cfgFile, c);
        process.env.CV_FAKE_PEAK_KEY = "test-anahtar";
        globalThis.Date = FakeDate;
        console.log = (...a) => logs.push(a.join(" "));
        delete process.env.CV_PEAK_OK;
        eq(await delegateRun({ _: ["ask", "src/a.js nedir?"], dir }), 2, "yoğun saat çıkışı 2 olmalı");
        eq(calls, 0, "yoğun saatte API çağrısı yapılmamalı");
        ok(logs.join("\n").includes("Yoğun saat"), "yoğun saat mesajı: " + logs.join("\n"));
        process.env.CV_PEAK_OK = "1";
        eq(await delegateRun({ _: ["ask", "src/a.js nedir?"], dir }), 0, "CV_PEAK_OK=1 ile ask geçmeli");
        eq(calls, 1, "CV_PEAK_OK ile tam bir API çağrısı");
        ok(logs.join("\n").includes("src/a.js:1"), "ask yanıtı dönmeli: " + logs.join("\n"));
    } finally {
        console.log = origLog;
        globalThis.Date = RealDate;
        if (savedPeak === undefined) delete process.env.CV_PEAK_OK; else process.env.CV_PEAK_OK = savedPeak;
        if (savedKey === undefined) delete process.env.CV_FAKE_PEAK_KEY; else process.env.CV_FAKE_PEAK_KEY = savedKey;
        server.closeAllConnections?.();
        await new Promise((r) => server.close(r));
    }
});

// --- B7: saveState oku-değiştir-yaz kilidi (foreground + şerit aynı göreve yazarsa ezilme yok)
test("saveState kilidi (B7): aynı görevin iki yazıcısı birbirini ezmez; koşular ve maliyet korunur", () => {
    const cfg = { root: tmpDir("state"), delegate: { stateDir: ".evrim/state" } };
    const file = path.join(cfg.root, cfg.delegate.stateDir, "T-001.json");
    agent.saveState(cfg, { task: "T-001", runs: [], cost: 0 });
    // İki yazıcı da aynı eski anlık görüntüyü yüklemiş olsun (ön plan + şerit, model döngüsü sırasında):
    // eski desenle ikinci saveState ilkinin koşusunu/maliyetini sessizce geri alırdı.
    const snapForeground = agent.loadState(cfg, "T-001"), snapLane = agent.loadState(cfg, "T-001");
    eq([snapForeground.cost, snapLane.cost, snapForeground.runs.length, snapLane.runs.length], [0, 0, 0, 0], "ikisi de aynı bayat kopyadan başlıyor");
    agent.updateState(cfg, "T-001", (fresh) => {
        fresh.cost = (fresh.cost || 0) + 1.5;
        fresh.runs.push({ id: "foreground", cost: 1.5 });
        fresh.status = "done";
        return fresh;
    });
    agent.updateState(cfg, "T-001", (fresh) => {
        fresh.cost = (fresh.cost || 0) + 2.5;
        fresh.runs.push({ id: "lane", cost: 2.5 });
        fresh.scout = { by: "lane" };
        return fresh;
    });
    const final = readJson(file);
    eq([final.cost, final.runs.map((r) => r.id), final.status, final.scout.by], [4, ["foreground", "lane"], "done", "lane"], "iki yazının koşusu da maliyeti de kalmalı");
    ok(!fs.existsSync(`${file}.lock`), "kilit her yazımdan sonra bırakılmalı");
});

test("saveState kilidi (B7): kilit alınamazsa açık hata ve dosya değişmez; başka görev bloklanmaz", () => {
    const cfg = { root: tmpDir("state2"), delegate: { stateDir: ".evrim/state" } };
    const file1 = path.join(cfg.root, cfg.delegate.stateDir, "T-001.json");
    agent.saveState(cfg, { task: "T-001", runs: [{ id: "x" }], cost: 1 });
    agent.saveState(cfg, { task: "T-002", runs: [], cost: 0 });
    const held = acquireLock(file1); // T-001'in kendi state dosyasının kilidi tutulur
    try {
        let err = null;
        try { agent.updateState(cfg, "T-001", (fresh) => { fresh.cost = 999; return fresh; }, { timeoutMs: 150 }); } catch (e) { err = e; }
        ok(err instanceof LockBusyError, "dolu kilit LockBusyError olmalı: " + err);
        ok(/could not save state for task T-001.*refusing to overwrite/.test(err.message), "açık hata metni: " + err.message);
        throws(() => agent.saveState(cfg, { task: "T-001", runs: [], cost: 999 }, { timeoutMs: 150 }), /refusing to overwrite/, "saveState de kilitsiz ezmemeli");
        eq(readJson(file1), { task: "T-001", runs: [{ id: "x" }], cost: 1 }, "kilitliyken dosya değişmemeli (sessiz ezme yok)");
        // Kilit anahtarı görevin kendi state dosyası: T-002, T-001'in kilidinden etkilenmez.
        agent.updateState(cfg, "T-002", (fresh) => { fresh.cost = 7; fresh.runs.push({ id: "y" }); return fresh; }, { timeoutMs: 150 });
        eq([agent.loadState(cfg, "T-002").cost, agent.loadState(cfg, "T-002").runs.map((r) => r.id)], [7, ["y"]], "başka görev bloklanmamalı");
    } finally { releaseLock(held); }
    agent.updateState(cfg, "T-001", (fresh) => { fresh.cost = 2; return fresh; });
    eq(agent.loadState(cfg, "T-001").cost, 2, "kilit bırakılınca yazım sürer");
    ok(!fs.existsSync(`${file1}.lock`), "kilit kalıntısı olmamalı");
});

// --- MOTOR v2 C2: çapraz-aile doğrulayıcı parametresi (delegate.crossFamilyVerify + delegate.verifyProvider)
import { familyOfEngine, resolveCrossFamily, reviewWithLenses, verifyTask } from "../core/delegate/verify.js";

const xfCfg = (extra = {}) => ({
    delegate: {
        provider: "deepseek",
        providers: {
            deepseek: { apiBase: "https://api.deepseek.com", model: "deepseek-flash", keyEnv: "CV_XF_DS_KEY" },
            anthropic: { apiBase: "https://api.anthropic.com", model: "claude-sonnet", keyEnv: "CV_XF_AN_KEY" }
        },
        ...extra
    }
});
const PASS_REVIEW = () => ({ message: { content: JSON.stringify({ verdict: "PASS", perspectives: { security: "PASS", correctness: "PASS", scope: "PASS" }, findings: [] }) } });

test("çapraz-aile: aile mevcut provider/model alanlarından türetilir; config yoksa zorunluluk yok", () => {
    eq(familyOfEngine("deepseek", { model: "deepseek-flash" }), "deepseek");
    eq(familyOfEngine("p1", { model: "gpt-5" }), "openai", "bilinen model satıcısı takma addan önce");
    eq(familyOfEngine("p2", { model: "claude-sonnet" }), "anthropic");
    eq(familyOfEngine("takma", { model: "gpt-5", family: "ozel" }), "ozel", "açık family alanı kazanır (master-brain sırası)");
    eq(familyOfEngine(null, {}), null);
    const def = resolveCrossFamily(xfCfg());
    eq([def.required, def.sameFamily, def.coderFamily, def.verifyFamily, def.violation], [false, true, "deepseek", "deepseek", false], "yapılandırma yoksa eski davranış: aynı aile olabilir");
    const req = resolveCrossFamily(xfCfg({ crossFamilyVerify: true, verifyProvider: "anthropic" }));
    eq([req.required, req.sameFamily, req.coderFamily, req.verifyFamily, req.violation], [true, false, "deepseek", "anthropic", false]);
    const alias = resolveCrossFamily({ delegate: { provider: "ds1", crossFamilyVerify: true, verifyProvider: "ds2", providers: { ds1: { model: "deepseek-flash" }, ds2: { model: "deepseek-chat", family: "deepseek" } } } });
    eq([alias.sameFamily, alias.violation], [true, true], "farklı takma adlar ama açıkça aynı aile: yine aynı aile");
});

test("çapraz-aile: zorunluysa aynı-aile inceleme model çağrılmadan FAIL; config yoksa aynen PASS", async () => {
    let calls = 0;
    const chat = async () => { calls++; return PASS_REVIEW(); };
    const same = await reviewWithLenses(xfCfg({ crossFamilyVerify: true }), "T-1", "spec", "diff", { chat });
    eq([same.verdict, calls, same.crossFamily.violation], ["FAIL", 0, true], "aynı aile: model harcanmadan FAIL");
    ok(same.findings.some((f) => f.category === "cross_family_verify" && f.blocker), "blocker bulgu işaretlenmeli: " + JSON.stringify(same.findings));
    const legacy = await reviewWithLenses(xfCfg(), "T-1", "spec", "diff", { chat });
    eq([legacy.verdict, calls, legacy.crossFamily.required], ["PASS", 1, false], "config yoksa mevcut davranış korunur");
});

test("çapraz-aile: verifyProvider doğru sağlayıcıya yönlendirir; ladder coder ailesine düşerse FAIL", async () => {
    let seenProvider = null;
    const routed = await reviewWithLenses(xfCfg({ crossFamilyVerify: true, verifyProvider: "anthropic" }), "T-1", "spec", "diff", {
        chat: async (cfg) => { seenProvider = cfg.delegate.provider; return PASS_REVIEW(); }
    });
    eq([routed.verdict, seenProvider, routed.crossFamily.verifyFamily, routed.crossFamily.violation], ["PASS", "anthropic", "anthropic", false], "inceleme anthropic sağlayıcısıyla koşmalı");
    const fellBack = await reviewWithLenses(xfCfg({ crossFamilyVerify: true, verifyProvider: "anthropic" }), "T-1", "spec", "diff", {
        chat: async () => ({ ...PASS_REVIEW(), provider: "deepseek", model: "deepseek-flash" })
    });
    eq(fellBack.verdict, "FAIL", "gerçek çağrı coder ailesindeyse (ladder düşüşü) sonuç reddedilir");
    ok(fellBack.findings.some((f) => f.category === "cross_family_verify"), "ladder düşüşü işaretlenmeli");
    eq(fellBack.crossFamily.actualFamily, "deepseek");
});

test("çapraz-aile: bilinmeyen aile ve eksik verifyProvider fail-closed FAIL", async () => {
    let calls = 0;
    const chat = async () => { calls++; return PASS_REVIEW(); };
    const noCoder = await reviewWithLenses({ delegate: { providers: { anthropic: { model: "claude-sonnet" } } } }, "T-1", "spec", "diff", { chat, crossFamilyVerify: true, verifyProvider: "anthropic" });
    eq([noCoder.verdict, calls], ["FAIL", 0], "yazan aile bilinemezse çapraz-aile kanıtlanamaz: çağrı yok");
    // Gerçek chat ile: providers'ta olmayan açık verifyProvider, sessizce coder'a düşmek yerine reddedilir.
    const missing = await reviewWithLenses(xfCfg({ crossFamilyVerify: true, verifyProvider: "yok-boyle" }), "T-1", "spec", "diff", {});
    eq(missing.verdict, "FAIL");
    ok(missing.findings.some((f) => f.category === "cross_family_verify" && /providers/.test(f.evidence)), "eksik sağlayıcı gerekçesi bulguda olmalı");
    eq(calls, 0, "model çağrılmamalı");
});

test("çapraz-aile: verifyTask checks.crossFamily config'ten beslenir; aynı-aile review PASS sonucunu FAIL'e çevirir", async () => {
    const cfg = project();
    git(["branch", "-M", "main"], cfg.root);
    writeText(path.join(cfg.root, "src/b.js"), "export const b = 2;\n");
    git(["add", "-A"], cfg.root); git(["commit", "-qm", "b"], cfg.root);
    git(["checkout", "-qb", "cv/T-001"], cfg.root);
    writeText(path.join(cfg.root, "src/c.js"), "export const c = 3;\n");
    git(["add", "-A"], cfg.root); git(["commit", "-qm", "c"], cfg.root);
    git(["checkout", "-q", "main"], cfg.root);
    const providers = {
        deepseek: { apiBase: "https://api.deepseek.com", model: "deepseek-flash", keyEnv: "CV_XF_DS_KEY" },
        anthropic: { apiBase: "https://api.anthropic.com", model: "claude-sonnet", keyEnv: "CV_XF_AN_KEY" }
    };
    let seen = null;
    const chat = async (c) => { seen = c.delegate.provider; return PASS_REVIEW(); };
    const crossCfg = { ...cfg, baseBranch: "main", delegate: { ...cfg.delegate, providers, crossFamilyVerify: true, verifyProvider: "anthropic" } };
    const pass = await verifyTask(cfg.root, "T-001", { cfg: crossCfg, review: true, chat });
    eq([pass.verdict, seen, pass.checks.crossFamily.ok, pass.checks.crossFamily.coderFamily, pass.checks.crossFamily.verifyFamily], ["PASS", "anthropic", true, "deepseek", "anthropic"], "çapraz-aile review PASS");
    seen = null;
    const sameCfg = { ...cfg, baseBranch: "main", delegate: { ...cfg.delegate, providers, crossFamilyVerify: true } };
    const fail = await verifyTask(cfg.root, "T-001", { cfg: sameCfg, review: true, chat });
    eq([fail.verdict, seen, fail.checks.crossFamily.ok], ["FAIL", null, false], "aynı-aile review çağrılmadan reddedilir");
    ok(fail.findings.some((f) => f.category === "cross_family_verify"), "bulgu verifyTask sonucuna da taşınmalı");
});

// --- C3: filo 429 sınıfları agent retry köprüsü (M3) ---
// quota_exhausted beklemeden yedeğe geçer (aynı basamakta retry kota yakmaz); rate_limit Retry-After'a
// uyar ve sınırlı sayıda denenir; başlıksız 429 (retryable) tek güvenli denemeyle sınırlı; hard_error denenmez.
test("429 köprüsü: kota tükendi beklemeden yedeğe, rate-limit Retry-After ile sınırlı, başlıksız tek deneme, hard_error yok", async () => {
    const cfg429 = () => ({ root: tmpDir("c429"), delegate: { provider: "p", stateDir: "s", providers: { p: { apiBase: "http://x", model: "main", price: { input: 0, cached: 0, output: 0 } } } } });
    const okRes = () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "ok" } }], usage: {} }) });
    const errRes = (status, body = "", headers = null) => ({ ok: false, status, text: async () => body, headers: headers ?? { get: () => null } });
    const getOnly = (map) => ({ get: (n) => (n in map ? map[n] : null) });
    const run = async (fetch, opts = {}) => {
        const sleeps = [];
        let err = null, res = null;
        try { res = await agent.chat(cfg429(), [{ role: "user", content: "hi" }], "k", [], { fetch, sleep: async (ms) => sleeps.push(ms), rand: () => 0, backoffBaseMs: 100, ...opts }); }
        catch (e) { err = e; }
        return { res, err, sleeps };
    };

    // Kota tükendi (5h kovası rejected, düz nesne başlık): bekleme yok, aynı basamakta retry yok, yedek kazanır.
    {
        const calls = [];
        const fetch = async (_u, init) => {
            const m = JSON.parse(init.body).model; calls.push(m);
            return m === "main" ? errRes(429, "limited", { "anthropic-ratelimit-unified-5h-status": "rejected" }) : okRes();
        };
        const { res, sleeps } = await run(fetch, { fallbackModels: ["busy"], maxRetries: 4 });
        eq([res && res.model, calls, sleeps], ["busy", ["main", "busy"], []], "quota_exhausted: beklemeden yedeğe, kota yakacak retry yok");
    }
    // Kota tükendi (codex %100, yalnız get() başlığı): tek basamakta tek çağrı, türü billing (devri K25 seçer).
    {
        let n = 0;
        const fetch = async () => { n++; return errRes(429, "", getOnly({ "x-codex-primary-used-percent": "100" })); };
        const { err, sleeps } = await run(fetch, { fallbackModels: [], maxRetries: 4 });
        eq([n, sleeps, err && err.kind], [1, [], "billing"], "codex %100 quota_exhausted: 1 çağrı, bekleme yok, billing");
    }
    // Kota gövdesi ("exceeded your current quota" billing desenine girmezdi): fleet sınıfı yakalar, hiç retry yok.
    {
        let n = 0;
        const fetch = async () => { n++; return errRes(429, "You have exceeded your current quota"); };
        const { err, sleeps } = await run(fetch, { fallbackModels: [], maxRetries: 4 });
        eq([n, sleeps, err && err.kind], [1, [], "billing"], "kota gövdesi quota_exhausted: 1 çağrı, billing");
    }
    // Geçici rate_limit: Retry-After'a saygı (3 sn), ikinci denemede başarı.
    {
        let n = 0;
        const fetch = async () => { n++; return n === 1 ? errRes(429, "rate", getOnly({ "retry-after": "3" })) : okRes(); };
        const { res, sleeps } = await run(fetch, { fallbackModels: [], maxRetries: 2 });
        eq([res && res.model, n, sleeps], ["main", 2, [3000]], "rate_limit: Retry-After 3 sn beklendi, retry başarılı");
    }
    // Geçici rate_limit sürekli: deneme sınırlı (maxRetries 2 -> 3 çağrı), türü rate.
    {
        let n = 0;
        const fetch = async () => { n++; return errRes(429, "rate limit", { "retry-after": "1" }); };
        const { err, sleeps } = await run(fetch, { fallbackModels: [], maxRetries: 2 });
        eq([n, sleeps, err && err.kind], [3, [1000, 1000], "rate"], "rate_limit sürekli: sınırlı deneme, Retry-After her seferinde");
    }
    // Başlıksız 429 (retryable): tek güvenli deneme; maxRetries 4 olsa da 2 çağrıda durur.
    {
        let n = 0;
        const fetch = async () => { n++; return errRes(429, "busy"); };
        const { err, sleeps } = await run(fetch, { fallbackModels: [], maxRetries: 4 });
        eq([n, sleeps, err && err.kind], [2, [100], "rate"], "başlıksız 429 retryable: tek retry, sonra durur");
    }
    // Başlıksız 429 tek denemede düzelirse başarı (mevcut davranış korunur).
    {
        let n = 0;
        const fetch = async () => { n++; return n === 1 ? errRes(429, "busy") : okRes(); };
        const { res, sleeps } = await run(fetch, { fallbackModels: [], maxRetries: 4 });
        eq([res && res.model, n, sleeps.length], ["main", 2, 1], "başlıksız 429: tek retry ile success");
    }
    // hard_error (x-should-retry: false): aynı basamakta retry yok, bekleme yok, yedeğe geçiş; tek basamakta config.
    {
        const calls = [];
        const fetch = async (_u, init) => {
            const m = JSON.parse(init.body).model; calls.push(m);
            return m === "main" ? errRes(429, "nope", { "x-should-retry": "false" }) : okRes();
        };
        const { res, sleeps } = await run(fetch, { fallbackModels: ["busy"], maxRetries: 4 });
        eq([res && res.model, calls, sleeps], ["busy", ["main", "busy"], []], "hard_error: beklemeden yedeğe");
        const one = await run(async () => errRes(429, "nope", { "x-should-retry": "false" }), { fallbackModels: [], maxRetries: 4 });
        eq([one.err && one.err.kind, one.sleeps], ["config", []], "hard_error tek basamak: config, bekleme yok");
    }
    // Geri kalan değişmedi: 503 transient hâlâ üstel beklemeyle sınırlı sayıda denenir.
    {
        let n = 0;
        const fetch = async () => { n++; return errRes(503, "overloaded"); };
        const { err, sleeps } = await run(fetch, { fallbackModels: [], maxRetries: 1 });
        eq([n, sleeps, err && err.kind], [2, [100], "transient"], "503 transient: mevcut retry aynen");
    }
});
