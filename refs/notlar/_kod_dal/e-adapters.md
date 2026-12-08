# e-adapters raporu — `core/adapters/`

## Değişen dosyalar (yalnız kendi listem)

- `core/adapters/capabilities.js` (335 satır)
- `core/adapters/claude.js` (47)
- `core/adapters/antigravity.js` (65)
- `core/adapters/codex.js` (148)
- `core/adapters/opencode.js` (72)
- `core/adapters/README.md` (55)
- `tests/adapters.test.js` (YENİ, 240)

Git komutu çalıştırılmadı; başka dosyaya dokunulmadı.

## Export sözleşmeleri

### `capabilities.js`

| Export | İmza / değer | Not |
|---|---|---|
| `PLATFORMS` | `["claude","antigravity","codex","opencode"]` | sıra sabit |
| `CLAUDE_TOOLS` | `string[]` | kanonik araç sözlüğü |
| `READ_ONLY_TOOLS` | `["Read","Glob","Grep","WebFetch","WebSearch"]` | Codex sandbox temeli |
| `AGENT_NAME_RE` | `/^[a-z0-9][a-z0-9-]*$/` | Claude/Codex/Antigravity |
| `OPENCODE_NAME_RE` | `/^[a-z0-9]+(-[a-z0-9]+)*$/` | OpenCode |
| `OPENCODE_NAME_MAX` | `64` | |
| `OPENCODE_PERMISSIONS` | 16 anahtar | `read…doom_loop` |
| `TOOL_TO_PERMISSION` | Claude aracı → OpenCode anahtarı | |
| `TOOL_NAME_MAPS` | `{ claude, codex, antigravity, opencode }` | gövde çevirisi |
| `MODEL_ALIASES` | platform → takma ad tablosu | |
| `CAPABILITIES` | platform → `{ displayName, nativeTools, permissionKeys, modelAliases, files, notes }` | matris |
| `assertPlatform(platform)` | `void` / `Error` | |
| `resolveModel(platform, alias)` | `string` | hatalar Türkçe |
| `mapToolName(platform, tool)` | `string` | eşlenmeyen aynen |
| `permissionsFor(platform, tools)` | Claude/Antigravity `string[]|null`, Codex `{sandbox_mode}`, OpenCode `object` | `tools=null` = alan yok |
| `canonicalTools(def)` | `string[]|null` | `permissions.allow/deny` uygular |
| `definitionErrors(def)` | `string[]` | boş = geçerli |
| `yamlScalar`, `escapeTomlBasic`, `escapeTomlMultiline` | `string` | ortak kaçışlayıcılar |

Model kararları:
- Codex: `fable|opus|inherit → gpt-5.5`, `sonnet|haiku → gpt-5.4-mini`; açık `gpt-*` geçer, diğeri hata.
- OpenCode: bilinen takma adlar `anthropic/claude-*` tam kimliğine çevrilir; bilinmeyen çıplak ad
  `provider/model-id` hatası verir; `provider/model-id` olduğu gibi geçer.
- Antigravity: yalnız `inherit|flash|pro` üretir; bilinen Claude takma adları `pro`/`flash`a düşer.
- Claude: takma adlar aynı; açık kimlik olduğu gibi; boş `inherit`.

`permissionsFor` semantiği:
- Claude: `tools` listesi (yoksa `null`, `[]` kilitli).
- Antigravity: agy-yerel adlara çevrilmiş liste.
- Codex: `null` → `workspace-write`; `[]` veya yalnız okuma araçları → `read-only`; karışık → `workspace-write`.
- OpenCode: `null` → `{}` (blok yok); `[]` → `skill/task` allow, diğer 14 deny;
  açık liste → eşlenenler + `skill/task` allow, kalan deny; yalnız MCP → `{}`.

### Adaptörler (`claude.js`, `antigravity.js`, `codex.js`, `opencode.js`)

Her biri:
- `validate(def): string[]` — Türkçe hata metinleri; boş dizi geçerli.
- `render(def): { platform, files: [{ path, content }], warnings: string[] }` —
  geçersizse `Error("<Platform> adaptörü: …")`; dosya yazmaz (yolu çağıran yazar).

