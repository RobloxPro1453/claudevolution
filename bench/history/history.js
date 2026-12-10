// bench/history: append-only, dated archive of measurement runs (B9).
//
// One run = one JSON file named by its measurement date (`2026-12-10.json`,
// then `2026-12-10-2.json`, ...). Files are created with the exclusive `wx`
// flag, so archiving never overwrites an earlier entry, and `bench/baseline.json`
// is never touched here (the baseline moves only through an explicit evolve).
// A sibling `index.jsonl` gains one line per archived run, in archive order.
//
// Entry shape (schema 1):
//   { schema, date, version, source, label, conditions, result }
// `result` is the measured payload verbatim (the same shape bench/baseline.json
// and bench/results/*.json carry: version/date, A, B, optional C, sizes).
// `conditions` carries whatever measurement conditions the caller recorded
// (empty object when the old record carried none — never invented here).
// `source` is the provenance of the payload (e.g. "bench/baseline.json").
//
// Standalone on purpose (node: builtins only): bench tooling, no core import.
import fs from "node:fs";
import path from "node:path";

export const SCHEMA = 1;
export const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export const historyDir = (root) => path.join(root, "bench", "history");
const indexFile = (root) => path.join(historyDir(root), "index.jsonl");

// Same-date sequence from the file name: `<date>.json` is 1, `<date>-2.json` is 2
// (plain string sort would put "-2" before ".json", and the date's own "-10" must
// not be mistaken for a sequence suffix).
const seqOf = (file, date) => { const m = /^-(\d+)\.json$/.exec(file.slice(String(date).length)); return m ? Number(m[1]) : 1; };

const isPlainObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));

// Build one archive entry from a measured result. The caller supplies the
// measurement date, version and conditions; nothing here reads a clock or the
// environment, so the same input always yields the same entry.
export function makeEntry(result, opts = {}) {
    if (!isPlainObject(result)) throw new Error("history: sonuç bir nesne olmalı");
    const date = opts.date || result.date || "";
    if (!DATE_RE.test(date)) throw new Error(`history: geçersiz tarih "${date}" (YYYY-MM-DD olmalı)`);
    const conditions = opts.conditions ?? {};
    if (!isPlainObject(conditions)) throw new Error("history: conditions bir nesne olmalı");
    return {
        schema: SCHEMA,
        date,
        version: String(opts.version ?? result.version ?? ""),
        source: String(opts.source || "bench"),
        label: opts.label ? String(opts.label) : null,
        conditions: clone(conditions),
        result: clone(result),
    };
}

// Archive one run. Writes `<date>.json`, escalating to `<date>-2.json`, ... on
// collision (exclusive create: an existing entry is never overwritten),
// appends one index line, and returns { file, entry }.
export function append(root, result, opts = {}) {
    const entry = makeEntry(result, opts);
    const dir = historyDir(root);
    fs.mkdirSync(dir, { recursive: true });
    const body = JSON.stringify(entry, null, 2) + "\n";
    let file = null;
    for (let i = 1; ; i++) {
        const name = i === 1 ? `${entry.date}.json` : `${entry.date}-${i}.json`;
        file = path.join(dir, name);
        try { fs.writeFileSync(file, body, { flag: "wx" }); break; }
        catch (e) { if (e.code !== "EEXIST") throw e; }
    }
    fs.appendFileSync(indexFile(root), JSON.stringify({ file: path.basename(file), date: entry.date, version: entry.version, source: entry.source }) + "\n");
    return { file, entry };
}

function entryFiles(root) {
    const dir = historyDir(root);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
}

// Every archived entry, oldest first (by entry date, then file name), with the
// file name attached as `file`. A corrupt entry file throws (naming the file):
// a broken archive must be visible, never silently short.
export function readAll(root) {
    return entryFiles(root).map((name) => {
        let entry;
        try { entry = JSON.parse(fs.readFileSync(path.join(historyDir(root), name), "utf8")); }
        catch (e) { throw new Error(`history: okunamadı ${name}: ${e.message}`); }
        return { ...entry, file: name };
    }).sort((a, b) => String(a.date).localeCompare(String(b.date)) || seqOf(a.file, a.date) - seqOf(b.file, b.date) || a.file.localeCompare(b.file));
}

// Non-throwing integrity check: entry shape, file-name/date agreement, and the
// index pointing at real files (one index line per entry file).
export function verify(root) {
    const problems = [];
    const files = entryFiles(root);
    for (const name of files) {
        let e;
        try { e = JSON.parse(fs.readFileSync(path.join(historyDir(root), name), "utf8")); }
        catch (err) { problems.push(`${name}: JSON okunamadı (${err.message})`); continue; }
        if (e.schema !== SCHEMA) problems.push(`${name}: schema ${e.schema} (beklenen ${SCHEMA})`);
        if (!DATE_RE.test(String(e.date || ""))) problems.push(`${name}: tarih geçersiz "${e.date}"`);
        else if (!name.startsWith(e.date)) problems.push(`${name}: dosya adı tarihle (${e.date}) uyuşmuyor`);
        if (!isPlainObject(e.result)) problems.push(`${name}: result nesne değil`);
        if (!isPlainObject(e.conditions)) problems.push(`${name}: conditions nesne değil`);
    }
    const idx = indexFile(root);
    if (files.length && !fs.existsSync(idx)) problems.push("index.jsonl yok (arşiv girdileri var)");
    if (fs.existsSync(idx)) {
        const lines = fs.readFileSync(idx, "utf8").split(/\r?\n/).filter((l) => l.trim());
        lines.forEach((line, i) => {
            try {
                const row = JSON.parse(line);
                if (!files.includes(row.file)) problems.push(`index.jsonl:${i + 1}: olmayan dosya "${row.file}"`);
            } catch (_) { problems.push(`index.jsonl:${i + 1}: JSON okunamadı`); }
        });
        const indexed = new Set();
        for (const line of lines) { try { indexed.add(JSON.parse(line).file); } catch (_) { /* reported above */ } }
        for (const f of files) if (!indexed.has(f)) problems.push(`${f}: index.jsonl'de yok`);
    }
    return { ok: problems.length === 0, count: files.length, problems };
}
