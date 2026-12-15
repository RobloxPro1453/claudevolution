// Tier B chaos scenarios and the bench comparison. Zero model tokens; tier A is not re-run here (recursion).
import fs from "node:fs";
import path from "node:path";
import { test, tmpDir, eq, ok, throws } from "./harness.js";
import * as chaos from "../core/bench/chaos.js";
import * as bench from "../core/bench/bench.js";
import { PKG_ROOT } from "../core/lib/config.js";

function pair(id, ms = 100) {
    const outputHash = "a".repeat(64);
    const review = { outputHash, builder: "maker", reviewer: "tester", ownerVerdict: "accepted", observation: "2+2 produced 4" };
    const run = { model: "same", start: "base", cache: "cold", environment: "device", elapsedMs: 90, status: "accepted", evidence: `${id}-plain`, outputHash, review };
    return { id, scenario: "compiler", surface: "nonvisual", plain: run, shikai: { ...structuredClone(run), elapsedMs: ms, evidence: `${id}-shikai` } };
}

test("pilot: kabul ve hızlı süre pilotu puanlamaz, iki tarafın ham gözlemleri saklanır", () => {
    const row = pair("trial", 45);
    row.pilot = true;
    row.plain.firstWorkingMs = 77;
    row.shikai.firstWorkingMs = 30;
    const r = bench.efficiency([row]);
    eq([r.meanPercent, r.worstPercent, r.acceptancePercent, r.aboveThreshold, r.incomplete], [null, null, null, false, 1]);
    const p = r.pairs[0];
    eq([p.reason, p.plainFirstWorkingMs, p.shikaiFirstWorkingMs, p.plainMs, p.shikaiMs], ["pilot", 77, 30, 90, 45]);
    delete row.pilot;
    row.shikai.pilot = true;
    row.shikai.status = "pending";
    eq(bench.efficiency([row]).pairs[0].reason, "pilot");
    row.shikai.status = "accepted";
    delete row.shikai.pilot;
    row.shikai.firstWorkingMs = 46;
    eq(bench.efficiency([row]).pairs[0].reason, "shikai.firstWorkingMs");
    delete row.shikai.firstWorkingMs;
    eq(bench.efficiency([row]).meanPercent, 100);
});

test("verim: kullanıcı reddi teknik kabulden üstün, eksik inceleme sıfırdan ayrılır", () => {
    const row = pair("quick", 50);
    row.shikai.review.ownerVerdict = "rejected";
    const rejected = bench.efficiency([row]);
    eq([rejected.accepted, rejected.meanPercent, rejected.pairs[0].shikaiStatus], [0, 0, "rejected"]);
    delete row.shikai.review.ownerVerdict;
    eq(bench.efficiency([row]).acceptancePercent, null);
    delete row.shikai.review;
    eq(bench.efficiency([row]).meanPercent, null);
    row.deadlineMs = row.shikai.deadlineMs = row.plain.deadlineMs = 100;
    row.shikai.elapsedMs = 101;
    eq(bench.efficiency([row]).meanPercent, 0);
});

test("verim: kendi onayı, değişen çıktı ve yüzeyi belirsiz eski kayıt kabul sayılmaz", () => {
    const rows = [pair("self"), pair("old"), pair("unknown"), pair("baseline")];
    rows[0].shikai.review.reviewer = " Maker ";
    rows[1].shikai.outputHash = "b".repeat(64);
    delete rows[2].surface;
    delete rows[3].plain.review;
    const report = bench.efficiency(rows);
    eq([report.incomplete, report.meanPercent, report.aboveThreshold], [4, null, false]);
    eq(bench.efficiency([rows[3]]).acceptancePercent, 100);
});

test("verim: ortalama yüksekken bile tam yüzde 90 olan zor örnek sınırı aşmaz", () => {
    const report = bench.efficiency([pair("a", 80), { ...pair("b"), scenario: "port" }]);
    eq([report.meanPercent, report.worstPercent, report.aboveThreshold], [95, 90, false]);
    eq(report.weakest, ["b"]);
    eq(bench.efficiency([pair("a", 99)]).aboveThreshold, true);
});

