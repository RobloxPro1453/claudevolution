// Başmimar skoru: dört 0-100 sinyal tek bir 0-100 puana iner. Saf: saat, ağ ve
// hesap nesnesi okumaz; aynı sinyal aynı puanı verir. `chooseMaster` en yüksek
// puanlı motoru seçer, ama kotası %85'i geçmiş bir motoru devretmez: sıradaki
// uygun motor bayrağı alır (sıfır kayıplı devir). Hepsi doluysa en az dolu
// seçilir ve `exhausted: true` döner; uygun varsa `exhausted: false`.
//
// Ağırlıklar sabittir ve README'de belgelenir: zekâ en yüksek, sonra geçmiş
// verim, sonra kota sağlığı, en son sıcak bağlam. Ağırlıkların toplamı 1 olmak
// zorunda değil; skor toplam ağırlığa bölünerek normalize edilir.

export const WEIGHTS = Object.freeze({
    intelligence: 0.45, // zekâ: en yüksek ağırlık
    efficiency: 0.3, // geçmiş verim
    quotaHealth: 0.15, // kota sağlığı
    warmContext: 0.1, // sıcak bağlam
});

export const SIGNAL_KEYS = Object.freeze(Object.keys(WEIGHTS));

// Bayrak devri eşiği: kullanım yüzdesi bu değere ulaşan motor yeni iş almaz.
// Sınır dışlayıcıdır (`usedPct < 85` uygun), böylece tam %85 devreder.
export const HANDOFF_THRESHOLD = 85;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, digits = 4) => {
    const m = 10 ** digits;
    return Math.round((v + Number.EPSILON) * m) / m;
};

// 0-100 aralığına çek; sayı olmayan/NaN/Infinity 0 sayılır (sinyal yok).
function unit(v) {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, 0, 100) : 0;
}

function normalizeWeights(over) {
    const merged = { ...WEIGHTS, ...(over && typeof over === "object" ? over : {}) };
    const out = {};
    let total = 0;
    for (const k of SIGNAL_KEYS) {
        const n = Number(merged[k]);
        const w = Number.isFinite(n) && n > 0 ? n : 0;
        out[k] = w;
        total += w;
    }
    // Hepsi sıfırsa varsayılana dön: boş ağırlıkla puan üretmek yerine bilinen ölçü.
    return total > 0 ? { weights: out, total } : { weights: { ...WEIGHTS }, total: 1 };
}

// Tek motorun ağırlıklı puanı. `signals` eksikse 0 döner.
export function scoreEngine(signals, opts = {}) {
    const s = signals && typeof signals === "object" ? signals : {};
    const o = opts && typeof opts === "object" ? opts : {};
    const { weights, total } = normalizeWeights(o.weights);
    let sum = 0;
    for (const k of SIGNAL_KEYS) sum += unit(s[k]) * weights[k];
    return round(sum / total, 4);
}

// Motorun kota kullanım yüzdesi (0-100) ya da bilinmiyorsa `null`. Açık alanlar
// sırayla okunur: quotaUsedPct, usedPct, quota.usedPct, quota.utilization.
export function quotaUsedPctOf(engine) {
    if (!engine || typeof engine !== "object") return null;
    const q = engine.quota && typeof engine.quota === "object" ? engine.quota : {};
    for (const candidate of [engine.quotaUsedPct, engine.usedPct, q.usedPct, q.utilization]) {
        const n = Number(candidate);
        if (Number.isFinite(n)) return clamp(n, 0, 100);
    }
    return null;
}

// Skor azalan, eşitlikte kimlik artan (deterministik); kimlik de eşitse giriş sırası.
function compareRanked(a, b) {
    const diff = b.score - a.score;
    if (Math.abs(diff) > 1e-9) return diff;
    if (a.id !== b.id) return a.id < b.id ? -1 : 1;
    return a.index - b.index;
}

// Skor azalan sıralamada hepsi doluysa en az dolu öne geçer: kota ↑, skor ↓, kimlik ↑.
function compareExhausted(a, b) {
    const qa = a.quotaUsedPct == null ? Infinity : a.quotaUsedPct;
    const qb = b.quotaUsedPct == null ? Infinity : b.quotaUsedPct;
    if (qa !== qb) return qa - qb;
    return compareRanked(a, b);
}

// En iyi motoru seç. Dönen nesne:
// { master, score, engine, handoff, reason, threshold, exhausted, ranked }
// `handoff` yalnız genel en iyi motor kotası yüzünden atlandığında true olur.
// `exhausted` hiçbir motor eşiğin altında değilse true'dur (hepsi dolu);
// bu durumda en yüksek skorlu değil en az dolu motor seçilir.
export function chooseMaster(engines, opts = {}) {
    const o = opts && typeof opts === "object" ? opts : {};
    const rawThreshold = Number(o.handoffThreshold ?? o.threshold ?? HANDOFF_THRESHOLD);
    const threshold = Number.isFinite(rawThreshold) ? clamp(rawThreshold, 0, 100) : HANDOFF_THRESHOLD;
    const weights = o.weights;

    const list = (Array.isArray(engines) ? engines : []).filter((e) => e && typeof e === "object" && e.id != null);
    const ranked = list
        .map((engine, index) => ({
            id: String(engine.id),
            score: scoreEngine(engine, { weights }),
            quotaUsedPct: quotaUsedPctOf(engine),
            engine,
            index,
        }))
        .sort(compareRanked);

    if (ranked.length === 0) {
        return { master: null, score: 0, engine: null, handoff: false, reason: "empty", threshold, exhausted: false, ranked: [] };
    }

    const top = ranked[0];
    const eligible = ranked.filter((r) => r.quotaUsedPct == null || r.quotaUsedPct < threshold);
    const exhausted = eligible.length === 0;
    // Hepsi doluysa kilitlenmeyi önlemek için en az dolu seçilir (skor değil):
    // kalan tek nefes en boş motordadır, en parlak ama tıkanmışta değil.
    const pick = exhausted ? [...ranked].sort(compareExhausted)[0] : eligible[0];
    const handoff = pick !== top;
    const reason = exhausted ? "all-exhausted" : handoff ? "quota-handoff" : "top";

    return {
        master: pick.id,
        score: pick.score,
        engine: pick.engine,
        handoff,
        reason,
        threshold,
        exhausted,
        ranked: ranked.map(({ index, ...rest }) => rest),
    };
}
