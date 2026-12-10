// Lossless update of a real v1.0.24-shaped project (owner decision #21): tests/fixtures/v1.0.24-proje is a
// project as that version left it (owner's own values, memory, metrics, a task, an old skill copy, a skill of
// the owner's own, no Codex/Antigravity copies yet). No network, no model.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq, ok, test, throws, tmpDir } from "./harness.js";
import { git, readJson, readText, writeText } from "../core/lib/util.js";
import { VERSION, loadConfig, validate } from "../core/lib/config.js";
import { applyPlan, fillMissing, listBackups, migrate, planUpdate, rollback, upgradeDoc } from "../core/cli/migrate.js";
import { main as cliMain } from "../bin/cv.js";

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "v1.0.24-proje");

function copyDir(src, dst) {
    fs.mkdirSync(dst, { recursive: true });
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
        const s = path.join(src, e.name), d = path.join(dst, e.name);
        if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
    }
}
function snapshot(root) {
    const out = {};
    const walk = (dir, rel) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const r = rel ? rel + "/" + e.name : e.name;
            if (r === ".git" || r === ".evrim/backups") continue;
            if (e.isDirectory()) walk(path.join(dir, e.name), r); else out[r] = fs.readFileSync(path.join(dir, e.name)).toString("base64");
        }
    };
    walk(root, "");
    return out;
}
function oldProject(label) {
    const root = tmpDir(label);
    copyDir(FIXTURE, root);
    git(["init", "-q", "-b", "main"], root);
    git(["config", "user.email", "t@example.com"], root);
    git(["config", "user.name", "t"], root);
    git(["add", "-A"], root);
    git(["commit", "-qm", "v1.0.24 project"], root);
    return root;
}
const OWNER_DATA = [".evrim/otonom/DERSLER.md", ".evrim/otonom/GUNLUK.md", ".evrim/metrics.jsonl", "docs/tasks/T-001.md", ".claude/skills/benim-becerim/SKILL.md"];

test("migrate: v1.0.24 projesi veri kaybı olmadan güncellenir, config onarılır, --rollback eski hâli birebir geri getirir", async () => {
    const root = oldProject("mig-124");
    const before = snapshot(root);

    // Preview: nothing written; config repair, new platform copies, owner data listed as kept.
    const p = planUpdate(root);
    eq([p.blocked, p.from, p.to], [null, "1.0.24", VERSION]);
    eq(snapshot(root), before, "önizleme hiçbir şey yazmamalı");
    const cfgItem = p.items.find((i) => i.rel === ".evrim/config.json");
    ok(cfgItem && cfgItem.kind === "onarım", "config onarım olarak planlanmalı");
    for (const k of ["projectMode", "licensePolicy", "finalForm", "autonomy.office"]) ok(cfgItem.added.includes(k), `eksik ayar eklenmeli: ${k}`);
    eq(cfgItem.repaired.map((r) => r.id), ["forbidden-platform-dirs", "forbidden-scripts-lesson-30"]);
    for (const base of [".claude/skills", ".codex/skills", ".agent/skills"]) ok(p.items.some((i) => i.rel === `${base}/otonom/SKILL.md`), `${base} becerileri planlanmalı`);
    ok(p.items.some((i) => i.rel === ".agent/workflows/loop.md"), "Antigravity loop iş akışı planlanmalı");
    ok(p.kept.includes(".evrim/otonom/") && p.kept.includes("docs/") && p.kept.some((k) => k.includes("benim-becerim")), "sahibin verileri korunanlarda görünmeli");
    ok(!p.items.some((i) => OWNER_DATA.includes(i.rel) || i.rel.includes("benim-becerim")), "sahibin verisi planda olmamalı");

    // Apply.
    const res = migrate(root, p);
    for (const rel of OWNER_DATA) eq(fs.readFileSync(path.join(root, rel)).toString("base64"), before[rel], `korunmalı: ${rel}`);
    eq(readText(path.join(root, ".evrim/version")).trim(), VERSION);
    const own = readJson(path.join(root, ".evrim/config.json"), null);
    eq([own.project, own.kurulum, own.autonomy.gates.fiveHourExit, own.delegate.dailyBudget, own.delegate.providers.deepseek.model, own.build],
        ["ornek-notlar", "tamam", 88, 2.5, "deepseek-flash", ["cargo", "build"]], "sahibin değerleri aynen kalmalı (model adı dahil, E1)");
    ok(own.forbiddenWrite.includes("^gizli-veri/") && own.forbiddenWrite.includes("^\\.codex/") && own.forbiddenWrite.includes("^\\.agent/") && own.forbiddenWrite.includes("^scripts/"), "yasak liste yalnız büyümeli");
    eq([own.projectMode, own.licensePolicy, own.autonomy.office.maxLanes], ["greenfield", "auto", 4], "yeni bloklar varsayılanlarıyla");
    eq(validate(loadConfig(root)).errors, [], "göç sonrası config geçerli");
    ok(fs.existsSync(path.join(root, ".codex/skills/durum/SKILL.md")) && fs.existsSync(path.join(root, ".agent/workflows/loop.md")), "tüm platform becerileri yazılmalı");
    ok(readText(path.join(root, ".claude/skills/durum/SKILL.md")).includes(`claudevolution ${VERSION}`), "eski beceri kopyası yenilenmeli");
    ok(fs.existsSync(path.join(res.backup.dir, "files/.evrim/config.json")) && fs.existsSync(path.join(res.backup.dir, "manifest.json")), "yedek ve manifest");
    ok(res.backup.id.startsWith(`pre-1.0.24-to-${VERSION}-`), "yedek adı pre-<eski>-to-<yeni>-<zaman>");

    // Idempotent: a second look finds nothing to do.
    eq(planUpdate(root).items, [], "ikinci güncelleme boş olmalı");

    // Rollback: every byte as before, files the update created removed.
    const rb = rollback(root);
    eq(snapshot(root), before, "geri alma eski hâli birebir getirmeli");
    ok(rb.removed.includes(".codex/skills/durum/SKILL.md"), "güncellemenin eklediği dosya kaldırılmalı");
    ok(listBackups(root)[0].manifest.rolledBackAt, "yedek geri alındı olarak işaretlenmeli");
    throws(() => rollback(root), /geri alınacak yedek yok/, "aynı yedek iki kez geri alınmaz");
});

