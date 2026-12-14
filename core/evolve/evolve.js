// Universal evolution: a candidate change on branch evrim/<ad> enters the package only if it measures
// at least as well as the baseline. Flow (docs/STANDARD.md):
//   clean main → candidate must not touch bench/ (Goodhart) → measure the candidate's own code in a temp
//   worktree with the trusted runner from root (tiers A+B, C with --live) → Tier A count cross-audit against the candidate's
//   tests/*.test.js registrations → hard gates + baseline comparison → privacy scan →
//   merge into main, bump the patch version, evolution/CHANGELOG.md, new baseline → push (no force).
// A rejected candidate gets one line in evolution/REJECTED.md; main is never left half-changed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { appendText, git, readJson, readText, run, today, writeJson, writeText } from "../lib/util.js";
import { auditTierACount, compare } from "../bench/bench.js";
import { scan } from "./privacy.js";

const MAIN = "main";

// Default bench runner: the trusted copy under root (`cv bench --json --root <wt>`) measures the candidate
// worktree; the candidate's own bin/cv.js is never executed.
export function childBench(wt, { live = false, root = wt } = {}) {
    const isDeno = typeof globalThis.Deno !== "undefined";
    const args = [...(isDeno ? ["run", "-A"] : []), path.join(root, "bin", "cv.js"), "bench", "--json", "--no-save", ...(live ? ["--live"] : []), "--root", wt];
    const r = run(process.execPath, args, { cwd: wt, timeoutMs: 35 * 60000 });
    const last = r.out.split(/\r?\n/).filter(Boolean).pop() || "";
    try {
        // --json payload is an envelope (B7): compare/ok/savedTo/baseline describe the
        // report, they are not part of the measurement result that reaches baseline.json.
        const { compare: _cmp, ok: _ok, savedTo: _saved, baseline: _base, ...result } = JSON.parse(last);
        return result;
    } catch (_) { throw new Error("aday ölçülemedi (bench çıktısı okunamadı):\n" + r.text.slice(-800)); }
}

export function bumpPatch(v) {
    const [a, b, c] = String(v || "0.0.0").split(".").map((x) => parseInt(x, 10) || 0);
    return `${a}.${b}.${c + 1}`;
}

export function bumpMajor(v) {
    const [a] = String(v || "0.0.0").split(".").map((x) => parseInt(x, 10) || 0);
    return `${a + 1}.0.0`;
}

// Major procedure (plan §2 D6 / §3 E8): an owner-approved evolve with { major: true } (CLI: --major) runs
// the exact same gates/privacy/merge flow; only the version arithmetic changes — (major+1).0.0, minor and
// patch reset to 0. Every version field derives from that one value in the acceptance commit: package.json
// `version`, bin/claudevrim.js BUNDLE_VERSION, bench/baseline.json `version`, and the CHANGELOG line
// (core/lib/config.js VERSION reads package.json, so it needs no separate sync). If a schema step is ever
// needed for the major, fill SCHEMA_STEPS in core/cli/migrate.js before the run. The default (no major) is
// the patch bump, unchanged; --auto may never take a major bump — that is an owner call.

function reject(root, name, why, lines) {
    appendText(path.join(root, "evolution", "REJECTED.md"), `- ${today()} · ${name} · ${why}\n`);
    const staged = git(["add", "evolution/REJECTED.md"], root);
    const committed = staged.ok ? git(["commit", "-qm", `evrim: ${name} reddedildi (${why.slice(0, 60)})`], root) : staged;
    if (!committed.ok) {
        // Never leave main half-changed behind a failed rejection commit: drop the staged entry, then surface it.
        const rolled = git(["reset", "--hard", "HEAD"], root);
        throw new Error(`ret kaydı commit edilemedi (${name})${rolled.ok ? "" : "; geri alma da başarısız: " + rolled.text.trim().split("\n").pop()}: ${committed.text.trim().split("\n").pop() || ""}`);
    }
    return { accepted: false, why, lines: [...lines, `RED: ${why}`] };
}

