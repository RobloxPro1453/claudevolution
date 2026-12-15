// Anlama Faz 1: cv intent --adaptive — karmaşıklık bütçesi (basit 1-2,
// karmaşık <=7), answers-file ile sıradaki soru, "bilmiyorum"da güvenli
// varsayılan, like tekilliği, i1... implicit coverage; --adaptive yokken
// çıktı eskisiyle aynı.
import fs from "node:fs";
import path from "node:path";
import { eq, ok, test, tmpDir } from "./harness.js";
import { git, readText, writeJson, writeText } from "../core/lib/util.js";
import { loadConfig } from "../core/lib/config.js";
import { init } from "../core/cli/init.js";
import { main as cliMain } from "../bin/cv.js";
import { card, coverage, delivered, renderIntent } from "../core/intent/intent.js";
import { suggest } from "../core/stack/stack.js";
import { brief } from "../core/delegate/choose.js";
import { checkDigest } from "../core/delegate/spec.js";
import { checkFinalForm } from "../core/autonomy/office.js";
import { runChecks } from "../core/check/check.js";
import { assessComplexity, buildSpecLock, lockSpec, nextQuestion, safeDefaultFor, specLockConflict, verifySpecLock } from "../core/intent/adaptive-interview.js";

const SIMPLE = "Bir not defteri yap.";
const MEDIUM = "Node.js ile bir CLI aracı; JSON dosyalarını CSV'ye dönüştürsün, belki klasör de seçilebilsin.";
const COMPLEX = "Windows ve macOS için Tauri + React + Rust ile masaüstü uygulaması; SQLite, şifreleme, rol tabanlı yetki, " +
    "Stripe ödeme, GitHub Actions ile dağıtım, belki bulut senkronu, emin değilim mobil de olabilir.";

const quiet = async (argv) => { const o = console.log; const logs = []; console.log = (...a) => logs.push(a.join(" ")); try { return { code: await cliMain(argv), out: logs.join("\n") }; } finally { console.log = o; } };
const jsonOf = (r) => JSON.parse(r.out.trim().split("\n").filter(Boolean).pop());

function project(label) {
    const dir = tmpDir(label);
    git(["init", "-q", "-b", "main"], dir);
    for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], dir);
    init(dir, { name: label });
    git(["add", "-A"], dir); git(["commit", "-qm", "init"], dir);
    return dir;
}

test("adaptive: basit istekte bütçe 1, karmaşıkta en çok 7; next ilk parti en çok 3", async () => {
    const simple = jsonOf(await quiet(["intent", SIMPLE, "--adaptive", "--json"]));
    eq(simple.complexity.level, "basit");
    eq(simple.complexity.questionBudget, 1);
    eq(simple.questionBudget, 1);
    eq(simple.effectiveQuestions, 1, "etkili=min(cevapsız,bütçe)");
    eq(simple.next.length, 1, "basit istekte tek soru");

    const complex = jsonOf(await quiet(["intent", COMPLEX, "--adaptive", "--json"]));
    eq(complex.complexity.level, "karmasik");
    ok(complex.complexity.questionBudget >= 5 && complex.complexity.questionBudget <= 7, "karmaşık bütçe <=7: " + complex.complexity.questionBudget);
    ok(complex.effectiveQuestions <= 7 && complex.effectiveQuestions <= complex.questionBudget, "etkili bütçeyi aşmamalı");
    ok(complex.next.length >= 1 && complex.next.length <= 3, "ilk parti en çok 3 nextQuestion");
    eq(complex.nextQuestion, complex.next[0], "sıradaki soru ilk partinin ilki");
    ok(complex.next.every((q) => q.safeDefault), "her soru güvenli varsayılan taşımalı");
});

