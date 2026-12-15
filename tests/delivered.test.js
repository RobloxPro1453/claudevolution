// T-001: the delivered-criteria table (`cv intent coverage --delivered`). After a build the owner must see
// whether every finalForm criterion was really tried (✓ passed, ✗ failed, ~ not tried), not just "done".
import path from "node:path";
import { eq, ok, test, tmpDir } from "./harness.js";
import { readText, writeJson, writeText } from "../core/lib/util.js";
import { defaults, validate } from "../core/lib/config.js";
import { runChecks } from "../core/check/check.js";
import { checkFinalForm } from "../core/autonomy/office.js";
import { delivered, renderDelivered } from "../core/intent/intent.js";
import { main as cliMain } from "../bin/cv.js";
import { checkDigest } from "../core/delegate/spec.js";
import { buildSpecLock } from "../core/intent/adaptive-interview.js";

test("karar: iki kilitli ihtiyaç tek metin eşleşmesiyle kapanamaz", async () => {
    const root = tmpDir("lock-map");
    const cfg = { root, check: { kind: "project", cases: [{ id: "save", input: "a", expected: "a" }],
        exampleCmd: ["node", "-e", "console.log(process.env.CV_EXAMPLE_INPUT)"] }, finalForm: { criteria: ["[E:save] Kaydet"] } };
    const lock = ids => writeJson(path.join(root, ".evrim/intent-spec.json"), buildSpecLock({ request: "Kaydet", needs: ids.map(id => ({id, text:"Kaydet"})) }).payload);
    lock(["need-1", "need-2"]);
    const bad = await runChecks(cfg);
    eq(bad.setupNeeded, ["scope"]);
    ok(delivered(cfg, bad).items.some(i => i.id === "need-2" && i.state === "untried"));
    lock(["need-1"]);
    ok((await runChecks(cfg)).passed);
});

test("karar: yeşil proje testine rağmen bağımsız sınır örneği yanlış sonucu yakalar", async () => {
    const root = tmpDir("direct-cases"), product = path.join(root, "filter.cjs");
    const criteria = ["[E:repeat] Tekrarı çıkar", "[E:blank] Boş kaydı at"];
    const cases = [{ id: "repeat", input: "ç,ç", expected: "ç" }, { id: "blank", input: ",a", expected: "a" }];
    const cfg = { root, kurulum: "tamam", test: ["node", "--version"], finalForm: { criteria }, check: { kind: "project", cases } };
    writeText(path.join(root, "docs/ROADMAP.md"), "- [x] Ayıkla");
    writeText(path.join(root, "docs/INTENT.md"), `- ${criteria[0]}\nEk karar: ${criteria[1]}`);
    writeText(product, "console.log([...new Set(process.env.CV_EXAMPLE_INPUT.split(','))].join(','))");
    const state = r => delivered(cfg, r).items.map(i => i.state);
    const missing = await runChecks(cfg);
    eq([missing.setupNeeded, state(missing)], [["cases"], ["untried", "untried"]]);
    cfg.check.exampleCmd = ["node", "filter.cjs"];
    const wrong = await runChecks(cfg);
    eq([wrong.passed, state(wrong), checkFinalForm(cfg).done], [false, ["pass", "fail"], false]);
    writeText(product, "console.log([...new Set(process.env.CV_EXAMPLE_INPUT.split(',').filter(Boolean))].join(','))");
    cfg.test = null;
    const good = await runChecks(cfg);
    eq([good.passed, state(good), checkFinalForm(cfg).done], [true, ["pass", "pass"], true]);
    const partial = structuredClone(good);
    partial.results = partial.results.filter(r => r.id !== "case:blank");
    eq([state(partial), checkFinalForm(cfg, null, {lastRound: () => partial}).done], [["pass", "untried"], false]);
    const digest = checkDigest(cfg);
    cases[1].expected = "b";
    ok(digest !== checkDigest(cfg));
    eq([state(good), checkFinalForm(cfg).done], [["untried", "untried"], false]);
});

