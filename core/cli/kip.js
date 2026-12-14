// cv kip "<istek>" [--dir K] [--apply] [--json]
// V3 "self-aware" mode advisor (owner requirement: no forcing, measure instead). The motor's value is
// amortised only when a project lives across sessions or runs unattended; on a one-shot job the plain
// session wins (measured 2026-12-11: plain 13-14 min / 19-23 files vs full skeleton ~30 min / 120 files,
// docs/OTOPSI_2026-12-11.md §1/§11). This command scores the request + the folder AS THEY ARE and picks:
//   duz   - no install, plain session (the toolbox stays one command away)
//   hafif - single-platform init (43 files, measured) + check/coverage at the end
//   tam   - full init (98 files) + delegate/cycle machinery pays for itself
// The score is deterministic (keywords + on-disk facts); every point prints its reason, so the choice
// can be argued with, not just obeyed. --apply installs at the advised level (duz installs nothing).
import fs from "node:fs";
import path from "node:path";
import { exists, readJson } from "../lib/util.js";
import { CONFIG_REL } from "../lib/config.js";
import { fold } from "../skills/registry.js";
import { renderSelection } from "../skills/select.js";
import { projectSelection, saveSelection } from "../skills/selection-state.js";
import { suggest } from "../stack/stack.js";
import { targetFor } from "../intent/target.js";
import { deliveryGuidance, deliveryTime } from "../intent/delivery.js";
import { detectPlatforms } from "./init.js";

export const MODE_OVERHEAD = Object.freeze({
    duz: { files: 0, note: "kurulum yok, kaynak önerileri doğrudan oturumda" },
    hafif: { files: 43, note: "tek platform iskeleti (ölçüldü 2026-12-11: 98 yerine 43 dosya)" },
    tam: { files: 98, note: "tam iskelet, 4 platform beceri kopyası (ölçüldü 2026-12-11)" },
});

const HEAVY = ["gozetimsiz", "otonom calis", "kendi kendine", "uyurken", "gece boyunca", "basla ve bitir", "schedule", "goal modu", "unattended", "overnight"];
const MULTISESS = ["her gun", "uzun vadeli", "buyuk proje", "cok modullu", "ekip", "ileride genisle", "roadmap", "surum surum", "surekli gelistir", "long-term", "multi-session"];
const FEATURE = ["veritabani", "senkron", "kullanici girisi", "odeme", "api entegrasyon", "panel", "editor", "cok kullanicili", "yetki", "yedekleme"];
const RISK = ["silme", "toplu tasima", "veri kaybi", "geri donus", "migrasyon", "migration", "otomatik guncelle"];
const SMALL = ["tek dosya", "kucuk bir duzeltme", "kucuk bir degisiklik", "kucuk bir betik", "hizlica", "hemen olsun", "basit bir", "one-shot", "quick"];

const SKIP_DIRS = new Set(["node_modules", "target", ".git", "dist", "build", ".evrim", ".claude", ".codex", ".agent", ".opencode"]);
export function countSourceFiles(root, cap = 2000) {
    let n = 0;
    const walk = (dir) => {
        if (n >= cap) return;
        let entries = [];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
        for (const e of entries) {
            if (n >= cap) return;
            if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name)); }
            else if (e.isFile()) n++;
        }
    };
    if (exists(root)) walk(root);
    return n;
}

