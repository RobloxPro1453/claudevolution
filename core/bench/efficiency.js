// Compare only the planned pairs. This measures time to an accepted result, not product quality.
import fs from "node:fs";
import path from "node:path";
import { createHash, createPublicKey, verify } from "node:crypto";
import { assessReview, fileHash } from "../check/review.js";

const text = value => typeof value === "string" && value.trim().length > 0;
const duration = value => Number.isSafeInteger(value) && value > 0;
const conditions = ["model", "start", "cache", "environment"];
const statuses = new Set(["accepted", "rejected", "unfinished"]);

function outcome(surface, run) {
    if (run?.status !== "accepted") return { status: run?.status ?? null, reason: null };
    return assessReview(surface, run.review, run.outputHash, run.root);
}

function comparePair(row, seen) {
    const { id, scenario, plain, shikai, deadlineMs } = row;
    const late = run => deadlineMs != null && run?.elapsedMs > deadlineMs;
    const a = outcome(row.surface, plain), b = outcome(row.surface, shikai);
    const base = { id, scenario, deadlineMs: deadlineMs ?? null, targetMs: row.targetMs ?? null,
        plainMs: plain?.elapsedMs ?? null, shikaiMs: shikai?.elapsedMs ?? null,
        plainFirstWorkingMs: plain?.firstWorkingMs ?? null, shikaiFirstWorkingMs: shikai?.firstWorkingMs ?? null,
        plainStatus: a.status, shikaiStatus: b.status, plainReview: a.reason, shikaiReview: b.reason,
        plainLate: late(plain), shikaiLate: late(shikai) };
    const incomplete = reason => ({ ...base, percent: null, reason });
    if (!text(scenario)) return incomplete("scenario");
    for (const key of ["deadlineMs", "targetMs"]) {
        if (row[key] != null && !duration(row[key])) throw new Error(`${id} ${key} pozitif tam sayı olmalı`);
        if ([plain, shikai].some(run => run && (run[key] ?? null) !== (row[key] ?? null))) return incomplete(key);
    }
    // Retain pilot observations even when approval is pending. Never score them.
    if ([row, plain, shikai].some(r => r?.pilot !== undefined && r.pilot !== false)) return incomplete("pilot");
    for (const side of ["plain", "shikai"]) {
        const run = row[side];
        if (!run || !text(run.evidence)) return incomplete(`${side}.evidence`);
        if (seen.has(run.evidence)) return incomplete("duplicate-evidence");
        seen.add(run.evidence);
        if (!statuses.has(run.status)) return incomplete(`${side}.status`);
        if (!duration(run.elapsedMs)) throw new Error(`${id} ${side}.elapsedMs pozitif tam sayı olmalı`);
        if (run.firstWorkingMs != null && (!duration(run.firstWorkingMs) || run.firstWorkingMs > run.elapsedMs)) return incomplete(`${side}.firstWorkingMs`);
    }
    const mismatch = conditions.find(k => !text(plain[k]) || plain[k] !== shikai[k]);
    if (mismatch) return incomplete(mismatch);
    if (a.status !== "accepted" || base.plainLate) return incomplete("baseline");
    if (b.status === "incomplete" && !base.shikaiLate) return incomplete(`shikai.${b.reason}`);
    const reason = base.shikaiLate ? "late" : b.status !== "accepted" ? b.status : null;
    return { ...base, reason, percent: reason ? 0 : Math.min(100, 100 * plain.elapsedMs / shikai.elapsedMs) };
}

export function efficiency(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error("Ölçüm listesi boş veya geçersiz");
    const ids = new Set(), seen = new Set();
    const pairs = rows.map(row => {
        if (!text(row?.id) || ids.has(row.id.trim())) throw new Error("Deneme kimliği eksik veya tekrar ediyor");
        ids.add(row.id.trim());
        return comparePair(row, seen);
    });
    const count = pairs.length, incomplete = pairs.filter(p => p.percent === null).length;
    const observed = pairs.filter(p => p.percent !== null || (p.reason === "baseline" && (p.shikaiStatus !== "incomplete" || p.shikaiLate)));
    const accepted = observed.filter(p => p.shikaiStatus === "accepted" && !p.shikaiLate).length;
    const worstPercent = incomplete ? null : pairs.reduce((min, p) => Math.min(min, p.percent), 100);
    return { count, accepted, incomplete, acceptancePercent: observed.length === count ? 100 * accepted / count : null,
        meanPercent: incomplete ? null : pairs.reduce((sum, p) => sum + p.percent, 0) / count,
        worstPercent, weakest: incomplete ? [] : pairs.filter(p => p.percent === worstPercent).map(p => p.id),
        aboveThreshold: !incomplete && worstPercent > 90, pairs };
}

// The verifier supplies the public key separately. The suite cannot select its own reviewer.
function signedReview(file, keyFile, digest) {
    if (!text(keyFile)) return false;
    try {
        const pem = fs.readFileSync(keyFile, "utf8").trim();
        if (!pem.startsWith("-----BEGIN PUBLIC KEY-----")) return false;
        const key = createPublicKey(pem);
        return key.asymmetricKeyType === "ed25519" && verify(null, Buffer.from(digest), key, fs.readFileSync(`${file}.sig`));
    } catch { return false; }
}

// Read reports only. Never execute a command from a measurement file.
export function readEfficiency(file, { reviewKey } = {}) {
    const manifest = fs.readFileSync(file, "utf8");
    const rows = JSON.parse(manifest);
    const dir = path.dirname(file);
    function report(row, side) {
        if (!text(row?.[side])) return null;
        try {
            const filename = path.resolve(dir, row[side]), root = path.dirname(filename);
            const raw = fs.readFileSync(filename, "utf8");
            const run = JSON.parse(raw);
            if (run.id !== row.id || run.scenario !== row.scenario || run.side !== side) return null;
            const outputHash = text(run.output) ? fileHash(path.resolve(root, run.output)) : null;
            return { ...run, root, outputHash, evidence: createHash("sha256").update(raw).digest("hex") };
        } catch { return null; }
    }
    if (!Array.isArray(rows)) throw new Error("Denemeler JSON dizisi olmalı");
    const runs = rows.map(row => ({ ...row, plain: report(row, "plain"), shikai: report(row, "shikai") }));
    const result = efficiency(runs);
    const evidence = runs.map(({ plain, shikai }) => [plain, shikai].map(run => [run?.evidence, run?.outputHash]));
    const reviewDigest = createHash("sha256").update(JSON.stringify(["cv-efficiency-v1", manifest, evidence])).digest("hex");
    const reviewVerified = !result.incomplete && signedReview(file, reviewKey, reviewDigest);
    return { ...result, reviewDigest, reviewVerified, verifiedAboveThreshold: reviewVerified && result.aboveThreshold };
}
