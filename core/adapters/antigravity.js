// Antigravity CLI (agy) adaptörü: kanonik ajanı eklenti ağacına çevirir.
// Her ajan tek bir eklenti dizininde yaşar: `plugin.json` + `agents/<ad>.md`.
// Model katman takma adıdır (inherit/flash/pro), araçlar agy-yerel adlarla yazılır,
// frontmatter'da `subagent: true` bulunur. Gövdedeki `$ARGUMENTS` -> `{{args}}`.
import {
    AGENT_NAME_RE,
    canonicalTools,
    definitionErrors,
    permissionsFor,
    resolveModel,
    yamlScalar,
} from "./capabilities.js";

const DEFAULT_PLUGIN = "local";

export function validate(def) {
    const errors = definitionErrors(def);
    if (errors.length) return errors;
    const plugin = def.plugin == null ? DEFAULT_PLUGIN : String(def.plugin);
    if (!AGENT_NAME_RE.test(plugin)) {
        errors.push(`"${plugin}" eklenti adı geçersiz: yalnız küçük harf, rakam ve tire kullanın`);
    }
    try {
        resolveModel("antigravity", def.model);
    } catch (e) {
        errors.push(e.message);
    }
    return errors;
}

function frontmatter(def, model, tools) {
    const lines = [
        "---",
        `name: ${yamlScalar(def.name)}`,
        `description: ${yamlScalar(def.description)}`,
        `model: ${yamlScalar(model)}`,
    ];
    if (tools !== null) {
        lines.push(`tools: [${tools.map((tool) => yamlScalar(tool)).join(", ")}]`);
    }
    lines.push("subagent: true", "---");
    return lines.join("\n");
}

// plugin.json + ajan Markdown'ı üretir. Aynı girdi deterministik çıktı verir.
export function render(def) {
    const errors = validate(def);
    if (errors.length) throw new Error(`Antigravity adaptörü: ${errors.join("; ")}`);

    const plugin = def.plugin == null ? DEFAULT_PLUGIN : String(def.plugin);
    const model = resolveModel("antigravity", def.model);
    const tools = permissionsFor("antigravity", canonicalTools(def));
    const body = String(def.body ?? "").trimEnd().replace(/\$ARGUMENTS/g, "{{args}}") || def.description;

    const pluginJson = JSON.stringify(
        { name: plugin, description: def.description },
        null,
        2,
    ) + "\n";

    return {
        platform: "antigravity",
        files: [
            { path: `.antigravity/plugins/${plugin}/plugin.json`, content: pluginJson },
            {
                path: `.antigravity/plugins/${plugin}/agents/${def.name}.md`,
                content: `${frontmatter(def, model, tools)}\n\n${body}\n`,
            },
        ],
        warnings: [],
    };
}
