// Spend ledger: every API call appends one JSON line to .evrim/state/spend.jsonl (agent.js chat path).
// Read line by line: a torn last line (a run killed mid-append) or any other bad line is skipped,
// never thrown away with the whole file. Run records are the fallback for older state.
import fs from "node:fs";
import path from "node:path";
import { readJson } from "../lib/util.js";

export const stateDirOf = (cfg) => path.join(cfg.root, cfg.delegate.stateDir);

function readLedger(cfg) {
    let text;
    try { text = fs.readFileSync(path.join(stateDirOf(cfg), "spend.jsonl"), "utf8"); } catch (_) { return null; }
    const rows = [];
    for (const line of text.split(/\r?\n/)) {
        const s = line.trim();
        if (!s) continue;
        try { const r = JSON.parse(s); if (r && typeof r === "object") rows.push(r); } catch (_) { /* skip the bad line */ }
    }
    return rows;
}

// Money spent today (UTC) over all tasks; no new task starts once delegate.dailyBudget is reached.
export function spentToday(cfg, now = new Date()) {
    const day = now.toISOString().slice(0, 10);
    const ledger = readLedger(cfg);
    if (ledger && ledger.length) return ledger.filter((r) => String(r.at).startsWith(day)).reduce((s, r) => s + (Number(r.cost) || 0), 0);
    let total = 0, files = [];
    try { files = fs.readdirSync(stateDirOf(cfg)).filter((f) => f.endsWith(".json")); } catch (_) { /* nothing yet */ }
    for (const f of files) for (const r of (readJson(path.join(stateDirOf(cfg), f), {}).runs || [])) if (String(r.at || "").startsWith(day)) total += r.cost || 0;
    return total;
}

// Everything spent on this project so far (the ledger; run records for older state): the project brake.
export function spentTotal(cfg) {
    const ledger = readLedger(cfg);
    if (ledger && ledger.length) return ledger.reduce((s, r) => s + (Number(r.cost) || 0), 0);
    let total = 0, files = [];
    try { files = fs.readdirSync(stateDirOf(cfg)).filter((f) => f.endsWith(".json")); } catch (_) { /* nothing yet */ }
    for (const f of files) total += (readJson(path.join(stateDirOf(cfg), f), {}).cost || 0);
    return total;
}
