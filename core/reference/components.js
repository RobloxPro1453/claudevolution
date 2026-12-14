import fs from "node:fs";
import path from "node:path";
import { fold } from "../skills/registry.js";
import { detectLicense } from "./license.js";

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

export function componentsFor(root, task) {
    const text = fold(task), route = capabilities.find(([match]) => match.test(text));
    if (!route) return [];
    const [, purpose, names] = route;
    const pkg = manifest(root), deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
    if (!pkg && (fs.existsSync(path.join(root, "Cargo.toml")) || fs.existsSync(path.join(root, "pyproject.toml")) || fs.existsSync(path.join(root, "go.mod")))) return [];
    const ordered = [...names].sort((a, b) => Number(!!deps[b]) - Number(!!deps[a]));
    return ordered.slice(0, 2).map(name => {
        const dir = path.join(root, "node_modules", name), installed = deps[name] && manifest(dir);
        const info = { name, purpose, declared: deps[name] || null, version: null, license: null, mode: "unverified" };
        if (installed?.name !== name || typeof installed.version !== "string") return info;
        const lic = detectLicense(dir);
        const ambiguous = /\b(?:AND|WITH)\b|\+\s+\w/i.test(installed.license || "") || (lic.ids.length > 1 && !/\bOR\b/.test(installed.license || ""));
        return { ...info, version: installed.version, license: installed.license || lic.ids.join(" / ") || null, mode: ambiguous ? "unverified" : lic.mode };
    });
}
