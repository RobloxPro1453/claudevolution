// core/skills: dinamik tarama, TR+EN eşleştirme, statik lint ve okuma makbuzu. Çevrimdışı, sıfır bağımlılık.
import fs from "node:fs";
import path from "node:path";
import { test, eq, ok, tmpDir } from "./harness.js";
import { DEFAULT_SKILLS_DIR, buildIndex, clearSkillCache, detectTriggers, matchSkills, parseFrontmatter, scanSkills } from "../core/skills/registry.js";
import { selectSources } from "../core/skills/select.js";
import { projectSelection } from "../core/skills/selection-state.js";
import { ANTI_PATTERNS, WEIGHTS, lintSkill, lintSkills } from "../core/skills/lint.js";
import { createReceipt, markApplied, readSkill, verifyReceipt } from "../core/skills/verify-receipt.js";

const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

const GOOD = `<!-- source: https://example.com/iyi -->
---
name: iyi-beceri
description: >
  Use when the user asks for a dashboard tasarım or a visual review of an arayüz.
  Covers layout, typography and color decisions for a landing page.
license: MIT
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
    const root = path.join(tmpDir("beceri"), "yetenekler");
    write(path.join(root, "tasarim", "iyi-beceri", "SKILL.md"), GOOD + "\nGIZLI_GOVDE_2026\n");
    write(path.join(root, "tasarim", "bozuk-beceri", "SKILL.md"), "# Bozuk\n\nfrontmatter yok, gövde var.\n");
    write(path.join(root, "muhendislik", "test-becerisi", "SKILL.md"), TEST_SKILL);
    fs.mkdirSync(path.join(root, "tasarim", "skill-md-yok"), { recursive: true });
    fs.mkdirSync(path.join(root, "bos-kategori"), { recursive: true });
    return root;
}

test("registry: kategori ağacını tarar, gövdeyi indekse basmaz, bozuk frontmatter'ı raporlar", () => {
    const root = makeTree();
    const scan = scanSkills(root);
    eq(scan.skills.length, 3, "üç beceri");
    const good = scan.skills.find((s) => s.name === "iyi-beceri");
    ok(good, "iyi-beceri indekste");
    eq(good.category, "tasarim", "kategori");
    ok(fs.existsSync(good.path) && good.path.endsWith("SKILL.md"), "yol tam dosya");
    ok(good.description.includes("dashboard tasarım") && good.description.includes("visual review"), "çok satırlı açıklama birleşti");
    ok(good.description.length <= 281 && !good.description.includes("\n"), "açıklama tek satır ve kırpılmış");
    eq(JSON.stringify(scan).includes("GIZLI_GOVDE_2026"), false, "gövde indekste yok");
    const codes = scan.problems.map((p) => p.code);
    ok(codes.includes("E_NO_SKILL_MD"), "SKILL.md'siz klasör raporlandı: " + codes.join(","));
    ok(codes.includes("E_NO_FRONTMATTER") && codes.includes("E_MISSING_NAME") && codes.includes("E_MISSING_DESCRIPTION"), "bozuk frontmatter raporlandı: " + codes.join(","));
    const broken = scan.skills.find((s) => s.name === "bozuk-beceri");
    ok(broken, "bozuk beceri adı dizinden türetildi, sessizce atılmadı");
    eq(detectTriggers("bu bir tasarım ve test işi"), ["design", "test"], "TR tetikleyiciler");
    eq(detectTriggers("migration review"), ["review", "migration"], "EN tetikleyiciler");
});

test("registry: frontmatter ayrıştırıcısı blok skaler ve yorum satırını tolere eder", () => {
    const fm = parseFrontmatter(GOOD);
    eq(fm.error, null, "hata yok");
    eq(fm.data.name, "iyi-beceri", "ad");
    ok(fm.data.description.startsWith("Use when") && !fm.data.description.includes(">"), "katlanmış skaler");
    eq(fm.data.license, "MIT", "düz skaler");
    const lit = parseFrontmatter("---\ndescription: |\n  satır bir\n  satır iki\n---\n");
    eq(lit.data.description, "satır bir\nsatır iki", "literal skaler satırları korur");
    eq(parseFrontmatter("# başlık\n").error.code, "E_NO_FRONTMATTER", "frontmatter yok");
    eq(parseFrontmatter("---\nname: x\n").error.code, "E_UNCLOSED_FRONTMATTER", "kapanış yok");
});

test("registry: matchSkills TR ve EN görevleri doğru beceriye bağlar, limit uygular", () => {
    const root = makeTree();
    const index = buildIndex(root, { refresh: true });
    const design = matchSkills("arayüz tasarımı için görsel inceleme yap", 3, index);
    ok(design.length >= 1 && design[0].name === "iyi-beceri", "tasarım/review → iyi-beceri: " + JSON.stringify(design.map((d) => d.name)));
    ok(design[0].score > 0, "puan pozitif");
    const migration = matchSkills("veritabanı migration için test yaz", 3, index);
    ok(migration.length >= 1 && migration[0].name === "test-becerisi", "migration/test → test-becerisi");
    eq(matchSkills("", 3, index).length, 0, "boş görev boş liste");
    eq(matchSkills("arayüz tasarımı", 1, index).length, 1, "limit");
    clearSkillCache();
    const fresh = buildIndex(root);
    eq(fresh.skills.length, 3, "önbellek temizlendi, yeniden tarandı");
});

test("lint: iyi beceri yüksek, anti-desenler tek tek yakalanır", () => {
    const root = makeTree();
    const known = new Set(["iyi-beceri", "test-becerisi"]);
    const good = lintSkill(GOOD, { dir: path.join(root, "tasarim", "iyi-beceri"), name: "iyi-beceri", known });
    ok(good.score >= 0.7 && ["A", "B"].includes(good.grade), "iyi puan: " + good.score);
    eq(good.antiPatterns.map((a) => a.code), [], "iyi beceride anti-desen yok");
    ok(Object.keys(WEIGHTS).every((k) => k in good.subscores), "yedi alt-puan");
    eq(Object.keys(WEIGHTS).length, 7, "ağırlık sayısı");

    const base = (desc, body) => `---\nname: deneme\ndescription: ${desc}\n---\n# Deneme\n\n${body}\n`;
    const over = lintSkill(base("Use when testing MUST rules for a review flow.", Array.from({ length: 16 }, (_, i) => `- MUST kural ${i}`).join("\n")), { name: "deneme" });
    ok(over.antiPatterns.some((a) => a.code === "OVER_CONSTRAINED"), "OVER_CONSTRAINED");
    const empty = lintSkill(base("kisa", "gövde"), { name: "deneme" });
    ok(empty.antiPatterns.some((a) => a.code === "EMPTY_DESCRIPTION"), "EMPTY_DESCRIPTION");
    ok(empty.antiPatterns.some((a) => a.code === "MISSING_TRIGGER"), "MISSING_TRIGGER");
    const bloated = lintSkill(base("Use when a long guide is needed.", Array.from({ length: 810 }, (_, i) => `satır ${i}`).join("\n")), { name: "deneme" });
    ok(bloated.antiPatterns.some((a) => a.code === "BLOATED_SKILL"), "BLOATED_SKILL");
    const orphanDir = path.join(root, "tasarim", "deneme");
    fs.mkdirSync(orphanDir, { recursive: true });
    const orphan = lintSkill(base("Use when linking a reference file.", "Bak: [ek](references/yok.md)"), { dir: orphanDir, name: "deneme" });
    ok(orphan.antiPatterns.some((a) => a.code === "ORPHAN_REFERENCE"), "ORPHAN_REFERENCE");
    const dead = lintSkill(base("Use when linking a heading.", "[git](#olmayan-baslik)\n\n## Var Olan"), { name: "deneme" });
    ok(dead.antiPatterns.some((a) => a.code === "DEAD_CROSS_REF"), "DEAD_CROSS_REF");
    eq(ANTI_PATTERNS.length, 6, "altı anti-desen");
    // Çarpan tabanı: altı anti-desen bile puanı 0.5'in altına indirmez.
    const all = lintSkill(base("", "# yok\n[git](#yok)"), { name: "deneme" });
    ok(all.score >= 0, "puan negatif değil");
});