// The bolts an automatic evolution (Karar #14, layer 2: no owner in the loop, --auto) may never loosen
// (ERRATA E10): the judges cannot be edited by the one being judged. The measuring kit, the evolution gates
// themselves, the privacy scan, the tests, the verifier and its receipts, the migration's backup/rollback,
// and the quota brakes (K6 cap, the guard and its calibration). These change only on an owner-approved
// evrim/ branch run without --auto.
export const AUTO_LOCKED = [
    /^bench\//, /^tests\//, /^core\/evolve\//, /^core\/delegate\/verify\.js$/, /^core\/cli\/migrate\.js$/,
    /^core\/autonomy\/(gates|guard|lock|share)\.js$/, /^core\/metrics\/calibrate\.js$/, /^core\/lib\/(hooks|secrets|config)\.js$/,
    /^AGENTS\.md$/, /^package\.json$/, /^\.github\//
];
export const lockedFor = (changed) => changed.filter((f) => AUTO_LOCKED.some((re) => re.test(f)));

// opts: { root, branch, why, live, push, remote, bench, auto, major } — bench(wt, {live, root}) is injectable for tests.
export function evolve({ root, branch, why = "", live = false, push = true, remote = "origin", bench = childBench, auto = false, major = false }) {
    const lines = [];
    const name = branch.replace(/^evrim\//, "");
    if (!/^evrim\/[a-z0-9][a-z0-9._-]*$/i.test(branch)) throw new Error(`aday dalı "evrim/<ad>" biçiminde olmalı: ${branch}`);
    if (git(["rev-parse", "--abbrev-ref", "HEAD"], root).out !== MAIN) throw new Error(`önce ${MAIN} dalına geçin`);
    if (git(["status", "--porcelain"], root).out) throw new Error("çalışma ağacı temiz değil; önce commit edin ya da geri alın");
    if (!git(["rev-parse", "--verify", branch], root).ok) throw new Error(`dal yok: ${branch}`);
    const ahead = git(["rev-list", "--count", `${MAIN}..${branch}`], root).out;
    if (ahead === "0") throw new Error(`${branch} ${MAIN}'den ileride değil; değişiklik yok`);
    if (major && auto) throw new Error("major sürüm yalnız sahip onaylı koşuda olur; --auto ile --major birlikte kullanılamaz");

    const changed = git(["diff", "--name-only", `${MAIN}...${branch}`], root).out.split(/\r?\n/).filter(Boolean);
    lines.push(`aday: ${branch} (${ahead} commit, ${changed.length} dosya)`);
    if (changed.some((f) => f.startsWith("bench/"))) return reject(root, name, "ölçüm takımına (bench/) dokunuyor; ölçüm değişikliği ayrı yapılır ve sahibine bildirilir", lines);
    if (auto) {
        const locked = lockedFor(changed);
        if (locked.length) return reject(root, name, `kendiliğinden evrim kilitli dosyalara dokunuyor (${locked.slice(0, 4).join(", ")}${locked.length > 4 ? ", ..." : ""}); bunlar yalnız sahip onaylı evrimle değişir (E10)`, lines);
        lines.push("kendiliğinden evrim: kilitli dosya yok (E10)");
    }

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cv-evolve-")), wt = path.join(tmp, "aday");
    const add = git(["worktree", "add", "--detach", wt, branch], root);
    if (!add.ok) throw new Error("geçici çalışma ağacı açılamadı: " + add.text);
    let result, leaks, audit = null;
    try {
        result = bench(wt, { live, root });
        leaks = scan(wt);
        // Independent recount from the candidate worktree files (B2): never trust the bench JSON's
        // own audit/ok alone — the candidate's tests/run.js output is exactly what may be forged.
        if (result && result.A) audit = auditTierACount(wt, result.A);
    } finally {
        git(["worktree", "remove", "--force", wt], root);
        fs.rmSync(tmp, { recursive: true, force: true });
    }
    const baseline = readJson(path.join(root, "bench", "baseline.json"), null);
    if (!baseline) throw new Error("bench/baseline.json yok; önce: cv bench --baseline");
    const cmp = compare(result, baseline);
    if (audit && !audit.ok) {
        const gate = `Kat A: çapraz denetim tutarsız (${audit.reason})`;
        if (!cmp.gates.includes(gate)) cmp.gates.push(gate);
        cmp.ok = false;
    }
    if (audit && audit.ok && !audit.verified) lines.push(`Tier A çapraz denetimi: tam doğrulanamadı (${audit.reason})`);
    for (const g of cmp.gates) lines.push("KAPI ✗ " + g);
    for (const f of result.A?.failures || []) lines.push(`TEST ✗ ${f.name} — ${f.detail}`);
    for (const w of cmp.worse) lines.push("kötü   " + w);
    for (const b of cmp.better) lines.push("iyi    " + b);
    if (!cmp.ok) return reject(root, name, cmp.gates.join("; "), lines);
    if (leaks.length) return reject(root, name, `gizlilik taraması: ${leaks.slice(0, 3).map((l) => `${l.file}:${l.line} ${l.rule}`).join(", ")}`, lines);

    // Accept: merge, version, changelog, baseline — one commit on top of the merge.
    const preMerge = git(["rev-parse", "HEAD"], root).out;
    const m = git(["merge", "--no-ff", "-m", `evrim: ${name}`, branch], root);
    if (!m.ok) { git(["merge", "--abort"], root); return reject(root, name, "main ile çakışıyor; adayı main üzerine yeniden kurun", lines); }
    const pkgFile = path.join(root, "package.json"), pkg = readJson(pkgFile, {});
    pkg.version = major ? bumpMajor(pkg.version) : bumpPatch(pkg.version);
    writeJson(pkgFile, pkg);
    const stageFiles = ["package.json", "evolution/CHANGELOG.md", "bench/baseline.json"];
    const launcherFile = path.join(root, "bin", "claudevrim.js");
    if (fs.existsSync(launcherFile)) {
        const lText = readText(launcherFile, "");
        const nextText = lText.replace(/const BUNDLE_VERSION = "[^"]*";/, `const BUNDLE_VERSION = "${pkg.version}";`);
        if (nextText !== lText) {
            writeText(launcherFile, nextText);
            stageFiles.push("bin/claudevrim.js");
        }
    }
    const delta = [...cmp.better, ...cmp.worse.map((w) => "kötü: " + w)].join("; ") || "ölçüler eşit";
    appendText(path.join(root, "evolution", "CHANGELOG.md"), `- ${today()} · ${name} (v${pkg.version}) · ${why || "(gerekçe yazılmadı)"} · ${delta} · kabul\n`);
    writeJson(path.join(root, "bench", "baseline.json"), { ...result, version: pkg.version });
    const staged = git(["add", ...stageFiles], root);
    const committed = staged.ok ? git(["commit", "-qm", `evrim: ${name} kabul (v${pkg.version})`], root) : staged;
    if (!committed.ok) {
        const rolled = git(["reset", "--hard", preMerge], root);
        throw new Error(`kabul commit'i başarısız (v${pkg.version})${rolled.ok ? "; main merge öncesine geri alındı" : "; geri alma da başarısız: " + rolled.text.trim().split("\n").pop()}: ${committed.text.trim().split("\n").pop() || ""}`);
    }
    lines.push(`KABUL: v${pkg.version}`);

    if (push) {
        if (!git(["remote", "get-url", remote], root).ok) lines.push(`push yok: "${remote}" uzak deposu tanımlı değil`);
        else {
            const p = git(["push", remote, MAIN], root, 120000);
            lines.push(p.ok ? `push: ${remote}/${MAIN}` : `push başarısız (yerelde kabul edildi; elle: git push ${remote} ${MAIN}): ${p.text.trim().split("\n").pop()}`);
        }
    }
    return { accepted: true, version: pkg.version, lines };
}
