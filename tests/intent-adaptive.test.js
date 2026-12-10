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
import { card, coverage, renderIntent } from "../core/intent/intent.js";
import { suggest } from "../core/stack/stack.js";
import { assessComplexity, lockSpec, nextQuestion, safeDefaultFor } from "../core/intent/adaptive-interview.js";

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
