// Dört hedef motorun (Claude Code, Antigravity, Codex CLI, OpenCode) yetenek matrisi.
// Tek kaynak: kanonik ajan tanımını (`{ name, description, tools, model, body, permissions }`)
// adaptörler buradaki araç/model/izin eşlemeleriyle hedef biçime çevirir.
// Kaynak desen: `refs/yenirefs/agents/tools/adapters/capabilities.py` (MIT).

export const PLATFORMS = ["claude", "antigravity", "codex", "opencode"];

// Kanonik (Claude Code) araç adları. `tools` alanı bu adlarla yazılır.
export const CLAUDE_TOOLS = [
    "Read", "Edit", "Write", "Bash", "Grep", "Glob", "WebFetch", "WebSearch",
    "TodoWrite", "Agent", "Task", "Skill", "LS", "LSP", "AskUserQuestion",
];

// Yalnız okuma yapan araçlar: Codex `sandbox_mode` sezgiselinin temeli.
export const READ_ONLY_TOOLS = ["Read", "Glob", "Grep", "WebFetch", "WebSearch"];

export const AGENT_NAME_RE = /^[a-z0-9][a-z0-9-]*$/;
export const OPENCODE_NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const OPENCODE_NAME_MAX = 64;

// OpenCode `permission:` bloğunun kabul ettiği 16 anahtar.
export const OPENCODE_PERMISSIONS = [
    "read", "edit", "write", "bash", "grep", "glob", "list", "task",
    "skill", "lsp", "webfetch", "websearch", "external_directory",
    "todowrite", "question", "doom_loop",
];

// Claude aracı -> OpenCode izin anahtarı.
export const TOOL_TO_PERMISSION = {
    Read: "read",
    Edit: "edit",
    Write: "write",
    Bash: "bash",
    Grep: "grep",
    Glob: "glob",
    LS: "list",
    Agent: "task",
    Task: "task",
    Skill: "skill",
    LSP: "lsp",
    WebFetch: "webfetch",
    WebSearch: "websearch",
    TodoWrite: "todowrite",
    AskUserQuestion: "question",
};

// Gövde metnindeki araç adlarını hedef motorun sözlüğüne çevirir.
// `claude` kimliktir; `codex` eylem fiili, `antigravity` agy-yerel araç adı,
// `opencode` küçük harfli izin anahtarı kullanır.
export const TOOL_NAME_MAPS = {
    claude: {},
    codex: {
        Read: "open the file",
        Edit: "edit the file",
        Write: "create the file",
        Bash: "run the shell command",
        Grep: "rg",
        Glob: "find files matching",
        WebFetch: "fetch the URL",
        WebSearch: "search the web",
        TodoWrite: "track the plan",
        Agent: "delegate to a subagent",
        Task: "delegate to a subagent",
    },
    antigravity: {
        Read: "view_file",
        Edit: "replace_file_content",
        Write: "write_file",
        Bash: "run_command",
        Grep: "grep_search",
        Agent: "invoke_subagent",
        Task: "invoke_subagent",
    },
    opencode: {
        Read: "read",
        Edit: "edit",
        Write: "write",
        Bash: "bash",
        Grep: "grep",
        Glob: "glob",
        WebFetch: "webfetch",
        WebSearch: "websearch",
        TodoWrite: "todowrite",
        Agent: "task",
        Task: "task",
    },
};

// Kanonik model takma adı -> hedef motor modeli.
export const MODEL_ALIASES = {
    claude: {
        fable: "fable",
        opus: "opus",
        sonnet: "sonnet",
        haiku: "haiku",
        inherit: "inherit",
    },
    codex: {
        fable: "gpt-5.5",
        opus: "gpt-5.5",
        sonnet: "gpt-5.4-mini",
        haiku: "gpt-5.4-mini",
        inherit: "gpt-5.5",
    },
    antigravity: {
        fable: "pro",
        opus: "pro",
        sonnet: "pro",
        haiku: "flash",
        inherit: "inherit",
        flash: "flash",
        pro: "pro",
    },
    opencode: {
        fable: "anthropic/claude-fable-5",
        opus: "anthropic/claude-opus-4-8",
        sonnet: "anthropic/claude-sonnet-5",
        haiku: "anthropic/claude-haiku-4-5",
        inherit: "anthropic/claude-sonnet-5",
    },
};

const OPENCODE_MODEL_RE = /^[a-z0-9][a-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._:-]*$/;

