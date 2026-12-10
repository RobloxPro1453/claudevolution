// cv evolve evrim/<ad> --why "<beklenen etki>" [--live] [--no-push] [--major: v2.0.0 gibi major bump, yalnız sahip onaylı] [--auto: sahipsiz öz-evrim, E10 kilitli dosyalar reddedilir]
// cv evolve propose [--dir <kök>] [--ledger <spend.jsonl>] [--measurement <ölçüm.json>] [--input <girdi.json>] [--max-spend <sayı>] [--json]
// Run inside the claudevolution checkout. Accepts the candidate into main only if the benchmark says so.
// The `propose` subcommand is read-only: it collects ledger/measurement/lab outputs from disk, calls the
// pure structural proposer (core/evolve/propose.js) and prints suggestions. It never applies anything.
import fs from "node:fs";
import path from "node:path";
import { PKG_ROOT } from "../lib/config.js";
import { evolve } from "../evolve/evolve.js";
import { loadHistory } from "../evolve/efficiency-lab.js";
import { formatProposals, proposeStructural } from "../evolve/propose.js";

function readJsonFile(file) {
    let raw;
    try { raw = fs.readFileSync(file, "utf8"); } catch (e) {
        if (e.code === "ENOENT") return null;
        throw e;
    }
    try { return JSON.parse(raw); } catch (e) { throw new Error(`JSON okunamadı (${path.basename(file)}): ${e.message}`); }
}

// Spend ledger satırları bozuk satır atlanarak okunur (ledger.js ile aynı tolerans); dosya yoksa boş.
function readLedgerRows(file) {
    let raw;
    try { raw = fs.readFileSync(file, "utf8"); } catch (e) {
        if (e.code === "ENOENT") return [];
        throw e;
    }
    const rows = [];
    for (const line of raw.split(/\r?\n/)) {
        const s = line.trim();
        if (!s) continue;
        try { const r = JSON.parse(s); if (r && typeof r === "object") rows.push(r); } catch (_) { /* bozuk satır atlanır */ }
    }
    return rows;
}

// Ölçüm dosyası {result,baseline} / {compare} biçimindeyse olduğu gibi gider;
// düz bench sonucuysa kök altındaki bench/baseline.json ile eşlenir.
function readMeasurement(file, root) {
    const m = readJsonFile(file);
    if (!m || typeof m !== "object") return null;
    if (m.result || m.baseline || m.compare || m.gates || m.worse) return m;
    const baselineFile = path.join(root, "bench", "baseline.json");
    const baseline = path.resolve(file) === path.resolve(baselineFile) ? m : readJsonFile(baselineFile);
    return { result: m, baseline };
}

function runPropose(args) {
    const root = typeof args.dir === "string" ? path.resolve(args.dir) : PKG_ROOT;
    let input;
    const inputFile = typeof args.input === "string" ? args.input : typeof args.file === "string" ? args.file : null;
    if (inputFile) {
        const file = path.resolve(inputFile);
        input = readJsonFile(file);
        if (input === null) throw new Error(`öneri girdisi yok: ${file}`);
    } else {
        const ledgerFile = typeof args.ledger === "string" ? path.resolve(args.ledger) : path.join(root, ".evrim", "state", "spend.jsonl");
        const measurementFile = typeof args.measurement === "string" ? path.resolve(args.measurement) : path.join(root, "bench", "baseline.json");
        const history = loadHistory(root);
        input = {
            ledger: readLedgerRows(ledgerFile),
            measurement: readMeasurement(measurementFile, root),
            lab: { rounds: history.rounds, problems: history.problems },
        };
    }
    const maxSpend = Number(args["max-spend"]);
    const report = proposeStructural(input, Number.isFinite(maxSpend) && args["max-spend"] !== undefined ? { maxSpend } : {});
    if (args.json) console.log(JSON.stringify(report, null, 2));
    else for (const line of formatProposals(report)) console.log(line);
    return 0;
}

export async function run(args) {
    const branch = args._[0];
    if (branch === "propose") return runPropose(args);
    if (!branch) throw new Error("kullanım: cv evolve evrim/<ad> --why \"<beklenen etki>\" [--live] [--no-push] [--major] | cv evolve propose [--json]");
    const r = evolve({ root: typeof args.dir === "string" ? args.dir : PKG_ROOT, branch, why: typeof args.why === "string" ? args.why : "", live: !!args.live, push: !args["no-push"], auto: !!args.auto, major: !!args.major });
    for (const l of r.lines) console.log(l);
    return r.accepted ? 0 : 1;
}
