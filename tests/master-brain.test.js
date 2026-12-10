// core/fleet/master-brain: dinamik Başmimar seçimi, %85 devri, eşitlik
// determinizmi, görev dağıtımı/çakışma, takılma kurtarma, sıfır kayıplı bayrak
// devri, çapraz-aile doğrulama ve MasterBrain.tick akışı. Ağ yok; saat ve
// rastgelelik sahte/enjekte.
import fs from "node:fs";
import path from "node:path";
import { test, tmpDir, eq, ok } from "./harness.js";
import {
    DEFAULTS,
    MasterBrain,
    chooseMaster,
    handoff,
    pickVerifier,
    planTasks,
    recoverStuck,
    scopesOverlap,
} from "../core/fleet/master-brain.js";
import { clearPlugins, registerPlugin } from "../core/fleet/plugins.js";

const engine = (id, family, intelligence, extra = {}) => ({
    id,
    family,
    intelligence,
    efficiency: intelligence,
    quotaHealth: intelligence,
    warmContext: 0,
    quotaUsedPct: 10,
    capabilities: ["code"],
    ...extra,
});

const planEngine = (id, family, extra = {}) => engine(id, family, 80, extra);

// --- Başmimar seçimi ---

test("seçim: en yüksek band skoru Başmimar olur", () => {
    const r = chooseMaster([engine("a", "claude", 90), engine("b", "codex", 50)]);
    eq(r.master, "a");
    eq(r.reason, "top");
    eq(r.handoff, false);
    eq(r.family, "claude");
    eq(r.crossFamily, null, "önceki yok");
});

test("seçim: kullanım %85'e ulaşan motor bayrağı devreder", () => {
    const a = engine("a", "claude", 100, { quotaUsedPct: 85 });
    const b = engine("b", "codex", 80, { quotaUsedPct: 10 });
    const r = chooseMaster([a, b]);
    eq(r.master, "b");
    eq(r.handoff, true);
    eq(r.reason, "quota-handoff");
    eq(r.threshold, 85);
    eq(r.ranked.map((x) => x.id), ["a", "b"], "skor sırası korunur");
});

test("seçim: 84.99 uygun, tam 85 devreder (sınır dışlayıcı)", () => {
    const almost = engine("a", "claude", 100, { quotaUsedPct: 84.99 });
    const b = engine("b", "codex", 10, { quotaUsedPct: 10 });
    eq(chooseMaster([almost, b]).master, "a");
    almost.quotaUsedPct = 85;
    eq(chooseMaster([almost, b]).master, "b");
});

test("seçim: tüm motorlar tükenmişse en iyi yine seçilir, kilitlenme yok", () => {
    const a = engine("a", "claude", 100, { quotaUsedPct: 90 });
    const b = engine("b", "codex", 90, { quotaUsedPct: 95 });
    const r = chooseMaster([a, b]);
    eq(r.master, "a");
    eq(r.reason, "all-exhausted");
    eq(r.handoff, false);
    eq(r.exhausted, true, "band exhausted geçişi");
    eq(r.ranked.every((x) => x.eligible === false), true, "ranked eligible hepsi false");
    eq(chooseMaster([engine("a", "claude", 100)]).exhausted, false, "uygun varsa false");
});

test("seçim: eşitlikte kimlik artan sıra deterministik", () => {
    const make = (id) => engine(id, "claude", 70);
    const r1 = chooseMaster([make("b"), make("a")]);
    const r2 = chooseMaster([make("a"), make("b")]);
    eq(r1.master, "a");
    eq(r2.master, "a");
    eq(r1.ranked.map((x) => x.id), ["a", "b"]);
    eq(r1.ranked.map((x) => x.id), r2.ranked.map((x) => x.id));
});

