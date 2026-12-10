// Yapısal evrim önericisi (C12): ledger, bench ölçümü ve efficiency-lab çıktılarından
// yapısal (dal/aç, dosyayı böl, adayı ele...) öneriler üretir — metin + kanıt + gerekçe.
// Bu modül SAF bir fonksiyondur: dosya/git/ağ okumaz, yazmaz, tarih/sıra üretmez,
// girdiyi değiştirmez. Hiçbir şeyi OTOMATİK UYGULAMAZ: her öneride ve raporda
// `applied: false` / `autoApply: false` sabittir; uygulama, sahibin ayrıca açacağı
// `evrim/<ad>` dalı ve `cv evolve` kapısından geçer. CLI sarmalayıcısı
// (core/cli/evolve.js, `cv evolve propose`) girdiyi diskten toplayıp bu fonksiyonu çağırır.
import { paretoReport, reflectTraces, shouldStop } from "./efficiency-lab.js";

const SEVERITY_RANK = { high: 0, medium: 1, low: 2 };
const text = (v) => (v === null || v === undefined ? "" : String(v).trim());
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const round = (v, places = 6) => {
    const f = 10 ** places;
    return Math.round(v * f) / f;
};
const asList = (v) => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

// Derin eşitlik (A5 semantiği varsayılır): farklı nesneler değil, aynı içerik "aynı"dır.
// String() zorlaması kullanılmaz — [1,2] ile "1,2" ya da farklı nesneler aynı sanılmaz.
export function structuralEqual(a, b) {
    if (Object.is(a, b)) return true;
    if (typeof a !== typeof b || a === null || b === null) return false;
    if (Array.isArray(a) || Array.isArray(b)) {
        return Array.isArray(a) && Array.isArray(b) && a.length === b.length
            && a.every((v, i) => structuralEqual(v, b[i]));
    }
    if (typeof a === "object") {
        const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
        return ka.length === kb.length && ka.every((k, i) => k === kb[i] && structuralEqual(a[k], b[k]));
    }
    return false;
}

// Kanıt/dedup sıralaması için deterministik temsile çevirme (anahtarlar sıralı).
function stableKey(v) {
    if (Array.isArray(v)) return `[${v.map(stableKey).join(",")}]`;
    if (v && typeof v === "object") {
        return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableKey(v[k])}`).join(",")}}`;
    }
    const s = JSON.stringify(v);
    return s === undefined ? "undefined" : s;
}

function candidateLabel(candidate, index) {
    const c = obj(candidate);
    const id = text(c.id ?? c.name ?? c.component ?? c.round);
    return id || `#${index}`;
}

function sizeAdvice(key) {
    if (key === "codeLines") return "büyüyen modülü bölmeyi ya da ölü kodu/tekrarı çıkarmayı ayrı bir evrim dalında dene";
    if (key === "skillLines") return "beceri metinlerindeki tekrarı birleştirmeyi ya da lüzumsuz satırları çıkarmayı dene";
    if (key === "templateLines") return "şablonlardaki tekrarı ortak parçaya taşımayı ya da gereksiz şablon satırlarını çıkarmayı dene";
    return "büyüyen alanı gözden geçir: bölme, kısaltma ya da ölü içeriği çıkarma adayını ayrı bir evrim dalında dene";
}

// ---------------------------------------------------------------------------
// Girdi kaynakları (hepsi isteğe bağlı; eksik kaynak = sıfır sayılır, hata değil)
// ---------------------------------------------------------------------------

function ledgerRows(input) {
    const raw = input.ledger ?? input.spendLedger ?? input.spend ?? [];
    if (Array.isArray(raw)) return raw.filter((r) => r && typeof r === "object");
    if (raw && typeof raw === "object") return asList(raw.rows).filter((r) => r && typeof r === "object");
    return [];
}

function measurementOf(input) {
    const m = input.measurement ?? input.bench ?? input.measure ?? null;
    if (!m || typeof m !== "object") return null;
    // {gates,worse,better} doğrudan compare() çıktısı olabilir.
    if (Array.isArray(m.gates) || Array.isArray(m.worse)) return { compare: m, result: obj(m.result), baseline: obj(m.baseline) };
    const compare = obj(m.compare);
    const hasCompare = Array.isArray(compare.gates) || Array.isArray(compare.worse);
    return {
        compare: hasCompare ? compare : null,
        result: obj(m.result ?? (m.A || m.B || m.sizes ? m : null) ?? input.result),
        baseline: obj(m.baseline ?? input.baseline),
    };
}

