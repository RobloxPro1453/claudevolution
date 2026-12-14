// cv init [--name X] [--lang tr|en] [--dir PATH] [--no-doctor] [--platform claude|codex|agent|opencode|all]
// Copies the project skeleton. Never overwrites: a differing existing file gets a ".new" beside it.
// Running it twice changes nothing (idempotent).
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { exists, git, isWindows, readJson, readText, slash, today, walkFiles, writeJson, writeText } from "../lib/util.js";
import { CONFIG_REL, PKG_ROOT, TEMPLATE_DIR, VERSION, defaults, detect } from "../lib/config.js";
import { writeProject } from "../evolve/merge.js";
import { planSettings } from "../lib/hooks.js";
import { targetFor } from "../intent/target.js";

// Line endings and the fill-in date do not make a file "different" (a second init on another day stays a no-op).
const norm = (s) => s.replace(/\r\n/g, "\n").replace(/\d{4}-\d{2}-\d{2}/g, "<tarih>");
const sameText = (a, b) => norm(a) === norm(b);

// Every intermediate init message (notes + run() console lines) comes from this table: --lang en
// shows no Turkish here, and the tr entries are the historic texts verbatim (Turkish output unchanged).
const MSG = {
    tr: {
        noCommand: "<komut tanımlı değil: .evrim/config.json içinde doldurun>",
        detected: (notes, build, test) => `algılanan: ${notes}; derleme: ${build}; test: ${test}`,
        detectedNone: "tanıdık bir proje dosyası yok",
        hookAdded: (rel) => `${rel}: kota bekçisi kancası eklendi (sizin ayarlarınız korundu)`,
        gitignoreAdded: (added) => ".gitignore'a eklendi: " + added,
        notOwnRepo: "burası henüz kendi git deposu değil: `git init` çalıştırın (otonomi ve şeritler git ister)",
        universal: (pkg, machine) => `evrensel dersler: paketten ${pkg}, bu makineden ${machine} (.evrim/evrensel.md)`,
        counts: (created, same, kept) => `  yeni dosya: ${created}   aynı kalan: ${same}   dokunulmayan (sizinki farklı): ${kept}`,
        beside: (f) => `  yanına bırakıldı: ${f}`,
        newCopiesExist: "  (farklı dosyaların .new kopyaları zaten duruyor)",
        note: (n) => "  not: " + n,
        commitMessage: "claudevolution kuruldu (cv init)",
        committed: "  commit: claudevolution kuruldu",
        commitFailed: "  not: ilk commit atılamadı (git kullanıcı adı/e-postası tanımlı mı?); dosyalar hazır, commit'i Claude atar",
        machineSkill: (platform, status, file) => `  makine becerisi (${platform}) ${status}: ${file}`,
        machineSkillFailed: (m) => "  not: makine becerisi yazılamadı (cv setup): " + m,
        ready: "\n✓ Her şey hazır! Bu terminali kapatabilirsiniz. Şimdi Claude, Codex, Antigravity veya OpenCode uygulamasında bu klasörü açın ve \"merhaba\" yazın; gerisini sistem sorar.",
        skillStatus: { "aynı": "aynı", "yeni": "yeni", "güncellendi": "güncellendi" },
    },
    en: {
        noCommand: "<no command configured: fill it in .evrim/config.json>",
        detected: (notes, build, test) => `detected: ${notes}; build: ${build}; test: ${test}`,
        detectedNone: "no familiar project file found",
        hookAdded: (rel) => `${rel}: quota guard hook added (your settings were preserved)`,
        gitignoreAdded: (added) => "added to .gitignore: " + added,
        notOwnRepo: "this is not yet its own git repository: run `git init` (autonomy and lanes need git)",
        universal: (pkg, machine) => `universal lessons: ${pkg} from the package, ${machine} from this machine (.evrim/evrensel.md)`,
        counts: (created, same, kept) => `  new files: ${created}   unchanged: ${same}   kept (yours differs): ${kept}`,
        beside: (f) => `  placed beside it: ${f}`,
        newCopiesExist: "  (.new copies of the differing files are already there)",
        note: (n) => "  note: " + n,
        commitMessage: "claudevolution installed (cv init)",
        committed: "  commit: claudevolution installed",
        commitFailed: "  note: first commit could not be made (is your git user name/email set?); the files are ready, Claude will commit them",
        machineSkill: (platform, status, file) => `  machine skill (${platform}) ${status}: ${file}`,
        machineSkillFailed: (m) => "  note: machine skill could not be written (cv setup): " + m,
        ready: "\nNext: open this folder in the Claude, Codex, Antigravity, or OpenCode app and write \"hello\"; the system asks the rest.",
        skillStatus: { "aynı": "unchanged", "yeni": "new", "güncellendi": "updated" },
    },
};
const msgFor = (lang) => MSG[lang === "en" ? "en" : "tr"];
const showCmd = (c, lang = "tr") => (c ? c.join(" ") : msgFor(lang).noCommand);

