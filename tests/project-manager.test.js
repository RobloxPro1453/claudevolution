// core/fleet/project-manager: çoklu proje durumu, tek oturum kilidi, bağlam
// devri/özetleme, ortak ders havuzu, atomik kalıcı durum ve öncelik/açlık
// slot dağıtımı. Ağ yok; saat sahte, dosyalar geçici klasörde.
import fs from "node:fs";
import path from "node:path";
import { test, tmpDir, eq, ok, throws } from "./harness.js";
import {
    ProjectManager,
    assignSlots,
    canonicalLesson,
    stateFile,
    STARVE_AFTER,
    SCOPES,
} from "../core/fleet/project-manager.js";

const read = (p) => fs.readFileSync(p, "utf8");

// --- proje defteri ---

test("proje: ekle, sırala ve snapshot alanları", () => {
    const pm = new ProjectManager({ now: () => 1000 });
    pm.addProject({ id: "beta", name: "Beta", path: "C:/b", priority: 2 });
    pm.addProject({ id: "alfa", path: "C:/a" });
    const snap = pm.snapshot();
    eq(snap.order, ["beta", "alfa"], "ekleme sırası korunur");
    eq(snap.projects.map((p) => p.id), ["beta", "alfa"]);
    eq(snap.projects[0].name, "Beta");
    eq(snap.projects[1].name, "alfa", "ad verilmezse kimlikten türer");
    eq(snap.projects[0].priority, 2);
    eq(snap.projects[1].priority, 0);
    eq(snap.active, null, "ilk proje kendiliğinden seçilmez");
    eq(snap.version, 1);
});

test("proje: kimlik, yol ve çift kayıt doğrulaması; öncelik kırpılır", () => {
    const pm = new ProjectManager({ now: () => 0 });
    throws(() => pm.addProject({ id: "", path: "x" }), /kimliği gerekli/);
    throws(() => pm.addProject({ id: "a b", path: "x" }), /geçersiz proje kimliği/);
    throws(() => pm.addProject({ id: "a", path: "  " }), /yolu gerekli/);
    pm.addProject({ id: "a", path: "x" });
    throws(() => pm.addProject({ id: "a", path: "y" }), /zaten kayıtlı/);
    eq(pm.addProject({ id: "p", path: "x", priority: 99 }).priority, 9, "öncelik üst sınırı");
    eq(pm.addProject({ id: "q", path: "x", priority: -5 }).priority, 0, "öncelik alt sınırı");
});

test("proje: removeProject silmez, arşive taşır", () => {
    const pm = new ProjectManager({ now: () => 0 });
    pm.addProject({ id: "a", path: "C:/a" });
    pm.addProject({ id: "b", path: "C:/b" });
    eq(pm.select("a").ok, true);
    const removed = pm.removeProject("a", { reason: "bitti" });
    eq(removed.ok, true);
    const snap = pm.snapshot();
    eq(snap.active, null, "aktif proje arşivlenince boşalır");
    eq(snap.order, ["b"]);
    eq(snap.projects.map((p) => p.id), ["b"]);
    eq(snap.archive.length, 1);
    eq(snap.archive[0].id, "a");
    eq(snap.archive[0].reason, "bitti");
    eq(pm.removeProject("yok").ok, false, "bilinmeyen proje false");
});

test("proje: arşivlenen kimlik yeniden eklenebilir, eski kayıt arşivde kalır", () => {
    const pm = new ProjectManager({ now: () => 0 });
    pm.addProject({ id: "a", name: "Eski", path: "C:/a" });
    pm.removeProject("a");
    pm.addProject({ id: "a", name: "Yeni", path: "C:/a2" });
    const snap = pm.snapshot();
    eq(snap.projects[0].name, "Yeni");
    eq(snap.archive.length, 1, "eski kayıt korunur");
    eq(snap.archive[0].name, "Eski");
});

// --- 1 proje = 1 kesintisiz süreç ---