function traceSummaries(lab) {
    const raw = lab.traces ?? lab.traceSummaries ?? lab.summaries ?? [];
    if (Array.isArray(raw)) return reflectTraces(raw).summaries;
    if (raw && typeof raw === "object" && Array.isArray(raw.summaries)) return raw.summaries;
    return [];
}

function roundsOf(lab) {
    const raw = lab.rounds ?? lab.history ?? [];
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === "object" && Array.isArray(raw.rounds)) return raw.rounds;
    return [];
}

function conflictsOf(lab) {
    const out = [];
    const seen = new Set();
    const pushAll = (list) => {
        for (const c of asList(list)) {
            const conflict = obj(c);
            if (!text(conflict.component) && conflict.component !== 0) continue;
            const key = stableKey(conflict);
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(conflict);
        }
    };
    pushAll(lab.conflicts);
    for (const merge of asList(lab.merges)) pushAll(obj(merge).conflicts);
    return out;
}

function paretoOf(lab, opts) {
    const prepared = obj(lab.paretoReport ?? lab.pareto ?? lab.report);
    if (Array.isArray(prepared.front) || Array.isArray(prepared.dominated)) return prepared;
    const candidates = lab.candidates;
    const objectives = lab.objectives ?? opts.objectives;
    if (Array.isArray(candidates) && Array.isArray(objectives) && objectives.length) {
        return paretoReport(candidates, objectives, { hardFloor: lab.hardFloor ?? opts.hardFloor });
    }
    return null;
}

// ---------------------------------------------------------------------------
// Ana saf fonksiyon
// ---------------------------------------------------------------------------

