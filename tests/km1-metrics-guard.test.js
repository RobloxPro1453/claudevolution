// KM1 (core/metrics, core/delegate, core/autonomy): each of the four active bugs is pinned by a check that
// fails if it comes back. Offline: only node: built-ins and temp folders.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { eq, ok, test, tmpDir } from "./harness.js";
import { computeBurnRate, identifySessionBlocks } from "../core/metrics/blocks.js";
import {
    antigravityRoots,
    antigravityStep,
    antigravityUsage,
    codexEvents,
    opencodeDbPath,
    opencodeEvents,
    opencodeUsage
} from "../core/metrics/usage.js";
import { acquire, release } from "../core/lib/filelock.js";
import { checkReservoir } from "../core/delegate/slots.js";
import { verdict, isSafeShell, level } from "../core/autonomy/guard.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- 1. blocks.js — burn-rate denominator
test("yanma hızı: payda saat başı değil, bloğun ilk kaydı; :50'de başlayan 10 dk'lık blok doğru ölçülür", () => {
    const hour = Date.parse("2026-11-14T10:00:00Z");
    const entries = [
        { tsMs: hour + 50 * 60000, input: 0, output: 500, cacheCreation: 0, cacheRead: 0, id: "a1" },
        { tsMs: hour + 60 * 60000, input: 0, output: 500, cacheCreation: 0, cacheRead: 0, id: "a2" }
    ];
    const now = hour + 90 * 60000;
    const block = identifySessionBlocks(entries, 5, now)[0];
    eq(block.startTime, hour, "blok kimliği/pencere yine saat başında kalır");
    eq(block.firstEntryTime, hour + 50 * 60000, "ilk kayıt zamanı taşınır");
    eq(block.tokens.total, 1000, "iki kayıt toplamı");

    // 10 active minutes, not the 60 minutes from the hour boundary: 1000 / 10 = 100 tok/dk.
    eq(computeBurnRate(block, now), 100, "saat başına bölünmüş eski hata 1000/60 ≈ 16.67 verirdi");
    ok(computeBurnRate(block, now) > 50, "eski ~12x düşük ölçüm geri gelmemeli");

    // An active block with no later record falls back to now, still from the first entry time:
    // 500 tokens over those 10 minutes = 50 tok/dk (from the hour boundary it would read ~8.3).
    const only = identifySessionBlocks([entries[0]], 5, now)[0];
    eq(only.isActive, true);
    eq(computeBurnRate(only, hour + 60 * 60000), 50, "aktif blokta son/şimdiki zaman");
});

// ---------------------------------------------------------------- 2. usage.js — Codex double counting
test("Codex: total artmadığında last_token_usage eklenmez; yalnız gerçek delta sayılır", () => {
    const l = (ts, total, last) => JSON.stringify({ type: "event_msg", timestamp: ts, payload: { type: "token_count", info: { total_token_usage: total, last_token_usage: last } } });
    const text = [
        l("2026-11-20T10:00:00Z", { input_tokens: 100, output_tokens: 10 }, null),
        // A retry: the cumulative total did not move, last_token_usage repeats tokens the total already holds.
        l("2026-11-20T10:01:00Z", { input_tokens: 100, output_tokens: 10 }, { input_tokens: 20, output_tokens: 2 }),
        // Real growth: use the delta (50/10), never last (which reports 50/10 again -> would double count).
        l("2026-11-20T10:05:00Z", { input_tokens: 150, output_tokens: 20 }, { input_tokens: 50, output_tokens: 10 })
    ].join("\n");
    const ev = codexEvents(text);
    eq(ev.map((e) => [e.input, e.output]), [[100, 10], [50, 10]], "duraklayan toplam çift sayılmamalı");
    eq(ev.reduce((n, e) => n + e.input, 0), 150, "gerçek toplam girdi");

    // No total at all: last_token_usage is the only information, so it is used.
    eq(codexEvents(l("2026-11-21T09:00:00Z", null, { input_tokens: 40, output_tokens: 5 })).map((e) => [e.input, e.output]), [[40, 5]]);
});

