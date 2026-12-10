// One autonomous cycle: begin (lock, turn, gate, memory digest) and end (journal, counters, unlock).
// The skill calls these two commands; all arithmetic and bookkeeping lives here so the skill stays short.
import fs from "node:fs";
import path from "node:path";
import { appendText, git, lines, nowIso, num, readJson, readText, stamp, writeJson } from "../lib/util.js";
import { autonomyDir, stateDir } from "../lib/config.js";
import { gate, pace, sameWindow, weekStartIso } from "./gates.js";
import { acquire, lockInfo, release } from "./lock.js";
import * as share from "./share.js";
import * as memory from "./memory.js";
import * as knowledge from "./knowledge.js";
import * as statements from "./statements.js";
import { find } from "./recover.js";
import { projectLessons } from "../evolve/merge.js";
import { auditMethodology, checkFinalForm, evaluateWindowAndTune, recordWindowObservation } from "./office.js";
import { notifyOwner } from "./notify.js";
import * as calibrate from "../metrics/calibrate.js";

const cycleState = (cfg) => path.join(stateDir(cfg), "cycle.json");
// The owner's declared statements (beyan defteri), active and confidence "beyan" only, newest first,
// at most MAX_STATEMENT_SUMMARY. No ledger (or nothing eligible) -> no block at all.
// Opening duties first (best-effort, never blocking the cycle): drain the statement outbox into the
// ledger (replay), then re-derive the VISION decisions section from the ledger (jsonl -> md, one-way;
// only the marked section changes). C7 candidate event connects at replayOutbox's opts.onEntry hook —
// i.e. pass { onEntry } to replayOutbox below and emit `statement.candidate` for replayed "aday"
// entries there; C6 intentionally emits nothing (the call below passes no hook).
function statementBlock(cfg) {
    let replayed = [];
    try { replayed = statements.replayOutbox(cfg.root).replayed; } catch (_) { /* kuyruk sonraki açılışta tekrar denenir */ }
    try { statements.syncVision(cfg.root, (cfg.docs && cfg.docs.vision) || "docs/VISION.md"); } catch (_) { /* türetme hatası açılışı kırmaz */ }
    const items = statements.summary(cfg.root);
    const head = replayed.length ? ["", `BEYAN_REPLAY: ${replayed.length} kuyruktaki beyan deftere yazıldı (${replayed.map((s) => s.id).join(", ")})`] : [];
    if (!items.length) return { items, replayed, lines: head };
    return { items, replayed, lines: [...head, "", `KARARLAR (${items.length}):`, ...items.map((s) => `  [${s.kind}] ${s.text} (${s.id})`)] };
}
const quotaFile = (cfg) => path.join(stateDir(cfg), "quota.json");
const fresh = () => ({ total: 0, idleCycles: 0, sinceDistill: 0, lastDistillAt: null, unknownStreak: 0, wasted: 0, open: null, windowHistory: [], tunedWindows: [] });
export const loadState = (cfg) => ({ ...fresh(), ...readJson(cycleState(cfg), {}) });
export const lastQuota = (cfg) => readJson(quotaFile(cfg), null);

// Partial readings stay partial: each of five/week is a number or null on its own (a missing side must
// not discard the known side), so gates.js can act on whichever window was actually read. Only when
// neither side was read is there no usage at all (null). Shape: { five: number|null, week: number|null,
// fiveResetsAt: string|null, weekResetsAt: string|null }.
export function parseUsage(args) {
    const five = num(args.five), week = num(args.week);
    if (five === null && week === null) return null;
    return { five, week, fiveResetsAt: typeof args["five-resets"] === "string" ? args["five-resets"] : null, weekResetsAt: typeof args["week-resets"] === "string" ? args["week-resets"] : null };
}
// A real reading (not the local estimate) also calibrates the guard's local meter for this account (H73).
export function rememberQuota(cfg, usage, now = new Date(), opts = {}) {
    if (!usage) return;
    writeJson(quotaFile(cfg), { ...usage, at: nowIso(now) });
    // Calibration compares a reading against local estimates; a partial reading (one side null) would
    // poison the last-reading record, so only complete readings calibrate.
    if (usage.source !== "local-blocks" && opts.calibrate !== false && typeof usage.five === "number" && typeof usage.week === "number") calibrate.observe(cfg, usage, now, opts);
}

