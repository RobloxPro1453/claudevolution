// cv skills (C11): registry taraması find/list + mevcut lint puanlaması, kararlı --json. Çevrimdışı.
import fs from "node:fs";
import path from "node:path";
import { test, eq, ok, tmpDir } from "./harness.js";
import { run, listSkills, findSkills, lintAll, resolveSkillsRoot } from "../core/cli/skills.js";
import { main } from "../bin/cv.js";
import { WEIGHTS } from "../core/skills/lint.js";

const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

const GOOD = `---
name: iyi-beceri
description: Use when the user asks for a dashboard tasarım or a visual review of an arayüz. Covers layout decisions.
---
# İyi Beceri

## Ne zaman kullanılır

Dashboard ya da arayüz tasarımı istendiğinde.

## Süreç

1. Brief'i oku ve kısıtları yaz.
2. Tasarımı kur, tipografi ve rengi seç.
3. Review et, kontrastı ölç.

## Kaçınılacaklar

- Şablon görünen mor gradyan.
`;

const TEST_SKILL = `---
name: test-becerisi
description: Use when the user requests a migration or a test suite for Node.js code. Also handles a refactor follow-up.
---
# Test Becerisi

## Ne zaman kullanılır

Migration, test ya da refactor istendiğinde.

## Süreç

1. Mevcut testleri oku.
2. Migration için yeni test yaz.
3. Refactor sonrası tekrar koş.
`;

function makeTree() {
    const root = path.join(tmpDir("skills-cli"), "yetenekler");
    write(path.join(root, "tasarim", "iyi-beceri", "SKILL.md"), GOOD);
    write(path.join(root, "tasarim", "bozuk-beceri", "SKILL.md"), "# Bozuk\n\nfrontmatter yok, gövde var.\n");
    write(path.join(root, "muhendislik", "test-becerisi", "SKILL.md"), TEST_SKILL);
    fs.mkdirSync(path.join(root, "tasarim", "skill-md-yok"), { recursive: true });
    return root;
}

async function capture(fn) {
    const origLog = console.log, origErr = console.error, lines = [], errs = [];
    console.log = (...a) => lines.push(a.join(" "));
    console.error = (...a) => errs.push(a.join(" "));
    try { return { code: await fn(), lines, errs, out: lines.join("\n") }; }
    finally { console.log = origLog; console.error = origErr; }
}

test("skills list: kategori/ad sırası, gövde sızıntısı yok, sorunlar JSON'da", async () => {
    const root = makeTree();
    const direct = listSkills(root);
    eq(direct.skills.map((s) => `${s.category}/${s.name}`), ["muhendislik/test-becerisi", "tasarim/bozuk-beceri", "tasarim/iyi-beceri"], "sıralı liste");
    ok(direct.problems.some((p) => p.code === "E_NO_FRONTMATTER"), "bozuk frontmatter raporu");
    ok(direct.problems.some((p) => p.code === "E_NO_SKILL_MD"), "SKILL.md'siz klasör raporu");
    ok(!JSON.stringify(direct).includes("Kaçınılacaklar"), "gövde indekse girmez");

    const human = await capture(() => run({ _: ["list"], root }));
    eq(human.code, 0);
    ok(human.out.includes("tasarim/iyi-beceri") && human.out.includes("UYARI E_NO_FRONTMATTER"), "insan çıktısı: " + human.out);

    const js = await capture(() => run({ _: ["list"], root, json: true }));
    eq(js.code, 0);
    const parsed = JSON.parse(js.out);
    eq(Object.keys(parsed), ["command", "root", "count", "total", "skills", "problems"], "list JSON anahtar sırası sabit");
    eq(parsed.command, "list");
    eq(parsed.count, 3);
    eq(parsed.skills.map((s) => s.name), ["test-becerisi", "bozuk-beceri", "iyi-beceri"]);
    eq(Object.keys(parsed.skills[0]), ["name", "category", "path", "description", "triggers"], "beceri anahtarları sabit");
    ok(!("at" in parsed), "zaman damgası yok (kararlı çıktı)");
    const again = await capture(() => run({ _: ["list"], root, json: true }));
    eq(again.out, js.out, "iki JSON koşusu birebir aynı");

    const limited = await capture(() => run({ _: ["list"], root, json: true, limit: 1 }));
    eq(JSON.parse(limited.out).count, 1, "--limit listeyi kırpar");
    eq(JSON.parse(limited.out).total, 3, "total kırpılmamış sayıdır");
});

