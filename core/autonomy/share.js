// Several projects on one machine share one account's limits. Design (docs/DECISIONS.md K7):
//
//   1. Machine lock:  <state home>/lock  — only one project runs a cycle at a time, so two loops never
//                     burn the same 5-hour window in parallel.
//   2. Fair turns:    <state home>/projects.json keeps, per project, its weight and the working cycles it
//                     used this quota week. A project may run when used/weight is not ahead of the least
//                     served active project by more than one cycle. A project not seen for 48 h is inactive
//                     and does not hold the others back.
//
// The gates (gates.js) still apply to the shared total; this file only decides whose turn it is.
// State home: CV_STATE_HOME, else ~/.claudevolution. It is created on first use by a cycle, never by init.
//
// C4 KARARI (MOTOR_V2_PLAN §2 M1 / §3 C4): tek zamanlayıcı YOK, tek karar çekirdeği VAR — o da bu
// dosyanın kapasite/adillik aritmetiği. Sınır gerekçesi: üç kararın girdisi, deposu ve saati ayrı
// (cycle.begin: kota okuması + kapı/uyku kararı; share.turn: makine payı, ~/.claudevolution kaydı;
// PM tick/assignSlots: dilim saati + öncelik, .evrim/projects.state.json). Bunları tek zamanlayıcıda
// birleştirmek politika farklarını (ağırlık vs öncelik 0-9 vs kota temposu) silip kilit sırasını
// riske atar; oysa ortak olan tek şey aritmetik: en az hizmet skoruna bir pay toleransı ve açlıkta
// son kapasite rezervi. Politika (sıralama, eşikler, sayaçlar) her tarafta kalır; aritmetik buradan
// tek kaynaktan verilir. (Kopya scopesOverlap'in tekilleştirilmesi C1'in lanes/master-brain işi.)
import path from "node:path";
import process from "node:process";
import { home, nowIso, readJson, writeJson } from "../lib/util.js";
import { LockBusyError, withFileLock } from "../lib/filelock.js";

export const stateHome = () => process.env.CV_STATE_HOME || path.join(home(), ".claudevolution");
export const machineLock = () => path.join(stateHome(), "lock");
export const registryPath = () => path.join(stateHome(), "projects.json");
export const registry = registryPath;
export const listProjects = () => Object.values(load(null).projects);
// Registry read-modify-write runs under the filelock directory (projects.json.lock) — a different file and
// mechanism from the machine lock (autonomy/lock.js `wx` file, taken in cycle.begin before turn). Nothing
// inside turn/charge takes the machine/project lock and no path takes registry before machine, so the
// ordering (machine -> registry) is acyclic: no deadlock cycle. Brief by design, hence the short wait.
const LOCK_TIMEOUT_MS = 2000;
const lockOpts = (opts) => {
    const ms = opts && (opts.timeoutMs ?? opts.lockTimeoutMs);
    return { timeoutMs: Number.isFinite(ms) ? ms : LOCK_TIMEOUT_MS };
};
const ACTIVE_MS = 48 * 3600 * 1000;
const key = (root) => path.resolve(root).replace(/\\/g, "/").toLowerCase();

// --- C4 ortak kapasite çekirdeği: saf aritmetik, durum/kilit/saat bilmez ---
// shareScore: hizmet skoru (kota payı birimi başına çevrim). leastShareScore: aktiflerin en düşüklüğü
// (boş listede Infinity — Math.min() davranışı korunur). withinShareTurn: bir çevrim öne geçme
// toleransıyla sıra bende mi? primarySlotCapacity: ayrık slotlarda birincilin alacağı pay; pay>0 ise
// en az 1, tavan slot sayısı, ve başkası açlıktaysa son slot rezerve (pay [0,1]'e çağıran tarafça
// kırpılmış gelir). Formüller, taşınmadan önceki gömülü halleriyle birebir aynıdır.
export function shareScore(used, weight) { return used / weight; }
export function leastShareScore(entries) { return Math.min(...(entries || []).map((p) => shareScore(p.used, p.weight))); }
export function withinShareTurn(used, weight, least) { return shareScore(used, weight) <= least + 1 / weight + 1e-9; }
export function primarySlotCapacity(slotCount, share, hasStarved) {
    let primaryCount = Math.min(slotCount, Math.max(share > 0 ? 1 : 0, Math.ceil(slotCount * share)));
    if (hasStarved && primaryCount >= slotCount) primaryCount = Math.max(0, slotCount - 1);
    return primaryCount;
}

function load(weekStart) {
    const reg = readJson(registry(), { weekStart: null, projects: {} });
    if (weekStart && reg.weekStart !== weekStart) {
        // New quota week: everyone starts from zero.
        for (const p of Object.values(reg.projects)) p.used = 0;
        reg.weekStart = weekStart;
    }
    return reg;
}

// Mark this project as alive and return whether it is its turn.
export function turn(root, name, weight, now = new Date(), weekStart = null, opts = {}) {
    try {
        return withFileLock(registry(), () => {
            const reg = load(weekStart);
            const k = key(root);
            reg.projects[k] = { used: 0, ...(reg.projects[k] || {}), name, weight, seenAt: nowIso(now) };
            writeJson(registry(), reg);
            const active = Object.entries(reg.projects).filter(([, p]) => now.getTime() - new Date(p.seenAt).getTime() < ACTIVE_MS);
            const least = leastShareScore(active.map(([, p]) => p));
            const mine = reg.projects[k];
            const ok = withinShareTurn(mine.used, mine.weight, least);
            return { ok, active: active.map(([, p]) => ({ name: p.name, weight: p.weight, used: p.used })), mine: { used: mine.used, weight: mine.weight } };
        }, lockOpts(opts));
    } catch (e) {
        if (!(e instanceof LockBusyError)) throw e;
        // Busy registry: refuse gracefully in the usual shape (cycle reads t.active on !ok) and write nothing.
        let active = [], mine = { used: 0, weight };
        try {
            const reg = load(weekStart);
            const cur = reg.projects[key(root)];
            active = Object.entries(reg.projects)
                .filter(([, p]) => now.getTime() - new Date(p.seenAt).getTime() < ACTIVE_MS)
                .map(([, p]) => ({ name: p.name, weight: p.weight, used: p.used }));
            if (cur) mine = { used: cur.used || 0, weight: cur.weight ?? weight };
        } catch (_) { /* unreadable snapshot: the empty graceful shape above stands */ }
        return { ok: false, active, mine };
    }
}

// Count one working cycle (sleep cycles are free).
export function charge(root, now = new Date(), opts = {}) {
    try {
        withFileLock(registry(), () => {
            const reg = load(null);
            const p = reg.projects[key(root)];
            if (!p) return;
            p.used = (p.used || 0) + 1;
            p.lastCycleAt = nowIso(now);
            writeJson(registry(), reg);
        }, lockOpts(opts));
    } catch (e) {
        if (!(e instanceof LockBusyError)) throw e;
        // Busy registry: drop this charge (undefined, as always) rather than write a stale snapshot over it.
    }
}
