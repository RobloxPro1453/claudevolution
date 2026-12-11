// Stacks: which kind of desktop app to build and its starting skeleton (owner decision #3 "1-C": a light
// pure-Rust egui app by default, Rust + Tauri when the work really needs rich web content).
// templates/stacks.json is the catalogue; templates/stacks/<id>/ the skeleton, copied with {{crate}}/{{title}}
// filled in. Copying never overwrites a file that is already there.
import fs from "node:fs";
import path from "node:path";
import { exists, isWindows, readJson, readText, walkFiles, writeJson, writeText } from "../lib/util.js";
import { CONFIG_REL, PKG_ROOT } from "../lib/config.js";

export const STACKS_FILE = path.join(PKG_ROOT, "templates", "stacks.json");
export const STACKS_DIR = path.join(PKG_ROOT, "templates", "stacks");
export const catalogue = () => readJson(STACKS_FILE, { stacks: [] }).stacks;

// The stack for a request, with the reason in plain words. Words that need a browser engine (web pages
// inside the app, HTML/CSS editing, embedded web content) pick Tauri; everything else egui. The owner's
// explicit word always wins ("tauri ile", "egui ile"): a default is never an order (craft-anything pitfall).
export function suggest(request) {
    const t = String(request || "").toLocaleLowerCase("tr");
    const list = catalogue();
    const named = list.find((s) => new RegExp(`\\b${s.id.split("-").pop()}\\b`).test(t));
    if (named) return { stack: named.id, why: `sahibi "${named.id.split("-").pop()}" dedi (söz varsayılandan üstündür)` };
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