test("adaptive yokken çıktı aynı: --json eski biçim, düz metin eski kart", async () => {
    const r = await quiet(["intent", SIMPLE, "--json"]);
    const j = jsonOf(r);
    eq(j, { ...card(SIMPLE), stack: suggest(SIMPLE) }, "--adaptive yokken --json çıktısı değişmemeli");
    ok(!("complexity" in j) && !("next" in j) && !("implicitNeeds" in j), "yeni alanlar adaptive olmadan gelmemeli");

    const plain = await quiet(["intent", SIMPLE]);
    const c = card(SIMPLE);
    ok(plain.out.startsWith(renderIntent(c)), "düz çıktı eski renderIntent ile başlamalı");
    ok(!plain.out.includes("Karmaşıklık:") && !plain.out.includes("## Söylenmeyen ama beklenen"), "adaptive bölümleri eski çıktıda olmamalı");
    ok(plain.out.includes("Yazmak için: --apply"), "eski kapanış korunmalı");
});

test("güvenli varsayılan: banka sorularında safeDefault, emin değilim kilidi bloklamaz", () => {
    ok(safeDefaultFor("data").toLocaleLowerCase("tr").includes("sadece bu bilgisayarda"), "data varsayılanı yerel olmalı");
    ok(safeDefaultFor("security").toLocaleLowerCase("tr").includes("giriş yok"), "security varsayılanı girişsiz olmalı");
    ok(safeDefaultFor("integration").toLocaleLowerCase("tr").includes("tek başına"), "integration varsayılanı tek başına olmalı");

    const state = { answers: {}, asked: [], questionBudget: 7 };
    for (let i = 0; i < 10; i++) {
        const q = nextQuestion(state, "Bir uygulama yap");
        if (q.done) break;
        ok(typeof q.safeDefault === "string" && q.safeDefault.length > 0, `${q.id} safeDefault taşımalı`);
        ok(q.options.includes(q.safeDefault), `${q.id} safeDefault seçeneklerinden biri olmalı`);
        state.asked.push(q.id); state.answers[q.id] = 0;
    }

    const out = lockSpec({
        request: SIMPLE,
        answers: { users: "Emin değilim", data: "Bilmiyorum" },
        scope: { v1: ["not ekle"] }
    });
    eq(out.locked, true, "emin değilim kilidi bloklamaz (varsayılan unsureAsDefault)");
    eq(out.openQuestions, []);
    eq(out.defaultedQuestions.length, 2);
    ok(out.defaultedQuestions.some((q) => q.includes("Sadece ben")) && out.defaultedQuestions.some((q) => q.includes("Sadece bu bilgisayarda")), "soruya uygun varsayılanlar: " + out.defaultedQuestions.join("; "));
    ok(out.spec.includes("varsayılanla geçildi"), "spec varsayılanla geçildi bölümünü taşımalı");

    const blocked = lockSpec({ request: SIMPLE, answers: { users: "Emin değilim" }, scope: {}, unsureAsDefault: false });
    eq([blocked.locked, blocked.sha256], [false, null], "seçenek kapalıyken eski davranış");
});

test("like tekil: karttaki like kalır, banka like iki kez çıkmaz", async () => {
    const j = jsonOf(await quiet(["intent", "Obsidian gibi notlarım için program", "--adaptive", "--json"]));
    const cardLikes = j.questions.filter((q) => q.id === "like");
    const nextLikes = j.next.filter((q) => q.id === "like");
    eq(cardLikes.length, 1, "kartta like sorusu bir kez");
    eq(nextLikes.length, 0, "banka like sorusu ikinci kez çıkmamalı");
    eq([...cardLikes, ...nextLikes].length, 1);
});

test("answers-file: cevaplar state'e işlenir, sıradaki soru döner; bilmiyorum güvenli varsayılana çözülür", async () => {
    const dir = tmpDir("answers");
    const file = path.join(dir, "answers.json");
    writeJson(file, { answers: { goal: 0, users: "Bilmiyorum" }, asked: ["goal", "users"] });
    const j = jsonOf(await quiet(["intent", MEDIUM, "--adaptive", "--json", "--answers-file", file]));
    eq(j.answers.users, "Sadece ben", "bilmiyorum users için güvenli varsayılana çözülmeli");
    ok(j.next.length >= 1, "sıradaki soru olmalı");
    eq(j.next[0].id, "platform", "cevaplanmış goal/users sonrası sıradaki platform");
    eq(j.nextQuestion.id, "platform");

    const flat = path.join(dir, "flat.json");
    writeJson(flat, { users: 0, platform: 0 });
    const j2 = jsonOf(await quiet(["intent", MEDIUM, "--adaptive", "--json", "--answers-file", flat]));
    eq(j2.answers, { users: 0, platform: 0 }, "düz biçim de kabul edilmeli");
    ok(j2.next.length >= 1 && j2.next[0].id !== "users" && j2.next[0].id !== "platform", "sıradaki cevaplanmamış soru olmalı: " + JSON.stringify(j2.next.map((q) => q.id)));
});

