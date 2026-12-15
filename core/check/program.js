// Which program a check starts: the one the project declares, never "the newest file in target/" (a test
// binary or a build script was started once instead of the app; craft-anything pitfall "The newest program
// isn't the app"). Order: config check.program, then finalForm.deliverable, then the Rust build the Cargo
// manifests name (default-run, then a package using a window library, then the root package), newest of
// release/debug. A Tauri app keeps its manifest under src-tauri/ (no Cargo.toml at the project root) and
// its build output under src-tauri/target/, so both roots are looked at there. Ported from craft-anything
// crates/engine/src/outputs.rs (MIT OR Apache-2.0).
import fs from "node:fs";
import path from "node:path";
import { exists, isWindows, readJson, readText, walkFiles } from "../lib/util.js";
import crypto from "node:crypto";
import { activeScope } from "../intent/scope.js";

export const WINDOW_CRATES = ["eframe", "egui", "winit", "macroquad", "bevy", "iced", "slint", "ggez", "fltk", "gtk", "gtk4", "tauri", "sdl2", "minifb", "pixels", "glium", "raylib", "notan", "fyrox", "nannou", "druid", "xilem", "dioxus", "floem", "piston_window", "tetra", "comfy", "miniquad", "softbuffer"];

// Just enough TOML for Cargo manifests: [section], [a.b], [[bin]], key = "str" | [ "a", "b" ] | other.
export function readToml(text) {
    const root = {};
    let cur = root;
    const open = (keys, arrayTable) => {
        let t = root;
        keys.forEach((k, i) => {
            const last = i === keys.length - 1;
            if (last && arrayTable) { if (!Array.isArray(t[k])) t[k] = []; const n = {}; t[k].push(n); t = n; return; }
            if (t[k] === undefined) t[k] = {};
            t = Array.isArray(t[k]) ? t[k][t[k].length - 1] : t[k];
        });
        return t;
    };
    const keyParts = (s) => [...s.matchAll(/"([^"]*)"|'([^']*)'|([^.\s]+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    const lines = String(text).split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        let line = lines[i].replace(/\s+#.*$|^#.*$/, "").trim();
        if (!line) continue;
        let m;
        if ((m = line.match(/^\[\[(.+)\]\]$/))) { cur = open(keyParts(m[1]), true); continue; }
        if ((m = line.match(/^\[(.+)\]$/))) { cur = open(keyParts(m[1]), false); continue; }
        if (!(m = line.match(/^("[^"]+"|[\w.-]+)\s*=\s*(.*)$/))) continue;
        let value = m[2];
        if (value.startsWith("[") && !value.endsWith("]")) { while (++i < lines.length) { value += " " + lines[i].replace(/\s+#.*$/, "").trim(); if (value.trim().endsWith("]")) break; } }
        const ks = keyParts(m[1]);
        let t = cur;
        for (const k of ks.slice(0, -1)) t = t[k] ?? (t[k] = {});
        const v = value.trim();
        t[ks[ks.length - 1]] = v.startsWith('"') ? v.slice(1, v.indexOf('"', 1)) : v.startsWith("[") ? [...v.matchAll(/"([^"]*)"/g)].map((x) => x[1]) : v.startsWith("{") ? Object.fromEntries([...v.matchAll(/([\w-]+)\s*=\s*"([^"]*)"/g)].map((x) => [x[1], x[2]])) : v;
    }
    return root;
}

// The Tauri manifest directory of a project (src-tauri/Cargo.toml), or null when it has none.
export const tauriDir = (app) => { const d = path.join(app, "src-tauri"); return exists(path.join(d, "Cargo.toml")) ? d : null; };

// The program names the project's Cargo manifests declare, best first. A Tauri app has no manifest at the
// project root: its src-tauri/Cargo.toml names the binary, so that directory joins the search.
export function cargoPrograms(app) {
    const read = (dir) => { try { return readToml(readText(path.join(dir, "Cargo.toml"))); } catch (_) { return null; } };
    const root = read(app);
    const dirs = [app];
    for (const m of (root && root.workspace && Array.isArray(root.workspace.members) ? root.workspace.members : [])) {
        if (m.endsWith("/*")) {
            const parent = path.join(app, m.slice(0, -2));
            let found = [];
            try { found = fs.readdirSync(parent).map((d) => path.join(parent, d)).filter((d) => exists(path.join(d, "Cargo.toml"))).sort(); } catch (_) { /* none */ }
            dirs.push(...found);
        } else if (m !== ".") dirs.push(path.join(app, m));
    }
    const tauri = tauriDir(app);
    if (tauri && !dirs.includes(tauri)) dirs.push(tauri);
    if (!root && dirs.length < 2) return [];
    const defaultRun = [], windowed = [], rootBins = [], other = [];
    dirs.forEach((dir, i) => {
        const t = read(dir);
        const pkg = t && t.package;
        if (!pkg) return;
        let bins = Array.isArray(t.bin) ? t.bin.map((b) => b.name).filter(Boolean) : [];
        if (!bins.length && pkg.name && exists(path.join(dir, "src", "main.rs"))) bins = [pkg.name];
        if (pkg["default-run"]) defaultRun.push(pkg["default-run"]);
        const depTables = [t.dependencies, ...Object.values(t.target || {}).map((x) => x && x.dependencies)].filter(Boolean);
        if (depTables.some((d) => Object.keys(d).some((k) => WINDOW_CRATES.includes(k)))) windowed.push(...bins);
        (i === 0 ? rootBins : other).push(...bins);
    });
    return [...new Set([...defaultRun, ...windowed, ...rootBins, ...other])];
}

const isProgramFile = (p) => (isWindows ? /\.exe$/i.test(p) : !path.extname(p) || false);

// A Tauri build's .exe can carry the productName from tauri.conf.json rather than the crate name; it is a
// fallback wanted name only (the manifest's own program names come first).
function tauriProductName(app) {
    const conf = readJson(path.join(app, "src-tauri", "tauri.conf.json"), null);
    return conf && typeof conf.productName === "string" && conf.productName.trim() ? conf.productName.trim() : null;
}

// The Rust build to start in `app`, or null. Both target roots are searched: a plain Cargo app builds into
// <app>/target, a Tauri app (`npm run tauri build`) into <app>/src-tauri/target.
export function builtProgram(app) {
    const roots = [app, path.join(app, "src-tauri")].filter((d) => exists(path.join(d, "Cargo.toml")));
    if (!roots.length) return null;
    const built = [];
    for (const root of roots) {
        for (const d of ["release", "debug"]) {
            let names = [];
            try { names = fs.readdirSync(path.join(root, "target", d)); } catch (_) { continue; }
            for (const n of names) { const p = path.join(root, "target", d, n); try { if (fs.statSync(p).isFile() && isProgramFile(p)) built.push(p); } catch (_) { /* gone */ } }
        }
    }
    const newest = (list) => list.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || null;
    const stem = (p) => path.basename(p).replace(/\.exe$/i, "");
    const wanted = cargoPrograms(app);
    const product = tauriProductName(app);
    if (product && !wanted.includes(product)) wanted.push(product);
    if (!wanted.length) return newest(built);
    for (const name of wanted) { const hit = newest(built.filter((p) => stem(p) === name)); if (hit) return hit; }
    return null;
}

export function projectMode(cfg) {
    const c = cfg.check || {}, file = cfg.finalForm?.deliverable || "";
    if (c.kind && c.kind !== "auto") return ["project", "target"].includes(c.kind) ? c.kind : null;
    if (c.program) return null;
    if (c.targetCmd || /\.(vpk|apk|aab|ipa|uf2|hex|nro|3dsx)$/i.test(file)) return "target";
    if (/\.(wasm|zip|tar|gz|whl|jar|a|lib|dll|so|dylib|bin|elf|dat|json|html|pdf)$/i.test(file)) return "project";
    return null;
}

const ignored = new Set([".git", ".evrim", "node_modules", ".venv", "__pycache__", "target", "build", "dist", "out", ".cache", "coverage"]);
export const TARGET_EVIDENCE_VERSION = 2;

function hashFile(hash, { file, name }, buf) {
    const fd = fs.openSync(file, "r");
    try {
        const size = fs.fstatSync(fd).size;
        hash.update(JSON.stringify([name, size]));
        let n, total = 0;
        while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
            hash.update(buf.subarray(0, n));
            total += n;
        }
        if (total !== size) throw new Error("File changed during verification");
    } finally { fs.closeSync(fd); }
}

// Bind a passing round to source and output contents. Keep generated state out of the digest.
function evidenceInputs(cfg) {
    const mode = projectMode(cfg), file = cfg.finalForm?.deliverable;
    const h = crypto.createHash("sha256").update(JSON.stringify([mode, cfg.build, cfg.test, cfg.check, cfg.finalForm]));
    const scope = activeScope(cfg.root);
    if (scope) h.update(`\0scope:${scope.digest}`);
    const inputs = [];
    const p = file && path.resolve(cfg.root, file);
    if (p) {
        const st = fs.statSync(p);
        if (st.isFile() && st.size > 0) inputs.push({ file: p, name: file });
        else if (mode !== "target" && st.isDirectory()) {
            const files = walkFiles(p, { onlyFiles: true, skipLinks: true, skip: (_, e) => [".git", ".evrim"].includes(e.name) });
            if (!files.length) return null;
            for (const name of files.sort()) inputs.push({ file: path.join(p, name), name });
        } else return null;
    } else if (mode === "target") return null;
    // A built HTML entry point depends on the scripts, styles and images shipped alongside it.
    const webDir = p && /\.html?$/i.test(p) && (cfg.check?.kind === "web" || cfg.check?.surface === "visual") ? path.dirname(p) : null;
    const skip = (rel, entry, full) => {
        if (full === p) return true;
        if (!entry.isDirectory() || (!ignored.has(entry.name) && rel !== "docs")) return false;
        return !webDir || !["dist", "out", "build", "docs"].includes(entry.name) || (full !== webDir && !webDir.startsWith(full + path.sep));
    };
    for (const name of walkFiles(cfg.root, { onlyFiles: true, skipLinks: true, skip }).sort()) {
        inputs.push({ file: path.join(cfg.root, name), name });
    }
    return { h, inputs };
}

// Keep the synchronous completion check and the async check round byte-for-byte compatible.
function hashInputs(data) {
    if (!data) return null;
    const { h, inputs } = data;
    const buf = Buffer.allocUnsafe(256 * 1024);
    for (const input of inputs) hashFile(h, input, buf);
    return h.digest("hex");
}

export function projectEvidence(cfg) {
    try { return hashInputs(evidenceInputs(cfg)); } catch { return null; }
}

async function readSmall({ file }, buffer) {
    const fd = await fs.promises.open(file, "r");
    try {
        const { size } = await fd.stat();
        if (size >= buffer.length) return null;
        const { bytesRead } = await fd.read(buffer, 0, size + 1, 0);
        return bytesRead === size ? buffer.subarray(0, size) : null;
    } finally { await fd.close(); }
}

export async function checkEvidence(cfg) {
    try {
        const data = evidenceInputs(cfg);
        if (!data) return null;
        const { h, inputs } = data, width = 16;
        if (inputs.length < width) return hashInputs(data);
        // Bound concurrent reads to 1 MiB. Stream larger files in order using one extra buffer.
        const buffers = Array.from({ length: width }, () => Buffer.allocUnsafe(65536));
        let large;
        for (let i = 0; i < inputs.length; i += width) {
            const batch = inputs.slice(i, i + width);
            const chunks = await Promise.all(batch.map((entry, j) => readSmall(entry, buffers[j])));
            for (const [j, bytes] of chunks.entries()) {
                if (bytes === null) hashFile(h, batch[j], large ??= Buffer.allocUnsafe(256 * 1024));
                else h.update(JSON.stringify([batch[j].name, bytes.length])).update(bytes);
            }
        }
        return h.digest("hex");
    } catch { return null; }
}

export function programFor(cfg) {
    if (projectMode(cfg)) return null;
    const c = cfg.check || {};
    if (Array.isArray(c.program) && c.program.length) return { program: path.resolve(cfg.root, c.program[0]), args: c.program.slice(1), why: "check.program" };
    const deliverable = cfg.finalForm && cfg.finalForm.deliverable;
    if (c.kind === "web" || /\.(vpk|apk|aab|ipa|uf2|hex|nro|3dsx)$/i.test(deliverable || "")) return null;
    if (deliverable && exists(path.resolve(cfg.root, deliverable))) return { program: path.resolve(cfg.root, deliverable), args: [], why: "finalForm.deliverable" };
    const rust = builtProgram(cfg.root);
    if (rust) {
        const td = tauriDir(cfg.root);
        return { program: rust, args: [], why: td && rust.startsWith(td + path.sep) ? "src-tauri/Cargo.toml" : "Cargo.toml" };
    }
    return null;
}
