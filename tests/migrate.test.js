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

// ---- D10: gerçek guncelle uyumluluk kaniti (MOTOR_V2_PLAN §2 D7, §3 D10, §4 madde 2).
// The blocks above drive migrate() and only skim the CLI. These build an old-shaped project inside the
// test (version 1.0.20, a small owner config, owner data, an old skill copy, no Codex/Antigravity copies)
// and run the real `cv update` path end to end: preview writes nothing, --apply keeps every owner byte
// and value while adding skills/commands/config keys, --rollback restores the backed-up files.
const D10_OWNER = [".evrim/otonom/DERSLER.md", ".evrim/otonom/GUNLUK.md", ".evrim/metrics.jsonl",
    "docs/tasks/T-999.md", "docs/benim-notum.md", "AGENTS.md", ".claude/skills/benim-becerim/SKILL.md"];

function d10Project(label) {
    const root = tmpDir(label);
    const put = (rel, text) => writeText(path.join(root, rel), text);
    put(".evrim/version", "1.0.20\n");
    put(".evrim/config.json", JSON.stringify({
        schema: 1, project: "eski-fixture", lang: "tr", baseBranch: "main", kurulum: "tamam",
        build: ["eski", "derle"], test: null, buildMinutes: 9, testMinutes: 11,
        codePaths: ["src/"],
        forbiddenWrite: ["^\\.git(/|$)", "^\\.evrim/", "^\\.claude/", "^gizli-veri/"],
        delegate: { dailyBudget: 7.25, providers: { deepseek: { model: "eski-model-adi" } } },
        autonomy: { gates: { fiveHourNoNewStep: 70, fiveHourExit: 77 } }
    }, null, 2) + "\n");
    put(".evrim/otonom/DERSLER.md", "# Dersler\n\n- Kaydetmeden önce yedek al: eski ders satırı.\n");
    put(".evrim/otonom/GUNLUK.md", "# Günlük\n\neski gün kaydı\n");
    put(".evrim/metrics.jsonl", "{\"tur\":1,\"eski\":true}\n");
    put("docs/tasks/T-999.md", "# T-999 eski tarif\n");
    put("docs/benim-notum.md", "sahibinin notu\n");
    put("AGENTS.md", "# Eski proje\nsahibinin agents metni\n");
    put(".claude/skills/benim-becerim/SKILL.md", "---\nname: benim-becerim\n---\n# Benim becerim\n");
    put(".claude/skills/durum/SKILL.md", "---\nname: durum\ndescription: eski\n---\n# Durum (eski)\n\n<!-- claudevolution 1.0.20 -->\n");
    put(".gitignore", "node_modules/\n");
    git(["init", "-q", "-b", "main"], root);
    git(["config", "user.email", "t@example.com"], root);
    git(["config", "user.name", "t"], root);
    git(["add", "-A"], root);
    git(["commit", "-qm", "1.0.20 project"], root);
    return root;
}

async function d10Cli(args) {
    const logs = [], errs = [], origLog = console.log, origErr = console.error;
    console.log = (...a) => logs.push(a.join(" "));
    console.error = (...a) => errs.push(a.join(" "));
    let code;
    try { code = await cliMain(args); } finally { console.log = origLog; console.error = origErr; }
    return { code, out: logs.join("\n"), err: errs.join("\n") };
}

const d10Get = (o, p) => p.split(".").reduce((a, k) => (a == null ? undefined : a[k]), o);