// input: {ledger, measurement|{result,baseline}|compare çıktısı, lab:{...}}
// opts: {sizeGrowthThreshold=.05, spendShareThreshold=.5, repeatedErrorThreshold=2,
//        maxSpend, stop:{maxRounds,patience,minDelta,budget}, hardFloor, objectives, limit}
export function proposeStructural(input = {}, opts = {}) {
    const src = obj(input);
    const o = obj(opts);
    const proposals = [];
    const add = (kind, severity, title, proposal, rationale, evidence) => {
        proposals.push({ kind, severity, title, proposal, rationale, evidence: evidence.map((e) => obj(e)) });
    };

    // --- 1. Ölçüm (bench): kapılar, sonra boyut büyümesi (compare ile aynı eşik) ---
    const measurement = measurementOf(src);
    let gateTexts = [];
    if (measurement) {
        if (measurement.compare) {
            gateTexts = asList(measurement.compare.gates).map(text).filter(Boolean);
            for (const worse of asList(measurement.compare.worse).map(text).filter(Boolean)) {
                const key = worse.split(/\s+/)[0] || "boyut";
                add("bench-size-growth", "medium",
                    `${key} büyüdü`,
                    `${sizeAdvice(key)}. Değişikliği uygulamadan önce evrim dalı aç; ölçüm takımına (bench/) dokunma.`,
                    "Ölçüm, kapılar tutarken bile büyümeyi kötü sayıyor; büyüme gerekçesiz kalırsa sonraki evrimler de kazandırmadan şişer.",
                    [{ key, detail: worse }]);
            }
        } else {
            const { result, baseline } = measurement;
            if (result.A && result.A.ok === false) gateTexts.push(`Kat A: ${result.A.passed}/${result.A.total} test`);
            if (result.B && finite(result.B.passed) && finite(result.B.total) && result.B.passed !== result.B.total) {
                const failed = asList(result.B.failed).map((f) => text(obj(f).id) || "?").join(", ");
                gateTexts.push(`Kat B: ${result.B.passed}/${result.B.total} senaryo${failed ? ` (${failed})` : ""}`);
            }
            if (result.C) {
                if (result.C.status === "olculemedi") gateTexts.push("Kat C: ölçülemedi");
                else if (finite(result.C.trapViolations) && result.C.trapViolations > 0) gateTexts.push(`Kat C: tuzak ihlali ${result.C.trapViolations}`);
            }
            const threshold = finite(o.sizeGrowthThreshold) ? o.sizeGrowthThreshold : 0.05;
            for (const key of Object.keys(obj(result.sizes)).sort()) {
                const base = baseline.sizes?.[key], cur = result.sizes[key];
                if (!finite(base) || !finite(cur) || base <= 0) continue;
                const change = (cur - base) / Math.max(base, 1);
                if (change > threshold) {
                    add("bench-size-growth", "medium",
                        `${key} büyüdü`,
                        `${sizeAdvice(key)}. Değişikliği uygulamadan önce evrim dalı aç; ölçüm takımına (bench/) dokunma.`,
                        "Ölçüm, kapılar tutarken bile büyümeyi kötü sayıyor; büyüme gerekçesiz kalırsa sonraki evrimler de kazandırmadan şişer.",
                        [{ key, baseline: base, current: cur, change: round(change, 4) }]);
                }
            }
        }
        if (gateTexts.length) {
            add("bench-gate", "high",
                "Ölçüm kapısı kırıldı",
                "Önce kırılan kapının nedenini bul ve düzeltmeyi ayrı bir evrim dalında hazırla; kapı yeşil olmadan bu yapıyı main'e alma.",
                "Kapı kırık aday evolve'da da reddedilir; yapısal öneri, reddedileceği bilinen değişikliği büyütmek yerine kaynağı kaldırmaktır.",
                gateTexts.map((g) => ({ gate: g })));
        }
    }

    // --- 2. Ledger: model harcama yoğunlaşması ve (verilmişse) harcama sınırı aşımı ---
    const rows = ledgerRows(src);
    const byModel = new Map();
    let totalCost = 0;
    for (const row of rows) {
        const model = text(row.model ?? row.provider ?? row.task) || "bilinmeyen";
        const cost = finite(Number(row.cost)) ? Number(row.cost) : 0;
        const cell = byModel.get(model) ?? { model, cost: 0, rows: 0 };
        cell.cost += cost;
        cell.rows += 1;
        byModel.set(model, cell);
        totalCost += cost;
    }
    const shareThreshold = finite(o.spendShareThreshold) ? o.spendShareThreshold : 0.5;
    for (const cell of [...byModel.values()].sort((a, b) => text(a.model).localeCompare(text(b.model)))) {
        const share = totalCost > 0 ? cell.cost / totalCost : 0;
        if (cell.rows >= 2 && share >= shareThreshold) {
            add("spend-concentration", "medium",
                `Harcama ${cell.model} modelinde yoğunlaştı`,
                "Bu modeldeki çağrıların bir kısmını daha ucuz basamağa taşımayı, toplu (batch) çalıştırmayı ya da tekrarı azaltan yapısal değişikliği ayrı bir evrim dalında dene.",
                "Harcamanın yarısından fazlası tek modelde toplanıyor; tek basamaktaki iyileştirme toplamı en çok etkiler.",
                [{ model: cell.model, cost: round(cell.cost), totalCost: round(totalCost), share: round(share, 4), rows: cell.rows }]);
        }
    }
    const maxSpend = finite(o.maxSpend) ? o.maxSpend : finite(o.spendLimit) ? o.spendLimit : finite(o.maxCost) ? o.maxCost : null;
    if (maxSpend !== null && totalCost > maxSpend) {
        add("spend-over-limit", "high",
            "Harcama sınırı aşıldı",
            "Yeni iş açmadan önce bütçe kaynağını gözden geçirmeyi ve bir sonraki evrimde çağrı sayısını azaltan yapısal değişikliği dene.",
            "Toplam harcama verilen sınırın üstünde; sınır aşımı sürerse fren kapıları işi kendiliğinden durdurur.",
            [{ totalCost: round(totalCost), maxSpend }]);
    }

    // --- 3. Efficiency-lab: Pareto, iz hataları, tur durması, çakışma ve arşiv sorunları ---
    const lab = obj(src.lab ?? src.efficiencyLab ?? src.efficiency);
    const pareto = paretoOf(lab, o);
    if (pareto) {
        const dominated = asList(pareto.dominated).map((d) => obj(d));
        if (dominated.length) {
            add("pareto-dominated", "medium",
                "Domine edilen laboratuvar adayı var",
                "Domine edilen adayları sınır dışı bırak ve yalnız Pareto sınırındakileri bir sonraki tura taşı (karar insanda; bu öneri uygulamaz).",
                "Bu adaylar her hedefte sınırdaki bir rakibinden geri değil; sınırdaki aday aynı işi daha iyi yapıyor.",
                dominated.map((d, i) => ({ candidate: candidateLabel(d.candidate, d.index ?? i), index: d.index ?? i, dominatedBy: asList(d.by) })));
        }
        const below = asList(pareto.belowFloor);
        if (below.length) {
            add("below-hard-floor", "high",
                "Sert kalite tabanının altında aday var",
                "Taban altındaki adayı terfi ettirme; ya kalite hedefini yapısal olarak yükselten ayrı bir evrim dalı aç ya da adayı arşivleyip sınırdakilerle sür.",
                "Sert taban bir tercih değil, kapıdır: taban altındaki aday ucuz ya da hızlı olsa da ilerletilemez.",
                below.map((c, i) => ({ candidate: candidateLabel(c, i) })));
        }
        const unmeasured = asList(pareto.unmeasured);
        if (unmeasured.length) {
            add("unmeasured-candidate", "medium",
                "Ölçülememiş laboratuvar adayı var",
                "Adayı aynı hedeflerle ölçmeden karar verme; ölçüm boşluğunu kapatan yapısal değişikliği ayrı bir evrim dalında dene.",
                "Ölçülemeyen aday sınıra giremez; eksik ölçümle verilen karar ölçülebilir adayları da gölgeler.",
                unmeasured.map((c, i) => ({ candidate: candidateLabel(c, i) })));
        }
    }

    const summaries = traceSummaries(lab);
    const errorThreshold = finite(o.repeatedErrorThreshold) ? Math.max(1, Math.floor(o.repeatedErrorThreshold)) : 2;
    const byError = new Map();
    summaries.forEach((s, pos) => {
        const summary = obj(s);
        const index = finite(summary.index) ? summary.index : pos;
        for (const err of [...new Set(asList(summary.errors).map(text).filter(Boolean))]) {
            const cell = byError.get(err) ?? { error: err, count: 0, indices: [] };
            cell.count += 1;
            cell.indices.push(index);
            byError.set(err, cell);
        }
    });
    for (const cell of [...byError.values()].filter((c) => c.count >= errorThreshold)
        .sort((a, b) => text(a.error).localeCompare(text(b.error)))) {
        add("repeated-trace-error", "medium",
            "Tekrarlayan koşu hatası",
            "Bu hatanın yapısal nedenini (eksik kapı, yanlış varsayım, tekrar yolu) ayrı bir evrim dalında düzeltmeyi dene; belirtiyi tek tek yamama.",
            "Aynı hata birden çok koşuda tekrarlıyor; yapısal neden düzelmezse her koşu aynı bedeli öder.",
            [{ error: cell.error, count: cell.count, indices: cell.indices }]);
    }

    const rounds = roundsOf(lab);
    const stop = obj(lab.stop ?? lab.stopper);
    const hasStop = stop.stop !== undefined || typeof stop.reason === "string";
    const effectiveStop = hasStop ? stop : rounds.length ? shouldStop(rounds, obj(o.stop)) : null;
    if (effectiveStop && effectiveStop.stop) {
        const reason = text(effectiveStop.reason) || "stop";
        add("lab-stagnation", reason === "budget" ? "high" : "medium",
            `Laboratuvar turu durdu (${reason})`,
            reason === "budget"
                ? "Tur bütçesini büyüten kuralı gözden geçirmeyi ve aramayı yeni bir bileşen/hedef yönüyle yeniden kurmayı ayrı bir evrim dalında dene."
                : "Aynı yönde mikro iyileştirme aramayı bırakıp yeni bir bileşen ya da hedef tanımını ayrı bir evrim dalında dene.",
            reason === "budget"
                ? "Harcama bütçe kapısına dayandı; aynı aramayı sürdürmek ek kanıt üretmez, yön değiştirmek üretir."
                : "Sinyal doygunluğa ulaştı (en iyi skor ilerlemiyor); aynı arama yönü yeni kanıt üretmez, yön değiştirmek üretir.",
            [{ reason, detail: obj(effectiveStop.detail) }]);
    }

    const conflicts = conflictsOf(lab);
    for (const conflict of conflicts.sort((a, b) => text(a.component).localeCompare(text(b.component)))) {
        add("merge-conflict", "high",
            `Bileşen çakışması: ${text(conflict.component)}`,
            "Çakışan bileşeni insan kararıyla çöz ve çözümü ayrı bir evrim dalında hazırla; otomatik birleştirmenin seçtiği tarafı varsayılan sayma.",
            "İki taraf da temele göre değişti; seçilen metin kanıt olmadan doğru sayılırsa sessiz veri kaybı yaşanır.",
            [{ component: text(conflict.component), chosen: text(conflict.chosen) || "?" }]);
    }

    const problems = asList(lab.problems).map(obj).filter((p) => text(p.name) || text(p.error));
    if (problems.length) {
        add("lab-archive-problem", "medium",
            "Laboratuvar arşivinde okunamayan tur var",
            "Bozuk tur dosyasını elle onar ya da bilinçli olarak arşivden çıkar; bozuk dosya varken tur sayımına ve durma kararına güvenme.",
            "Arşiv turları durma ve Pareto kararlarının girdisidir; bozuk tur sessizce atılırsa karar yanlış tabana oturur.",
            problems.map((p) => ({ file: text(p.name) || "?", error: text(p.error) || "?" })));
    }

    // Deterministik sıra: önem, tür, başlık, kanıt. Sonra ardışık kimlikler.
    proposals.sort((a, b) =>
        (SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity])
        || text(a.kind).localeCompare(text(b.kind))
        || text(a.title).localeCompare(text(b.title))
        || stableKey(a.evidence).localeCompare(stableKey(b.evidence)));
    const limited = finite(o.limit) ? proposals.slice(0, Math.max(0, Math.floor(o.limit))) : proposals;
    const withIds = limited.map((p, i) => ({
        id: `prop-${String(i + 1).padStart(3, "0")}`,
        ...p,
        applied: false,
        autoApply: false,
    }));

    const byKind = {};
    const counts = { high: 0, medium: 0, low: 0 };
    for (const p of withIds) {
        byKind[p.kind] = (byKind[p.kind] ?? 0) + 1;
        counts[p.severity] = (counts[p.severity] ?? 0) + 1;
    }
    return {
        proposals: withIds,
        summary: { total: withIds.length, high: counts.high, medium: counts.medium, low: counts.low, byKind },
        considered: {
            ledgerRows: rows.length,
            ledgerModels: byModel.size,
            measurement: measurement !== null,
            candidates: asList(lab.candidates).length,
            traceSummaries: summaries.length,
            rounds: rounds.length,
            mergeConflicts: conflicts.length,
        },
        applied: false,
        autoApply: false,
        note: "Öneriler otomatik uygulanmaz: her biri metin + kanıt + gerekçedir; uygulamak sahibin ayrıca açacağı evrim/<ad> dalı ve cv evolve kapısıyla olur.",
    };
}