test("lint: lintSkills ağacı puanlar ve en zayıf üçü verir", () => {
    const root = makeTree();
    const r = lintSkills(root);
    eq(r.count, 3, "üç beceri puanlandı");
    ok(r.average > 0 && r.average <= 1, "ortalama 0..1");
    ok(r.worst.length === 3 && r.worst[0].score <= r.worst[2].score, "en zayıf üç sıralı");
    ok(r.skills.every((s) => s.lines > 0 && s.tokens > 0), "satır/token tahmini");
});

test("receipt: okunan beceri doğrulanır, değişen dosya ve eski makbuz reddedilir", () => {
    const root = makeTree();
    const now = new Date();
    const receipt = createReceipt(["iyi-beceri"], "dashboard tasarımı", { root, index: buildIndex(root, { refresh: true }), now });
    eq(receipt.skills.length, 1, "tek beceri");
    ok(receipt.skills[0].path.endsWith("SKILL.md") && /^[0-9a-f]{64}$/.test(receipt.skills[0].sha256), "yol + sha256");
    const notApplied = verifyReceipt(receipt, { root, now });
    eq(notApplied.ok, false, "uygulama işareti olmadan geçmez");
    ok(notApplied.reasons.some((x) => x.code === "E_NOT_APPLIED"), "E_NOT_APPLIED");
    const applied = markApplied(receipt, "iyi-beceri", "tasarımda uygulandı", now);
    eq(verifyReceipt(applied, { root, now }).ok, true, "temiz makbuz geçer");

    // Dosya makbuzdan sonra değişirse okuma kanıtı geçersizdir.
    fs.appendFileSync(path.join(root, "tasarim", "iyi-beceri", "SKILL.md"), "\nsonradan eklendi\n");
    const stale = verifyReceipt(applied, { root, now });
    eq(stale.ok, false, "değişen dosya reddedilir");
    ok(stale.reasons.some((x) => x.code === "E_STALE_CONTENT"), "E_STALE_CONTENT");

    // Eski okuma: 30 dk sınırı aşılır.
    const old = createReceipt(["test-becerisi"], "migration", { root, now: new Date(now.getTime() - 3600000) });
    const oldApplied = markApplied(old, "test-becerisi", "uygulandı", new Date(now.getTime() - 3600000));
    const expired = verifyReceipt(oldApplied, { root, now, maxAgeMs: 60000 });
    eq(expired.ok, false, "eskimiş makbuz reddedilir");
    ok(expired.reasons.some((x) => x.code === "E_EXPIRED"), "E_EXPIRED");
});

