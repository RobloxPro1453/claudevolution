# R13 — `craft-anything-main` İnceleme Notu

- **Depo:** `storytold/craft-anything` `v0.6.1` (`refs/craft-anything-main`)
- **Lisans:** **MIT OR Apache-2.0** (`LICENSE-MIT`, `LICENSE-APACHE`, `NOTICE`, `ATTRIBUTION.md`, `docs/licences.md` doğrulandı). **Hariç:** ArtCraft adı/logosu ve kuzgun simgesi (`docs/brand/`, `assets/app-icon/`) tescillidir, açık kaynak değildir.
- **Kapsam:** **1.183 / 1.183 dosya** (`crates/ai/src/rebuild/`, `crates/ai/src/cli_agents/`, `crates/engine/src/`, `crates/evidence/`, `crates/analysis/src/standin.rs`, `crates/platform/`, `crates/setup/`, `crates/mcp/`, `docs/` derinlemesine; ikili tersine-mühendislik `disasm/formats/engines/js`, `ui-egui/`, `assets/`, `packaging/`, `vendor/` dizin bazında değerlendirildi).
- **Mevcut temel:** `core/check/` zaten Craft Anything'in temel `--screenshot`, `--self-test`, PE imports, temel SSIM ve `diffShare` fikirlerini almış. Aşağıdakiler **uçtan uca 1:1 üretim/karşılaştırma/rafine hattının kalan tüm parçalarıdır** (dilden bağımsız!).

---

## Bulgular (Tümü — Sınırsız)

### R13-001 — Çok-Sinyalli 1:1 Web Eşlik Hattı (3 Genişlik, 12 Rota, Otomatik `NoiseMask`, DOM/Token/Metin/Yapı/Durumlar & Diferansiyel Sağlık)
- **Kaynak:** `crates/ai/src/rebuild/kinds/website.rs:14-126,244-875`; `crates/engine/src/tools/website_tools.rs:25-72,252-350,712-1000`; `web_common.rs:742-1050`
- **Ne yapıyor:**
  - 3 genişlik (masaüstü/tablet/telefon `<768px`) + 2-seviyeli BFS ile `MAX_ROUTES = 12` aynı-köken sayfa; `prefers-color-scheme: light` sabitler; `REVEAL_JS` (`0.8*innerHeight` adımla kaydırma, `120ms` bekleme, `5s` tavan, `img.loading='eager'`) ile tembel yüklemeleri açar.
  - **Otomatik `NoiseMask` (`web_common.rs:801-869`):** Düzensiz aralıklı (`900ms`, `1300ms`) 3 çekimle dönen karusel/animasyonları yakalar; `16×16` karolarda `delta > 24` olanları 1 karo genişleterek maskeler ve hem yerleşim hem SSIM puanından düşer!
  - **Bileşik Görsel Puan:** `picture_likeness = (block_similarity_masked + perceptual_ssim_masked) * 50.0` (`tolerance=24`, yakınsama eşiği `good_enough = 90.0`).
  - **Metin (`text_likeness`):** Kelime Dice (`>=2` harf) + en çok eksik 8 başlık & 12 kelime. **Yapı (`structure_likeness`):** 20 HTML/ARIA etiketinde LCS. **Tasarım Token & Blok Farkı (`LAYOUT_JS`):** ±3 RGBA renk eşleme, `next/font` önek temizleme, yatay taşma (`page_w > w+1`), `h1/h2/body` (`>2px`), bölüm `padding` (`>4px`), ızgara `per_row`, içerik `max_w` (`>8px`).
  - **Etkileşimli Durumlar (`web_page_states_capture`):** Görünür menü/sekme/`<summary>` tıklar (form submit hariç), `(kind, label)` eşler.
  - **Diferansiyel Sağlık & A11y (`health_notes`):** CDP `exceptionThrown`/`console`/`404+` yakalar ve **yalnızca özgüne göre YENİ oluşan** hataları işaretler!