// Write dest unless it exists. Existing and identical: nothing. Existing and different: dest.new (unless noNew).
export function place(dest, content, report, rel, { noNew = false } = {}) {
    if (!exists(dest)) { writeText(dest, content); report.created.push(rel); return; }
    if (sameText(readText(dest), content)) { report.same.push(rel); return; }
    if (noNew) { report.kept.push(rel); return; }
    const side = dest + ".new";
    if (exists(side) && sameText(readText(side), content)) { report.kept.push(rel); return; }
    writeText(side, content);
    report.kept.push(rel);
    report.newFiles.push(rel + ".new");
}

export const stampSkill = (text) => text.replace(/\s*$/, "") + `\n\n<!-- claudevolution ${VERSION} -->\n`;
export function skillSources(lang) {
    const out = {};
    // Built-in design library (skills/library): single-language skills from permissive sources, installed in
    // every project so UI work starts from real design guidance (benchmark 2026-11-21: the model's own taste
    // alone gave a poor first screen). Language skills below win on a name clash.
    const lib = path.join(PKG_ROOT, "skills", "library");
    if (exists(lib)) for (const name of fs.readdirSync(lib)) { const f = path.join(lib, name, "SKILL.md"); if (exists(f)) out[name] = f; }
    for (const l of ["tr", lang]) { // tr is the complete set; the chosen language overrides where it exists
        const dir = path.join(PKG_ROOT, "skills", l);
        if (!exists(dir)) continue;
        for (const name of fs.readdirSync(dir)) {
            const f = path.join(dir, name, "SKILL.md");
            if (exists(f)) out[name] = f;
        }
    }
    return out;
}

// Project documents in the chosen language (Q12-B): templates/project is the complete Turkish set; the
// English overlay templates/project-en replaces a file where it has one. File names stay the same (code and
// skills read them by name), only the text changes.
export const TEMPLATE_EN_DIR = path.join(PKG_ROOT, "templates", "project-en");
export function templateFile(rel, lang = "tr") {
    const en = path.join(TEMPLATE_EN_DIR, rel);
    return lang === "en" && exists(en) ? en : path.join(TEMPLATE_DIR, rel);
}

// V3 (K41 diet): skill copies go to the platforms the project actually runs on. Names map to native
// skill dirs; "all" is the historic behaviour (direct init() callers and unknown environments).
export const SKILL_PLATFORMS = Object.freeze({ claude: ".claude/skills", codex: ".codex/skills", agent: ".agent/skills", opencode: ".opencode/skills" });
export function skillDirsFor(platforms) {
    if (!platforms) return Object.values(SKILL_PLATFORMS);
    const list = (Array.isArray(platforms) ? platforms : String(platforms).split(",")).map((s) => String(s).trim().toLowerCase()).filter(Boolean);
    if (!list.length || list.includes("all")) return Object.values(SKILL_PLATFORMS);
    const dirs = [];
    for (const p of list) {
        if (SKILL_PLATFORMS[p]) { if (!dirs.includes(SKILL_PLATFORMS[p])) dirs.push(SKILL_PLATFORMS[p]); }
        else if (Object.values(SKILL_PLATFORMS).includes(p)) { if (!dirs.includes(p)) dirs.push(p); }
        else throw new Error(`bilinmeyen platform: ${p} (claude|codex|agent|opencode|all)`);
    }
    return dirs.length ? dirs : Object.values(SKILL_PLATFORMS);
}
export function platformNamesFor(dirs) {
    return (dirs || []).map((d) => Object.keys(SKILL_PLATFORMS).find((k) => SKILL_PLATFORMS[k] === d)).filter(Boolean);
}
// Auto-detect from the harness environment, else from skill dirs already in the project, else null (= all).
export function detectPlatforms(root, env = process.env) {
    if (env.CV_PLATFORM_DETECT === "off") return null;
    const ai = String(env.AI_AGENT || "").toLowerCase();
    if (env.OPENCODE || ai === "opencode") return ["opencode"];
    if (env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT || ai === "claude-code" || ai === "claude") return ["claude"];
    if (env.CODEX_HOME || env.CODEX_SANDBOX || ai === "codex") return ["codex"];
    const present = Object.keys(SKILL_PLATFORMS).filter((k) => exists(path.join(root, SKILL_PLATFORMS[k])));
    return present.length ? present : null;
}