// Wake-up diet mode (C10). Old default: the diet applied only with --task, so a plain
// begin dumped every local lesson, every universal lesson and 10 journal lines into the
// main model's context on every cycle. Safe default now: "diyet" also without --task
// (see the diet block in begin). Back to the old full dump, in precedence order:
// --all / --no-diet / --diet=<değer> (per call), CV_CYCLE_DIET=tum|diyet (per run),
// evolution.cycleDiet (project config; autonomy.cycleDiet accepted as alias).
// Unrecognised values are ignored (a typo must never kill a wake-up), never guessed.
function dietValue(v) {
    if (v === true || v === 1) return "diyet";
    if (v === false || v === 0) return "tum";
    if (typeof v !== "string") return null;
    const s = v.trim().toLowerCase();
    if (["1", "true", "on", "diyet", "diet", "kisa"].includes(s)) return "diyet";
    if (["0", "false", "off", "tum", "tüm", "full", "all", "kapali", "kapalı"].includes(s)) return "tum";
    return null;
}
export function cycleDietMode(cfg, args = {}, env = process.env) {
    args = args || {};
    if (args.all || args["no-diet"]) return "tum";
    const fromArgs = dietValue(args.diet);
    if (fromArgs) return fromArgs;
    const fromEnv = dietValue(env && env.CV_CYCLE_DIET);
    if (fromEnv) return fromEnv;
    const fromCfg = dietValue(cfg && cfg.evolution && cfg.evolution.cycleDiet) ?? dietValue(cfg && cfg.autonomy && cfg.autonomy.cycleDiet);
    if (fromCfg) return fromCfg;
    return "diyet";
}

// Is a distillation due? Every distillEveryCycles working cycles, or once a day, if there is anything new.
export function distillDue(cfg, state, now = new Date()) {
    if (state.sinceDistill >= cfg.evolution.distillEveryCycles) return true;
    const last = state.lastDistillAt ? new Date(state.lastDistillAt).getTime() : 0;
    return state.sinceDistill > 0 && now.getTime() - last > 24 * 3600 * 1000 && state.total >= 3;
}

