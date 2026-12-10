// cv skills find "<sorgu>" [--limit N] [--root <yetenekler>] [--json]
// cv skills list [--limit N] [--root <yetenekler>] [--json]
// cv skills lint [--root <yetenekler>] [--json]
// Registry scan + static lint over yetenekler/<kategori>/<ad>/SKILL.md (core/skills/).
// No network, no LLM; --json output has fixed key order and no timestamp (stable for scripts/tests).
import path from "node:path";
import process from "node:process";
import { DEFAULT_SKILLS_DIR, matchSkills, scanSkills } from "../skills/registry.js";
import { lintSkills } from "../skills/lint.js";
import { num, slash } from "../lib/util.js";

const USAGE = 'kullanım: cv skills find "<sorgu>" [--limit N] | list [--limit N] | lint [--root <klasör>] [--json]';
const DEFAULT_FIND_LIMIT = 10;

// --root (bench deseni) > --skills-dir > --dir > $CV_SKILLS_DIR > paket yetenekler/.
export function resolveSkillsRoot(args = {}) {
    const flagged = [args.root, args["skills-dir"], args.dir].find((v) => typeof v === "string" && v);
    const root = flagged || (typeof process.env.CV_SKILLS_DIR === "string" && process.env.CV_SKILLS_DIR ? process.env.CV_SKILLS_DIR : DEFAULT_SKILLS_DIR);
    return path.resolve(root);
}

function limitOf(args, fallback) {
    const n = num(args.limit);
    return n === null ? fallback : Math.max(0, Math.floor(n));
}

// Fresh scan (never the buildIndex cache): repeated calls in one process see current files.
export function listSkills(root = DEFAULT_SKILLS_DIR) {
    const scan = scanSkills(root);
    return {
        root: scan.root,
        count: scan.skills.length,
        skills: scan.skills.map((s) => ({ name: s.name, category: s.category, path: s.path, description: s.description, triggers: [...s.triggers] })),
        problems: scan.problems.map((p) => ({ path: p.path, code: p.code, detail: p.detail }))
    };
}

export function findSkills(query, { root = DEFAULT_SKILLS_DIR, limit = DEFAULT_FIND_LIMIT } = {}) {
    const scan = scanSkills(root);
    const hits = matchSkills(query, limit, scan);
    return {
        root: scan.root,
        query: String(query ?? "").trim(),
        count: hits.length,
        skills: hits.map((s) => ({ name: s.name, category: s.category, path: s.path, description: s.description, triggers: [...s.triggers], score: s.score })),
        problems: scan.problems.map((p) => ({ path: p.path, code: p.code, detail: p.detail }))
    };
}

// lintSkills sonucunun kararlı JSON biçimi: `at` düşer, anahtar sırası sabit, kopyalar sığdan derine korunur.
export function lintAll(root = DEFAULT_SKILLS_DIR) {
    const r = lintSkills(root);
    return {
        root: r.root,
        count: r.count,
        average: r.average,
        grade: r.grade,
        skills: r.skills.map((s) => ({
            name: s.name,
            path: s.path,
            score: s.score,
            percent: s.percent,
            grade: s.grade,
            lines: s.lines,
            tokens: s.tokens,
            subscores: { ...s.subscores },
            antiPatterns: s.antiPatterns.map((a) => ({ code: a.code, detail: a.detail })),
            findings: s.findings.map((f) => ({ code: f.code, severity: f.severity, detail: f.detail, remediation: f.remediation }))
        })),
        worst: r.worst.map((w) => ({ name: w.name, score: w.score, antiPatterns: [...w.antiPatterns] })),
        problems: r.problems.map((p) => ({ path: p.path, code: p.code, detail: p.detail }))
    };
}

const printJson = (value) => console.log(JSON.stringify(value, null, 2));

export async function run(args) {
    const sub = args._[0] || "list";
    const root = resolveSkillsRoot(args);

    if (sub === "list") {
        const all = listSkills(root);
        const limit = limitOf(args, all.count);
        const shown = all.skills.slice(0, limit);
        if (args.json) { printJson({ command: "list", root: all.root, count: shown.length, total: all.count, skills: shown, problems: all.problems }); return 0; }
        if (!shown.length) console.log("(beceri yok)");
        for (const s of shown) console.log(`${s.category ? s.category + "/" : ""}${s.name} — ${s.description}`);
        for (const p of all.problems) console.log(`UYARI ${p.code}: ${slash(p.path)} — ${p.detail}`);
        return 0;
    }

    if (sub === "find") {
        const query = args._.slice(1).join(" ").trim();
        if (!query) { console.error(USAGE); return 1; }
        const r = findSkills(query, { root, limit: limitOf(args, DEFAULT_FIND_LIMIT) });
        if (args.json) { printJson({ command: "find", root: r.root, query: r.query, count: r.count, skills: r.skills, problems: r.problems }); return 0; }
        if (!r.skills.length) console.log(`eşleşme yok: ${query}`);
        for (const s of r.skills) console.log(`${s.category ? s.category + "/" : ""}${s.name} (puan ${s.score}) — ${s.description}`);
        return 0;
    }

    if (sub === "lint") {
        const r = lintAll(root);
        if (args.json) { printJson({ command: "lint", ...r }); return 0; }
        console.log(`${r.count} beceri · ortalama ${r.average} (${r.grade})`);
        for (const s of r.skills) {
            const anti = s.antiPatterns.length ? ` · anti-desen: ${s.antiPatterns.map((a) => a.code).join(", ")}` : "";
            console.log(`${s.name} ${s.score} (${s.grade})${anti}`);
        }
        if (r.worst.length) console.log(`en zayıf: ${r.worst.map((w) => `${w.name} ${w.score}`).join(", ")}`);
        for (const p of r.problems) console.log(`UYARI ${p.code}: ${slash(p.path)} — ${p.detail}`);
        return 0;
    }

    console.error(USAGE);
    return 1;
}