export function loopWorkflowText(lang = "tr") {
    if (lang === "en") {
        return [
            "---",
            "description: Autonomous cycle workflow (Antigravity /goal, /schedule, or 'başla') — runs one claudevolution cycle and schedules the next wakeup.",
            "---",
            "",
            "# Autonomous Cycle (Antigravity — `/goal`, `/schedule`, or `başla`)",
            "",
            "1. Check `.evrim/config.json`: if `kurulum` is `\"bekliyor\"`, follow `.agent/skills/cv-init/SKILL.md` instead of starting the autonomous loop.",
            "2. Otherwise load `.agent/skills/otonom/SKILL.md` and run **one** autonomous cycle:",
            "   - If Antigravity sent a `[quota] ... (X% remaining, resets at <ISO>)` notice, pass `--five <100 - X> --five-resets <ISO>`; otherwise run `.evrim/cv cycle begin --five unknown --week unknown`.",
            "   - Follow the `KARAR` line (`GO`, `KUCUK`, `CIK`, `MESGUL`, `DUR`, `SIRA_DEGIL`, `BITTI`).",
            "   - On `DUR` or `BITTI`, cancel any active timers with `manage_task` (`list` -> `kill`) and stop cleanly without calling `schedule`.",
            "   - After work (`GO` / `KUCUK`), update `.evrim/otonom/OZET.md`, run `cv cycle end`, and commit memory files.",
            "3. When continuing unattended (`KARAR` is neither `DUR` nor `BITTI`), call Antigravity's built-in `schedule` tool (`DurationSeconds: <UYKU>`, `Prompt: \"otonom becerisini yükle ve bir çevrim yap\"`) and end the turn.",
        ].join("\n");
    }
    return [
        "---",
        "description: Gözetimsiz otonom döngü (Antigravity /goal, /schedule veya 'başla') — tek çevrim çalıştırır ve bitince sonraki uyanışı kurar.",
        "---",
        "",
        "# Otonom Çevrim (Antigravity — `/goal`, `/schedule` veya `başla`)",
        "",
        "1. `.evrim/config.json` dosyasını kontrol et: `kurulum` alanı `\"bekliyor\"` ise döngüyü başlatma; `.agent/skills/cv-init/SKILL.md` becerisiyle keşif görüşmesini yap.",
        "2. Kurulum tamamsa `.agent/skills/otonom/SKILL.md` becerisini yükle ve **tek** otonom çevrim çalıştır:",
        "   - Antigravity sistem mesajında `[quota] ... (X% remaining, resets at <ISO>)` varsa `--five <100 - X> --five-resets <ISO>` geçir; yoksa `.evrim/cv cycle begin --five unknown --week unknown` çalıştır.",
        "   - Çıktıdaki `KARAR` satırına uy (`GO`, `KUCUK`, `CIK`, `MESGUL`, `DUR`, `SIRA_DEGIL`, `BITTI`).",
        "   - `DUR` veya `BITTI` kararında `manage_task` (`list` -> `kill`) ile aktif zamanlayıcıyı kapatıp yeni `schedule` kurmadan temiz şekilde dur.",
        "   - İş bitince (`GO` / `KUCUK`) `.evrim/otonom/OZET.md` dosyasını güncelle, `cv cycle end` çalıştır ve hafıza dosyalarını commit et.",
        "3. Döngü sürecekse (`DUR` veya `BITTI` değilse) Antigravity'nin yerleşik `schedule` aracını (`DurationSeconds: <UYKU>`, `Prompt: \"otonom becerisini yükle ve bir çevrim yap\"`) çağırıp turu bitir.",
    ].join("\n");
}

