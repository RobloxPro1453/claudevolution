// Codex CLI adaptörü: kanonik ajanı TOML ajan dosyasına çevirir.
// Codex'te `tools:` allowlist'i yoktur; niyet `sandbox_mode` ile taşınır.
// Gövde 8 KB sınırını aşarsa çit-farkındalıklı biçimde bölünür (kod bloklarındaki
// `## ` başlıkları bölme noktası sayılmaz).
import { Buffer } from "node:buffer";
import {
    canonicalTools,
    definitionErrors,
    escapeTomlBasic,
    escapeTomlMultiline,
    permissionsFor,
    resolveModel,
    TOOL_NAME_MAPS,
} from "./capabilities.js";

// Codex'in 8192 baytlık enjeksiyon tavanının altında güvenli gövde tavanı.
export const SKILL_BODY_CAP = 7400;
const POINTER = "\n\n> Ayrıntılı bölüm ayrı bir `references.md` dosyasına taşındı (Codex 8 KB gövde sınırı).\n";
const POINTER_BYTES = Buffer.byteLength(POINTER, "utf8");

function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// "the Read tool" / "The `Grep` tool" -> eylem fiili. Yalnız baştaki tanım edatı
// büyük/küçük harf duyarsızdır; araç adı CamelCase kalmalıdır.
export function rewriteBodyForCodex(body) {
    let out = String(body ?? "");
    for (const [camel, replacement] of Object.entries(TOOL_NAME_MAPS.codex)) {
        const pattern = new RegExp(`\\b[Tt][Hh][Ee]\\s+\`?${escapeRegExp(camel)}\`?\\s+tool\\b`, "g");
        out = out.replace(pattern, replacement);
    }
    return out;
}

// `## ` başlıklarından böl; ama yalnız kod çiti DIŞINDAKİ başlıklar böler.
export function splitBodyFenceAware(body) {
    const sections = [];
    let current = [];
    let inFence = false;
    let fenceMarker = "";
    const parts = String(body ?? "").split("\n");
    for (let i = 0; i < parts.length; i++) {
        const line = parts[i] + (i < parts.length - 1 ? "\n" : "");
        const stripped = line.replace(/^\s+/, "");
        if (stripped.startsWith("```")) {
            const marker = stripped.match(/^`+/)[0];
            if (!inFence) {
                inFence = true;
                fenceMarker = marker;
            } else if (marker === fenceMarker) {
                inFence = false;
                fenceMarker = "";
            }
        }
        if (!inFence && line.startsWith("## ") && current.length) {
            sections.push(current.join(""));
            current = [line];
        } else {
            current.push(line);
        }
    }
    if (current.length) sections.push(current.join(""));
    return sections;
}

// Bayt tavanında UTF-8 kod noktası sınırına (ve yakınsa satır sonuna) oturt.
export function utf8SafeCut(encoded, cap) {
    if (cap <= 0) return [Buffer.alloc(0), encoded];
    if (cap >= encoded.length) return [encoded, Buffer.alloc(0)];
    let end = cap;
    while (end > 0 && (encoded[end] & 0xc0) === 0x80) end--;
    let newline = -1;
    for (let i = end - 1; i >= Math.max(0, end - 256); i--) {
        if (encoded[i] === 0x0a) {
            newline = i;
            break;
        }
    }
    if (newline > end / 2) end = newline;
    return [encoded.subarray(0, end), encoded.subarray(end)];
}

// Gövde tavanı aşarsa { head, overflow } döndürür; aşmıyorsa overflow null'dır.
// Önce bölüm sınırlarında biriktirir; ilk bölüm tek başına büyükse bayt güvenli keser.
export function splitBodyIfOversized(body, capBytes = SKILL_BODY_CAP) {
    const text = String(body ?? "");
    const encoded = Buffer.from(text, "utf8");
    if (encoded.length <= capBytes) return { head: text, overflow: null };

    const effectiveCap = Math.max(1, capBytes - POINTER_BYTES);
    const sections = splitBodyFenceAware(text);
    let running = sections[0] ?? text;
    const overflowParts = [];
    for (const section of sections.slice(1)) {
        const candidate = `${running.replace(/\n+$/, "")}\n\n${section}`;
        if (Buffer.byteLength(candidate, "utf8") > effectiveCap) overflowParts.push(section);
        else running = candidate;
    }
    if (Buffer.byteLength(running, "utf8") > effectiveCap) {
        const [headBuf, tailBuf] = utf8SafeCut(Buffer.from(running, "utf8"), effectiveCap);
        overflowParts.unshift(tailBuf.toString("utf8").replace(/^\n+/, ""));
        running = headBuf.toString("utf8");
    }
    if (overflowParts.length === 0) {
        const [headBuf, tailBuf] = utf8SafeCut(encoded, effectiveCap);
        running = headBuf.toString("utf8");
        overflowParts.push(tailBuf.toString("utf8"));
    }
    return { head: running + POINTER, overflow: overflowParts.join("\n") };
}

function tomlKv(key, value) {
    if (typeof value === "boolean") return `${key} = ${value}`;
    if (typeof value === "number") return `${key} = ${value}`;
    const text = String(value ?? "");
    if (text.includes("\n")) return `${key} = """\n${escapeTomlMultiline(text)}\n"""`;
    return `${key} = "${escapeTomlBasic(text)}"`;
}

export function validate(def) {
    const errors = definitionErrors(def);
    if (errors.length) return errors;
    try {
        resolveModel("codex", def.model);
    } catch (e) {
        errors.push(e.message);
    }
    return errors;
}

// TOML ajan + gerekirse taşan gövde dosyası üretir. Deterministik.
export function render(def) {
    const errors = validate(def);
    if (errors.length) throw new Error(`Codex adaptörü: ${errors.join("; ")}`);

    const tools = canonicalTools(def);
    const sandboxMode = permissionsFor("codex", tools).sandbox_mode;
    const model = resolveModel("codex", def.model);
    const instructions = rewriteBodyForCodex(def.body).trim() || def.description;
    const { head, overflow } = splitBodyIfOversized(instructions, SKILL_BODY_CAP);

    const content = [
        tomlKv("name", def.name),
        tomlKv("description", def.description),
        tomlKv("model", model),
        tomlKv("sandbox_mode", sandboxMode),
        tomlKv("developer_instructions", head.trim()),
    ].join("\n") + "\n";

    const files = [{ path: `.codex/agents/${def.name}.toml`, content }];
    const warnings = [];
    if (overflow != null) {
        warnings.push(`gövde ${SKILL_BODY_CAP} baytı aştı; ayrıntı .codex/agents/${def.name}.references.md dosyasına taşındı`);
        files.push({
            path: `.codex/agents/${def.name}.references.md`,
            content: overflow.trimEnd() + "\n",
        });
    }
    return { platform: "codex", files, warnings };
}