test("migrate: kök dışı yol içeren sahte manifest rollback'te ne yazar ne siler; bozuk manifest listeyi düşürmez", async () => {
    const root = oldProject("mig-disari");
    // Sentinel outside the project (a sibling temp folder, joined at runtime: no literal personal path).
    const outside = tmpDir("mig-disari-disi");
    const sentinel = path.join(outside, "sentinel.txt");
    writeText(sentinel, "nöbetçi\n");
    // A file the fake "update" supposedly created inside the project: if rollback touched files in
    // manifest order before validating, this legit first entry would be deleted before the evil one.
    const gelen = path.join(root, "guncellemeyle-gelen.txt");
    writeText(gelen, "yeni\n");

    const backupDir = path.join(root, ".evrim/backups/sahte-yedek");
    writeText(path.join(backupDir, "manifest.json"), JSON.stringify({
        from: "1.0.24", to: VERSION, at: "2026-01-01T00:00:00.000Z",
        files: [
            { rel: "guncellemeyle-gelen.txt", existed: false },
            { rel: path.relative(root, sentinel).replace(/\\/g, "/"), existed: false }
        ]
    }, null, 2) + "\n");
    // A corrupt manifest beside it: listing (and rollback) must skip it, not die with it.
    writeText(path.join(root, ".evrim/backups/bozuk-yedek/manifest.json"), "{ bozuk");

    const ids = listBackups(root).map((b) => b.id);
    ok(ids.includes("sahte-yedek") && !ids.includes("bozuk-yedek"), "bozuk manifest atlanmalı, sağlamı kalmalı");
    throws(() => rollback(root, "sahte-yedek"), /yedek manifesti kök dışında yol içeriyor/);
    eq(readText(sentinel), "nöbetçi\n", "kök dışındaki nöbetçi silinmemeli");
    ok(fs.existsSync(gelen), "doğrulama bitmeden hiçbir dosya silinmemeli");
    ok(!readJson(path.join(backupDir, "manifest.json"), {}).rolledBackAt, "başarısız rollback yedeği işaretlememeli");
});

