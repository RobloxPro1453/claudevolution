// Cycle lock: one autonomous cycle per project at a time (and, through share.js, one per machine).
// The lock file holds { session, at, note, pid, token }; a lock older than autonomy.lockStaleMinutes (90)
// is stale: its owner died (crash, limit, closed lid) and it may be taken over. Creation and takeover go
// through a hard link from a private temp file (linkSync is create-if-absent, atomic), so a lock file is
// never truncated in place and never half-written under a reader. A corrupt/half-written lock file still
// counts as held: its age comes from the file mtime, a fresh one is busy, and a stale one is taken over
// the same linkSync way (never overwritten in place). The same session from a different pid cannot take
// over a fresh lock; the same pid may re-enter. Release deletes only on a token match (when a token is
// given), a session match, or an explicit conscious force (recover / CLI --force).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { nowIso } from "../lib/util.js";

// One read of the lock file, kept whole (raw + mtime) so an acquire can verify that the file it decided
// to take over is still the exact stale file it saw. corrupt: unparseable, not an object, or a record
// without a session / a parseable `at`.
function snapshot(file) {
    let st;
    try { st = fs.statSync(file); } catch (_) { return null; }
    let raw = null, parsed = null, corrupt = false;
    try { raw = fs.readFileSync(file, "utf8"); } catch (_) { corrupt = true; }
    if (raw !== null) {
        try { parsed = JSON.parse(raw); } catch (_) { corrupt = true; }
        if (!corrupt && (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))) corrupt = true;
        if (!corrupt && (typeof parsed.session !== "string" || !parsed.session || !Number.isFinite(new Date(parsed.at).getTime()))) corrupt = true;
    }
    return { raw, parsed: parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null, corrupt, mtimeMs: st.mtimeMs };
}

function infoFrom(snap, staleMinutes, now) {
    const held = snap.parsed || {};
    // A valid record ages by its own `at`; a corrupt one has no trustworthy `at`, so it ages by mtime.
    const ageMin = !snap.corrupt
        ? (now.getTime() - new Date(held.at).getTime()) / 60000
        : (now.getTime() - snap.mtimeMs) / 60000;
    return {
        held: true,
        corrupt: snap.corrupt,
        session: typeof held.session === "string" ? held.session : null,
        at: held.at || null,
        pid: held.pid ?? null,
        token: held.token || null,
        ageMin: Math.round(ageMin * 10) / 10,
        stale: !(ageMin < staleMinutes),
        note: held.note || "",
        mtimeMs: snap.mtimeMs
    };
}

export function lockInfo(file, staleMinutes, now = new Date()) {
    const snap = snapshot(file);
    if (!snap) return { held: false };
    return infoFrom(snap, staleMinutes, now);
}

// Write `body` to a private temp next to the lock, then hard-link it into place: the link succeeds only
// if the lock file does not exist yet, so two starters (initial create or stale takeover) can never
// truncate or overwrite each other's lock.
function createViaLink(file, body, token) {
    const tmp = `${file}.${token}.tmp`;
    try { fs.rmSync(tmp, { force: true }); } catch (_) { /* gone */ }
    try {
        fs.writeFileSync(tmp, body, { flag: "wx" });
        fs.linkSync(tmp, file);
        return true;
    } catch (e) {
        if (["EEXIST", "ENOTEMPTY", "EPERM", "EACCES"].includes(e.code)) return false;
        throw e;
    } finally {
        try { fs.unlinkSync(tmp); } catch (_) { /* already linked away or gone */ }
    }
}

// Atomically replace our own lock record (same-pid re-entry refresh, touch): temp file + rename, so a
// reader never sees a half-written record.
function replaceOwn(file, body, token) {
    const tmp = `${file}.${token}.refresh.tmp`;
    try {
        fs.writeFileSync(tmp, body, { flag: "wx" });
        fs.renameSync(tmp, file);
    } catch (e) {
        try { fs.unlinkSync(tmp); } catch (_) { /* gone */ }
        if (e.code !== "EEXIST") throw e;
        fs.writeFileSync(tmp, body);
        fs.renameSync(tmp, file);
    }
}

