// All tests: fast, no network.   node tests/run.js   (or: deno run -A tests/run.js, or: npm test)
//
// Shard sözleşmesi (Dalga B1):
//   node tests/run.js --shard 1/4        ("--shard=1/4" de olur; CV_SHARD=1/4 aynıdır, argüman öncelikli)
//   node tests/run.js --shard 1/4 --list seçili dosyaları basar, test koşmaz
// Argümansız koşu eskisi gibidir: tüm dosyalar aynı süreçte, kanonik sırayla. Shard istenirse
// ebeveyn her dosyayı ayrı alt-süreçte koşar (--child iç sözleşmesidir): her dosyada taze SANDBOX
// ve süreç durumu; dosya içi sıra ve paylaşılan dosya-içi durum aynen korunur, dosyalar arası
// env/modül sızıntısı shard koşusunda taşınmaz. Shardlar arası paralellik çağıranın işidir:
// n koşuyu ayrı süreçler olarak eşzamanlı başlatın. Hatalı shard/argüman tam koşu başlatmaz,
// çıkış 2 verir; test başarısızlığı 1, başarı 0.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SANDBOX, parseShard, runAll, shardSelection } from "./harness.js";

const FILES = ["core", "evolution", "delegate", "metrics", "adopt", "ref", "docs", "bench", "live", "evolve", "lesson", "claudevrim", "upgrade", "migrate", "fixes", "token", "check", "factory", "night", "office_orchestrator", "m6", "architecture", "flex", "delivered", "checkdrift", "pe", "km1-metrics-guard", "km1-verify-check-council", "skills-registry", "skills-cli", "fleet-pure", "adapters", "efficiency-lab", "adaptive-interview", "intent-adaptive", "master-brain", "project-manager", "statement", "cli-delegate", "cli-misc", "agent-quality"];

FILES.push("target");

function cleanSandbox() { try { fs.rmSync(SANDBOX, { recursive: true, force: true }); } catch (_) { /* temp cleanup is best effort */ } }
function usageError(msg) {
    console.error(msg + "\nkullanım: node tests/run.js [--shard i/n] [--list]");
    cleanSandbox();
    process.exit(2);
}

let shardSpec = null, list = false, child = null;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--list") { if (list) usageError("tekrarlanan --list"); list = true; }
    else if (a === "--child") { if (child !== null || i + 1 >= argv.length) usageError("--child bir dosya adı ister (iç sözleşme)"); child = argv[++i]; }
    else if (a === "--shard") { if (shardSpec !== null || i + 1 >= argv.length) usageError("--shard bir kez ve değeriyle verilir"); shardSpec = argv[++i]; }
    else if (a.startsWith("--shard=")) { if (shardSpec !== null || a.length === "--shard=".length) usageError("--shard bir kez ve değeriyle verilir"); shardSpec = a.slice("--shard=".length); }
    else usageError(`bilinmeyen argüman: ${a}`);
}
if (child !== null && (list || shardSpec !== null)) usageError("--child tek başına kullanılır (iç sözleşme)");
if (shardSpec === null && child === null) shardSpec = process.env.CV_SHARD || null;
let shard = null;
if (shardSpec !== null && child === null) {
    try { shard = parseShard(shardSpec); } catch (e) { usageError(e.message); }
}

async function importOne(file) {
    try { await import(`./${file}.test.js`); }
    catch (e) {
        // Only a missing file is skipped; a broken one fails the run (a syntax error once hid a whole suite).
        if (!fs.existsSync(new URL(`./${file}.test.js`, import.meta.url))) return false;
        console.error(`tests/${file}.test.js yüklenemedi: ${e.message}`);
        process.exit(1);
    }
    return true;
}

// Alt-süreç (yalnız ebeveyn shard koşusu çağırır): tek dosya, özet satırını ebeveyn basar.
if (child !== null) {
    if (!FILES.includes(child)) usageError(`--child listede yok: ${child}`);
    if (!await importOne(child)) { console.error(`tests/${child}.test.js yok`); process.exit(1); }
    const result = {};
    const failed = await runAll({ summary: false, result });
    if (process.env.CV_TEST_RESULT_FILE) {
        try { fs.writeFileSync(process.env.CV_TEST_RESULT_FILE, JSON.stringify(result)); } catch (_) { /* ebeveyn sonuçsuz dosyayı başarısız sayar */ }
    }
    process.exit(failed ? 1 : 0);
}

if (list) {
    for (const f of shardSelection(FILES, shard)) console.log(`${f}.test.js`);
    cleanSandbox();
    process.exit(0);
}

// Varsayılan: argümansız tam koşu, eskisi gibi tek süreçte.
if (shard === null) {
    for (const file of FILES) await importOne(file);
    process.exit((await runAll()) ? 1 : 0);
}

// Shard ebeveyni: her dosyayı kendi alt-sürecinde sırayla koşar, tek özet satırı basar
// (biçim varsayılan koşudakiyle aynı; core/bench/bench.js bu satırı okur).
const selected = shardSelection(FILES, shard);
console.log(`shard ${shard.index}/${shard.total}: ${selected.length} dosya`);
const runJs = fileURLToPath(new URL("./run.js", import.meta.url));
const isDeno = !!process.versions?.deno;
let passed = 0, total = 0, broken = 0;
const started = Date.now();
for (const file of selected) {
    const resultFile = path.join(SANDBOX, `result-${file}.json`);
    const env = { ...process.env, CV_TEST_RESULT_FILE: resultFile };
    delete env.CV_SHARD;
    console.log(`  … ${file}.test.js`);
    const code = await new Promise((resolve) => {
        const proc = spawn(process.execPath, [...(isDeno ? ["run", "-A"] : []), runJs, "--child", file], { env, stdio: ["ignore", "inherit", "inherit"] });
        proc.on("error", () => resolve(-1));
        proc.on("close", (c) => resolve(c ?? -1));
    });
    let res = null;
    try { res = JSON.parse(fs.readFileSync(resultFile, "utf8")); } catch (_) { /* sonuç yok: dosya düştü */ }
    if (!res || typeof res.passed !== "number" || typeof res.total !== "number") {
        broken++;
        console.error(`tests/${file}.test.js alt-süreçte sonuç üretemedi (çıkış ${code})`);
        continue;
    }
    passed += res.passed;
    total += res.total;
}
cleanSandbox();
console.log(`\n${passed}/${total} test geçti (${((Date.now() - started) / 1000).toFixed(1)} sn)`);
process.exit(broken || passed !== total ? 1 : 0);