test("apply: renderIntent(c, answers) + [E:i1] coverage'da", async () => {
    const dir = project("adaptive-intent");
    const answersFile = path.join(dir, "answers.json");
    writeJson(answersFile, { panes: 1 });
    const r = await quiet(["intent", "Obsidian gibi notlarım için program", "--adaptive", "--apply", "--answers-file", answersFile, "--dir", dir]);
    eq(r.code, 0, r.out);
    const md = readText(path.join(dir, "docs", "INTENT.md"));
    ok(md.includes("## Söylenmeyen ama beklenen"), "implicit alt bölümü yazılmalı");
    ok(md.includes("[E:i1]"), "i1 kimliği [E:i1] biçiminde yazılmalı");
    ok(md.includes("Obsidian gibi çok panel ve sekme"), "answers renderIntent'e geçmeli (panes=1)");
    ok(fs.existsSync(path.join(dir, "docs/INTENT.md")), "INTENT.md yazılmalı");

    const cov = coverage(loadConfig(dir));
    ok(cov.ids.includes("i1"), "coverage regex i1'i yakalamalı: " + cov.ids.join(","));
    for (const id of cov.ids.filter((x) => /^i\d+$/.test(x))) ok(cov.ids.includes(id));
    writeText(path.join(dir, "docs/ROADMAP.md"), "# Yol\n" + cov.ids.map((id) => `- [ ] iş [E:${id}]`).join("\n") + "\n");
    eq(coverage(loadConfig(dir)).missing, [], "i1 maddesi planda kapsanınca eksik kalmamalı");
});

test("assess: CLI bütçesi assessComplexity ile aynı", async () => {
    for (const req of [SIMPLE, MEDIUM, COMPLEX]) {
        const j = jsonOf(await quiet(["intent", req, "--adaptive", "--json"]));
        eq(j.complexity, assessComplexity(req));
        ok(j.effectiveQuestions === Math.min(j.unansweredQuestions, j.complexity.questionBudget), "etkili=min(cevapsız,bütçe)");
        ok(j.next.length <= Math.min(3, j.effectiveQuestions), "ilk parti etkili soruyu aşmamalı");
    }
});

test("kapsam: kullanıcı örneği, teslim biçimi ve kapsam dışı işler karttan tarife taşınır", async () => {
    const dir = project("delivery-brief"), file = path.join(dir, ".evrim/answers.json");
    const answers = { goal: "Yinelenen satırları birleştir", input: "a,a,b", expected: "a,b", outOfScope: "Sıralama yok", delivery: "Akış filtresi" };
    writeJson(file, { answers });
    const request = "CLI yaz, 10 dakikayı geçme";
    const r = await quietErr(["intent", request, "--answers-file", file, "--dir", dir, "--apply", "--json"]);
    eq(r.code, 0, r.err);
    const cfg = loadConfig(dir);
    writeText(path.join(dir, cfg.tasks.dir, "T-011.md"), "# T-011\nSatırları işle");
    const text = readText(path.join(dir, "docs/INTENT.md"));
    for (const value of [...Object.values(answers), "600 saniye"]) {
        ok(text.includes(value), "kartta yok " + value);
        ok(brief(cfg, "T-011").includes(value), "tarifte yok " + value);
    }
    eq(coverage(cfg).placeholders, []);
    ok(cfg.finalForm.criteria.some(c => c.includes("a,a,b") && c.includes("a,b")));
    eq(cfg.check.example, { input: "a,a,b", expected: "a,b" });
    const candidate = await quietErr(["intent", "Başka bir teslim", "--dir", dir, "--apply", "--json"]);
    eq(candidate.code, 0, candidate.err);
    ok(!brief(loadConfig(dir), "T-011").includes("Başka bir teslim"), "taslak yürürlükte değil");
});

