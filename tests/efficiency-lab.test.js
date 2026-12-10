// Verim laboratuvarı: ASI yansıtması, Pareto + kalite tabanı, 3-yönlü birleştirme,
// CompositeStopper ve atomik arşiv. Çevrimdışı, model çağrısı yok.
import fs from "node:fs";
import path from "node:path";
import { eq, ok, test, throws, tmpDir } from "./harness.js";
import {
    CompositeStopper,
    dominates,
    labFile,
    latestRound,
    loadHistory,
    mergeThreeWayComponents,
    paretoFront,
    paretoReport,
    reflectTraces,
    saveRound,
    shouldStop,
} from "../core/evolve/efficiency-lab.js";

const ids = (list) => list.map((c) => c.id);

// ---------------------------------------------------------------------------
// 1. ASI ham iz yansıtması
// ---------------------------------------------------------------------------

test("lab: reflectTraces her koşu için beş alanlı özet verir, ham izi saklar", () => {
    const trace = { goal: " düzelt ", actions: [{ tool: "Read" }, "Edit"], errors: [], outcome: "ok", metrics: { passRate: 0.9 } };
    const out = reflectTraces([trace]);
    eq(out.count, 1);
    ok(out.raw[0] === trace, "ham iz aynı nesne olarak saklanmalı");
    eq(out.summaries[0], { index: 0, goal: "düzelt", actions: ["Read", "Edit"], errors: [], outcome: "ok", metrics: { passRate: 0.9 } });
});

test("lab: reflectTraces eylem hatasını errors'a taşır, outcome türetir, ölçülemeyeni atar", () => {
    const s = reflectTraces([{
        actions: [{ tool: "Bash", error: "patladı" }, "Edit", { tool: "Grep" }],
        errors: ["patladı", "patladı"],
        metrics: { a: NaN, b: Infinity, gecti: true, tuzak: false, ad: "metin" },
    }]).summaries[0];
    eq(s.outcome, "failed", "hata varsa sonuç failed");
    eq(s.errors, ["patladı"], "aynı hata bir kez yazılır");
    eq(s.actions, ["Bash", "Edit", "Grep"]);
    eq(s.metrics, { gecti: 1, tuzak: 0 }, "NaN/Infinity/metin ölçü sayılmaz");
});

test("lab: reflectTraces boş ve açık sonuçlu izleri bozmaz", () => {
    const out = reflectTraces([{}, { outcome: "kısmi", errors: ["x"] }]);
    eq(out.summaries[0], { index: 0, goal: "", actions: [], errors: [], outcome: "ok", metrics: {} });
    eq(out.summaries[1].outcome, "kısmi", "açık sonuç türetileni ezer");
    const empty = reflectTraces([]);
    eq([empty.count, empty.summaries], [0, []]);
    throws(() => reflectTraces(null), /dizi/);
});

// ---------------------------------------------------------------------------
// 2. Hibrit Pareto + sert kalite tabanı
// ---------------------------------------------------------------------------

test("lab: paretoFront domine edilenleri eler, edilmeyenleri tutar", () => {
    const c = [
        { id: "a", metrics: { passRate: 0.9, invTokens: 100 } },
        { id: "b", metrics: { passRate: 0.8, invTokens: 200 } },
        { id: "c", metrics: { passRate: 0.95, invTokens: 300 } },
    ];
    const objs = [{ key: "passRate" }, { key: "invTokens", direction: "min" }];
    eq(ids(paretoFront(c, objs)), ["a", "c"]);
    eq(paretoReport(c, objs).dominated.map((d) => [d.index, d.by]), [[1, [0]]]);
});

test("lab: paretoFront eşit skorlarda aday kaybetmez (domine ≠ eşit)", () => {
    const c = [{ id: "x", metrics: { p: 1, t: 5 } }, { id: "y", metrics: { p: 1, t: 5 } }];
    eq(ids(paretoFront(c, ["p", { key: "t", minimize: true }])), ["x", "y"]);
    eq(dominates([1, 5], [1, 5], ["p", "t"]), false);
    eq(dominates([1, 5], [1, 6], ["p", { key: "t", minimize: true }]), true);
});

