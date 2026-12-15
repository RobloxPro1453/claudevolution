import fs from "node:fs";
import path from "node:path";
import { readJson } from "../lib/util.js";
import { PKG_ROOT } from "../lib/config.js";

export const EXPECT_DIR = path.join(PKG_ROOT, "templates", "expectations");

export function kinds() {
    let files = [];
    try { files = fs.readdirSync(EXPECT_DIR).filter((f) => f.endsWith(".json")).sort(); } catch (_) { /* none */ }
    return files.map((f) => readJson(path.join(EXPECT_DIR, f), null)).filter(Boolean);
}

// The catalogue can name the same behavior differently (no-data-loss -> save).
const lower = value => String(value).toLocaleLowerCase("tr");
export function selfTestClaims(results, { legacy = false } = {}) {
    const claims = new Map();
    for (const r of Array.isArray(results) ? results : []) {
        if (!Array.isArray(r?.claims) || (r.id !== "self-test" && !(legacy && r.id === undefined))) continue;
        for (const c of r.claims) {
            const match = String(c?.title || "").match(/^self-test:\s*(.+)$/i);
            if (!match) continue;
            const id = lower(match[1].trim());
            claims.set(id, claims.has(id) || typeof c.passed !== "boolean" ? null : c);
        }
    }
    if (claims.size) {
        for (const k of kinds()) for (const e of k.expectations || []) {
            const id = lower(e.id);
            if (e.step && !claims.has(id)) claims.set(id, claims.get(lower(e.step)));
        }
    }
    return id => claims.get(lower(id));
}
