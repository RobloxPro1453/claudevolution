import { selectSources, renderSelection } from "../skills/select.js";
import { UsageError } from "./_usage.js";

export async function run(args = {}) {
    const task = (args._ || []).join(" ").trim();
    const limit = Number(args.limit ?? 3);
    if (!task || args.limit === true || !Number.isInteger(limit) || limit < 1 || limit > 10) throw new UsageError('kullanım: cv select "<görev>" [--json] [--limit 1..10]');
    const result = selectSources(task, { limit, sourceLimit: limit, lang: args.lang });
    if (args.json) { console.log(JSON.stringify(result)); return 0; }
    console.log(`Kaynak seçimi — ${result.skills.length} beceri, ${result.sources.length} hasat kaydı (indekslenen ${result.counts.skills} beceri / ${result.counts.harvestedRecords} kayıt)`);
    console.log(renderSelection(result, { paths: true }) || "İlgili kaynak bulunamadı.");
    return 0;
}
