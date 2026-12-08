# R15 — `craft-libs-main-new` İnceleme Notu

- **Depo:** `storytold/craft-libs` `v0.1.0` (yeni anlık görüntü: `refs/craft-libs-main-new`)
- **Lisans:** **MIT OR Apache-2.0** (`LICENSE-MIT`, `LICENSE-APACHE`, Copyright © 2026 ArtCraft Team; `NOTICE` 428 satır doğrulandı). **Kaçınılacak 3. parti bileşenler:** `crates/dwg` (`acadrust` MPL-2.0), `crates/text` `slovak-gpl` (GPL-2.0+), `crates/plate-test` Ghostscript çağrısı (AGPL). Çekirdek altyapı crate'lerinin tamamı temiz MIT/Apache-2.0.
- **Kapsam:** **4.585 / 4.585 dosya** (199 crate: 19 çekirdek altyapı/protokol/test crate'i derin okundu, 180 medya/belge/format/UI crate'i ve diğer dizinler tam dosya sayılarıyla sınıflandırıldı). `craft-libs-main` (eski 3.535 dosyalık kopya) bunun katı alt kümesidir (0 benzersiz crate).

---

## Bulgular

### R15-001 — Sertleştirilmiş Windows PE Ayrıştırıcı (`MAX_SECTIONS=96`, `opt_size`, `delta < raw_size`)
- **Kaynak:** `crates/pe/src/lib.rs:22,91-103,171-184,209-233`
- **Ne yapıyor:** `MAX_SECTIONS = 96` (Windows yükleyici tavanı, DoS önleme); `rva_to_offset` içinde `delta >= s.raw_size` ise `None` (BSS sanal dolgusu yanlış dosya baytına eşlenmez); `opt_size` dilimlemesi + `data_dirs = min(16, (opt_size - dd) / 8)`; tek yerden `subsystem` (`2=GUI`, `3=Console`) çıkarımı.
- **Neden gerekli:** `core/check/pe.js:25-69` bölüm sayısını 96 ile sınırlamıyor, `delta >= s.rawSize` ve `opt_size` doğrulamıyor; `core/check/check.js:50-58` (`isConsoleProgram`) PE ayrıştırmasını tekrarlıyor.
- **Nasıl uyarlanır:** `core/check/pe.js` içine birleşik `parsePeHeaders(buffer)` yaz ve `check.js:isConsoleProgram` bunu kullansın.
- **Efor:** `S` | **Platformlar:** Windows (`claude`, `antigravity`, `codex`, `opencode`).

### R15-002 — Atomik Yazım Sertleştirme (`resolve_links`, `0o600`, `sync_dir`, `Faulty`) ve Dayanıklı Config Kurtarma (`.broken-<ts>-<n>`, Son-İyi `.bak`, `schema > CURRENT`)
- **Kaynak:** `crates/atomic/src/lib.rs:56-76,117-127,178-181,309-492,534-589,694-812`; `crates/settings/src/{recovery.rs:9-76,migrate.rs:13-43,paths.rs:116-160,store.rs:20-89}`
- **Ne yapıyor:**
  - `resolve_links(p, MAX_LINKS=40)` symlink'in üstüne yazmak yerine hedefini günceller; Unix'te `0o600` (yaratım anında özel izin) + mevcut dosya modunu koruma + `check_writable` + `sync_dir`; enjekte edilebilir `AtomicFs` ile deterministik hata-enjeksiyon testleri (`Faulty`).
  - `move_aside`: bozuk config'i `<ad>.broken-<ts>-<n>.<uzantı>` (`n <= 1000`) ile çakışmasız karantinaya alır; `write_backup`: yalnız başarıyla ayrıştırılan son geçerli sürümden `.bak` yazar; `Upgrade::Newer`: `schema > CURRENT` ise daha yeni sürümün config'ini asla ezmez!