export function buildConfig(root, name, lang, { adoptMode = false } = {}) {
    const d = detect(root);
    const cfg = defaults();
    cfg.project = name || d.name;
    cfg.lang = lang;
    cfg.projectMode = adoptMode ? "adopted" : "greenfield";
    cfg.baseBranch = d.baseBranch;
    cfg.build = d.build;
    cfg.test = d.test;
    if (targetFor("", root).check === "target") cfg.check.kind = "target";
    if (d.codePaths.length) cfg.codePaths = d.codePaths;
    return { cfg, detected: d };
}

// The Windows launcher runs Node (or Deno) itself. It must not `call` the package's cv.cmd: call expands
// % in the arguments a second time, so "--did %34" reached the CLI as argument 3 + "4" (journal lines broke).
export function cvCmd(pkgRoot) {
    return ["@echo off", "setlocal DisableDelayedExpansion", `set "CV_PKG=${pkgRoot}"`, 'if defined CV_HOME set "CV_PKG=%CV_HOME%"',
        // "exit /b %errorlevel%" on its OWN line after each launch (E4 probe): on the launch
        // line itself %errorlevel% expands at parse time (before node runs) and "& exit /b"
        // drops node's code entirely (probed: exit 7 became 0, separate line kept 7).
        // Mid-run self-rewrite (cv update) is safe: writeShims only rewrites when the content
        // changed, and a truncated rewrite still ends the batch with the code intact (probed).
        "where node >nul 2>nul", "if errorlevel 1 goto :deno", 'node "%CV_PKG%\\bin\\cv.js" %*', "exit /b %errorlevel%",
        ":deno", "where deno >nul 2>nul", "if errorlevel 1 goto :claudevrim", 'deno run -A --quiet "%CV_PKG%\\bin\\cv.js" %*', "exit /b %errorlevel%",
        // An owner with neither: the claudevrim launcher carries its own runtime.
        ":claudevrim", "claudevrim %*", "exit /b %errorlevel%", ""].join("\r\n");
}

// Machine-specific launchers (git-ignored): they know where this package lives on this machine.
export function writeShims(root) {
    const evrim = path.join(root, ".evrim");
    writeJson(path.join(evrim, "local.json"), { packageHome: PKG_ROOT, writtenBy: "cv init", note: "Makineye özgü; git'e girmez. cv init yeniden üretir." });
    const cmd = path.join(evrim, "cv.cmd");
    if (readText(cmd, "") !== cvCmd(PKG_ROOT)) writeText(cmd, cvCmd(PKG_ROOT));
    const sh = path.join(evrim, "cv");
    writeText(sh, `#!/bin/sh\nif command -v node >/dev/null 2>&1 || command -v deno >/dev/null 2>&1; then exec "\${CV_HOME:-${slash(PKG_ROOT)}}/bin/cv" "$@"; fi\nexec claudevrim "$@"\n`);
    if (!isWindows) { try { fs.chmodSync(sh, 0o755); } catch (_) { /* best effort */ } }
}

// Adds the package's .gitignore lines the project lacks (init, and cv update for lines added later).
// The package itself may sit inside the project (cloned or dropped in): it is its own repository, keep it out.
export function ignoreLines(root) {
    const ignoreFile = path.join(root, ".gitignore");
    const have = readText(ignoreFile, "");
    const inner = path.relative(root, PKG_ROOT);
    const nested = inner && !inner.startsWith("..") && !path.isAbsolute(inner) ? [`/${slash(inner)}/`] : [];
    const want = [...readText(path.join(TEMPLATE_DIR, "gitignore.add")).split(/\r?\n/), ...nested].filter((l) => l && !have.split(/\r?\n/).includes(l) && (!l.startsWith("#") || !have.includes(l)));
    if (!want.some((l) => !l.startsWith("#"))) return [];
    writeText(ignoreFile, have + (have && !have.endsWith("\n") ? "\n" : "") + want.join("\n") + "\n");
    return want.filter((l) => !l.startsWith("#"));
}

function makeSkipCheck(adoptMode, skipExisting) {
    if (typeof skipExisting === "function") return (rel) => !!skipExisting(slash(rel));
    const list = skipExisting instanceof Set ? [...skipExisting] : Array.isArray(skipExisting) ? skipExisting : null;
    if (list) {
        const files = new Set(), dirs = [];
        for (const item of list) {
            const s = slash(String(item || "")).replace(/^\/+/, "");
            if (!s) continue;
            if (s.endsWith("/")) dirs.push(s);
            else files.add(s);
        }
        return (rel) => {
            const r = slash(rel);
            return files.has(r) || dirs.some((d) => r.startsWith(d));
        };
    }
    return () => !!adoptMode && skipExisting !== false;
}

