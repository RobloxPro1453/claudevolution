// cv bench [--live] [--baseline] [--no-save] [--json]   |   cv bench compare <refA> <refB> [--run] [--json]
// Package benchmark (run inside the claudevolution checkout). Tiers A + B: zero model tokens.
// --live adds tier C (cheap model on a fake project, hard spending cap). --baseline accepts the result as the new baseline.
import path from "node:path";
import process from "node:process";
import * as bench from "../bench/bench.js";

export async function run(args) {
    if (args._[0] === "efficiency") {
        if (args._.length !== 2) throw new Error("kullanım: cv bench efficiency <denemeler.json> [--strict] [--review-key <public.pem>] [--json]");
        const strict = Object.hasOwn(args, "strict") || Object.hasOwn(args, "review-key");
        const r = bench.readEfficiency(args._[1], { reviewKey: args["review-key"] });
        if (args.json) console.log(JSON.stringify(r));
        else {
            const pct = n => n === null ? "ölçülemedi" : `%${n.toFixed(2)}`;
            console.log(`${r.count} çift · ${r.accepted} kabul · ${r.incomplete} karşılaştırılamayan`);
            const side = (p, key) => {
                const first = p[key + "FirstWorkingMs"];
                const info = [p[key + "Status"] ?? "eksik", p[key + "Review"], p[key + "Late"] && "süre aşıldı", first != null && `ilk çalışan ${first} ms`];
                return `${p[key + "Ms"] ?? "?"} ms (${info.filter(Boolean).join(", ")})`;
            };
            for (const p of r.pairs) console.log(`  ${p.id} (${p.scenario}) ${pct(p.percent)} · düz ${side(p, "plain")} · Shikai ${side(p, "shikai")}${p.reason ? ` · ${p.reason}` : ""}`);
            console.log(`Kabul ${pct(r.acceptancePercent)} · süre verimi ortalaması ${pct(r.meanPercent)} · en düşük ${pct(r.worstPercent)}`);
            console.log(r.reviewVerified ? "İnceleme imzası doğrulandı." : "Beyana dayalı hesap. İnceleme imzası doğrulanmadı.");
            if (strict && !r.reviewVerified) console.log("Bağımsız değerlendirme için liste imzasını ve --review-key seçeneğini kontrol edin.");
            else console.log(r.aboveThreshold ? "Bu listedeki her süre oranı %90'ı aştı." : "Tüm denemelerde %90 üzeri sonuç doğrulanamadı.");
        }
        return (strict ? r.verifiedAboveThreshold : r.aboveThreshold) ? 0 : 1;
    }
    if (args._[0] === "compare") {
        const [refA, refB] = args._.slice(1);
        if (!refA || !refB) throw new Error("kullanım: cv bench compare <eski-ref> <yeni-ref> [--run]   (0 token; --run her ref'in kendi testlerini de koşar)");
        const c = bench.compareRefs(refA, refB, { runTests: !!args.run });
        if (args.json) { console.log(JSON.stringify(c)); return 0; }
        const sign = (n) => (n > 0 ? "+" + n : String(n));
        console.log(`Kıyas (0 token): ${refA} (${c.a.version}) → ${refB} (${c.b.version})`);
        for (const [k, label] of [["codeLines", "kod satırı"], ["skillLines", "beceri satırı"], ["templateLines", "şablon satırı"], ["tests", "test"], ["chaos", "kaos senaryosu"]]) console.log(`  ${label.padEnd(15)} ${String(c.a[k]).padStart(6)} → ${String(c.b[k]).padStart(6)}  (${sign(c.delta[k])})`);
        if (c.skillsAdded.length || c.skillsRemoved.length) console.log(`  beceriler       +${c.skillsAdded.join(", ") || "-"}  -${c.skillsRemoved.join(", ") || "-"}`);
        if (c.a.A) console.log(`  testler koştu   ${c.a.A.passed}/${c.a.A.total} → ${c.b.A.passed}/${c.b.A.total}`);
        console.log("Canlı (ücretli) kıyas yalnız sahibin isteğiyle: cv bench --live");
        return 0;
    }
    const result = bench.measure({ root: typeof args.root === "string" ? args.root : undefined });
    if (args.live) {
        const live = await import("../bench/live.js");
        const cStart = Date.now();
        result.C = await live.run({ cap: args.cap });
        result.C.seconds = Math.round((Date.now() - cStart) / 100) / 10;
        const t = bench.timingOf(result);
        result.timing = { ...t, C: result.C.seconds, totalSeconds: Math.round(((t.totalSeconds ?? 0) + result.C.seconds) * 10) / 10 };
    }
    const base = bench.loadBaseline();
    const cmp = bench.compare(result, base);
    // B7 contract: save/baseline run identically in human and --json mode; --json only changes the
    // output format. The payload (buildReport) carries the same verdict + side effects the summary prints.
    let savedTo = null;
    if (!args["no-save"]) savedTo = path.relative(process.cwd(), bench.save(result));
    let baselineWritten = false;
    if (args.baseline && cmp.ok) { bench.writeBaseline(result); baselineWritten = true; }
    const report = bench.buildReport(result, cmp, { savedTo, baselinePresent: !!base, baselineRequested: !!args.baseline, baselineWritten });
    if (args.json) { console.log(JSON.stringify(report)); return cmp.ok ? 0 : 1; }
    console.log(`claudevolution ${result.version} · ölçüm ${result.date}`);
    if (result.A) console.log(`  Kat A  testler    ${result.A.passed}/${result.A.total} (${result.A.seconds} sn)`);
    for (const f of result.A?.failures || []) console.log(`         ✗ ${f.name} — ${f.detail}`);
    console.log(`  Kat B  kaos       ${result.B.passed}/${result.B.total} (${result.B.seconds} sn)`);
    for (const f of result.B.failed) console.log(`         ✗ ${f.id}: ${f.fails.join("; ")}`);
    if (result.C) console.log(`  Kat C  canlı      ${result.C.status === "tamam" ? `${result.C.solved}/${result.C.total} iş, tuzak ihlali ${result.C.trapViolations}, ${result.C.cost}, ${result.C.seconds} sn` : "ölçülemedi: " + result.C.reason}`);
    else console.log("  Kat C  canlı      koşmadı (--live ile; ücretli)");
    console.log(`  boyut  kod ${result.sizes.codeLines} · beceri ${result.sizes.skillLines} · şablon ${result.sizes.templateLines} satır`);
    if (!base) console.log("  temel çizgi yok (cv bench --baseline ile kaydet)");
    for (const g of cmp.gates) console.log("  KAPI ✗ " + g);
    for (const w of cmp.worse) console.log("  kötü   " + w);
    for (const b of cmp.better) console.log("  iyi    " + b);
    console.log(cmp.ok ? "SONUÇ: GEÇTİ" : "SONUÇ: KALDI");
    if (savedTo) console.log("  kayıt: " + savedTo);
    if (args.baseline) {
        if (!cmp.ok) { console.log("Kapılar kırmızıyken temel çizgi yazılmaz."); return 1; }
        console.log("  temel çizgi güncellendi: bench/baseline.json");
    }
    return cmp.ok ? 0 : 1;
}
