# R17 — `fframes-main` İnceleme Notu

- **Depo:** `Dmitriy Kovalenko / fframes` (`refs/fframes-main`)
- **Lisans:** **MIT** (`LICENSE.txt:1-21`, Copyright © 2025-2026 Dmitriy Kovalenko) — kod desenleri ve algoritmalar atıfla doğrudan uyarlanabilir.
- **Kapsam:** **2.593 / 2.593 dosya** (`AGENTS.md`, `LICENSE.txt`, `justfile`, `skills/` 6, `scripts/` 7, `render-bench/` 28, `fframes-test-utils/` 18, `e2e/` kod dosyaları ve `fframes/src/renderer/{continuity,sheet,element_labels}.rs` tam okundu; video/Skia/FFmpeg/ReScript/örnek/landing dizinleri dizin bazında değerlendirildi).

---

## Bulgular

### R17-001 — Çapraz-Platform Süreç-Ağacı Sonlandırma (`terminateTree`) ve İzole Alt Süreç Koşucusu
- **Kaynak:** `render-bench/vs-remotion/process.mjs:6-89`
- **Ne yapıyor:** Windows'ta `taskkill /pid <pid> /t /f`, Unix/macOS'ta `ps -axo pid=,ppid=,pgid=` ile tüm torunları ve süreç gruplarını (kendi PGID'si hariç) toplayıp `process.kill(-group, "SIGKILL")` + bireysel `SIGKILL` gönderir; `isolated()` hem zaman aşımında hem `close`'da tüm ağacı temizler ve `{ status, code, signal, stdout, error: stderr.slice(-4000) }` döner.
- **Neden gerekli:** `core/check/check.js:37-40` Unix/macOS'ta yalnız `child.kill("SIGKILL")` yapıyor — Chromium/GUI/cargo torun süreçleri öksüz kalıyor!
- **Nasıl uyarlanır:** `core/lib/process.js` içine `terminateTree(pid)` ekle; `check.js`, `lanes.js` ve `bench.js`'de kullan.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R17-002 — 8×8 Blok Seviyeli `PopDetector`, Etiketli `contactSheet` + Yakınlaştırmalı `crop` ve Çift-Eşikli Görsel Regresyon
- **Kaynak:** `fframes/src/renderer/{continuity.rs:1-120,sheet.rs:9-120}`; `scripts/e2e.mjs:34-38,109-143`; `e2e/tests/render_smoke.rs:66-77`
- **Ne yapıyor:**
  - `PopDetector`: `BLOCK=8`, `SUDDEN=20.0`, `STILL=3.0`, `CUT=0.3` (>%30 değişim = sahne geçişi, yoksayılır); 4 karelik sabit bellek penceresinde `Step` (kalıcı sıçrama) vs `Flash` (tek kare titreme) ayrımı ve tam `{ x, y, width, height, kind, strength }` kutusu çıkarır.
  - `contact_sheet` (`gap=8`, `label_h=clamp(18,40)`, `--width 480`) + `--crop x,y,w,h` (`~960px` yakınlaştırma): N ekran görüntüsünü tek etiketli şeritte birleştirip görme modelinin token maliyetini düşürür.
  - Çift-eşikli görsel regresyon (`THRESHOLD=0.15`, `MAX_DIFF_PERCENT=0.5`, `--update`) + **CI koruması:** `process.env.CI` ortamında yeni baseline otomatik oluşursa `exit(1)` (incelenmemiş referansla sessizce geçmez!).
- **Neden gerekli:** `core/check/image.js` yalnız 2 kare karşılaştırıyor (`isBlank`/`diffShare`/`SSIM`), titreme yerelleştirme, `contactSheet`/`crop` ve CI baseline koruması yok.
- **Nasıl uyarlanır:** `core/check/image.js` içine saf JS `PopDetector` (~60 satır), `crop` ve `contactSheet` (`png.js` ile) ekle; `check.js` tek `summary-strip.png` üretsin.
- **Efor:** `S/M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R17-003 — Tekrarlanabilir Kıyas Kökeni (`env` + `loadavg` + Artımlı Kayıt), Bayat-Önbellek Kahini, `.well-known/agent-skills` ve Anti-Slop Litmus Testi
- **Kaynak:** `render-bench/vs-remotion/run.mjs:15-287`; `render-bench/src/main.rs:186-609`; `fframes-test-utils/src/static_cache_spec.rs:1-66`; `scripts/build-skills-index.mjs:1-64`; `skills/fframes-video/SKILL.md:32-252`; `AGENTS.md:787-805`
- **Ne yapıyor:**
  - Kıyas kökeni: `{ git, dirty, node, platform, arch, cpus, load_before, load_after, binary_sha256 }`, round-robin koşu sırası, ısınma elemesi, her görev sonrası artımlı `persist()`, mevcut `results.json` ezme yasağı.
  - **Bayat-önbellek kahini (`static_cache_spec.rs`):** Durumlu/önbellekli koşu sonucunu taze durumsuz koşuyla bayt-bayt (`different == 0`) kıyaslar + `previous != alone` boş-geçme önlemi.
  - **`.well-known/agent-skills/index.json` yayıncısı (`build-skills-index.mjs`):** 64 satırlık sıfır-dep Node betiğiyle standart web tabanlı beceri keşfi.
  - **Yanlışlanabilir Anti-Slop Litmus Testi (`SKILL.md:51-70`):** *"Yalnızca metin değiştiğinde başka bir ürün için de çalışır mı? Evetse renkleri değil fikri değiştir."* + uydurma ölçüm sabiti yasağı (ölçülen değerin kaynağı yorumda!) + arka planda `cargo build --release` başlatıp `target/release/<bin>` yeniden kullanma.
- **Neden gerekli:** `core/bench/bench.js` git SHA/dirty/donanım kökeni kaydetmiyor; `live.js` yarıda kesilirse ilerleme kayboluyor; `tests/` içinde önbellekli-vs-taze eşdeğerlik kahini yok; `desktop-design` ve `rust-desktop` becerileri bu kurallarla güçlenir.
- **Nasıl uyarlanır:** `core/bench/{bench,live}.js`, `tests/`, `skills/{tr,en}/{desktop-design,rust-desktop}/SKILL.md`.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (2.593 / 2.593 Dosya)

| Yol / Dizin | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `LICENSE.txt`, `AGENTS.md`, `justfile`, `skills/` (6), `scripts/` (7), `render-bench/` (28), `fframes-test-utils/` (18) | 62 | `kullan`/`desen` | MIT doğrulandı; `terminateTree`, kıyas kökeni/artımlı kayıt, bayat-önbellek kahini, `.well-known/agent-skills`, anti-slop litmus testi. |
| `fframes/` (76: `continuity.rs`, `sheet.rs`, `element_labels.rs`, `log.rs` okundu) + `e2e/` (1.133: 5 kod okundu, 1.128 kare/snapshot) | 1.209 | `kullan`/`test` | `PopDetector`, `contact_sheet` ve `render_smoke` çift-eşik regresyonu. |
| Video/Skia/FFmpeg/ReScript/3D/editör/örnek/landing (`fframes-{media,skia-renderer,lyon-renderer,three-d,native-player,editor,editor-controller,dylib}`, `cargo-fframes`, `svgr-macro`, `media-dir-macro`, `webvtt-parser`, `examples/` 804, `landing/` 246, `landing-worker/`, `.cargo/.github/.vscode`, kök 16) | 1.322 | `atla` | Video işleme, Skia/FFmpeg/ReScript/WASM ve pazarlama sitesi; CLI kapsamı dışında. |

---

## En Değerli Alımlar & Alınmayacaklar
- **Alımlar:** `terminateTree(pid)` (Unix/macOS öksüz süreç düzeltmesi), `PopDetector` + `contactSheet` + `crop`, kıyas kökeni + artımlı `live.js` kaydı, bayat-önbellek kahini, CI yeni-snapshot koruması, `.well-known/agent-skills` yayıncısı ve anti-slop litmus testi (`R17-001`..`003`).
- **Alınmayacaklar:** FFmpeg/Skia/wgpu/ReScript video işleme crate'leri, `odiff-bin` npm bağımlılığı, ve video becerisindeki "hiç test yazma" kuralı.
- **Projenin Hangi Eksiğini Kapatır:** `core/lib/process.js` Unix/macOS süreç ağacı sızıntısı; `core/check/image.js` tek-görsel şerit & titreme tespiti; `core/bench/` köken ve artımlı kayıt eksikliği.
