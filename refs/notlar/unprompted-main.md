# R11 — `unprompted-main` İnceleme Notu

- **Depo:** `mocasus/unprompted-ai` `v4.3.3` (`refs/unprompted-main`)
- **Lisans:** **MIT** (`LICENSE:1-21`, Copyright © 2026 mocasus) — sıfır bağımlılıklı Node.js >=20 ESM (`node:` yerleşikleri), `claudevolution` ile %100 uyumlu!
- **Kapsam:** **137 / 137 dosya** (tüm çekirdek kod, şema, beceri, kural, manifest ve adaptörler okundu).
- **Özet Mimari:** AI ürünlerinin "ucuz mor şablon / slop" yerine cilalı, üretim kalitesinde çıkması için 67 kontrollü Yön Protokolü (25 otomatik tarama + 42 kanıt kontrolü), 7 WCAG-doğrulanmış arketip, WCAG 2.2 kontrast çözücü, 20 Telegram bot kontrolü + `BOT.md` sürüklenme köprüsü ve sıfır bağımlılıklı 6-araçlı stdio MCP sunucusu.

---

## Bulgular

### R11-001 — 0-Token 25 Otomatik UI/Metin/Erişilebilirlik/Hareket Kapısı, Dürüst `INCOMPLETE` Kararı ve 6-Kurallı Otomatik Düzeltici
- **Kaynak:** `skills/unprompted/scripts/slop-audit.mjs:13-127,179-225,262-1479,1550-1637`
- **Ne yapıyor:**
  - **Puanlama:** `score = clamp(0, 100, 100 - errors*12 - warnings*4)` (`>=90 A .. <60 F`).
  - **Dürüst karar makinesi (`L1356-1365`):** `PASS | PASS WITH WAIVERS | INCOMPLETE | FAIL`. Kanıt kontrolleri doğrulanmadıysa **asla `PASS` basmaz, `INCOMPLETE` döner**; `--strict` kipinde herhangi bir muafiyet/doğrulanmamış/kanıtsız N/A → `FAIL`.
  - **Süreli muafiyet motoru:** `@unprompted-waive <ID> scope:<line|file|page|project> reason:"..." expires:<tarih>` — gerekçesiz veya süresi geçmiş muafiyet `FAIL`.
  - **25 otomatik kontrol + kanıt destekli tarayıcılar:** AI mor gradyanları (`#6366f1/#8b5cf6/#a855f7/#ec4899`, `bg-clip-text`), tipografi tavanları (`>3` aile, `>4` ağırlık, `>6` boyut), tek-piksel boşluklar (`13/17/19px`), sparkle SVG / renkli ikon kutusu, `>1` sonsuz animasyon / `>2` easing, `>=3` `rounded-2xl+shadow` kart hapishanesi, `100vh`/`h-screen` (100dvh yok), 12 yasaklı pazarlama klişesi (`supercharge your`, `seamlessly integrate`, `game-changing` vb.), `lorem ipsum`/`john doe`/`acme corp`, markup emoji koltuk değnekleri (`✨🚀⚡🔥`), ASCII banner yorumları & emoji `console.log`, `outline-none` (`focus-visible` yok), başlık/landmark hiyerarşisi, etiketsiz input/ikon buton/img, `prefers-reduced-motion` eksikliği, `transition-all`, `hover:scale-105+`, dekoratif `blur-3xl` küre, kırık göreli link (`fs.existsSync`).
  - **6 deterministik otomatik düzeltme (`fixFileContent`, `L1550-1637`, `--dry-run`):** ASCII banner sil, emoji sil, `transition-all → transition-colors`, `hover:scale-*` sil, `outline-none` → `focus-visible:outline-2`, `h-screen/100vh → min-h-dvh/100dvh`.