test("kapsam: hata kodu sıfır olsa da kullanıcı örneğinin gerçek çıktısı beklenenle eşleşmeli", async () => {
    const root = tmpDir("example"), cfg = { root, kurulum: "tamam", check: { kind: "project", example: { input: "a,a,b", expected: "a,b" } },
        finalForm: { criteria: ['[E:owner-example] "a,a,b" → "a,b"'] }, test: ["node", "--version"] };
    writeText(path.join(root, "docs/ROADMAP.md"), "- [x] örnek");
    const state = r => delivered(cfg, r).items[0].state;
    const missing = await runChecks(cfg);
    eq([missing.passed, state(missing), checkFinalForm(cfg).done], [false, "untried", false]);
    cfg.check.exampleCmd = ["node", "filter.cjs"];
    const file = path.join(root, "filter.cjs");
    writeText(file, "console.log(process.env.CV_EXAMPLE_INPUT)");
    const wrong = await runChecks(cfg);
    eq([wrong.passed, state(wrong)], [false, "fail"]);
    writeText(file, "console.error('reading');console.log([...new Set(process.env.CV_EXAMPLE_INPUT.split(','))].join(','))");
    const good = await runChecks(cfg);
    eq([good.passed, state(good), checkFinalForm(cfg).done], [true, "pass", true]);
    writeText(path.join(root, "docs/INTENT.md"), "İstek: Yeni kapsam");
    eq(state(good), "untried", "önceki işin sonucu yeni ölçüte taşınmaz");
    cfg.test = null;
    const exampleOnly = await runChecks(cfg);
    eq([exampleOnly.passed, state(exampleOnly)], [true, "pass"], "projenin tek sınaması kendi örneği olabilir");
    cfg.check.example.expected = "a";
    writeText(file, "console.log('a')");
    const changed = await runChecks(cfg);
    eq([changed.passed, state(changed)], [false, "untried"], "eski kabul ölçütüne başka örneğin sonucu yazılmaz");
});

test("kapsam: kart veya kilit değişince eski örnek tekrar çalıştırılarak teslim kapatılamaz", async () => {
    const root = tmpDir("changed-example"), file = path.join(root, "docs/INTENT.md");
    const cfg = { root, check: { kind: "project", example: { input: "a,a", expected: "a" }, exampleCmd: ["node", "filter.cjs"] },
        finalForm: { criteria: ['[E:owner-example] "a,a" → "a"'] } };
    writeText(path.join(root, "filter.cjs"), "console.log([...new Set(process.env.CV_EXAMPLE_INPUT.split(','))].join(','))");
    const previous = '- [E:owner-example] "a,a" → "a"', current = '- [E:owner-example] "a,,a" → "a"';
    writeText(file, previous);
    writeText(file + ".new", current);
    ok((await runChecks(cfg)).passed);
    writeText(file, current);
    const stale = await runChecks(cfg);
    eq([stale.passed, stale.setupNeeded, delivered(cfg, stale).items[0].state], [false, ["example"], "untried"]);
    writeText(file, previous);
    const partial = buildSpecLock({ request: "Yeni girdi", answers: { input: "a,,a" } });
    writeJson(path.join(root, ".evrim/intent-spec.json"), partial.payload);
    eq((await runChecks(cfg)).setupNeeded, ["example"], "eksik kilit önceki örneği devralamaz");
    const lock = buildSpecLock({ request: "Boş satırları at", answers: { input: "a,,a", expected: "a" } });
    ok(lock.locked);
    writeJson(path.join(root, ".evrim/intent-spec.json"), lock.payload);
    eq((await runChecks(cfg)).setupNeeded, ["example"]);
    cfg.check.example.input = "a,,a";
    cfg.finalForm.criteria = [current.slice(2)];
    const wrong = await runChecks(cfg);
    eq(delivered(cfg, wrong).items[0].state, "fail", "kilit kartın önünde gelir, gerçek yanlış çıktı görülür");
    delete cfg.check.example;
    cfg.test = ["node", "--version"];
    eq((await runChecks(cfg)).setupNeeded, ["example"], "genel test örneğin yerini tutamaz");
});