test("migrate: bozuk ya da daha yeni şemalı config'e dokunulmaz; yarıda kalan yazma geri döner", async () => {
    const root = oldProject("mig-guard");
    const cfgPath = path.join(root, ".evrim/config.json");
    const good = readText(cfgPath);

    writeText(cfgPath, good.slice(0, 200));
    const broken = planUpdate(root);
    ok(broken.blocked && /bozuk JSON/.test(broken.blocked), "bozuk config planı durdurmalı");
    throws(() => migrate(root, broken), /bozuk JSON/);
    eq(readText(cfgPath), good.slice(0, 200), "bozuk dosya varsayılanlarla ezilmemeli");

    writeText(cfgPath, good.replace('"schema": 1', '"schema": 9'));
    ok(/daha yeni|en yeni/.test(planUpdate(root).blocked || ""), "yeni şema reddedilmeli");
    writeText(cfgPath, good);

    // A write that fails half way puts back what it wrote.
    const p = planUpdate(root);
    const before = snapshot(root);
    let n = 0;
    throws(() => applyPlan(root, p, { write: (file, text) => { if (++n === 3) throw new Error("disk dolu"); writeText(file, text); } }), /eski hâline döndü/);
    eq(snapshot(root), before, "başarısız uygulama hiçbir iz bırakmamalı");

    // A file changed after the plan: nothing written.
    writeText(path.join(root, ".claude/skills/durum/SKILL.md"), "sahip değiştirdi\n");
    throws(() => applyPlan(root, p), /plan yapıldıktan sonra değişti/);

    // Versioned steps (H1): in order, from the document's version; out of range refused.
    const seen = [];
    eq(upgradeDoc({}, 1, 1, [() => seen.push("a"), () => seen.push("b")]), 3);
    eq(seen, ["a", "b"]);
    throws(() => upgradeDoc({}, 0, 1, []), /eski/);
    // fillMissing never changes the owner's values; comments travel only with new keys.
    const own = { a: 1, o: { x: 2 } };
    eq(fillMissing(own, { a: 9, b: 2, _comment_b: "c", o: { x: 0, y: 3 } }), ["b", "o.y"]);
    eq(own, { a: 1, o: { x: 2, y: 3 }, _comment_b: "c", b: 2 });
});

test("migrate: cv update önizler, --apply yedekleyip uygular, --rollback geri alır (CLI)", async () => {
    const root = oldProject("mig-cli");
    const logs = [], orig = console.log;
    console.log = (...a) => logs.push(a.join(" "));
    let c1, c2, c3;
    try {
        c1 = await cliMain(["update", "--dir", root]);
        c2 = await cliMain(["update", "--apply", "--dir", root]);
        c3 = await cliMain(["update", "--rollback", "--dir", root]);
    } finally { console.log = orig; }
    const out = logs.join("\n");
    eq([c1, c2, c3], [0, 0, 0]);
    ok(/Verileriniz silinmez/.test(out) && /onarım\s+\.evrim\/config\.json/.test(out) && /Dokunulmayacak/.test(out), "önizleme sade ve açık olmalı");
    ok(/Yedek: \.evrim\/backups\/pre-1\.0\.24-to-/.test(out) && /Geri alındı/.test(out), "uygulama yedeği ve geri alma bildirilmeli");
    eq(readText(path.join(root, ".evrim/version")).trim(), "1.0.24");
    ok(readText(path.join(root, ".gitignore"), "").includes(".evrim/backups/"), "yedek klasörü git dışı");
});