- **Neden gerekli:** `claudevolution`'ın kapalı kutu fabrikası "Google kalitesinde cilalı ürün" hedefliyor; şu an `core/check/` yalnız masaüstü pencere/PNG/self-test denetliyor, 0-token UI/metin/a11y/slop kapısı ve otomatik düzelticisi yok.
- **Nasıl uyarlanır:** `core/check/ui-audit.js` olarak doğrudan port et (sıfır bağımlılık, ~50 ms) ve `core/delegate/verify.js` içine UI dosyaları değiştiğinde otomatik kapı olarak bağla.
- **Efor:** `S/M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R11-002 — WCAG 2.2 Kontrast Hesaplayıcı, CSS Token Denetçisi ve Ton-Koruyan İkili-Arama Hex Çözücü
- **Kaynak:** `skills/unprompted-a11y/scripts/contrast-check.mjs:1-281`
- **Ne yapıyor:** Tam WCAG 2.2 göreli parlaklık (`0.2126 R + 0.7152 G + 0.0722 B`), eşikler (`aaNormal >= 4.5`, `aaLarge >= 3.0`, `aaaNormal >= 7.0`), `:root` ve `[data-theme="dark"]` CSS token denetimi (`--fg-primary/secondary` vs `--bg-canvas/surface`, `--accent-fg` vs `--accent`) ve **HSL ton/doygunluğu koruyarak 28 adımlı ikili aramayla AA (`4.55`) / AAA (`7.05`) geçen en yakın hex'i otomatik hesaplayan çözücü** (`L117-156`)!
- **Neden gerekli:** Otonom fabrika kontrast hatası bulduğunda rastgele renk tahmin etmek yerine matematiksel olarak en yakın erişilebilir rengi kendisi çözebilir.
- **Nasıl uyarlanır:** `core/check/contrast.js` (281 satır, doğrudan port).
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R11-003 — 7 WCAG-Doğrulanmış Tasarım Arketipi, `DESIGN.md` Üretici/Doğrulayıcı/Çıkarıcı ve CSS/Tailwind v4/shadcn Dışa Aktarımı
- **Kaynak:** `skills/unprompted-direction/scripts/design-spec.mjs:16-465`; `unprompted.md:26-175`
- **Ne yapıyor:** 7 kontrast-doğrulanmış arketip (`atelier`, `ledger`, `press`, `instrument`, `nordic`, `brutalist`, `glass`), 6 bölümlü `DESIGN.md` şablonu + doğrulayıcısı (6 zorunlu bölüm + tüm token çiftlerinde WCAG AA), var olan HTML/CSS'ten renk/font çıkarıcı (`extractSpecFromSource`) ve düz CSS / Tailwind v4 `@theme` / shadcn/ui dışa aktarımı + 42 kanıt kontrolü (320/768/1440/1920 ekran görüntüleri, klavye tab-order, empty/loading/error durumları, 200% zoom).
- **Neden gerekli:** Otonom UI üretimi önceden seçilmiş bir `DESIGN.md` sözleşmesi olmadan jenerik mor/kart şablonuna kayıyor.
- **Nasıl uyarlanır:** `core/check/design-spec.js` + `skills/{tr,en}/desktop-design` & `skills/library/design-direction` içine entegre et (`cv stack` / `cv init` tasarım sözleşmesi).
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R11-004 — 20 Deterministik Telegram Bot Kontrolü (`TG-01..20`), `BOT.md` Doğrulayıcı (`BV-01..12`) ve Kod-Spec Sürüklenme Köprüsü (`SB-01..03`)
- **Kaynak:** `skills/unprompted-telegram/scripts/telegram-audit.mjs:1-796`; `skills/unprompted-telegram/assets/{miniapp-verify.mjs,keyboard-router.ts}`
- **Ne yapıyor:**
  - `score = max(0, 100 - errors*10 - warnings*4)` (`BLOCK | REVIEW | PASS`).
  - `TG-01..20`: `callback_data` >64 UTF-8 bayt (`TG-01`), kullanıcı girdisi sızması (`TG-02`), `callback_query`'de `answerCallbackQuery` eksikliği (`TG-03`), satır başı >3 / ekran başı >12 buton (`TG-04/05`), `http://` URL (`TG-06`), kodda gömülü bot token'ı (`TG-07`), webhook `secret_token` (`TG-08`), Mini App `ready()`/`themeParams`/`safe-area`/`initData` HMAC (`TG-09..13`), Stars `pre_checkout_query` & `telegram_payment_charge_id` idempotency (`TG-14/15`), Rich Message 10.3 throttle & fallback (`TG-16/17`), **`parse_mode` yakınında ham `${...}` enjeksiyonu (`TG-18`)**, döngü içi `sendMessage` 429/throttle eksikliği (`TG-20`).
  - `BOT.md` 13 bölüm doğrulama (`BV-01..12`) + `BOT.md`↔kod `callback_data` namespace sürüklenme köprüsü (`SB-01..03`).
- **Neden gerekli:** İki yönlü fayda: (1) `claudevolution`'ın kendi `core/autonomy/telegram.js` modülünü `TG-03/07/18/20` açısından sertleştirir; (2) fabrikanın üreteceği Telegram botları için hazır 0-token kalite kapısı verir.
- **Nasıl uyarlanır:** `core/autonomy/telegram.js` denetimi + `core/check/telegram-audit.js` + `skills/library/telegram-bot`.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R11-005 — Sıfır Bağımlılıklı 6-Araçlı Stdio MCP Sunucusu (`Content-Length` + NDJSON) ve Kilit-Adım Sürüm Senkronu (`sync-versions.mjs`)
- **Kaynak:** `mcp/server.mjs:1-400`; `scripts/sync-versions.mjs:11-122`; `gemini-extension.json`; `.claude-plugin/plugin.json`; `.codex-plugin/plugin.json`
- **Ne yapıyor:**
  - 400 satırlık sıfır bağımlılıklı JSON-RPC 2.0 stdio MCP sunucusu — hem `Content-Length` LSP çerçevelemesini hem satır-sonlu NDJSON'u destekler (`L347-393`).
  - `sync-versions.mjs`: 21 manifest/beceri/belge dosyasını `package.json` sürümüne tek komutla kilitler (`--check` CI kipi).
  - `gemini-extension.json` (`contextFileName: "AGENTS.md"`, `${extensionPath}` MCP şeması) Antigravity/Gemini CLI için doğrudan şablon.
