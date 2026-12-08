# R89 İnceleme Notu: `claude-code-templates`

- **Kaynak:** `refs/yenirefs/claude-code-templates` (10.522 dosya; dev katalog — örneklemeli tarama)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2025 Daniel (San) Ávila) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `yetenekler/` ve `ofis/` için sürümlü, içerik-hash'li katalog API'si; mevcut Claude kancalarını envanterleyen tarayıcı; kanca kurulumunda birleştirme/geriye dönük biçim dönüşümü ve şablon bileşimi.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır / Sayı | İşlev | Durum |
|---|---:|---|---|
| `cli-tool/src/catalog-lookup.js` | 295 | Katalog API v1 üzerinden ad çözümleme, Levenshtein önerisi, deterministik arama puanı | **kullan (MIT)** |
| `cli-tool/src/hook-scanner.js` | 468 | `settings.json` kancalarını `PreToolUse`/`PostToolUse`/`Notification`/`Stop` olarak çıkarır, insan-okur açıklama üretir | **kullan (MIT)** |
| `cli-tool/src/index.js` | 2.797 | Kanca kurulumu: 4 kapsam, mevcut ayarla birleştirme, eski biçim dönüşümü, `.py`/`.sh` eşlik dosyaları | **kullan (MIT, seçmeli bölüm 937-1251)** |
| `scripts/catalog_api_v1.py` | 341 | Katalog API v1: `catalog.json`, `version.json`, `changes.json`, şema doğrulama, içerik-hash farkı | **kullan (MIT)** |
| `cli-tool/src/templates.js` | 175 | Dil/framework/komut seçiminden dosya planı bileşimi | **desen (şablonlar emekli)** |
| `cli-tool/components/hooks/HOOK_PATTERNS_COMPRESSED.json` | 3.484 B | 9 hazır kanca deseni + gerekli alanlar + ortam değişkenleri | **kullan (MIT)** |
| `cli-tool/components/hooks/automation/agents-md-loader.json` | 17 | `SessionStart` kancası örneği (`startup|resume`, 30 sn timeout) | **kullan (MIT)** |
| `cli-tool/components/{agents,commands,mcps,settings,skills,...}` | 7.637 dosya | Katalog verisi (400+ ajan, 890+ beceri vb.) | **atla (veri; tamamı okunmadı, örneklem yeterli)** |
| `dashboard/` | 2.490 dosya | Astro/Cloudflare site ve API rotaları | **atla (site katmanı; bu görev katalog/kanca düzeniyle sınırlı)** |
| `cli-rust/` | 21 dosya | Rust limanı | **atla (`CLAUDE.md`e göre backlog, dokunulmuyor)** |
| `docs/`, `docs-site/`, `cloudflare-workers/` | 133 + 39 + 55 | Eski statik site, Mintlify, worker'lar | **atla (katalog üretimiyle dolaylı ilgili)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Sürümlü katalog + içerik-hash değişim akışı (`scripts/catalog_api_v1.py:31-252`):**
   - Exact sabitler: `SCHEMA_VERSION = '1.2.0'`, `CHANGES_LIMIT = 2000`, `MAX_REMOVALS_PER_RUN = 100`, `MAX_UPDATES_PER_RUN = 300`.
   - `to_v1()` her bileşene `id`, `type`, `install.args`, `urls`, `contentHash` üretir; `build_components()` yinelenen `id`'de hata atar.
   - `build_changes()` yalnız `contentHash` değişenleri "updated", kaybolan `id`'leri "removed" sayar; tek çalıştırmada eşik aşılırsa toplu silme/güncelleme kaydı atılmaz (yarım katalog koruması).
   - `_previous_generated_at()` içerik değişmediyse eski `generatedAt`'i korur; çıktı bayt-özdeş kalır, boş commit/deploy olmaz.
   - `yetenekler/` için doğrudan desen: `version.json` (sha256 + sayımlar) ile yoklama, `changes.json` ile artımlı indeks tazeleme, `contentHash` ile önbellek anahtarlama.

