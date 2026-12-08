// Claude Code adaptörü: kanonik ajan tanımını Markdown + YAML frontmatter'a çevirir.
// Claude kaynak biçimdir; araç adları değişmez, tools: listesi olduğu gibi yazılır.
import { canonicalTools, definitionErrors, resolveModel, yamlScalar } from "./capabilities.js";

// Hataları dizi olarak döndürür (boş dizi = geçerli).
export function validate(def) {
    const errors = definitionErrors(def);
    if (errors.length) return errors;
    try {
        resolveModel("claude", def.model);
    } catch (e) {
        errors.push(e.message);
    }
    return errors;
}

function frontmatter(def) {
    const tools = canonicalTools(def);
    const lines = [
        "---",
        `name: ${yamlScalar(def.name)}`,
        `description: ${yamlScalar(def.description)}`,
    ];
    if (tools !== null) {
        if (tools.length === 0) {
            lines.push("tools: []");
        } else {
            lines.push("tools:");
            for (const tool of tools) lines.push(`  - ${yamlScalar(tool)}`);
        }
    }
    if (def.model != null && String(def.model).trim()) {
        lines.push(`model: ${yamlScalar(resolveModel("claude", def.model))}`);
    }
    lines.push("---");
    return lines.join("\n");
}

// Tek bir ajan dosyası üretir. Aynı girdi her zaman aynı çıktıyı verir.
export function render(def) {
    const errors = validate(def);
    if (errors.length) throw new Error(`Claude adaptörü: ${errors.join("; ")}`);

    const body = String(def.body ?? "").trimEnd() || def.description;
    const content = `${frontmatter(def)}\n\n${body}\n`;
    return {
        platform: "claude",
        files: [{ path: `.claude/agents/${def.name}.md`, content }],
        warnings: [],
    };
}
