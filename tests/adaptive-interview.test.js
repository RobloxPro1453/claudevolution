// Adaptif niyet mülakatı: karmaşıklık ölçümü, soru bütçesi, istekte
// cevaplanmış soruyu atlama, zımni ihtiyaç çıkarımı, SPEC kilidi ve
// [E:id] kapsam denetimi. Çevrimdışı, saf; dosya/ağ yok.
import { eq, ok, test } from "./harness.js";
import {
    MAX_OPTIONS,
    assessComplexity,
    extractImplicitNeeds,
    lockSpec,
    nextQuestion,
    verifyCoverage
} from "../core/intent/adaptive-interview.js";

const SIMPLE = "Bir not defteri yap.";
const MEDIUM = "Node.js ile bir CLI aracı; JSON dosyalarını CSV'ye dönüştürsün, belki klasör de seçilebilsin.";
const COMPLEX = "Windows ve macOS için Tauri + React + Rust ile masaüstü uygulaması; SQLite, şifreleme, rol tabanlı yetki, " +
    "Stripe ödeme, GitHub Actions ile dağıtım, belki bulut senkronu, emin değilim mobil de olabilir.";

// Mülakatı sonuna kadar oynatır: her soruya ilk seçeneği verir.
function simulate(request, { budget, answers = {}, limit = 20 } = {}) {
    const state = { answers: { ...answers }, asked: [], questionBudget: budget };
    const questions = [];
    for (let i = 0; i < limit; i++) {
        const q = nextQuestion(state, request);
        if (q.done) break;
        questions.push(q);
        state.asked.push(q.id);
        state.answers[q.id] = 0;
    }
    return questions;
}

// ---------------------------------------------------------------------------
// 1. Karmaşıklık ve soru bütçesi
// ---------------------------------------------------------------------------

test("assess: basit istekte sinyal yok, 1-2 soru", () => {
    const out = assessComplexity(SIMPLE);
    eq(out.level, "basit");
    eq(out.signals, { files: 0, tech: 0, uncertainty: 0, integration: 0, securityData: 0, platforms: 0 });
    ok(out.questionBudget >= 1 && out.questionBudget <= 2, "basit bütçe 1-2 olmalı: " + out.questionBudget);
});

test("assess: orta istekte 3-4 soru", () => {
    const out = assessComplexity(MEDIUM);
    eq(out.level, "orta");
    ok(out.questionBudget >= 3 && out.questionBudget <= 4, "orta bütçe 3-4 olmalı: " + out.questionBudget);
    ok(out.signals.files >= 2 && out.signals.tech >= 1, "dosya/teknoloji sinyali görünmeli");
});

test("assess: karmaşık istekte en çok 7, en az 5 soru", () => {
    const out = assessComplexity(COMPLEX);
    eq(out.level, "karmasik");
    ok(out.questionBudget >= 5 && out.questionBudget <= 7, "karmaşık bütçe 5-7 olmalı: " + out.questionBudget);
    ok(out.signals.platforms >= 2, "çoklu platform sinyali");
    ok(out.signals.integration >= 2 && out.signals.securityData >= 2, "entegrasyon ve güvenlik sinyali");
});

test("assess: aynı istek aynı sonucu verir, girdiyi değiştirmez", () => {
    const request = { toString: () => COMPLEX };
    const first = assessComplexity(COMPLEX);
    const second = assessComplexity(COMPLEX);
    eq(first, second, "belirlenimci olmalı");
    eq(assessComplexity(request), first, "metne çevrilebilen istek aynı sonucu vermeli");
    eq(assessComplexity(undefined).level, "basit", "boş istek basit");
});

// ---------------------------------------------------------------------------
// 2. Sıradaki soru
// ---------------------------------------------------------------------------

test("next: basit istekte tek soru sorar, seçenek sınırı 7", () => {
    const q = nextQuestion({ answers: {}, asked: [] }, SIMPLE);
    eq(q.done, false);
    eq(q.budget, 1);
    ok(typeof q.question === "string" && q.question.length > 0, "soru metni olmalı");
    ok(q.options.length >= 2 && q.options.length <= MAX_OPTIONS, "seçenek 1-7 arası");
    ok(typeof q.allowFreeText === "boolean", "allowFreeText boolean");
});

test("next: istekte cevaplanmış soru bir daha sorulmaz", () => {
    const questions = simulate("Windows için bir not defteri yap", { budget: 7 });
    const ids = questions.map((q) => q.id);
    ok(ids.length > 0, "en az bir soru sorulmalı");
    ok(!ids.includes("platform"), "Windows istekte söylendi, platform sorulmamalı");
    ok(!ids.includes("goal"), "not defteri isteği hedefi cevaplıyor");
});

test("next: answers içinde cevaplanmış soru atlanır", () => {
    const q = nextQuestion({ answers: { users: 0, platform: 0 }, asked: [], questionBudget: 7 }, "Bir uygulama yap");
    ok(q.done === false, "başka soru kalmalı");
    ok(q.id !== "users" && q.id !== "platform", "cevaplanmış soru sorulmamalı");
});