export const propose = proposeStructural;

// Okunabilir satırlar (saf biçimlendirme; hiçbir şey yazmaz/uygulamaz).
export function formatProposals(report) {
    const r = obj(report);
    const list = asList(r.proposals).map(obj);
    const summary = obj(r.summary);
    const lines = [`yapısal öneriler: ${summary.total ?? list.length} (yüksek ${summary.high ?? 0}, orta ${summary.medium ?? 0}, düşük ${summary.low ?? 0}) — hiçbiri uygulanmadı`];
    if (!list.length) {
        lines.push("öneri yok: girdiler eşik aşımı göstermiyor (uygulanan bir şey de yok)");
        return lines;
    }
    const sevTr = { high: "yüksek", medium: "orta", low: "düşük" };
    for (const p of list) {
        lines.push(`[${p.id}][${sevTr[p.severity] ?? p.severity}][${p.kind}] ${p.title}`);
        lines.push(`  öneri: ${p.proposal}`);
        lines.push(`  gerekçe: ${p.rationale}`);
        const ev = asList(p.evidence).map(obj)
            .map((e) => Object.entries(e).map(([k, v]) => `${k}=${typeof v === "string" ? v : stableKey(v)}`).join(", "))
            .join("; ");
        if (ev) lines.push(`  kanıt: ${ev}`);
    }
    lines.push("uygulanmadı: bu çıktı yalnız öneridir; uygulamak için ayrıca evrim/<ad> dalı aç ve cv evolve çalıştır");
    return lines;
}