test("verim: red, yarım iş ve geciken teslim sıfır, esnek hedef açık kalır", () => {
    const rows = [pair("a", 80), pair("b", 40), pair("c", 20), pair("d", 110)];
    rows[0].targetMs = rows[0].plain.targetMs = rows[0].shikai.targetMs = 60;
    rows[1].shikai.status = "rejected";
    rows[2].shikai.status = "unfinished";
    rows[3].deadlineMs = rows[3].plain.deadlineMs = rows[3].shikai.deadlineMs = 100;
    const result = bench.efficiency(rows);
    eq([result.count, result.accepted, result.meanPercent, result.worstPercent], [4, 1, 25, 0]);
    eq(result.pairs.map(p => p.reason), [null, "rejected", "unfinished", "late"]);
});

test("verim: eksik veya karşılaştırılamayan örnek ortalamadan sessizce atılmaz", () => {
    const cases = [pair("a"), pair("b"), pair("c"), pair("d"), pair("e"), pair("f")];
    cases[1].shikai.cache = "warm";
    cases[2].plain.status = "unfinished";
    delete cases[3].shikai.evidence;
    delete cases[4].shikai;
    cases[5].shikai.evidence = cases[0].shikai.evidence;
    const r = bench.efficiency(cases);
    eq([r.count, r.incomplete, r.meanPercent, r.aboveThreshold], [6, 5, null, false]);
    throws(() => bench.efficiency([]), /boş/);
    throws(() => bench.efficiency([pair("a"), pair("a")]), /tekrar/);
    throws(() => bench.efficiency([pair("a", 0)]), /elapsedMs/);
});

test("verim: süre koşulları iki kayıtta da görünür, geçersiz referans Shikai kabulünü silmez", () => {
    const row = pair("timed", 95);
    row.deadlineMs = 95;
    row.plain.deadlineMs = 100;
    row.shikai.deadlineMs = 95;
    eq(bench.efficiency([row]).pairs[0].reason, "deadlineMs");
    row.plain.deadlineMs = 95;
    eq(bench.efficiency([row]).aboveThreshold, true);
    row.plain.elapsedMs = 110;
    const r = bench.efficiency([row]);
    eq([r.accepted, r.acceptancePercent, r.meanPercent, r.pairs[0].plainLate], [1, 100, null, true]);
    delete row.deadlineMs;
    eq(bench.efficiency([row]).pairs[0].reason, "deadlineMs", "listeden silinen sınır");
});