- **Neden gerekli:** `core/reference/` yalnız statik yan-yana HTML açıyor; web ürünleri için 1:1 görsel/DOM/token/durum/sağlık eşlik hattı yok.
- **Nasıl uyarlanır:** `core/check/web.js` + `core/probe/cdp.js` (sıfır-dep WebSocket CDP veya Playwright kancası) + `cv check --web`.
- **Efor:** `L` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R13-002 — Sıfır-Bağımlılık Windows UI Automation (`ui-tree.json`), Etkileşimli Kontrol Eşliği ve Tekrar-Koşulu CLI Davranış Eşliği
- **Kaynak:** `crates/engine/src/tools/apple_runtime/native_ui_windows.ps1:1-140`; `crates/ai/src/rebuild/kinds/{screenshot.rs:144-275,runs.rs:1-350}`
- **Ne yapıyor:**
  - `native_ui_windows.ps1`: `UIAutomationClient` ile `max_nodes = 5000` düğüm yürür, parola alanlarını (`IsPassword`) atlar, `{role, title, identifier, class, frame, enabled, value}` çıkarır; arka plan pencerelerinde `SendInput` başarısız olursa Win32 `PostMessage(hwnd, 0x00F5)` (`BM_CLICK`) kullanır! 18 etkileşimli rol üzerinde `controls_likeness` Dice puanı + 20 `Claim`.
  - `runs.rs`: CLI'yı `["", "--help", "--version"]` ile `8_000ms` sınırında **iki kez** koşar, değişen sayısal konumları (PID/zaman) ayıklar; ikili adını sayı aralıklarına dokunmadan `"program"`a normalize eder; Dice `>= 80.0` + tüm **kararlı** sayısal konumlarda tam eşitlik arar!
- **Neden gerekli:** `core/check/` masaüstünde OS erişilebilirlik ağacı eşliği ve CLI'da özgün-vs-yeni kararlı-sayı eşliği yapmıyor.
- **Nasıl uyarlanır:** `core/probe/win-ui-tree.ps1` + `core/check/check.js` içine `captureRuns`/`compareRuns`.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R13-003 — İçerik-Hash Takılma Bekçisi (`UNCHANGED_TURN_LIMIT=2`), Çapraz-Koşu Tavanı (`10`), Boş-Çıktı Anti-Halüsinasyonu ve `can_refine` Ayrımı
- **Kaynak:** `crates/ai/src/rebuild/{mod.rs:165-166,946-1122,1511-1552,kept_check.rs:1-80,kinds/mod.rs:328-337,self_check.rs:98-145}`; `crates/engine/src/workspace/progress.rs:1-350`
- **Ne yapıyor:**
  - `BuildProgress`: Uygulama dosya adları+içeriklerinin SHA-256'sını alır (`AppFingerprintCache`); aynı baytları yeniden yazmak sayacı sıfırlamaz — **`UNCHANGED_TURN_LIMIT = 2`** ardışık sıfır-fark turda durur!
  - `NOT_WORKING_CHECK_LIMIT = 10` "Tekrar dene" koşuları arasında manifestte saklanır.
  - `NO_PROJECT_PROMPT`: Ajan `npm run build` geçti dediği halde `app/` boşsa yakalayıp kesin komut+çıktı ister.
  - `Check::can_refine`: Kod düzenlemesiyle çözülebilecek kontrolleri çözülemeyecek bilinmeyenlerden (`unknowns`) ayırır; `rebuild_check` (tur-0 öz-denetim, `30 dk` tavan) + `kept_check` (geçen turda değişiklik yoksa yeniden derlemeden yeniden kullanır).
- **Neden gerekli:** `core/delegate/agent.js` yalnız araç-tekrarına bakıyor; içerik-hash sıfır-ilerleme, boş-çıktı halüsinasyonu ve `can_refine` ayrımı yok.
- **Nasıl uyarlanır:** `core/autonomy/cycle.js` & `core/delegate/agent.js`.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R13-004 — Tur-Ortası Atomik Kullanıcı Yönlendirmesi (`PostToolUse` `rename` Devri)
- **Kaynak:** `crates/ai/src/rebuild/notes.rs:1-213`; `crates/ai/src/cli_agents/adapters.rs:347-354`
- **Ne yapıyor:** Kullanıcı notu atomik olarak `inbox/notes/<id>.json`'a yazılır; Claude Code `PostToolUse` kancası (`matcher: "*"`, `10s`) dosyayı atomik `rename` ile `<id>.read.json`'a çevirip `additionalContext` basar. Devir öncesi silme (`unsend`) temizdir; okunamayan klasör silinmez `notes-unread-<ts>`'ye taşınır.
- **Neden gerekli:** `core/autonomy/memory.js` `NOTLAR.md`'yi yalnız `cv cycle begin`'de okuyor; uzun aktif turun ortasında canlı yönlendirme yok.
- **Nasıl uyarlanır:** `core/autonomy/guard.js` `PostToolUse` kancasına `cv note claim` ekle.
- **Efor:** `S` | **Platformlar:** `claude` (kanca), `antigravity`/`codex`/`opencode` (tur-arası).