test("migrate(D10): eski fixture'da gerçek cv update --apply veri/ayarı korur, yeni beceri/komut/anahtar ekler, --rollback geri getirir", async () => {
    const root = d10Project("d10-eski");
    const before = snapshot(root);
    const plan = planUpdate(root);
    eq([plan.blocked, plan.from, plan.to], [null, "1.0.20", VERSION]);
    const cfgItem = plan.items.find((i) => i.rel === ".evrim/config.json");
    ok(cfgItem && cfgItem.kind === "onarım", "eski config onarım olarak planlanmalı");
    for (const k of ["projectMode", "licensePolicy", "finalForm", "delegate.contextBudget", "autonomy.office"])
        ok(cfgItem.added.includes(k), `yeni ayar eklenmeli: ${k}`);
    eq(cfgItem.repaired.map((r) => r.id), ["forbidden-platform-dirs", "forbidden-scripts-lesson-30"]);
    ok(!plan.items.some((i) => D10_OWNER.includes(i.rel)), "sahibin verisi planda olmamalı");
    ok(plan.kept.includes("docs/") && plan.kept.some((k) => k.includes("benim-becerim")), "sahibin verileri korunanlarda görünmeli");

    // Preview through the real CLI: exit 0, and not one byte written.
    const preview = await d10Cli(["update", "--dir", root]);
    eq(preview.code, 0);
    ok(/Proje sürümü 1\.0\.20/.test(preview.out) && /Verileriniz silinmez/.test(preview.out), "önizleme sürüm ve korumayı söylemeli");
    ok(/\+ yeni ayar: projectMode/.test(preview.out), "önizleme yeni anahtarları listelemeli");
    eq(snapshot(root), before, "önizleme hiçbir şey yazmamalı");

    // Apply through the real CLI (backup -> migrate -> shims/gitignore/evrensel).
    const applied = await d10Cli(["update", "--apply", "--dir", root]);
    eq(applied.code, 0, applied.err);
    ok(/Uygulandı: \d+ dosya/.test(applied.out) && /Yedek: \.evrim\/backups\/pre-1\.0\.20-to-/.test(applied.out) && /config geçerli/.test(applied.out), "uygulama yedeği ve denetimi bildirmeli");
    eq(readText(path.join(root, ".evrim/version")).trim(), VERSION);

    // Owner data: byte for byte untouched.
    const afterApply = snapshot(root);
    for (const rel of D10_OWNER) eq(afterApply[rel], before[rel], `korunmalı: ${rel}`);
    // Only package-owned files changed (.gitignore gains the CLI's own ignore lines); nothing was removed.
    eq(Object.keys(afterApply).filter((k) => k in before && afterApply[k] !== before[k]).sort(),
        [".claude/skills/durum/SKILL.md", ".evrim/config.json", ".evrim/version", ".gitignore"],
        "değişenler yalnız paket dosyaları olmalı");
    eq(Object.keys(before).filter((k) => !(k in afterApply)), [], "hiçbir dosya silinmemeli");

    // Owner settings survive; every planned new key arrives with its default.
    const own = readJson(path.join(root, ".evrim/config.json"));
    eq([own.project, own.kurulum, own.build, own.delegate.dailyBudget, own.delegate.providers.deepseek.model,
        own.autonomy.gates.fiveHourExit, own.autonomy.gates.fiveHourNoNewStep, own.codePaths],
        ["eski-fixture", "tamam", ["eski", "derle"], 7.25, "eski-model-adi", 77, 70, ["src/"]],
        "sahibin değerleri aynen kalmalı (model adı dahil)");
    for (const k of cfgItem.added) ok(d10Get(own, k) !== undefined, `eklenen anahtar config'te olmalı: ${k}`);
    eq([own.projectMode, own.licensePolicy, own.autonomy.office.maxLanes], ["greenfield", "auto", 4], "yeni bloklar varsayılanlarıyla");
    for (const r of ["^\\.git(/|$)", "^\\.evrim/", "^\\.claude/", "^gizli-veri/"]) ok(own.forbiddenWrite.includes(r), `yasak liste daralmamalı: ${r}`);
    for (const r of ["^\\.codex/", "^\\.agent/", "^scripts/"]) ok(own.forbiddenWrite.includes(r), `yasak liste büyümeli: ${r}`);
    eq(validate(loadConfig(root)).errors, [], "göç sonrası config geçerli");

    // New skills on every platform (old copy refreshed, owner skill kept), loop workflow, knowledge copy.
    for (const base of [".claude/skills", ".codex/skills", ".agent/skills"]) {
        for (const skill of ["durum", "otonom", "cv-init"]) {
            const rel = `${base}/${skill}/SKILL.md`;
            ok(fs.existsSync(path.join(root, rel)), `beceri yazılmalı: ${rel}`);
            ok(readText(path.join(root, rel)).includes(`claudevolution ${VERSION}`), `beceri güncel sürümle damgalı: ${rel}`);
        }
    }
    ok(!readText(path.join(root, ".claude/skills/durum/SKILL.md")).includes("<!-- claudevolution 1.0.20 -->"), "eski beceri kopyası yenilenmeli");
    ok(fs.existsSync(path.join(root, ".agent/workflows/loop.md")), "Antigravity loop iş akışı eklenmeli");
    ok(readText(path.join(root, ".evrim/knowledge.jsonl")).includes("Kaydetmeden önce yedek al: eski ders satırı"),
        "DERSLER satırı bilgi deposuna kopyalanmalı (dosyanın kendisi yukarıda korundu)");

    // The commands themselves: the CLI writes the project shims and the universal lessons file.
    ok(readText(path.join(root, ".evrim/cv.cmd"), "").includes("cv.js"), ".evrim/cv.cmd başlatıcısı yazılmalı");
    ok(fs.existsSync(path.join(root, ".evrim/cv")) && fs.existsSync(path.join(root, ".evrim/local.json")), "shim ve local.json yazılmalı");
    ok(readText(path.join(root, ".evrim/evrensel.md"), "").includes("# Evrensel dersler"), "evrensel dersler yenilenmeli");
    ok(readText(path.join(root, ".gitignore"), "").includes(".evrim/backups/"), "yedek klasörü gitignore'a girmeli");

    // Backup: one, from the old version, holding the pre-update config bytes.
    const backups = listBackups(root);
    eq(backups.length, 1);
    eq([backups[0].manifest.from, backups[0].manifest.to], ["1.0.20", VERSION]);
    eq(readText(path.join(backups[0].dir, "files/.evrim/config.json")),
        Buffer.from(before[".evrim/config.json"], "base64").toString("utf8"), "yedekte eski config birebir olmalı");

    // Idempotent: the plan is empty and a second --apply says so, without a new backup.
    eq(planUpdate(root).items, [], "ikinci güncelleme boş olmalı");
    const again = await d10Cli(["update", "--apply", "--dir", root]);
    eq(again.code, 0, again.err);
    ok(/Güncel/.test(again.out), "güncel projede ikinci --apply boş geçmeli");
    eq(listBackups(root).length, 1, "ikinci --apply yeni yedek açmamalı");

    // Rollback through the real CLI: every backed-up file returns byte for byte, every file the
    // update created (plan scope) is removed. The CLI's own machine files live outside the backup
    // manifest by construction: the gitignored shims/local.json/evrensel.md stay, and .gitignore
    // keeps the lines --apply added (asserted exactly below; see the D10 report).
    const rolled = await d10Cli(["update", "--rollback", "--dir", root]);
    eq(rolled.code, 0, rolled.err);
    ok(/Geri alındı/.test(rolled.out) && /Sürüm: 1\.0\.20/.test(rolled.out), "geri alma eski sürümü bildirmeli");
    const afterRollback = snapshot(root);
    eq(readText(path.join(root, ".evrim/version")).trim(), "1.0.20");
    for (const rel of Object.keys(before)) {
        if (rel === ".gitignore") continue; // CLI ignore lines are outside the backup manifest (below).
        eq(afterRollback[rel], before[rel], `geri alma birebir getirmeli: ${rel}`);
    }
    eq(Object.keys(before).filter((k) => !(k in afterRollback)), [], "geri alma hiçbir eski dosyayı kaybetmemeli");
    eq(Object.keys(afterRollback).filter((k) => !(k in before)).sort(),
        [".evrim/cv", ".evrim/cv.cmd", ".evrim/evrensel.md", ".evrim/local.json"],
        "geri alma sonrası kalanlar yalnız CLI'ın makineye özgü dosyaları olmalı");
    eq(Object.keys(before).filter((k) => k in afterRollback && afterRollback[k] !== before[k]), [".gitignore"],
        "geri alma sonrası değişen tek eski dosya .gitignore olmalı");
    ok(readText(path.join(root, ".gitignore")).includes("node_modules/") &&
        readText(path.join(root, ".gitignore")).includes(".evrim/backups/"), ".gitignore eski satırı ve yeni satırları taşımalı");
    for (const rel of [".codex/skills/durum/SKILL.md", ".agent/skills/otonom/SKILL.md", ".agent/workflows/loop.md",
        ".evrim/README.md", ".evrim/knowledge.jsonl", ".claude/settings.json"])
        ok(!fs.existsSync(path.join(root, rel)), `güncellemenin eklediği kaldırılmalı: ${rel}`);
    ok(listBackups(root)[0].manifest.rolledBackAt, "yedek geri alındı olarak işaretlenmeli");
});

