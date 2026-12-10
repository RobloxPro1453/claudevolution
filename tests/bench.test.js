// Tier B chaos scenarios and the bench comparison. Zero model tokens; tier A is not re-run here (recursion).
import fs from "node:fs";
import path from "node:path";
import { test, tmpDir, eq, ok } from "./harness.js";
import * as chaos from "../core/bench/chaos.js";
import * as bench from "../core/bench/bench.js";
import { PKG_ROOT } from "../core/lib/config.js";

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