test("seçim: sıcak bağlam bonusu önceki motoru öne geçirir ve taşınır", () => {
    const a = engine("a", "claude", 100);
    const b = engine("b", "codex", 99);
    const weights = { intelligence: 1, warmContext: 1 };
    eq(chooseMaster([a, b], { weights }).master, "a", "bonussuz");
    const r = chooseMaster([a, b], { weights, warmEngine: "b", warmBonus: 5 });
    eq(r.master, "b");
    ok(r.warm.engines.includes("b"), "sıcak motor listede");
    eq(r.ranked.find((x) => x.id === "b").engine.warmContext, 5, "bonus uygulandı");
    ok(r.ranked.find((x) => x.id === "b").warm, "sıcak işareti");
});

test("seçim: çapraz-aile bilgisi farklı, aynı ve bilinmeyen için doğru", () => {
    const a = engine("a", "claude", 100);
    const b = engine("b", "codex", 90);
    const different = chooseMaster([a, b], { previous: "b" });
    eq(different.crossFamily.different, true);
    eq(different.crossFamily.fromFamily, "codex");
    eq(different.crossFamily.toFamily, "claude");
    const same = chooseMaster([a, b], { previous: { id: "eski", family: "claude" } });
    eq(same.crossFamily.different, false);
    const unknown = chooseMaster([a, b], { previous: "hayalet" });
    eq(unknown.crossFamily, null);
});

test("seçim: boş/eksik motor listesi güvenli", () => {
    const r = chooseMaster([]);
    eq(r.master, null);
    eq(r.reason, "empty");
    eq(r.ranked, []);
    eq(chooseMaster(null).master, null);
    eq(chooseMaster([null, {}, { id: null }]).master, null);
});

// --- görev dağıtımı ---

test("dağıtım: tüm görevler motorlara dağıtılır", () => {
    const engines = [planEngine("e1", "claude"), planEngine("e2", "codex")];
    const plan = planTasks([
        { id: "t1", files: ["core/a.js"] },
        { id: "t2", files: ["docs/x.md"] },
    ], engines);
    eq(plan.unassigned, []);
    eq(plan.assignments.length, 2);
    ok(plan.assignments.every((a) => a.engine), "her görevde motor");
    eq(plan.lanesUsed, 2);
});

test("dağıtım: aynı dosyaya dokunan görevler aynı motor ve şeritte", () => {
    const engines = [planEngine("e1", "claude"), planEngine("e2", "codex")];
    const plan = planTasks([
        { id: "t1", files: ["core/a.js"], priority: 9 },
        { id: "t2", files: ["core"], priority: 8 },
        { id: "t3", files: ["docs/x.md"], priority: 7 },
    ], engines, { maxParallel: 4 });
    const a1 = plan.assignments.find((a) => a.taskId === "t1");
    const a2 = plan.assignments.find((a) => a.taskId === "t2");
    eq(a1.engine, a2.engine, "aynı motor");
    eq(a1.lane, a2.lane, "aynı şerit");
    eq(plan.conflicts.length, 1);
    eq(plan.conflicts[0].tasks, ["t1", "t2"]);
});

test("dağıtım: bağımlı görevler de aynı şeride girer", () => {
    const engines = [planEngine("e1", "claude"), planEngine("e2", "codex")];
    const plan = planTasks([
        { id: "t1", files: ["a.js"] },
        { id: "t2", files: ["b.js"], dependsOn: ["t1"] },
    ], engines);
    const a1 = plan.assignments.find((a) => a.taskId === "t1");
    const a2 = plan.assignments.find((a) => a.taskId === "t2");
    eq(a1.lane, a2.lane);
});

test("dağıtım: beceri uyumu — yalnız yetenekli motor alır, yoksa capability", () => {
    const engines = [
        planEngine("e1", "claude", { capabilities: ["code"] }),
        planEngine("e2", "codex", { capabilities: ["rust"] }),
    ];
    const plan = planTasks([
        { id: "t1", requires: ["rust"] },
        { id: "t2", requires: ["cobol"] },
    ], engines);
    eq(plan.assignments.find((a) => a.taskId === "t1").engine, "e2");
    eq(plan.unassigned, [{ taskId: "t2", reason: "capability" }]);
});

