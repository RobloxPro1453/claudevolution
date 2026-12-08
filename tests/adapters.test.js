// Adaptör sözleşmeleri: model eşlemesi, araç/izin çevirisi, biçim üretimi ve determinizm.
// Yalnız yerel, ağsız ve bağımlılıksız; harness deseni kullanılır.
import { Buffer } from "node:buffer";
import { test, eq, ok, throws } from "./harness.js";
import {
    CAPABILITIES,
    PLATFORMS,
    canonicalTools,
    definitionErrors,
    mapToolName,
    permissionsFor,
    resolveModel,
} from "../core/adapters/capabilities.js";
import * as claude from "../core/adapters/claude.js";
import * as antigravity from "../core/adapters/antigravity.js";
import * as codex from "../core/adapters/codex.js";
import * as opencode from "../core/adapters/opencode.js";

const def = (over = {}) => ({
    name: "demo-agent",
    description: "Demo ajan",
    tools: ["Read", "Grep"],
    model: "sonnet",
    body: "Use the Read tool. Then read `Grep` output.",
    ...over,
});

// ── Model eşlemesi ───────────────────────────────────────────────────────────

test("model: Codex fable/opus/inherit gpt-5.5, sonnet/haiku gpt-5.4-mini", () => {
    eq(resolveModel("codex", "fable"), "gpt-5.5");
    eq(resolveModel("codex", "opus"), "gpt-5.5");
    eq(resolveModel("codex", "inherit"), "gpt-5.5");
    eq(resolveModel("codex", "sonnet"), "gpt-5.4-mini");
    eq(resolveModel("codex", "haiku"), "gpt-5.4-mini");
});

test("model: Codex açık gpt kimliğini geçirir, bilinmeyen takma adı reddeder", () => {
    eq(resolveModel("codex", "gpt-5.5"), "gpt-5.5");
    throws(() => resolveModel("codex", "bilinmeyen"), /takma adı bilinmiyor/, "codex");
});

test("model: OpenCode bilinen takma adı provider/model-id yapar", () => {
    eq(resolveModel("opencode", "sonnet"), "anthropic/claude-sonnet-5");
    eq(resolveModel("opencode", "fable"), "anthropic/claude-fable-5");
    eq(resolveModel("opencode", "openai/gpt-5.5"), "openai/gpt-5.5");
});

test("model: OpenCode çıplak bilinmeyen adı reddeder (provider/model-id zorunlu)", () => {
    throws(() => resolveModel("opencode", "gpt-5"), /provider\/model-id/, "opencode");
});

test("model: Antigravity yalnız inherit/flash/pro üretir", () => {
    eq(resolveModel("antigravity", "sonnet"), "pro");
    eq(resolveModel("antigravity", "haiku"), "flash");
    eq(resolveModel("antigravity", "inherit"), "inherit");
    eq(resolveModel("antigravity", "flash"), "flash");
    throws(() => resolveModel("antigravity", "gpt-5.5"), /inherit\|flash\|pro/, "antigravity");
});

test("model: Claude takma adı aynı kalır, açık kimlik geçer, boş inherit olur", () => {
    eq(resolveModel("claude", "fable"), "fable");
    eq(resolveModel("claude", "claude-sonnet-5"), "claude-sonnet-5");
    eq(resolveModel("claude", ""), "inherit");
});

test("model: bilinmeyen platform açık hata verir", () => {
    throws(() => resolveModel("cursor", "sonnet"), /Bilinmeyen platform/, "platform");
});

// ── Araç adı ve izin matrisi ─────────────────────────────────────────────────

test("araç: Codex eylem fiili, Antigravity agy-yerel, OpenCode küçük harf", () => {
    eq(mapToolName("codex", "Read"), "open the file");
    eq(mapToolName("antigravity", "Read"), "view_file");
    eq(mapToolName("antigravity", "Task"), "invoke_subagent");
    eq(mapToolName("opencode", "Bash"), "bash");
    eq(mapToolName("claude", "Read"), "Read");
    eq(mapToolName("codex", "Bilinmeyen"), "Bilinmeyen");
});

test("izin: Codex sandbox_mode yalnız okuma araçlarında read-only", () => {
    eq(permissionsFor("codex", null), { sandbox_mode: "workspace-write" });
    eq(permissionsFor("codex", []), { sandbox_mode: "read-only" });
    eq(permissionsFor("codex", ["Read", "Grep", "WebSearch"]), { sandbox_mode: "read-only" });
    eq(permissionsFor("codex", ["Read", "Bash"]), { sandbox_mode: "workspace-write" });
});

test("izin: OpenCode tools yoksa blok yok, boş liste kilitli", () => {
    eq(permissionsFor("opencode", null), {});
    const locked = permissionsFor("opencode", []);
    eq(Object.keys(locked).length, 16, "16 anahtar");
    eq(locked.skill, "allow");
    eq(locked.task, "allow");
    eq(locked.read, "deny");
    eq(locked.bash, "deny");
});

