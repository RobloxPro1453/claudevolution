// core/fleet saf modülleri: Başmimar skoru, kota projeksiyonu, FIFO kabul kapısı,
// 429 sınıflandırması/fırtına-rampası/atomik durum ve eklenti defteri.
// Ağ yok; saat ve zamanlayıcı sahte.
import fs from "node:fs";
import path from "node:path";
import { test, tmpDir, eq, ok, throws } from "./harness.js";
import * as band from "../core/fleet/band-decision.js";
import * as forecast from "../core/fleet/forecast.js";
import { AdmissionGate, DEFAULT_QUEUE_TIMEOUT_MS } from "../core/fleet/admission-gate.js";
import * as pool from "../core/fleet/quota-pool.js";
import { PluginRegistry, clearPlugins, registerPlugin, getPlugin, listPlugins, unregister } from "../core/fleet/plugins.js";

const close = (actual, expected, what = "", eps = 0.01) => {
    ok(typeof actual === "number" && Number.isFinite(actual) && Math.abs(actual - expected) <= eps,
        `${what}: beklenen ~${expected}, gelen ${actual}`);
};

// Sahte saat: gerçek bekleme olmadan zaman aşımı ve FIFO sırası sınanır.
function fakeClock(start = 1000) {
    let now = start;
    let seq = 0;
    const timers = new Map();
    return {
        now: () => now,
        setTimeout(fn, ms) {
            const id = ++seq;
            timers.set(id, { fn, at: now + Math.max(1, Number(ms) || 0) });
            return id;
        },
        clearTimeout(id) { timers.delete(id); },
        advance(ms) {
            now += ms;
            for (const [id, t] of [...timers.entries()].sort((a, b) => a[1].at - b[1].at)) {
                if (t.at <= now) {
                    timers.delete(id);
                    t.fn();
                }
            }
        },
        pending: () => timers.size,
    };
}

// --- band-decision ---

test("band: dört sinyal de 100 ise skor 100", () => {
    eq(band.scoreEngine({ intelligence: 100, efficiency: 100, quotaHealth: 100, warmContext: 100 }), 100);
    eq(band.scoreEngine({}), 0, "boş sinyal");
});

test("band: ağırlık sırası zekâ > verim > kota > sıcak bağlam", () => {
    const i = band.scoreEngine({ intelligence: 100 });
    const e = band.scoreEngine({ efficiency: 100 });
    const q = band.scoreEngine({ quotaHealth: 100 });
    const w = band.scoreEngine({ warmContext: 100 });
    ok(i > e && e > q && q > w, `sıra bozuk: ${i},${e},${q},${w}`);
    eq([i, e, q, w], [45, 30, 15, 10]);
});

test("band: negatif sinyal 0, 100 üstü 100 sayılır; NaN 0", () => {
    eq(band.scoreEngine({ intelligence: -50, efficiency: 250 }), 30);
    eq(band.scoreEngine({ intelligence: NaN, efficiency: "abc" }), 0);
});

test("band: özel ağırlıklar normalize edilir, hepsi sıfırsa varsayılan", () => {
    const onlyInt = { weights: { intelligence: 1, efficiency: 0, quotaHealth: 0, warmContext: 0 } };
    eq(band.scoreEngine({ intelligence: 100, efficiency: 0 }, onlyInt), 100);
    const allZero = { weights: { intelligence: 0, efficiency: 0, quotaHealth: 0, warmContext: 0 } };
    eq(band.scoreEngine({ intelligence: 100 }, allZero), 45, "varsayılana dön");
});

test("band: chooseMaster en yüksek puanı alır", () => {
    const a = { id: "a", intelligence: 90, efficiency: 90, quotaHealth: 90, warmContext: 90, quotaUsedPct: 10 };
    const b = { id: "b", intelligence: 50, efficiency: 50, quotaHealth: 50, warmContext: 50, quotaUsedPct: 10 };
    const r = band.chooseMaster([a, b]);
    eq(r.master, "a");
    eq(r.handoff, false);
    eq(r.reason, "top");
    eq(r.ranked[0].id, "a");
});