test("skills find: TR/EN sorgular registry matchSkills ile doğru beceriye bağlanır", async () => {
    const root = makeTree();
    const design = findSkills("arayüz tasarımı için görsel inceleme yap", { root });
    ok(design.skills.length >= 1 && design.skills[0].name === "iyi-beceri" && design.skills[0].score > 0, "TR tasarım → iyi-beceri: " + JSON.stringify(design.skills.map((s) => s.name)));
    const migration = findSkills("veritabanı migration için test yaz", { root, limit: 1 });
    eq(migration.skills.map((s) => s.name), ["test-becerisi"], "EN migration/test → test-becerisi, limit 1");

    const js = await capture(() => run({ _: ["find", "arayüz", "tasarımı"], root, json: true }));
    eq(js.code, 0);
    const parsed = JSON.parse(js.out);
    eq(Object.keys(parsed), ["command", "root", "query", "count", "skills", "problems"], "find JSON anahtar sırası sabit");
    eq(parsed.command, "find");
    eq(parsed.query, "arayüz tasarımı", "çok kelimeli sorgu birleşir");
    eq(parsed.skills[0].name, "iyi-beceri");
    ok(Number.isFinite(parsed.skills[0].score) && parsed.skills[0].score > 0, "puan JSON'da");
    const again = await capture(() => run({ _: ["find", "arayüz", "tasarımı"], root, json: true }));
    eq(again.out, js.out, "find JSON kararlı");

    const none = await capture(() => run({ _: ["find", "zzzzqqqq"], root }));
    eq(none.code, 0);
    ok(none.out.includes("eşleşme yok"), "eşleşmesiz sorgu sakin döner: " + none.out);
    const miss = await capture(() => run({ _: ["find"], root }));
    ok(miss.code !== 0 && miss.errs.join(" ").includes("kullanım: cv skills find"), "sorgusuz find kullanım hatası");
});

test("skills lint: mevcut lint puanlaması kullanılır, JSON kararlı ve at'sız", async () => {
    const root = makeTree();
    const direct = lintAll(root);
    eq(direct.count, 3, "üç beceri puanlandı");
    ok(direct.average > 0 && direct.average <= 1, "ortalama 0..1");
    ok(direct.skills.every((s) => Object.keys(s.subscores).length === Object.keys(WEIGHTS).length), "yedi alt-puan korunur");
    const good = direct.skills.find((s) => s.name === "iyi-beceri");
    const broken = direct.skills.find((s) => s.name === "bozuk-beceri");
    ok(good.score > broken.score, `iyi (${good.score}) bozuk (${broken.score}) üstünde olmalı`);
    ok(direct.worst.length === 3 && direct.worst[0].score <= direct.worst[2].score, "en zayıf üç sıralı");
    ok(direct.problems.some((p) => p.code === "E_NO_FRONTMATTER"), "registry sorunları lint JSON'unda da var");

    const js = await capture(() => run({ _: ["lint"], root, json: true }));
    eq(js.code, 0);
    const parsed = JSON.parse(js.out);
    eq(Object.keys(parsed), ["command", "root", "count", "average", "grade", "skills", "worst", "problems"], "lint JSON anahtar sırası sabit");
    eq(parsed.command, "lint");
    ok(!("at" in parsed), "lint JSON'unda zaman damgası yok");
    eq(parsed.skills.find((s) => s.name === "iyi-beceri").score, good.score, "CLI puanı lintAll ile aynı");
    const again = await capture(() => run({ _: ["lint"], root, json: true }));
    eq(again.out, js.out, "lint JSON iki koşuda birebir aynı");

    const human = await capture(() => run({ _: ["lint"], root }));
    eq(human.code, 0);
    ok(human.out.includes("ortalama") && human.out.includes("iyi-beceri") && human.out.includes("en zayıf"), "insan çıktısı özet + satırlar: " + human.out);
});

test("skills CLI: bin/cv.js dispatch, varsayılan list, bilinmeyen alt komut ve --root önceliği", async () => {
    const root = makeTree();
    eq(resolveSkillsRoot({ root }), path.resolve(root), "--root çözülür");
    eq(resolveSkillsRoot({}), path.resolve(resolveSkillsRoot({})), "varsayılan kök mutlak yol");

    const viaMain = await capture(() => main(["skills", "list", "--root", root, "--json"]));
    eq(viaMain.code, 0, viaMain.errs.join(" "));
    eq(JSON.parse(viaMain.out).count, 3, "cv skills list --json dispatch çalışır");

    const viaMainFind = await capture(() => main(["skills", "find", "migration", "test", "--root", root, "--json"]));
    eq(JSON.parse(viaMainFind.out).skills[0].name, "test-becerisi", "cv skills find dispatch çalışır");

    const def = await capture(() => run({ _: [], root }));
    eq(def.code, 0);
    ok(def.out.includes("iyi-beceri"), "alt komutsuz skills = list");

    const unknown = await capture(() => run({ _: ["ucur"], root }));
    ok(unknown.code !== 0 && unknown.errs.join(" ").includes("kullanım: cv skills"), "bilinmeyen alt komut kullanım hatası");

    const help = await capture(() => main(["help"]));
    ok(help.out.includes("skills") && help.out.includes('find "<sorgu>"'), "help satırında skills kaydı var: " + help.out);
});
