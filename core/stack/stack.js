// Stacks: which kind of desktop app to build and its starting skeleton (owner decision #3 "1-C": a light
// pure-Rust egui app by default, Rust + Tauri when the work really needs rich web content).
// templates/stacks.json is the catalogue; templates/stacks/<id>/ the skeleton, copied with {{crate}}/{{title}}
// filled in. Copying never overwrites a file that is already there.
import fs from "node:fs";
import path from "node:path";
import { exists, isWindows, readJson, readText, walkFiles, writeJson, writeText } from "../lib/util.js";
import { CONFIG_REL, PKG_ROOT, packageCommands } from "../lib/config.js";
import { targetFor } from "../intent/target.js";

export const STACKS_FILE = path.join(PKG_ROOT, "templates", "stacks.json");
export const STACKS_DIR = path.join(PKG_ROOT, "templates", "stacks");
export const catalogue = () => readJson(STACKS_FILE, { stacks: [] }).stacks;

function existingStack(root) {
    if (!root) return null;
    if (exists(path.join(root, "CMakeLists.txt"))) return ["cmake", "CMakeLists.txt"];
    let pkg;
    try { pkg = JSON.parse(readText(path.join(root, "package.json"))); } catch { /* optional */ }
    const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
    const cargo = readText(path.join(root, "Cargo.toml"), "");
    if (exists(path.join(root, "src-tauri/tauri.conf.json")) || /^\s*tauri\s*=/m.test(cargo)) return ["rust-tauri", "Tauri"];
    if (deps.electron) return ["electron", "package.json / Electron"];
    if (deps["@tauri-apps/api"]) return ["rust-tauri", "package.json / Tauri"];
    if (/^\s*(?:eframe|egui)\s*=/m.test(cargo)) return ["rust-egui", "Cargo.toml / egui"];
    for (const name of ["next", "nuxt", "@angular/core", "svelte", "vue", "react", "vite"]) {
        if (deps[name]) return [name, `package.json / ${name}`];
    }
    if (exists(path.join(root, "pyproject.toml"))) return ["python", "pyproject.toml"];
    if (exists(path.join(root, "go.mod"))) return ["go", "go.mod"];
    if (cargo) return ["rust", "Cargo.toml"];
    const entry = pkg?.main || pkg?.scripts?.start || pkg?.scripts?.dev;
    const { test } = packageCommands(pkg);
    const runner = test && /^\s*(node(?:\.exe)?|mocha|jest|vitest|ava|tap)(?:\s|$)/i.exec(pkg.scripts.test)?.[1].toLowerCase();
    if (entry || (runner && (/^node/.test(runner) || deps[runner]))) {
        const range = pkg.engines?.node;
        const nodeRange = typeof range === "string" && /^[0-9vXx*<>=~^|. -]{1,100}$/.test(range) ? range.trim() : null;
        return ["node", entry ? "package.json" : "package.json / scripts.test", { test, nodeRange }];
    }
    return null;
}