// Matris: her platformun desteklediği araçlar, model takma adları, izin anahtarları
// ve ürettiği dosya biçimi. README ve testler bu tabloyu okur.
export const CAPABILITIES = {
    claude: {
        id: "claude",
        displayName: "Claude Code",
        nativeTools: CLAUDE_TOOLS,
        toolNameCase: "CamelCase",
        permissionKeys: ["tools"],
        modelAliases: MODEL_ALIASES.claude,
        files: { agent: ".claude/agents/<ad>.md", format: "markdown+yaml", bodyCap: null },
        notes: "Kaynak biçim; tools: listesi doğrudan yazılır.",
    },
    antigravity: {
        id: "antigravity",
        displayName: "Google Antigravity CLI",
        nativeTools: ["view_file", "replace_file_content", "write_file", "run_command", "grep_search", "invoke_subagent"],
        toolNameCase: "lowercase",
        permissionKeys: ["tools"],
        modelAliases: MODEL_ALIASES.antigravity,
        files: {
            plugin: ".antigravity/plugins/<plugin>/plugin.json",
            agent: ".antigravity/plugins/<plugin>/agents/<ad>.md",
            format: "markdown+yaml",
            bodyCap: null,
        },
        notes: "plugin.json + subagent: true; model yalnız inherit/flash/pro.",
    },
    codex: {
        id: "codex",
        displayName: "OpenAI Codex CLI",
        nativeTools: Object.values(TOOL_NAME_MAPS.codex),
        toolNameCase: "none",
        permissionKeys: ["sandbox_mode"],
        modelAliases: MODEL_ALIASES.codex,
        files: { agent: ".codex/agents/<ad>.toml", format: "toml", bodyCap: 8192 },
        notes: "TOML ajan; tools: yerine sandbox_mode; gövde 8 KB çit-farkındalıklı bölünür.",
    },
    opencode: {
        id: "opencode",
        displayName: "OpenCode",
        nativeTools: OPENCODE_PERMISSIONS,
        toolNameCase: "lowercase",
        permissionKeys: OPENCODE_PERMISSIONS,
        modelAliases: MODEL_ALIASES.opencode,
        files: {
            agent: ".opencode/agents/<ad>.md",
            format: "markdown+yaml",
            bodyCap: null,
            namePattern: OPENCODE_NAME_RE.source,
            nameMax: OPENCODE_NAME_MAX,
        },
        notes: "Ajan adı [a-z0-9-] ve ≤64; tools: yerine 16 anahtarlı permission: bloğu.",
    },
};

export function assertPlatform(platform) {
    if (!PLATFORMS.includes(platform)) {
        throw new Error(`Bilinmeyen platform: ${platform} (geçerli: ${PLATFORMS.join(", ")})`);
    }
}

// Takma adı hedef motorun model kimliğine çevirir. Boş değer `inherit` sayılır.
// Hata mesajları Türkçe ve eyleme dönüktür.
export function resolveModel(platform, alias) {
    assertPlatform(platform);
    const raw = alias == null ? "" : String(alias).trim();
    const key = raw || "inherit";
    const aliases = MODEL_ALIASES[platform];
    if (Object.prototype.hasOwnProperty.call(aliases, key)) return aliases[key];

    if (platform === "claude") return key; // açık model kimliği olduğu gibi geçer
    if (platform === "opencode") {
        if (OPENCODE_MODEL_RE.test(key)) return key;
        throw new Error(`OpenCode modeli "provider/model-id" biçiminde olmalı: ${key}`);
    }
    if (platform === "antigravity") {
        throw new Error(`Antigravity modeli yalnız inherit|flash|pro olabilir: ${key}`);
    }
    if (/^gpt-[A-Za-z0-9._-]+$/.test(key)) return key;
    throw new Error(`Codex model takma adı bilinmiyor: ${key} (fable, opus, sonnet, haiku, inherit)`);
}

// Gövde metninde geçen tek bir araç adını hedef sözlüğe çevirir; eşlenmeyen ad aynen kalır.
export function mapToolName(platform, tool) {
    assertPlatform(platform);
    const name = tool == null ? "" : String(tool).trim();
    if (!name) return name;
    const map = TOOL_NAME_MAPS[platform];
    return Object.prototype.hasOwnProperty.call(map, name) ? map[name] : name;
}

// `tools` alanının yokluğu (null) ile açık boş liste ([]) farklı anlam taşır:
// yokluk = kısıtsız, [] = hiçbir araç yok. Bu ayrım korunur.
export function isReadOnlyTools(tools) {
    if (tools == null || !Array.isArray(tools)) return false;
    return tools.every((tool) => READ_ONLY_TOOLS.includes(tool));
}

function opencodePermissionBlock(tools) {
    if (tools == null) return {}; // alan yok: kısıtsız, blok yazılmaz
    const base = new Set(["skill", "task"]);
    if (tools.length === 0) return buildBlock(base);
    const granted = new Set(base);
    let mapped = 0;
    for (const tool of tools) {
        const permission = TOOL_TO_PERMISSION[tool];
        if (permission) {
            granted.add(permission);
            mapped++;
        }
    }
    // Yalnız MCP ya da eşlenemeyen araçlar varsa izin bloğu kurma (MCP kendi ayarıyla gelir).
    if (mapped === 0) return {};
    return buildBlock(granted);
}

function buildBlock(granted) {
    const block = {};
    for (const permission of OPENCODE_PERMISSIONS) {
        block[permission] = granted.has(permission) ? "allow" : "deny";
    }
    return block;
}