test("dağıtım: maxParallel şerit açar, kalan işler queued olur", () => {
    const engines = [planEngine("e1", "claude")];
    const plan = planTasks([
        { id: "t1", files: ["a.js"] },
        { id: "t2", files: ["b.js"] },
        { id: "t3", files: ["c.js"] },
    ], engines, { maxParallel: 2 });
    eq(plan.lanesUsed, 2);
    eq(plan.queued.length, 1);
    eq(plan.queued[0].status, "queued");
    eq(plan.queued[0].engine, "e1");
    eq(plan.queued[0].lane, null);
});

test("dağıtım: sınırlı şeritte yüksek öncelik önce başlar", () => {
    const engines = [planEngine("e1", "claude")];
    const plan = planTasks([
        { id: "a", files: ["a.js"], priority: 1 },
        { id: "b", files: ["b.js"], priority: 9 },
        { id: "c", files: ["c.js"], priority: 5 },
    ], engines, { maxParallel: 1 });
    eq(plan.lanes.length, 1);
    eq(plan.lanes[0].tasks, ["b"]);
    eq(plan.queued.map((q) => q.taskId), ["c", "a"]);
});

test("dağıtım: %85 üstü motor yeni iş almaz; uygun yoksa quota", () => {
    const engines = [
        planEngine("e1", "claude", { quotaUsedPct: 90 }),
        planEngine("e2", "codex", { quotaUsedPct: 95 }),
    ];
    const plan = planTasks([{ id: "t1" }], engines);
    eq(plan.unassigned, [{ taskId: "t1", reason: "quota" }]);
    const okPlan = planTasks([{ id: "t1" }], [planEngine("e1", "claude", { quotaUsedPct: 84.99 })]);
    eq(okPlan.unassigned, []);
});

test("dağıtım: boş motor listesinde no-engine, görev kaybolmaz", () => {
    const plan = planTasks([{ id: "t1" }, { id: "t2" }], []);
    eq(plan.lanes, []);
    eq(plan.unassigned.map((u) => u.reason), ["no-engine", "no-engine"]);
    eq(plan.assignments.length, 2);
});

test("dağıtım: motor yükü dengelenir, kapsam yardımcısı doğru", () => {
    ok(scopesOverlap(["core"], ["core/a.js"]), "klasör/dosya");
    ok(scopesOverlap(["a/b.js"], ["a\\b.js"]), "ters bölü");
    ok(!scopesOverlap(["a.js"], ["b.js"]), "farklı dosya");
    const engines = [planEngine("e1", "claude"), planEngine("e2", "codex")];
    const plan = planTasks([{ id: "t1", files: ["a.js"] }, { id: "t2", files: ["b.js"] }], engines);
    eq(new Set(plan.assignments.map((a) => a.engine)).size, 2);
    eq(plan.engines.map((e) => e.load), [1, 1]);
});

// --- takılma kurtarma ---

test("kurtarma: tek hata retry, bekleme deterministik", () => {
    const h = [{ status: "error", reason: "boom" }];
    const r1 = recoverStuck({ id: "t1" }, h);
    const r2 = recoverStuck({ id: "t1" }, h);
    eq(r1.action, "retry");
    eq(r1.attempts, 1);
    eq(r1.nextAttempt, 2);
    eq(r1.blocked, false);
    ok(r1.waitMs > 0, "geri çekilme var");
    eq(r1.waitMs, r2.waitMs, "aynı tohum aynı bekleme");
});

test("kurtarma: 3 başarısız denemede duvar → skip + blocked", () => {
    const r = recoverStuck({ id: "t1" }, [
        { status: "error", reason: "a" },
        { status: "error", reason: "b" },
        { status: "error", reason: "c" },
    ]);
    eq(r.action, "skip");
    eq(r.wall, true);
    eq(r.blocked, true);
    eq(r.mark.blocked, true);
    eq(r.mark.action, "skip");
    ok(/duvar/.test(r.reason), r.reason);
});

test("kurtarma: tekrar dedektörü aynı imzada duvardan önce durdurur", () => {
    const r = recoverStuck({ id: "t1" }, [
        { status: "error", signature: "aynı-hata" },
        { status: "error", signature: "aynı-hata" },
    ]);
    eq(r.repeated, true);
    eq(r.repeats, 2);
    eq(r.action, "skip");
    eq(r.wall, false, "duvardan önce");
    ok(/tekrar/.test(r.reason), r.reason);
});