// Recommendations for existing projects need not have a bundled scaffold.
export function suggest(request, root, target = targetFor(request, root)) {
    const t = String(request || "").toLocaleLowerCase("tr");
    const list = catalogue();
    const existing = existingStack(root);
    const mentions = [...t.matchAll(/\b(?:tauri|egui|electron|react|vue|svelte|python|rust|golang|node\.js|typescript|kotlin|swift|zig|java|vitasdk|cmake)\b(?!\s+(?:istemiyorum|olmasın|kullanma|gibi|yerine))/g)];
    const explicit = mentions.find(m => /(?:use|using|to|with)\s+$/.test(t.slice(0, m.index)) || /^(?:\s+(?:ile|kullan|olsun)|['’]?[ey]+a?\s+geç)/.test(t.slice(m.index + m[0].length)));
    const named = (explicit || (!existing && mentions[0]))?.[0];
    if (named) {
        const stack = list.find(s => s.id.endsWith(`-${named}`))?.id || named;
        return { stack, why: `İstekte ${named} belirtildi.` };
    }
    if (target.platform === "PS Vita") return { stack: "vitasdk", why: "PS Vita için projenin port araçlarını ve VitaSDK uyumunu incele. Paketi ve cihazdaki çalışmayı ayrı doğrula." };
    if (existing) {
        const [stack, source, commands] = existing;
        const steps = [`${source} mevcut.`];
        if (commands?.nodeRange) steps.push(`Bildirilen Node aralığı ${commands.nodeRange}.`);
        if (commands?.test) steps.push(`Değişiklikten önce ${commands.test.join(" ")} ile mevcut sürümü sına.`);
        else steps.push("Önce projenin kendi bileşenlerini ve derleme komutlarını kullan.");
        if (target.type === "library") steps.push("Teslim paketini ayrı bir tüketicide örnek girdi ve sınır değeriyle dene.");
        return { stack, existing: true, ...commands, why: steps.join(" ") };
    }
    if (target.check !== "window") return { stack: "open", why: "Hedefin araç zinciri, mevcut kaynaklar ve örnek çıktıyla uyumlu teknolojiyi seç." };
    const tauri = list.find((s) => s.id === "rust-tauri");
    const hit = tauri && (tauri.signals || []).find((w) => t.includes(w));
    if (hit) return { stack: "rust-tauri", why: `"${hit}" zengin web içeriği ya da görsel ağırlıklı arayüz istiyor: Rust + Tauri (Windows'un WebView2'si; yoksa tek onayla kurulur). Öneri başlangıçtır; Electron gibi tam-web yığınları da serbesttir (K40: kalıp yok, kalite var; K42: hazır bileşen/projeyi araştır, lisansı uygunsa al/fork'la)` };
    return { stack: "rust-egui", why: "varsayılan: saf Rust + egui (kurulumsuz taşınabilir exe, hızlı açılış; çok panelli düzen karşılanır). Hazır bileşen araştırması her yığında geçerlidir (K42: kalite için hazırcı ol)" };
}

export const crateName = (name) => String(name || "app").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/^(\d)/, "app-$1") || "app";

// Copies the skeleton of `stack` into `dest`; returns { created, kept, crate, filled }. Existing files are
// never replaced. Afterwards the catalogue's build/test/deliverable/check fields are written into an existing
// .evrim/config.json — only where they are empty (the owner's values stay; same pattern as intent --apply).
export function scaffold(stack, dest, { name = path.basename(dest), title = name } = {}) {
    const src = path.join(STACKS_DIR, stack);
    if (!exists(src)) throw new Error(`şablon yok: ${stack} (var olanlar: ${catalogue().filter((s) => s.template).map((s) => s.id).join(", ")})`);
    const vars = { crate: crateName(name).replace(/-/g, "_"), title: String(title) };
    const created = [], kept = [];
    for (const rel of walkFiles(src)) {
        const to = path.join(dest, rel);
        if (exists(to)) { kept.push(rel); continue; }
        // Binary files (icons, fonts) are copied byte for byte: a UTF-8 read/write round trip corrupts them.
        const from = path.join(src, rel);
        const buf = fs.readFileSync(from);
        if (buf.includes(0)) {
            fs.mkdirSync(path.dirname(to), { recursive: true });
            fs.copyFileSync(from, to);
        } else {
            writeText(to, buf.toString("utf8").replace(/\{\{(crate|title)\}\}/g, (_, k) => vars[k]));
        }
        created.push(rel);
    }
    const filled = [];
    const cfgFile = path.join(dest, CONFIG_REL), own = readJson(cfgFile, null);
    const entry = catalogue().find((s) => s.id === stack);
    if (own && typeof own === "object" && !Array.isArray(own) && entry) {
        if (entry.build && !(own.build || []).length) { own.build = [...entry.build]; filled.push("build"); }
        if (entry.test && !(own.test || []).length) { own.test = [...entry.test]; filled.push("test"); }
        if (entry.deliverable) {
            own.finalForm = own.finalForm && typeof own.finalForm === "object" && !Array.isArray(own.finalForm) ? own.finalForm : {};
            if (!own.finalForm.deliverable) {
                let deliverable = entry.deliverable.replace(/\{\{crate\}\}/g, vars.crate);
                if (!isWindows) deliverable = deliverable.replace(/\.exe$/i, "");
                own.finalForm.deliverable = deliverable;
                filled.push("finalForm.deliverable");
            }
        }
        if (entry.checks) {
            own.check = own.check && typeof own.check === "object" && !Array.isArray(own.check) ? own.check : {};
            // "auto" is the template default, not a choice: the stack's own kind replaces it.
            if (entry.checks.kind && (!own.check.kind || own.check.kind === "auto")) { own.check.kind = entry.checks.kind; filled.push("check.kind"); }
            const steps = entry.checks.selfTest || [];
            if (steps.length && own.check.selfTest !== true) {
                own.check.selfTest = own.check.selfTest && typeof own.check.selfTest === "object" && !Array.isArray(own.check.selfTest) ? own.check.selfTest : {};
                if (!(own.check.selfTest.steps || []).length) { own.check.selfTest.steps = [...steps]; filled.push("check.selfTest.steps"); }
            }
        }
        if (filled.length) writeJson(cfgFile, own);
    }
    return { created, kept, crate: vars.crate, filled };
}
