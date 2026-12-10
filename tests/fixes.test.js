// The verified v1.0.24 bugs (ProMax M1): each fix is pinned by a check that fails if it comes back. No network.
import fs from "node:fs";
import path from "node:path";
import { eq, ok, test, tmpDir } from "./harness.js";
import { git, readText, writeText } from "../core/lib/util.js";
import { forbiddenRegexes, runnerScripts } from "../core/lib/config.js";
import * as agent from "../core/delegate/agent.js";
import { planLanes, scopesOverlap } from "../core/delegate/lanes.js";
import { inspectTestQuality } from "../core/delegate/verify.js";
import { isOwnRepoRoot } from "../core/cli/init.js";
import { journalTail } from "../core/autonomy/memory.js";
import { KNOWN_API_PROVIDERS } from "../core/orchestrate/council.js";

test("fix: thinking modunda giden istek API'nin kabul edeceği biçimde (reasoning_content, eşleşmesiz araç çağrısı, boş mesaj, boş tools)", async () => {
    const history = [
        { role: "system", content: "s" },
        { role: "user", content: "u" },
        { role: "assistant", content: "", tool_calls: [{ id: "a", type: "function", function: { name: "read_file", arguments: "{}" } }, { id: "b", type: "function", function: { name: "run", arguments: "{}" } }] },
        { role: "tool", tool_call_id: "a", content: "ok" },
        { role: "user", content: "devam" },
        { role: "assistant", content: "" },
        { role: "assistant", content: "düşünmeden yazılmış", reasoning_content: "kept" }
    ];
    const out = agent.prepareMessages(history, { thinking: true });
    eq(out.filter((m) => m.role === "assistant").map((m) => m.reasoning_content), ["", "kept"], "her asistan mesajında alan olmalı, var olan silinmez (E2)");
    eq(out.slice(3, 5).map((m) => [m.role, m.tool_call_id]), [["tool", "a"], ["tool", "b"]], "kesilen çağrıya 'not run' sonucu eklenmeli");
    ok(/not run/.test(out[4].content));
    eq(out.length, 7, "içeriksiz ve çağrısız asistan mesajı düşmeli");
    eq(agent.prepareMessages(history, { thinking: true }), out, "deterministik (önbellek öneki bozulmaz)");
    ok(!("reasoning_content" in agent.prepareMessages(history)[2]), "düşünme kapalıyken alan eklenmez");

    let body = null;
    const fetchOk = async (_u, init) => { body = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "x" } }], usage: {} }) }; };
    const cfg = { root: tmpDir("chat"), delegate: { provider: "p", stateDir: "s", providers: { p: { apiBase: "http://x", model: "m", thinking: true, price: { input: 0, cached: 0, output: 0 } } } } };
    await agent.chat(cfg, history, "k", [], { fetch: fetchOk });
    ok(!("tools" in body), "boş araç listesi gönderilmez");
    eq(body.messages.filter((m) => m.role === "assistant").every((m) => typeof m.reasoning_content === "string"), true);
});

test("fix: bakiye/anahtar hatası beklemeden yedeğe geçer, 429 Retry-After'a uyar (en çok 60 sn), hata türü taşınır", async () => {
    eq(["billing", "auth", "rate", "transient", "unavailable", "config"], [
        agent.classifyFailure(402, "Insufficient Balance"), agent.classifyFailure(401, ""), agent.classifyFailure(429, "slow down"),
        agent.classifyFailure(503, "overloaded"), agent.classifyFailure(404, ""), agent.classifyFailure(400, "bad field")]);
    eq(agent.classifyFailure(429, "insufficient_quota"), "billing", "kota bitti 429 da beklenmez");
    eq([agent.retryAfterMs("7"), agent.retryAfterMs(null, "please retry after 2 s"), agent.retryAfterMs("9999"), agent.retryAfterMs(null, "x")], [7000, 2000, 60000, null]);

    const calls = [], sleeps = [];
    const fake = async (_u, init) => {
        const m = JSON.parse(init.body).model;
        calls.push(m);
        if (m === "main") return { ok: false, status: 402, text: async () => "Insufficient Balance", headers: { get: () => null } };
        if (m === "busy" && calls.filter((x) => x === "busy").length === 1) return { ok: false, status: 429, text: async () => "rate", headers: { get: (h) => (h === "retry-after" ? "3" : null) } };
        return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "ok" } }], usage: {} }) };
    };
    const cfg = { root: tmpDir("ladder"), delegate: { provider: "p", stateDir: "s", providers: { p: { apiBase: "http://x", model: "main", price: { input: 0, cached: 0, output: 0 } } } } };
    const r = await agent.chat(cfg, [{ role: "user", content: "hi" }], "k", [], { fetch: fake, sleep: async (ms) => sleeps.push(ms), fallbackModels: ["busy"], maxRetries: 2 });
    eq([r.model, calls, sleeps], ["busy", ["main", "busy", "busy"], [3000]], "402 -> beklemeden sonraki basamak; 429 -> Retry-After");

    const dead = async () => ({ ok: false, status: 402, text: async () => "Insufficient Balance", headers: { get: () => null } });
    let err = null;
    try { await agent.chat(cfg, [{ role: "user", content: "hi" }], "k", [], { fetch: dead, sleep: async () => { throw new Error("beklememeli"); }, fallbackModels: [] }); } catch (e) { err = e; }
    eq(err && err.kind, "billing", "çağıran ana modele devri (K25) türüne göre seçebilmeli");
});