// Returns { decision, id, quotaSource, lines[] }. Decisions: GO, KUCUK, KISITLI, CIK, MESGUL, DUR, SIRA_DEGIL, BITTI.
export function begin(cfg, args = {}, now = new Date(), opts = {}) {
    args = args || {};
    const out = [];
    const state = loadState(cfg);
    const id = typeof args.session === "string" ? args.session : "c" + now.getTime().toString(36);
    let quotaSource = null;
    const done = (decision, extra = []) => ({
        decision,
        id,
        ...(quotaSource ? { quotaSource } : {}),
        lines: [`KARAR: ${decision}`, ...extra, ...out]
    });

    const notes = memory.notes(cfg);
    if (notes.stop) return done("DUR", ["NEDEN: sahibi NOTLAR.md'ye DUR yazmış; o satır silinene kadar çalışılmaz"]);

    const lockFile = path.join(autonomyDir(cfg), "lock");
    // This session already has an open cycle and its lock is still fresh: busy, even though the lock
    // layer would let the same pid re-enter. A stale/absent lock falls through to acquire's takeover.
    if (state.open && state.open.id === id) {
        const cur = lockInfo(lockFile, cfg.autonomy.lockStaleMinutes, now);
        if (cur.held && !cur.stale) return done("MESGUL", [`NEDEN: oturum ${id} zaten açık bir çevrimde çalışıyor (${cur.ageMin} dakikadır)`]);
    }
    const mine = acquire(lockFile, id, cfg.autonomy.lockStaleMinutes, now);
    if (!mine.ok) return done("MESGUL", [`NEDEN: oturum ${mine.holder.session || "bilinmeyen"} ${mine.holder.ageMin} dakikadır çalışıyor`]);
    if (mine.takenOver) out.push(`KURTARMA: önceki çevrim (${mine.holder.session || "bilinmeyen"}) kilidi bırakmadan ölmüş; kilit devralındı`);
    const machine = acquire(share.machineLock(), cfg.project + ":" + id, cfg.autonomy.lockStaleMinutes, now, cfg.project);
    if (!machine.ok) { release(lockFile, id, false, { token: mine.token }); return done("MESGUL", [`NEDEN: bu makinede başka bir proje çevrimde (${machine.holder.note || machine.holder.session || "bilinmeyen"})`]); }
    const unlock = () => { release(lockFile, id, false, { token: mine.token }); release(share.machineLock(), cfg.project + ":" + id, false, { token: machine.token }); };

    if (!args["ignore-final"] && !opts.ignoreFinal && !notes.unread.length) {
        const finalCheck = checkFinalForm(cfg, state, { skipVerify: Boolean(args["skip-verify"] || opts.skipVerify) });
        if (finalCheck.done) {
            unlock();
            if (!opts.noNotify) {
                notifyOwner(cfg, {
                    deliverablePath: finalCheck.deliverablePath,
                    deliverable: finalCheck.deliverable,
                    criteria: finalCheck.criteria,
                    silent: opts.silentNotify,
                    now
                });
            }
            return done("BITTI", [
                `NEDEN: ${finalCheck.reason}`,
                `DELIVERABLE: ${finalCheck.deliverablePath}`,
                "UYKU: 0",
                `KIMLIK: ${id}`
            ]);
        }
    }

    const usage = parseUsage(args);
    // C4 sınırı: hangi projenin sırası kararı share.turn'da (tek kapasite çekirdeği bu dosyada değil,
    // share.js'de); burada yalnız uygulanır. Kapı/uyku kararı burada, dilim/slot kararı PM'de kalır.
    const t = share.turn(cfg.root, cfg.project, cfg.autonomy.share.weight, now, weekStartIso(now, cfg.autonomy.weeklyReset, usage && usage.weekResetsAt));
    if (!t.ok) { unlock(); return done("SIRA_DEGIL", [`NEDEN: kota payı sırası başka projede (${t.active.map((p) => `${p.name} ${p.used}/${p.weight}`).join(", ")})`]); }

    // Gate. Unknown usage: try local-blocks fallback when explicit unknown or --auto (unless disabled); otherwise three unknowns -> wait.
    let g;
    const paceHistory = state.windowHistory || [];
    const tryLocalFallback = !usage && !opts.noLocalFallback && !args["no-local-fallback"] &&
        (opts.autoFallback === true || args.auto === true || (args.five === "unknown" && args.week === "unknown"));
    if (usage) {
        quotaSource = "args";
        state.unknownStreak = 0;
        rememberQuota(cfg, usage, now);
        g = gate(usage, cfg.autonomy, now, { ...opts, paceHistory });
    } else if (tryLocalFallback) {
        g = gate({ five: "unknown", week: "unknown", state }, cfg.autonomy, now, { ...opts, autoFallback: true, root: cfg.root, cfg, paceHistory });
        if (g.quotaSource === "local-blocks") {
            quotaSource = "local-blocks";
            rememberQuota(cfg, { five: g.five, week: g.week, fiveResetsAt: g.fiveResetsAt || null, weekResetsAt: null, source: "local-blocks" }, now);
            out.push(`KOTA_KAYNAGI: local-blocks (5s %${g.five}, hafta %${g.week}, yakma hızı ${g.burnRate} tok/dk, alt ajan ${g.subagentCount})`);
        }
    } else {
        state.unknownStreak += 1;
        g = state.unknownStreak >= 3
            ? { decision: "CIK", sleepSeconds: 3600, reason: "kota üç kez üst üste okunamadı; bekleniyor" }
            : { decision: "KUCUK", sleepSeconds: 1800, reason: "kota okunamadı; yalnız tek küçük adım" };
    }
    const openUsage = usage || (quotaSource === "local-blocks" ? { five: g.five, week: g.week, fiveResetsAt: g.fiveResetsAt || null, weekResetsAt: null, source: "local-blocks" } : null);
    const tune = openUsage ? evaluateWindowAndTune(cfg, state, openUsage, now, opts) : { tuned: false, lines: [] };
    if (tune.tuned && openUsage && g.pace) {
        const gatesCfg = cfg.autonomy.gates;
        g.pace = pace(openUsage, gatesCfg, now, (gatesCfg.paceWindowHours || 5) * 3600, gatesCfg.paceBand || 8, paceHistory);
        if (g.decision === "GO" && g.pace) g.sleepSeconds = g.pace.wakeSeconds;
    }

    out.push(`NEDEN: ${g.reason}`, `UYKU: ${g.sleepSeconds}`, `KIMLIK: ${id}`);
    if (g.ceiling !== undefined) out.push(`HAFTALIK_TAVAN: %${g.ceiling} (haftanın %${Math.round(g.f * 100)}'i geçti)`);
    if (tune.lines.length) out.push(...tune.lines);

    if (g.decision === "CIK") { writeJson(cycleState(cfg), state); unlock(); return done("CIK"); }

    const head = git(["rev-parse", "HEAD"], cfg.root);
    // Every branch tip, so work committed in another worktree/branch of the same repo counts too.
    const tips = git(["for-each-ref", "--format=%(objectname)", "refs/heads"], cfg.root);
    state.open = { id, startedAt: nowIso(now), head: head.ok ? head.out : null, tips: tips.ok ? [...new Set(tips.out.split(/\s+/).filter(Boolean))] : null, usage: openUsage };
    writeJson(cycleState(cfg), state);

    const w = cfg.autonomy.watchdog;
    out.push(`CEVRIM: ${state.total + 1}. çevrim; üst üste commit'siz çevrim: ${state.idleCycles}` +
        (state.idleCycles >= w.idleCyclesSleep ? " → takıldın: OZET'e yaz, bu çevrimi uyku olarak kapat" : state.idleCycles >= w.idleCyclesChangeApproach ? " → yaklaşımı değiştir (işi küçült ya da sıradakine geç)" : ""));
    out.push(`DAMITMA: ${g.decision === "GO" && distillDue(cfg, state, now) ? "evet" : "hayır"}`);
    const rec = find(cfg, now);
    for (const f of rec.filter((x) => x.id !== "kirli-agac" || g.decision === "GO")) out.push(`KURTARMA: ${f.text}${f.fixable ? " (cv recover --fix düzeltir)" : ""}`);
    out.push(...auditMethodology(cfg, state, g, now, { recovery: rec }));

    if (notes.unread.length) out.push("", "SAHIBININ OKUNMAMIS NOTLARI:", ...notes.unread.map((l) => "  " + l));
    const q = memory.answered(cfg);
    if (q.answered.length) out.push("", "CEVAPLANMIS SORULAR:", ...q.answered.map((a) => `  ${a.question} → ${a.answer}`));
    // The owner's declared statements come right after the answered questions and before the task diet:
    // they stay visible even when --task filters the lessons (a declaration outranks a diet).
    // C7: replay candidates parked in the outbox by earlier turns first, so a recovered candidate is
    // already part of this opening's summary.
    out.push(...replayStatementOutbox(cfg, now).lines);
    out.push(...statementBlock(cfg).lines);
    // Wake-up diet: each cycle's output goes into the main model's context, so the full lists cost
    // quota every cycle. With a known task the cycle reads only the lessons that match it and the
    // last 5 journal lines. Without a task there is nothing to rank against, so the safe default
    // (C10, cycleDietMode) keeps every curated local lesson -- already budgeted by lessonsMax --
    // and caps only the unbounded universal/machine pool to the top primed slice; with a task the
    // ranking is relevance-based, so quality there is unchanged. --all (or the tum overrides in
    // cycleDietMode) brings the full lists back.
    const taskFilter = typeof args.task === "string" ? args.task.trim() : "";
    const dieted = cycleDietMode(cfg, args) === "diyet";
    const splitCsv = (v) => (v === undefined || v === true ? [] : [].concat(v)).flatMap((x) => String(x).split(",")).map((x) => x.trim()).filter(Boolean);
    const dietQuery = { files: splitCsv(args.files), keywords: splitCsv(args.keywords), errors: splitCsv(args.errors), limit: Number(args.limit) || 12 };
    if (dieted && taskFilter) {
        const primed = memory.primeLessons(cfg, { task: taskFilter, ...dietQuery });
        out.push("", `ONCELIKLI DERSLER (görev: ${taskFilter}, ${primed.length}):`, ...(primed.length ? primed.map((l) => `  [${l.source}:${l.score}] ${l.text}`) : ["  (eşleşen ders yok)"]));
    } else if (dieted) {
        const capRaw = Number(cfg.evolution.lessonsMax);
        const cap = Number.isFinite(capRaw) && capRaw > 0 ? Math.floor(capRaw) : 40;
        const allLocal = memory.lessons(cfg);
        const ls = allLocal.slice(-cap);
        out.push("", `DERSLER (${ls.length}/${cap}):`, ...(ls.length ? ls.map((l) => "  " + l) : ["  (henüz yok)"]));
        if (allLocal.length > cap) out.push("  ! sınır aşıldı: benzerleri birleştir, eskimişi sil");
        const primed = memory.primeLessons(cfg, { task: "", ...dietQuery }).filter((p) => !ls.includes(p.text));
        if (primed.length) out.push("", `ONCELIKLI DERSLER (görev yok, ${primed.length}):`, ...primed.map((l) => `  [${l.source}:${l.score}] ${l.text}`));
    } else {
        const ls = memory.lessons(cfg);
        out.push("", `DERSLER (${ls.length}/${cfg.evolution.lessonsMax}):`, ...(ls.length ? ls.map((l) => "  " + l) : ["  (henüz yok)"]));
        if (ls.length > cfg.evolution.lessonsMax) out.push("  ! sınır aşıldı: benzerleri birleştir, eskimişi sil");
        const uni = projectLessons(cfg.root);
        if (uni.length) out.push("", `EVRENSEL DERSLER (paket + bu makine, .evrim/evrensel.md, ${uni.length}):`, ...uni.map((l) => "  " + l));
    }
    out.push("", "GUNLUK (son satırlar):", ...(memory.journalTail(cfg, dieted ? 5 : undefined) || "(boş)").split("\n").map((l) => "  " + l));
    if (dieted) out.push("", taskFilter ? "(göreve göre süzüldü; bütün dersler ve günlük: --all)" : "(diyet varsayılanı: yerel dersler tam, evrensel seçili, son 5 günlük satırı; tamamı: --all)");
    return done(g.decision);
}