// ---------------------------------------------------------------- 2. usage.js — OpenCode
const ocMsg = (type, at, tokens, status) => JSON.stringify({ type, status, time: { created: at, completed: at }, tokens });
test("OpenCode: JSONL mesajları (assistant + tamamlanmış compaction) güne göre okunur; yarım compaction atlanır", () => {
    const at1 = Date.UTC(2026, 10, 20, 10, 0, 0), at2 = Date.UTC(2026, 10, 21, 9, 0, 0);
    const text = [
        ocMsg("assistant", at1, { input: 100, output: 20, reasoning: 5, cache: { read: 900, write: 50 } }),
        ocMsg("compaction", at1, { input: 10, output: 2, reasoning: 0, cache: { read: 0, write: 0 } }, "running"),
        ocMsg("compaction", at2, { input: 30, output: 3, reasoning: 0, cache: { read: 4, write: 0 } }, "completed"),
        "bozuk satır"
    ].join("\n");
    const ev = opencodeEvents(text);
    eq(ev.map((e) => [e.day, e.input, e.cached, e.output, e.reasoning]), [
        ["2026-11-20", 100, 900, 20, 5],
        ["2026-11-21", 30, 4, 3, 0]
    ]);
});

test("OpenCode: SQLite session_message satırları ve eski storage/message JSON yedeği okunur", async () => {
    const day = Date.UTC(2026, 10, 20, 10, 0, 0);
    const rows = [{ type: "assistant", data: JSON.stringify({ tokens: { input: 10, output: 5, reasoning: 2, cache: { read: 7, write: 3 } }, time: { created: day } }) }];
    const dir = tmpDir("oc-db");
    const dbFile = path.join(dir, "opencode.db");
    fs.writeFileSync(dbFile, "");
    let opened = null;
    const openDb = (f) => { opened = f; return { prepare: () => ({ all: () => rows }), close() {} }; };
    const direct = await opencodeUsage({ db: dbFile, openDb });
    eq(opened, dbFile, "db yolu çağırana geçer");
    eq(direct.byDay["2026-11-20"], { input: 10, cached: 7, output: 5, reasoning: 2, calls: 1 }, "SQLite satırı");

    // DB yoksa eski JSON dosyaları: <data>/storage/message/<session>/<message>.json
    const data = tmpDir("oc-json");
    const msg = { type: "assistant", tokens: { input: 40, output: 4, reasoning: 0, cache: { read: 6, write: 0 } }, time: { created: day } };
    fs.mkdirSync(path.join(data, "storage", "message", "s1"), { recursive: true });
    fs.writeFileSync(path.join(data, "storage", "message", "s1", "m1.json"), JSON.stringify(msg));
    const legacy = await opencodeUsage({ db: path.join(data, "yok.db"), dataDir: data, openDb: () => { throw new Error("db çağrılmamalı"); } });
    eq(legacy.byDay["2026-11-20"], { input: 40, cached: 6, output: 4, reasoning: 0, calls: 1 }, "JSON yedeği");
    eq(legacy.why, null, "kayıt bulunduğunda 'kayıt yok' denmez");
});

test("OpenCode: veri yolu XDG_DATA_HOME ve OPENCODE_DB ile doğru türetilir", () => {
    const xdg = tmpDir("oc-xdg");
    eq(opencodeDbPath({ XDG_DATA_HOME: xdg, USERPROFILE: "x", HOME: "x" }), path.join(xdg, "opencode", "opencode.db"), "XDG yolu");
    fs.mkdirSync(path.join(xdg, "opencode"), { recursive: true });
    fs.writeFileSync(path.join(xdg, "opencode", "opencode-main.db"), "");
    eq(opencodeDbPath({ XDG_DATA_HOME: xdg }), path.join(xdg, "opencode", "opencode-main.db"), "opencode-*.db yedeği");
    eq(opencodeDbPath({ OPENCODE_DB: "C:/x/ozel.db" }), "C:/x/ozel.db", "OPENCODE_DB kazanır");
});

// ---------------------------------------------------------------- 2. usage.js — Antigravity steps + root
// Tiny protobuf writer for the fixtures: varint and length-delimited fields only.
const vb = (n) => { const out = []; let v = Number(n); do { let b = v & 0x7f; v = Math.floor(v / 128); if (v > 0) b |= 0x80; out.push(b); } while (v > 0); return Buffer.from(out); };
const pbV = (num, val) => Buffer.concat([vb((num << 3) | 0), vb(val)]);
const pbB = (num, buf) => Buffer.concat([vb((num << 3) | 2), vb(buf.length), buf]);

test("Antigravity: altıncı kök ~/.config/antigravity ve ANTIGRAVITY_DATA_DIR", () => {
    const roots = antigravityRoots({ USERPROFILE: "C:/test-kullanici", HOME: "C:/test-kullanici" });
    ok(roots.includes(path.join("C:/test-kullanici", ".config", "antigravity")), "6. kök");
    eq(roots.filter((r) => r.includes(".gemini")).length, 5, "beş .gemini kökü");
    eq(antigravityRoots({ USERPROFILE: "x", ANTIGRAVITY_DATA_DIR: "C:/a,C:/b" }), ["C:/a", "C:/b"], "ortam değişkeni");
});