test("izin: OpenCode açık liste eşlenenleri ve skill/task'ı açar, kalanı kapatır", () => {
    const block = permissionsFor("opencode", ["Read", "Grep"]);
    eq(Object.keys(block).length, 16, "16 anahtar");
    eq(block.read, "allow");
    eq(block.grep, "allow");
    eq(block.skill, "allow");
    eq(block.task, "allow");
    eq(block.bash, "deny");
    eq(block.write, "deny");
    eq(permissionsFor("opencode", ["mcp__tool"]), {}, "yalnız MCP: blok yok");
});

test("izin: Claude ve Antigravity araç listesini taşır", () => {
    eq(permissionsFor("claude", null), null);
    eq(permissionsFor("claude", []), []);
    eq(permissionsFor("antigravity", ["Read", "Bash"]), ["view_file", "run_command"]);
    eq(permissionsFor("antigravity", null), null);
});

test("izin: permissions.allow tools yerine geçer, deny süzer", () => {
    eq(canonicalTools({ tools: ["Read"], permissions: { allow: ["Read", "Bash"] } }), ["Read", "Bash"]);
    eq(canonicalTools({ tools: ["Read", "Bash"], permissions: { deny: ["Bash"] } }), ["Read"]);
    eq(canonicalTools({}), null);
    eq(canonicalTools({ tools: [] }), []);
});

// ── Ortak doğrulama ──────────────────────────────────────────────────────────

test("doğrulama: eksik ad/açıklama Türkçe hata üretir", () => {
    const errors = definitionErrors({ tools: [], body: "x" });
    ok(errors.some((e) => e.includes("ad zorunlu")), "ad");
    ok(errors.some((e) => e.includes("açıklama zorunlu")), "açıklama");
    eq(definitionErrors(def()), []);
});

test("doğrulama: geçersiz ad ve bozuk tools reddedilir", () => {
    ok(claude.validate(def({ name: "Demo_Agent" })).some((e) => e.includes("geçersiz ad")));
    ok(claude.validate(def({ tools: "Read" })).some((e) => e.includes("tools bir dizi")));
    ok(claude.validate(def({ body: 5 })).some((e) => e.includes("gövde metin")));
});

// ── Claude ───────────────────────────────────────────────────────────────────

test("Claude: Markdown + YAML frontmatter ve body", () => {
    const out = claude.render(def());
    eq(out.files.length, 1);
    eq(out.files[0].path, ".claude/agents/demo-agent.md");
    const text = out.files[0].content;
    ok(text.startsWith("---\n"), "frontmatter açar");
    ok(text.includes("name: demo-agent"), "ad");
    ok(text.includes("tools:\n  - Read\n  - Grep"), "araç listesi");
    ok(text.includes("Use the Read tool."), "gövde korunur");
});

// ── Codex ────────────────────────────────────────────────────────────────────

test("Codex: TOML ajan; sandbox_mode ve model eşlemesi", () => {
    const out = codex.render(def({ model: "haiku" }));
    eq(out.files[0].path, ".codex/agents/demo-agent.toml");
    const text = out.files[0].content;
    ok(text.includes('name = "demo-agent"'), "ad");
    ok(text.includes('model = "gpt-5.4-mini"'), "model");
    ok(text.includes("sandbox_mode = \"read-only\""), "sandbox");
    ok(text.includes("developer_instructions = "), "gövde");
    ok(text.includes("open the file"), "araç adı eylem fiiline çevrildi");
});

test("Codex: yazma aracı varsa sandbox workspace-write", () => {
    const text = codex.render(def({ tools: ["Read", "Bash"] })).files[0].content;
    ok(text.includes('sandbox_mode = "workspace-write"'), "workspace-write");
});

test("Codex: çit içindeki ## başlığı bölme noktası değildir", () => {
    const body = "Giriş\n## Bir\nmetin\n```js\n## kod başlığı\n```\n## İki\nson\n";
    const sections = codex.splitBodyFenceAware(body);
    eq(sections.length, 3, "üç bölüm");
    ok(sections[1].includes("## kod başlığı"), "çit içi başlık aynı bölümde");
    ok(sections[2].startsWith("## İki"), "gerçek başlık yeni bölüm");
});

test("Codex: 8 KB üstü gövde bölünür, taşan bölüm ayrı dosyaya gider", () => {
    const big = "## A\n" + "a".repeat(300) + "\n\n## B\n" + "b".repeat(300) + "\n\n## C\n" + "c".repeat(300) + "\n";
    const { head, overflow } = codex.splitBodyIfOversized(big, 900);
    ok(Buffer.byteLength(head, "utf8") <= 900, "baş gövde tavana sığar");
    ok(head.includes("references.md"), "işaret notu");
    ok(overflow != null && overflow.includes("## C"), "taşan bölüm C");
    ok(!overflow.includes("## B"), "B başta kaldı");
});

