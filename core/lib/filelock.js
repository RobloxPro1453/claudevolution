// A lock across processes for one read-modify-write of a shared file (the lanes' blackboard, lane records).
// An atomic rename protects a file from being cut, not two processes from each reading the old version and
// the second write undoing the first (craft-anything pitfall "Atomic replacements still lost concurrent
// investigation updates"; OMK durable-file-lock-*.ts, MIT). The lock is a directory next to the file
// (mkdir is atomic everywhere) with an owner record { pid, host, token }; a lock whose owner process is gone
// on this host is stale and taken over; waiting is bounded, never forever; release checks the token.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { pidAlive, sleepSync } from "./util.js";

export class LockBusyError extends Error { constructor(file) { super(`another process holds the lock on ${path.basename(file)}`); this.name = "LockBusyError"; } }

const lockDir = (file) => `${file}.lock`;
function readOwner(dir) { try { return JSON.parse(fs.readFileSync(path.join(dir, "owner.json"), "utf8")); } catch (_) { return null; } }

export function acquire(file, { timeoutMs = 30000, alive = pidAlive } = {}) {
    const dir = lockDir(file), token = crypto.randomBytes(8).toString("hex");
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    const owner = { pid: process.pid, host: os.hostname(), token, at: new Date().toISOString() };
    const start = Date.now();
    let wait = 5, checkedStale = 0, deadStreak = 0;
    for (;;) {
        // Build the owner record in a private temp dir, then rename it into place: a lock directory never
        // exists without its owner.json, so a slow writer cannot be mistaken for a dead, stale lock.
        const tmp = `${dir}.${token}.tmp`;
        try {
            fs.rmSync(tmp, { recursive: true, force: true });
            fs.mkdirSync(tmp);
            fs.writeFileSync(path.join(tmp, "owner.json"), JSON.stringify(owner));
            fs.renameSync(tmp, dir);
            return { file, dir, token };
        } catch (e) {
            try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* gone */ }
            // Windows reports an existing directory as EPERM/EACCES; POSIX as EEXIST/ENOTEMPTY.
            if (!["EEXIST", "ENOTEMPTY", "EPERM", "EACCES"].includes(e.code)) throw e;
        }
        // Held: is its owner gone? (checked now and then: pidAlive is a process listing on Windows.
        // The check itself spawns a process, so keep it rare — several waiters polling tasklist at
        // once starve the very holders they are waiting for and can push them past timeoutMs.)
        if (Date.now() - checkedStale > 2000) {
            checkedStale = Date.now();
            const owner = readOwner(dir);
            const orphan = owner ? owner.host === os.hostname() && !alive(owner.pid) : (() => { try { return Date.now() - fs.statSync(dir).mtimeMs > 5000; } catch (_) { return true; } })();
            // One dead reading can be a lying process listing under load; require two in a row
            // (checks are 2s apart) before stealing a lock from a supposedly dead owner.
            deadStreak = orphan ? deadStreak + 1 : 0;
            if (orphan && deadStreak >= 2) {
                deadStreak = 0;
                // Claim the stale directory with one atomic rename: exactly one waiter wins it,
                // then verify the claimed owner is still the dead one we decided on before deleting.
                const trash = `${dir}.stale.${token}`;
                try {
                    fs.renameSync(dir, trash);
                    const claimed = readOwner(trash);
                    const stillDead = claimed ? (owner && claimed.token === owner.token && !alive(claimed.pid)) : !owner;
                    if (stillDead) { try { fs.rmSync(trash, { recursive: true, force: true }); } catch (_) { /* gone */ } }
                    else { try { fs.renameSync(trash, dir); } catch (_) { try { fs.rmSync(trash, { recursive: true, force: true }); } catch (_) { /* occupied again */ } } }
                } catch (_) { /* someone else took it */ }
                continue;
            }
        }
        if (Date.now() - start > timeoutMs) throw new LockBusyError(file);
        sleepSync(wait);
        wait = Math.min(100, wait * 2);
    }
}

export function release(lock) {
    if (!lock) return;
    // Claim the lock directory with one atomic rename, then verify ownership of what we claimed.
    // A recursive delete of the live path can eat a NEW holder's lock if we are preempted between
    // the token check and the delete; a rename has no such window — whatever we renamed, its
    // token decides whether it is deleted or put back.
    const trash = `${lock.dir}.rel.${lock.token}.${process.pid}`;
    // Windows readers (a waiter's owner check, AV scanning a just-written owner.json) can make a
    // single rename fail with a sharing violation; retry briefly instead of abandoning the lock.
    let claimed = false;
    for (let i = 0; i < 100 && !claimed; i++) {
        try { fs.renameSync(lock.dir, trash); claimed = true; } catch (_) { sleepSync(10); }
    }
    if (!claimed) return; // gone or already taken over
    const owner = readOwner(trash);
    if (owner && owner.token === lock.token) {
        try { fs.rmSync(trash, { recursive: true, force: true }); } catch (_) { /* gone */ }
        return;
    }
    try { fs.renameSync(trash, lock.dir); } catch (_) { try { fs.rmSync(trash, { recursive: true, force: true }); } catch (_) { /* occupied again */ } }
}

// Runs fn while holding the lock on `file` (fn reads and writes the file itself).
export function withFileLock(file, fn, opts = {}) {
    const lock = acquire(file, opts);
    try { return fn(); } finally { release(lock); }
}
