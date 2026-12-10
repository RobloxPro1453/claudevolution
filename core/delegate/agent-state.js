// Per-task state persistence under the file lock (MOTOR v2 A7, split from agent.js for the
// 1000-line brake). Re-exported from agent.js (loadState/saveState/updateState); behavior identical.
import path from "node:path";
import { readJson, writeJson } from "../lib/util.js";
import { LockBusyError, withFileLock } from "../lib/filelock.js";
import { stateDirOf } from "./ledger.js";

const stateDir = stateDirOf;
const stateFileOf = (cfg, task) => path.join(stateDir(cfg), task + ".json");
export const loadState = (cfg, task) => readJson(stateFileOf(cfg, task), { task, runs: [], cost: 0 });

// Task-state read-modify-write (plan B7): foreground and a lane can finish the SAME task at overlapping
// times. A snapshot loaded before the long model loop and blindly saved afterwards lets the second
// writer undo the first (lost runs/cost, stale status), even though writeJson itself is atomic.
// So mutations re-read the file INSIDE the filelock keyed by that task's own state file
// (`<task>.json.lock`, see core/lib/filelock.js): writers on the same task serialize, writers on
// different tasks use different files and never block each other. filelock.acquire already waits a
// bounded time (30 s here; stale-owner takeover included) and then throws LockBusyError; we let it
// propagate with task context instead of writing unlocked or dropping the update silently — a loud
// failure beats lost state. Prefer updateState over saveState whenever the caller mutated a snapshot
// it loaded earlier: saveState is a full-object write and takes the same lock, but a stale snapshot
// would still re-impose its old runs/cost over a concurrent writer who saved in between.
const STATE_LOCK_TIMEOUT_MS = 30000;
export function updateState(cfg, task, mutate, opts = {}) {
    if (!task) throw new Error("updateState: task is required");
    if (typeof mutate !== "function") throw new Error("updateState: mutate must be a function");
    const file = stateFileOf(cfg, task);
    try {
        return withFileLock(file, () => {
            const fresh = loadState(cfg, task);
            fresh.task = task;
            if (!Array.isArray(fresh.runs)) fresh.runs = [];
            if (typeof fresh.cost !== "number" || !Number.isFinite(fresh.cost)) fresh.cost = 0;
            const next = mutate(fresh) || fresh;
            next.task = task;
            if (!Array.isArray(next.runs)) next.runs = [];
            writeJson(file, next);
            return next;
        }, { timeoutMs: opts.timeoutMs ?? STATE_LOCK_TIMEOUT_MS });
    } catch (e) {
        if (e instanceof LockBusyError) e.message = `could not save state for task ${task} (${path.basename(file)}): ${e.message}; refusing to overwrite state without the lock`;
        throw e;
    }
}
export function saveState(cfg, state, opts = {}) {
    if (!state || !state.task) throw new Error("saveState: state.task is required");
    return updateState(cfg, state.task, () => state, opts);
}