test("tick: öncelikli proje seçilir, dilim içinde aynı proje sürer", () => {
    const pm = new ProjectManager({ now: () => 0, sliceMs: 100 });
    pm.addProject({ id: "a", path: "C:/a", priority: 1 });
    pm.addProject({ id: "b", path: "C:/b", priority: 5 });
    const first = pm.tick(0);
    eq(first.project, "b");
    eq(first.switched, true);
    eq(first.reason, "selected");
    const second = pm.tick(50);
    eq(second.project, "b", "dilim dolmadı");
    eq(second.switched, false);
    eq(second.reason, "continue");
    eq(pm.snapshot().projects.find((p) => p.id === "b").servedTicks, 2);
});

test("tick: dilim dolunca devreder, eski projenin bağlamı korunur", () => {
    const pm = new ProjectManager({ now: () => 0, sliceMs: 100 });
    pm.addProject({ id: "a", path: "C:/a", priority: 1 });
    pm.addProject({ id: "b", path: "C:/b", priority: 2 });
    eq(pm.select("a").ok, true);
    pm.addContext("a", { text: "a-notu", tokens: 10 });
    const t = pm.tick(150);
    eq(t.project, "b");
    eq(t.switched, true);
    eq(t.from, "a");
    eq(t.reason, "switch");
    eq(pm.contextBudget("a").used, 10, "kaynak bağlam yerinde");
    const snap = pm.snapshot();
    eq(snap.projects.find((p) => p.id === "a").session.active, true, "eski oturum arka planda yaşar");
    eq(snap.projects.find((p) => p.id === "b").session.active, true);
});

test("oturum: aynı projede ikinci oturum açılmaz; bırakınca yeniden alınır", () => {
    const pm = new ProjectManager({ now: () => 0 });
    pm.addProject({ id: "a", path: "C:/a" });
    const first = pm.acquireSession("a", 0);
    eq(first.acquired, true);
    const second = pm.acquireSession("a", 1);
    eq(second.acquired, false);
    eq(second.reason, "already-held");
    eq(pm.releaseSession("a", "yanlış"), false, "yanlış jeton bırakmaz");
    eq(pm.releaseSession("a", first.token), true);
    eq(pm.acquireSession("a", 2).acquired, true, "bırakılan kilit yeniden alınır");
    eq(pm.acquireSession("yok").reason, "not-found");
});

test("oturum: başka yöneticinin taze kilidi tick'i kilitler, süre dolunca devralır", () => {
    const root = tmpDir("pm-locked");
    const pm1 = new ProjectManager({ root, now: () => 0, sliceMs: 100, sessionTimeoutMs: 60_000 });
    pm1.addProject({ id: "a", path: "C:/a" });
    pm1.addProject({ id: "b", path: "C:/b" });
    eq(pm1.acquireSession("a", 0).acquired, true);
    eq(pm1.acquireSession("b", 0).acquired, true);

    const pm2 = new ProjectManager({ root, now: () => 0, sliceMs: 100, sessionTimeoutMs: 60_000 });
    const locked = pm2.tick(10);
    eq(locked.project, null);
    eq(locked.reason, "all-locked");

    const taken = pm2.tick(70_000);
    eq(taken.project, "a", "süresi dolan kilit devralınır");
    ok(typeof taken.session === "string" && taken.session.length > 0);
});

test("tick: açlık eşiğini geçen proje dilim ortasında devralır", () => {
    const pm = new ProjectManager({ now: () => 0, sliceMs: 1000 });
    pm.addProject({ id: "a", path: "C:/a", priority: 9 });
    pm.addProject({ id: "b", path: "C:/b", priority: 1 });
    eq(pm.tick(0).project, "a");
    eq(pm.tick(1).reason, "continue");
    eq(pm.tick(2).reason, "continue");
    const preempted = pm.tick(STARVE_AFTER);
    eq(preempted.project, "b");
    eq(preempted.reason, "starvation");
    eq(preempted.switched, true);
});

// --- bağlam yönetimi ---

test("bağlam: ekle ve bütçe (kullanım, boşluk, yüzde)", () => {
    const pm = new ProjectManager({ now: () => 0, budget: 100 });
    pm.addProject({ id: "a", path: "C:/a" });
    eq(pm.addContext("a", { text: "kısa", tokens: 40 }).ok, true);
    const b1 = pm.contextBudget("a");
    eq(b1.limit, 100);
    eq(b1.used, 40);
    eq(b1.free, 60);
    eq(b1.pct, 40);
    eq(b1.over, false);
    eq(b1.items, 1);
    eq(pm.addContext("a", { text: "ikinci", tokens: 50 }).ok, true);
    eq(pm.contextBudget("a").used, 90);
    eq(pm.contextBudget("a").pct, 90);
    eq(pm.addContext("a", { text: "   " }).reason, "empty");
    eq(pm.contextBudget("yok"), null);
    eq(pm.addContext("yok", "x").ok, false);
});

