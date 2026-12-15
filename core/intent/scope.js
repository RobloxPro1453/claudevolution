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
        return { digest: lock.payloadSha256, text: [lock.spec, timing].filter(Boolean).join("\n"), locked: true,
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

// A green test reports only what it measured. Keep explicit decisions even when a
// project's hand-edited criteria omitted them. Never infer a test from prose.
export function scopeGaps(cfg, scope, selfTest = () => null) {
    if (!scope) return [];
    const steps = new Set([...(cfg.check?.testSteps || []), ...(cfg.check?.cases || []).map(c => c.id)]);
    const criteria = (cfg.finalForm?.criteria || []).map(s => String(s).trim());
    const gaps = [];
    const body = s => s.replace(/^\[E:[\w-]+\]\s*/, "");
    const used = new Set();
    let fence = "";
    for (const raw of scope.text.split("\n")) {
        const line = raw.trim();
        if (fence) {
            if (line.startsWith(fence) && !line.replaceAll(fence[0], "").trim()) fence = "";
            continue;
        }
        fence = line.match(/^(`{3,}|~{3,})/)?.[1] || "";
        if (fence) continue;
        const content = line.replace(/^[-*+]\s+/, "");
        const decision = /^(?:Ek karar|Additional decision)\s*:\s*/i.exec(content);
        const text = content.slice(decision?.[0].length || 0);
        const id = text.match(/^\[E:([\w-]+)\]/)?.[1];
        if (!id) {
            if (decision) gaps.push({ id: null, text: content, detail: "Karara [E:id] ekleyip bir sınamaya bağlayın." });
            continue;
        }
        if ((!decision && id === "owner-example") || (!decision && !steps.size)) continue;
        // Adaptive locks number needs separately from the generated project card.
        const matches = criteria.filter(c => c.startsWith(`[E:${id}]`));
        const same = scope.locked && !matches.length ? criteria.filter(c => body(c) === body(text)) : matches;
        const key = same[0]?.match(/^\[E:([\w-]+)\]/)?.[1] || id;
        const proof = steps.has(key) ? key : selfTest(key)?.title;
        if (same.length !== 1 || (matches.length && same[0] !== text) || !proof || used.has(proof)) {
            gaps.push({ id, text, detail: "Ölçüt metnini finalForm.criteria ile eşleştirin ve ayrı bir sınamaya bağlayın." });
        } else used.add(proof);
    }
    return gaps;
}

export function gapMessage(gaps) {
    return `Kapsamda kanıtsız karar var. ${gaps[0].text} — ${gaps[0].detail} cv intent coverage --delivered`;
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
