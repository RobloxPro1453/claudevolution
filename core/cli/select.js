import path from "node:path";
import { findRoot } from "../lib/config.js";
import { deliveryGuidance, deliveryTime } from "../intent/delivery.js";
import { suggest } from "../stack/stack.js";
import { renderSelection } from "../skills/select.js";
import { projectSelection, recordDecision } from "../skills/selection-state.js";
import { UsageError } from "./_usage.js";

export async function run(args = {}) {
    const task = (args._ || []).join(" ").trim();
    const limit = Number(args.limit ?? 3);
    if (!task || args.limit === true || !Number.isInteger(limit) || limit < 1 || limit > 10) throw new UsageError('kullanım: cv select "<görev>" [--json] [--limit 1..10]');
    const dir = path.resolve(typeof args.dir === "string" ? args.dir : ".");
    const root = findRoot(dir);
    const deciding = args.used !== undefined || args.reject !== undefined;
    const result = projectSelection(root, task, { dir: root || dir, limit, sourceLimit: args.limit === undefined && root ? 2 : limit, lang: args.lang, persist: !deciding && !args.limit });
    if (deciding) recordDecision(root, task, result, args);
    Object.assign(result, deliveryTime(task));
    result.stack = suggest(task, root || dir);
    if (args.json) { console.log(JSON.stringify(result)); return 0; }
    if (!deciding && (result.deadlineSeconds || result.targetSeconds)) console.log(deliveryGuidance(result));
    if (!deciding && result.stack.existing) console.log(`STACK: ${result.stack.stack} — ${result.stack.why}`);
    console.log(`Kaynak seçimi — ${result.skills.length} beceri, ${result.sources.length} hasat kaydı (indekslenen ${result.counts.skills} beceri / ${result.counts.harvestedRecords} kayıt)`);
    console.log(renderSelection(result, { paths: true }) || "İlgili kaynak bulunamadı.");
    for (const d of result.decisions || []) console.log(`${d.ref} — ${d.status === "applied" ? `uygulama beyanı (${d.file})` : "elendi"} — ${d.note}`);
    return 0;
}