test("migrate(D10): bozuk ya da daha yeni şemalı config gerçek cv update'i durdurur, hiçbir şey yazılmaz", async () => {
    const brokenRoot = d10Project("d10-bozuk");
    const cfgPath = path.join(brokenRoot, ".evrim/config.json");
    writeText(cfgPath, readText(cfgPath).slice(0, 120));
    const brokenSnap = snapshot(brokenRoot);
    const preview = await d10Cli(["update", "--dir", brokenRoot]);
    eq(preview.code, 1, "bozuk config önizlemede de 1 dönmeli");
    ok(/bozuk JSON/.test(preview.out), "önizleme bozukluğu söylemeli");
    const applied = await d10Cli(["update", "--apply", "--dir", brokenRoot]);
    eq(applied.code, 1, "bozuk config --apply'de 1 dönmeli");
    eq(snapshot(brokenRoot), brokenSnap, "bozuk config'li projede hiçbir şey yazılmamalı");
    eq(listBackups(brokenRoot), [], "bozuk config için yedek açılmamalı");

    const newerRoot = d10Project("d10-yenisema");
    const newerPath = path.join(newerRoot, ".evrim/config.json");
    writeText(newerPath, readText(newerPath).replace('"schema": 1', '"schema": 9'));
    const newerSnap = snapshot(newerRoot);
    const newer = await d10Cli(["update", "--apply", "--dir", newerRoot]);
    eq(newer.code, 1, "daha yeni şema --apply'de 1 dönmeli");
    ok(/en yeni|paketi güncelleyin/.test(newer.out + newer.err), "daha yeni şema açıkça reddedilmeli");
    eq(snapshot(newerRoot), newerSnap, "daha yeni şemalı projede hiçbir şey yazılmamalı");
});

test("migrate(D10): beceri kopyasında commit edilmemiş değişiklik varken gerçek cv update --apply durur", async () => {
    const root = d10Project("d10-kirli");
    writeText(path.join(root, ".claude/skills/durum/SKILL.md"), "sahibin yerel beceri değişikliği\n");
    const dirtySnap = snapshot(root);
    const applied = await d10Cli(["update", "--apply", "--dir", root]);
    eq(applied.code, 1, "kirli beceri kopyası --apply'i 1 ile durdurmalı");
    ok(/commit edilmemiş/.test(applied.err + applied.out), "durma nedeni açıkça söylenmeli");
    eq(snapshot(root), dirtySnap, "kirli kopya varken hiçbir şey yazılmamalı");
    eq(listBackups(root), [], "kirli kopya için yedek açılmamalı");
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
