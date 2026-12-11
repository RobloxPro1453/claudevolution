// Tiny test harness: no dependencies, no network. Each test gets a fresh temp folder on request.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

// Shared machine state (machine lock, project registry) must never touch the real home folder in tests.
export const SANDBOX = fs.mkdtempSync(path.join(os.tmpdir(), "cv-test-"));
process.env.CV_STATE_HOME = path.join(SANDBOX, "state-home");
// The local quota estimate must not read the real ~/.claude transcripts in tests (slow, and the result would
// depend on the machine): point it at an empty folder. Tests that need entries pass them in.
process.env.CLAUDE_CONFIG_DIR = path.join(SANDBOX, "claude-empty");
fs.mkdirSync(path.join(SANDBOX, "claude-empty", "projects"), { recursive: true });
// Tests must pass at any wall-clock time: the default peak window (weekday 01-04/06-10 UTC) made lane
// tests sleep for hours. Peak behaviour itself is covered by the fake-clock chaos scenarios.
process.env.CV_PEAK_OK ??= "1";
// Init platform auto-detect must not depend on the harness running the tests (OPENCODE=1 etc.):
// historic all-platforms behaviour stays the test baseline; the diet is covered by explicit tests.
process.env.CV_PLATFORM_DETECT = "off";

const tests = [];
export const test = (name, fn) => tests.push({ name, fn });
let dirCount = 0;
export function tmpDir(label = "t") {
    const dir = path.join(SANDBOX, `${label}-${++dirCount}`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}
export function eq(actual, expected, what = "") {
    const a = JSON.stringify(actual), e = JSON.stringify(expected);
    if (a !== e) throw new Error(`${what ? what + ": " : ""}beklenen ${e}, gelen ${a}`);
}
export function ok(cond, what) { if (!cond) throw new Error(what || "koşul sağlanmadı"); }
export function throws(fn, pattern, what = "") {
    try { fn(); } catch (e) { if (pattern && !pattern.test(e.message)) throw new Error(`${what}: hata metni beklenmedik: ${e.message}`); return; }
    throw new Error(`${what}: hata bekleniyordu`);
}

// Shard: koşucu yalnız seçili test dosyalarını alt-süreçlerde koşar (bkz. run.js). Birim test
// değil dosyadır: kayıtlar içe aktarma anında oluşur ve dosya içi paylaşılan durum (yardımcılar,
// üst düzey kurulum) dosya içinde aynen korunur; test bazında bölme bunu bozardı.
export function parseShard(spec) {
    const m = /^(\d+)\/(\d+)$/.exec(String(spec ?? "").trim());
    if (!m) throw new Error(`geçersiz shard "${spec}": biçim i/n olmalı (ör. "--shard 1/4")`);
    const index = +m[1], total = +m[2];
    if (total < 1 || index < 1 || index > total) throw new Error(`geçersiz shard "${spec}": 1 ≤ i ≤ n olmalı`);
    return { index, total };
}

// Deterministik seçim: kanonik listedeki her dosya, sırasına göre tek shard'a gider
// (k % n == i - 1). Shardlar birbirini dışlar, birleşimi listenin tamamıdır, shard içi sıra
// kanonik sıradır; shard büyüklükleri en fazla bir dosya oynar.
export function shardSelection(files, shard) {
    if (!shard) return [...files];
    return files.filter((_, k) => k % shard.total === shard.index - 1);
}

export async function runAll({ summary = true, result = null } = {}) {
    let failed = 0;
    const started = Date.now();
    for (const t of tests) {
        // Name first: if a test hangs, the last printed name identifies it. No per-test watchdog —
        // load makes legitimate tests slow, and the bench-level Tier A timeout bounds the whole run.
        process.stdout.write("  … " + t.name + "\n");
        try { await t.fn(); console.log("  ✓ " + t.name); }
        catch (e) { failed++; console.log("  ✗ " + t.name + "\n      " + String(e.message).split("\n").join("\n      ")); }
    }
    try { fs.rmSync(SANDBOX, { recursive: true, force: true }); } catch (_) { /* temp cleanup is best effort */ }
    // summary/result varsayılanı değiştirmez: çağıran yoksa özet satırı eskisi gibidir
    // (core/bench/bench.js bu satırdaki [[o]]/[[t]] sayımını okur). Shard ebeveyni özeti
    // kapatıp sayıları result üzerinden toplar, en sonda tek özet satırı basar.
    if (result) Object.assign(result, { passed: tests.length - failed, total: tests.length, failed, seconds: (Date.now() - started) / 1000 });
    if (summary) console.log(`\n${tests.length - failed}/${tests.length} test geçti (${((Date.now() - started) / 1000).toFixed(1)} sn)`);
    return failed;
}
