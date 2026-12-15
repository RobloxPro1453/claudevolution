// One active scope for the task author, worker and verifier. A .new card is only a proposal.
import path from "node:path";
import { createHash } from "node:crypto";
import { exists, readText } from "../lib/util.js";
import { verifySpecLock } from "./adaptive-interview.js";
import { deliveryGuidance, deliveryTime } from "./delivery.js";

export const SPEC_LOCK_FILE = ".evrim/intent-spec.json";

export function loadSpecLock(root) {
    const file = path.join(root, SPEC_LOCK_FILE);
    if (!exists(file)) return null;
    const corrupt = why => new Error(`KİLİT BOZUK: ${SPEC_LOCK_FILE} ${why}; kilitsiz devam edilmiyor. Dosyayı onarın, geri yükleyin ya da bilinçli olarak kaldırıp --lock ile yeniden kilitleyin.`);
    const raw = readText(file, "");
    if (!raw.trim()) throw corrupt("boş ya da okunamadı");
    let data;
    try { data = JSON.parse(raw); } catch (e) { throw corrupt(`JSON olarak çözülemedi (${e.message})`); }
    const verdict = verifySpecLock(data);
    if (!verdict.ok) throw corrupt(`bütünlük doğrulaması başarısız: ${verdict.problems.join("; ")}`);
    return data;
}

export function activeScope(root) {
    if (!root) return null;
    const lock = loadSpecLock(root);
    if (lock) {
        const timing = deliveryGuidance(deliveryTime(lock.request));
        return { digest: lock.payloadSha256, text: [lock.spec, timing].filter(Boolean).join("\n"),
            examples: [acceptanceExample(lock.answers)].filter(Boolean), incompleteExample: incompleteExample(lock.answers) };
    }
    const file = path.join(root, "docs/INTENT.md");
    if (!exists(file)) return null;
    // Owners can append decisions anywhere, including below the generated reference list.
    const text = readText(file).replace(/\r\n/g, "\n").trim();
    if (!text) return null;
    const examples = [...text.matchAll(/^[ \t]*(?:[-*+][ \t]+)?(\[E:owner-example\].*)$/gm)].map(m => m[1].trim());
    return { digest: createHash("sha256").update(text).digest("hex"), text, examples };
}

export function scopeBrief(scope) {
    if (!scope) return "";
    return `## Ürün kapsamı\nYalnız bu göreve düşen kısmı uygula. Kullanıcı kararını değiştiren çelişkiyi bildir. Kabul örneğinin sonucunu veya neden denenemediğini yaz.\n${scope.text}`;
}

export function acceptanceExample(answers) {
    const { input, expected } = answers || {};
    if (![input, expected].every(v => typeof v === "string")) return null;
    return `[E:owner-example] ${JSON.stringify(input)} → ${JSON.stringify(expected)}`;
}

export function incompleteExample(answers) {
    return (Object.hasOwn(answers, "input") || Object.hasOwn(answers, "expected")) && !acceptanceExample(answers);
}

export function exampleConflict(cfg, example, scope) {
    const expected = acceptanceExample(example);
    const stored = cfg.check?.example;
    const criteria = cfg.finalForm?.criteria || [];
    if (stored && acceptanceExample(stored) !== expected) return true;
    return !!scope?.incompleteExample || !!scope?.examples?.some(line => line !== expected) ||
        criteria.some(line => line.trim().startsWith("[E:owner-example]") && line.trim() !== expected);
}