test("fix: döngü bekçisi 'exit 1' tekrarını ve değişmeyen dosyada aynı okumayı yakalar; durgunluk süre/PID gürültüsüne takılmaz", () => {
    const g = agent.loopGuard();
    eq([1, 2, 3].map(() => g("run", { command: "test" }, "exit 1\nFAIL x (12 ms) pid 4411", 5).n), [1, 2, 3], "çıkış kodu hatası sayılmalı");
    eq(g("run", { command: "test" }, "exit 1\nFAIL x (97 ms) pid 9", 5), { n: 4, kind: "fail" }, "süre/PID farkı aynı hata sayılmalı");
    eq([1, 2, 3].map(() => g("read_file", { path: "a.js" }, "1\tx", 7).n), [1, 2, 3]);
    eq(g("read_file", { path: "a.js" }, "1\ty", 8).n, 1, "bir yazmadan sonra okuma sayacı sıfırlanır");
    eq(g("run", { command: "test" }, "exit 0\nok", 8).n, 0, "başarı sayılmaz");

    const s = agent.stagnationGuard();
    ok(!s("test", "diff", "exit 1\nfail at 2026-11-21T10:00:01Z after 1.2s").stalled);
    ok(s("test", "diff", "exit 1\nfail at 2026-11-21T10:05:44Z after 3.9s").stalled, "zaman damgası farkı durgunluğu gizlememeli");
    eq(agent.normalizeOutput("D:\\build\\Temp\\cv-1\\a.txt /var/tmp/cv-2/b.log 0x7ffde1234567"), "<tmp> <tmp> <addr>");
});

test("fix: şerit planı bağımlıları ve aynı dosyaya dokunanları aynı şeride, sırayla koyar", () => {
    const order = ["T-1", "T-2", "T-3", "T-4", "T-5"];
    const lanes = planLanes(order, 3, { deps: { "T-3": ["T-1"] }, scopes: { "T-2": ["src/ui/"], "T-4": ["src/ui/panel.rs"], "T-5": ["docs/x.md"] } });
    const laneOf = (t) => lanes.findIndex((l) => l.includes(t));
    eq(laneOf("T-1"), laneOf("T-3"), "bağımlı aynı şeritte");
    ok(lanes[laneOf("T-3")].indexOf("T-1") < lanes[laneOf("T-3")].indexOf("T-3"), "önkoşul önce");
    eq(laneOf("T-2"), laneOf("T-4"), "örtüşen kapsam aynı şeritte (E9)");
    eq(lanes.length, 3);
    eq([scopesOverlap(["src/a.js"], ["src/a.jsx"]), scopesOverlap(["src/**"], ["src/b.js"]), scopesOverlap(null, ["x"])], [false, true, false]);
});