### R13-005 — 4-Platform Başsız CLI Sürücüleri & Kritik Üretim Tuhaflıkları (`claude_cost` Delta, `agy` Hata-Yapışması, OpenCode `OPENCODE_CONFIG` & Zombi Oturum, `grants` Matrisi)
- **Kaynak:** `crates/ai/src/cli_agents/{adapters.rs:1-1200,adapters/antigravity.rs:1-299,adapters/opencode.rs:1-698,acp.rs:1-350,grants.rs:1-260,claude_cost.rs:1-240}`
- **Ne yapıyor:**
  - **Claude Code:** Devam eden (`--resume`) turlar **kümülatif** `total_cost_usd` basar → tur maliyeti `max(0, total - prev_total)` olmalı; `--fork-session` salt-okunur sorular temel çizgiyi ezmemeli! `prompt_on_stdin=true` Windows `os error 206` sınırını aşar; `64MB` oturum yedeği + `16KB` temiz devir özeti.
  - **Antigravity (`agy`):** `agy --output-format stream-json [--conversation <id>] -p <prompt>`; **KRİTİK TUHAFLIK:** önceki turun `status: "ERROR"` değeri sonraki başarılı sonuçta kalabilir → `result.response` boş değilse uyarı ile başarılı say!
  - **Codex:** `--all-tools` başlangıçta verilmeli (dinamik yenilemez); `codex exec` için güvenli MCP araçları `-c mcp_servers.<ad>.tools.<araç>.approval_mode="approve"` ile önceden onaylanır.
  - **OpenCode V2:** **KRİTİK TUHAFLIK #1:** `OPENCODE_CONFIG_CONTENT`'i yoksayar → atomik geçici dosya yazıp `OPENCODE_CONFIG=<yol>` geç ve `--auto` altında bile orkestratör dosyalarını (`OWN_NAMES`) `permissions` ile yasakla! **KRİTİK TUHAFLIK #2:** Çöken turlar `running` kalır ve arka plan daemon'ı sessizce devam ettirir → `opencode session delete --standalone <id>` ile temizle! Token toplamı: `input + cache.read + cache.write`, `output + reasoning`.
  - **Test-Zorlamalı `Grants` Matrisi (`grants.rs`):** `{ tool_server, approvals, resume, mid_turn_notes, long_message }` birim testle gerçek `argv/env`'e karşı doğrulanır.
- **Neden gerekli:** 4 hedef platformda sessiz maliyet hatası, yanlış başarısızlık ve zombi OpenCode oturumu risklerini doğrudan kapatır.
- **Nasıl uyarlanır:** `core/delegate/cli-adapters.js` + `core/metrics/usage.js` (`claude_cost` delta).
- **Efor:** `L` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R13-006 — Kanıt Defteri (`ev_`), Birinci-Sınıf Bilinmeyenler (`unk_`), Clean-Room Zorlaması, HAR→Stand-In Yerel Mock ve Çok-Dilli `toolchains.toml` + `SERVER_COMMANDS`
- **Kaynak:** `crates/evidence/src/{lib.rs:1-250,unknown.rs:1-107}`; `crates/engine/src/{clean_room.rs:1-208,toolchains.toml:1-76,inbox.rs:1-232,tools/interaction_tools.rs:149-284}`; `crates/analysis/src/standin.rs:1-250`; `crates/platform/src/{standin_server.rs:1-120,process.rs:1-120}`; `crates/ai/src/{failure.rs:1-178,pace.rs:1-119,rebuild/stacks.toml:1-126,rebuild/brief.rs:7-167}`; `crates/setup/src/clients.rs:1-250`; `crates/mcp/src/lib.rs:32-125`
- **Ne yapıyor:**
  - **Kanıt & Bilinmeyenler:** `ev_`+SHA-256 (`observed|derived|inferred`, `authority`, `coverage`, `carries_target_content`), `unk_`+16-hex (iyimser `based_on_revision`, çözüm için `>=1 evidence_for` zorunlu).
  - **Clean-Room zorlaması:** Varsayılan-ret araç beyaz listesi, `visitor_view` (CSS/HTML/health soyma), `refuse_deep_session_reuse_in_clean_room`.
  - **HAR→Stand-In Mock Sunucu:** UUID/hex/sibling yol şablonlama (`/users/{id}`), çoklu-kodlama sır temizleme (ham/URL/JSON-kaçışlı), `127.0.0.1` + DNS-rebinding `Host`/`Origin` koruması.
  - **Çok-Dilli `toolchains.toml` + `stacks.toml`:** Rust/Node/Python (`compileall -f`, `.venv`)/Go/.NET/Maven/Gradle/Make + `no_tests` işaretçileri + iç içe proje (`app/app/`) uyarısı + `shadcn/Tailwind` katmanları.
  - **Güvenlik & Ergonomi:** `SERVER_COMMANDS` (`npm run dev`, `vite`, `cargo watch`) çalıştırmadan ret; `resolve_as_opened` (Unix symlink-önce / Windows sözlüksel); **Gören-vs-Kör model brief uyarlaması (`seesPictures`)**; `FailureKind` (görüntü metni asla retry kararı vermez!) + süreçler-arası RPM `Paced`; `17+` istemci `clients.rs` (Windows `USERPROFILE`>`HOME`, yedekli JSONC/TOML); `CLAUDE_CODE_RESPONSE_BYTES = 80 KB`; çift duvar+boşta zaman aşımı + `16KB` kuyruk koruması.