test("kapsam: görüşmedeki örnek eski proje ayarıyla çelişiyorsa dosya yazılmaz", async () => {
    const dir = tmpDir("conflict"), configFile = path.join(dir, ".evrim/config.json"), file = path.join(dir, ".evrim/answers.json");
    writeJson(configFile, { check: { example: { input: "a,a", expected: "a" } } });
    writeJson(file, { input: "a,a", expected: "a,a" });
    const r = await quietErr(["intent", "CLI yap", "--apply", "--adaptive", "--lock", "--answers-file", file, "--dir", dir]);
    ok(r.code !== 0 && r.err.includes("check.example"));
    ok(!fs.existsSync(path.join(dir, "docs/INTENT.md")) && !fs.existsSync(path.join(dir, ".evrim/intent-spec.json")));
});

test("kapsam: mevcut işte değişen karar eski denetim ve görev makbuzunu geçersiz kılar", async () => {
    const dir = project("changed-goal"), cfg = loadConfig(dir), spec = "# T-001\nScope: src/x.js";
    Object.assign(cfg, { kurulum: "tamam", check: { kind: "project" }, build: null, test: ["node", "--version"] });
    writeText(path.join(dir, cfg.docs.roadmap), "- [x] Tamam");
    const file = path.join(dir, "docs/INTENT.md");
    writeText(file, "İstek: ilk kaydı koru");
    const digest = checkDigest(cfg, spec);
    ok((await runChecks(cfg)).passed);
    eq(checkFinalForm(cfg).done, true);
    writeText(file + ".new", "İstek: taslak");
    eq(checkFinalForm(cfg).done, true);
    writeText(file, "İstek: son kaydı koru");
    eq(checkFinalForm(cfg).done, false);
    ok(checkDigest(cfg, spec) !== digest);
    ok((await runChecks(cfg)).passed);
    eq(checkFinalForm(cfg).done, true);
    writeJson(path.join(dir, ".evrim/intent-spec.json"), buildSpecLock({ request: "Kilitli karar" }).payload);
    eq(checkFinalForm(cfg).done, false);
});

test("kapsam: kaynak önerilerinin altına eklenen kullanıcı kararı ajana gider ve teslimi yeniden açar", async () => {
    const root = tmpDir("intent-tail"), file = path.join(root, "docs/INTENT.md");
    writeJson(path.join(root, ".evrim/config.json"), { kurulum: "tamam", check: { kind: "project" }, test: ["node", "--version"], finalForm: { criteria: ["cv check geçer"] } });
    const cfg = loadConfig(root);
    writeText(path.join(root, cfg.docs.roadmap), "- [x] Tekrarları temizle");
    writeText(path.join(root, cfg.tasks.dir, "T-001.md"), "Tekrarları kaldır");
    writeText(file, "İstek: İlk kaydı tut\n\n## Kaynak önerileri\n\n- Örnekleri karşılaştır.\n");
    const round = await runChecks(cfg);
    ok(round.passed && checkFinalForm(cfg).done);
    const digest = checkDigest(cfg, "Tekrarları kaldır");
    fs.appendFileSync(file, "\nEk karar: Boş kayıtları da at.\n");
    eq(delivered(cfg, round).totals.pass, 0);
    eq(checkFinalForm(cfg).done, false);
    ok(checkDigest(cfg, "Tekrarları kaldır") !== digest);
    ok(brief(cfg, "T-001").includes("Boş kayıtları da at"));
});

// --- C5: adaptive --lock (spec yan dosyası + SHA kilidi) ---

const quietErr = async (argv) => {
    const o = console.log, e = console.error; const logs = [], errs = [];
    console.log = (...a) => logs.push(a.join(" ")); console.error = (...a) => errs.push(a.join(" "));
    try { return { code: await cliMain(argv), out: logs.join("\n"), err: errs.join("\n") }; } finally { console.log = o; console.error = e; }
};

