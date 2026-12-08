// Sınırlı FIFO kabul kapısı: `maxConcurrent` izin, `maxQueued` bekleyen, her
// bekleyene `queueTimeoutMs` üst sınır. `enqueue` bir Promise<bool> döner:
// true izin verildi, false hiç gelmeyecek (kuyruk dolu, zaman aşımı, iptal ya
// da `drain`). İzin alan herkes `release()` çağırmalıdır; release izni en eski
// uygun bekleyene devreder, yoksa aktif sayacı düşürür.
//
// Sıra: önce `priority` (9 en yüksek, 0 en düşük), eşitlikte `at` (FIFO), sonra
// artan kimlik. Saat ve zamanlayıcı dışarıdan verilebilir; testler sahte saatle
// gerçek beklemeden çalışır.

export const DEFAULT_MAX_CONCURRENT = 4;
export const DEFAULT_MAX_QUEUED = 64;
export const DEFAULT_QUEUE_TIMEOUT_MS = 5000;
export const PRIORITY_MIN = 0;
export const PRIORITY_MAX = 9;

const realClock = {
    now: () => Date.now(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (timer) => clearTimeout(timer),
};

const positiveInt = (v, fallback) => {
    const n = Number(v);
    return Number.isSafeInteger(n) && n > 0 && n <= 2 ** 31 - 1 ? n : fallback;
};
const nonNegativeInt = (v, fallback) => {
    const n = Number(v);
    return Number.isSafeInteger(n) && n >= 0 && n <= 2 ** 31 - 1 ? n : fallback;
};
const priorityOf = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(PRIORITY_MAX, Math.max(PRIORITY_MIN, Math.floor(n))) : PRIORITY_MAX;
};

// a, b'den önce mi? Yüksek priority önce; eşitse erken `at`; o da eşitse küçük id.
function before(a, b) {
    if (a.priority !== b.priority) return a.priority > b.priority;
    if (a.at !== b.at) return a.at < b.at;
    return a.id < b.id;
}

export class AdmissionGate {
    constructor({ maxConcurrent, max, maxQueued, queueTimeoutMs, clock } = {}) {
        this.maxConcurrent = positiveInt(maxConcurrent ?? max, DEFAULT_MAX_CONCURRENT);
        this.maxQueued = nonNegativeInt(maxQueued, DEFAULT_MAX_QUEUED);
        this.queueTimeoutMs = positiveInt(queueTimeoutMs, DEFAULT_QUEUE_TIMEOUT_MS);
        this.clock = clock && typeof clock.now === "function" && typeof clock.setTimeout === "function"
            && typeof clock.clearTimeout === "function"
            ? clock
            : realClock;
        this.active = 0;
        this.queue = [];
        this.nextId = 1;
        this.stats = { admitted: 0, rejected: 0, timedOut: 0, released: 0 };
    }

    // opts: { priority = 9, timeoutMs, signal }. Kuyruk dolduysa hemen false.
    enqueue(opts = {}) {
        const priority = priorityOf(opts.priority ?? PRIORITY_MAX);
        const timeoutMs = positiveInt(opts.timeoutMs, this.queueTimeoutMs);
        const signal = opts.signal;

        if (signal && signal.aborted) {
            this.stats.rejected++;
            return Promise.resolve(false);
        }
        if (this.active < this.maxConcurrent) {
            this.active++;
            this.stats.admitted++;
            return Promise.resolve(true);
        }
        if (this.maxQueued === 0 || this.queue.length >= this.maxQueued) {
            this.stats.rejected++;
            return Promise.resolve(false);
        }

        return new Promise((resolve) => {
            const waiter = {
                id: this.nextId++,
                priority,
                at: this.clock.now(),
                resolve,
                settled: false,
                timer: null,
                signal,
                onAbort: null,
            };

            const settle = (admitted, why = "") => {
                if (waiter.settled) return;
                waiter.settled = true;
                if (waiter.timer != null) this.clock.clearTimeout(waiter.timer);
                if (signal && waiter.onAbort && typeof signal.removeEventListener === "function") {
                    signal.removeEventListener("abort", waiter.onAbort);
                }
                const i = this.queue.indexOf(waiter);
                if (i !== -1) this.queue.splice(i, 1);
                if (admitted) this.stats.admitted++;
                else if (why === "timeout") this.stats.timedOut++;
                else this.stats.rejected++;
                resolve(admitted);
            };
            waiter.settle = settle;

            if (signal && typeof signal.addEventListener === "function") {
                waiter.onAbort = () => settle(false, "abort");
                signal.addEventListener("abort", waiter.onAbort, { once: true });
            }
            waiter.timer = this.clock.setTimeout(() => settle(false, "timeout"), timeoutMs);
            this.queue.push(waiter);
        });
    }

    // İzni bırak: sıradaki uygun bekleyene devret (aktif sayısı değişmez), yoksa azalt.
    release() {
        this.stats.released++;
        const next = this._next();
        if (next) next.settle(true);
        else if (this.active > 0) this.active--;
        return this.snapshot();
    }

    // Bekleyen kuyruğu boşalt: hepsine false ver, aktif izinleri koru.
    drain() {
        const cancelled = this.queue.length;
        for (const waiter of this.queue.slice()) waiter.settle(false, "drain");
        return { cancelled, snapshot: this.snapshot() };
    }

    _next() {
        if (this.queue.length === 0) return null;
        let best = this.queue[0];
        for (let i = 1; i < this.queue.length; i++) if (before(this.queue[i], best)) best = this.queue[i];
        return best;
    }

    snapshot() {
        const waiters = this.queue
            .map((w) => ({ id: w.id, priority: w.priority, at: w.at }))
            .sort(before);
        return {
            active: this.active,
            queued: this.queue.length,
            maxConcurrent: this.maxConcurrent,
            maxQueued: this.maxQueued,
            capacity: this.active + this.queue.length,
            waiters,
            stats: { ...this.stats },
        };
    }
}
