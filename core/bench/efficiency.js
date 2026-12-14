// Compare only the planned pairs. This measures time to an accepted result, not product quality.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const text = value => typeof value === "string" && value.trim().length > 0;
const duration = value => Number.isSafeInteger(value) && value > 0;
const conditions = ["model", "start", "cache", "environment"];
const statuses = new Set(["accepted", "rejected", "unfinished"]);

function comparePair(row, seen) {
    const { id, scenario, plain, shikai, deadlineMs } = row;
    const late = run => deadlineMs != null && run?.elapsedMs > deadlineMs;
    const base = { id, scenario, deadlineMs: deadlineMs ?? null, targetMs: row.targetMs ?? null,
        plainMs: plain?.elapsedMs ?? null, shikaiMs: shikai?.elapsedMs ?? null,
        plainStatus: plain?.status ?? null, shikaiStatus: shikai?.status ?? null, plainLate: late(plain), shikaiLate: late(shikai) };
    const incomplete = reason => ({ ...base, percent: null, reason });
    if (!text(scenario)) return incomplete("scenario");
    for (const key of ["deadlineMs", "targetMs"]) {
        if (row[key] != null && !duration(row[key])) throw new Error(`${id} ${key} pozitif tam sayı olmalı`);
        if ([plain, shikai].some(run => run && (run[key] ?? null) !== (row[key] ?? null))) return incomplete(key);
    }
    for (const side of ["plain", "shikai"]) {
        const run = row[side];
        if (!run || !text(run.evidence)) return incomplete(`${side}.evidence`);
        if (seen.has(run.evidence)) return incomplete("duplicate-evidence");
        seen.add(run.evidence);
        if (!statuses.has(run.status)) return incomplete(`${side}.status`);
        if (!duration(run.elapsedMs)) throw new Error(`${id} ${side}.elapsedMs pozitif tam sayı olmalı`);
    }
    const mismatch = conditions.find(k => !text(plain[k]) || plain[k] !== shikai[k]);
    if (mismatch) return incomplete(mismatch);
    if (plain.status !== "accepted" || base.plainLate) return incomplete("baseline");
    const reason = shikai.status !== "accepted" ? shikai.status : base.shikaiLate ? "late" : null;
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
    const observed = pairs.filter(p => p.percent !== null || p.reason === "baseline");
    const accepted = observed.filter(p => p.shikaiStatus === "accepted" && !p.shikaiLate).length;
    const worstPercent = incomplete ? null : pairs.reduce((min, p) => Math.min(min, p.percent), 100);
    return { count, accepted, incomplete, acceptancePercent: observed.length === count ? 100 * accepted / count : null,
        meanPercent: incomplete ? null : pairs.reduce((sum, p) => sum + p.percent, 0) / count,
        worstPercent, weakest: incomplete ? [] : pairs.filter(p => p.percent === worstPercent).map(p => p.id),
        aboveThreshold: !incomplete && worstPercent > 90, pairs };
}

// Read reports only. Never execute a command from a measurement file.
export function readEfficiency(file) {
    const rows = JSON.parse(fs.readFileSync(file, "utf8"));
    const dir = path.dirname(file);
    function report(row, side) {
        if (!text(row?.[side])) return null;
        try {
            const raw = fs.readFileSync(path.resolve(dir, row[side]), "utf8");
            const run = JSON.parse(raw);
            if (run.id !== row.id || run.scenario !== row.scenario || run.side !== side ||
                !text(run.reviewer) || !text(run.observation)) return null;
            return { ...run, evidence: createHash("sha256").update(raw).digest("hex") };
        } catch { return null; }
    }
    if (!Array.isArray(rows)) throw new Error("Denemeler JSON dizisi olmalı");
    return efficiency(rows.map(row => ({ ...row, plain: report(row, "plain"), shikai: report(row, "shikai") })));
}