test("band: %85 kotayı geçen motor devredilir", () => {
    const a = { id: "a", intelligence: 90, efficiency: 90, quotaHealth: 90, warmContext: 90, quotaUsedPct: 90 };
    const b = { id: "b", intelligence: 50, efficiency: 50, quotaHealth: 50, warmContext: 50, quotaUsedPct: 10 };
    const r = band.chooseMaster([a, b]);
    eq(r.master, "b");
    eq(r.handoff, true);
    eq(r.reason, "quota-handoff");
    eq(r.ranked[0].id, "a", "genel en iyi yine başta");
});

test("band: %85 sınırı dışlayıcı (84.99 uygun, 85 devreder)", () => {
    const strong = (used) => ({ id: "a", intelligence: 90, efficiency: 90, quotaHealth: 90, warmContext: 90, usedPct: used });
    const low = { id: "low", intelligence: 50, efficiency: 50, quotaHealth: 50, warmContext: 50, usedPct: 10 };
    eq(band.chooseMaster([strong(84.99), low]).master, "a");
    eq(band.chooseMaster([strong(85), low]).master, "low");
});

test("band: eşit puanda kimlik artan sırada deterministik", () => {
    const a = { id: "beta", intelligence: 70, efficiency: 70, quotaHealth: 70, warmContext: 70, quotaUsedPct: 10 };
    const b = { id: "alfa", intelligence: 70, efficiency: 70, quotaHealth: 70, warmContext: 70, quotaUsedPct: 10 };
    eq(band.chooseMaster([a, b]).master, "alfa");
    eq(band.chooseMaster([b, a]).master, "alfa", "giriş sırası sonucu değiştirmez");
});

test("band: tüm motorlar tükendiyse en iyi yine seçilir", () => {
    const a = { id: "a", intelligence: 90, efficiency: 90, quotaHealth: 90, warmContext: 90, quotaUsedPct: 95 };
    const b = { id: "b", intelligence: 50, efficiency: 50, quotaHealth: 50, warmContext: 50, quotaUsedPct: 99 };
    const r = band.chooseMaster([a, b]);
    eq(r.master, "a");
    eq(r.handoff, false, "devredecek uygun motor yok");
    eq(r.reason, "all-exhausted");
    eq(r.exhausted, true, "uygun motor yok");
});

test("band: hepsi doluyken en yüksek skorlu değil en az dolu seçilir", () => {
    const top = { id: "top", intelligence: 90, efficiency: 90, quotaHealth: 90, warmContext: 90, quotaUsedPct: 99 };
    const least = { id: "least", intelligence: 40, efficiency: 40, quotaHealth: 40, warmContext: 40, quotaUsedPct: 86 };
    const mid = { id: "mid", intelligence: 70, efficiency: 70, quotaHealth: 70, warmContext: 70, quotaUsedPct: 92 };
    const r = band.chooseMaster([top, least, mid]);
    eq(r.master, "least", "skorda sonuncu ama en az dolu");
    eq(r.exhausted, true);
    eq(r.reason, "all-exhausted");
    eq(r.ranked[0].id, "top", "skor sıralaması ranked'te korunur");
    // Eşit dolulukta skor, skor eşitliğinde kimlik artan çözer.
    const tied = (id, score) => ({ id, intelligence: score, efficiency: score, quotaHealth: score, quotaUsedPct: 90 });
    eq(band.chooseMaster([tied("b", 70), tied("a", 70)]).master, "a", "doluluk+skor eşitse kimlik artan");
    eq(band.chooseMaster([tied("a", 70), tied("c", 80)]).master, "c", "doluluk eşitse skor yüksek");
    // Uygun motor varsa exhausted false; boş listede de öyle.
    eq(band.chooseMaster([least, { ...mid, quotaUsedPct: 10 }]).exhausted, false);
    eq(band.chooseMaster([]).exhausted, false, "boş liste dolu sayılmaz");
});