test("lab: hardFloor altındaki aday domine edilmese de her zaman elenir", () => {
    const c = [
        { id: "ucuz", metrics: { passRate: 0.4, invTokens: 50 } },
        { id: "saglam", metrics: { passRate: 0.99, invTokens: 900 } },
    ];
    const objs = [{ key: "passRate" }, { key: "invTokens", direction: "min" }];
    eq(ids(paretoFront(c, objs)), ["ucuz", "saglam"], "tabansız ikisi de sınırda");
    const report = paretoReport(c, objs, { hardFloor: { passRate: 0.8 } });
    eq(ids(report.front), ["saglam"]);
    eq(ids(report.belowFloor), ["ucuz"]);
});

test("lab: hardFloor minimization hedefinde üst sınır (bütçe) olarak çalışır", () => {
    const c = [
        { id: "hizli", metrics: { passRate: 0.7, invTokens: 100 } },
        { id: "yavas", metrics: { passRate: 0.99, invTokens: 900 } },
    ];
    const objs = [{ key: "passRate" }, { key: "invTokens", direction: "min" }];
    eq(ids(paretoFront(c, objs, { hardFloor: { invTokens: 200 } })), ["hizli"]);
});

test("lab: ölçülemeyen aday sınıra giremez, raporda ayrı görünür", () => {
    const c = [
        { id: "tam", metrics: { p: 0.5, t: 10 } },
        { id: "eksik", metrics: { p: 0.9 } },
        { id: "nan", metrics: { p: NaN, t: 5 } },
    ];
    const objs = ["p", { key: "t", minimize: true }];
    const report = paretoReport(c, objs);
    eq(ids(report.front), ["tam"]);
    eq(ids(report.unmeasured), ["eksik", "nan"]);
});

// ---------------------------------------------------------------------------
// 3. 3-yönlü bileşen birleştirme
// ---------------------------------------------------------------------------

test("lab: mergeThreeWayComponents farklı bileşenleri çakışmasız birleştirir", () => {
    const out = mergeThreeWayComponents({ a: "A0", b: "B0" }, { a: "A1", b: "B0" }, { a: "A0", b: "B1" });
    eq(out.merged, { a: "A1", b: "B1" });
    eq(out.clean, true);
    eq(out.conflicts, []);
});

test("lab: mergeThreeWayComponents çakışmada deterministik olarak solu seçer, sağı kayıt altına alır", () => {
    const out = mergeThreeWayComponents({ x: "temel" }, { x: "sol" }, { x: "sağ" });
    eq(out.merged, { x: "sol" });
    eq(out.clean, false);
    eq(out.conflicts, [{ component: "x", base: "temel", left: "sol", right: "sağ", chosen: "left" }]);
    const both = mergeThreeWayComponents({ x: "temel" }, { x: "sol" }, { x: "sağ" }, { onConflict: "both" });
    ok(both.merged.x.includes("sol") && both.merged.x.includes("sağ"), "both kuralı iki tarafı da korur");
    throws(() => mergeThreeWayComponents({ x: "a" }, { x: "b" }, { x: "c" }, { onConflict: "throw" }), /çakışma/);
});

test("lab: mergeThreeWayComponents ekleme/silme ve kapsama kuralını uygular", () => {
    const add = mergeThreeWayComponents({}, { y: "yeni" }, {});
    eq(add.merged, { y: "yeni" }, "yalnız solda eklenen bileşen girer");
    const del = mergeThreeWayComponents({ z: "eski", k: "kal" }, {}, { z: "eski", k: "kal" });
    eq(del.merged, {}, "solda silinen, sağda değişmeyen bileşen çıkar");
    const cover = mergeThreeWayComponents({ x: "kısa" }, { x: "uzun metin" }, { x: "uzun" }, { onConflict: "right" });
    eq(cover.merged, { x: "uzun metin" }, "kapsayan içerik kazanır (kayıp yok)");
    eq(cover.conflicts[0].chosen, "left");
});