2. **Ad çözümleme + deterministik arama (`cli-tool/src/catalog-lookup.js:23-196`):**
   - `LOOKUP_TIMEOUT_MS = 6000`; `CATALOG_TYPES` CLI tekili → API çoğulu eşlemesi (`agent→agents`, `hook→hooks`, `skill→skills`, ...).
   - `resolveName()` önce tam `installPath`, sonra tekil `name` eşleşmesi; birden çok eşleşme `ambiguous`, hiç yoksa `suggest()`.
   - `suggest()`: `maxDistance = max(2, floor(len/3))`; Levenshtein; skor `a.score - b.score || id` ile deterministik.
   - `scoreComponent()`: kelime adı birebir 10, ad içinde 7, yol 5, anahtar 4, anahtar içinde 3, açıklama 1; tam ad eşleşmesi +20. İndirme sayısı sıralamaya **girmez** (sponsorluk/popülerlik sırayı bozamaz).
   - Her arama `best effort`: katalog yüklenemezse kurulum yazılan adla devam eder.

3. **Kanca tarayıcı ve açıklama tablosu (`cli-tool/src/hook-scanner.js:9-220`):**
   - `getHooksFromSettings()` dört olayı gezer: `PreToolUse`, `PostToolUse`, `Notification`, `Stop`; kimlik `${önek}-${index}-${hookIndex}`.
   - Varsayılan seçim: `PreToolUse`/`PostToolUse`/`Stop` `checked: true`, `Notification` `checked: false`.
   - `getHookDescription()` komut metninde `jq -r` + `bash-command-log`, `console\.log`, `print(`, `fmt.Print`, `npm audit`, `prettier --write`, `cargo clippy` gibi kalıpları sırayla eşleyip insan-okur etiket üretir.
   - Ofis için değer: mevcut `.claude/settings.json` kancalarını LLM'siz envanterleme ve "hangi kanca ne yapıyor" özeti.

4. **Kanca kurulumunda kapsam/birleştirme/geriye dönük biçim (`cli-tool/src/index.js:937-1251`):**
   - Dört kapsam: `user` (`~/.claude/settings.json`), `project` (`.claude/settings.json`), `local` (`.claude/settings.local.json`, varsayılan), `enterprise` (`/Library/Application Support/ClaudeCode`, `/etc/claude-code`, `C:\ProgramData\ClaudeCode` — platforma göre `managed-settings.json`).
   - `description` alanı yazmadan önce silinir; aynı olayda dizi varsa `concat`, eski string biçimi `{matcher:"*", hooks:[{type:"command", command}]}` sarmalına çevrilir.
   - Kancaya eşlik eden `.py`/`.sh` dosyaları `.claude/hooks/` altına `0o755`, diğerleri `0o644` ile yazılır.
   - Not: gerçek kod "çakışma" tespiti yapmıyor (boş `conflicts` dizisi); yorum satırı "array formatı çoklu kancayı doğal destekler" diyor.

5. **Sıkıştırılmış kanca taksonomisi (`cli-tool/components/hooks/HOOK_PATTERNS_COMPRESSED.json:1`):**
   - 9 desen: `logging`, `backup`, `format`, `git`, `notify`, `test`, `build`, `security`, `protect`.
   - `required_fields: ["description","hooks"]`, `structure: "ALWAYS_USE_ARRAYS_FOR_EVENTS"`.
   - Ortam sözleşmesi: `CLAUDE_TOOL_NAME`, `CLAUDE_TOOL_FILE_PATH`, `CLAUDE_PROJECT_DIR`.
   - `protect` deseni `Edit|Write` öncesi `/etc/*`, `*prod*config*`, `/node_modules/*` gibi yolları reddeder (`exit 1`).

6. **Şablon bileşimi (`cli-tool/src/templates.js:4-160`):**
   - `TEMPLATES_CONFIG`: `common`, `javascript-typescript`, `python`, `ruby`; `rust` ve `go` `comingSoon: true`.
   - `getTemplateConfig()` taban dosyaları kopyalar, framework `additionalFiles`'ı `concat` eder, seçilen komutları `getCommandsForLanguageAndFramework()` ile süzer.
   - Not: `CLAUDE.md` bu şablonların **emekli** olduğunu söylüyor (0 indirme, bakım yok); yalnız bileşim deseni alınmalı.

## 3. Hasat Kimlikleri
- `R89-001`..`R89-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-075` (`katalog-surum-feed`), `BA-076` (`kanca-envanteri-tara`)
