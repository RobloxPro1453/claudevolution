// cv evolve on a throwaway package repo with a bare "remote" in the temp folder. Never touches the real origin.
// The bench is injected (running the real one here would recurse into this very suite).
import fs from "node:fs";
import path from "node:path";
import { test, tmpDir, eq, ok, throws } from "./harness.js";
import { git, readJson, readText, writeJson, writeText } from "../core/lib/util.js";
import { evolve, bumpPatch, bumpMajor, childBench } from "../core/evolve/evolve.js";
import { scan, scanFile, scanText } from "../core/evolve/privacy.js";
import { formatProposals, proposeStructural, structuralEqual } from "../core/evolve/propose.js";
import { run as evolveCliRun } from "../core/cli/evolve.js";
import { PKG_ROOT } from "../core/lib/config.js";

const BASE = { version: "1.0.0", A: { ok: true, passed: 10, total: 10 }, B: { passed: 20, total: 20, failed: [] }, sizes: { codeLines: 1000, skillLines: 100, templateLines: 100 } };
const same = () => structuredClone(BASE);

function pkgRepo() {
    const dir = tmpDir("evrim"), root = path.join(dir, "paket"), remote = path.join(dir, "uzak.git");
    git(["init", "-q", "--bare", remote], dir);
    git(["init", "-q", "-b", "main", root], dir);
    for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], root);
    writeJson(path.join(root, "package.json"), { name: "p", version: "1.0.0" });
    writeJson(path.join(root, "bench/baseline.json"), BASE);
    writeText(path.join(root, "evolution/CHANGELOG.md"), "# Evrim günlüğü\n\n");
    writeText(path.join(root, "skills/a.md"), "kural\n");
    // Ten registrations so BASE's Tier A total (10) matches the on-disk recount the evolve audit makes.
    writeText(path.join(root, "tests", "a.test.js"), Array.from({ length: 10 }, (_, i) => `test("t${i + 1}", () => {});`).join("\n") + "\n");
    git(["add", "-A"], root); git(["commit", "-qm", "ilk"], root);
    git(["remote", "add", "origin", remote], root); git(["push", "-q", "origin", "main"], root);
    return { root, remote };
}
function candidate(root, name, files) {
    git(["checkout", "-q", "-b", "evrim/" + name], root);
    for (const [f, t] of Object.entries(files)) writeText(path.join(root, f), t);
    git(["add", "-A"], root); git(["commit", "-qm", name], root);
    git(["checkout", "-q", "main"], root);
}
const remoteHead = (remote) => git(["rev-parse", "main"], remote).out;