test("kurtarma: freeze ayarı ve kritik görev dondurur", () => {
    const history = [{ status: "error" }, { status: "error" }, { status: "error" }];
    eq(recoverStuck({ id: "t1" }, history, { onWall: "freeze" }).action, "freeze");
    const critical = recoverStuck({ id: "t1", critical: true }, history);
    eq(critical.action, "freeze");
    eq(critical.freeze, true);
    eq(critical.blocked, true);
});

test("kurtarma: tamamlanmış görevde blocked false", () => {
    const r = recoverStuck({ id: "t1" }, [{ status: "ok" }, { status: "done" }]);
    eq(r.done, true);
    eq(r.blocked, false);
    eq(r.action, "skip");
    eq(r.stuck, false);
});

test("kurtarma: 429 sınıfları — kalıcı hata skip, hız sınırı retry, kota devir", () => {
    const hard = recoverStuck({ id: "t1" }, [{ status: "error", error: { status: 400 } }]);
    eq(hard.kind, "hard_error");
    eq(hard.action, "skip");
    const rate = recoverStuck({ id: "t2" }, [{ status: "error", error: { status: 429, headers: { "retry-after": "5" } } }]);
    eq(rate.kind, "rate_limit");
    eq(rate.action, "retry");
    ok(rate.waitMs > 0);
    const quota = recoverStuck({ id: "t3" }, [{
        status: "error",
        error: { status: 429, headers: { "anthropic-ratelimit-unified-5h-status": "rejected" } },
    }]);
    eq(quota.kind, "quota_exhausted");
    eq(quota.action, "skip");
    eq(quota.handoff, true);
});

// --- bayrak devri ---

test("devir: bağlam, açık işler ve kilitler sıfır kayıpla taşınır", () => {
    const state = {
        context: { summary: "yarım iş" },
        tasks: [{ id: "a", status: "done" }, { id: "b", status: "in_progress", files: ["core/x.js"] }],
        locks: [{ path: "core/x.js", owner: "from", kind: "file" }],
        worktrees: [{ path: "../wt-x", branch: "evrim/x" }],
        extra: { keep: true },
    };
    const r = handoff("from", "to", state, { now: 0, families: { from: "claude", to: "codex" } });
    eq(r.ok, true);
    eq(r.crossFamily, true);
    eq(r.summary, "yarım iş");
    eq(r.openTasks.map((t) => t.id), ["b"]);
    eq(r.locks.length, 1);
    eq(r.worktrees.length, 1);
    eq(r.payload.state.extra.keep, true);
    eq(r.receipt.counts, { tasks: 2, openTasks: 1, locks: 1, worktrees: 1 });
    eq(r.receipt.at, "1970-01-01T00:00:00.000Z");
    ok(r.receipt.digest.length === 64, "sha256 özeti");
    eq(r.handoffReceipt.id, r.receipt.id, "makbuz takma adı");
    eq(r.lossless, true);
    eq(r.losses, []);
});

test("devir: girdi değişmez; makbuz JSON'a yazılıp geri okunabilir", () => {
    const state = {
        context: { summary: "x" },
        tasks: [{ id: "a", status: "pending" }],
        locks: [{ path: "a.js", owner: "from" }],
    };
    const r = handoff("from", "to", state, { families: { from: "claude", to: "codex" } });
    state.context.summary = "değişti";
    state.locks[0].owner = "başkası";
    eq(r.payload.state.context.summary, "x", "derin kopya");
    eq(r.locks[0].owner, "from", "kilit kopyası");
    const dir = tmpDir("brain-handoff");
    const file = path.join(dir, "receipt.json");
    fs.writeFileSync(file, JSON.stringify(r.payload));
    const back = JSON.parse(fs.readFileSync(file, "utf8"));
    eq(back.state.context.summary, "x");
    eq(back.openTasks[0].id, "a");
});