test("bağlam: bütçe içinde compact no-op", () => {
    const pm = new ProjectManager({ now: () => 0, budget: 100 });
    pm.addProject({ id: "a", path: "C:/a" });
    pm.addContext("a", { text: "küçük", tokens: 10 });
    const r = pm.compactContext("a");
    eq(r.compacted, false);
    eq(r.reason, "fits");
    eq(pm.contextBudget("a").used, 10);
});

test("bağlam: zorunlu sıkıştırma deterministik özet üretir, son kayıtları tutar", () => {
    const build = () => {
        const root = tmpDir("pm-compact");
        const pm = new ProjectManager({ root, budget: 1000, now: () => 0 });
        pm.addProject({ id: "a", path: "C:/a" });
        for (let i = 0; i < 4; i++) pm.addContext("a", { text: `kayıt-${i}`, tokens: 20 });
        const r = pm.compactContext("a", { force: true, keep: 2 });
        return { pm, r };
    };
    const one = build();
    const two = build();
    eq(one.r.compacted, true);
    eq(one.r.dropped, 2);
    eq(one.r.kept, 2);
    ok(one.r.summary.includes("sha256"), "özette kanıt izi var");
    ok(one.r.summary.includes("2 kayıt"), "atılan kayıt sayısı");
    eq(one.r.summary, two.r.summary, "aynı girdi aynı özet");
    eq(one.pm.contextBudget("a").items, 2);
    eq(one.pm.contextBudget("a").hasSummary, true);
});

test("bağlam: tick taşan bağlamı kendiliğinden sıkıştırır", () => {
    const root = tmpDir("pm-tick-compact");
    const seed = new ProjectManager({ root, budget: 1000, now: () => 0 });
    seed.addProject({ id: "a", path: "C:/a" });
    for (let i = 0; i < 8; i++) seed.addContext("a", { text: `kayıt-${i}`, tokens: 30 });

    const small = new ProjectManager({ root, budget: 100, now: () => 0, sliceMs: 100 });
    const t = small.tick(0);
    eq(t.project, "a");
    eq(t.compacted, true);
    eq(t.context.over, false, "sıkıştırma bütçeye çeker");
    eq(small.snapshot().stats.compactions, 1);
});

test("bağlam: handoffContext hedefe özet ekler, kaynağı bozmaz", () => {
    const pm = new ProjectManager({ now: () => 0, budget: 1000 });
    pm.addProject({ id: "a", path: "C:/a" });
    pm.addProject({ id: "b", path: "C:/b" });
    pm.addContext("a", { text: "bir", tokens: 10 });
    pm.addContext("a", { text: "iki", tokens: 10 });
    pm.addContext("a", { text: "üç", tokens: 10 });
    const before = pm.contextBudget("a").used;
    const h = pm.handoffContext("a", "b");
    eq(h.ok, true);
    eq(h.from, "a");
    eq(h.to, "b");
    ok(h.summary.includes("devir"), "damıtılmış devir özeti");
    eq(pm.contextBudget("a").used, before, "kaynak bağlam aynı");
    eq(pm.contextBudget("b").inherited, 1);
    ok(pm.contextBudget("b").used > 0);
    eq(pm.handoffContext("a", "a").reason, "same-project");
    eq(pm.handoffContext("x", "b").reason, "from-not-found");
    eq(pm.handoffContext("a", "x").reason, "to-not-found");
});

// --- ortak ders havuzu ---

test("ders: aynı ders kanonik kimlikle iki kez yazılmaz", () => {
    const pm = new ProjectManager({ now: () => 0 });
    const first = pm.shareLesson("Ders:  Aynı   şey.");
    eq(first.added, true);
    const second = pm.shareLesson("  ders: aynı şey");
    eq(second.added, false, "normalize edilmiş aynı ders");
    eq(second.id, first.id);
    eq(second.hits, 2);
    eq(pm.snapshot().lessons.total, 1);
    eq(pm.shareLesson("Başka ders").added, true);
    eq(pm.snapshot().lessons.total, 2);
    eq(canonicalLesson("A  b").id, canonicalLesson("a b").id);
});