test("karar: örnek kimliği tek ölçüte bağlıdır, çelişen gözlem kabul edilmez", () => {
    const cfg = defaults();
    cfg.finalForm.criteria = ["[E:trim] Boşlukları at", "[E:owner-example] örnek"];
    const valid = { id: "trim", input: " a ", expected: "a" };
    const invalid = cases => {
        cfg.check.cases = cases;
        return validate(cfg).errors.some(s => s.includes("check.cases"));
    };
    for (const values of [false, [null], [valid, valid], [{ ...valid, id: "owner-example" }], [{ ...valid, id: "other" }],
        [{ ...valid, input: "\0" }], [{ ...valid, expected: 1 }], [{ ...valid, input: "x".repeat(16001) }]]) ok(invalid(values));
    ok(!invalid([{ ...valid, input: "", expected: "" }]));
    cfg.check.testSteps = ["trim"];
    ok(invalid([valid]));
});

test("karar: karttan atlanan ölçüt ve etiketsiz ek karar yeşil testle kapanmaz", async () => {
    const root = tmpDir("decision"), card = path.join(root, "docs/INTENT.md");
    const cfg = { root, kurulum: "tamam", test: ["node", "flow.cjs"], check: { kind: "project", testSteps: ["first"] },
        finalForm: { criteria: ["[E:first] İlk satırı getir"] } };
    writeText(path.join(root, "docs/ROADMAP.md"), "- [x] Satır seç");
    writeText(path.join(root, "flow.cjs"), `require('node:fs').writeFileSync(process.env.CV_TEST_REPORT, JSON.stringify({steps:[{step:'first',passed:true,detail:'a'}]}))`);
    const first = "- [E:first] İlk satırı getir\n";
    writeText(card + ".new", "Ek karar: Yürürlükte değil");
    writeText(card, first + "- [E:empty] Boş dosyayı sına\n## Kaynak önerileri\nEk karar: Tek satırı da sına");
    const r = await runChecks(cfg);
    eq([r.passed, r.setupNeeded], [false, ["scope"]]);
    const d = delivered(cfg, r);
    eq(d.totals, { pass: 1, fail: 0, untried: 2 });
    ok(renderDelivered(d).includes("Tek satırı da sına"));
    ok(checkFinalForm(cfg, null, { lastRound: () => ({ ...r, passed: true }) }).reason.includes("[E:empty]"));
    writeText(card, first + "- [E:empty] Boş dosyayı sına");
    cfg.finalForm.criteria.push("[E:empty] Boş dosyayı sına");
    eq((await runChecks(cfg)).setupNeeded, ["scope"], "listede var ama gözlemi yok");
    cfg.finalForm.criteria.pop();
    writeText(card, "Additional decision: [E:first] İlk satırı atla");
    const changed = await runChecks(cfg);
    eq([changed.passed, delivered(cfg, changed).totals.pass], [false, 0]);
    writeText(card, first);
    eq([(await runChecks(cfg)).passed, checkFinalForm(cfg).done], [true, true]);
});