test("next: soru bütçesi dolunca done:true döner", () => {
    const state = { answers: {}, asked: [] };
    const first = nextQuestion(state, SIMPLE);
    eq(first.done, false);
    state.asked.push(first.id);
    state.answers[first.id] = 0;
    const second = nextQuestion(state, SIMPLE);
    eq(second.done, true, "basit istekte bütçe 1 soru");
    eq(second.question, null);
    eq(second.options, []);
    eq(second.allowFreeText, false);
});

test("next: 'X gibi' benzetmesinde kastedilen yan ayrı sorulur", () => {
    const q = nextQuestion({ answers: {}, asked: [] }, "Obsidian gibi bir not defteri olsun");
    eq(q.id, "like", "benzetme sorusu ilk gelmeli");
    ok(q.question.includes("Obsidian"), "soru benzetilen adı anmalı");
    ok(q.allowFreeText, "kendi cevabını yazabilmeli");
    ok(q.options.length <= MAX_OPTIONS);
});

test("next: tüm sorular en çok 7 seçenek, durum değişmez", () => {
    const requests = [SIMPLE, MEDIUM, COMPLEX, "Windows ve web için müşteri takip uygulaması, giriş ve API olsun"];
    for (const request of requests) {
        const state = { answers: {}, asked: [], questionBudget: MAX_OPTIONS };
        for (let i = 0; i < 20; i++) {
            const before = JSON.stringify(state);
            const q = nextQuestion(state, request);
            eq(JSON.stringify(state), before, "nextQuestion state'i değiştirmemeli");
            if (q.done) break;
            ok(q.options.length >= 1 && q.options.length <= MAX_OPTIONS, `${request}: seçenek sınırı aşıldı`);
            ok(!state.asked.includes(q.id), "soru tekrar sorulmamalı");
            state.asked.push(q.id);
            state.answers[q.id] = 0;
        }
        ok(state.asked.length >= 1, "en az bir soru sorulmalı");
        ok(state.asked.length <= MAX_OPTIONS, "bütçe üstü soru sorulmamalı");
    }
});

// ---------------------------------------------------------------------------
// 3. Zımni ihtiyaçlar
// ---------------------------------------------------------------------------

test("needs: veri tutan istekte kayıp, gizlilik ve geri alma çıkar", () => {
    const needs = extractImplicitNeeds("Notlarımı kaydeden şifreli bir not defteri uygulaması.", {});
    ok(needs.length >= 4, "birkaç ihtiyaç beklenir");
    const texts = needs.map((n) => n.text).join("\n");
    ok(texts.includes("kaybolmaz"), "veri kaybı ihtiyacı");
    ok(texts.includes("Gizli"), "gizlilik ihtiyacı");
    ok(texts.includes("geri alınabilir"), "geri alma ihtiyacı");
    eq(needs.map((n) => n.id), needs.map((_, i) => `E${i + 1}`), "kimlikler sıralı olmalı");
    for (const n of needs) {
        ok(n.confidence >= 0 && n.confidence <= 1, "güven 0-1: " + n.confidence);
        ok(n.why.length > 0, "gerekçe boş olamaz");
    }
});

test("needs: uydurma özellik eklemez, istekten çıkarılabileni yazar", () => {
    const needs = extractImplicitNeeds("Basit bir çizim programı yap.", {});
    const all = needs.map((n) => n.text).join("\n");
    ok(/boş sonuç/i.test(all), "boş/hata durumu beklenir");
    ok(/okunaklı/i.test(all), "arayüz varsa erişilebilirlik beklenir");
    ok(/çalıştırılıp kanıtlanır/i.test(all), "test/kanıt beklenir");
    ok(!/(ödeme|stripe|abonelik|webhook|api)/i.test(all), "istekte olmayan entegrasyon uydurulmamalı");
    for (const n of needs) ok(/istek |teslim|her teslim/.test(n.why), "gerekçe isteğe dayanmalı: " + n.why);
});

test("needs: veri bulutta derse çevrimdışı ihtiyacı düşer", () => {
    const request = "Windows için not defteri; veriler bulutta dursun";
    const needs = extractImplicitNeeds(request, { data: "Bulutta (hesap açar)" });
    ok(!needs.some((n) => /İnternet kesilince/i.test(n.text)), "bulut cevabı çevrimdışı ihtiyacını kaldırır");
    ok(!needs.some((n) => /tek \.exe/i.test(n.text)), "Windows tek başına tek dosya şartı koymaz");
    const offline = extractImplicitNeeds("Windows için not defteri", { data: "Sadece bu bilgisayarda (dosya/SQLite)" });
    ok(offline.some((n) => /İnternet kesilince/i.test(n.text)), "yerel veride çevrimdışı ihtiyacı kalır");
});