test("ders: proje/evrensel kapsam, ortak havuz ve yükseltme", () => {
    const pm = new ProjectManager({ now: () => 0 });
    pm.addProject({ id: "a", path: "C:/a" });
    pm.addProject({ id: "b", path: "C:/b" });
    eq(pm.shareLesson("ortak", { scope: SCOPES.UNIVERSAL }).scope, "universal");
    const p = pm.shareLesson("proje dersi", { scope: SCOPES.PROJECT, project: "a" });
    eq(p.scope, "project");
    eq(p.projects, ["a"]);
    throws(() => pm.shareLesson("x", { scope: SCOPES.PROJECT }), /proje kimliği gerekli/);
    throws(() => pm.shareLesson("x", { scope: SCOPES.PROJECT, project: "yok" }), /bilinmeyen proje/);
    throws(() => pm.shareLesson("x", { scope: "geçersiz" }), /geçersiz ders kapsamı/);
    throws(() => pm.shareLesson("   "), /ders metni gerekli/);

    const upgraded = pm.shareLesson("proje dersi", { scope: SCOPES.UNIVERSAL });
    eq(upgraded.added, false);
    eq(upgraded.scope, "universal", "evrensel kapsam proje kapsamını yükseltir");
    const shared = pm.shareLesson("proje dersi", { project: "b" });
    eq(shared.projects, ["a", "b"], "projeler ortak havuzda birleşir");

    const snap = pm.snapshot();
    eq(snap.lessons.total, 2);
    eq(snap.lessons.universal, 2);
    eq(snap.lessons.project, 0);
});

// --- kalıcı durum ---

test("durum: atomik yaz, yeni yönetici okur, kilit/geçici dosya kalmaz", () => {
    const root = tmpDir("pm-state");
    const pm = new ProjectManager({ root, now: () => 0 });
    pm.addProject({ id: "a", name: "A", path: "C:/a", priority: 3 });
    pm.addProject({ id: "b", path: "C:/b" });
    eq(pm.select("a").ok, true);
    pm.addContext("a", { text: "not", tokens: 5 });

    const other = new ProjectManager({ root });
    const snap = other.snapshot();
    eq(snap.order, ["a", "b"]);
    eq(snap.active, "a");
    eq(snap.projects[0].priority, 3);
    eq(other.contextBudget("a").used, 5);

    eq(fs.readdirSync(path.join(root, ".evrim")), ["projects.state.json"]);
    ok(!fs.existsSync(stateFile(root) + ".lock"), "kilit bırakılmadı");
});

test("durum: iki yönetici sırayla yazar, oku-değiştir-yaz kaybı olmaz", () => {
    const root = tmpDir("pm-rmw");
    const pm1 = new ProjectManager({ root, now: () => 0 });
    pm1.addProject({ id: "a", path: "C:/a" });
    const pm2 = new ProjectManager({ root, now: () => 0 });
    pm2.addProject({ id: "b", path: "C:/b" });
    pm1.addProject({ id: "c", path: "C:/c" });
    const pm3 = new ProjectManager({ root, now: () => 0 });
    eq(pm3.snapshot().order, ["a", "b", "c"], "aradaki yazım ezilmedi");
});

test("durum: bozuk JSON yedeğe alınır, problems yazılır, veri kaybı yok", () => {
    const root = tmpDir("pm-corrupt");
    const file = stateFile(root);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const broken = "{bozuk json";
    fs.writeFileSync(file, broken);

    const pm = new ProjectManager({ root, now: () => 0 });
    const snap = pm.snapshot();
    eq(snap.problems.length, 1);
    eq(snap.problems[0].kind, "corrupt");
    const backup = snap.problems[0].backup;
    ok(backup && fs.existsSync(backup), "yedek dosyası var");
    eq(read(backup), broken, "özgün baytlar korunur");

    pm.addProject({ id: "a", path: "C:/a" });
    const after = new ProjectManager({ root, now: () => 0 }).snapshot();
    eq(after.projects.map((p) => p.id), ["a"]);
    eq(after.problems.length, 1, "sorun kaydı kalıcı");
    eq(read(backup), broken, "yedek sonradan bozulmaz");
});