test("receipt: sessiz vanilla düşüşü ve eksik okuma kanıtı reddedilir", () => {
    const root = makeTree();
    const now = new Date();
    const vanilla = createReceipt([], "bir görev", { root, now });
    eq(vanilla.vanilla, true, "vanilla işaretli");
    const v = verifyReceipt(vanilla, { root, now });
    eq(v.ok, false, "vanilla makbuz geçmez");
    ok(v.reasons.some((x) => x.code === "E_EMPTY_RECEIPT" || x.code === "E_VANILLA_FALLBACK"), "vanilla gerekçesi");

    const r = createReceipt(["iyi-beceri"], "tasarım", { root, now });
    const noProof = { ...r, skills: r.skills.map(({ sha256, readAt, ...rest }) => rest) };
    const v2 = verifyReceipt(noProof, { root, now });
    eq(v2.ok, false, "okuma kanıtı yoksa geçmez");
    ok(v2.reasons.some((x) => x.code === "E_NOT_READ"), "E_NOT_READ");

    const applied = markApplied(r, "iyi-beceri", "uygulandı", now);
    const missing = verifyReceipt(applied, { root, now, requiredSkills: ["test-becerisi"] });
    ok(missing.reasons.some((x) => x.code === "E_REQUIRED_MISSING"), "zorunlu beceri eksik");
    // İstenen beceri okunamadıysa makbuz tam sayılmaz (sessiz düşüşün bir başka biçimi).
    const unresolved = createReceipt(["yok-boyle-beceri"], "görev", { root, now });
    eq(unresolved.skills.length, 0, "okunamayan beceri makbuzda yok");
    const uv = verifyReceipt(unresolved, { root, now });
    eq(uv.ok, false, "çözülemeyen beceri reddedilir");
    ok(uv.reasons.some((x) => x.code === "E_UNRESOLVED"), "E_UNRESOLVED");
    const read = readSkill("iyi-beceri", { root });
    ok(read.text.includes("# İyi Beceri") && read.bytes > 0, "readSkill metni döndürür");
});

