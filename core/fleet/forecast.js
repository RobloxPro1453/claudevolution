// Kota projeksiyonu: bir pencerede şimdiye kadarki kullanım hızını pencere
// sonuna taşır. Saf — saat okumaz, ağa çıkmaz; aynı girdi aynı sonucu verir.
// Girdi yüzde (0-100) ve milisaniye cinsindendir.
//
// 5 saatlik pencere `five`, 7 günlük pencere `week` (takma adlar: 5h / 7d).
// `minutesLeft` tükenmeye kalan süredir; pencere içinde tükenmeyecekse `null`
// (sonsuz bir sayı JSON'a yazılamaz). `confidence` pencerenin ne kadarının
// gözlendiğidir (0-1): erken bir okumanın projeksiyonu daha az güvenilirdir.

export const MINUTE_MS = 60 * 1000;
export const FIVE_HOUR_MS = 5 * 60 * MINUTE_MS;
export const WEEK_MS = 7 * 24 * 60 * MINUTE_MS;
export const WINDOWS = Object.freeze({ five: FIVE_HOUR_MS, "5h": FIVE_HOUR_MS, week: WEEK_MS, "7d": WEEK_MS });

const round = (v, digits = 2) => {
    const m = 10 ** digits;
    return Math.round((v + Number.EPSILON) * m) / m;
};

function finite(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

const invalid = () => ({
    projectedPct: null,
    minutesLeft: null,
    willExceed: false,
    confidence: 0,
    reason: "invalid",
});

// Pencere sonunda beklenen kullanım yüzdesi ve tükenme süresi.
// Girdi: { usedPct, elapsedMs, windowMs }. Eksik/negatif/NaN güvenli sonuç verir;
// sıfır veya negatif pencerede bölme yapılmaz.
export function projectUsage(input = {}) {
    const { usedPct, elapsedMs, windowMs } = input && typeof input === "object" ? input : {};
    const used = finite(usedPct);
    const elapsed = finite(elapsedMs);
    const window = finite(windowMs);

    // Pencere yoksa projeksiyon tanımsız. Negatif geçen süre ya da negatif
    // pencere bir ölçüm hatasıdır; tahmin uydurmak yerine boş döneriz.
    if (used == null || elapsed == null || window == null || window <= 0 || elapsed < 0) return invalid();

    // Ondalık yuvarlama artığı (>100) tavana çekilir; negatif kullanım sıfırdır.
    const u = Math.min(100, Math.max(0, used));
    const confidence = round(Math.min(1, elapsed / window), 3);

    if (elapsed === 0) {
        return {
            projectedPct: round(u, 2),
            minutesLeft: u >= 100 ? 0 : null,
            willExceed: u >= 100,
            confidence: 0,
            reason: "no-elapsed",
        };
    }

    if (u === 0) {
        return { projectedPct: 0, minutesLeft: null, willExceed: false, confidence, reason: "idle" };
    }

    // Pencereyi aşan bir `elapsedMs` (bayat okuma) kalan süreyi negatife düşürmesin.
    const stale = elapsed > window;
    const observed = stale ? window : elapsed;
    const rate = u / observed; // yüzde / ms; u > 0 ve observed > 0 olduğu için bölme güvenli
    const remainingMs = Math.max(0, window - observed);
    const projected = u + rate * remainingMs;
    const willExceed = projected > 100 + 1e-9;

    let minutesLeft = null;
    if (u >= 100) minutesLeft = 0;
    else minutesLeft = round((100 - u) / rate / MINUTE_MS, 2);

    return {
        projectedPct: round(projected, 2),
        minutesLeft,
        willExceed,
        confidence: stale ? 1 : confidence,
        reason: stale ? "stale" : willExceed ? "exceeds" : "fits",
    };
}