test("durum: JSON kökü nesne değilse yedek + shape problemi", () => {
    const root = tmpDir("pm-shape");
    const file = stateFile(root);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "[]");
    const snap = new ProjectManager({ root, now: () => 0 }).snapshot();
    eq(snap.problems.length, 1);
    eq(snap.problems[0].kind, "shape");
    ok(snap.problems[0].backup && fs.existsSync(snap.problems[0].backup));
    eq(read(snap.problems[0].backup), "[]");
});

// --- öncelik / slot / açlık ---

test("slot: öncelikli proje birincil motorları alır", () => {
    const plan = assignSlots(
        [{ id: "a", priority: 5 }, { id: "b", priority: 2 }, { id: "c", priority: 1 }],
        ["claude", "codex", "opencode", "antigravity"],
    );
    eq(plan.mode, "priority");
    eq(plan.primary, "a");
    eq(plan.counts, { a: 2, b: 1, c: 1 });
    eq(plan.slots.a, ["claude", "codex"], "birincil motorlar önde");
    eq(plan.starved, []);
});

test("slot: eşit böl, tek proje ve boş girdiler", () => {
    const equal = assignSlots([{ id: "a", priority: 9 }, { id: "b", priority: 1 }], ["s1", "s2", "s3"], { mode: "equal" });
    eq(equal.counts, { a: 2, b: 1 }, "fark en çok bir");
    const single = assignSlots([{ id: "a" }], ["s1", "s2", "s3"]);
    eq(single.counts, { a: 3 }, "tek proje tüm slotları alır");
    const none = assignSlots([], ["s1", "s2"]);
    eq(none.primary, null);
    eq(none.unassigned, ["s1", "s2"]);
    const zero = assignSlots([{ id: "a" }], []);
    eq(zero.slotCount, 0);
    eq(zero.unassigned, []);
});

test("slot: açlık çeken proje kalan slotlarda öne alınır", () => {
    const starving = assignSlots(
        [{ id: "top", priority: 9 }, { id: "low", priority: 0, starved: 4 }, { id: "mid", priority: 1, starved: 0 }],
        ["s1", "s2", "s3"],
    );
    eq(starving.counts.top, 2);
    eq(starving.counts.low, 1, "açlık çeken düşük öncelik slot alır");
    eq(starving.starved, ["low"]);
    ok(!starving.counts.mid, "açlık çekmeyen beklemede kalır");
});

test("slot: tek slot varken açlık çeken proje birincil slotu devralır", () => {
    const plan = assignSlots([{ id: "top", priority: 9 }, { id: "low", priority: 0, starved: STARVE_AFTER }], ["s1"]);
    eq(plan.counts, { low: 1 }, "açlık önleme birincil payı kısar");
    ok(!plan.slots.top);
});

test("slot: yönetici açlık sayaçlarını işler ve sunulanı sıfırlar", () => {
    const pm = new ProjectManager({ now: () => 0 });
    pm.addProject({ id: "top", path: "C:/top", priority: 9 });
    pm.addProject({ id: "low", path: "C:/low", priority: 0 });

    const first = pm.assignSlots(["s1", "s2"], { mode: "priority", primaryShare: 1, starveAfter: 2 });
    eq(first.counts, { top: 2 });
    eq(pm.snapshot().projects.find((p) => p.id === "low").starved, 1);

    pm.assignSlots(["s1", "s2"], { mode: "priority", primaryShare: 1, starveAfter: 2 });
    eq(pm.snapshot().projects.find((p) => p.id === "low").starved, 2);

    const third = pm.assignSlots(["s1", "s2"], { mode: "priority", primaryShare: 1, starveAfter: 2 });
    eq(third.counts, { top: 1, low: 1 }, "eşik aşılınca bir slot devredilir");
    eq(pm.snapshot().projects.find((p) => p.id === "low").starved, 0, "sunulan proje sıfırlanır");
});

