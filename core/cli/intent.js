// cv intent "<istek>" [--kind <tür>] [--apply] [--json] [--adaptive] [--lock] [--answers-file <json>] | coverage [--delivered] | kinds
// The subtext engine (core/intent/README.md): the unsaid part of a short request, as a card.
// --adaptive: complexity budget (assessComplexity/questionBudget) caps the unanswered questions asked
//   (effective = min(unanswered, budget); simple 1-2, complex <=7), the first batch (<=3) comes from
//   nextQuestion; "don't know" answers fall back to the safe default that fits the question.
// --answers-file <json>: {answers, asked} (or a flat answer map) feeds the interview state; the next
//   question(s) after those answers are returned. --lock (--adaptive ile) kesinleşen spec'i
//   .evrim/intent-spec.json'a SHA-256 kilidiyle yazar; kilit dosyası varken sonraki adaptive
//   koşular kilitli spec ile çelişen değişiklikte ve kilit bozulmuşsa hata verir (sessiz geçme yok,
//   kilitsiz devam yok). --apply writes docs/INTENT.md (never over an existing
//   one: .new beside it) and fills check.selfTest.steps and finalForm.criteria in .evrim/config.json
//   only where they are empty (the owner's values stay).
import path from "node:path";
import process from "node:process";
import { exists, readJson, readText, writeJson, writeText } from "../lib/util.js";
import { CONFIG_REL, findRoot, PKG_ROOT } from "../lib/config.js";
import { project } from "./_project.js";
import { renderSelection } from "../skills/select.js";
import { projectSelection, saveSelection } from "../skills/selection-state.js";
import { card, coverage, delivered, kinds, renderDelivered, renderIntent } from "../intent/intent.js";
import { BANK_IDS, MAX_QUESTIONS, assessComplexity, buildSpecLock, extractImplicitNeeds, isUnsureAnswer, nextQuestion, safeDefaultFor, specLockConflict } from "../intent/adaptive-interview.js";
import { acceptanceExample, exampleConflict, incompleteExample, loadSpecLock, SPEC_LOCK_FILE } from "../intent/scope.js";
import { lastRound } from "../check/check.js";
import { suggest } from "../stack/stack.js";
import { deliveryGuidance, deliveryTime } from "../intent/delivery.js";

// --answers-file <json>: nested {answers, asked} / {state:{...}} or a flat answer map.
function loadAnswersFile(p) {
    if (typeof p !== "string" || !p.trim()) throw new Error("kullanım: --answers-file <json> (cevapları içeren dosya yolu gerekli)");
    const full = path.resolve(process.cwd(), p);
    const data = readJson(full, null);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error(`--answers-file okunamadı ya da JSON nesnesi değil: ${p}`);
    const src = data.state && typeof data.state === "object" && !Array.isArray(data.state) ? data.state : data;
    let answers = {};
    if (src.answers && typeof src.answers === "object" && !Array.isArray(src.answers)) answers = { ...src.answers };
    else {
        answers = { ...src };
        delete answers.answers; delete answers.asked; delete answers.questionBudget; delete answers.state;
    }
    const askedSrc = Array.isArray(src.asked) ? src.asked : Array.isArray(data.asked) ? data.asked : [];
    return { answers, asked: askedSrc.map((x) => String(x)) };
}

// "Bilmiyorum / emin değilim" cevabı soruya uygun güvenli varsayılana çevrilir:
// kart sorusunda kartın kendi varsayılanı, banka sorusunda safeDefault.
function resolveAnswers(raw, c) {
    const out = {};
    for (const [id, value] of Object.entries(raw || {})) {
        if (isUnsureAnswer(value)) {
            const cardQ = (c.questions || []).find((q) => q.id === id);
            const cardDefault = cardQ && Array.isArray(cardQ.options) && cardQ.default !== undefined && cardQ.options[cardQ.default] !== undefined
                ? cardQ.options[cardQ.default] : null;
            out[id] = cardDefault ?? safeDefaultFor(id, c.request, c.target) ?? value;
        } else out[id] = value;
    }
    return out;
}