// Close the cycle: journal entry, idle/distill counters, share charge, unlock. Returns lines[].
export function end(cfg, args = {}, now = new Date(), opts = {}) {
    args = args || {};
    opts = opts || {};
    const sleepOnly = Boolean(opts.sleepOnly);
    const state = loadState(cfg);
    const open = state.open || {};
    const id = typeof args.id === "string" ? args.id : open.id;
    const usage = parseUsage(args);
    const paceHistory = state.windowHistory || [];
    const tryLocalFallback = !usage && !opts.noLocalFallback && !args["no-local-fallback"] &&
        (opts.autoFallback === true || args.auto === true || (args.five === "unknown" && args.week === "unknown"));
    let resolvedUsage = usage;
    let fallbackGate = null;
    if (!usage && tryLocalFallback) {
        const fg = gate({ five: "unknown", week: "unknown" }, cfg.autonomy, now, { ...opts, autoFallback: true, root: cfg.root, cfg, paceHistory });
        if (fg.quotaSource === "local-blocks") {
            fallbackGate = fg;
            resolvedUsage = { five: fg.five, week: fg.week, fiveResetsAt: fg.fiveResetsAt || null, weekResetsAt: null, source: "local-blocks" };
        }
    }
    rememberQuota(cfg, resolvedUsage, now);
    const quota = usage
        ? `kota 5s %${usage.five ?? "?"} / hafta %${usage.week ?? "?"}`
        : (fallbackGate ? `kota 5s %${fallbackGate.five} / hafta %${fallbackGate.week} (local-blocks)` : "kota okunamadı");
    let commits = 0;
    if (open.head) { const r = git(["rev-list", "--count", `${open.head}..HEAD`], cfg.root); if (r.ok) commits = parseInt(r.out, 10) || 0; }
    if (open.tips && open.tips.length) {
        const r = git(["rev-list", "--count", "--branches", "--not", ...open.tips], cfg.root);
        if (r.ok) commits = Math.max(commits, parseInt(r.out, 10) || 0);
    }

    const cycleBurn = (!sleepOnly && open.usage && resolvedUsage && typeof open.usage.five === "number" && typeof resolvedUsage.five === "number" && (!open.usage.fiveResetsAt || !resolvedUsage.fiveResetsAt || sameWindow(open.usage.fiveResetsAt, resolvedUsage.fiveResetsAt)))
        ? Math.round((resolvedUsage.five - open.usage.five) * 10) / 10
        : null;

    if (sleepOnly) memory.appendJournal(cfg, `${stamp(now)} · uyku · ${quota}`, [String(args.reason || "kapı kapalı")]);
    else {
        const worth = String(args.worth || "").toLowerCase();
        memory.appendJournal(cfg, `${stamp(now)} · ${quota}`, [
            `Yaptım: ${args.did || "(yazılmadı)"}`,
            `Maliyet: ${args.cost || "(yazılmadı)"} · commit: ${commits} · Değdi: ${worth === "hayir" || worth === "hayır" ? "hayır" : "evet"}`,
            args.next ? `Sıradaki: ${args.next}` : ""
        ]);
        state.total += 1;
        state.sinceDistill += 1;
        if (commits > 0) state.idleCycles = 0; else { state.idleCycles += 1; state.wasted += 1; }
        share.charge(cfg.root, now);
    }

    const g = usage
        ? gate(usage, cfg.autonomy, now, { ...opts, paceHistory })
        : (fallbackGate || { decision: "KUCUK", sleepSeconds: 1800, reason: "kota okunamadı" });

    if (resolvedUsage) {
        recordWindowObservation(state, resolvedUsage, sleepOnly ? 0 : commits, now, {
            mode: g.pace ? g.pace.mode : null,
            decision: g.decision,
            burn: cycleBurn,
            sleepOnly
        });
    }
    const tune = resolvedUsage ? evaluateWindowAndTune(cfg, state, resolvedUsage, now, opts) : { tuned: false, lines: [] };
    if (tune.tuned && g.pace && resolvedUsage) {
        const gatesCfg = cfg.autonomy.gates;
        g.pace = pace(resolvedUsage, gatesCfg, now, (gatesCfg.paceWindowHours || 5) * 3600, gatesCfg.paceBand || 8, state.windowHistory || []);
        if (g.decision === "GO" && g.pace) g.sleepSeconds = g.pace.wakeSeconds;
    }

    state.open = null;
    writeJson(cycleState(cfg), state);
    // Release only when this end() is closing the very cycle that is open (state.open.id, captured
    // before it was cleared): a mismatched or absent identity must never drop a live lock. The token
    // read with the identity check is handed to release so a lock taken over in between survives.
    // (The conscious force paths in recover / CLI lock are unaffected.)
    if (open.id && id === open.id) {
        const lockFile = path.join(autonomyDir(cfg), "lock");
        const cur = lockInfo(lockFile, cfg.autonomy.lockStaleMinutes, now);
        if (cur.held && cur.session === open.id) release(lockFile, open.id, false, cur.token ? { token: cur.token } : {});
        const mLock = share.machineLock(), mId = cfg.project + ":" + open.id;
        const mInfo = lockInfo(mLock, cfg.autonomy.lockStaleMinutes, now);
        if (mInfo.held && mInfo.session === mId) release(mLock, mId, false, mInfo.token ? { token: mInfo.token } : {});
    }

    const notes = memory.notes(cfg);
    const finalCheck = (!sleepOnly && !args["ignore-final"] && !opts.ignoreFinal && !notes.unread.length && !notes.stop)
        ? checkFinalForm(cfg, state, { skipVerify: Boolean(args["skip-verify"] || opts.skipVerify) })
        : { done: false };
    if (finalCheck.done && !opts.noNotify) {
        notifyOwner(cfg, {
            deliverablePath: finalCheck.deliverablePath,
            deliverable: finalCheck.deliverable,
            criteria: finalCheck.criteria,
            silent: opts.silentNotify,
            now
        });
    }

    // C7: no candidate proposed this turn stays unwritten at close. statementCandidate already tries
    // to write immediately; this last flush catches anything parked earlier (healed failures, events
    // enqueued by the harness without a flush attempt) before the cycle locks are released.
    const candidateFlush = flushStatementCandidates(cfg, now);

    const out = [
        `KAPANDI: ${sleepOnly ? "uyku çevrimi" : `çevrim ${state.total}, ${commits} commit`}`,
        ...(fallbackGate ? [`KOTA_KAYNAGI: local-blocks (${quota})`] : []),
        `UYKU: ${finalCheck.done ? 0 : g.sleepSeconds}`,
        `SONRAKI_KAPI: ${finalCheck.done ? `BITTI (${finalCheck.reason})` : `${g.decision} (${g.reason})`}`,
        ...(finalCheck.done ? [`DELIVERABLE: ${finalCheck.deliverablePath}`] : []),
        ...(g.pace && g.pace.summary ? [`TEMPO: ${g.pace.summary}`] : []),
        ...tune.lines,
        ...candidateFlush.lines
    ];
    if (cycleBurn !== null) {
        const gates = cfg.autonomy.gates;
        if (cycleBurn > gates.stepShareAlarm) out.push(`UYARI: bu çevrim pencerenin %${cycleBurn}'ini yedi (alarm eşiği %${gates.stepShareAlarm}); sebebini bul ve DERSLER'e yaz`);
        else if (cycleBurn > gates.cycleShareMax) out.push(`UYARI: bu çevrim pencerenin %${cycleBurn}'ini yedi (hedef ≤ %${gates.cycleShareMax}); sonraki çevrimi küçült`);
    }
    return out;
}