- **Neden gerekli:** `claudevolution` ileride `cv mcp` eklediğinde `@modelcontextprotocol/sdk` bağımlılığı almadan 400 satır saf Node ile 4 platformun tamamına hizmet verebilir; `cv evolve` sürüm artışında çoklu manifest kaymasını `sync-versions` önler.
- **Nasıl uyarlanır:** `core/lib/mcp-stdio.js` şablonu (`cv mcp` için) ve `core/evolve/evolve.js` içine sürüm senkron denetimi.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (137 / 137 Dosya)

| Yol / Grup | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `LICENSE` | 1 | `kullan` | MIT doğrulandı (2026 mocasus). |
| `mcp/server.mjs` + `skills/unprompted/scripts/slop-audit.mjs` + `skills/unprompted-a11y/scripts/contrast-check.mjs` + `skills/unprompted-direction/scripts/design-spec.mjs` + `skills/unprompted-telegram/scripts/telegram-audit.mjs` | 5 | `kullan` | Sıfır bağımlılıklı 25-kontrol UI/slop tarayıcı + auto-fix, WCAG 2.2 hex çözücü, 7 arketip/DESIGN.md, 20 TG kontrolü, stdio MCP sunucu. |
| `skills/*/SKILL.md` (8) + `skills/unprompted/{assets/tokens.css,references/*.md}` (4) + `skills/unprompted-telegram/{assets/miniapp-verify.mjs,references/*.md}` (7) | 19 | `kullan` | 8 beceri + OKLCH token + HMAC doğrulayıcı + üretim kartları. |
| `package.json`, `cli/index.mjs`, `unprompted.md`, `GUIDE.md`, `AGENTS.md`, `rules/*` (2), `scripts/{install,sync-versions}.mjs` (2), `specs/*` (2), `adapters/*` (11), eklenti manifestleri (13), `action.yml`, `docs/DESIGN.md`, `skills/unprompted-telegram/assets/{keyboard-router.ts,miniapp-shell.html}` (2) | 39 | `desen` | Çoklu-host kurulum, `sync-versions --check`, `gemini-extension.json`, `BOT.md` spec düzeni. |
| `test/run-tests.mjs` + `test/fixtures/*` (7) + `skills/unprompted/assets/reference-patterns.html` (1) | 9 | `test` | Tüm 25 slop + 20 TG kuralını ve MCP gidiş-dönüşünü doğrulayan altın fixture ve testler. |
| Kök belgeler/CI/meta (18), `docs/` vitrin sitesi (5), `skills/unprompted/{.clawhubignore,VERSION}` (2), `assets/` + `docs/assets/` 39 görsel | 64 | `atla` | Pazarlama sitesi, 39 ikili görsel varlık, clawhub/glama/smithery paketleme. |

---

## En İyi 3 Alım
1. **0-token 25-kontrol UI/Slop/A11y kapısı + 6-kurallı otomatik düzeltici + dürüst `INCOMPLETE` kararı (`slop-audit.mjs`)** (`R11-001`).
2. **WCAG 2.2 ikili-arama ton-koruyan hex çözücü (`contrast-check.mjs`) + 7 WCAG-doğrulanmış arketip & `DESIGN.md` doğrulayıcı (`design-spec.mjs`)** (`R11-002`, `R11-003`).
3. **20-kurallı Telegram bot denetçisi (`TG-01..20`, `BOT.md`, `SB-01..03`) + 400 satırlık sıfır-bağımlılıklı stdio MCP iskeleti (`mcp/server.mjs`)** (`R11-004`, `R11-005`).

## Alınmayacaklar
- 13 farklı küçük pazar yeri manifesti (`.kimi-plugin`, `.qoder-plugin`, `glama.json`, `smithery.yaml`), v3'ten kaymış 18 ayrı `adapters/` metin kopyası, vitrin sitesi ve 39 ikili görsel.

## Projenin Hangi Eksiğini Kapatır
- `core/check/` & `core/delegate/verify.js`: otonom UI/web/masaüstü üretiminde 0-token görsel/metin/a11y/kontrast kalite kapısı ("Google kalitesinde ürün" eşiği).
- `core/autonomy/telegram.js`: `TG-03/07/18/20` sertleştirmesi.
- `core/cli/setup.js` & `core/evolve/`: sıfır-bağımlılıklı `cv mcp` stdio çerçevelemesi ve sürüm kilidi.
