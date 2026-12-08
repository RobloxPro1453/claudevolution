// OpenCode adaptörü: ajanı Markdown + YAML frontmatter'a çevirir.
// Claude'un `tools:` allowlist'i yerine 16 anahtarlı `permission:` bloğu yazılır.
// Ajan adı `[a-z0-9-]+` ve en çok 64 karakter olmalıdır; model `provider/model-id`.
import {
    canonicalTools,
    definitionErrors,
    mapToolName,
    OPENCODE_NAME_MAX,
    OPENCODE_NAME_RE,
    permissionsFor,
    resolveModel,
    TOOL_NAME_MAPS,
    yamlScalar,
} from "./capabilities.js";

// Gövdedeki ters tırnaklı CamelCase araç adlarını OpenCode sözlüğüne indirir.
export function rewriteBodyForOpenCode(body) {
    let out = String(body ?? "");
    for (const [camel, replacement] of Object.entries(TOOL_NAME_MAPS.opencode)) {
        out = out.split(`\`${camel}\``).join(`\`${replacement}\``);
    }
    return out;
}

export function validate(def) {
    const errors = definitionErrors(def);
    if (typeof def?.name === "string") {
        if (def.name.length > OPENCODE_NAME_MAX) {
            errors.push(`OpenCode adı ${OPENCODE_NAME_MAX} karakteri aşamaz: ${def.name.length}`);
        }
        if (!OPENCODE_NAME_RE.test(def.name)) {
            errors.push(`"${def.name}" OpenCode adı geçersiz: yalnız küçük harf, rakam ve tek tire`);
        }
    }
    try {
        resolveModel("opencode", def?.model);
    } catch (e) {
        errors.push(e.message);
    }
    return errors;
}

function frontmatter(def, model, permission) {
    const lines = [
        "---",
        `name: ${yamlScalar(def.name)}`,
        `description: ${yamlScalar(def.description)}`,
        "mode: subagent",
        `model: ${yamlScalar(model)}`,
    ];
    const keys = Object.keys(permission);
    if (keys.length) {
        lines.push("permission:");
        for (const key of keys) lines.push(`  ${key}: ${permission[key]}`);
    }
    lines.push("---");
    return lines.join("\n");
}

// Tek ajan dosyası üretir; tools yoksa permission bloğu yazılmaz (kısıtsız).
export function render(def) {
    const errors = validate(def);
    if (errors.length) throw new Error(`OpenCode adaptörü: ${errors.join("; ")}`);

    const tools = canonicalTools(def);
    const model = resolveModel("opencode", def.model);
    const permission = permissionsFor("opencode", tools);
    const body = rewriteBodyForOpenCode(def.body).trimEnd() || def.description;
    const content = `${frontmatter(def, model, permission)}\n\n${body}\n`;
    return {
        platform: "opencode",
        files: [{ path: `.opencode/agents/${def.name}.md`, content }],
        warnings: [],
    };
}

// Dışa açık yardımcı: gövde çevirisinde eşlenen adları görmek isteyen çağırana.
export const mapOpenCodeTool = (tool) => mapToolName("opencode", tool);