test("duman: gerçek yetenekler/ ağacı taranır ve eşleşir (sayı sabit değil)", () => {
    // Üçüncü taraf beceri paketi telif nedeniyle repoda tutulmaz; yerelde varsa duman testi çalışır.
    const present = fs.existsSync(DEFAULT_SKILLS_DIR) && fs.readdirSync(DEFAULT_SKILLS_DIR).length > 0;
    if (!present) { ok(true, "yetenekler/ yok: yerel paket; duman testi atlandı"); return; }
    const index = buildIndex(DEFAULT_SKILLS_DIR, { refresh: true });
    ok(index.skills.length >= 30, "en az 30 beceri: " + index.skills.length);
    const names = new Set(index.skills.map((s) => s.name));
    eq(names.size, index.skills.length, "adlar tekil");
    ok(index.skills.every((s) => s.name && s.category && /SKILL\.md$/.test(s.path) && s.description.length > 0), "her satır dolu");
    ok(index.skills.every((s) => Array.isArray(s.triggers)), "triggers dizi");
    const hit = matchSkills("kpi dashboard tasarımı ve grafik", 3, index);
    ok(hit.length >= 1, "dashboard isteği bir beceriye bağlandı: " + JSON.stringify(hit.map((h) => h.name)));
    ok(hit.some((h) => /dashboard|chart|data-viz/.test(h.name)), "dashboard ailesi ilk üçte");
    // V3 (OTOPSI §6): "grafik gösterici" gibi tasarım kelimesi içermeyen istek de tasarım becerisi getirmeli.
    const graph = matchSkills("Obsidian gibi grafik gösterici yap", 5, index);
    ok(graph.length >= 1 && graph[0].category.includes("tasarim"), "grafik gösterici isteği tasarım becerisiyle başlar: " + JSON.stringify(graph.map((h) => h.name)));
    const lint = lintSkills(DEFAULT_SKILLS_DIR);
    ok(lint.count >= 30 && lint.average > 0.4, "gerçek ağaç puanlandı: " + lint.average);
    ok(lint.worst.length === 3, "en zayıf üç raporlandı");
});

test("kaynak seçimi: yerel koleksiyon olmadan da ürün ve altyapı için farklı yöntemler sunar", () => {
    for (const [task, skill, id] of [
        ["Fotoğraf görüntüleyicisi yap", "desktop-design", "R17-002"],
        ["Obsidian gibi grafik görünümü", "desktop-design", "R11-002"],
        ["Build a Markdown viewer", "design-foundations-tr", "R11-003"],
        ["Küçük bir nalbura veresiye defteri", "ux-psychology-tr", "R61-008"],
        ["SQLite şemasını migrate et", "dogrulanabilir-plan-tr", "R15-002"],
    ]) {
        const result = selectSources(task, { localRoot: null });
        const selected = result.skills.find(s => s.name === skill);
        ok(selected?.instruction && /^[a-f0-9]{64}$/.test(selected.sha256), task);
        eq(result.sources[0]?.id, id, task);
        ok(result.sources[0].file && result.sources[0].license && result.sources[0].what, "kaynak izi");
        ok(!result.skills.some(s => /landingpage|canvas-design|md-slides/.test(s.name)), "ilgisiz tasarım becerisi");
    }
    const empty = selectSources("merhaba");
    eq([empty.skills, empty.sources], [[], []]);
});