- **Neden gerekli:** `core/lib/util.js:39-76` (`writeText`, `readJson`) symlink'i eziyor, aynı ms'de `.corrupt` çakışabiliyor, son-iyi `.bak` tutmuyor; `config.js:162` ileri-uyumluluk (`schema > 1`) korumasına sahip değil.
- **Nasıl uyarlanır:** `core/lib/util.js` (`resolveLinks`, `mode: 0o600`, çakışmasız karantina, `.bak`, `fsImpl`) ve `core/lib/config.js` (`schema > CURRENT` koruması).
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R15-003 — Güvenli Öz-Güncelleme (`bind_artifact_version`, URL Sabitleme, 24s Anti-Loop İşaretçisi, Dev-Build Koruması)
- **Kaynak:** `crates/update/src/{install.rs:138-244,self_update.rs:83-214,pins.rs:42-116}`
- **Ne yapıyor:** İndirmeden ÖNCE dosya adı + `/releases/download/<tag>/<name>` URL sürüm eşleşmesi (`bind_artifact_version`) ve `SHA256SUMS.txt` tam GitHub URL sabitlemesi; `JUST_UPDATED_FOR = 86400` (24s `self-update.txt` sonsuz güncelleme döngüsü önleme); `is_development_build` (geliştirici klonunda yanlışlıkla self-update engeli); `CV_PRETEND_VERSION` test kancası.
- **Neden gerekli:** `bin/claudevrim.js` ve `core/cli/update.js` bu sürüm-bağlama, 24s anti-loop ve dev-checkout korumalarını taşımıyor.
- **Nasıl uyarlanır:** `bin/claudevrim.js` güncelleme akışına ekle.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R15-004 — En-Kötü-Piksel `(x,y)` + NaN-Güvenli Eşik, `xorshift64*` Düşman-Girdi Fuzzer, Tek-Geçişli Sır Sansürü ve Sınırlı `stdout` Kuyruğu
- **Kaynak:** `crates/render-parity/src/lib.rs:20-22,88-186`; `crates/testkit/src/{hostile.rs:44-186,deadline.rs:32-247}`; `crates/ai-core/src/{secret.rs:47-99,job.rs:37-89}`; `crates/platform/src/process.rs:5-36`; `crates/quit/src/close.rs:5-55`; `crates/plate-test/src/judge.rs:152-188`
- **Ne yapıyor:**
  - `render-parity`: CIEDE2000 (`max_delta_e=0.5, mean=0.05`), `worst: (x, y)` piksel koordinatı ve **NaN-güvenli eşik** (`!(Number.isFinite(v) && Number.isFinite(lim) && v <= lim)` — `NaN` asla kapıdan geçmez!).
  - `testkit`: `xorshift64*` deterministik 7-operatörlü düşman-girdi fuzzer (yeniden üretilebilir etiketlerle) + `waitUntil` (`1ms→50ms`).
  - `ai-core`: Tek-geçişli aralık-birleştirmeli `redact(text, secrets)` (kendi `[redacted]` çıktısını asla yeniden taramaz!) + tamsayı `cost_micros`.
  - `platform/process.rs`: `data` dinleyicisi içinde sınırlı kuyruk (OOM önleme — `core/check/check.js:42-43` şu an sınırsız biriktiriyor!); `quit/close.rs`: egui `ui()` simge durumundayken çalışmaz, kapanış mantığı `logic()` içinde olmalı (`core/stack/` dersi!).