// E7 schema-v2 skeleton (plan §2 D6 / §3 E7): real steps are deliberately absent today — the list is
// empty, the latest known schema is still 1, and a config without the field is understood as that
// default. Appended at the end (coordinator merges with D10); new symbols via dynamic import so the
// import block at the top stays untouched.
test("E7 şema iskeleti: migrate ve config aynı boş listeyi paylaşır; eksik sürüm varsayılanı anlaşılır, eski config aynen yüklenir", async () => {
    const cfg = await import("../core/lib/config.js");
    const mig = await import("../core/cli/migrate.js");
    // Single source: migrate re-exports config's definitions, it does not keep its own copy.
    ok(mig.SCHEMA_STEPS === cfg.SCHEMA_STEPS && mig.upgradeDoc === cfg.upgradeDoc && mig.FIRST_SCHEMA === cfg.FIRST_SCHEMA, "SCHEMA_STEPS/upgradeDoc tek kaynaktan (config.js) gelmeli");
    eq(cfg.SCHEMA_STEPS, [], "adım listesi bugün bilerek boş: gerçek şema değişikliği yok");
    eq([cfg.FIRST_SCHEMA, cfg.DEFAULT_SCHEMA, cfg.LATEST_SCHEMA], [1, 1, 1], "ilk = varsayılan = en yeni şema (boş liste)");
    // Missing/null field is understood as the default; a present value is kept as written.
    eq([cfg.schemaVersion({}), cfg.schemaVersion({ schema: undefined }), cfg.schemaVersion({ schema: null }), cfg.schemaVersion({ schema: 1 }), cfg.schemaVersion(null)], [1, 1, 1, 1, 1]);
    eq(cfg.schemaVersion({ schema: 9 }), 9, "var olan değer ezilmemeli (validate yargılar)");
    // Empty step run changes nothing; out-of-range versions are still refused, non-integers unreadable.
    const doc = { a: 1 };
    eq(cfg.upgradeDoc(doc, undefined), 1, "eksik sürüm varsayılanla koşar");
    eq(doc, { a: 1 }, "boş adımda belge değişmemeli");
    throws(() => cfg.upgradeDoc({}, 9), /daha yeni|en yeni/, "bilinmeyeni yeni şema reddedilmeli");
    throws(() => cfg.upgradeDoc({}, 0), /eski/, "en eskiden eski şema reddedilmeli");
    throws(() => cfg.upgradeDoc({}, "1"), /okunamadı/, "tamsayı olmayan sürüm okunamadı sayılmalı");

    // An old (v1.0.24-shaped) config with the field removed loads unchanged apart from the in-memory
    // default, and loadConfig never writes the file.
    const root = oldProject("mig-e7-eski");
    const cfgPath = path.join(root, ".evrim/config.json");
    const own = JSON.parse(readText(cfgPath));
    delete own.schema;
    const stripped = JSON.stringify(own, null, 2) + "\n";
    writeText(cfgPath, stripped);
    const loaded = cfg.loadConfig(root);
    eq([loaded.schema, loaded.project, loaded.kurulum, loaded.autonomy.gates.fiveHourExit, loaded.delegate.providers.deepseek.model],
        [1, "ornek-notlar", "tamam", 88, "deepseek-flash"], "eski config sahibin değerleriyle aynen yüklenmeli, sürüm varsayılanı anlaşılmalı");
    eq(readText(cfgPath), stripped, "yükleme dosyaya dokunmamalı");
    ok(!cfg.validate(loaded).errors.some((e) => /^schema/.test(e)), "eksik sürümlü eski config şema hatası vermemeli");
    const noField = { ...loaded }; delete noField.schema;
    ok(!cfg.validate(noField).errors.some((e) => /^schema/.test(e)), "validate de eksik alanı varsayılan saymalı");
    ok(cfg.validate({ ...loaded, schema: 9 }).errors.some((e) => /^schema 1 olmalı$/.test(e)), "yeni şema validate'te hâlâ hata olmalı");
});

test("E7 şema iskeleti: sürüm alanı eksik ya da güncel config'de migrate adımı no-op'tur (dosya birebir aynı kalır)", async () => {
    const cfg = await import("../core/lib/config.js");
    const mig = await import("../core/cli/migrate.js");
    // A current-shaped config (template defaults) with and without the schema field: planConfig must
    // produce no item and leave the bytes alone — the empty step list is a proven no-op, not a rewrite.
    for (const withField of [false, true]) {
        const root = tmpDir(withField ? "mig-e7-guncel" : "mig-e7-eksiksema");
        const own = cfg.defaults();
        if (!withField) delete own.schema;
        const text = JSON.stringify(own, null, 2) + "\n";
        writeText(path.join(root, ".evrim/config.json"), text);
        const p = mig.planConfig(root);
        eq(p.blocked, undefined, "geçerli config planı durdurmamalı");
        eq(p.item, null, withField ? "güncel config'de yazılacak adım olmamalı" : "yalnız sürüm alanı eksik diye dosya yeniden yazılmamalı");
        eq(readText(path.join(root, ".evrim/config.json")), text, "no-op: config birebir aynı kalmalı");
        eq(cfg.validate(cfg.loadConfig(root)).errors, [], "no-op sonrası config geçerli");
    }
    // The no-op must not become a loophole: an unknown newer schema still blocks the plan untouched.
    const root = tmpDir("mig-e7-yeni");
    const own = cfg.defaults(); own.schema = 9;
    const text = JSON.stringify(own, null, 2) + "\n";
    writeText(path.join(root, ".evrim/config.json"), text);
    ok(/daha yeni|en yeni/.test(mig.planConfig(root).blocked || ""), "yeni şema planı durdurmalı");
    eq(readText(path.join(root, ".evrim/config.json")), text, "engellenen plan dosyaya dokunmamalı");
});