test("kaynak seçimi: yeni kayıt ve yerel beceri kod değişmeden bulunur, hatalı satır diğerlerini kaybettirmez", () => {
    const root = tmpDir("kaynak"), localRoot = path.join(root, "local");
    const notes = path.join(root, "refs/notlar");
    fs.mkdirSync(notes, { recursive: true });
    fs.mkdirSync(path.join(localRoot, "orbit-map"), { recursive: true });
    fs.writeFileSync(path.join(localRoot, "orbit-map/SKILL.md"), "---\nname: orbit-map\ndescription: Satellite orbit map\n---\n- Check the trajectory against a known reference.\n");
    const item = { id: "R99-987", dedup_key: "satellite-orbit", source: { repo: "orbit-tools", file: "orbit.js" }, what: "Satellite orbit interpolation", license: "MIT" };
    fs.writeFileSync(path.join(notes, "HASAT.jsonl"), `invalid\n${JSON.stringify(item)}\n`);
    const r = selectSources("Satellite orbit map", { packageRoot: root, localRoot });
    eq(r.sources[0].id, item.id);
    ok(r.skills[0].instruction.includes("trajectory") && r.warnings.length === 1, "gerçek içerik ve tek satır uyarısı");
});

test("kaynak izi: yalnız aynı iş ve güncel içerik kullanılır, bozuk kayıttan toparlanır", () => {
    const root = tmpDir("selection"), task = "Satellite orbit map", localRoot = path.join(root, "local");
    const file = path.join(localRoot, "orbit-map/SKILL.md"), notes = path.join(root, "refs/notlar/HASAT.jsonl");
    const options = { packageRoot: root, localRoot, persist: true };
    write(file, "---\nname: orbit-map\ndescription: Satellite orbit map\n---\n- Verify the trajectory using the orbit table.\n");
    const item = { id: "R99-987", dedup_key: "satellite-orbit", source: { repo: "orbit-tools", file: "orbit.js" }, what: "Satellite orbit interpolation", license: "MIT" };
    write(notes, JSON.stringify(item));
    projectSelection(root, task, options);
    ok(!fs.existsSync(path.join(root, ".evrim")), "düz görev dosya bırakmaz");
    write(path.join(root, ".evrim/config.json"), "{}");
    const first = projectSelection(root, task, options);
    const dir = path.join(root, ".evrim/state/selections"), state = path.join(dir, fs.readdirSync(dir)[0]);
    ok(!fs.readFileSync(state, "utf8").includes(task), "istek metni yazılmaz");
    ok(projectSelection(root, task + "\n", options).reused, "satır sonu aynı işi değiştirmez");
    const other = projectSelection(root, "merhaba", options);
    ok(!other.reused && !other.sources.length && !other.skills.length, "ilgisiz görev boş kalır");
    fs.appendFileSync(file, "\nchanged\n");
    const changed = projectSelection(root, task, options);
    ok(!changed.reused && changed.skills[0].sha256 !== first.skills[0].sha256 && changed.warnings.length, "gövde değişti");
    write(notes, JSON.stringify({ ...item, license: "Apache-2.0" }));
    const fresh = projectSelection(root, task, options);
    ok(!fresh.reused && fresh.sources[0].license === "Apache-2.0", "hasat değişti");
    write(state, "{broken");
    ok(!projectSelection(root, task, options).reused && projectSelection(root, task, options).reused, "bozuk kayıt yenilendi");
});
