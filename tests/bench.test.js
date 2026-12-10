// Tier B chaos scenarios and the bench comparison. Zero model tokens; tier A is not re-run here (recursion).
import { test, eq, ok } from "./harness.js";
import * as chaos from "../core/bench/chaos.js";
import * as bench from "../core/bench/bench.js";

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

// --- B7: süre telemetrisi + --json sözleşmesi (dosya sonuna ayrık blok; A2 bloğuyla koordinatör birleştirir) ---
import fs from "node:fs";
import path from "node:path";
import { tmpDir } from "./harness.js";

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