test("evrim: iyi aday kabul, sürüm +1, CHANGELOG, temel çizgi, push", () => {
    const { root, remote } = pkgRepo();
    candidate(root, "kisa-kural", { "skills/a.md": "kısa kural\n" });
    const r = evolve({ root, branch: "evrim/kisa-kural", why: "kural kısaldı", bench: same });
    ok(r.accepted, r.lines.join("\n"));
    eq(readJson(path.join(root, "package.json")).version, "1.0.1");
    ok(/kisa-kural \(v1\.0\.1\) · kural kısaldı · .* · kabul/.test(readText(path.join(root, "evolution/CHANGELOG.md"))), "changelog");
    eq(readJson(path.join(root, "bench/baseline.json")).version, "1.0.1");
    eq(remoteHead(remote), git(["rev-parse", "main"], root).out, "uzak depo güncel");
});
test("evrim: bench/ değiştiren aday reddedilir (Goodhart), uzak depo değişmez", () => {
    const { root, remote } = pkgRepo();
    const before = remoteHead(remote);
    candidate(root, "hile", { "bench/chaos/x.json": "{}" });
    const r = evolve({ root, branch: "evrim/hile", bench: same });
    ok(!r.accepted && /bench/.test(r.why), r.why);
    ok(readText(path.join(root, "evolution/REJECTED.md")).includes("hile"), "ret kaydı");
    eq(readJson(path.join(root, "package.json")).version, "1.0.0");
    eq(remoteHead(remote), before);
});
test("evrim: kapı kırılırsa ret (senaryo kaybı, test silme)", () => {
    const { root } = pkgRepo();
    candidate(root, "zayif", { "skills/a.md": "x\n" });
    const r = evolve({ root, branch: "evrim/zayif", bench: () => ({ ...same(), B: { passed: 19, total: 20, failed: [{ id: "x", fails: ["y"] }] } }) });
    ok(!r.accepted && /Kat B/.test(r.why), r.why);
    candidate(root, "test-sil", { "skills/a.md": "y\n" });
    const t = evolve({ root, branch: "evrim/test-sil", bench: () => ({ ...same(), A: { ok: true, passed: 8, total: 8 } }) });
    ok(!t.accepted && /test sayısı azaldı/.test(t.why), t.why);
});
test("evrim: gizlilik taraması kişisel yolu ve e-postayı yakalar", () => {
    const { root } = pkgRepo();
    // Leak samples are assembled at run time so this file itself stays clean for the real scan.
    const J = (...p) => p.join("");
    candidate(root, "sizinti", { "skills/b.md": J("bkz C:\\", "Users\\ali\\proje\n") });
    const r = evolve({ root, branch: "evrim/sizinti", bench: same });
    ok(!r.accepted && /gizlilik/.test(r.why), r.why);
    eq(scanText(J("ali", "@", "gmail.com sk-", "0123456789abcdefghijKLMN /ho", "me/veli/x")).map((f) => f.rule), ["anahtar", "e-posta", "kişisel yol"]);
    eq(scanText("noreply@anthropic.com test@example.invalid sk-abcdefghijklmnopqrstuvwxyz %USERPROFILE%\\x C:\\Users\\<ad>\\x"), []);
});
test("evrim: gizlilik taraması ikon dosya adını e-posta sanmaz, Türkçe kullanıcıyı ve UTF-16 metni yakalar", () => {
    const J = (...p) => p.join("");
    eq(scanText("icons/" + J("128x128@", "2x.png")), [], "ikon boyutu sahte pozitifi");
    eq(scanText(J("C:\\", "Users\\gö", "ktürk\\x")).map((f) => f.rule), ["kişisel yol"], "Türkçe kullanıcı adı");
    const dir = tmpDir("utf16");
    fs.writeFileSync(path.join(dir, "s.txt"), Buffer.from("selam " + J("ali@", "gmail.com") + "\n", "utf16le"));
    ok(scanFile(dir, "s.txt").some((f) => f.rule === "e-posta"), "UTF-16LE metindeki e-posta");
    fs.writeFileSync(path.join(dir, "s.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0x02]));
    eq(scanFile(dir, "s.png"), [], "gerçek ikili dosya bayraklanmaz");
});
test("evrim: kirli ağaçta ya da yanlış dal adında çalışmaz; sürüm artırma", () => {
    const { root } = pkgRepo();
    writeText(path.join(root, "kirli.txt"), "x");
    throws(() => evolve({ root, branch: "evrim/x", bench: same }), /temiz değil/, "kirli");
    throws(() => evolve({ root, branch: "ozellik/x", bench: same }), /evrim\/<ad>/, "ad");
    eq([bumpPatch("1.0.9"), bumpPatch("0.1.0")], ["1.0.10", "0.1.1"]);
});
test("evrim: childBench root'un bin/cv.js'ini koşar, adayınkini değil (--root wt ile)", () => {
    const dir = tmpDir("guv-olcum"), root = path.join(dir, "kok"), wt = path.join(dir, "aday-wt");
    writeText(path.join(root, "bin", "cv.js"), 'const i = process.argv.indexOf("--root");\nconsole.log(JSON.stringify({ kaynak: "kok", rootArg: i >= 0 ? process.argv[i + 1] : "" }));\n');
    writeText(path.join(wt, "bin", "cv.js"), 'console.log(JSON.stringify({ kaynak: "aday" }));\n');
    eq(childBench(wt, { root }), { kaynak: "kok", rootArg: wt });
});
test("evrim: kabul commit'i başarısız olursa geri alınır (throw, HEAD ve sürüm değişmez, ağaç temiz)", () => {
    const { root, remote } = pkgRepo();
    candidate(root, "kabul-hatasi", { "skills/a.md": "yeni kural\n" });
    const beforeHead = git(["rev-parse", "main"], root).out;
    // Installed after the candidate exists: the merge commit does not run pre-commit, the acceptance commit does.
    writeText(path.join(root, ".git", "hooks", "pre-commit"), "#!/bin/sh\nexit 1\n");
    throws(() => evolve({ root, branch: "evrim/kabul-hatasi", why: "test", bench: same }), /kabul commit/, "kabul commit");
    eq(git(["rev-parse", "main"], root).out, beforeHead, "main HEAD");
    eq(readJson(path.join(root, "package.json")).version, "1.0.0", "sürüm");
    eq(git(["status", "--porcelain"], root).out, "", "ağaç temiz");
    eq(remoteHead(remote), beforeHead, "uzak depo");
});
test("evrim: sahte Tier A toplamı çapraz denetimde reddedilir (bench JSON'ı yeşil gösterse bile)", () => {
    const { root, remote } = pkgRepo();
    const before = remoteHead(remote);
    candidate(root, "sahte-olcum", { "skills/a.md": "yeni kural\n" });
    const inflated = evolve({ root, branch: "evrim/sahte-olcum", bench: () => ({ ...same(), A: { ok: true, passed: 999, total: 999 } }) });
    ok(!inflated.accepted && /çapraz denetim/.test(inflated.why), inflated.why);
    candidate(root, "eksik-olcum", { "skills/a.md": "yeni kural\n" });
    const shrunk = evolve({ root, branch: "evrim/eksik-olcum", bench: () => ({ ...same(), A: { ok: true, passed: 5, total: 5 } }) });
    ok(!shrunk.accepted && /çapraz denetim/.test(shrunk.why), shrunk.why);
    eq(readJson(path.join(root, "package.json")).version, "1.0.0");
    eq(remoteHead(remote), before);
});
test("evrim: paketin kendisi gizlilik taramasından temiz geçer (yoksa her evrim reddedilir)", () => {
    eq(scan(PKG_ROOT).map((f) => `${f.file}:${f.line} ${f.rule}`), []);
});

// ---------------------------------------------------------------------------
// C12 propose: yapısal evrim önericisi (saf, deterministik, otomatik uygulama yok)
// ---------------------------------------------------------------------------

function proposeFixture() {
    return {
        ledger: [
            { at: "2026-01-01T00:00:00Z", model: "model-a", cost: 2 },
            { at: "2026-01-01T00:01:00Z", model: "model-a", cost: 2 },
            { at: "2026-01-01T00:02:00Z", model: "model-a", cost: 2 },
            { at: "2026-01-01T00:03:00Z", model: "model-b", cost: 2 },
        ],
        measurement: {
            result: {
                A: { ok: true, passed: 10, total: 10 },
                B: { passed: 19, total: 20, failed: [{ id: "s1" }] },
                sizes: { codeLines: 1200, skillLines: 100, templateLines: 100 },
            },
            baseline: {
                A: { ok: true, passed: 10, total: 10 },
                sizes: { codeLines: 1000, skillLines: 100, templateLines: 100 },
            },
        },
        lab: {
            candidates: [
                { id: "a", metrics: { passRate: 0.9, invTokens: 100 } },
                { id: "b", metrics: { passRate: 0.8, invTokens: 200 } },
                { id: "c", metrics: { passRate: 0.4, invTokens: 50 } },
                { id: "d", metrics: { passRate: 0.95 } },
            ],
            objectives: [{ key: "passRate" }, { key: "invTokens", direction: "min" }],
            hardFloor: { passRate: 0.8 },
            traces: [
                { goal: "x", actions: ["Read"], errors: ["patladi"], outcome: "failed" },
                { goal: "y", actions: ["Edit"], errors: ["patladi"] },
                { goal: "z", actions: ["Read"], errors: [] },
            ],
            rounds: [{ round: 1, score: 0.5 }, { round: 2, score: 0.5 }, { round: 3, score: 0.5 }, { round: 4, score: 0.5 }],
            merges: [{ conflicts: [{ component: "x", base: "0", left: "1", right: "2", chosen: "left" }], clean: false }],
            problems: [{ name: "round-9.json", error: "bozuk JSON" }],
        },
    };
}

test("propose: sabit fixture -> beklenen yapısal öneri listesi (metin+kanit+gerekce, deterministik sira)", () => {
    const fixture = proposeFixture();
    const before = JSON.stringify(fixture);
    const report = proposeStructural(fixture);

    eq(report.proposals.map((p) => p.kind), [
        "below-hard-floor", "bench-gate", "merge-conflict",
        "bench-size-growth", "lab-archive-problem", "lab-stagnation",
        "pareto-dominated", "repeated-trace-error", "spend-concentration", "unmeasured-candidate",
    ]);
    eq(report.proposals.map((p) => p.id), report.proposals.map((_, i) => `prop-${String(i + 1).padStart(3, "0")}`));
    eq(report.summary, {
        total: 10, high: 3, medium: 7, low: 0,
        byKind: {
            "below-hard-floor": 1, "bench-gate": 1, "merge-conflict": 1, "bench-size-growth": 1,
            "lab-archive-problem": 1, "lab-stagnation": 1, "pareto-dominated": 1,
            "repeated-trace-error": 1, "spend-concentration": 1, "unmeasured-candidate": 1,
        },
    });
    eq(report.considered, { ledgerRows: 4, ledgerModels: 2, measurement: true, candidates: 4, traceSummaries: 3, rounds: 4, mergeConflicts: 1 });

    const byKind = Object.fromEntries(report.proposals.map((p) => [p.kind, p]));
    eq(byKind["spend-concentration"].evidence, [{ model: "model-a", cost: 6, totalCost: 8, share: 0.75, rows: 3 }]);
    eq(byKind["bench-size-growth"].evidence, [{ key: "codeLines", baseline: 1000, current: 1200, change: 0.2 }]);
    eq(byKind["bench-gate"].evidence, [{ gate: "Kat B: 19/20 senaryo (s1)" }]);
    eq(byKind["pareto-dominated"].evidence, [{ candidate: "b", index: 1, dominatedBy: [0] }]);
    eq(byKind["below-hard-floor"].evidence, [{ candidate: "c" }]);
    eq(byKind["unmeasured-candidate"].evidence, [{ candidate: "d" }]);
    eq(byKind["repeated-trace-error"].evidence, [{ error: "patladi", count: 2, indices: [0, 1] }]);
    eq(byKind["merge-conflict"].evidence, [{ component: "x", chosen: "left" }]);
    eq(byKind["lab-archive-problem"].evidence, [{ file: "round-9.json", error: "bozuk JSON" }]);
    for (const p of report.proposals) {
        ok(p.title && p.proposal && p.rationale && p.evidence.length, `${p.id} metin+kanit+gerekce taşımalı`);
    }

    // Saf ve deterministik: girdi değişmedi, ikinci çağrı ve satır sırasının tersi aynı raporu verir.
    eq(JSON.stringify(fixture), before, "girdi değiştirilmemeli");
    eq(proposeStructural(proposeFixture()), report, "aynı girdi aynı rapor");
    const shuffled = proposeFixture();
    shuffled.ledger.reverse();
    eq(proposeStructural(shuffled), report, "ledger satır sırası öneriyi değiştirmemeli");

    const lines = formatProposals(report);
    ok(lines[0].includes("hiçbiri uygulanmadı"), lines[0]);
    ok(lines.some((l) => l.includes("uygulanmadı: bu çıktı yalnız öneridir")), "format uygulama olmadığını söylemeli");
});

test("propose: hiçbir şeyi otomatik uygulamaz (her öneri ve rapor applied=false)", () => {
    const report = proposeStructural(proposeFixture());
    eq([report.applied, report.autoApply], [false, false]);
    ok(report.proposals.length > 0);
    for (const p of report.proposals) eq([p.applied, p.autoApply], [false, false], p.id);
    ok(/otomatik uygulanmaz/.test(report.note), report.note);
});

test("propose: boş girdi boş liste verir; derin eşitlik içerik temellidir (A5 varsayımı)", () => {
    const empty = proposeStructural();
    eq(empty.proposals, []);
    eq(empty.summary.total, 0);
    eq(empty.considered, { ledgerRows: 0, ledgerModels: 0, measurement: false, candidates: 0, traceSummaries: 0, rounds: 0, mergeConflicts: 0 });
    eq([empty.applied, empty.autoApply], [false, false]);
    ok(structuralEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }), "derin eşit nesneler aynı");
    ok(!structuralEqual([1, 2], "1,2"), "dizi metne zorlanmaz");
    ok(!structuralEqual({ a: 1 }, { a: "1" }), "tip zorlaması yok");
});