- **Neden gerekli:** `core/reference/license.js` yalnız metin kuralı; `core/stack/` ağırlıklı Rust/Node; `core/delegate/agent.js` dev-server'ı çalıştırıp zaman aşımına düşüyor ve metin-only modellere "ekran görüntüsüne bak" diyor.
- **Nasıl uyarlanır:** `templates/toolchains.json`, `.evrim/state/unknowns.json`, `core/delegate/agent.js` (`SERVER_COMMANDS`, `seesPictures`, `FailureKind`, `Paced`), `core/probe/standin.js`, `core/cli/setup.js`.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (1.183 / 1.183 Dosya)

| Yol / Crate | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `crates/ai/src/{rebuild/*,cli_agents/*}` + `crates/engine/src/{core,tools/web*,tools/interaction*,tools/apple_runtime}` + `crates/evidence/` + `crates/setup/` + `docs/` (marka hariç) + lisanslar | 147 | `kullan` | 1:1 web/masaüstü/CLI eşlik hattı, 4-platform CLI sürücüleri & tuhaflıkları, `NoiseMask`, `native_ui_windows.ps1`, `BuildProgress`, `notes.rs`, `Evidence`/`Unknown`, `clean_room.rs`, `toolchains.toml`, `clients.rs`. |
| `crates/ai/src/` (kalan 26), `crates/analysis/src/{standin,web_har}*` (15), `crates/platform/` (19), `crates/mcp/` (4), `apps/` (26), `xtask/` (8) | 98 | `desen` | `FailureKind`, `Paced`, HAR→Stand-In mock, `LoopbackServer`, `Process` çift zaman aşımı, `CLAUDE_CODE_RESPONSE_BYTES=80KB`. |
| `crates/testkit/` | 19 | `test` | İkili format sentetik fixture üreticileri. |
| Tersine mühendislik (`tools/` RE 72, `analysis/` RE 30, `disasm/` 27, `engines/` 27, `formats/` 350, `js/` 58), `ui-egui/` (67), `assets/` (111), `packaging/` (35), `vendor/` (85), `examples/` (10), `.github/.cargo/.githooks` (14), kök/marka (33) | 919 | `atla` | İkili tersine mühendislik (Ghidra/Frida/disasm), egui GUI, tescilli ArtCraft marka/ikonları, OS kurucular. |

---

## En Değerli Alımlar & Alınmayacaklar
- **Alımlar:** 1:1 çok-sinyalli web eşlik (`NoiseMask` + DOM + durumlar + diferansiyel sağlık), Windows UI Automation `ui-tree.json`, CLI tekrar-koşulu eşlik, `BuildProgress` içerik-hash takılma + `NO_PROJECT_PROMPT`, tur-ortası `PostToolUse` not devri, 4-platform kritik CLI tuhaflıkları (`claude_cost` delta, `agy` yapışan hata, OpenCode `OPENCODE_CONFIG` + zombi silme), `Evidence`/`Unknown` + Clean-Room + HAR→Stand-In + `toolchains.toml` + `SERVER_COMMANDS` + `seesPictures` (`R13-001`..`006`).
- **Alınmayacaklar:** İkili tersine mühendislik yığını, egui masaüstü arayüzü, tescilli ArtCraft marka/kuzgun logosu, fal.ai ücretli varlık hattı, WASM eklenti motoru, 15-dilli çeviri tabloları.