export function init(root, { name, lang = "tr", adoptMode = false, skipExisting = null, platforms = null } = {}) {
    const report = { created: [], same: [], kept: [], newFiles: [], notes: [] };
    const shouldSkipNew = makeSkipCheck(adoptMode, skipExisting);
    fs.mkdirSync(root, { recursive: true });

    // 1. Config first: placeholders in the documents come from it.
    const cfgFile = path.join(root, CONFIG_REL);
    let cfg;
    if (exists(cfgFile)) { cfg = { ...defaults(), ...readJson(cfgFile, {}) }; report.same.push(CONFIG_REL); }
    else {
        const built = buildConfig(root, name, lang, { adoptMode });
        cfg = built.cfg;
        writeJson(cfgFile, cfg);
        report.created.push(CONFIG_REL);
        report.notes.push(msgFor(lang).detected(built.detected.notes.join(", ") || msgFor(lang).detectedNone, showCmd(cfg.build, lang), showCmd(cfg.test, lang)));
    }
    const m = msgFor(cfg.lang || lang);
    // V3: an explicit platform choice (CLI --platform or auto-detect passed in) is persisted so
    // cv update does not re-add the other platforms' copies later.
    const skillDirs = skillDirsFor(platforms || cfg.skillPlatforms);
    if (platforms && JSON.stringify(cfg.skillPlatforms || null) !== JSON.stringify(platformNamesFor(skillDirs))) {
        cfg.skillPlatforms = platformNamesFor(skillDirs);
        writeJson(cfgFile, cfg);
    }
    const docs = cfg.docs || {};
    const vars = { project: cfg.project, date: today(), build: showCmd(cfg.build, cfg.lang || lang), test: showCmd(cfg.test, cfg.lang || lang), baseBranch: cfg.baseBranch, tasksDir: cfg.tasks.dir, taskPrefix: cfg.tasks.prefix,
        docsVision: docs.vision || "docs/VISION.md", docsArchitecture: docs.architecture || "docs/ARCHITECTURE.md",
        docsDevelopment: docs.development || "docs/DEVELOPMENT.md", docsKnowledge: docs.knowledge || "docs/KNOWLEDGE.md",
        docsProgress: docs.progress || "docs/PROGRESS.md", docsRoadmap: docs.roadmap || "docs/ROADMAP.md",
        docsCheckup: docs.checkup || "docs/CHECKUP.md", docsWorker: docs.worker || "docs/WORKER.md",
        docsChangelog: docs.changelog || "CHANGELOG.md", tasksRules: (cfg.tasks && cfg.tasks.rules) || "docs/tasks/README.md" };
    const fill = (text) => text.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));

    // 2. Documents and memory files.
    for (const rel of walkFiles(TEMPLATE_DIR)) {
        if (rel === CONFIG_REL || rel === "gitignore.add") continue;
        place(path.join(root, rel), fill(readText(templateFile(rel, cfg.lang || lang))), report, rel, { noNew: shouldSkipNew(rel) });
    }

    // 3. Skills: version-stamped copies on the chosen platforms only (V3/K41 diet; default = all four,
    // the historic behaviour of docs/DECISIONS.md K3). The Antigravity loop workflow belongs to the
    // `.agent` platform, so a single-platform project does not get it.
    for (const [skill, src] of Object.entries(skillSources(cfg.lang || lang))) {
        const stamped = stampSkill(readText(src));
        for (const base of skillDirs) {
            const rel = `${base}/${skill}/SKILL.md`;
            place(path.join(root, rel), stamped, report, rel, { noNew: shouldSkipNew(rel) });
        }
    }
    if (skillDirs.includes(SKILL_PLATFORMS.agent)) {
        const loopRel = ".agent/workflows/loop.md";
        place(path.join(root, loopRel), stampSkill(loopWorkflowText(cfg.lang || lang)), report, loopRel, { noNew: shouldSkipNew(loopRel) });
    }

    // 4. Version, launchers, .gitignore lines.
    const versionFile = path.join(root, ".evrim", "version");
    if (!exists(versionFile)) { writeText(versionFile, VERSION + "\n"); report.created.push(".evrim/version"); }
    writeShims(root);
    // Quota guard hooks (Claude Code): merged into the project's settings, never replacing the owner's.
    const hk = planSettings(root);
    if (hk.error) report.notes.push(hk.error);
    else if (hk.changed) {
        writeText(path.join(root, hk.rel), hk.text);
        if (hk.old === null) report.created.push(hk.rel);
        else report.notes.push(m.hookAdded(hk.rel));
    }
    const added = ignoreLines(root);
    if (added.length) report.notes.push(m.gitignoreAdded(added.join(", ")));
    if (!isOwnRepoRoot(root)) report.notes.push(m.notOwnRepo);
    // 5. Universal lessons of both layers (package + this machine), merged for this project.
    const u = writeProject(root);
    report.notes.push(m.universal(u.pkg, u.machine));
    return report;
}