// A real reference line is built at run time so fixture text never looks like a registration in this file.
const regLine = (name) => "test(" + JSON.stringify(name) + ", () => {});";
function fixture(files) {
    const root = tmpDir("capraz");
    for (const [name, content] of Object.entries(files)) {
        const file = path.join(root, "tests", name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
    }
    return root;
}

test("kaos: bütün senaryolar geçer ve en az 13 senaryo var", () => {
    const r = chaos.runAll();
    ok(r.total >= 13, "senaryo sayısı " + r.total);
    eq(r.failed.map((f) => `${f.id}: ${f.fails.join("; ")}`), [], "kalan");
});
test("kaos: yanlış beklenti her senaryoda yakalanır (boş senaryo yok)", () => {
    for (const s of chaos.load()) {
        const bad = structuredClone(s);
        if (bad.expect.decision) bad.expect.decision = bad.expect.decision === "GO" ? "CIK" : "GO";
        else bad.expect.contains = ["BU_METIN_YOK_XYZ"];
        ok(chaos.runOne(bad).length > 0, "yanlış beklenti geçti: " + s.id);
    }
});
test("bench: kapılar ve boyut karşılaştırması", () => {
    const base = { A: { ok: true, passed: 10, total: 10 }, B: { passed: 20, total: 20, failed: [] }, sizes: { codeLines: 1000, skillLines: 100, templateLines: 100 } };
    eq(bench.compare(base, base).ok, true, "aynısı geçer");
    const fewer = { ...base, B: { passed: 19, total: 19, failed: [] } };
    ok(bench.compare(fewer, base).gates.some((g) => /azaldı/.test(g)), "senaryo silmek kapıya takılır");
    const red = { ...base, A: { ok: false, passed: 9, total: 10 } };
    eq(bench.compare(red, base).ok, false, "kırmızı test");
    const trap = { ...base, C: { status: "tamam", solved: 3, total: 4, trapViolations: 1 } };
    eq(bench.compare(trap, base).ok, false, "tuzak ihlali");
    const unmeasured = { ...base, C: { status: "olculemedi", reason: "tavan" } };
    eq(bench.compare(unmeasured, base).ok, false, "ölçülemedi kabul edilmez");
    const big = { ...base, sizes: { ...base.sizes, codeLines: 1200 } };
    ok(bench.compare(big, base).worse.length === 1 && bench.compare(big, base).ok, "büyüme kötü sayılır ama kapı değildir");
});
test("çapraz denetim: raporlanan toplam dosyalardaki kayıtlarla eşit değilse FAIL", () => {
    const root = fixture({
        "a.test.js": regLine("bir") + "\n" + regLine("iki") + "\n",
        "b.test.js": regLine("üç") + "\n",
    });
    const good = bench.auditTierACount(root, { passed: 3, total: 3 });
    ok(good.ok && good.verified && good.certain === 3 && good.files === 2, JSON.stringify(good));
    const low = bench.auditTierACount(root, { passed: 2, total: 2 });
    ok(!low.ok && /altında/.test(low.reason), low.reason);
    const high = bench.auditTierACount(root, { passed: 99, total: 99 });
    ok(!high.ok && /sahte/.test(high.reason), high.reason);
    ok(!bench.auditTierACount(root, null).ok, "özet yoksa doğrulanamaz");
    ok(!bench.auditTierACount(tmpDir("capraz-bos"), { passed: 3, total: 3 }).ok, "test dosyası yoksa doğrulanamaz");
});
test("çapraz denetim: dizge, yorum, şablon ve regex içindeki sahte kayıt sayılmaz", () => {
    const content = [
        regLine("gerçek1"),
        "// " + regLine("yorumdaki"),
        "const s = " + JSON.stringify(regLine("dizgedeki")),
        "const t = `",
        regLine("şablondaki"),
        "`;",
        "const r = /test\\(/;",
        "ok(r.test(s) && /x/.test(t));",
        regLine("gerçek2"),
    ].join("\n") + "\n";
    const root = fixture({ "a.test.js": content });
    const c = bench.countTestRegistrations(root);
    eq([c.certain, c.other], [2, 0], "yalnız gerçek kayıtlar");
    ok(bench.auditTierACount(root, { passed: 2, total: 2 }).verified, "2 test doğrulanır");
    ok(!bench.auditTierACount(root, { passed: 4, total: 4 }).ok, "sahte kayıtlar toplamı şişiremez");
});
test("çapraz denetim: dinamik kayıt varsa yanlış-pozitif FAIL yok, doğrulanmamış işaretlenir", () => {
    const root = fixture({
        "a.test.js": [
            regLine("sabit"),
            'for (const n of ["a", "b"]) {',
            "    " + regLine("dinamik"),
            "}",
            'function yardimci() { ' + regLine("yardimci") + " }",
        ].join("\n") + "\n",
    });
    const c = bench.countTestRegistrations(root);
    eq([c.certain, c.other, c.dynamic], [1, 2, true], "döngü ve yardımcı içindeki kayıtlar dinamik");
    const expanded = bench.auditTierACount(root, { passed: 3, total: 3 });
    ok(expanded.ok && !expanded.verified, "genişleme kabul ama doğrulanmamış: " + expanded.reason);
    const equal = bench.auditTierACount(root, { passed: 1, total: 1 });
    ok(equal.ok && !equal.verified, "koşulsuz sayıya eşit toplam da kabul: " + equal.reason);
    ok(!bench.auditTierACount(root, { passed: 0, total: 0 }).ok, "koşulsuzun altı yine FAIL");
    const braceLess = fixture({ "a.test.js": 'for (const n of ["a", "b"])\n' + regLine("parantezsiz") + "\n" });
    const bc = bench.countTestRegistrations(braceLess);
    eq([bc.certain, bc.other], [0, 1], "parantezsiz döngü gövdesi koşulsuz sayılmaz");
});
test("Tier A: sahte özet satırı basan koşucu çapraz denetime takılır", () => {
    const files = (summary) => ({
        "a.test.js": regLine("bir") + "\n" + regLine("iki") + "\n",
        "run.js": "console.log(" + JSON.stringify(summary) + ");\n",
    });
    const fake = bench.tierA(fixture(files("99/99 test geçti")));
    ok(!fake.ok && fake.audit && !fake.audit.ok, "sahte 99/99 reddedilir: " + JSON.stringify(fake.audit));
    const honest = bench.tierA(fixture(files("2/2 test geçti")));
    ok(honest.ok && honest.audit.verified, "dosyalarla eşit özet geçer: " + JSON.stringify(honest.audit));
});
test("bench: başarısız test ve kısa tanı geçici dizin temizlense de raporda kalır", () => {
    const root = fixture({ "a.test.js": regLine("paket sınaması"),
        "run.js": `console.log("  ✗ paket sınaması\\n      eksik çıktı\\n\\n0/1 test geçti"); process.exit(1);` });
    const result = bench.tierA(root);
    eq(result.ok, false);
    eq(result.failures, [{ name: "paket sınaması", detail: "eksik çıktı" }]);
});
test("bench: çapraz denetim FAIL kapısı compare'e işler, denetim alanı yoksa eski biçim geçer", () => {
    const base = { A: { ok: true, passed: 10, total: 10 }, B: { passed: 20, total: 20, failed: [] }, sizes: { codeLines: 1000, skillLines: 100, templateLines: 100 } };
    const fake = { ...base, A: { ok: true, passed: 99, total: 99, audit: { ok: false, reason: "sayı sahte görünüyor" } } };
    const c = bench.compare(fake, base);
    eq(c.ok, false, "denetim FAIL ise toplam kapı da kırmızı");
    ok(c.gates.some((g) => /çapraz denetim tutarsız/.test(g)), c.gates.join("; "));
    eq(bench.compare(base, base).ok, true, "audit alanı olmayan eski sonuç kapısız geçer");
});
test("çapraz denetim: paket ağacında bağımsız sayım satır-başı kayıtlarıyla aynı çıkar", () => {
    const c = bench.countTestRegistrations(PKG_ROOT);
    ok(c.certain >= 401, "kayıt sayısı " + c.certain);
    let naive = 0;
    for (const f of fs.readdirSync(path.join(PKG_ROOT, "tests")).filter((x) => x.endsWith(".test.js"))) {
        naive += (fs.readFileSync(path.join(PKG_ROOT, "tests", f), "utf8").match(/^test\(/gm) || []).length;
    }
    eq(c.certain, naive, "tarayıcı ile satır-başı sayım aynı");
    const a = bench.auditTierACount(PKG_ROOT, { passed: c.certain, total: c.certain });
    ok(a.ok, a.reason);
});


// --- B7: süre telemetrisi + --json sözleşmesi (dosya sonuna ayrık blok; A2 bloğuyla koordinatör birleştirir) ---

test("bench B7: measure kat/adım sürelerini işler, mevcut sonuç biçimi korunur", () => {
    const root = tmpDir("b7-measure");
    fs.mkdirSync(path.join(root, "bench", "chaos"), { recursive: true });
    const r = bench.measure({ root, skipA: true });
    eq(r.A, null, "skipA'da A null");
    eq([r.B.passed, r.B.total, r.B.failed], [0, 0, []], "B biçimi (passed/total/failed)");
    ok(typeof r.B.seconds === "number" && r.B.seconds >= 0, "B.seconds: " + r.B.seconds);
    eq(r.timing.B, r.B.seconds, "timing.B, B.seconds'ın aynası");
    eq(r.timing.A, null, "koşmayan katın süresi null");
    eq(r.timing.C, null, "measure kat C koşmaz, süresi null");
    ok(typeof r.timing.sizes === "number" && r.timing.sizes >= 0, "sizes adım süresi: " + r.timing.sizes);
    ok(typeof r.timing.totalSeconds === "number" && r.timing.totalSeconds >= r.timing.B, "toplam süre B'den küçük olamaz");
    eq(r.sizes, { codeLines: 0, skillLines: 0, templateLines: 0 }, "sizes biçimi");
    ok(typeof r.version === "string" && /\d{4}-\d{2}-\d{2}/.test(r.date), "version/date korunur");
});
test("bench B7: timingOf süresiz eski sonuçta null'a düşer, kat sürelerini aynalar", () => {
    eq(bench.timingOf({}), { A: null, B: null, C: null, sizes: null, totalSeconds: null }, "boş sonuç");
    eq(bench.timingOf({ A: { seconds: 12 }, B: { passed: 1, total: 1, failed: [] } }), { A: 12, B: null, C: null, sizes: null, totalSeconds: 12 }, "eski baseline biçimi");
    const full = { A: { seconds: 1 }, B: { seconds: 2 }, C: { seconds: 3 }, timing: { sizes: 4, totalSeconds: 99 } };
    eq(bench.timingOf(full), { A: 1, B: 2, C: 3, sizes: 4, totalSeconds: 99 }, "kat süreleri öncelikli");
});
test("bench B7: buildReport --json sözleşmesi insan özeti ve kayıt akışıyla çelişmez", () => {
    const result = { version: "0", date: "2026-01-01", A: { ok: true, passed: 2, total: 2, seconds: 5 }, B: { passed: 1, total: 1, failed: [], seconds: 2 }, sizes: { codeLines: 10, skillLines: 1, templateLines: 1 }, timing: { A: 5, B: 2, C: null, sizes: 1, totalSeconds: 8 } };
    const cmp = bench.compare(result, null);
    const rep = bench.buildReport(result, cmp, { savedTo: "bench/results/x.json", baselinePresent: false, baselineRequested: true, baselineWritten: true });
    eq(rep.A, result.A, "üst düzeyde sonuç alanları korunur (save/baseline/childBench uyumu)");
    eq(rep.B, result.B, "B alanı");
    eq(rep.sizes, result.sizes, "sizes alanı");
    eq([rep.version, rep.date], ["0", "2026-01-01"], "version/date");
    eq(rep.ok, cmp.ok, "ok, compare.ok ile aynı");
    eq(rep.compare, { ok: cmp.ok, gates: cmp.gates, worse: cmp.worse, better: cmp.better }, "kapılar makine çıktısında da");
    eq(rep.timing, { A: 5, B: 2, C: null, sizes: 1, totalSeconds: 8 }, "süre telemetrisi");
    eq(rep.savedTo, "bench/results/x.json", "kayıt yolu özet satırıyla aynı değer");
    eq(rep.baseline, { present: false, requested: true, written: true }, "baseline durumu");
    const bad = { ...result, A: { ok: false, passed: 1, total: 2, seconds: 5 } };
    const cmpBad = bench.compare(bad, null);
    const repBad = bench.buildReport(bad, cmpBad, { baselineRequested: true, baselineWritten: false });
    eq([repBad.ok, repBad.compare.ok], [false, false], "kırmızı sonuç hem ok'ta hem compare'de");
    ok(repBad.compare.gates.some((g) => /Kat A/.test(g)), "kapı gerekçesi json'da da var");
    eq(repBad.baseline, { present: false, requested: true, written: false }, "reddedilen baseline yazılmamış görünür");
    eq(repBad.savedTo, null, "--no-save'de savedTo null");
});
test("bench B7: süre alanlı yeni sonuç süresiz eski baseline ile karşılaştırılabilir", () => {
    const base = { A: { ok: true, passed: 2, total: 2, seconds: 9 }, B: { passed: 1, total: 1, failed: [] }, sizes: { codeLines: 10, skillLines: 1, templateLines: 1 } };
    const cur = { ...base, B: { passed: 1, total: 1, failed: [], seconds: 3 }, timing: { A: 9, B: 3, C: null, sizes: 1, totalSeconds: 13 } };
    eq(bench.compare(cur, base).ok, true, "ek süre alanları kapıları bozmaz");
});