test("Antigravity: steps tablosu okunur, usage alanı 9 ve aynı message id iki kez sayılmaz", async () => {
    const secs = 1763730000; // 2025-11-21T...Z
    const day = new Date(secs * 1000).toISOString().slice(0, 10);
    const usage = (id, input) => Buffer.concat([
        pbV(2, input), pbV(3, 20), pbV(5, 7), pbV(9, 2), pbB(7, Buffer.from(id))
    ]);
    const step = (id, input) => Buffer.concat([pbV(1, secs), pbB(9, usage(id, input))]);

    const direct = antigravityStep(step("m1", 1000));
    eq([direct.day, direct.input, direct.output, direct.cached, direct.reasoning], [day, 1000, 20, 7, 2], "steps protobuf alanları");

    const root = tmpDir("ag-root");
    fs.mkdirSync(path.join(root, "conversations"), { recursive: true });
    fs.writeFileSync(path.join(root, "conversations", "c1.db"), "");
    const openDb = () => ({
        prepare: (sql) => ({
            all: () => sql.includes("gen_metadata") ? [] : sql.includes("steps") ? [{ metadata: step("m1", 1000) }, { metadata: step("m1", 1000) }, { metadata: step("m2", 500) }] : [],
            get: () => null
        }),
        close() {}
    });
    const r = await antigravityUsage({ roots: [root], openDb });
    eq([r.files, r.steps], [1, 3], "dosya ve steps satırı sayısı");
    eq(r.byDay[day], { input: 1500, cached: 14, output: 40, reasoning: 4, calls: 2 }, "m1 bir kez, m2 bir kez");
});