Kanonik tanım: `{ name, description, tools, model, body, permissions }`.
`tools`: `undefined/null` = alan yok (kısıtsız), `[]` = kilitli, dizi = allowlist.
`permissions`: `{ allow?: string[], deny?: string[] }`; `allow` `tools` yerine geçer, `deny` süzer.
`body` boşsa `description` yedek olur.

Üretilen yollar:
- Claude: `.claude/agents/<ad>.md` (Markdown + YAML frontmatter).
- Antigravity: `.antigravity/plugins/<plugin>/plugin.json` + `agents/<ad>.md`;
  `plugin = def.plugin || "local"`; `subagent: true`; `$ARGUMENTS → {{args}}`.
- Codex: `.codex/agents/<ad>.toml`; `sandbox_mode`; taşma varsa
  `.codex/agents/<ad>.references.md` ve gövdede işaret notu.
- OpenCode: `.opencode/agents/<ad>.md`; `mode: subagent`, `permission:` bloğu.

### Codex bölme yardımcıları (test/ileri kullanım için export)

- `SKILL_BODY_CAP = 7400` (8192 bayt gerçek tavanın altında).
- `rewriteBodyForCodex(body)` — "the Read tool" → eylem fiili.
- `splitBodyFenceAware(body)` — yalnız çit dışındaki `## ` başlıklarından böler.
- `utf8SafeCut(buffer, cap)` — UTF-8 kod noktası + yakın satır sonu.
- `splitBodyIfOversized(body, cap)` — `{ head, overflow }`; pointer notu tavan içinde.

## Test

Komut:
`node -e "import('./tests/adapters.test.js').then(async()=>{const {runAll}=await import('./tests/harness.js');process.exit((await runAll())?1:0)})"`

Sonuç: **31/31 test geçti (0.0 sn)**. Kapsam: model eşlemesi, araç adı çevirisi, izin matrisi,
Codex TOML/sandbox/çit bölme/UTF-8 kesme/render'da taşma dosyası, OpenCode ad doğrulama,
Antigravity `{{args}}` + `plugin.json`, determinizm, geçersiz ad reddi, Türkçe hata.

## Bilinen eksikler / ana ajanın yapması gerekenler

1. **`tests/run.js` listesine `"adapters"` eklenmeli.** Dosya benim yazma alanım dışında;
   `run.js:6` sabit listesinde `adapters` yok, yoksa yeni test tam takımda koşmaz.
2. Adaptörler dosya **yazmaz**; `files[].path` göreli yoldur, çağıran proje köküne yazmalı.
   Bilinçli sözleşme (ağ yok, gizli/kişisel yol yok, deterministik).
3. Codex taşma dosyası adı `.codex/agents/<ad>.references.md` seçildi. Kaynak Python
   `references/details.md` kullanıyor; ajan TOML'unda yan dosya adı net olsun diye böyle.
   İstenirse ana ajan tek satırla değiştirebilir (`codex.render` içindeki `files.push`).
4. `permissions` yalnız `allow/deny` kabul eder; platforma özgü ham `permission:` bloğu
   override'ı yok. Antigravity/OpenCode'a özel elle ince ayar gerekirse genişletilmeli.
5. Antigravity model tablosunda `flash`/`pro` doğrudan girdi olarak da kabul edilir;
   çıktı sözleşmesi yine yalnız `inherit|flash|pro`.
6. Model kimlikleri (`anthropic/claude-*`, `gpt-5.5`, `gpt-5.4-mini`) kaynak matristen
   alındı; model kataloğu değişirse `MODEL_ALIASES` güncellenmeli.

## Doğrulanamadı

- Gerçek CLI'lerle (Claude/Codex/agy/opencode) uçtan uca kurulum/çalıştırma yapılmadı;
  yalnız biçim sözleşmesi ve birim testleri doğrulandı.
- `refs` Python adaptörlerindeki komut/beceri tarafı bu kapsamda taşınmadı (yalnız ajan).