// --- statement.candidate event + outbox replay (C7) -------------------------------------------
// Faz5 contract (BUYUK_RESIM §4/Faz5): during a turn the harness proposes a statement candidate; the
// motor records the event durably, writes it to the ledger (statements.appendStatement, the one write
// path, idempotent by canonical id) before the turn closes, and parks failures in an outbox queue.
// At the next cycle opening the queue is replayed (begin wiring above), so a candidate produced in a
// turn that died mid-write is not lost. Event shape: { type: "statement.candidate", id, kind, text,
// actor, status, supersedes, source: { oturum, tur, kanal }, confidence, at }. The id is the ledger
// id (statements.idOf), so the same candidate can never become two ledger lines. Status on the event
// is "aday" (proposed, not yet in the ledger); the ledger itself derives etkin/eski on read and never
// stores a status.
// C6 merge seam (resolved): statements.js owns the single outbox queue
// (.evrim/beyanlar.outbox.jsonl, enqueueOutbox/drainOutbox above in statements.js);
// the local statementOutboxFile fallback below is only for a statements module without
// the seam, and is unreachable while the seam exists.
const statementOutboxFile = (root) => path.join(root, ".evrim", "beyan-outbox.jsonl");
const normSupersedes = (v) => [...new Set((Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).flatMap((x) => String(x).split(",")).map((x) => x.trim()).filter(Boolean))];
const normTur = (v) => v === undefined || v === null || v === "" ? null : (Number.isFinite(Number(v)) && /^-?\d+(\.\d+)?$/.test(String(v).trim()) ? Number(v) : v);
const isoOf = (now) => (now instanceof Date ? now.toISOString() : now ? String(now) : new Date().toISOString());