test("proje akışı: mevcut test bir kez koşar, yalnız ölçülen kararı doğrular ve eksik kanıtı yeniden açar", async () => {
    const root = tmpDir("use-flow"), file = path.join(root, "test.cjs"), log = path.join(root, ".evrim/calls");
    const cmd = ["node", "test.cjs"];
    const project = { root, kurulum: "tamam", test: cmd, check: { kind: "project", testSteps: ["skip-empty", "order"] },
        finalForm: { verifyCmd: cmd, criteria: ["[E:skip-empty] Boş kayıtları at", "[E:order] Sırayı koru", "[E:other] Diğer"] } };
    writeText(path.join(root, "docs/ROADMAP.md"), "- [x] Kayıtları ayıkla");
    const product = path.join(root, "clean.cjs");
    writeText(product, "module.exports = rows => [...new Set(rows)]");
    writeText(file, `const fs = require('node:fs'), clean = require('./clean.cjs');
        fs.appendFileSync('.evrim/calls', 'x');
        const rows = clean(['b', '', 'a', 'a']);
        if (process.env.CV_TEST_REPORT) fs.writeFileSync(process.env.CV_TEST_REPORT, JSON.stringify({version:1, steps:[
            {step:'skip-empty', passed:!rows.includes(''), detail:JSON.stringify(rows)},
            {step:'order', passed:rows[0]==='b', detail:'ilk ' + rows[0]},
            {step:'other', passed:true, detail:'bildirim'}]}));`);
    const states = r => delivered(project, r).items.map(i => i.state);
    const wrong = await runChecks(project);
    eq([wrong.passed, states(wrong)], [false, ["fail", "pass", "untried"]]);
    ok(delivered(project, wrong).items[0].detail.includes('""'));
    writeText(product, "module.exports = rows => [...new Set(rows.filter(Boolean))]");
    const good = await runChecks(project);
    eq([good.passed, states(good), checkFinalForm(project).done], [true, ["pass", "pass", "untried"], true]);
    eq(readText(log), "xx", "test ve aynı verifyCmd iki turda toplam iki çağrı");
    const damaged = structuredClone(good);
    delete damaged.evidence;
    eq(states(damaged), ["untried", "untried", "untried"]);
    damaged.evidence = good.evidence;
    const stepResult = damaged.results.find(r => r.id === "test-steps");
    stepResult.claims[0].passed = "false";
    eq(states(damaged)[0], "untried");
    stepResult.claims = [];
    eq(checkFinalForm(project, null, { lastRound: () => damaged }).done, false);
    writeText(path.join(root, "docs/INTENT.md"), "Kapsam değişti");
    eq(states(good), ["untried", "untried", "untried"]);
    eq(checkFinalForm(project).done, false);
    writeText(file, "console.log('ok')");
    const missing = await runChecks(project);
    eq([missing.passed, states(missing), checkFinalForm(project).done], [false, ["untried", "untried", "untried"], false]);
});

test("proje akışı: bozuk, yinelenen, gözlemsiz veya eksik adım başarı sayılmaz", async () => {
    const root = tmpDir("flow-invalid"), file = path.join(root, "test.cjs");
    const project = { root, test: ["node", "test.cjs"], check: { kind: "project", testSteps: ["order"] }, finalForm: { criteria: ["[E:order] sırayı koru"] } };
    const step = { step: "order", passed: true, detail: "b,a" };
    for (const steps of [null, [], [step, { ...step, passed: false }], [{ ...step, detail: " " }], [{ ...step, passed: "true" }], [{ ...step, detail: {} }]]) {
        writeText(file, `if(process.env.CV_TEST_REPORT) require('node:fs').writeFileSync(process.env.CV_TEST_REPORT, ${JSON.stringify(JSON.stringify({ steps }))})`);
        const round = await runChecks(project);
        eq([round.passed, round.setupNeeded, delivered(project, round).items[0].state], [false, ["test-steps"], "untried"]);
    }
});

test("proje akışı: yalnız tanımlı, tekil ve proje testine ait ölçütler seçilebilir", () => {
    const cfg = defaults();
    cfg.finalForm.criteria = ["[E:order] sıralama", "[E:owner-example] örnek"];
    const invalid = values => {
        cfg.check.testSteps = values;
        return validate(cfg).errors.some(s => s.includes("check.testSteps"));
    };
    cfg.test = null;
    ok(invalid(["order"]));
    cfg.test = ["node", "test.cjs"];
    for (const values of ["order", ["missing"], ["order", "order"], ["owner-example"], [42]]) ok(invalid(values));
    ok(!invalid(["order"]));
});

// The owner's list: two criteria with a self-test step, one with an id that no step covers, one plain line.
const cfg = {
    root: "yok/boyle/bir/yer",
    finalForm: { criteria: ["[E:create] Yeni not tek tuşla açılır", "[E:undo] Her değişiklik geri alınır", "[E:search] Tüm notlarda arama", "Tek .exe çift tıkla açılır, kurulum istemez"] }
};
// A fake round whose self-test claims say: create passed, search failed; undo was never tested.
const round = {
    round: 3, passed: false,
    results: [
        { id: "build", passed: true, claims: [] },
        { id: "self-test", passed: false, claims: [
            { title: "Self-test: create", passed: true, detail: "" },
            { title: "Self-test: search", passed: false, detail: "2/4 arama adımı geçti" }
        ] }
    ]
};