test("lock yükü (saf): buildSpecLock doğrulanır, kurcalama yakalanır, çelişi gerekçeli", () => {
    const built = buildSpecLock({ request: MEDIUM, answers: { users: 0, platform: 0 }, kind: "tool" });
    eq(built.locked, true, "açık sorusuz cevaplar kilitlenmeli");
    ok(/^[0-9a-f]{64}$/.test(built.payload.sha256) && /^[0-9a-f]{64}$/.test(built.payload.payloadSha256), "spec ve payload SHA-256 taşımalı");
    eq(verifySpecLock(built.payload), { ok: true, problems: [], sha256: built.payload.sha256, payloadSha256: built.payload.payloadSha256 }, "kendi yükü doğrulanmalı");

    const tamperedSpec = { ...built.payload, spec: built.payload.spec + "\nkurcalandı" };
    const v1 = verifySpecLock(tamperedSpec);
    eq(v1.ok, false, "spec kurcalaması yakalanmalı");
    ok(v1.problems.some((p) => p.includes("spec SHA-256")), "gerekçe spec SHA-256 demeli: " + v1.problems.join("; "));

    const tamperedAnswers = { ...built.payload, answers: { ...built.payload.answers, users: 1 } };
    const v2 = verifySpecLock(tamperedAnswers);
    eq(v2.ok, false, "cevap kurcalaması (özetsiz) yakalanmalı");
    ok(v2.problems.length >= 1, "kurcalama gerekçe taşımalı");

    const changed = buildSpecLock({ request: MEDIUM, answers: { users: 1, platform: 0 }, kind: "tool" });
    const conflict = specLockConflict(built.payload, changed.payload);
    eq(conflict.conflict, true, "farklı cevaplar çelişi olmalı");
    ok(conflict.reasons.some((r) => r.includes("cevaplar")), "çelişi gerekçesi cevap değişimini söylemeli: " + conflict.reasons.join("; "));
    eq(specLockConflict(built.payload, built.payload), { conflict: false, reasons: [] }, "aynı yük çelişi değil");
});

test("--lock yaşam döngüsü: yaz, aynısı geçsin, çelişide hata, bozuk kilitte fail-safe", async () => {
    const dir = project("adaptive-lock");
    const lockFile = path.join(dir, ".evrim", "intent-spec.json");
    const aFile = path.join(dir, "answers-a.json");
    const bFile = path.join(dir, "answers-b.json");
    writeJson(aFile, { answers: { users: 0, platform: 0 }, asked: ["users", "platform"] });
    writeJson(bFile, { answers: { users: 1, platform: 0 }, asked: ["users", "platform"] });

    const r1 = await quietErr(["intent", MEDIUM, "--adaptive", "--lock", "--json", "--answers-file", aFile, "--dir", dir]);
    eq(r1.code, 0, r1.err);
    const j1 = jsonOf(r1);
    eq(j1.specLock.written, true, "--lock ilk koşuda yazdığını söylemeli");
    eq(j1.specLock.file, ".evrim/intent-spec.json");
    ok(fs.existsSync(lockFile), "kilit yan dosyası .evrim/intent-spec.json olmalı");
    const saved = JSON.parse(readText(lockFile));
    eq(verifySpecLock(saved).ok, true, "yazılan kilit doğrulanmalı");
    eq(saved.request, MEDIUM);
    eq(saved.sha256, j1.specLock.sha256, "çıktıdaki SHA dosyayla aynı olmalı");
    ok(saved.spec.includes("[E:i1]"), "kilitli spec söylenmeyen ihtiyaçları taşımalı");
    const conflict = await quietErr(["intent", "Farklı proje", "--apply", "--dir", dir]);
    ok(conflict.code !== 0 && conflict.err.includes("KİLİTLİ SPEC"), "düz apply kilidi atlamamalı");
    ok(!fs.existsSync(path.join(dir, "docs/INTENT.md")));

    const r2 = await quietErr(["intent", MEDIUM, "--adaptive", "--json", "--answers-file", aFile, "--dir", dir]);
    eq(r2.code, 0, r2.err);
    eq(jsonOf(r2).specLock.written, false, "aynı koşu (lock'suz da) kilitli spec ile aynı geçmeli");

    for (const extra of [[], ["--lock"]]) {
        const rc = await quietErr(["intent", MEDIUM, "--adaptive", ...extra, "--json", "--answers-file", bFile, "--dir", dir]);
        ok(rc.code !== 0, "kilitle çelişen değişiklik hata vermeli (extra=" + extra.join(",") + ")");
        ok(rc.err.includes("KİLİTLİ SPEC İLE ÇELİŞİ"), "çelişide açık mesaj olmalı: " + rc.err);
        ok(rc.err.includes("cevaplar değişti"), "çelişi nedeni söylenmeli: " + rc.err);
        eq(JSON.parse(readText(lockFile)).sha256, saved.sha256, "çelişi kilidi değiştirmemeli");
    }

    writeText(lockFile, "{ bozuk json");
    const rBroken = await quietErr(["intent", MEDIUM, "--adaptive", "--json", "--answers-file", aFile, "--dir", dir]);
    ok(rBroken.code !== 0, "bozuk JSON kilit fail-safe olmalı");
    ok(rBroken.err.includes("KİLİT BOZUK") && rBroken.err.includes("kilitsiz devam edilmiyor"), "bozuk kilitte net mesaj: " + rBroken.err);

    writeJson(lockFile, { ...saved, spec: saved.spec + "\nkurcalandı" });
    const rTampered = await quietErr(["intent", MEDIUM, "--adaptive", "--lock", "--json", "--answers-file", aFile, "--dir", dir]);
    ok(rTampered.code !== 0, "kurcalanmış spec fail-safe olmalı");
    ok(rTampered.err.includes("KİLİT BOZUK"), "kurcalamada KİLİT BOZUK demeli: " + rTampered.err);

    writeJson(lockFile, { ...saved, answers: { ...saved.answers, users: 1 } });
    const rTamperedAnswers = await quietErr(["intent", MEDIUM, "--adaptive", "--json", "--answers-file", aFile, "--dir", dir]);
    ok(rTamperedAnswers.code !== 0 && rTamperedAnswers.err.includes("KİLİT BOZUK"), "kurcalanmış cevaplar fail-safe olmalı: " + rTamperedAnswers.err);

    writeJson(lockFile, saved);
    const rRestored = await quietErr(["intent", MEDIUM, "--adaptive", "--json", "--answers-file", aFile, "--dir", dir]);
    eq(rRestored.code, 0, "geri yüklenen kilit yeniden geçmeli: " + rRestored.err);
});