// Build one statement.candidate event (pure; no file IO). ctx supplies defaults the harness does not
// know: the open cycle's id/turn (oturum/tur), the actor, and the clock (opts.now in statementCandidate).
export function statementCandidateEvent(input = {}, ctx = {}) {
    const kind = String(input.kind || "karar").trim().toLocaleLowerCase("tr");
    if (!statements.KINDS.includes(kind)) throw new Error(`geçersiz kind: ${input.kind} (karar | kural | tercih | red olmalı)`);
    const confidence = String(input.confidence || "aday").trim().toLocaleLowerCase("tr");
    if (!statements.CONFIDENCES.includes(confidence)) throw new Error(`geçersiz confidence: ${input.confidence} (beyan | aday olmalı)`);
    const text = statements.normText(input.text);
    if (!text) throw new Error("beyan adayı metni boş olamaz");
    if (text.length > statements.MAX_TEXT) throw new Error(`beyan adayı en çok ${statements.MAX_TEXT} karakter olabilir (gelen: ${text.length})`);
    const supersedes = normSupersedes(input.supersedes);
    const src = input.source && typeof input.source === "object" ? input.source : {};
    const oturum = input.oturum ?? src.oturum ?? ctx.oturum ?? null;
    const kanal = input.kanal ?? src.kanal ?? ctx.kanal ?? "sohbet";
    return {
        type: "statement.candidate",
        id: statements.idOf(kind, text, supersedes),
        kind,
        text,
        actor: String(input.actor ?? ctx.actor ?? "harness"),
        status: "aday",
        supersedes,
        source: {
            oturum: oturum === null || oturum === "" ? null : String(oturum),
            tur: normTur(input.tur ?? src.tur ?? ctx.tur ?? null),
            kanal: kanal ? String(kanal) : "sohbet"
        },
        confidence,
        at: isoOf(ctx.now)
    };
}