// nextQuestion'ı simüle ederek bir parti soru toplar (girdi değiştirilmez).
function collectNext(state, request, limit, budgetOverride) {
    if (!(limit > 0)) return [];
    const sim = {
        target: state.target,
        answers: { ...(state.answers || {}) },
        asked: [...(state.asked || [])],
        questionBudget: budgetOverride !== undefined ? budgetOverride : state.questionBudget,
        ...(Array.isArray(state.exclude) && state.exclude.length ? { exclude: [...state.exclude] } : {})
    };
    const out = [];
    while (out.length < limit) {
        const q = nextQuestion(sim, request);
        if (q.done || !q.id) break;
        out.push(q);
        sim.asked.push(q.id);
    }
    return out;
}

// Söylenmeyen ama beklenen ihtiyaçlar i1, i2... kimliğiyle alt bölümde:
// coverage regex'i (/\[E:([\w-]+)\]/) [E:i1] biçimini de yakalar.
function implicitNeedsFor(request, answers) {
    return extractImplicitNeeds(request, answers).map((n, i) => ({ id: `i${i + 1}`, text: n.text, confidence: n.confidence, why: n.why }));
}

function renderWithImplicit(c, answers, implicit) {
    const md = renderIntent(c, answers);
    if (!implicit.length) return md;
    const section = [
        `## Söylenmeyen ama beklenen`,
        ``,
        ...implicit.map((n) => `- [E:${n.id}] ${n.text}`),
        ``
    ].join("\n");
    return md.includes("## Ölçüm") ? md.replace("## Ölçüm", `${section}## Ölçüm`) : `${md}\n${section}`;
}

// --lock fazı: kesinleşen spec yan dosyaya (.evrim/intent-spec.json) SHA-256
// kilidiyle yazılır. Kilit dosyası varken her adaptive koşu önce bütünlüğü
// doğrular (bozuksa kilitsiz devam edilmez), sonra aday spec'i kilitli spec
// ile karşılaştırır (çelişide sessiz geçilmez). Kilit yokken ve --lock
// istenmemişse mevcut davranış aynen korunur.
function resolveProjectRoot(args) {
    return findRoot(typeof args.dir === "string" ? path.resolve(args.dir) : process.cwd());
}

function handleSpecLock(args, request, answers, needs, cardKind) {
    const wantLock = !!args.lock;
    const root = resolveProjectRoot(args);
    if (!root) {
        if (wantLock) throw new Error(`--lock için proje kökü bulunamadı (${CONFIG_REL} yok): önce cv init`);
        return null;
    }
    const existing = loadSpecLock(root);
    const candidate = buildSpecLock({ request, answers, needs, kind: cardKind });
    if (existing) {
        const { conflict, reasons } = specLockConflict(existing, candidate.payload);
        if (conflict) {
            throw new Error(`KİLİTLİ SPEC İLE ÇELİŞİ: bu koşunun spec'i ${SPEC_LOCK_FILE} kilidinden farklı (${reasons.join("; ")}); kilitli spec (SHA-256 ${String(existing.sha256).slice(0, 16)}…) değiştirilmedi ve koşu durduruldu. Farklı bir spec isteniyorsa kilidi bilinçli kaldırın (dosyayı silin) ve --lock ile yeniden kilitleyin.`);
        }
        return { file: SPEC_LOCK_FILE, sha256: existing.sha256, payloadSha256: existing.payloadSha256, written: false };
    }
    if (!wantLock) return null;
    if (!candidate.locked) {
        throw new Error(`--lock: açık sorular varken spec kilitlenemez — ${candidate.openQuestions.join("; ")}; önce cevaplayın, kilit dosyası yazılmadı.`);
    }
    writeJson(path.join(root, ".evrim", "intent-spec.json"), candidate.payload);
    return { file: SPEC_LOCK_FILE, sha256: candidate.sha256, payloadSha256: candidate.payloadSha256, written: true };
}

