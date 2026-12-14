import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { CONFIG_REL, PKG_ROOT } from "../lib/config.js";
import { withFileLock } from "../lib/filelock.js";
import { git, slash, writeJson } from "../lib/util.js";
import { createReceipt, hashText, markApplied, verifyReceipt } from "./verify-receipt.js";
import { selectSources } from "./select.js";
import { componentsFor } from "../reference/components.js";
import { targetFor } from "../intent/target.js";

const taskKey = task => hashText(task.trim().replace(/\r\n/g, "\n"));
const stateFile = (root, task) => path.join(root, ".evrim/state/selections", taskKey(task) + ".json");
const installed = root => root && fs.existsSync(path.join(root, CONFIG_REL));

export function readSelection(root, task) {
    if (!installed(root)) return null;
    try {
        const value = JSON.parse(fs.readFileSync(stateFile(root, task), "utf8"));
        if (value?.version !== 1 || value.taskHash !== taskKey(task) || !Number.isFinite(Date.parse(value.selectedAt))) return null;
        if (!Array.isArray(value.skills) || !value.skills.every(s => typeof s?.name === "string" && /^[a-f0-9]{64}$/.test(s.sha256))) return null;
        if (!Array.isArray(value.sources) || !value.sources.every(s => typeof s?.id === "string")) return null;
        if (!Array.isArray(value.decisions) || !value.decisions.every(d => typeof d?.ref === "string" && ["applied", "rejected"].includes(d.status))) return null;
        return value;
    } catch { return null; }
}

export function saveSelection(root, task, result) {
    if (!installed(root) || result.reused) return;
    const file = stateFile(root, task);
    const record = {
        version: 1, taskHash: taskKey(task), selectedAt: new Date().toISOString(), signature: result.signature,
        skills: result.skills.map(({ name, sha256 }) => ({ name, sha256 })),
        sources: result.sources.map(({ id, license }) => ({ id, license })), decisions: []
    };
    withFileLock(file, () => {
        const old = readSelection(root, task);
        if (old?.decisions.length) writeJson(`${file}.${Date.now()}.previous`, old);
        writeJson(file, record);
    });
}

export function projectSelection(root, task, options = {}) {
    const saved = readSelection(root, task);
    let lang = options.lang;
    if (!lang && installed(root)) {
        try { lang = JSON.parse(fs.readFileSync(path.join(root, CONFIG_REL), "utf8")).lang; } catch { /* default */ }
    }
    const dir = options.dir || root || process.cwd();
    const target = options.target || targetFor(task, dir);
    const result = selectSources(task, { ...options, target, lang, saved });
    result.components = componentsFor(dir, task, target);
    if (result.reused) result.decisions = saved.decisions;
    if (options.persist) saveSelection(root, task, result);
    return result;
}

function changedFile(root, file) {
    if (typeof file !== "string" || !file.trim()) throw new Error("Değişen dosyayı --file ile belirtin.");
    const base = fs.realpathSync(root), target = fs.realpathSync(path.resolve(root, file));
    const rel = slash(path.relative(base, target));
    if (path.isAbsolute(rel) || /^(?:\.\.|\.evrim|\.git)(?:\/|$)/i.test(rel) || !fs.statSync(target).isFile()) throw new Error("Proje içindeki bir ürün dosyası gerekli.");
    const status = git(["--literal-pathspecs", "status", "--porcelain", "--untracked-files=all", "--", rel], root);
    if (!status.ok || !status.out) throw new Error("Git bu dosyada değişiklik göstermiyor. Kanıtı commit öncesinde kaydedin.");
    return { file: rel, sha256: createHash("sha256").update(fs.readFileSync(target)).digest("hex") };
}

// The Git check establishes a file change. The observed behavior is the reporter's statement.
export function recordDecision(root, task, result, { used, reject, file, evidence, reason }) {
    const saved = readSelection(root, task);
    if (!saved || !result.reused || saved.signature !== result.signature) throw new Error("Önce güncel seçimi cv select ile kaydedin.");
    const ref = used || reject, note = used ? evidence : reason;
    if (!!used === !!reject || typeof note !== "string" || !note.trim()) throw new Error("--used <kaynak> --file <dosya> --evidence <gözlem> veya --reject <kaynak> --reason <neden> gerekli.");
    const skill = result.skills.find(s => s.name === ref);
    if (!skill && !result.sources.some(s => s.id === ref)) throw new Error("Kaynak bu görev için seçilmedi.");
    const decision = { ref, status: used ? "applied" : "rejected", note: note.trim(), at: new Date().toISOString() };
    if (used) {
        Object.assign(decision, changedFile(root, file));
        if (skill) {
            const index = { skills: [{ name: ref, path: path.resolve(PKG_ROOT, skill.path) }] };
            const receipt = markApplied(createReceipt([ref], saved.taskHash, { index, reads: { [ref]: skill } }), ref, decision.note);
            const check = verifyReceipt(receipt, { requiredSkills: [ref] });
            if (!check.ok) throw new Error(check.message);
            decision.receipt = { id: receipt.id, sha256: receipt.skills[0].sha256, readAt: receipt.at };
        }
    }
    const target = stateFile(root, task);
    withFileLock(target, () => {
        const current = readSelection(root, task);
        if (!current || current.selectedAt !== saved.selectedAt || current.signature !== saved.signature) throw new Error("Seçim değişti, güncel kaydı kontrol edin.");
        current.decisions = [...current.decisions.filter(d => d.ref !== ref), decision];
        writeJson(target, current);
        result.decisions = current.decisions;
    });
}