test("fix: doğrulayıcı test bildirimini doğrulama saymaz; derleme/test betikleri ucuz modele yasak (ders 30)", () => {
    const noAssert = "+++ b/tests/a.test.js\n@@ -1,0 +1,1 @@\n+test('a', () => { run(); });\n";
    ok(inspectTestQuality(noAssert).some((f) => f.category === "test_quality"), "doğrulamasız test yakalanmalı");
    eq(inspectTestQuality("+++ b/tests/a.test.js\n@@ -1,0 +1,1 @@\n+test('a', () => { eq(add(1, 2), 3); });\n"), []);

    const cfg = { build: ["powershell", "-File", "build.ps1"], test: ["node", "tests/run.js"], forbiddenWrite: [] };
    eq(runnerScripts(cfg), ["^build\\.ps1$", "^tests/run\\.js$"]);
    const re = forbiddenRegexes(cfg);
    ok(re.some((r) => r.test("tests/run.js")) && !re.some((r) => r.test("tests/other.test.js")), "yalnız koşucu betiği yasak");
    eq(runnerScripts({ test: [process.execPath, "-e", "x"] }), [], "mutlak yol ve kod parçası betik sayılmaz");
    eq(runnerScripts({ test: ["npm", "test"] }), ["^package\\.json$"], "npm dolaylı betiği package.json'a bağlı");
    eq(runnerScripts({ test: ["deno", "task", "test"] }), ["^deno\\.json(c)?$"], "deno task deno.json'a bağlı");
    eq(runnerScripts({ build: ["make"] }), ["^Makefile$"], "make Makefile'a bağlı");
    eq(runnerScripts({ build: ["npm", "run", "build"], test: ["npm", "test"] }), ["^package\\.json$"], "aynı dolaylı betik iki kez eklenmez");
});

test("fix: cv init üst klasördeki başka bir depoya commit atmaz; journalTail satır sayısı; council model adı", () => {
    const outer = tmpDir("outer-repo");
    git(["init", "-q"], outer);
    const inner = path.join(outer, "yeni-proje");
    fs.mkdirSync(inner);
    eq([isOwnRepoRoot(outer), isOwnRepoRoot(inner)], [true, false], "iç klasör kendi deposu değil");

    const root = tmpDir("journal");
    const cfg = { root, autonomy: { dir: ".evrim/otonom" }, evolution: { journalTailLines: 10 } };
    writeText(path.join(root, ".evrim/otonom/GUNLUK.md"), "# G\n\n" + Array.from({ length: 12 }, (_, i) => `## ${i}\n- satır ${i}`).join("\n") + "\n");
    eq([journalTail(cfg).split("\n").length, journalTail(cfg, 6).split("\n").length], [10, 6]);
    eq(KNOWN_API_PROVIDERS.deepseek.model, "deepseek-flash", "E1: güncel ad");
    ok(readText(path.join(root, ".evrim/otonom/GUNLUK.md")).length > 0);
});

// ---------------------------------------------------------------- B8 (T7): core/lib/secrets.js doğrudan
// secrets.js'in tek export'u SECRET_RES (7 desenlik RegExp listesi; fonksiyon yok). Dolaylı kapsama
// (config/privacy üzerinden) yerine desen desen doğrudan: her desen kendi kanonik pozitifini yakalamalı,
// sınır-altı/yanlış-biçim örneklerini yakalamamalı. Örnekler parçalı kurulur ki bu dosyanın kendisi
// gizlilik taramasına takılmasın. Not: A6 desenleri genişletirse yeni desenlere dair karar burada değil;
// koordinatör merge'de ekler — bu blok mevcut 7 desenin kararlı sözleşmesine yazar.
import { SECRET_RES } from "../core/lib/secrets.js";