// True only when root is the top folder of its own git repository.
export function isOwnRepoRoot(root) {
    if (!exists(root)) return false;
    const top = git(["rev-parse", "--show-toplevel"], root);
    if (!top.ok || !top.out) return false;
    const canon = (p) => { let r; try { r = fs.realpathSync.native(p); } catch (_) { r = path.resolve(p); } r = path.resolve(r); return isWindows ? r.toLowerCase() : r; };
    return canon(top.out) === canon(root);
}

export async function run(args) {
    const root = path.resolve(typeof args.dir === "string" ? args.dir : process.cwd());
    const lang = args.lang === "en" ? "en" : "tr";
    // A new folder becomes a git repository (autonomy, lanes and evolution need one). A folder that only sits
    // inside another repository (a project folder on a Desktop that is itself a repo) is new too: rev-parse
    // walks upwards and answered "yes", so the first commit landed in that other, outer repository.
    const fresh = !isOwnRepoRoot(root);
    if (fresh) { fs.mkdirSync(root, { recursive: true }); git(["init", "-q"], root); }
    // V3/K41 precedence (CodeRabbit #1): explicit --platform, then the saved skillPlatforms, then
    // auto-detection — re-running init in a different harness must not silently drop platforms.
    const savedPlatforms = readJson(path.join(root, CONFIG_REL), {}).skillPlatforms;
    const platforms = typeof args.platform === "string" && args.platform ? args.platform : (savedPlatforms ? null : detectPlatforms(root));
    const r = init(root, { name: typeof args.name === "string" ? args.name : undefined, lang, platforms });
    // Console language follows the project's stored language (a fresh --lang en project is en from here on).
    const saved = readJson(path.join(root, CONFIG_REL), {});
    const m = msgFor(saved.lang === "en" ? "en" : lang);
    console.log(`claudevolution ${VERSION} → ${root}`);
    console.log(m.counts(r.created.length, r.same.length, r.kept.length));
    for (const f of r.newFiles) console.log(m.beside(f));
    if (r.kept.length && !r.newFiles.length) console.log(m.newCopiesExist);
    for (const n of r.notes.filter((n) => !(fresh && n === m.notOwnRepo))) console.log(m.note(n));
    // First commit of exactly the files this command wrote (never the owner's other files).
    if (r.created.length) {
        const paths = [...new Set([...r.created, ...r.newFiles, ".gitignore"])].filter((p) => exists(path.join(root, p)));
        git(["add", "--", ...paths], root);
        const c = git(["commit", "-q", "-m", m.commitMessage, "--", ...paths], root);
        console.log(c.ok ? m.committed : m.commitFailed);
    }
    // Once per machine (idempotent): user-level skills for Claude, Codex, and Antigravity.
    if (!args["no-setup"]) {
        try {
            const { setupAll } = await import("./setup.js");
            for (const s of setupAll()) {
                if (s.status !== "aynı") console.log(m.machineSkill(s.platform, m.skillStatus[s.status] || s.status, s.file));
            }
        } catch (e) {
            console.log(m.machineSkillFailed(e.message));
        }
    }
    // A project still waiting for its discovery conversation gets no checklist here: build/test commands and
    // machine settings are decided in that conversation (cv-init runs cv doctor), not by the owner in a terminal.
    const waiting = saved.kurulum === "bekliyor";
    if (!args["no-doctor"] && !waiting) {
        console.log("");
        const doctor = await import("./doctor.js");
        await doctor.run({ _: [], dir: root, quiet: true });
    }
    console.log(m.ready);
    return 0;
}