// ---------------------------------------------------------------- 3. slots.js — reservoir lock
const slotsUrl = new URL("../core/delegate/slots.js", import.meta.url).href;
function child(script, env) {
    return new Promise((resolve, reject) => {
        const c = spawn(process.execPath, ["-e", script], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
        let out = "", err = "";
        c.stdout.on("data", (d) => { out += d; });
        c.stderr.on("data", (d) => { err += d; });
        c.on("error", reject);
        c.on("exit", (code) => resolve({ code, out: out.trim(), err }));
    });
}
const callScript = `import(${JSON.stringify(slotsUrl)}).then((m) => { const r = m.checkReservoir(process.env.CV_RES_ROOT, "api", 3, 60000); console.log(r.allowed ? "1" : "0"); }).catch((e) => { console.error(e); process.exit(2); });`;

test("checkReservoir: okuma-değiştirme-yazma kilitli; kilit tutulurken çağrı bekler", async () => {
    const root = tmpDir("reservoir-lock");
    const file = path.join(root, ".evrim", "slots", "reservoir-api.json");
    const lock = acquire(file);
    const p = child(callScript, { CV_RES_ROOT: root });
    await sleep(400);
    let done = false;
    p.then(() => { done = true; });
    eq(done, false, "kilit tutulurken çocuk beklemede olmalı");
    release(lock);
    const r = await p;
    eq([r.code, r.out], [0, "1"], "kilit bırakılınca izin gelir");
});

test("checkReservoir: eşzamanlı çağrılar limiti aşamaz (temp dir, çoklu süreç)", async () => {
    const root = tmpDir("reservoir-race");
    const results = await Promise.all(Array.from({ length: 8 }, () => child(callScript, { CV_RES_ROOT: root })));
    eq(results.every((r) => r.code === 0), true, results.map((r) => r.err).join(" | "));
    eq(results.filter((r) => r.out === "1").length, 3, "limit 3: tam üç izin");
    eq(results.filter((r) => r.out === "0").length, 5, "kalan beş reddedilir");

    // API sözleşmesi korunur.
    const r = checkReservoir(root, "api", 3, 60000, { now: Date.now() + 61000, consume: false });
    for (const k of ["allowed", "remaining", "used", "resetAt", "retryAfterMs"]) ok(k in r, `alan: ${k}`);
    eq([r.allowed, r.remaining], [true, 3], "pencere geçti: hepsi boş");
});

// ---------------------------------------------------------------- 4. guard.js — subcommand allowlist
test("kabuk güvenliği: zincir/ikame ve iş başlatan alt komut güvenli sayılmaz; bitirme/ölçüm geçer", () => {
    for (const bad of [
        "echo $(rm -rf .)", "git status && rm -rf .", "cv cycle end; rm -rf .", "echo x | sh", "git status > out", "echo `id`",
        "git status\nrm -rf .", "cv gate || rm -rf .",
        // Work starters / non-allowlisted subcommands (F4c):
        "cv delegate run T-001", "cv delegate ask soru", "cv delegate batch T-001", "cv cycle begin", "cv cycle prime",
        "cv watch", "cv bench", "cv evolve", "cv round start", "cv lesson ders", "cv check",
        "git reset --hard", "git push", "git checkout -b x", "git",
        // Global-flag smuggling: -c/--config (and any other global flag) before the subcommand:
        "git -c alias.x=!id status", "git -c alias.x=!id diff", "git --config alias.x=!id status", "git --config=alias.x=!id status",
        "git --exec-path=/tmp/x status",
        "cv", "cv bilinmeyenkomut", "mycv status", "gitk status", "rm -rf ."
    ]) {
        eq(isSafeShell(bad), false, `reddedilmeli: ${bad}`);
    }
    for (const good of [
        "git status", "git diff", "git log --oneline -3", "git show HEAD", "git add -A", "git commit -m WIP", 'git commit -m "WIP: kayit"',
        "git -C repo status", "git --no-pager log --oneline",
        "cv gate", "cv status", "cv doctor", "cv cycle end --id x", "cv cycle sleep --reason yorgunluk",
        "cv lock status", "cv delegate status", "cv delegate stop 2", "cv round show",
        ".evrim/cv cycle end --id x", ".evrim/cv.cmd cycle end --id x", "C:\\tools\\cv.cmd status", "C:/tools/cv.cmd status",
        "echo ok", "ls -la", "pwd"
    ]) {
        eq(isSafeShell(good), true, `kabul edilmeli: ${good}`);
    }
    eq(isSafeShell(""), false, "boş komut yeni iş sayılır");

    const cik = { level: "cik", reason: "5 saatlik pencere %92" };
    const base = { event: "pre", autonomous: true, tool: "Bash", now: new Date("2026-11-21T10:30:00Z") };
    eq(verdict(cik, { ...base, command: "echo $(rm -rf .)" }).exit, 2, "atlatma engellenir");
    eq(verdict(cik, { ...base, command: "git status && rm -rf ." }).exit, 2, "atlatma engellenir");
    eq(verdict(cik, { ...base, command: "cv cycle end; rm -rf ." }).exit, 2, "atlatma engellenir");
    eq(verdict(cik, { ...base, command: "cv delegate run T-001" }).exit, 2, "iş başlatan cv engellenir");
    eq(verdict(cik, { ...base, command: "git reset --hard" }).exit, 2, "allowlist dışı git engellenir");
    eq(verdict(cik, { ...base, command: "git status" }).exit, 0, "commit/kayıt açık");
    eq(verdict(cik, { ...base, command: "cv gate" }).exit, 0, "cv açık");
    eq(verdict(cik, { ...base, command: "echo ok" }).exit, 0, "echo açık");
});

test("guard level: bilinmeyen hafta 0 sayılmaz; yalnız 5s eşiği uygulanır", () => {
    const now = new Date("2026-11-21T10:30:00Z");
    eq(level({ five: 92, week: null }, {}, now).level, "cik", "five çıkış çizgisinde: hafta bilinmese de cik");
    eq(level({ five: 87, week: null }, {}, now).level, "kucuk", "five yeni iş çizgisinde: kucuk");
    const okLv = level({ five: 10, week: null }, {}, now);
    eq(okLv.level, "ok", "five düşükken bilinmeyen hafta tek başına ok u bozmaz");
    ok(/bilinmiyor/.test(okLv.reason), `gerekçe hafta bilinmiyor der: ${okLv.reason}`);
    ok(!/haftalık %0/.test(okLv.reason), "bilinmeyen hafta %0 diye yazılmaz");
    eq(level({ five: 10, week: "unknown" }, {}, now).level, "ok", "sayısal olmayan hafta da bilinmiyor");
    eq(level({ five: 10, week: undefined }, {}, now).level, "ok", "eksik hafta da bilinmiyor");
    eq(level({ five: 10, week: NaN }, {}, now).level, "ok", "NaN hafta da bilinmiyor");

    // Known week still applies its ceiling, and a real 0 is reported as 0.
    eq(level({ five: 10, week: 95 }, {}, now).level, "cik", "bilinen hafta tavanı aşarsa cik");
    const zero = level({ five: 10, week: 0 }, {}, now);
    eq(zero.level, "ok");
    ok(/haftalık %0 /.test(zero.reason), `gerçek %0 ayrıca yazılır: ${zero.reason}`);
});