test("lab: merge tip zorlaması yapmaz — yalnız tip değişimi de değişikliktir (B5)", () => {
    // Sağın yalnız tip değiştirmesi ("1" → 1) eski String() eşitliğinde kaybolurdu.
    const rightType = mergeThreeWayComponents({ x: "1" }, { x: "1" }, { x: 1 });
    eq(rightType.merged, { x: 1 }, "sağdaki sayı değişikliği korunmalı");
    eq(rightType.clean, true);
    const leftType = mergeThreeWayComponents({ x: 1 }, { x: "1" }, { x: 1 });
    eq(leftType.merged, { x: "1" }, "soldaki metin değişikliği korunmalı");
    eq(leftType.clean, true);
    eq(mergeThreeWayComponents({ x: null }, { x: null }, { x: "null" }).merged, { x: "null" });
    eq(mergeThreeWayComponents({ x: "" }, { x: "" }, { x: [] }).merged, { x: [] }, '"" ile [] aynı sayılmamalı');
    eq(mergeThreeWayComponents({ x: true }, { x: true }, { x: "true" }).merged, { x: "true" });

    // İki taraf da tabandan farklı yollarda değiştirdiyse yalnız-tip farkı da çakışmadır.
    const clash = mergeThreeWayComponents({ x: "1" }, { x: 1 }, { x: "2" });
    eq(clash.merged, { x: 1 });
    eq(clash.clean, false);
    eq(clash.conflicts, [{ component: "x", base: "1", left: 1, right: "2", chosen: "left" }]);
});

test("lab: merge derin eşitlik — nesne anahtar sırası önemsiz, dizi sırası önemli (B5)", () => {
    // İki taraf aynı nesneyi farklı anahtar sırasıyla yazdı: çakışma yok.
    const sameObj = mergeThreeWayComponents({ x: { a: 0 } }, { x: { a: 1, b: 2 } }, { x: { b: 2, a: 1 } });
    eq(sameObj.merged, { x: { a: 1, b: 2 } }, "soldaki temsil kazanır, içerik aynı");
    eq(sameObj.clean, true);
    eq(sameObj.conflicts, []);

    // İç içe fark sağdaysa sağ kazanır; iki farklı nesne "[object Object]" diye eşitlenmez.
    const nested = mergeThreeWayComponents(
        { x: { a: 1, b: { c: [1, 2] } } },
        { x: { b: { c: [1, 2] }, a: 1 } },
        { x: { a: 1, b: { c: [1, 3] } } },
    );
    eq(nested.merged, { x: { a: 1, b: { c: [1, 3] } } });
    eq(nested.clean, true);

    // Dizi sırası anlamlı: yer değiştirme değişikliktir, iki taraf farklı değiştiyse çakışılır.
    const reordered = mergeThreeWayComponents({ x: [1, 2] }, { x: [1, 2] }, { x: [2, 1] });
    eq(reordered.merged, { x: [2, 1] });
    eq(reordered.clean, true);
    const arrayClash = mergeThreeWayComponents({ x: [1, 2] }, { x: [2, 1] }, { x: [1, 3] });
    eq(arrayClash.merged, { x: [2, 1] });
    eq(arrayClash.clean, false);
    eq(arrayClash.conflicts.length, 1);

    // Dizi elemanında da tip zorlaması yok; dizi ile nesne aynı sayılmaz.
    eq(mergeThreeWayComponents({ x: [1, 2] }, { x: [1, 2] }, { x: ["1", "2"] }).merged, { x: ["1", "2"] });
    eq(mergeThreeWayComponents({ x: [1, 2] }, { x: [1, 2] }, { x: { 0: 1, 1: 2 } }).merged, { x: { 0: 1, 1: 2 } });
});