test("band: boş liste ve bilinmeyen kota güvenli", () => {
    eq(band.chooseMaster([]).master, null);
    eq(band.chooseMaster(null).reason, "empty");
    const unknown = { id: "a", intelligence: 90, efficiency: 90, quotaHealth: 90, warmContext: 90 };
    const low = { id: "b", intelligence: 10, efficiency: 10, quotaHealth: 10, warmContext: 10, quotaUsedPct: 90 };
    eq(band.chooseMaster([unknown, low]).master, "a", "kota bilinmiyorsa uygun");
});

// --- forecast ---

test("forecast: yarım pencerede %50 → %100, tükenme yok", () => {
    const r = forecast.projectUsage({ usedPct: 50, elapsedMs: forecast.WINDOWS.five / 2, windowMs: forecast.WINDOWS.five });
    close(r.projectedPct, 100);
    eq(r.willExceed, false);
    close(r.minutesLeft, 150, "5 saatin yarısı kaldı");
    close(r.confidence, 0.5);
    eq(r.reason, "fits");
});

test("forecast: hızlı yanma pencereyi aşar, dakika verir", () => {
    const r = forecast.projectUsage({ usedPct: 80, elapsedMs: 90 * 60000, windowMs: forecast.WINDOWS.five });
    close(r.projectedPct, 266.67);
    eq(r.willExceed, true);
    close(r.minutesLeft, 22.5);
    close(r.confidence, 0.3);
    eq(r.reason, "exceeds");
});

test("forecast: sıfır kullanım tükenmez", () => {
    const r = forecast.projectUsage({ usedPct: 0, elapsedMs: 60000, windowMs: forecast.WINDOWS.five });
    eq(r.projectedPct, 0);
    eq(r.minutesLeft, null);
    eq(r.willExceed, false);
    eq(r.reason, "idle");
});

test("forecast: geçen süre 0 ise hız yok, güven 0", () => {
    const r = forecast.projectUsage({ usedPct: 40, elapsedMs: 0, windowMs: forecast.WINDOWS.five });
    eq(r.projectedPct, 40);
    eq(r.minutesLeft, null);
    eq(r.confidence, 0);
    eq(r.reason, "no-elapsed");
});

test("forecast: %100 kullanımda tükenme 0 dakika", () => {
    const r = forecast.projectUsage({ usedPct: 100, elapsedMs: 60000, windowMs: forecast.WINDOWS.week });
    eq(r.minutesLeft, 0);
    ok(r.projectedPct > 100, "tavan aşılmış projeksiyon");
    eq(r.willExceed, true);
});

test("forecast: NaN/negatif/eksik girdi güvenli sonuç (bölme yok)", () => {
    for (const bad of [
        { usedPct: NaN, elapsedMs: 1000, windowMs: forecast.WINDOWS.five },
        { usedPct: 10, elapsedMs: -1, windowMs: forecast.WINDOWS.five },
        { usedPct: 10, elapsedMs: 1000, windowMs: 0 },
        { usedPct: 10, elapsedMs: 1000, windowMs: -5 },
        {},
        null,
    ]) {
        const r = forecast.projectUsage(bad);
        eq([r.projectedPct, r.minutesLeft, r.willExceed, r.confidence, r.reason], [null, null, false, 0, "invalid"]);
    }
});

test("forecast: pencereyi aşan bayat okuma kalan süreyi negatife düşürmez", () => {
    const r = forecast.projectUsage({ usedPct: 50, elapsedMs: 2 * forecast.WINDOWS.five, windowMs: forecast.WINDOWS.five });
    close(r.projectedPct, 50);
    eq(r.confidence, 1);
    eq(r.reason, "stale");
});

// --- admission-gate ---

test("kapı: maxConcurrent kadar hemen kabul, sonrası kuyruk", async () => {
    const gate = new AdmissionGate({ maxConcurrent: 2, maxQueued: 4, clock: fakeClock() });
    eq(await gate.enqueue(), true);
    eq(await gate.enqueue(), true);
    const queued = gate.enqueue();
    const snap = gate.snapshot();
    eq([snap.active, snap.queued, snap.maxConcurrent], [2, 1, 2]);
    gate.release();
    eq(await queued, true);
    eq(gate.snapshot().active, 2, "izin devredildi, aktif değişmedi");
});