test("--lock yoksa davranış aynen: kilit dosyası oluşmaz, specLock alanı gelmez", async () => {
    const dir = project("adaptive-nolock");
    const r = await quietErr(["intent", MEDIUM, "--adaptive", "--json", "--dir", dir]);
    eq(r.code, 0, r.err);
    const j = jsonOf(r);
    ok(!("specLock" in j), "kilit yokken çıktı eski biçimde kalmalı");
    ok(!fs.existsSync(path.join(dir, ".evrim", "intent-spec.json")), "--lock'suz koşu kilit dosyası yazmamalı");
});

test("--lock kapıları: adaptive şartı, kök şartı, açık soruda kilit yazılmaması", async () => {
    const noAdaptive = await quietErr(["intent", MEDIUM, "--lock", "--json"]);
    ok(noAdaptive.code !== 0 && noAdaptive.err.includes("--lock yalnız --adaptive"), "adaptive'siz --lock açıkça reddedilmeli: " + noAdaptive.err);

    const bare = tmpDir("adaptive-lock-bare");
    const noRoot = await quietErr(["intent", MEDIUM, "--adaptive", "--lock", "--json", "--dir", bare]);
    ok(noRoot.code !== 0 && noRoot.err.includes("proje kökü bulunamadı"), "kök yokken --lock açıkça hata vermeli: " + noRoot.err);

    const dir = project("adaptive-lock-open");
    const emptyFile = path.join(dir, "answers-empty.json");
    writeJson(emptyFile, { answers: { users: "" }, asked: ["users"] });
    const openQ = await quietErr(["intent", MEDIUM, "--adaptive", "--lock", "--json", "--answers-file", emptyFile, "--dir", dir]);
    ok(openQ.code !== 0 && openQ.err.includes("açık sorular varken spec kilitlenemez"), "açık soruda kilit reddedilmeli: " + openQ.err);
    ok(!fs.existsSync(path.join(dir, ".evrim", "intent-spec.json")), "reddedilen kilit dosya bırakmamalı");
});