function outboxEnqueue(root, event) {
    if (typeof statements.enqueueOutbox === "function") { statements.enqueueOutbox(root, event); return; }
    const f = statementOutboxFile(root);
    const raw = readText(f, "");
    appendText(f, (raw && !raw.endsWith("\n") ? "\n" : "") + JSON.stringify(event) + "\n");
}

function outboxRead(root) {
    const events = [], torn = [];
    for (const l of lines(readText(statementOutboxFile(root), ""))) {
        if (!l.trim()) continue;
        try {
            const e = JSON.parse(l);
            if (e && typeof e === "object" && typeof e.id === "string" && typeof e.text === "string") events.push(e);
            else torn.push(l);
        } catch (_) { torn.push(l); }
    }
    return { events, torn };
}

// Rewrite the local queue with what is still parked. Torn lines are kept verbatim (never silently
// dropped, the ledger's own rule); an empty queue removes the file so "no outbox" stays the norm.
function outboxRewrite(root, events, torn) {
    const f = statementOutboxFile(root);
    const kept = [...events.map((e) => JSON.stringify(e)), ...torn];
    if (!kept.length) { try { fs.unlinkSync(f); } catch (_) { /* already gone */ } return; }
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, kept.join("\n") + "\n", "utf8");
}

// Drain the queue once: every parked candidate is offered to the ledger; written and duplicate
// candidates leave the queue, failures stay parked with their reason. Returns { written, kept,
// errors, lines } — lines are empty when the queue was empty, so a normal opening/closing gains
// no noise.
export function flushStatementCandidates(cfg, now = new Date()) {
    const delegated = typeof statements.drainOutbox === "function";
    const { events, torn } = delegated
        ? { events: (statements.drainOutbox(cfg.root) || []).filter((e) => e && typeof e === "object" && typeof e.id === "string" && typeof e.text === "string"), torn: [] }
        : outboxRead(cfg.root);
    const written = [], kept = [], errors = [];
    for (const event of events) {
        try {
            const r = statements.appendStatement(cfg.root, {
                kind: event.kind,
                text: event.text,
                supersedes: event.supersedes || [],
                source: event.source || {},
                confidence: event.confidence || "aday",
                actor: event.actor || "harness",
                now: event.at || now
            });
            // appendStatement queues on I/O failure itself (C6): that is a kept candidate,
            // not a written one — report it as queued, the entry is already in the outbox.
            if (r.queued && !r.duplicate) {
                kept.push(event);
                errors.push(`${event.id}: defter yazımı başarısız, kuyruğa alındı`);
                continue;
            }
            written.push({ event, entry: r.entry, duplicate: r.duplicate });
        } catch (e) {
            kept.push(event);
            errors.push(`${event.id}: ${e.message}`);
        }
    }
    if (delegated) { for (const ev of kept) outboxEnqueue(cfg.root, ev); }
    else outboxRewrite(cfg.root, kept, torn);
    const lines = [
        ...written.map((w) => `${w.duplicate ? "BEYAN_TEKRAR" : "BEYAN_YAZILDI"}: ${w.event.id} [${w.event.kind}] ${w.event.text}`),
        ...errors.map((e) => `BEYAN_KUYRUKTA: ${e}`)
    ];
    return { written, kept, errors, lines };
}

// Opening replay is the same drain, named for the begin() wiring above.
export const replayStatementOutbox = (cfg, now = new Date()) => flushStatementCandidates(cfg, now);

// Propose a candidate mid-turn: record the event in the outbox first (durable even if this process
// dies right after), then try to write it to the ledger right away. A failed write (privacy refusal,
// IO) never throws into the turn — the event stays queued and replay retries it at the next opening,
// and end() flushes once more before close. Returns { event, written, duplicate, queued, entry,
// error, lines }; invalid kind/confidence/blank or over-long text throw (programmer error, like
// appendStatement).
export function statementCandidate(cfg, input = {}, opts = {}) {
    const now = opts.now || new Date();
    const state = loadState(cfg);
    const open = state.open || {};
    const event = statementCandidateEvent(input, {
        now,
        oturum: opts.oturum ?? open.id ?? null,
        tur: opts.tur ?? (open.id ? state.total + 1 : null),
        actor: opts.actor
    });
    outboxEnqueue(cfg.root, event);
    const flushed = flushStatementCandidates(cfg, now);
    const mine = flushed.written.find((w) => w.event.id === event.id) || null;
    const stillQueued = flushed.kept.some((e) => e.id === event.id);
    return {
        event,
        written: Boolean(mine && !mine.duplicate),
        duplicate: Boolean(mine && mine.duplicate),
        queued: stillQueued,
        entry: mine ? mine.entry : null,
        error: stillQueued ? (flushed.errors.find((e) => e.startsWith(event.id + ":")) || null) : null,
        lines: flushed.lines
    };
}