test("lab: merge kenar değerleri — NaN NaN'a eşit, -0 +0'dan farklı (B5, SameValue)", () => {
    const bothNaN = mergeThreeWayComponents({ x: 1 }, { x: NaN }, { x: NaN });
    eq(bothNaN.clean, true, "iki taraf da NaN yazdıysa çakışma yok");
    ok(Number.isNaN(bothNaN.merged.x), "birleşen değer NaN olmalı");

    // NaN ile "NaN" metni aynı değildir: sağın tip değişikliği kaybolmaz.
    const nanType = mergeThreeWayComponents({ x: "NaN" }, { x: "NaN" }, { x: NaN });
    eq(nanType.clean, true);
    ok(Number.isNaN(nanType.merged.x));

    const negZero = mergeThreeWayComponents({ x: 0 }, { x: 0 }, { x: -0 });
    eq(negZero.clean, true);
    ok(Object.is(negZero.merged.x, -0), "-0, +0'dan farklı bir değerdir");

    const bothNegZero = mergeThreeWayComponents({ x: 1 }, { x: -0 }, { x: -0 });
    eq(bothNegZero.clean, true);
    ok(Object.is(bothNegZero.merged.x, -0));
});

// ---------------------------------------------------------------------------
// 4. CompositeStopper
// ---------------------------------------------------------------------------

test("lab: stopper tur sınırında durur", () => {
    eq(shouldStop([1, 1], { maxRounds: 3 }).stop, false);
    const r = shouldStop([1, 1, 1], { maxRounds: 3 });
    eq([r.stop, r.reason], [true, "maxRounds"]);
    eq(shouldStop([1], { maxRounds: 0 }).stop, true);
    eq(new CompositeStopper({ maxRounds: 2 }).shouldStop([1, 2]), { stop: true, reason: "maxRounds", detail: { rounds: 2, maxRounds: 2 } });
});

test("lab: stopper sinyal doygunluğunda (patience) durur", () => {
    eq(shouldStop([0.5, 0.6], { patience: 3, minDelta: 0.01 }).stop, false);
    const r = shouldStop([0.5, 0.6, 0.6, 0.6, 0.6], { patience: 3, minDelta: 0.01 });
    eq([r.stop, r.reason], [true, "patience"]);
    eq(r.detail.stale, 3);
    eq(shouldStop([0.5, 0.6, 0.6, 0.6, 0.6], { patience: 0 }).stop, false, "patience 0 kapalı");
});

test("lab: stopper minDelta'dan küçük iyileşmeyi saymaz", () => {
    eq(shouldStop([0.5, 0.505, 0.505, 0.505], { patience: 3, minDelta: 0.01 }).stop, true);
    eq(shouldStop([0.5, 0.505, 0.505, 0.505], { patience: 3, minDelta: 0 }).stop, false);
    eq(shouldStop([0.5, 0.52, 0.53], { patience: 2, minDelta: 0.01 }).stop, false, "gerçek iyileşme sayacı sıfırlar");
});

test("lab: stopper bütçe aşılınca durur (skor alanları esnek)", () => {
    const r = shouldStop([{ metrics: { combinedScore: 0.4 }, cost: 0.4 }, { metrics: { combinedScore: 0.5 }, cost: 0.7 }], { budget: 1, patience: 5 });
    eq([r.stop, r.reason], [true, "budget"]);
    ok(r.detail.spent > 1, "harcama bütçeyi geçmeli");
    eq(shouldStop([0.4, 0.5], { budget: 10 }).stop, false);
});

// ---------------------------------------------------------------------------
// 5. Atomik arşiv + bench dokunulmazlığı
// ---------------------------------------------------------------------------

