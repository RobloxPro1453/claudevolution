import fs from "node:fs";
import path from "node:path";
import { fold } from "../skills/registry.js";
import { detectLicense } from "./license.js";
import { readText } from "../lib/util.js";
import { targetFor } from "../intent/target.js";

// Match capabilities, then prefer components already declared by the application.
const capabilities = [
    [/\b(?:markdown|md (?:viewer|oku|goruntule))/, "Markdown ayrıştırma", ["markdown-it", "marked", "react-markdown", "remark-parse"]],
    [/\b(?:obsidian|graph view|grafik gorun|dugum|force graph)/, "Düğüm yerleşimi ve gezinme", ["d3-force", "d3-zoom", "cytoscape", "d3", "sigma"]],
    [/\b(?:foto|resim goruntule|image viewer|photo viewer)/, "Görüntü gezinme ve zoom", ["photoswipe", "viewerjs", "react-photo-view"]],
    [/\b(?:veresiye|sqlite|cari hesap)/, "Yerel kayıt", ["better-sqlite3", "sqlite3", "@tauri-apps/plugin-sql"]]
];

function manifest(dir) {
    try { return JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")); } catch { return null; }
}

// Keep native dependencies as leads. A version constraint does not prove installation or licence.
function localCandidates(root, text) {
    const words = new Set(text.split(/[^a-z0-9_.+-]+/)), candidates = [];
    const add = (name, declared, ecosystem) => {
        if (name.length < 2 || !words.has(fold(name))) return;
        candidates.push({ name, declared, ecosystem, purpose: "Projede tanımlı bileşen", version: null, license: null, mode: "unverified" });
    };
    const lines = file => readText(path.join(root, file), "").split(/\r?\n/);
    let deps = false;
    for (const line of lines("Cargo.toml")) {
        if (/^\s*\[/.test(line)) deps = /^\s*\[(?:workspace\.)?(?:(?:dev|build)-)?dependencies\]/.test(line);
        const m = deps && line.match(/^\s*([\w-]+)\s*=\s*([^#]+)/);
        if (m) add(m[1], m[2].trim(), "Cargo");
    }
    for (const line of lines("requirements.txt")) {
        const m = line.match(/^\s*([\w.-]+)(?:\[[^\]]+\])?\s*([<>=!~0-9.,*]*)(?:\s|$|;)/);
        if (m) add(m[1], m[2] || "*", "Python");
    }
    for (const line of lines("CMakeLists.txt")) {
        const m = line.match(/^\s*find_package\s*\(\s*([\w.+-]+)/i);
        if (m) add(m[1], "find_package", "CMake");
    }
    return candidates;
}

export function componentsFor(root, task, target = targetFor(task, root)) {
    const text = fold(task), route = capabilities.find(([match]) => match.test(text));
    const local = localCandidates(root, text);
    const pkg = manifest(root), deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
    const native = ["Cargo.toml", "pyproject.toml", "go.mod", "requirements.txt", "CMakeLists.txt"].some(f => fs.existsSync(path.join(root, f)));
    const jsRoute = route && (pkg || !native) && target.check !== "target" && (target.check !== "project" || (pkg && route[2].some(n => deps[n])));
    const words = new Set(text.split(/[^a-z0-9@/_.+-]+/));
    const ordered = new Set(Object.keys(deps).filter(n => words.has(fold(n)) && /^(?:@[\w.-]+\/)?[\w-][\w.-]*$/.test(n)));
    if (jsRoute) for (const n of [...route[2]].sort((a, b) => Number(!!deps[b]) - Number(!!deps[a]))) ordered.add(n);
    return local.concat([...ordered].slice(0, 2).map(name => {
        const purpose = route?.[2].includes(name) ? route[1] : "Projede tanımlı bileşen";
        const dir = path.join(root, "node_modules", name), installed = deps[name] && manifest(dir);
        const info = { name, purpose, declared: deps[name] || null, version: null, license: null, mode: "unverified" };
        if (installed?.name !== name || typeof installed.version !== "string") return info;
        const lic = detectLicense(dir);
        const ambiguous = /\b(?:AND|WITH)\b|\+\s+\w/i.test(installed.license || "") || (lic.ids.length > 1 && !/\bOR\b/.test(installed.license || ""));
        return { ...info, version: installed.version, license: installed.license || lic.ids.join(" / ") || null, mode: ambiguous ? "unverified" : lic.mode };
    })).slice(0, 2);
}