test("kapı: FIFO — eşit öncelikte ilk gelen ilk çıkar", async () => {
    const gate = new AdmissionGate({ maxConcurrent: 1, maxQueued: 4, clock: fakeClock() });
    await gate.enqueue();
    const order = [];
    const p1 = gate.enqueue({ priority: 5 }).then((v) => (order.push("p1"), v));
    const p2 = gate.enqueue({ priority: 5 }).then((v) => (order.push("p2"), v));
    gate.release();
    eq(await p1, true);
    gate.release();
    eq(await p2, true);
    eq(order, ["p1", "p2"]);
});

test("kapı: yüksek öncelik kuyruğun önüne geçer, eşitlikte FIFO", async () => {
    const gate = new AdmissionGate({ maxConcurrent: 1, maxQueued: 4, clock: fakeClock() });
    await gate.enqueue();
    const order = [];
    const low = gate.enqueue({ priority: 1 }).then((v) => (order.push("low"), v));
    const high = gate.enqueue({ priority: 9 }).then((v) => (order.push("high"), v));
    gate.release();
    await Promise.resolve();
    await Promise.resolve();
    eq(order, ["high"]);
    eq(await high, true);
    gate.release();
    eq(await low, true);
    eq(order, ["high", "low"]);
});

test("kapı: kuyruk doluysa hemen reddeder", async () => {
    const gate = new AdmissionGate({ maxConcurrent: 1, maxQueued: 1, clock: fakeClock() });
    await gate.enqueue();
    const waiting = gate.enqueue();
    eq(await gate.enqueue(), false);
    eq(gate.snapshot().stats.rejected, 1);
    eq(gate.snapshot().queued, 1);
    gate.drain();
    eq(await waiting, false);
});

test("kapı: zaman aşımı bekleyeni false ile bırakır (sahte saat)", async () => {
    const clock = fakeClock();
    const gate = new AdmissionGate({ maxConcurrent: 1, maxQueued: 2, queueTimeoutMs: 100, clock });
    await gate.enqueue();
    const waiting = gate.enqueue();
    clock.advance(99);
    eq(gate.snapshot().queued, 1, "henüz dolmadı");
    clock.advance(1);
    eq(await waiting, false);
    eq(gate.snapshot().stats.timedOut, 1);
    eq(gate.snapshot().queued, 0);
    eq(clock.pending(), 0, "zamanlayıcı temizlendi");
    gate.release();
    eq(gate.snapshot().active, 0);
});

test("kapı: drain bekleyenleri boşaltır, aktifleri korur", async () => {
    const gate = new AdmissionGate({ maxConcurrent: 1, maxQueued: 3, clock: fakeClock() });
    await gate.enqueue();
    const ps = [gate.enqueue(), gate.enqueue(), gate.enqueue()];
    const out = gate.drain();
    eq(out.cancelled, 3);
    eq(out.snapshot.active, 1);
    eq(out.snapshot.queued, 0);
    eq(await Promise.all(ps), [false, false, false]);
});

test("kapı: iptal sinyali bekleyeni bırakır", async () => {
    const gate = new AdmissionGate({ maxConcurrent: 1, maxQueued: 2, clock: fakeClock() });
    await gate.enqueue();
    const ac = new AbortController();
    const waiting = gate.enqueue({ signal: ac.signal });
    ac.abort();
    eq(await waiting, false);
    eq(gate.snapshot().queued, 0);
});

test("kapı: boşta release sayacı eksiye düşürmez", () => {
    const gate = new AdmissionGate({ clock: fakeClock() });
    gate.release();
    eq(gate.snapshot().active, 0);
    eq(gate.snapshot().stats.released, 1);
    eq(gate.queueTimeoutMs, DEFAULT_QUEUE_TIMEOUT_MS);
});

// --- quota-pool: 429 ---

