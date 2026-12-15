// A review is a declaration about a particular output. Digests detect drift, not reviewer identity.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { readJson } from "../lib/util.js";
import { isBlank } from "./image.js";
import { decodePng } from "./png.js";
import { projectEvidence } from "./program.js";

const text = v => typeof v === "string" && !!v.trim();
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
export function fileHash(file) {
    try {
        const stat = fs.statSync(file);
        if (!stat.isFile() || !stat.size) return null;
        const hash = createHash("sha256"), buffer = Buffer.allocUnsafe(256 * 1024);
        const fd = fs.openSync(file, "r");
        try {
            let n;
            while ((n = fs.readSync(fd, buffer, 0, buffer.length, null))) hash.update(buffer.subarray(0, n));
            return hash.digest("hex");
        } finally { fs.closeSync(fd); }
    } catch { return null; }
}

function width(root, shot) {
    if (!root || !text(shot?.file) || !text(shot.sha256)) return 0;
    try {
        const bytes = fs.readFileSync(path.resolve(root, shot.file));
        if (digest(bytes) !== shot.sha256) return 0;
        const image = decodePng(bytes);
        return isBlank(image) ? 0 : image.width;
    } catch { return 0; }
}

export function assessReview(surface, review, outputHash, root) {
    const pending = reason => ({ status: "incomplete", reason });
    const visual = review?.visual;
    if (review?.ownerVerdict === "rejected") return { status: "rejected", reason: "owner" };
    if (visual?.verdict === "rejected") return { status: "rejected", reason: "design" };
    if (!["visual", "nonvisual"].includes(surface)) return pending("surface");
    if (review?.ownerVerdict !== "accepted") return pending("owner");
    if (![review.builder, review.reviewer, review.observation].every(text) ||
        review.builder.trim().toLowerCase() === review.reviewer.trim().toLowerCase()) return pending("reviewer");
    if (!text(outputHash) || !/^[a-f0-9]{64}$/.test(outputHash) || review.outputHash !== outputHash) return pending("output");
    if (surface === "visual" || visual != null) {
        if (visual?.verdict !== "accepted") return pending("design");
        for (const key of ["design", "interaction", "states"]) if (!text(visual[key])) return pending(key);
        const wide = width(root, visual.wide), narrow = width(root, visual.narrow);
        if (!wide || !narrow || wide <= narrow || !width(root, visual.reference)) return pending("screenshots");
    }
    return { status: "accepted", reason: null };
}

export function needsVisual(cfg, shot) {
    const c = cfg.check || {};
    return !!shot || c.kind === "window" || c.surface === "visual" || (c.kind === "web" && c.surface !== "nonvisual");
}

// Use the declared delivery, or the source snapshot for a service without a packaged file.
export function outputDigest(cfg, program, sourceHash) {
    const file = cfg.finalForm?.deliverable;
    if (file) {
        const output = path.resolve(cfg.root, file);
        if (fs.existsSync(output) && fs.statSync(output).isDirectory()) return sourceHash;
        return fileHash(output);
    }
    return (cfg.check?.kind !== "web" && program?.file && fileHash(path.resolve(cfg.root, program.file))) || sourceHash;
}

export function reviewTemplate(cfg, round) {
    const shot = round.results.find(r => r.id === "screenshot");
    if (!needsVisual(cfg, shot)) return null;
    const image = (file, sha256) => ({ file: file || "", sha256: sha256 || "" });
    const ref = shot?.visual?.reference;
    const sourceHash = round.evidence || projectEvidence(cfg);
    return { sourceHash, outputHash: outputDigest(cfg, round.program, sourceHash), builder: "", reviewer: "", ownerVerdict: "", observation: "",
        visual: { verdict: "", design: "", interaction: "", states: "",
            wide: image(shot?.artifacts[0], shot?.hashes?.[0]), narrow: image(shot?.artifacts[2], shot?.hashes?.[2]),
            reference: image(ref, ref && fileHash(path.resolve(cfg.root, ref))) } };
}

export function currentReviewInputs(cfg, round, sourceHash = projectEvidence(cfg)) {
    const template = round?.reviewTemplate;
    return !!sourceHash && sourceHash === template?.sourceHash && !!template.outputHash &&
        template.outputHash === outputDigest(cfg, round.program, sourceHash);
}

export function draftReview(cfg, round, args) {
    if (!round?.passed || !currentReviewInputs(cfg, round)) return null;
    const draft = structuredClone(round.reviewTemplate);
    for (const key of ["wide", "narrow", "reference"]) {
        const file = args[key];
        if (text(file) && !draft.visual[key].file) draft.visual[key] = { file, sha256: fileHash(path.resolve(cfg.root, file)) };
    }
    return draft;
}

export function productReview(cfg, round, sourceHash) {
    const shot = round?.results?.find(r => r.id === "screenshot");
    const template = round?.reviewTemplate;
    const review = readJson(path.join(cfg.root, ".evrim/state/checks/review.json"), null);
    const pending = reason => ({ status: "incomplete", reason });
    if (!round?.passed || !template?.outputHash) return pending("check");
    if (!currentReviewInputs(cfg, round, sourceHash)) return pending("output");
    if (review && (review.sourceHash !== template.sourceHash || review.outputHash !== template.outputHash)) return pending("output");
    if (review?.ownerVerdict === "rejected" || review?.visual?.verdict === "rejected") return assessReview("visual", review);
    if (shot) {
        if (shot.visual?.status !== "ready-for-review") return pending("screenshots");
        for (const key of ["wide", "narrow", "reference"]) {
            const expected = template.visual[key];
            if (review?.visual?.[key] && review.visual[key].sha256 !== expected.sha256) return pending("screenshots");
        }
    }
    return assessReview("visual", review, template.outputHash, cfg.root);
}
