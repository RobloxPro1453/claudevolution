# core/adapters — dört motora tek kaynak ajan

Bir ajanı bir kez yazıp dört motorda çalıştırmak için küçük, bağımlılıksız bir derleyici.
Girdi **kanonik tanım**dır:

```js
{ name, description, tools, model, body, permissions }
```

- `name`: küçük harf, rakam ve tire (`[a-z0-9-]+`); OpenCode'da en çok 64 karakter.
- `description`: zorunlu, tek satırlık amaç.
- `tools`: Claude araç adlarından oluşan dizi. **Alan yoksa** kısıtsız, **`[]` ise** hiçbir araç yok.
- `model`: `fable | opus | sonnet | haiku | inherit` ya da hedefe özgü açık kimlik.
- `body`: ajanın sistem istemi (Markdown).
- `permissions`: isteğe bağlı `{ allow, deny }`; `allow` listesi `tools`ın yerine geçer,
  `deny` var olan listeyi süzer.

Her adaptör iki işlev döndürür: `validate(def)` Türkçe hata metinleri dizisi (boş = geçerli),
`render(def)` ise `{ platform, files: [{ path, content }], warnings }`. `render` geçersiz
tanımda açık bir Türkçe hatayla durur ve dosya sistemine yazmaz; yolu çağıran belirler.

## Biçim farkları

| Motos | Dosya | Biçim | Araç/izin taşıyıcısı |
|---|---|---|---|
| Claude Code | `.claude/agents/<ad>.md` | Markdown + YAML | `tools:` listesi |
| Antigravity | `.antigravity/plugins/<plugin>/plugin.json` + `agents/<ad>.md` | JSON + Markdown/YAML | `tools:` (agy-yerel adlar), `subagent: true` |
| Codex CLI | `.codex/agents/<ad>.toml` | TOML | `sandbox_mode` (araç listesi yok) |
| OpenCode | `.opencode/agents/<ad>.md` | Markdown + YAML | `permission:` bloğu, `mode: subagent` |

## Model eşlemesi

| Kanonik | Claude | Codex | Antigravity | OpenCode |
|---|---|---|---|---|
| `fable` / `opus` | aynı | `gpt-5.5` | `pro` | `anthropic/claude-*` |
| `sonnet` / `haiku` | aynı | `gpt-5.4-mini` | `pro` / `flash` | `anthropic/claude-*` |
| `inherit` | `inherit` | `gpt-5.5` | `inherit` | `anthropic/claude-sonnet-5` |

Codex açık `gpt-*` kimliğini kabul eder. OpenCode çıktısı **zorunlu** olarak
`provider/model-id` biçimindedir; çıplak takma ad hata verir. Antigravity yalnız
`inherit | flash | pro` katmanlarını kabul eder. Claude açık model kimliğini olduğu gibi geçirir.

## İzin çevirisi

- **Claude:** `tools` listesi olduğu gibi yazılır; alan yoksa hiç yazılmaz.
- **Codex:** liste yoksa `workspace-write`; liste yalnız
  `Read/Glob/Grep/WebFetch/WebSearch` ise (ya da `[]`) `read-only`; karışıksa `workspace-write`.
  Gövdedeki "the Read tool" gibi ifadeler eylem fiiline çevrilir.
- **OpenCode:** 16 izin anahtarı `allow/deny` olarak yazılır. `tools` yoksa blok yok (kısıtsız),
  `[]` ise `skill` ve `task` dışındaki her şey `deny`; açık listede eşlenenler ve `skill/task`
  `allow`, kalanı `deny`. Yalnız MCP araçları varsa blok kurulmaz (MCP kendi ayarıyla gelir).
- **Antigravity:** `Read→view_file`, `Edit→replace_file_content`, `Write→write_file`,
  `Bash→run_command`, `Grep→grep_search`, `Agent/Task→invoke_subagent`.

## Sınırlar

- **Codex gövdesi:** 7400 baytlık güvenli tavan; 8192 baytlık gerçek sınırın altında pay bırakır.
  Aşan gövde `## ` başlıklarından, yalnız kod çiti dışında, bölünür; artık
  `<ad>.references.md` dosyasına gider ve ana gövdeye işaret notu eklenir. Bölme UTF-8 kod
  noktası sınırına oturur, çok baytlı karakteri ortadan kesmez.
- **Antigravity komutları:** `$ARGUMENTS` yer tutucusu `{{args}}` olur; başka şablon
  değişkeni çevrilmez. `plugin.json` adı `def.plugin`den gelir, yoksa `local` kullanılır.
- **OpenCode adı:** `[a-z0-9]+(-[a-z0-9]+)*`, en çok 64 karakter; `__` ve büyük harf reddedilir.
- **Ortak:** ağ yok, dosya yazımı yok, rastgelelik/saat yok — aynı girdi her zaman aynı
  çıktıyı verir. Gizli bilgi ve kişisel yol üretilmez; örneklerde `<proje>`, `<ad>`, `<plugin>`
  kullanılır.
- Gövde boşsa `description` yedek olarak kullanılır. `permissions.deny`, `allow` ya da
  `tools` listesi yoksa tek başına kısıtlama üretmez.