test("Codex: UTF-8 kesme çok baytlı karakteri bozmaz", () => {
    const body = "## Başlık\n" + "ş".repeat(400);
    const { head } = codex.splitBodyIfOversized(body, 200);
    ok(Buffer.byteLength(head, "utf8") <= 200, "bayt tavanı");
    ok(!head.includes("\uFFFD"), "bozuk karakter yok");
    ok(head.includes("Başlık"), "başlık korunur");
});

test("Codex: büyük gövde render'da ikinci dosya ve uyarı üretir", () => {
    const body = "## A\n" + "a".repeat(4000) + "\n\n## B\n" + "b".repeat(4000);
    const out = codex.render(def({ body }));
    eq(out.files.length, 2, "iki dosya");
    ok(out.files[1].path.endsWith(".references.md"), "taşma dosyası");
    eq(out.warnings.length, 1, "tek uyarı");
});

// ── OpenCode ─────────────────────────────────────────────────────────────────

test("OpenCode: permission bloğu ve mode: subagent", () => {
    const out = opencode.render(def());
    eq(out.files[0].path, ".opencode/agents/demo-agent.md");
    const text = out.files[0].content;
    ok(text.includes("mode: subagent"), "mod");
    ok(text.includes("permission:"), "izin bloğu");
    ok(text.includes("  read: allow"), "read allow");
    ok(text.includes("  bash: deny"), "bash deny");
    ok(text.includes('model: anthropic/claude-sonnet-5'), "tam model kimliği");
});

test("OpenCode: geçersiz ad (büyük harf/alt çizgi/uzun) reddedilir", () => {
    ok(opencode.validate(def({ name: "Demo_Agent" })).some((e) => e.includes("OpenCode adı geçersiz")));
    ok(opencode.validate(def({ name: "a".repeat(65) })).some((e) => e.includes("64")));
    throws(() => opencode.render(def({ name: "Bad" })), /OpenCode adaptörü/, "ad");
});

test("OpenCode: tools yoksa permission bloğu yazılmaz", () => {
    const text = opencode.render(def({ tools: null })).files[0].content;
    ok(!text.includes("permission:"), "blok yok");
    ok(text.includes("mode: subagent"), "mod var");
});

// ── Antigravity ──────────────────────────────────────────────────────────────

test("Antigravity: plugin.json + subagent: true + tier model", () => {
    const out = antigravity.render({ ...def(), plugin: "demo" });
    eq(out.files.length, 2);
    eq(out.files[0].path, ".antigravity/plugins/demo/plugin.json");
    eq(out.files[1].path, ".antigravity/plugins/demo/agents/demo-agent.md");
    const plugin = JSON.parse(out.files[0].content);
    eq(plugin.name, "demo");
    const text = out.files[1].content;
    ok(text.includes("model: pro"), "sonnet -> pro");
    ok(text.includes("subagent: true"), "alt ajan");
    ok(text.includes("tools: [view_file, grep_search]"), "agy araç adları");
});

test("Antigravity: $ARGUMENTS -> {{args}}", () => {
    const text = antigravity.render(def({ body: "Şunu düzelt: $ARGUMENTS" })).files[1].content;
    ok(text.includes("Şunu düzelt: {{args}}"), "değişken çevrildi");
    ok(!text.includes("$ARGUMENTS"), "eski değişken kalmadı");
});

test("Antigravity: geçersiz model reddedilir", () => {
    throws(() => antigravity.render(def({ model: "gpt-5.5" })), /inherit\|flash\|pro/, "model");
});

// ── Determinizm ve matris ────────────────────────────────────────────────────

test("determinizm: aynı tanım dört motorda aynı çıktıyı verir", () => {
    for (const adapter of [claude, antigravity, codex, opencode]) {
        const a = adapter.render(def({ plugin: "demo" }));
        const b = adapter.render(def({ plugin: "demo" }));
        eq(a, b, a.platform);
    }
});

test("matris: dört platform, dosya biçimi ve izin anahtarları tanımlı", () => {
    eq(PLATFORMS, ["claude", "antigravity", "codex", "opencode"]);
    for (const platform of PLATFORMS) {
        const row = CAPABILITIES[platform];
        ok(row && row.displayName, platform + " adı");
        ok(row.files && row.files.agent, platform + " dosyası");
        ok(Array.isArray(row.nativeTools) && row.nativeTools.length > 0, platform + " araçları");
        ok(Array.isArray(row.permissionKeys) && row.permissionKeys.length > 0, platform + " izinleri");
    }
    eq(CAPABILITIES.opencode.permissionKeys.length, 16);
    ok(CAPABILITIES.codex.files.bodyCap >= 8192);
});

test("render: geçersiz tanım dosya üretmeden Türkçe hata verir", () => {
    throws(() => claude.render({ name: "", description: "" }), /Claude adaptörü:.*ad zorunlu/, "claude");
    throws(() => codex.render({ name: "a_b", description: "x" }), /Codex adaptörü:.*geçersiz ad/, "codex");
});