// --- C4: tek kapasite çekirdeği (autonomy/share.js) — davranış değişmezliği ---
// Karar: tek zamanlayıcı yok; pay/adillik aritmetiği share.js'de tek kaynak, politika her tarafta.
// Aşağıdaki testler çekirdeği, taşıma öncesi gömülü formüllerle birebir karşılaştırır.
import * as share from "../core/autonomy/share.js";

test("C4 çekirdek: withinShareTurn eski gömülü formülle birebir (sınır + epsilon)", () => {
    const eski = (used, weight, least) => used / weight <= least + 1 / weight + 1e-9;
    const cases = [
        [0, 1, 0], [1, 1, 0], [2, 1, 0], [2, 1, 1], [3, 2, 1], [4, 2, 1],
        [1, 2, 0], [2, 2, 0], [5, 4, 0.5], [1 + 5e-10, 1, 0], [1 + 2e-9, 1, 0],
    ];
    for (const [used, weight, least] of cases) {
        eq(share.withinShareTurn(used, weight, least), eski(used, weight, least), `used=${used} w=${weight} least=${least}`);
    }
    eq(share.withinShareTurn(1 + 5e-10, 1, 0), true, "epsilon içi: bir pay sınırı");
    eq(share.withinShareTurn(1 + 2e-9, 1, 0), false, "epsilon dışı: sınır aşıldı");
});

test("C4 çekirdek: leastShareScore ve shareScore eski hesapla aynı", () => {
    eq(share.shareScore(3, 2), 1.5);
    eq(share.leastShareScore([{ used: 2, weight: 1 }, { used: 1, weight: 2 }]), 0.5);
    eq(share.leastShareScore([{ used: 4, weight: 2 }]), 2);
    ok(share.leastShareScore([]) === Infinity, "boş kümede Math.min() davranışı (Infinity) korunur");
});

test("C4 çekirdek: primarySlotCapacity eski gömülü formülle birebir (tüm aralık)", () => {
    const eski = (n, pay, aclik) => {
        let c = Math.min(n, Math.max(pay > 0 ? 1 : 0, Math.ceil(n * pay)));
        if (aclik && c >= n) c = Math.max(0, n - 1);
        return c;
    };
    for (let n = 0; n <= 6; n++) {
        for (const pay of [0, 0.25, 0.5, 1]) {
            for (const aclik of [false, true]) {
                eq(share.primarySlotCapacity(n, pay, aclik), eski(n, pay, aclik), `n=${n} pay=${pay} aclik=${aclik}`);
            }
        }
    }
    eq(share.primarySlotCapacity(4, 0.5, false), 2, "payın yarısı");
    eq(share.primarySlotCapacity(1, 0.5, true), 0, "tek slotta açlık rezervi birincili sıfırlar");
    eq(share.primarySlotCapacity(3, 0, false), 0, "pay sıfırsa birincil yok");
});

test("C4: PM assignSlots çekirdek üzerinden aynı kapasiteyi verir", () => {
    const tam = assignSlots([{ id: "top", priority: 9 }, { id: "low", priority: 0 }], ["s1", "s2"], { primaryShare: 1 });
    eq(tam.counts, { top: 2 }, "açlık yoksa birincil tüm slotları alabilir");
    const rezerve = assignSlots([{ id: "top", priority: 9 }, { id: "low", priority: 0, starved: STARVE_AFTER }], ["s1", "s2"], { primaryShare: 1 });
    eq(rezerve.counts, { top: 1, low: 1 }, "açlıkta son slot rezerve edilir");
});

test("C4: share.turn çekirdek üzerinden aynı sırayı verir (iki proje, ağırlık 1)", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("c4-share"), "home");
    const now = new Date("2026-11-12T10:00:00Z"), week = "2026-11-07T03:00:00.000Z";
    const a = tmpDir("c4-a"), b = tmpDir("c4-b");
    eq(share.turn(a, "a", 1, now, week).ok, true);
    eq(share.turn(b, "b", 1, now, week).ok, true);
    share.charge(a, now); share.charge(a, now);
    eq(share.turn(a, "a", 1, now, week).ok, false, "a iki çevrim önde: sıra b'de (eski davranış)");
    share.charge(b, now);
    eq(share.turn(a, "a", 1, now, week).ok, true, "fark bir çevrime indi");
});