// ---------------------------------------------------------------------------
// 4. SPEC kilidi ve kapsam tavanı
// ---------------------------------------------------------------------------

test("lock: emin değilim güvenli varsayılanla geçilir, kilidi bloklamaz", () => {
    const needs = extractImplicitNeeds(SIMPLE, {});
    const out = lockSpec({
        request: SIMPLE,
        answers: { users: "Emin değilim" },
        needs,
        scope: { v1: "not ekle", v2: ["etiket", "etiket"] },
        unsureAsDefault: true
    });
    eq(out.locked, true, "varsayılanla geçilen soru kilidi bloklamaz");
    ok(/^[0-9a-f]{64}$/.test(out.sha256), "kilitli spec SHA-256 taşımalı");
    eq(out.openQuestions, [], "emin değilim açık soru olmamalı");
    ok(out.defaultedQuestions.length >= 1, "varsayılanla geçildi listelenmeli");
    ok(out.defaultedQuestions.some((q) => /Kim kullanacak/u.test(q) && /Sadece ben/u.test(q)), "varsayılan soruya uygun olmalı: " + out.defaultedQuestions.join("; "));
    eq(out.scopeCeiling, { v1: ["not ekle"], v2: ["etiket"] }, "kapsam tavanı normalize edilmeli");
    ok(out.spec.includes("[E:") && out.spec.includes("Varsayılanla geçildi"), "spec ihtiyaç ve varsayılan bölümünü taşımalı");
    const blocked = lockSpec({
        request: SIMPLE,
        answers: { users: "Emin değilim" },
        needs,
        scope: { v1: "not ekle" },
        unsureAsDefault: false
    });
    eq(blocked.locked, false, "unsureAsDefault:false eski davranışı korur");
    eq(blocked.sha256, null);
    ok(blocked.openQuestions.some((q) => /Kim kullanacak/u.test(q)), "seçenek kapalıyken açık soru listelenmeli");
});

test("lock: tüm cevaplar kapalıyken SHA-256 ve locked:true", () => {
    const request = "Not defteri";
    const needs = [{ id: "E1", text: "veri kaybolmaz" }, { id: "E2", text: "geri alınabilir" }];
    const plan = needs.map((n) => `- [E:${n.id}] ${n.text}`).join("\n");
    const args = {
        request,
        answers: { users: 0, platform: 0, data: 0 },
        needs,
        scope: { v1: ["not ekle"], plan }
    };
    const out = lockSpec(args);
    eq(out.locked, true);
    ok(/^[0-9a-f]{64}$/.test(out.sha256), "64 haneli SHA-256 beklenir");
    eq(lockSpec(args).sha256, out.sha256, "aynı girdi aynı mührü verir");
    ok(out.spec.includes("Sadece ben"), "seçenek indeksi okunabilir cevaba çevrilmeli");
    ok(out.spec.includes("- [E:E1]"), "kapsam maddeleri spec'te");
});

test("lock: plan [E:] eksiği coverageOk:false, onay durur", () => {
    const out = lockSpec({
        request: "Not defteri",
        answers: { users: 0 },
        needs: [{ id: "E1", text: "a" }, { id: "E2", text: "b" }],
        scope: { v1: ["a"], plan: "- [E:E1] a" }
    });
    eq(out.locked, true, "soru kapalıysa kilit açılmaz");
    eq(out.coverageOk, false, "eksik kapsam onayı durdurur");
    eq(out.coverage.missingIds, ["E2"]);
});

test("lock: plan yokken spec kendi kapsamını taşır, coverage tam", () => {
    const needs = extractImplicitNeeds("Not defteri", {});
    const out = lockSpec({ request: "Not defteri", answers: {}, needs, scope: {} });
    eq(out.coverageOk, true);
    for (const n of needs) ok(out.spec.includes(`[E:${n.id}]`), `spec ${n.id} maddesini içermeli`);
});

// ---------------------------------------------------------------------------
// 5. Kapsam denetimi
// ---------------------------------------------------------------------------

test("verifyCoverage: eksik ve kapsanan kimlikleri ayırır", () => {
    const out = verifyCoverage("[E:E1] a\n[E:E3] c", [{ id: "E1" }, { id: "E2", text: "b" }, { id: "E3" }]);
    eq(out.ok, false);
    eq(out.covered, ["E1", "E3"]);
    eq(out.missingIds, ["E2"]);
    eq(out.missing[0].text, "b");
});

test("verifyCoverage: metin kimliği kabul eder, yinelenen kimliği bir kez sayar", () => {
    eq(verifyCoverage("[E:E1] a", ["E1"]), { ok: true, covered: ["E1"], missing: [], missingIds: [] });
    eq(verifyCoverage("[E:E1] a", [{ id: "E1" }, { id: "E1" }]), { ok: true, covered: ["E1"], missing: [], missingIds: [] });
    eq(verifyCoverage("boş plan", [{ id: "E1" }]).ok, false);
    eq(verifyCoverage(undefined, ["E1"]).ok, false);
});