export function markDistilled(cfg, now = new Date()) {
    const state = loadState(cfg);
    state.sinceDistill = 0;
    state.lastDistillAt = nowIso(now);
    writeJson(cycleState(cfg), state);
}

// Re-inject compact context after compaction: current phase, blockers, and task-relevant lessons.
export function prime(cfg, args = {}, now = new Date()) {
    args = args || {};
    const splitCsv = (v) => (v === undefined || v === true ? [] : [].concat(v)).flatMap((x) => String(x).split(",")).map((x) => x.trim()).filter(Boolean);
    const task = typeof args.task === "string" ? args.task.trim() : "";
    const state = loadState(cfg);
    const notes = memory.notes(cfg);
    const qAns = memory.answered(cfg);
    const quota = lastQuota(cfg);
    const recovery = find(cfg, now);
    const summary = memory.summaryNow(cfg);

    const phase = {
        project: cfg.project,
        totalCycles: state.total,
        idleCycles: state.idleCycles,
        sinceDistill: state.sinceDistill,
        openCycle: state.open ? state.open.id : null,
        summary: summary || null,
        task: task || null
    };

    const blockers = [];
    if (notes.stop) blockers.push("NOTLAR.md içinde DUR satırı var");
    if (notes.unread.length) blockers.push(`okunmamış sahip notu: ${notes.unread.length}`);
    if (qAns.answered.length) blockers.push(`cevaplanmış soru: ${qAns.answered.length}`);
    if (qAns.openCount > 0) blockers.push(`açık soru: ${qAns.openCount}`);
    const w = cfg.autonomy && cfg.autonomy.watchdog;
    if (w && state.idleCycles >= w.idleCyclesSleep) blockers.push(`üst üste ${state.idleCycles} commit'siz çevrim (uyku eşiği ${w.idleCyclesSleep})`);
    else if (w && state.idleCycles >= w.idleCyclesChangeApproach) blockers.push(`üst üste ${state.idleCycles} commit'siz çevrim (yaklaşım değiştir)`);
    for (const f of recovery) blockers.push(`${f.text}${f.fixable ? " (cv recover --fix)" : ""}`);

    const primed = memory.primeLessons(cfg, {
        task,
        files: splitCsv(args.files),
        keywords: splitCsv(args.keywords),
        errors: splitCsv(args.errors),
        limit: Number(args.limit) || 12
    });
    const decisions = statementBlock(cfg);
    // Self-reflection (H34): the previous run-end autopsies in a fixed budget (newest 3, short lines,
    // source-guarded in knowledge.autopsySummary) — no block at all when there is nothing to reflect on.
    const autopsies = knowledge.autopsySummary(cfg.root);

    const lines = [
        `ASAMA: ${cfg.project} · çevrim ${state.total}${state.open ? ` (açık: ${state.open.id})` : ""} · commit'siz: ${state.idleCycles}`,
        ...(task ? [`GOREV: ${task}`] : []),
        ...(summary ? [`OZET: ${summary}`] : []),
        ...(quota ? [`SON_KOTA: 5s %${quota.five}, hafta %${quota.week} (${String(quota.at).slice(0, 16)}Z)`] : ["SON_KOTA: yok"]),
        "",
        `ENGELLEYICILER (${blockers.length}):`,
        ...(blockers.length ? blockers.map((b) => "  - " + b) : ["  (yok)"]),
        ...(notes.unread.length ? ["", "SAHIBININ NOTLARI:", ...notes.unread.map((l) => "  " + l)] : []),
        ...(qAns.answered.length ? ["", "CEVAPLANMIS SORULAR:", ...qAns.answered.map((a) => `  ${a.question} → ${a.answer}`)] : []),
        ...decisions.lines,
        ...(autopsies.length ? ["", `ONCEKI OTOPSILER (${autopsies.length}):`, ...autopsies.map((l) => "  " + l)] : []),
        "",
        `DERSLER (${primed.length}):`,
        ...(primed.length ? primed.map((l) => `  [${l.source}:${l.score}] ${l.text}`) : ["  (yok)"]),
        "",
        "GUNLUK (son):",
        ...(memory.journalTail(cfg, 6) || "(boş)").split("\n").map((l) => "  " + l)
    ];

    return { phase, blockers, lessons: primed, statements: decisions.items, autopsies, lines };
}