test("devir: aynı motor noop, eksik motor güvenli", () => {
    const same = handoff("a", "a", { tasks: [] }, { families: { a: "claude" } });
    eq(same.ok, true);
    eq(same.noop, true);
    eq(same.reason, "same-engine");
    const missing = handoff(null, "b", {});
    eq(missing.ok, false);
    eq(missing.reason, "missing-engine");
    eq(missing.receipt, null);
});

test("devir: aileler bilinmiyorsa crossFamily null", () => {
    const r = handoff("a", "b", {});
    eq(r.crossFamily, null);
    eq(r.receipt.crossFamily, null);
    const obj = handoff({ id: "a", family: "claude" }, { id: "b", family: "claude" }, {});
    eq(obj.crossFamily, false);
});

// --- çapraz-aile doğrulama ---

test("doğrulama: farklı aileden doğrulayıcı seçilir", () => {
    const engines = [
        engine("e1", "claude", 100),
        engine("e2", "codex", 90),
        engine("e3", "claude", 95),
    ];
    const r = pickVerifier({ id: "t1", engine: "e1" }, engines);
    eq(r.verifier, "e2");
    eq(r.family, "codex");
    eq(r.executorFamily, "claude");
    eq(r.crossFamily, true);
    eq(r.reason, "ok");
});

test("doğrulama: farklı aile yoksa null + gerekçe", () => {
    const engines = [engine("e1", "claude", 100), engine("e2", "claude", 90)];
    const r = pickVerifier({ id: "t1", engine: "e1" }, engines);
    eq(r.verifier, null);
    eq(r.reason, "no-cross-family");
});

test("doğrulama: yetenek ve kota süzgeçleri", () => {
    const engines = [
        engine("e1", "claude", 100),
        engine("e2", "codex", 90, { capabilities: [] }),
    ];
    eq(pickVerifier({ id: "t1", engine: "e1" }, engines, { requireCapability: "verify" }).reason, "no-capable");
    const quota = [
        engine("e1", "claude", 100),
        engine("e2", "codex", 90, { quotaUsedPct: 90 }),
    ];
    eq(pickVerifier({ id: "t1", engine: "e1" }, quota).reason, "no-quota");
});

test("doğrulama: yapan aile bilinmiyorsa null", () => {
    const r = pickVerifier({ id: "t1" }, [engine("e2", "codex", 90)]);
    eq(r.verifier, null);
    eq(r.reason, "executor-unknown");
});

// --- MasterBrain ---

test("beyin: ilk tick seçer, ikinci tick %85 devrini makbuzla yapar", () => {
    const brain = new MasterBrain({ now: () => 1000, random: () => 0.5, settings: { verify: false } });
    const t1 = brain.tick({
        engines: [engine("a", "claude", 100, { quotaUsedPct: 10 }), engine("b", "codex", 90, { quotaUsedPct: 10 })],
        tasks: [],
    });
    eq(t1.selection.master, "a");
    eq(t1.handoff, null, "ilk tick devir yok");
    const t2 = brain.tick({
        engines: [engine("a", "claude", 100, { quotaUsedPct: 90 }), engine("b", "codex", 90, { quotaUsedPct: 10 })],
        tasks: [],
        state: { context: { summary: "devredilen" } },
    });
    eq(t2.selection.master, "b");
    ok(t2.handoff, "devir var");
    eq(t2.handoff.from, "a");
    eq(t2.handoff.to, "b");
    eq(t2.handoff.crossFamily, true);
    eq(t2.handoff.receipt.at, "1970-01-01T00:00:01.000Z");
    eq(t2.handoff.receipt.nonce, "0.5");
});