export async function run(args) {
    const [sub, ...rest] = args._;
    if (sub === "kinds") { for (const k of kinds()) console.log(`${k.id.padEnd(8)} ${k.title} — ${k.expectations.length} beklenti, ${k.questions.length} soru`); return 0; }
    if (sub === "coverage") {
        const cfg = project(args);
        // --delivered is a report, not a gate: exit 0 always.
        if (args.delivered) {
            const round = lastRound(cfg);
            const d = delivered(cfg, round);
            if (args.json) { console.log(JSON.stringify(d)); return 0; }
            if (!round) console.log("Henüz denetim turu yok: cv check (aşağıdaki ölçütlerin hepsi denenmedi)");
            console.log(renderDelivered(d));
            return 0;
        }
        const c = coverage(cfg);
        if (!c.hasIntent) { console.log("docs/INTENT.md yok: önce cv intent \"<istek>\" --apply"); return 1; }
        const lines = [];
        if (c.missing.length) lines.push(`KAPSAM EKSİK: ${c.missing.length}/${c.ids.length} madde planda yok → ${c.missing.map((m) => `[E:${m}]`).join(", ")}\nPlan (ROADMAP ya da tarifler) bu maddeleri anmadan onaylanmaz.`);
        if (c.placeholders && c.placeholders.length) lines.push(`ŞABLON BOŞ: INTENT.md'de ${c.placeholders.length} doldurulmamış «...» alanı var → ${c.placeholders.join(", ")}\n"Anladığım şu" bölümü konuşmadan doldurulmadan kapsam tamam sayılmaz (OTOPSI §10).`);
        if (!lines.length) lines.push(`KAPSAM TAMAM: ${c.ids.length}/${c.ids.length} madde planda.`);
        console.log(lines.join("\n"));
        return (c.missing.length || (c.placeholders && c.placeholders.length)) ? 1 : 0;
    }
    const request = [sub, ...rest].filter(Boolean).join(" ");
    if (!request) throw new Error("kullanım: cv intent \"<istek>\" [--kind tür] [--apply] [--adaptive] [--lock] [--answers-file json] | coverage | kinds");
    if (args.lock && !args.adaptive) throw new Error("--lock yalnız --adaptive ile kullanılır: cv intent \"<istek>\" --adaptive --lock [--answers-file json]");
    const projectRoot = resolveProjectRoot(args);
    const dir = projectRoot || (typeof args.dir === "string" ? path.resolve(args.dir) : process.cwd());
    const c = card(request, { kind: typeof args.kind === "string" ? args.kind : null, root: dir });
    const selection = (!args.json || args.apply || args.sources) && projectSelection(projectRoot, request, { dir, target: c.target, lang: args.lang });
    if (args.sources) c.selection = selection;
    const guidance = selection && renderSelection(selection);
    const sourceBlock = guidance ? `\n\n## Kaynak önerileri\n\n${guidance}\n` : "";
    // A request made at the tool's own prompt should not inherit its test runner.
    const implicitPackage = typeof args.dir !== "string" && path.relative(PKG_ROOT, dir) === "";
    const s = suggest(request, implicitPackage ? null : dir, c.target);
    const time = deliveryTime(request);
    if (time.deadlineSeconds) c.deadlineSeconds = time.deadlineSeconds;
    if (time.targetSeconds) c.targetSeconds = time.targetSeconds;
    const delivery = deliveryGuidance(time);
    const answersFile = args["answers-file"] ?? args.answersFile;
    let answers = {};
    let fileAsked = [];
    if (answersFile !== undefined) {
        const loaded = loadAnswersFile(answersFile);
        answers = resolveAnswers(loaded.answers, c);
        fileAsked = loaded.asked;
    }
    const example = acceptanceExample(answers);
    if ((args.apply || args.lock) && incompleteExample(answers)) throw new Error("Kabul örneği için input ve expected metinlerini birlikte verin.");
    if (example && args.apply && projectRoot) {
        if ([answers.input, answers.expected].some(v => v.length > 16000 || v.includes("\0"))) throw new Error("check.example için en fazla 16000 karakterlik, NUL içermeyen metin kullanın.");
        if (exampleConflict(readJson(path.join(projectRoot, CONFIG_REL), {}), answers)) throw new Error("Kabul örneği check.example veya finalForm.criteria ile çelişiyor. Geçerli örneği netleştirin.");
    }
    if (example) c.acceptance.unshift(example);
    let complexity = null;
    let budget = null;
    let unanswered = null;
    let effective = null;
    let nextBatch = [];
    let implicit = [];
    let specLockInfo = null;
    if (args.adaptive) {
        complexity = assessComplexity(request);
        budget = complexity.questionBudget;
        const cardHasLike = c.questions.some((q) => q.id === "like");
        const seededAsked = [...new Set([...fileAsked, ...Object.keys(answers).filter((id) => BANK_IDS.has(id) || id === "like")])];
        const state = {
            target: c.target,
            answers: { ...answers },
            asked: seededAsked,
            questionBudget: budget,
            // Karttaki like sorusu kalır; banka like sorusu iki kez çıkmaz.
            ...(cardHasLike ? { exclude: ["like"] } : {})
        };
        // Cevapsız banka sorusu sayısı (bütçesiz havuz, en çok MAX_QUESTIONS):
        // etkili soru sayısı bununla bütçenin küçüğü.
        unanswered = collectNext(state, request, MAX_QUESTIONS, MAX_QUESTIONS).length;
        effective = Math.min(unanswered, budget);
        nextBatch = collectNext(state, request, Math.min(3, effective));
    }
    if (args.adaptive || (args.apply && projectRoot && exists(path.join(projectRoot, SPEC_LOCK_FILE)))) {
        implicit = c.target.check === "window" ? implicitNeedsFor(request, answers) : c.expectations.map((e, i) => ({
            id: `i${i + 1}`, text: e.text, why: c.title
        }));
        specLockInfo = handleSpecLock(args, request, answers, implicit, c.kind);
    }
    // --apply writes (extracted so --json --apply writes first, then prints JSON with `applied`;
    // previously the json branch returned before apply and silently skipped the write).
    function applyIntent() {
        const root = projectRoot;
        if (!root) throw new Error("burada claudevolution kurulu değil: önce cv init");
        const file = path.join(root, "docs", "INTENT.md");
        const target = exists(file) ? file + ".new" : file;
        const decisions = `\n\n## Teslim kararı\n\n${s.stack} — ${s.why}\n${delivery}\n`;
        writeText(target, (args.adaptive && c.target.check === "window" ? renderWithImplicit(c, answers, implicit) : renderIntent(c, answers)) + decisions + sourceBlock);
        if (selection) saveSelection(root, request, selection);
        const cfgFile = path.join(root, CONFIG_REL), own = readJson(cfgFile, null);
        let healthWritten = false;
        if (own && target === file) {
            own.check = own.check || {};
            if (example && !own.check.example) own.check.example = { input: answers.input, expected: answers.expected };
            if ((!own.check.kind || own.check.kind === "auto") && !own.check.program && c.target.check !== "window") own.check.kind = c.target.check;
            own.check.selfTest = own.check.selfTest && typeof own.check.selfTest === "object" ? own.check.selfTest : {};
            if (!(own.check.selfTest.steps || []).length) own.check.selfTest.steps = c.selfTestSteps;
            own.finalForm = own.finalForm || {};
            // K40: no "Tek .exe" criterion is injected — single-file portability is not a quality bar
            // (the bar is enterprise-grade product quality; DLLs/files shipped with the product are free).
            if (!(own.finalForm.criteria || []).length) own.finalForm.criteria = [...c.acceptance, "cv check geçer"];
            else if (example && !own.finalForm.criteria.some(line => line.includes("[E:owner-example]"))) own.finalForm.criteria.push(example);
            // Web stack (rust-tauri): wire the health check in automatically. The kind:"web" gate (D3) and the
            // BITTI gate both consume finalForm.verifyCmd (config: null | metin | ["program", ...]); tests/health.js
            // comes with the project template. Only where empty, like the fields above: the owner's value stays.
            if (s.stack === "rust-tauri" && c.target.check === "window") {
                if (!own.finalForm || typeof own.finalForm !== "object" || Array.isArray(own.finalForm)) own.finalForm = {};
                const vc = own.finalForm.verifyCmd;
                if (vc == null || vc === "" || (Array.isArray(vc) && vc.length === 0)) {
                    own.finalForm.verifyCmd = ["node", "tests/health.js"];
                    healthWritten = true;
                }
            }
            writeJson(cfgFile, own);
        }
        return { root, target, file, healthWritten };
    }
    if (args.json) {
        if (args.apply) {
            const applied = applyIntent();
            const rel = path.relative(applied.root, applied.target).split(path.sep).join("/");
            if (!args.adaptive) { console.log(JSON.stringify({ ...c, stack: s, applied: rel })); return 0; }
            const outJsonApplied = {
                ...c,
                stack: s,
                complexity,
                questionBudget: budget,
                unansweredQuestions: unanswered,
                effectiveQuestions: effective,
                answers,
                implicitNeeds: implicit,
                next: nextBatch,
                nextQuestion: nextBatch[0] ?? null,
                applied: rel
            };
            if (specLockInfo) outJsonApplied.specLock = specLockInfo;
            console.log(JSON.stringify(outJsonApplied));
            return 0;
        }
        if (!args.adaptive) { console.log(JSON.stringify({ ...c, stack: s })); return 0; }
        const outJson = {
            ...c,
            stack: s,
            complexity,
            questionBudget: budget,
            unansweredQuestions: unanswered,
            effectiveQuestions: effective,
            answers,
            implicitNeeds: implicit,
            next: nextBatch,
            nextQuestion: nextBatch[0] ?? null
        };
        if (specLockInfo) outJson.specLock = specLockInfo;
        console.log(JSON.stringify(outJson));
        return 0;
    }
    if (delivery) console.log(delivery);
    if (guidance) console.log(guidance);
    if (args.adaptive) {
        console.log(c.target.check === "window" ? renderWithImplicit(c, answers, implicit) : renderIntent(c, answers));
        console.log(`Yığın önerisi: ${s.stack} — ${s.why}`);
        console.log(`Karmaşıklık: ${complexity.level} (skor ${complexity.score}), soru bütçesi ${budget}, etkili soru ${effective} (cevapsız ${unanswered}).`);
        if (specLockInfo) console.log(`Kilitli spec: ${specLockInfo.file} (SHA-256 ${String(specLockInfo.sha256).slice(0, 16)}…) ${specLockInfo.written ? "yazıldı." : "doğrulandı; bu koşu kilitli spec ile aynı."}`);
        console.log(nextBatch.length
            ? `\nSıradaki sorular (${nextBatch.length}, ilk parti en çok 3):\n${nextBatch.map((q) => `- ${q.question} [${q.id}]${q.safeDefault ? ` (bilmiyorum derseniz: ${q.safeDefault})` : ""}`).join("\n")}`
            : "\nSıradaki soru yok: bütçe doldu ya da hepsi cevaplı.");
        const ask = c.questions.filter((q) => q.answered === null && answers[q.id] === undefined);
        const shown = ask.slice(0, budget);
        console.log(ask.length ? `\nKartta sorulacak (${shown.length}, bütçe içinde): ${shown.map((q) => q.id).join(", ")}` : "\nKartta sorulacak soru yok: hepsi istekte cevaplı ya da varsayılanla.");
    } else {
        console.log(renderIntent(c, answers));
        console.log(`Yığın önerisi: ${s.stack} — ${s.why}`);
        const ask = c.questions.filter((q) => q.answered === null);
        console.log(ask.length ? `\nSorulacak (${ask.length}, seçenekli, 1-3'lük partiler): ${ask.map((q) => q.id).join(", ")}` : "\nSorulacak soru yok: hepsi istekte cevaplı ya da varsayılanla.");
    }
    if (!args.apply) { console.log("Yazmak için: --apply"); return 0; }
    const applied = applyIntent();
    console.log(`\nYazıldı: ${path.relative(applied.root, applied.target)}${applied.target !== applied.file ? " (var olan INTENT.md'ye dokunulmadı)" : ""}; config: check.selfTest.steps ve finalForm.criteria (boşsa) dolduruldu.${applied.healthWritten ? " Web yığında finalForm.verifyCmd (node tests/health.js) de yazıldı." : ""}`);
    return 0;
}
