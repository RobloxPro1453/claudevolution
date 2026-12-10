// cv statement add "<metin>" [--kind karar|kural|tercih|red] [--supersedes id,id] [--oturum X] [--tur N] [--kanal sohbet] [--confidence beyan|aday] [--json]
// cv statement list [--all] [--json] [--limit N]
// cv statement supersede <id> "<yeni metin>" [--kind ...] [--confidence ...] [--oturum X] [--tur N] [--kanal sohbet] [--json]
// The owner's own words, kept in .evrim/beyanlar.jsonl (core/autonomy/statements.js). Status is derived
// on read (superseded = named by another entry's supersedes); nothing here rewrites the ledger.
import { project } from "./_project.js";
import * as statements from "../autonomy/statements.js";
import { num } from "../lib/util.js";

const srcOf = (args) => ({
    oturum: typeof args.oturum === "string" ? args.oturum : null,
    tur: args.tur ?? null,
    kanal: typeof args.kanal === "string" ? args.kanal : "sohbet"
});
const kindOf = (args, fallback = "karar") => (typeof args.kind === "string" && args.kind ? args.kind : fallback);
const confOf = (args) => (typeof args.confidence === "string" && args.confidence ? args.confidence : "beyan");
const supOf = (args) => (typeof args.supersedes === "string" ? args.supersedes.split(",").map((s) => s.trim()).filter(Boolean) : []);
const fmt = (e, oldIds) => `${e.id} [${e.kind}] ${e.text}${e.confidence === "aday" ? " (aday)" : ""}${oldIds.has(e.id) ? " (eski)" : ""}${(e.possibleConflicts || []).length ? ` (olası çelişki: ${e.possibleConflicts.join(", ")})` : ""}`;

function doAdd(cfg, args, text, { supersedes = [], fallbackKind = "karar" } = {}) {
    // Returns { code, result } — domain failures (privacy, validation) are printed and coded, not thrown.
    try {
        const r = statements.appendStatement(cfg.root, {
            kind: kindOf(args, fallbackKind),
            text,
            supersedes,
            source: srcOf(args),
            confidence: confOf(args)
        });
        if (r.duplicate) {
            if (args.json) console.log(JSON.stringify({ ...r.entry, duplicate: true }, null, 2));
            else console.log(`zaten kayıtlı: ${fmt(r.entry, statements.supersededIds(statements.load(cfg.root)))}`);
            return { code: 0, result: r };
        }
        if (args.json) console.log(JSON.stringify({ ...r.entry, duplicate: false }, null, 2));
        else console.log(`kaydedildi: ${fmt(r.entry, statements.supersededIds(statements.load(cfg.root)))}`);
        for (const w of r.warnings) console.log(w);
        return { code: 0, result: r };
    } catch (e) {
        console.error(e.message);
        return { code: 1, result: null };
    }
}

export async function run(args) {
    const cfg = project(args);
    const sub = args._[0];
    if (sub === "add") {
        const text = args._.slice(1).join(" ").trim();
        if (!text) { console.error('kullanım: cv statement add "<metin>" [--kind karar|kural|tercih|red] [--supersedes id,id] [--confidence beyan|aday]'); return 1; }
        return doAdd(cfg, args, text, { supersedes: supOf(args) }).code;
    }
    if (sub === "supersede") {
        const targetId = args._[1];
        const text = args._.slice(2).join(" ").trim();
        if (!targetId || !text) { console.error('kullanım: cv statement supersede <id> "<yeni metin>"'); return 1; }
        const entries = statements.load(cfg.root);
        const target = entries.find((e) => e.id === targetId);
        if (!target) { console.error(`bulunamadı: ${targetId} (beyan defterinde yok)`); return 1; }
        if (statements.supersededIds(entries).has(targetId)) { console.error(`zaten eski: ${targetId} başka bir beyan tarafından supersede edilmiş`); return 1; }
        return doAdd(cfg, args, text, { supersedes: [targetId], fallbackKind: target.kind }).code;
    }
    if (sub === "list") {
        const entries = statements.load(cfg.root);
        const oldIds = statements.supersededIds(entries);
        const pool = args.all ? [...entries].reverse() : [...entries].filter((e) => !oldIds.has(e.id)).reverse();
        const explicit = num(args.limit);
        const limit = explicit !== null ? Math.max(1, explicit) : (args.all ? pool.length : statements.MAX_STATEMENT_SUMMARY);
        const shown = pool.slice(0, limit);
        if (args.json) {
            console.log(JSON.stringify(shown.map((e) => ({ ...e, status: oldIds.has(e.id) ? "eski" : "etkin" })), null, 2));
            return 0;
        }
        if (!shown.length) { console.log("(beyan yok)"); return 0; }
        for (const e of shown) console.log(fmt(e, oldIds));
        return 0;
    }
    throw new Error('kullanım: cv statement add "<metin>" | list [--all] | supersede <id> "<yeni metin>"');
}
