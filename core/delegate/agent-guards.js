// Loop/stagnation guards + output normalization (split from agent.js for the 1000-line brake).
// Re-exported from agent.js; behavior identical.
import crypto from "node:crypto";

export function normalizeOutput(text) {
    return String(text || "")
        .replace(/\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?/g, "<time>")
        .replace(/\b\d{1,2}:\d{2}:\d{2}(?:\.\d+)?\b/g, "<time>")
        .replace(/\b\d+(?:[.,]\d+)?\s*(?:ms|µs|us|ns|s|sec|secs|seconds?|sn|saniye|dk|min|minutes?)\b/gi, "<dur>")
        .replace(/\b(pid|process|thread)(\s*[:=#]?\s*)\d+/gi, "$1$2<n>")
        .replace(/\b0x[0-9a-f]{6,}\b/gi, "<addr>")
        .replace(/(?:[A-Za-z]:)?[\\/][^\s:'"]*?[\\/](?:temp|tmp)[\\/][^\s:'")]+/gi, "<tmp>")
        .replace(/[ \t]+$/gm, "");
}
const READ_TOOLS = new Set(["read_file", "list_files", "search"]);
const isFailure = (name, result) => { const s = String(result); return s.startsWith("ERROR") || (name === "run" && /^exit [1-9]\d*/.test(s)); };

// Loop detection. Counts (1) the same tool with the same arguments failing the same way, including a build
// or test that exits non-zero (it never started with "ERROR", so it was never counted), and (2) the same
// read repeated while no file changed in between (the answer cannot be different). Returns the count and
// its kind ("fail" | "read"); a write resets the read counts.
export function loopGuard() {
    const seen = new Map();
    let clock = null;
    return (name, args, result, writeClock = 0) => {
        if (writeClock !== clock) {
            for (const k of [...seen.keys()]) if (k.startsWith("R\u0000")) seen.delete(k);
            clock = writeClock;
        }
        let key, kind;
        if (isFailure(name, result)) { kind = "fail"; key = "F\u0000" + name + "\u0000" + JSON.stringify(args) + "\u0000" + normalizeOutput(result).slice(0, 400); }
        else if (READ_TOOLS.has(name)) { kind = "read"; key = "R\u0000" + name + "\u0000" + JSON.stringify(args); }
        else return { n: 0, kind: null };
        const n = (seen.get(key) || 0) + 1;
        seen.set(key, n);
        return { n, kind };
    };
}

// Stagnation circuit breaker (consilium/stagnation.rs): SHA-1 of (command + git diff + normalized run output).
export function stagnationFingerprint(diff, output, command) {
    return crypto.createHash("sha1")
        .update(String(command || ""))
        .update("\u0000")
        .update(String(diff || ""))
        .update("\u0000")
        .update(normalizeOutput(output))
        .digest("hex");
}

export function stagnationGuard() {
    const seen = new Set();
    return (command, diff, output) => {
        const s = String(output || "");
        if (!/^exit [1-9]\d*/.test(s) && !s.startsWith("ERROR")) return { stalled: false, fingerprint: null };
        const fp = stagnationFingerprint(diff, s, command);
        const stalled = seen.has(fp);
        seen.add(fp);
        return { stalled, fingerprint: fp };
    };
}