test("429: 5h/7d rejected → quota_exhausted", () => {
    eq(pool.classify429({ status: 429, headers: { "anthropic-ratelimit-unified-5h-status": "rejected" } }), "quota_exhausted");
    eq(pool.classify429({ status: 429, headers: { "anthropic-ratelimit-unified-7d-status": "rejected" } }), "quota_exhausted");
    eq(pool.classify429({ status: 429, headers: { "x-codex-primary-used-percent": "100" } }), "quota_exhausted");
    eq(pool.classify429({ status: 429, body: "You have exceeded your current quota" }), "quota_exhausted");
});

test("429: retry-after ya da hız başlığı → rate_limit", () => {
    eq(pool.classify429({ status: 429, headers: { "retry-after": "12" } }), "rate_limit");
    eq(pool.classify429({ status: 429, headers: { "anthropic-ratelimit-requests-remaining": "0" } }), "rate_limit");
    eq(pool.classify429({ status: 429, body: JSON.stringify({ error: { type: "rate_limit_error" } }) }), "rate_limit");
});

test("429: başlıksız → retryable, açık no-retry → hard_error", () => {
    eq(pool.classify429({ status: 429 }), "retryable");
    eq(pool.classify429(429), "retryable");
    eq(pool.classify429({ status: 429, headers: { "x-should-retry": "false" } }), "hard_error");
});

test("429: 4xx istek hatası ve 5xx sınıfları", () => {
    eq(pool.classify429({ status: 400 }), "hard_error");
    eq(pool.classify429({ status: 403 }), "hard_error");
    eq(pool.classify429({ status: 500 }), "retryable");
    eq(pool.classify429({ status: 429, body: JSON.stringify({ error: { type: "invalid_request_error" } }) }), "hard_error");
});

test("429: çıplak başlık nesnesi ve Map başlıkları kabul edilir", () => {
    eq(pool.classify429({ "retry-after": "3" }), "rate_limit");
    const headers = new Map([["anthropic-ratelimit-unified-5h-status", "rejected"]]);
    eq(pool.classify429({ headers }), "quota_exhausted");
    eq(pool.classify429("rate limit reached"), "rate_limit");
});

// --- quota-pool: fırtına rampası ---

test("ramp: aynı seed+deneme deterministik", () => {
    eq(pool.stormRamp(3, { seed: 42 }), pool.stormRamp(3, { seed: 42 }));
    ok(pool.stormRamp(3, { seed: 42 }) !== pool.stormRamp(4, { seed: 42 }), "denemeler farklı");
});

test("ramp: üstel büyür, jitter aralığında kalır, 60 sn tavanı", () => {
    for (const attempt of [0, 1, 2, 3, 10, 100]) {
        const raw = Math.min(60000, 1000 * 2 ** Math.min(attempt, 16));
        const v = pool.stormRamp(attempt, { seed: 7 });
        ok(v >= Math.round(raw * 0.8) && v <= Math.round(raw * 1.2), `ramp(${attempt}) = ${v}, ham ${raw}`);
    }
    eq(pool.stormRamp(10, { seed: 1, jitter: 0 }), pool.stormRamp(100, { seed: 1, jitter: 0 }), "tavan");
});

test("ramp: jitter kapalıyken tam katlar; geçersiz deneme 0 sayılır", () => {
    eq(pool.stormRamp(0, { jitter: 0 }), 1000);
    eq(pool.stormRamp(1, { jitter: 0 }), 2000);
    eq(pool.stormRamp(3, { jitter: 0 }), 8000);
    eq(pool.stormRamp(20, { jitter: 0 }), 60000);
    const invalid = pool.stormRamp(-4, { seed: 3 });
    ok(invalid >= 800 && invalid <= 1200, `geçersiz deneme tabana oturmalı: ${invalid}`);
    ok(pool.stormRamp(NaN, { seed: 3 }) >= 800);
});

// --- quota-pool: kovalar ---

test("kova: remaining sınırları ve bilinmeyen limit", () => {
    eq(pool.remaining({ used: 20, limit: 100 }), 80);
    eq(pool.remaining({ used: 120, limit: 100 }), 0, "aşım sıfıra çekilir");
    eq(pool.remaining({ used: 5, limit: 0 }), null, "limit bilinmiyor");
    eq(pool.remaining(null), null);
});