test("delivered: her ölçüt ✓ geçti / ✗ kaldı / ~ denenmedi olarak eşlenir", () => {
    const d = delivered(cfg, round);
    eq(d.items.map((i) => i.state), ["pass", "untried", "fail", "untried"], "durumlar");
    eq(d.items.map((i) => i.id), ["create", "undo", "search", null], "kimlikler");
    eq(d.totals, { pass: 1, fail: 1, untried: 2 }, "toplamlar");
    ok(d.items[2].detail.includes("2/4"), "kalanın nedeni iddiadan gelir");
    const text = renderDelivered(d);
    ok(text.includes("✓ [E:create]"), text);
    ok(text.includes("✗ [E:search]") && text.includes("2/4 arama adımı geçti"), "kalan satırı nedeniyle: " + text);
    ok(text.includes("~ [E:undo]"), text);
    ok(text.includes("Karşılanan: 1/4 · denenmedi: 2 · kalan: 1"), text);
});

test("delivered: [E:id] ölçütü katalogdaki adım adıyla eşlenir (no-data-loss→save, main-action→act, csv→export)", () => {
    const c = {
        root: cfg.root,
        finalForm: { criteria: ["[E:no-data-loss] Veri kaybı olmaz", "[E:main-action] Asıl iş yapılır", "[E:csv] CSV dışa aktarılır"] }
    };
    const r = {
        passed: false,
        results: [
            { id: "self-test", passed: false, claims: [
                { title: "Self-test: save", passed: true, detail: "" },
                { title: "Self-test: act", passed: true, detail: "" },
                { title: "Self-test: export", passed: false, detail: "csv dosyası yazılmadı" }
            ] }
        ]
    };
    const d = delivered(c, r);
    eq(d.items.map((i) => i.id), ["no-data-loss", "main-action", "csv"], "kimlikler aynen kalır");
    eq(d.items.map((i) => i.state), ["pass", "pass", "fail"], "adım eşlemesiyle durumlar");
    eq(d.totals, { pass: 2, fail: 1, untried: 0 });
    ok(d.items[2].detail.includes("csv"), "kalanın nedeni adım iddiasından gelir");
});

test("delivered: [E:] olmayan ölçüt yalnız `cv check` der ve tur geçtiyse denenmiş sayılır", () => {
    const c = { ...cfg, finalForm: { criteria: ["cv check geçer", "Tek .exe çift tıkla açılır"] } };
    eq(delivered(c, round).items.map((i) => i.state), ["untried", "untried"], "tur kaldı: denenmedi");
    eq(delivered(c, { ...round, passed: true }).items.map((i) => i.state), ["pass", "untried"]);
    eq(delivered(c, { ...round, passed: true }).items[0].id, null);
});

test("delivered: tur yoksa hepsi denenmedi", () => {
    const d = delivered(cfg, null);
    eq(d.items.map((i) => i.state), ["untried", "untried", "untried", "untried"]);
    eq(d.totals, { pass: 0, fail: 0, untried: 4 });
    ok(renderDelivered(d).includes("Karşılanan: 0/4"));
});

test("cli: cv intent coverage --delivered tabloyu yazar, çıkış kodu 0 (denetim turu yokken de)", async () => {
    const dir = tmpDir("delivered");
    writeJson(path.join(dir, ".evrim/config.json"), { schema: 1, project: "delivered", baseBranch: "main", finalForm: { deliverable: null, verifyCmd: null, criteria: ["[E:create] Yeni not", "Tek .exe"] } });
    const quiet = async (argv) => { const o = console.log; const logs = []; console.log = (...a) => logs.push(a.join(" ")); try { return { code: await cliMain(argv), out: logs.join("\n") }; } finally { console.log = o; } };
    const r = await quiet(["intent", "coverage", "--delivered", "--dir", dir]);
    eq(r.code, 0, r.out);
    ok(r.out.includes("cv check"), "tur yok uyarısı: " + r.out);
    ok(r.out.includes("~ [E:create] Yeni not") && r.out.includes("Karşılanan: 0/2"), r.out);
    const j = await quiet(["intent", "coverage", "--delivered", "--json", "--dir", dir]);
    eq(j.code, 0, j.out);
    eq(JSON.parse(j.out).totals, { pass: 0, fail: 0, untried: 2 });
});