// Returns { ok, takenOver, holder, token, pid }. opts: { pid, token } (defaults: this process, a fresh
// random token). Fresh lock of another session — or of the same session from another pid, or a fresh
// corrupt file — is busy; a stale lock (by `at`, corrupt by mtime) is taken over atomically.
export function acquire(file, session, staleMinutes, now = new Date(), note = "", opts = {}) {
    if (note && typeof note === "object") { opts = note; note = ""; }
    const pid = opts.pid ?? process.pid;
    const token = opts.token || crypto.randomBytes(8).toString("hex");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const body = JSON.stringify({ session, at: nowIso(now), note: note || "", pid, token }) + "\n";
    if (createViaLink(file, body, token)) return { ok: true, takenOver: false, token, pid };
    let snap = snapshot(file);
    if (!snap) { // vanished between the failed link and the read: one retry, then busy
        if (createViaLink(file, body, token)) return { ok: true, takenOver: false, token, pid };
        return { ok: false, holder: lockInfo(file, staleMinutes, now) };
    }
    const info = infoFrom(snap, staleMinutes, now);
    // Same session + same pid (a legacy record without a pid counts as ours): re-entry is free; refresh
    // the timestamp while preserving the token, so an earlier acquire's token stays valid for release.
    if (!info.corrupt && info.session === session && (info.pid === null || info.pid === pid)) {
        const refresh = { ...snap.parsed, at: nowIso(now), note: note || snap.parsed.note || "", pid: info.pid ?? pid, token: info.token || token };
        replaceOwn(file, JSON.stringify(refresh) + "\n", refresh.token);
        return { ok: true, takenOver: false, reentered: true, token: refresh.token, pid: refresh.pid, holder: info };
    }
    if (!info.stale) return { ok: false, holder: info };
    // Stale (valid other owner, same session from a dead pid, or corrupt by mtime): take over without
    // ever truncating in place. Re-verify the exact stale bytes are still there, remove only that file,
    // then link ours in — if someone else created a lock in the gap, the link fails and we are busy.
    const again = snapshot(file);
    if (!again || again.raw !== snap.raw || again.mtimeMs !== snap.mtimeMs) return { ok: false, holder: lockInfo(file, staleMinutes, now) };
    try { fs.unlinkSync(file); } catch (e) { if (e.code !== "ENOENT") throw e; }
    if (createViaLink(file, body, token)) return { ok: true, takenOver: true, token, pid, holder: info };
    return { ok: false, holder: lockInfo(file, staleMinutes, now) };
}

// Refresh the timestamp of a lock we hold (a long cycle must not look stale).
export function touch(file, session, now = new Date(), opts = {}) {
    const snap = snapshot(file);
    if (!snap || snap.corrupt || !snap.parsed || snap.parsed.session !== session) return false;
    if (opts.token && snap.parsed.token !== opts.token) return false;
    if (opts.pid != null && snap.parsed.pid != null && snap.parsed.pid !== opts.pid) return false;
    const refresh = { ...snap.parsed, at: nowIso(now) };
    replaceOwn(file, JSON.stringify(refresh) + "\n", refresh.token || crypto.randomBytes(8).toString("hex"));
    return true;
}

// Release only our own lock: with a token, only on an exact token match (never delete a successor's
// fresh lock); without one, on a session match (the cross-process end / CLI path). force=true is the
// conscious override (owner said "dur", recovery removes a stale one) and deletes regardless.
export function release(file, session, force = false, opts = {}) {
    let token = null, pid = opts && typeof opts === "object" ? (opts.pid ?? null) : null;
    const takeOpts = (o) => {
        if (typeof o === "string") { if (o) token = o; }
        else if (o && typeof o === "object") { if (o.token) token = o.token; if (o.pid != null) pid = o.pid; if (o.force) force = true; }
    };
    if (typeof force === "string" || (force && typeof force === "object")) { const asOpts = force; force = false; takeOpts(asOpts); }
    takeOpts(opts);
    const snap = snapshot(file);
    if (!snap) return { ok: true, was: null };
    const held = snap.parsed;
    if (snap.corrupt || !held) {
        if (!force) return { ok: false, was: held && held.session ? held.session : null, corrupt: true };
        try { fs.unlinkSync(file); } catch (_) { /* already gone */ }
        return { ok: true, was: held && held.session ? held.session : null, corrupt: true };
    }
    if (!force) {
        if (token) {
            if (held.token !== token) return { ok: false, was: held.session };
            if (session && held.session !== session) return { ok: false, was: held.session };
        } else if (session) {
            if (held.session !== session) return { ok: false, was: held.session };
            if (pid != null && held.pid != null && held.pid !== pid) return { ok: false, was: held.session };
        } else return { ok: false, was: held.session };
    }
    if (token && !force) { // re-verify at the last moment: the lock must still be the one we matched
        const again = snapshot(file);
        if (!again || again.corrupt || !again.parsed || again.parsed.token !== token) return { ok: false, was: held.session };
    }
    try { fs.unlinkSync(file); } catch (_) { /* already gone */ }
    return { ok: true, was: held.session };
}