export function advise(request, { root = process.cwd(), env = process.env, lang } = {}) {
    const t = fold(request);
    const reasons = [];
    let score = 0;
    const bump = (words, points, label, cap) => {
        const hits = words.filter((w) => t.includes(w));
        if (!hits.length) return;
        // Cap the MAGNITUDE then apply the sign (CodeRabbit #3): SMALL's -2 must deduct at most 2 total.
        const mag = Math.min(cap, hits.length * Math.abs(points));
        const add = points < 0 ? -mag : mag;
        score += add;
        reasons.push(`${label} ${add >= 0 ? "+" : ""}${add} (${hits.join(", ")})`);
    };
    bump(HEAVY, 3, "gözetimsiz çalışma istenir", 6);
    bump(MULTISESS, 2, "çok oturumlu iş", 4);
    bump(FEATURE, 1, "özellik genişliği", 3);
    bump(RISK, 1, "risk (makbuz/geri alma değer)", 2);
    bump(SMALL, -2, "tek seferlik/küçük iş", 2);
    score = Math.max(0, score);
    const installed = exists(path.join(root, ".evrim", "config.json"));
    if (installed) { score = Math.max(score, 2); reasons.push("projede kurulum zaten var (hafif altı olmaz)"); }
    if (!installed && exists(root)) {
        const n = countSourceFiles(root);
        if (n > 200) { score += 2; reasons.push(`mevcut proje büyük: ${n}+ kaynak dosyası +2`); }
        else if (n > 50) { score += 1; reasons.push(`mevcut proje orta büyüklükte: ${n} dosya +1`); }
    }
    const mode = score >= 5 ? "tam" : score >= 2 ? "hafif" : "duz";
    const target = targetFor(request, root);
    return {
        mode, score, reasons,
        // The stack measured with the mode (K43 modern bar): the agent sees the current-stack
        // recommendation at the same decision point, instead of free-choosing a legacy toolkit.
        target, stack: suggest(request, root, target),
        ...deliveryTime(request),
        selection: projectSelection(root, request, { target, localRoot: env.CV_SKILLS_DIR || undefined, lang }),
        overhead: MODE_OVERHEAD[mode],
        alternatives: Object.keys(MODE_OVERHEAD).filter((m) => m !== mode).map((m) => ({ mode: m, files: MODE_OVERHEAD[m].files })),
        evidence: target.check === "window" ? "Tek grafik uygulamasındaki geçmiş deneme (OTOPSI §1/§11). Bu iş için süre tahmini yok." : null,
    };
}

async function applyMode(root, a, args) {
    if (a.mode === "duz") return { applied: false, platform: null };
    const { run: initRun } = await import("./init.js");
    // Saved selection wins over detection (CodeRabbit #3): passing a detected platform as an explicit
    // choice would silently replace skillPlatforms and orphan the copies already installed.
    const saved = readJson(path.join(root, CONFIG_REL), {}).skillPlatforms;
    let platform;
    if (a.mode === "tam") platform = "all";
    else if (typeof args.platform === "string" && args.platform) platform = args.platform;
    else if (saved && saved.length) platform = null; // init() honours the saved selection itself
    else {
        const detected = detectPlatforms(root);
        if (!detected || !detected[0]) throw new Error("hafif kip tek platform ister: --platform claude|codex|agent|opencode belirtin (tahminle dört kopya yazılmaz).");
        platform = detected[0];
    }
    // JSON mode must stay valid JSON on stdout: capture init's human lines into the result instead.
    const lines = [];
    const orig = console.log;
    console.log = (...xs) => lines.push(xs.join(" "));
    let code;
    try { code = await initRun({ _: [], dir: root, lang: args.lang, ...(platform ? { platform } : {}), "no-doctor": true, "no-setup": true }); }
    finally { console.log = orig; }
    return { applied: true, platform: platform || (saved || []).join(",") || null, initLines: lines, code };
}

export async function run(args = {}) {
    const request = (args._ || []).join(" ").trim();
    if (!request) throw new Error('kullanım: cv kip "<istek>" [--dir K] [--apply] [--json] [--platform P]');
    const root = path.resolve(typeof args.dir === "string" ? args.dir : process.cwd());
    const a = advise(request, { root, lang: args.lang });
    // --apply runs BEFORE the JSON return (CodeRabbit #3): --json --apply must install, not just report.
    const applied = args.apply ? await applyMode(root, a, args) : null;
    if (applied?.applied && !applied.code) saveSelection(root, request, a.selection);
    if (args.json) {
        const { initLines, ...rest } = applied || {};
        console.log(JSON.stringify({ command: "kip", request, ...a, ...(applied ? { applied: rest } : {}) }));
        return 0;
    }
    console.log(`KIP: ${a.mode} (puan ${a.score}) — ${a.overhead.note}`);
    if (a.stack) console.log(`STACK: ${a.stack.stack} — ${a.stack.why}`);
    if (a.deadlineSeconds || a.targetSeconds) console.log(deliveryGuidance(a));
    const guidance = renderSelection(a.selection, { paths: true });
    if (guidance) console.log(guidance);
    for (const r of a.reasons) console.log(`  ${r}`);
    if (a.evidence) console.log(`  ${a.evidence}`);
    if (!args.apply) {
        if (a.mode !== "duz") console.log(`  kurmak için: cv kip "${request}" --apply   (ya da cv init --platform ...)`);
        else console.log("  kurulum önerilmez: düz oturumda yap; gerekirse sonra tek komutla hafif kurarsın.");
        return 0;
    }
    if (a.mode === "duz") { console.log("kurulmadı: düz kip seçildi (zorlama yok)."); return 0; }
    console.log(`kuruldu: ${a.mode} kip, platform=${applied.platform || "(kayıtlı seçim)"}`);
    return applied.code ?? 0;
}