const secB8Pat = (frag) => SECRET_RES.find((r) => r.source.includes(frag));
const secB8Some = (s) => SECRET_RES.some((r) => r.test(s));
const secB8Cases = [
    {
        frag: "sk-[A-Za-z0-9_-]",
        good: ["sk-" + "a".repeat(20), "anahtar: sk-" + "aB1_-".repeat(6) + " bitti", "sk-" + "Z".repeat(48)],
        bad: ["sk-" + "a".repeat(19), "sk-", "sk_" + "a".repeat(24), "SK-" + "a".repeat(24), "ask-" + "a".repeat(24), "sk-" + "a".repeat(19) + "!"],
    },
    {
        frag: "gh[pousr]_",
        good: [..."pousr"].map((L) => "gh" + L + "_" + "a".repeat(20)).concat(["ghp_" + "A1".repeat(18)]),
        bad: ["ghp_" + "a".repeat(19), "ghx_" + "a".repeat(24), "ghp-" + "a".repeat(24), "GHP_" + "a".repeat(24), "aghp_" + "a".repeat(24), "ghp_" + "a".repeat(19) + "_"],
    },
    {
        frag: "github_pat_",
        good: ["github_pat_" + "a".repeat(20), "github_pat_" + "Ab1_".repeat(6), "deger=" + "github_pat_" + "x".repeat(40)],
        bad: ["github_pat_" + "a".repeat(19), "github_pat" + "a".repeat(24), "github-pat_" + "a".repeat(24), "GitHub_pat_" + "a".repeat(24), "xgithub_pat_" + "a".repeat(24), "github_pat_" + "a".repeat(19) + "-"],
    },
    {
        frag: "AKIA[0-9A-Z]",
        good: ["AKIA" + "1".repeat(16), "AKIA" + "1234567890ABCDEF", "anahtar AKIA" + "AB12CD34EF56GH78" + " bitti"],
        bad: ["AKIA" + "1".repeat(15), "AKIA" + "1".repeat(17), "AKIA" + "a".repeat(16), "akia" + "A".repeat(16), "AKIA" + "A".repeat(15) + "a", "XAKIA" + "A".repeat(16)],
    },
    {
        frag: "xox[baprs]-",
        good: [..."baprs"].map((L) => "xox" + L + "-" + "1".repeat(10)).concat(["xoxb-" + "abc-1234-xy"]),
        bad: ["xoxb-" + "1".repeat(9), "xoxz-" + "a".repeat(15), "xoxb_" + "a".repeat(15), "XOXB-" + "a".repeat(15), "axoxb-" + "a".repeat(15)],
    },
    {
        frag: "AIza[0-9A-Za-z_-]",
        good: ["AIza" + "a".repeat(35), "AIzaSyB" + "c".repeat(30) + "-_", "deger=AIza" + "A".repeat(35)],
        bad: ["AIza" + "a".repeat(34), "AIza" + "a".repeat(36), "aIza" + "a".repeat(35), "AIzb" + "a".repeat(35), "xAIza" + "a".repeat(35)],
    },
    {
        frag: "PRIVATE KEY",
        good: ["", "RSA ", "EC ", "DSA ", "OPENSSH ", "PGP "].map((p) => "-----BEGIN " + p + "PRIVATE KEY-----").concat(["satir1\n-----BEGIN " + "EC PRIVATE KEY-----\nICERIK"]),
        bad: [
            "-----BEGIN " + "FOO PRIVATE KEY-----", "-----BEGIN " + "PUBLIC KEY-----", "-----BEGIN " + "PRIVATE KEY----",
            "----BEGIN " + "PRIVATE KEY-----", "-----begin " + "private key-----", "-----BEGIN " + "RSA  PRIVATE KEY-----",
            "BEGIN " + "PRIVATE KEY", "-----BEGIN " + "PRIVATEKEY-----",
        ],
    },
];

test("B8 secrets: envanter — SECRET_RES dizi, RegExp öğeler, benzersiz kaynaklar, durumsuz test", () => {
    ok(Array.isArray(SECRET_RES), "SECRET_RES dizi olmalı");
    ok(SECRET_RES.length >= 7, "en az 7 desen (mevcut liste)");
    ok(SECRET_RES.every((r) => r instanceof RegExp), "her öğe RegExp olmalı");
    eq(new Set(SECRET_RES.map((r) => r.source)).size, SECRET_RES.length, "desen kaynakları benzersiz");
    for (const c of secB8Cases) {
        const re = secB8Pat(c.frag);
        ok(re, "desen bulunmalı: " + c.frag);
        eq([re.test(c.good[0]), re.test(c.good[0]), re.test(c.good[0])], [true, true, true], "tekrarlı test aynı sonucu vermeli (durumsuz): " + c.frag);
        eq([re.test(c.bad[0]), re.test(c.bad[0])], [false, false], "negatifte tekrarlı test de aynı: " + c.frag);
    }
});

test("B8 secrets: her desen kendi kanonik pozitiflerini doğrudan yakalar (eşik değerler dahil)", () => {
    for (const c of secB8Cases) {
        const re = secB8Pat(c.frag);
        ok(re, "desen bulunmalı: " + c.frag);
        for (const g of c.good) ok(re.test(g), "desen yakalamalı [" + c.frag + "]: " + g.slice(0, 16));
        eq(SECRET_RES.filter((r) => r.test(c.good[0])).length, 1, "kanonik örnek tam bir desene ait: " + c.frag);
    }
});

test("B8 secrets: sınır-altı ve yanlış-biçim örnekler desen desen reddedilir", () => {
    for (const c of secB8Cases) {
        const re = secB8Pat(c.frag);
        ok(re, "desen bulunmalı: " + c.frag);
        for (const b of c.bad) ok(!re.test(b), "desen yakalamamalı [" + c.frag + "]: " + b.slice(0, 16));
    }
});