test("kova: consume saf, geçersiz miktarı yutar", () => {
    const before = { used: 10, limit: 100, resetsAt: null };
    const after = pool.consume(before, 15);
    eq(before.used, 10, "girdi değişmez");
    eq(after.used, 25);
    eq(pool.consume(before, -5).used, 10);
    eq(pool.consume(before, NaN).used, 10);
});

test("kova: resetIfDue süresi gelince sıfırlar, pencereyi ileri taşır", () => {
    const b = { used: 70, limit: 100, resetsAt: 1000 };
    eq(pool.resetIfDue(b, 999).used, 70, "henüz değil");
    eq(pool.resetIfDue(b, 1000).used, 0);
    const shifted = pool.resetIfDue(b, 200000, 60000);
    eq(shifted.used, 0);
    eq(shifted.resetsAt, 241000, "birden çok pencere atlanır");
    eq(pool.resetIfDue({ ...b, resetsAt: null }, 999999).resetsAt, null);
});

// --- quota-pool: atomik durum ---

test("durum: boş klasör boş durum verir, kaydet/yükle atomik", () => {
    const root = tmpDir("fleet-state");
    eq(pool.loadState(root), pool.emptyState());
    const saved = pool.saveState(root, {
        five: { used: 12, limit: 100, resetsAt: 5_000_000 },
        week: { used: 3, limit: 50, resetsAt: null },
    });
    eq(saved.five.used, 12);
    eq(saved.week.limit, 50);
    eq(saved.version, 1);

    const loaded = pool.loadState(root);
    eq(loaded.five, { used: 12, limit: 100, resetsAt: 5000000 });
    eq(loaded.week, { used: 3, limit: 50, resetsAt: null });

    const dir = path.join(root, ".evrim");
    eq(fs.readdirSync(dir), ["fleet.state.json"], "geçici/kilit dosyası kalmaz");
    ok(!fs.existsSync(path.join(dir, "fleet.state.json.lock")), "kilit bırakıldı");
});

test("durum: updateState oku-değiştir-yaz, updatedAt damgalar", () => {
    const root = tmpDir("fleet-update");
    const first = pool.updateState(root, (s) => {
        s.five = pool.consume(s.five, 10);
        return s;
    });
    eq(first.five.used, 10);
    ok(typeof first.updatedAt === "string" && first.updatedAt.includes("T"), "ISO damga");

    const second = pool.updateState(root, (s) => ({ ...s, week: { ...s.week, used: 7 } }));
    eq(second.five.used, 10, "önceki güncelleme korunur");
    eq(second.week.used, 7);
});

test("durum: bozuk dosya fırlatmaz, boş duruma döner", () => {
    const root = tmpDir("fleet-corrupt");
    fs.mkdirSync(path.join(root, ".evrim"), { recursive: true });
    fs.writeFileSync(path.join(root, ".evrim", "fleet.state.json"), "{bozuk json");
    eq(pool.loadState(root), pool.emptyState());
});

test("durum: normalize negatif ve NaN alanları temizler", () => {
    const s = pool.normalizeState({
        five: { used: -5, limit: "abc", resetsAt: -1 },
        week: { used: NaN, limit: 40, resetsAt: "123" },
        version: 99,
    });
    eq(s.five, { used: 0, limit: 0, resetsAt: null });
    eq(s.week, { used: 0, limit: 40, resetsAt: 123 });
    eq(s.version, 1);
});

// --- plugins ---

test("eklenti: kaydet, getir, listele, kaldır", () => {
    clearPlugins();
    const p = registerPlugin({ id: "claude", kind: "engine", capabilities: ["code", "code", "review"] });
    eq(p.id, "claude");
    eq([...p.capabilities], ["code", "review"], "yetenekler tekilleşir");
    eq(getPlugin("claude").kind, "engine");
    eq(listPlugins("engine").map((x) => x.id), ["claude"]);
    eq(unregister("claude"), true);
    eq(getPlugin("claude"), null);
    eq(unregister("claude"), false, "ikinci kaldırma false");
});