test("lab: saveRound atomik yazar, tur numarası dosya adından okunur", () => {
    const root = tmpDir("lab-save");
    const r1 = saveRound(root, { round: 1, score: 0.5, not: "ilk" });
    eq(r1.file, labFile(root, 1));
    ok(fs.existsSync(r1.file), "round-1.json yazılmalı");
    eq(JSON.parse(fs.readFileSync(r1.file, "utf8")).not, "ilk");
    const dir = path.dirname(r1.file);
    eq(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp")), [], "geçici dosya kalmaz");
    saveRound(root, { round: 2, score: 0.7 });
    const h = loadHistory(root);
    eq(h.rounds.map((r) => r.round), [1, 2]);
    eq(h.problems, []);
    eq(latestRound(root).score, 0.7);
});

test("lab: loadHistory bozuk JSON'u sessizce yutmaz, problems döndürür", () => {
    const root = tmpDir("lab-corrupt");
    saveRound(root, { round: 1, score: 0.1 });
    saveRound(root, { round: 2, score: 0.9, note: "geçerli" });
    fs.writeFileSync(labFile(root, 3), "{ bu bozuk json", "utf8");
    fs.writeFileSync(labFile(root, 4), "[]", "utf8");
    const h = loadHistory(root);
    eq(h.rounds.map((r) => r.round), [1, 2]);
    eq(h.problems.length, 2);
    ok(h.problems.some((p) => p.name === "round-3.json" && /bozuk JSON/.test(p.error)), "bozuk JSON raporlanmalı");
    ok(h.problems.some((p) => p.name === "round-4.json" && /nesne değil/.test(p.error)), "dizi de bozuk sayılmalı");
    eq(latestRound(root).round, 2, "en son geçerli tur döner");
});

test("lab: saveRound aynı turu sessizce ezmez; geçersiz tur numarasını reddeder", () => {
    const root = tmpDir("lab-dup");
    saveRound(root, { round: 1, score: 0.2 });
    throws(() => saveRound(root, { round: 1, score: 0.9 }), /zaten arşivde/);
    saveRound(root, { round: 1, score: 0.9 }, { overwrite: true });
    eq(loadHistory(root).rounds.length, 1, "ezme tek dosya bırakır");
    eq(latestRound(root).score, 0.9);
    throws(() => saveRound(root, { round: 0 }), /pozitif tam sayı/);
    throws(() => saveRound(root, {}), /pozitif tam sayı/);
    throws(() => saveRound(tmpDir("lab-empty"), null), /tur nesnesi/);
    eq(loadHistory(tmpDir("lab-none")), { rounds: [], problems: [] });
    eq(latestRound(tmpDir("lab-none-2")), null);
});

test("lab: bench/ dokunulmaz — laboratuvar hiçbir zaman bench altına yazmaz", () => {
    const root = tmpDir("lab-bench");
    const benchFile = path.join(root, "bench", "chaos", "senaryo.json");
    fs.mkdirSync(path.dirname(benchFile), { recursive: true });
    fs.writeFileSync(benchFile, JSON.stringify({ id: "s1", korunur: true }), "utf8");
    const before = fs.readdirSync(path.join(root, "bench"), { recursive: true }).sort();

    saveRound(root, { round: 1, metrics: { passRate: 1, tuzak: 0 } });
    reflectTraces([{ goal: "x", actions: ["a"], metrics: { passRate: 1 } }]);
    paretoFront([{ id: "a", metrics: { passRate: 1 } }], ["passRate"], { hardFloor: { passRate: 0.9 } });
    mergeThreeWayComponents({ a: "1" }, { a: "2" }, { a: "1" });

    const after = fs.readdirSync(path.join(root, "bench"), { recursive: true }).sort();
    eq(after, before, "bench ağacı değişmemeli");
    eq(JSON.parse(fs.readFileSync(benchFile, "utf8")), { id: "s1", korunur: true });
    ok(!labFile(root, 1).replace(/\\/g, "/").includes("/bench/"), "arşiv yolu bench içinde olamaz");
    ok(labFile(root, 1).replace(/\\/g, "/").includes("/.evrim/lab/"), "arşiv .evrim/lab altında");
});