test("B8 secrets: birleşim sözleşmesi — pozitifler geçer, masum metin hiçbir desenden geçmez", () => {
    for (const c of secB8Cases) for (const g of c.good) ok(secB8Some(g), "birleşim yakalamalı [" + c.frag + "]");
    const innocuous = ["", "Sıradan bir metin: anahtar yok, bağlantı yok.", "config örneği: değerler ortamdan okunur", "-----BEGIN " + "PUBLIC KEY-----", "sk-" + "a".repeat(19) + " (kısa örnek)"];
    for (const s of innocuous) ok(!secB8Some(s), "masum metin yakalanmamalı: " + s.slice(0, 20));
});

// ---------------------------------------------------------------- A6 privacy patterns (B6): fixtures assembled at run time so this file stays clean for the real scan.
test("fix A6: tek-etiketli e-posta/URL ve UNC yolları yakalanır; ikon, localhost ve kaçışlar sahte pozitif değildir", async () => {
    const { scanText } = await import("../core/evolve/privacy.js");
    const jp = (...p) => p.join("");
    const rules = (s) => scanText(s).map((f) => f.rule);
    const bs = "\\"; // one runtime backslash
    // Single-label mail hosts and URL hosts
    eq(rules(jp("ali@ofis-", "serveri")), ["e-posta"], "tek-etiketli e-posta");
    eq(rules(jp("destek@in", "tranet")), ["e-posta"], "tek-etiketli e-posta 2");
    eq(rules(jp("mesaj https://in", "tranet/wiki/sayfa")), ["alan adı"], "tek-etiketli URL");
    eq(rules(jp("http://ofis-", "pc:8080/panel")), ["alan adı"], "tek-etiketli URL limanli");
    // UNC paths: backslash form and forward-slash form
    eq(rules(jp(bs, bs, "ofis-sunucu", bs, "paylasim", bs, "rapor2026.xlsx")), ["kişisel yol"], "UNC ters bolu");
    eq(rules(jp(bs, bs, "192.168.1.10", bs, "share", bs, "doc")), ["kişisel yol"], "UNC IP");
    eq(rules(jp("/", "/fileserver/share/docs/rapor")), ["kişisel yol"], "UNC duz bolu");
    // Prefix-less assignment / Bearer / password reach the scan through SECRET_RES
    eq(rules(jp("apiKey = \"Ab3dEf7hIjKlMnOpQrStUvWx\"")), ["anahtar"], "oneksiz anahtar atama");
    eq(rules(jp("Authorization: Bear", "er Ab3dEf7hIjKlMnOpQrStUvWx")), ["anahtar"], "Bearer");
    eq(rules(jp("pass", "word = \"hunter2hunter\"")), ["anahtar"], "parola atama");
    // Existing captures keep their exact rule order
    eq(rules(jp("ali", "@", "gmail.com sk-", "0123456789abcdefghijKLMN /ho", "me/veli/x")), ["anahtar", "e-posta", "kişisel yol"], "mevcut sirala bozulmamali");
    // Negatives: no false positives, icon lesson included
    eq(rules(jp("icons/128x128@", "2x.png")), [], "ikon boyutu sahte pozitifi");
    eq(rules(jp("test@lo", "calhost")), [], "localhost e-posta degil");
    eq(rules(jp("user@ex", "ample.com")), [], "ornek alan adi");
    eq(rules(jp("http://lo", "calhost:3000/app")), [], "localhost URL");
    eq(rules(jp("https://ex", "ample.com/page")), [], "noktali URL bayraklanmaz");
    eq(rules(jp("apiBase: \"http://x\"")), [], "tek harfli sahte konak");
    eq(rules(jp("progress done@100")), [], "sayisal konak ilerleme notasyonu");
    eq(rules(jp("C:", bs, "Users", bs, "pub", "lic", bs, "proje")), [], "paylasilan kullanici yolu");
    eq(rules(jp("// bir yorum satiri burada")), [], "yorum satiri UNC degil");
    eq(rules(jp("/", "/cdn.example.com/lib.js")), [], "protokole gore goreceli noktali URL");
    eq(rules(jp("const r = /", bs, "d+", bs, "s/;")), [], "regex kacisi UNC degil");
    eq(rules(jp("const pass", "word = process.env.DB_PASSWORD;")), [], "ortam degiskeni basvurusu");
    eq(rules(jp("pass", "word = \"********\"")), [], "maskeli parola yer tutucu");
});