test("propose CLI: cv evolve propose diskten okur, --json basar ve hiçbir dosyayı değiştirmez", async () => {
    const root = tmpDir("propose-cli");
    writeText(path.join(root, ".evrim", "state", "spend.jsonl"),
        '{"model":"model-a","cost":2}\n{"model":"model-a","cost":2}\n{"model":"model-a","cost":2}\n{"model":"model-b","cost":2}\n');
    const measurementFile = path.join(root, "olcum.json");
    writeJson(measurementFile, proposeFixture().measurement);
    writeJson(path.join(root, ".evrim", "lab", "round-1.json"), { round: 1, score: 0.5 });

    const snapshot = (dir) => {
        const out = {};
        const walk = (d, rel) => {
            for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
                const r = rel ? `${rel}/${e.name}` : e.name;
                if (e.isDirectory()) walk(path.join(d, e.name), r);
                else out[r] = fs.readFileSync(path.join(d, e.name), "utf8");
            }
        };
        walk(dir, "");
        return out;
    };
    const before = snapshot(root);

    const original = console.log;
    const printed = [];
    console.log = (...a) => printed.push(a.join(" "));
    let code;
    try { code = await evolveCliRun({ _: ["propose"], dir: root, json: true, measurement: measurementFile }); }
    finally { console.log = original; }

    eq(code, 0);
    const report = JSON.parse(printed.join("\n"));
    ok(report.proposals.some((p) => p.kind === "spend-concentration"), "ledger'dan yoğunlaşma önerisi gelmeli");
    ok(report.proposals.some((p) => p.kind === "bench-gate"), "ölçümden kapı önerisi gelmeli");
    eq([report.applied, report.autoApply], [false, false]);
    eq(snapshot(root), before, "propose hiçbir dosyayı oluşturmamalı/değiştirmemeli (otomatik uygulama yok)");
});