- **Neden gerekli:** `core/check/check.js:42-43` OOM riski ve `:107` NaN korumasız; `core/check/image.js` `(x,y)` dönmüyor; `core/lib/secrets.js` tek-geçişli aralık-birleştirme kullanmıyor; `tests/` düşman-girdi fuzzer içermiyor.
- **Nasıl uyarlanır:** `core/check/{check,image}.js`, `core/lib/secrets.js`, `tests/_testkit.js`.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R15-005 — Kimlik Doğrulamalı Yerel Kontrol Kanalı ve Sınırlı Çerçeveleme (`control`, `ipc`, `mcp-server`)
- **Kaynak:** `crates/control-protocol/src/lib.rs:8-114`; `crates/control/src/{auth.rs:15-250,cancel.rs:24-66}`; `crates/ipc/PROTOCOL.md:12-38`; `crates/mcp-server/src/server.rs:11-167`; `crates/mcp/src/lib.rs:13-147`
- **Ne yapıyor:** Her istekte sabit-zamanlı (`ct_eq`) 64-hex oturum jetonu, `127.0.0.1` + `0600`/Windows `icacls` (yazmadan önce miras ACL temizliği), `<pid> <start_time>` kilit doğrulaması, `MAX_LINE=4MiB`, maks `16` bağlantı (`4` yetkisiz), `2s` yetki / `10s` satır / `1s` boşta zaman aşımı, O(1)-bellekli aşırı-büyük-satır boşaltma (`mcp-server`), kilitsiz 4-durumlu iptal bileti.
- **Neden gerekli:** `core/lib/filelock.js` PID yeniden kullanımını `start_time` ile doğrulamıyor; `core/probe/` ve gelecek `cv mcp` için eksiksiz yerel-IPC güvenlik sözleşmesi sağlar.
- **Nasıl uyarlanır:** `core/lib/filelock.js` (PID+start_time) + `core/probe/` ve `core/lib/mcp-stdio.js` güvenlik sınırları.
- **Efor:** `S/M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (4.585 / 4.585 Dosya)

| Yol / Grup | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| Çekirdek 19 altyapı/protokol/AI/test crate'i (`atomic`, `update`, `settings`, `render-parity`, `testkit`, `plate-test`, `mcp`, `mcp-server`, `control`, `control-protocol`, `ipc`, `jsonrpc`, `ai`, `ai-core`, `pe`, `window`, `quit`, `platform`, `flow`) | 278 | `kullan`/`desen` | Derin okundu (`flow` belge akışı IR'si, LLM değil — `atla`; kalan 18'den `R15-001`..`005` çıkarıldı). |
| Yardımcı 10 altyapı crate'i (`xtask`, `flags`, `suite-account`, `cloud`, `cloud-local`, `web-api`, `web-host`, `http-url`, `media-testkit`, `time`) + `docs/` (21) + kök (16) + `licenses/` (27) | 130 | `desen`/`atla` | Lisans/NOTICE/sürümleme/görsel regresyon belgeleri doğrulandı. |
| 170 medya/görüntü/vektör/CAD/ofis/PDF/yazıtipi/UI/ikili-format crate'i (`video` 339, `audio` 229, `docx` 138, `image-codecs` 139, `psd` 121, `ui` 150 vb.) + `crates/.gitkeep` (1) + `vendor/` (474) + `.github/` (31) + `scripts/` (13) + `.config/` (1) | 4.177 | `atla` | ArtCraft yaratıcı uygulama kodek/format/UI kütüphaneleri; sıfır-bağımlılıklı CLI kapsamı dışında (`dwg` MPL-2.0 ve `slovak-gpl` GPL kesinlikle hariç). |

---

## En Değerli Alımlar & Alınmayacaklar
- **Alımlar:** `pe.js` 3 hata düzeltmesi (`R15-001`), `util.js`/`config.js` atomik+symlink+`.bak`+forward-compat (`R15-002`), `claudevrim.js` self-update güvenliği (`R15-003`), NaN-güvenli kapı + `(x,y)` + `xorshift64*` fuzzer + tek-geçişli sır sansürü + sınırlı `stdout` (`R15-004`), `filelock` PID-start & yerel-IPC/MCP sınırları (`R15-005`).
- **Alınmayacaklar:** 170 medya/kodek/UI crate'i, `dwg`/`slovak-gpl`/Ghostscript copyleft bileşenleri, `crates/flow`, MSI/DMG/RPM paketleyici arka uçları.