// Platformun izin gösterimi: Claude/Antigravity araç listesi, Codex sandbox_mode,
// OpenCode permission bloğu. `tools` null ise "alan yok" anlamındadır.
export function permissionsFor(platform, tools) {
    assertPlatform(platform);
    const list = tools == null ? null : (Array.isArray(tools) ? tools.map(String) : []);
    if (platform === "claude") return list;
    if (platform === "antigravity") return list == null ? null : list.map((tool) => mapToolName("antigravity", tool));
    if (platform === "codex") return { sandbox_mode: isReadOnlyTools(list) ? "read-only" : "workspace-write" };
    return opencodePermissionBlock(list);
}

// Kanonik `tools`ı `permissions.allow/deny` ile sadeleştirir.
// allow varsa tools yerine geçer; deny yalnız var olan listeyi süzer.
export function canonicalTools(def = {}) {
    const permissions = def && typeof def.permissions === "object" && def.permissions ? def.permissions : {};
    let tools = def ? def.tools : undefined;
    if (Array.isArray(permissions.allow)) tools = permissions.allow;
    if (tools == null) return null;
    if (!Array.isArray(tools)) return null;
    const list = tools.map((tool) => String(tool));
    if (!Array.isArray(permissions.deny)) return list;
    return list.filter((tool) => !permissions.deny.includes(tool));
}

// Ortak tanım denetimi. Her adaptör bunu çağırıp platforma özgü kuralları ekler.
export function definitionErrors(def) {
    const errors = [];
    if (!def || typeof def !== "object" || Array.isArray(def)) {
        errors.push("tanım nesne olmalı");
        return errors;
    }
    if (typeof def.name !== "string" || !def.name.trim()) {
        errors.push("ad zorunlu");
    } else {
        if (!AGENT_NAME_RE.test(def.name)) {
            errors.push(`"${def.name}" geçersiz ad: yalnız küçük harf, rakam ve tire kullanın`);
        }
        if (def.name.length > OPENCODE_NAME_MAX) errors.push("ad 64 karakteri aşamaz");
    }
    if (typeof def.description !== "string" || !def.description.trim()) errors.push("açıklama zorunlu");
    if (def.body != null && typeof def.body !== "string") errors.push("gövde metin olmalı");
    if (def.model != null && typeof def.model !== "string") errors.push("model metin olmalı");
    if (def.tools != null) {
        if (!Array.isArray(def.tools)) errors.push("tools bir dizi olmalı");
        else if (def.tools.some((tool) => typeof tool !== "string" || !tool.trim())) {
            errors.push("tools yalnız boş olmayan metinler içermeli");
        }
    }
    if (def.permissions != null) {
        if (typeof def.permissions !== "object" || Array.isArray(def.permissions)) {
            errors.push("permissions nesne olmalı");
        } else {
            for (const key of ["allow", "deny"]) {
                const value = def.permissions[key];
                if (value != null && (!Array.isArray(value) || value.some((item) => typeof item !== "string"))) {
                    errors.push(`permissions.${key} metin dizisi olmalı`);
                }
            }
        }
    }
    return errors;
}

// ── YAML / TOML kaçışlayıcıları ───────────────────────────────────────────────
// Frontmatter ve TOML yazan her adaptör buradan geçer; böylece tırnak/kaçış
// davranışı dört motorda aynı olur.

const YAML_SPECIAL_LEADS = "[{*&!|>'\"@`#%,?:-";
const YAML_RESERVED = new Set([
    "true", "false", "yes", "no", "on", "off", "null", "~",
    "True", "False", "Yes", "No", "On", "Off", "Null",
    "TRUE", "FALSE", "YES", "NO", "ON", "OFF", "NULL",
]);
const YAML_IMPLICIT_NUMBER = /^[-+]?\.?[0-9]|^[-+]?\.(?:inf|Inf|INF|nan|NaN|NAN)$/;

export function yamlScalar(value) {
    const s = String(value == null ? "" : value).replace(/\n/g, " ");
    const first = s.slice(0, 1);
    const needsQuote = s === ""
        || s !== s.trim()
        || YAML_SPECIAL_LEADS.includes(first)
        || s.includes(": ")
        || s.includes(" #")
        || /^[0-9]/.test(first)
        || YAML_IMPLICIT_NUMBER.test(s)
        || YAML_RESERVED.has(s);
    if (!needsQuote) return s;
    return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

const TOML_EXTRA_CTRL_RE = /[\x00-\x07\x0b\x0e-\x1f\x7f]/g;

export function escapeTomlBasic(value) {
    return String(value == null ? "" : value)
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"')
        .replace(/\u0008/g, "\\b")
        .replace(/\f/g, "\\f")
        .replace(/\n/g, "\\n")
        .replace(/\r/g, "\\r")
        .replace(TOML_EXTRA_CTRL_RE, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

export function escapeTomlMultiline(value) {
    return String(value == null ? "" : value)
        .replace(/\\/g, "\\\\")
        .replace(/"""+/g, '\\"\\"\\"')
        .replace(/\u0008/g, "\\b")
        .replace(/\f/g, "\\f")
        .replace(/\r(?!\n)/g, "\\r")
        .replace(TOML_EXTRA_CTRL_RE, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
}