test("evrim: bumpMajor minor/patch sıfırlar; bumpPatch davranışı birebir aynı", () => {
    eq([bumpMajor("1.0.40"), bumpMajor("1.9.9"), bumpMajor("2.3.4"), bumpMajor("0.1.0")], ["2.0.0", "2.0.0", "3.0.0", "1.0.0"]);
    eq([bumpPatch("1.0.40"), bumpPatch("1.0.9"), bumpPatch("0.1.0")], ["1.0.41", "1.0.10", "0.1.1"], "varsayılan patch korunur");
});
test("evrim: major yolu tüm sürüm alanlarını senkronlar (sahte 1.0.40 deposu; gerçek package.json'a dokunmaz), ret ve --auto sürümü artırmaz", () => {
    const realBefore = readJson(path.join(PKG_ROOT, "package.json")).version;
    const dir = tmpDir("evrim-major"), root = path.join(dir, "paket"), remote = path.join(dir, "uzak.git");
    git(["init", "-q", "--bare", remote], dir);
    git(["init", "-q", "-b", "main", root], dir);
    for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], root);
    writeJson(path.join(root, "package.json"), { name: "p", version: "1.0.40" });
    writeJson(path.join(root, "bench/baseline.json"), { ...structuredClone(BASE), version: "1.0.40" });
    writeText(path.join(root, "evolution/CHANGELOG.md"), "# Evrim günlüğü\n\n");
    writeText(path.join(root, "skills/a.md"), "kural\n");
    writeText(path.join(root, "bin/claudevrim.js"), 'const BUNDLE_VERSION = "1.0.40";\n');
    // Ten registrations so BASE's Tier A total (10) matches the on-disk recount the evolve audit makes.
    writeText(path.join(root, "tests", "a.test.js"), Array.from({ length: 10 }, (_, i) => `test("t${i + 1}", () => {});`).join("\n") + "\n");
    git(["add", "-A"], root); git(["commit", "-qm", "ilk"], root);
    git(["remote", "add", "origin", remote], root); git(["push", "-q", "origin", "main"], root);
    const ver = () => readJson(path.join(root, "package.json")).version;
    const baseVer = () => readJson(path.join(root, "bench/baseline.json")).version;
    const bundle = () => /const BUNDLE_VERSION = "([^"]*)";/.exec(readText(path.join(root, "bin/claudevrim.js")))[1];
    // Varsayılan yol hâlâ patch: 1.0.40 -> 1.0.41, alanlar senkron.
    candidate(root, "patch-adim", { "skills/a.md": "adim1\n" });
    const r1 = evolve({ root, branch: "evrim/patch-adim", why: "patch adımı", bench: same });
    ok(r1.accepted, r1.lines.join("\n"));
    eq([ver(), baseVer(), bundle(), r1.version], ["1.0.41", "1.0.41", "1.0.41", "1.0.41"], "patch senkronu");
    // Kapı kıran major aday reddedilir; sürüm alanları kıpırdamaz.
    candidate(root, "major-ret", { "skills/a.md": "x\n" });
    const rj = evolve({ root, branch: "evrim/major-ret", major: true, bench: () => ({ ...same(), A: { ok: true, passed: 8, total: 8 } }) });
    ok(!rj.accepted && /test sayısı azaldı/.test(rj.why), rj.why);
    eq([ver(), baseVer(), bundle()], ["1.0.41", "1.0.41", "1.0.41"], "rette major artmaz");
    // --auto ile major birlikte kullanılamaz (sahip kararı); hiçbir şey değişmez.
    candidate(root, "major-auto", { "skills/a.md": "y\n" });
    throws(() => evolve({ root, branch: "evrim/major-auto", major: true, auto: true, bench: same }), /--auto/, "auto+major");
    eq([ver(), baseVer(), bundle()], ["1.0.41", "1.0.41", "1.0.41"], "auto+major'da sürüm değişmez");
    // Kabul edilen major: 1.0.41 -> 2.0.0; package.json + BUNDLE_VERSION + baseline + CHANGELOG senkron, push'lu.
    candidate(root, "major-adim", { "skills/a.md": "z\n" });
    const r2 = evolve({ root, branch: "evrim/major-adim", why: "major adımı", major: true, bench: same });
    ok(r2.accepted, r2.lines.join("\n"));
    eq([ver(), baseVer(), bundle(), r2.version], ["2.0.0", "2.0.0", "2.0.0", "2.0.0"], "major senkronu");
    ok(/major-adim \(v2\.0\.0\) · major adımı · .* · kabul/.test(readText(path.join(root, "evolution/CHANGELOG.md"))), "changelog major satırı");
    eq(remoteHead(remote), git(["rev-parse", "main"], root).out, "uzak depo güncel");
    // Gerçek paketin sürümü bu testten etkilenmez.
    eq(readJson(path.join(PKG_ROOT, "package.json")).version, realBefore, "gerçek package.json dokunulmadı");
});
