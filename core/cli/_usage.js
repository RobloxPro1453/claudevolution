// Single usage-error type for every command (re-exported by bin/cv.js, which maps it to
// stderr + exit 2). It lives in this leaf module — not in bin/cv.js — because bin/cv.js is the
// CLI entry with a top-level await: a cli module statically importing the entry would deadlock
// on that pending evaluation. Leaf imports nothing, so bin and cli modules can both import it.
export class UsageError extends Error {
    constructor(message) {
        super(message);
        this.name = "UsageError";
        this.usage = true;
        this.exitCode = 2;
    }
}