test("eklenti: listenin sırası kimlik artan ve tür filtresi", () => {
    clearPlugins();
    registerPlugin({ id: "z", kind: "adapter", capabilities: [] });
    registerPlugin({ id: "a", kind: "engine", capabilities: ["x"] });
    registerPlugin({ id: "m", kind: "engine", capabilities: ["y"] });
    eq(listPlugins().map((p) => p.id), ["a", "m", "z"]);
    eq(listPlugins("engine").map((p) => p.id), ["a", "m"]);
    eq(listPlugins("adapter").map((p) => p.id), ["z"]);
});

test("eklenti: çift kayıt ve eksik alanlar hata verir", () => {
    clearPlugins();
    registerPlugin({ id: "dup", kind: "engine", capabilities: [] });
    throws(() => registerPlugin({ id: "dup", kind: "engine", capabilities: [] }), /zaten kayıtlı/, "çift kayıt");
    throws(() => registerPlugin({ kind: "engine", capabilities: [] }), /kimliği gerekli/, "id yok");
    throws(() => registerPlugin({ id: "x", capabilities: [] }), /türü gerekli/, "kind yok");
    throws(() => registerPlugin({ id: "x", kind: "engine" }), /yetenekleri dizi/, "capabilities yok");
});

test("eklenti: geçersiz kimlik ve boş yetenek reddedilir", () => {
    const r = new PluginRegistry();
    throws(() => r.register({ id: "boşluk var", kind: "engine", capabilities: [] }), /geçersiz/, "boşluklu id");
    throws(() => r.register({ id: "ok", kind: "engine", capabilities: [""] }), /boş olamaz/, "boş yetenek");
    throws(() => r.register(null), /tanımı gerekli/, "tanım yok");
    eq(r.get(null), null);
    eq(r.list().length, 0);
});

// --- C1 tek çekirdek: planGroups / scopesOverlap (şerit + filo aynı karar) ---