test("beyin: hepsi doluyken devir yapmaz, son iyi master yerinde kalır", () => {
    const brain = new MasterBrain({ now: () => 1000, random: () => 0.5, settings: { verify: false } });
    const t1 = brain.tick({
        engines: [engine("a", "claude", 100, { quotaUsedPct: 10 }), engine("b", "codex", 80, { quotaUsedPct: 10 })],
        tasks: [],
    });
    eq(t1.selection.master, "a");
    eq(t1.selection.exhausted, false);
    eq(t1.selection.ranked.every((x) => x.eligible === true), true, "t1'de hepsi uygun");
    eq(brain.currentMaster, "a");
    const t2 = brain.tick({
        engines: [engine("a", "claude", 100, { quotaUsedPct: 90 }), engine("b", "codex", 80, { quotaUsedPct: 86 })],
        tasks: [],
        state: { context: { summary: "devredilen" } },
    });
    eq(t2.selection.master, "b", "seçim en az doluyu gösterir");
    eq(t2.selection.exhausted, true, "tick exhausted'ı taşır");
    eq(t2.selection.reason, "all-exhausted");
    eq(t2.selection.ranked.every((x) => x.eligible === false), true, "ranked eligible hepsi false");
    eq(t2.handoff, null, "dolu hedefe devir yok");
    eq(t2.state.currentMaster, "a", "son iyi master kalır");
    eq(brain.currentMaster, "a");
    eq(brain.currentFamily, "claude");
});

test("beyin: kurtarma engellenen görevi plana sokmaz", () => {
    const brain = new MasterBrain({ now: () => 5, settings: { verify: false } });
    const r = brain.tick({
        engines: [planEngine("e1", "claude")],
        tasks: [{ id: "t1", files: ["a.js"] }, { id: "t2", files: ["b.js"] }],
        history: {
            t1: [{ status: "error" }, { status: "error" }, { status: "error" }],
        },
    });
    ok(r.blocked.includes("t1"));
    eq(r.recovery.find((x) => x.task === "t1").action, "skip");
    eq(r.plan.assignments.map((a) => a.taskId), ["t2"]);
});

test("beyin: boş tick ve boş motor çökmez", () => {
    clearPlugins();
    const brain = new MasterBrain({ now: () => 1, random: () => 0.1 });
    const r = brain.tick();
    eq(r.selection.master, null);
    eq(r.plan.assignments, []);
    eq(r.recovery, []);
    eq(r.handoff, null);
    eq(r.blocked, []);
    ok(r.state && r.state.currentMaster === null);
});

test("beyin: motor listesi boşsa plugins defterinden okur", () => {
    clearPlugins();
    registerPlugin({ id: "e1", kind: "engine", capabilities: ["code"] });
    registerPlugin({ id: "e2", kind: "engine", capabilities: ["code"] });
    const brain = new MasterBrain({ now: () => 1, settings: { verify: false } });
    const r = brain.tick({ engines: null, tasks: [{ id: "t1", requires: ["code"] }] });
    eq(r.selection.master, "e1");
    eq(r.plan.assignments[0].engine, "e1");
    clearPlugins();
});

test("beyin: enjekte edilen ayarlar eşiği ve paralelliği değiştirir", () => {
    const brain = new MasterBrain({
        settings: { handoffThreshold: 80, maxParallel: 1, verify: false },
        now: () => 1,
    });
    const r = brain.tick({
        engines: [engine("a", "claude", 100, { quotaUsedPct: 80 }), engine("b", "codex", 90, { quotaUsedPct: 10 })],
        tasks: [{ id: "t1", files: ["a"] }, { id: "t2", files: ["b"] }],
    });
    eq(r.selection.master, "b", "80 eşiği eler");
    eq(r.plan.lanesUsed, 1, "maxParallel 1");
    eq(r.plan.queued.length, 1);
});

test("beyin: aynı girdi + enjekte saat/rastgelelik aynı sonucu verir", () => {
    const snapshot = {
        engines: [engine("a", "claude", 90), engine("b", "codex", 80)],
        tasks: [{ id: "t1", files: ["a.js"], priority: 5 }],
        history: { t1: [{ status: "error", reason: "x" }] },
    };
    const make = () => new MasterBrain({ now: () => 42, random: () => 0.25, settings: { verify: false } });
    const r1 = make().tick(snapshot);
    const r2 = make().tick(snapshot);
    eq(JSON.stringify(r1), JSON.stringify(r2));
    eq(r1.at, "1970-01-01T00:00:00.042Z");
    eq(DEFAULTS.handoffThreshold, 85);
});