test("C1: lanes ve master aynı scopesOverlap/planGroups kimliğini kullanır, karar matrisi aynı", async () => {
    const master = await import("../core/fleet/master-brain.js");
    const lanes = await import("../core/delegate/lanes.js");
    ok(lanes.scopesOverlap === master.scopesOverlap, "scopesOverlap tek fonksiyon (aynı kimlik)");
    ok(lanes.planGroups === master.planGroups, "planGroups tek fonksiyon (aynı kimlik)");
    const cases = [
        [["src/a.js"], ["src/a.jsx"], false],
        [["src/**"], ["src/b.js"], true],
        [null, ["x"], false],
        [[], ["x"], false],
        [["x"], undefined, false],
        [["core"], ["core/a.js"], true],
        [["a/b.js"], ["a\\b.js"], true],
        [["./src/a.js"], ["src/a.js"], true],
        [["*"], ["anything.js"], true],
        [["src/ui/"], ["src/ui/panel.rs"], true],
        [["docs/x.md"], ["src/ui/"], false],
        [["src/a.js"], ["src2/a.js"], false],
        [["SRC/A.js"], ["src/a.js"], false],
    ];
    for (const [a, b, expected] of cases) {
        eq(master.scopesOverlap(a, b), expected, `master ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
        eq(lanes.scopesOverlap(a, b), expected, `lanes ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
    }
});

test("C1: planGroups bağımlılık ve kapsamı tek çekirdekte gruplar; bilinmeyen bağımlılık yoksayılır", async () => {
    const { planGroups } = await import("../core/fleet/master-brain.js");
    const deps = { "T-3": ["T-1"], "T-5": ["yok-boyle"] };
    const scopes = { "T-1": undefined, "T-2": ["src/ui/"], "T-4": ["src/ui/panel.rs"], "T-5": ["docs/x.md"] };
    eq(planGroups(["T-1", "T-2", "T-3", "T-4", "T-5"], { depsOf: (t) => deps[t] || [], scopesOf: (t) => scopes[t] }),
        [["T-1", "T-3"], ["T-2", "T-4"], ["T-5"]]);
    eq(planGroups(["a", "b"]), [["a"], ["b"]], "deps/scopes yoksa tekil gruplar");
    eq(planGroups(["a", "b", "c"], { scopesOf: (t) => ({ a: ["x/"], b: ["x/f.js"], c: ["x/f.js"] })[t] }),
        [["a", "b", "c"]], "kapsam zinciri tek grup");
    eq(planGroups([], { depsOf: () => [], scopesOf: () => [] }), [], "boş girdi boş grup listesi");
});

test("C1: planLanes geriye uyumlu — eski fixes senaryosu birebir aynı şeritler", async () => {
    const { planLanes } = await import("../core/delegate/lanes.js");
    const order = ["T-1", "T-2", "T-3", "T-4", "T-5"];
    const lanes = planLanes(order, 3, { deps: { "T-3": ["T-1"] }, scopes: { "T-2": ["src/ui/"], "T-4": ["src/ui/panel.rs"], "T-5": ["docs/x.md"] } });
    eq(lanes, [["T-1", "T-3"], ["T-2", "T-4"], ["T-5"]]);
    eq(planLanes([], 3), [], "boş sıra boş liste");
    eq(planLanes(["a", "b"], 1), [["a", "b"]], "tek şerit hepsini sırayla alır");
});

test("C1: planTasks geriye uyumlu ve planLanes ile aynı bölünmeyi verir", async () => {
    const master = await import("../core/fleet/master-brain.js");
    const { planLanes } = await import("../core/delegate/lanes.js");
    const engine = (id, family) => ({ id, family, intelligence: 80, efficiency: 80, quotaHealth: 80, warmContext: 0, quotaUsedPct: 10, capabilities: ["code"] });
    const engines = [engine("e1", "claude"), engine("e2", "codex")];
    // Eski master-brain senaryosu: aynı dosyaya dokunanlar aynı motor/şerit, conflicts birebir.
    const plan = master.planTasks([
        { id: "t1", files: ["core/a.js"], priority: 9 },
        { id: "t2", files: ["core"], priority: 8 },
        { id: "t3", files: ["docs/x.md"], priority: 7 },
    ], engines, { maxParallel: 4 });
    eq(plan.conflicts.length, 1);
    eq(plan.conflicts[0].tasks, ["t1", "t2"]);
    eq(plan.conflicts[0].files, ["core/a.js", "core"]);
    // Bağımlılıkla gruplanan işlerde dosya listesi ilk yazımı koruyup tekilleştirir (eski capList adımı).
    const depPlan = master.planTasks([
        { id: "a", files: ["Core/A.js"] },
        { id: "b", files: ["core/a.js"], dependsOn: ["a"] },
    ], engines);
    eq(depPlan.groups.length, 1);
    eq(depPlan.groups[0].files, ["Core/A.js"]);
    eq(depPlan.assignments.find((x) => x.taskId === "a").lane, depPlan.assignments.find((x) => x.taskId === "b").lane);
    // Aynı girdi kümesi: filo grupları ile şerit grupları aynı bölünme (sıra duyarsız).
    const tasks = [
        { id: "t1", files: ["src/ui/"] },
        { id: "t2", files: ["src/ui/panel.rs"] },
        { id: "t3", files: ["docs/x.md"], dependsOn: ["t1"] },
        { id: "t4", files: ["README.md"] },
        { id: "t5", files: ["docs/"] },
    ];
    const normalize = (parts) => parts.map((p) => [...p].sort()).sort((x, y) => x.join(",") < y.join(",") ? -1 : 1);
    const fleetParts = normalize(master.planTasks(tasks, engines).groups.map((g) => g.tasks));
    const laneParts = normalize(planLanes(tasks.map((t) => t.id), 5, {
        deps: { t3: ["t1"] },
        scopes: Object.fromEntries(tasks.map((t) => [t.id, t.files])),
    }));
    eq(fleetParts, [["t1", "t2", "t3", "t5"], ["t4"]]);
    eq(laneParts, fleetParts, "filo ve şerit aynı çekirdek bölünmesi");
});
