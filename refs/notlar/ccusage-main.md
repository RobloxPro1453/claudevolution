# R01 — `ccusage-main` İnceleme Notu

- **Depo:** `ccusage/ccusage` `v20.0.50` (`refs/ccusage-main`)
- **Lisans:** **MIT** (`LICENSE` → `apps/ccusage/LICENSE:1-5`, Copyright © 2025 ryoppippi; tüm `packages/ccusage-*/package.json` `"license": "MIT"`). Kod ve algoritmalar doğrudan uyarlanabilir.
- **Kapsam:** **574 / 574 dosya** (çekirdek `rust/adapters/{claude,codex,antigravity,opencode}`, `rust/crates/{ccusage,ccusage-core,ccusage-adapter-all,ccusage-cli}`, `apps/ccusage` dosya bazında; kalan 16 adaptör, `docs/`, `.github/`, `nix/` dizin bazında değerlendirildi).
- **Özet Mimari:** Tamamen Rust workspace'e geçmiş (`rust/crates/*` + 20 adaptör `rust/adapters/*`). `apps/ccusage/src/cli.js` (281 satır) artık yalnızca yerel Rust ikilisini başlatan ince Node sarmalayıcı (eski TS `apps/codex` / `apps/opencode` / MCP sunucu paketleri kaldırılmış).

---

## Önceki Harita Raporundaki (`claudevolution — Açık Kaynak Haritası.md`) İddiaların Doğrulaması
- **Doğrulandı:** MIT lisansı, Rust göçü, `BLOCKS_WARNING_THRESHOLD = 0.8`, `tokenLimitStatus`, `usage_limit_reset_time`, `mtime` önbelleği, `isSidechain`/`requestId`/null-alan tekilleştirme, Codex ve Antigravity adaptörleri.
- **Düzeltildi (yol kayması):**
  - `projection.rs` **yok** → `calculate_burn_rate`, `project_block_usage`, `BLOCKS_WARNING_THRESHOLD = 0.8`, `tokenLimitStatus` hepsi `rust/crates/ccusage/src/blocks.rs` içinde (`L18, L184-L232, L567-L601`).
  - `statusline.rs` **yok** → tüm statusline mantığı, kanca şeması ve `mtime`+PID önbelleği `rust/crates/ccusage/src/commands/mod.rs` içinde (`L314-L956`).
  - Harita raporu **`rust/adapters/opencode/`** adaptörünü ve `claudevolution`'daki iki sessiz doğruluk hatasını (`blocks.js` yanma hızı paydası + `usage.js` Codex `cumulative_advanced` çift sayımı) atlamış.

---

## Bulgular

### R01-001 — `blocks.js` Yanma Hızı Paydası Hatası, `tokenLimitStatus` (`0.8`) ve `usage_limit_reset_time`
- **Kaynak:** `rust/crates/ccusage/src/blocks.rs:18,34,132,184-232,539-584`; `rust/adapters/claude/src/lib.rs:972-997`
- **Ne yapıyor:**
  - `duration_minutes = (last.timestamp - first.timestamp) / 60_000` (ilk–son kayıt aralığı). Ayrıca önbelleksiz `tokens_per_minute_for_indicator = (input + output) / duration_minutes` ve `cost_per_hour` hesaplar.
  - `BLOCKS_WARNING_THRESHOLD = 0.8`; `tokenLimitStatus`: `{ limit, projectedUsage, percentUsed, status: "exceeds" | "warning" | "ok" }` (`projected > limit` → `exceeds`, `projected > limit * 0.8` → `warning`, aksi `ok`).
  - `isApiErrorMessage === true` satırlarında `"Claude AI usage limit reached"` sonrasındaki `|` ayırıcısının ardından gelen Unix saniye değerini `usage_limit_reset_time` olarak çıkarır ve bloğa taşır.
- **Neden gerekli:** `core/metrics/blocks.js:248-252` `actualEndTime - startTime` (UTC saat başı!) ile bölüyor — `:55`'te başlayan oturumda yanma hızını ~12x düşük tahmin eder! `LIMIT_HIT_RE` yalnız olay zamanını kaydediyor, gerçek sıfırlanma saatini (`| <unix_sec>`) okumuyor.
- **Nasıl uyarlanır:** `core/metrics/blocks.js` içinde blokta `firstEntryTime` sakla, `computeBurnRate` paydasını `actualEndTime - firstEntryTime` yap; `tokenLimitStatus` ve `usage_limit_reset_time` ayrıştırıcısını ekleyip `core/autonomy/gates.js`'ye bağla.
- **Efor:** `S` | **Platformlar:** `claude` (ve blok tabanlı diğerleri).

### R01-002 — Claude JSONL Tekilleştirme, `/btw` Sidechain, `advisor_message`, Null-Alan Koruması ve Union-Find `mtime` Budaması
- **Kaynak:** `rust/adapters/claude/src/lib.rs:284-551,643-710,745-768,778-940`; `rust/adapters/claude/src/daily.rs:235-277`; `rust/adapters/claude/src/paths.rs:84,117-205`
- **Ne yapıyor:**
  - Tekilleştirme anahtarı: `requestId` varsa `(message.id, requestId)`; yoksa ve `id` `msg_`/`resp_` ile başlıyorsa `(message.id, sessionId)`; aksi halde (ağ geçidi yer tutucu kimlikleri) `(message.id, sessionId, timestamp)`.
  - `/btw` sidechain yeniden oynatma: yeni `requestId` üretse bile en az bir taraf `isSidechain === true` ise `(message.id, sessionId)` üzerinde eşler; öncelik: non-sidechain > yüksek toplam token > hız (`Fast:2 > Standard:1 > None:0`) > `cache_creation` TTL ayrımı.
  - `message.usage.iterations[]` içinde `type === "advisor_message"` kayıtlarını `${message_id}:advisor:${index}` olarak ayrı işler; `usage.speed === "fast"` ise modele `"-fast"` ekler.
  - Null-alan reddi (`id`, `cwd`, `model`, `speed`, `costUSD`, `version`, `sessionId`, `requestId`, `isApiErrorMessage`, cache alanları `null` ise satırı at); `AgentProgress` sarmalayıcısı (`data.message.*`).
  - `MTIME_PRUNE_MARGIN_MS = 86_400_000` (1 gün) + oturum bazlı union-find gruplama (ebeveyn budanırken alt ajan tekrarının tekilleştirilmeden kalmasını önler).
- **Neden gerekli:** `core/metrics/blocks.js:304-309` yalnızca `entry.id` ile tekilleştiriyor; gateway kimliklerinde çakışır, `/btw` ve `advisor_message`'ı kaçırır, dosyaları bağımsız budar.
- **Nasıl uyarlanır:** `core/metrics/blocks.js:normalizeEntry` ve `loadEntriesFromDirs` güncellenir.
- **Efor:** `M` | **Platformlar:** `claude`.

### R01-003 — Codex `cumulative_advanced` Çift Sayım Hatası, Model/Tier/Compaction, Fork Tekilleştirme ve `.jsonl.zst`
- **Kaynak:** `rust/adapters/codex/src/parser.rs:104-282,406-709,758-1050,1362-1402`; `replay.rs:78-211,404-440`; `paths.rs:23-115,236-248`; `reader.rs:9-63`; `codex-auto-review-fallbacks.json`
- **Ne yapıyor:**
  - `cumulative_advanced = total_token_usage != previous_totals`: `last_token_usage` **yalnızca** `cumulative_advanced` doğruysa alınır (yinelenen snapshot'lar atlanır). `cached_input_tokens = min(cached_input_tokens, input_tokens)` (OpenAI'da `input_tokens` önbelleği kapsar).
  - Model takibi: `turn_context` (`payload.model`), varsayılan `"gpt-5"`, `"codex-auto-review"` için tarihe göre yedek harita (`2025-08-07→gpt-5` .. `2026-07-30→gpt-5.6-luna`).
  - `thread_settings_applied` → `service_tier` (`standard|fast|flex|ultrafast`); `token_usage_record` + `compacted` v2 sıkıştırma eşleşmesi; `codex exec` başsız günlükleri.
  - Fork/subagent tekrarı: satır 1 `session_meta` (`forked_from_id` / `parent_thread_id`) ile ebeveyn öneki düşülür; ebeveyn yoksa `CODEX_REWRITTEN_BURST_PAUSE_MS = 1_000` ms sezgisi.
  - Çoklu `CODEX_HOME` (virgülle), `.jsonl` > `.jsonl.zst` önceliği ve `.zst` açma (Node 22.15+ yerleşik `node:zlib` `zstdDecompressSync`).
- **Neden gerekli:** `core/metrics/usage.js:38-43` `total_token_usage` artmasa bile `last_token_usage`'ı ekliyor (**aktif çift sayım hatası**!), model adı ve `.zst` kayıtlarını atlıyor.
- **Nasıl uyarlanır:** `core/metrics/usage.js:codexEvents` ve `codexUsage` içine doğrudan port edilir.
- **Efor:** `S` (bugfix + `.zst`) / `M` (model/fork/compaction) | **Platformlar:** `codex`.

### R01-004 — Antigravity `steps` Tablosu, 6. Kök (`.config/antigravity`), Yeniden Denemeler, Model ID Haritası ve Çapraz DB Tekilleştirme
- **Kaynak:** `rust/adapters/antigravity/src/paths.rs:7-76`; `parser.rs:11-16,161-399,549-770,882-1027`; `loader.rs:86-131`
- **Ne yapıyor:**
  - `ANTIGRAVITY_DATA_DIR` (virgülle) + 6. varsayılan kök: `.config/antigravity` + symlink kanonikleştirme.
  - `BEGIN DEFERRED TRANSACTION` + `PRAGMA page_count` (`0` ise boş DB'yi atla).
  - İkinci tablo: `SELECT idx, metadata FROM steps WHERE metadata IS NOT NULL ORDER BY idx ASC` (alanlar: `1/8` zaman damgası, `9` usage, `24` model_info, `28` retry_info).
  - `ModelUsage` tam protobuf alanları: `1` model_id, `2` input, `3` total_output, `4` cache_write, `5` cache_read, `6` provider (`3=Vertex, 24=Gemini, 30=Evergreen`), `7` message_id, `9` reasoning, `10` visible_output, `11` response_id, `12` provider_msg_id.
  - `retry_info` içindeki birincil ayna kopyasını düşür; `model_name_from_id` haritası (`246→gemini-2.5-pro` .. `1417..1419→gemini-4-argon`, `>=1000→model_placeholder_m{id-1000}` normalizasyonu).
  - Kimlik anahtarlarıyla (`response:`, `provider:`, `message:`, fallback `step:`/`gen:`) tablo ve DB arası tekilleştirme.
- **Neden gerekli:** `core/metrics/usage.js:85-133` yalnızca `gen_metadata` okuyor; `steps` tablosunu, yeniden denemeleri, model adlarını, `.config/antigravity` kökünü ve çapraz tekilleştirmeyi kaçırıyor.
- **Nasıl uyarlanır:** `core/metrics/usage.js:antigravityGeneration` ve `antigravityUsage` genişletilir (`node:sqlite` zaten kullanılıyor).
- **Efor:** `M` | **Platformlar:** `antigravity`.

### R01-005 — OpenCode Kullanım Adaptörü (SQLite v1/v2 + Eski JSON + Fork Kesimi + Claude Çapraz Tekilleştirme)
- **Kaynak:** `rust/adapters/opencode/src/{paths,loader,parser}.rs`; `rust/crates/ccusage-adapter-all/src/loader.rs:299-310,974-993`
- **Ne yapıyor:**
  - Keşif: `OPENCODE_DATA_DIR` veya `${XDG_DATA_HOME:-~/.local/share}/opencode`; `opencode.db` veya ilk `opencode-*.db`; eski JSON yedeği `storage/message/<sessionID>/<messageID>.json`.
  - SQLite sorguları: v1 `message (id, session_id, data)`, v2 `session_message (id, session_id, type, data, time_created, seq)` (`type IN ('assistant','compaction')`, compaction'da `status === "completed"`), `session_v2` fork sınırı (`fork_boundary: { type: "through"|"before", messageID }` → `seq <= cutoff` atla) ve mesaj satırı olmayan oturumlar için `session_v2`/`session` toplu yedeği.
  - Token eşleme: `input`, `output`, `cache.write` → cacheCreation, `cache.read` → cacheRead, `reasoning` (maliyette output'a eklenir).
  - Çapraz ajan tekilleştirme: `providerID === "claude-agent"` ise `content[].native.sessionID` çıkarılır ve birleşik raporda Claude Code'da sayılmış `(native_session_id, date)` turları atlanır.
- **Neden gerekli:** `claudevolution`'da OpenCode ölçümü **hiç yok**; 4 hedef platformdan biri tamamen kör.
- **Nasıl uyarlanır:** `core/metrics/usage.js` içine `opencodeUsage()` eklenir (`node:sqlite` + JSON yedeği).
- **Efor:** `M` | **Platformlar:** `opencode` (ve `claude` ile birleşik tekilleştirme).

### R01-006 — Statusline Kancası, `mtime`+PID Stale-While-Revalidate Önbelleği ve Kademeli Blok Geriye Bakışı
- **Kaynak:** `rust/crates/ccusage/src/commands/mod.rs:314-956`; `rust/crates/ccusage-cli/src/types.rs:240-259`
- **Ne yapıyor:**
  - Stdin JSON kancası (`session_id`, `transcript_path`, `model`, `cost`, `context_window`, `effort`). `context_window` yoksa `transcript_path`'i sondan geriye tarayıp son `assistant` kaydından bağlam doluluğunu hesaplar (varsayılan pencere `200_000`).
  - Eşikler: `refresh_interval = 1` sn; bağlam renkleri `<50% / 50-79% / >=80%`; yanma göstergesi (önbelleksiz token/dk): `<2000 / 2000-4999 / >=5000`.
  - Önbellek kilidi: `<tmp>/ccusage-semaphore/<session_id>.lock` (`lastOutput`, `lastUpdateTime`, `transcriptMtime`, `isUpdating`, `pid`); başka canlı PID güncelliyorsa bloklamadan bayat çıktıyı hemen döner (stale-while-revalidate).
  - `STATUSLINE_BLOCK_LOOKBACK_DAYS = [1, 7, 30]` — tüm geçmişi okumak yerine son 1 günden başlayıp >5s boşluk (`statusline_block_anchor`) görünce durur.
- **Neden gerekli:** `core/autonomy/livestatus.js` / `cv status --line` <50 ms yanıt vermeli; tam geçmiş taraması yavaş.
- **Nasıl uyarlanır:** `core/autonomy/livestatus.js` ve `core/cli/status.js` içine stale-while-revalidate `mtime` önbelleği + `[1, 7, 30]` günlük blok taraması ekle.
- **Efor:** `S/M` | **Platformlar:** `claude` (diğerlerine genişletilebilir).

### R01-007 — Maliyet Formülü (1s Önbellek `2.0x`, Uzun Bağlam `200k` Eşiği, Hız/Tier Çarpanları)
- **Kaynak:** `rust/crates/ccusage-core/src/{cost,pricing,model_aliases}.rs`, `*-multiplier-overrides.json`
- **Ne yapıyor:** `Auto | Calculate | Display` maliyet kipleri; 1 saatlik önbellek yazımı `2.0x` (5dk `1.25x`); iki aşamalı uzun bağlam eşiği `200_000` (OpenAI 272k); fast çarpanları (Opus 4.6/4.7 `6.0x`, GPT-5.3/5.4 `2.0x`), flex `0.5x`.
- **Neden gerekli:** `core/metrics/blocks.js` sabit `LOAD_WEIGHTS` kullanıyor, 1h cache write ve fast/flex çarpanlarını ayırmıyor; `usage.js` maliyet tahmini yapmıyor.
- **Nasıl uyarlanır:** 556 KB `models-dev-pricing.json` **alınmaz**; ~20 aktif model için küçük statik tablo + `config.json` geçersiz kılma eklenir.
- **Efor:** `S` | **Platformlar:** `claude`, `codex`, `antigravity`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (574 / 574 Dosya)

| Yol / Dizin | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `LICENSE`, `apps/ccusage/LICENSE` | 2 | `kullan` | MIT doğrulandı (2025 ryoppippi). |
| `rust/adapters/claude/src/{lib,paths}.rs` | 2 | `kullan` | Tekilleştirme, `/btw`, `advisor_message`, `usage_limit_reset_time`, null-alan reddi, union-find budama. |
| `rust/adapters/claude/src/daily.rs` | 1 | `desen` | `AgentProgress` sarmalayıcısı & `SessionDays` çapraz tekilleştirme. |
| `rust/adapters/claude/{Cargo.toml,README.md,src/README.md}` | 3 | `atla` | Crate meta & belgeler. |
| `rust/adapters/codex/src/{parser,replay,paths,codex-auto-review-fallbacks.json}` | 4 | `kullan` | `cumulative_advanced` bugfix, model/tier/compaction, fork/burst tekilleştirme, multi-home. |
| `rust/adapters/codex/src/{reader,lib,loader,aggregate,report,speed,types}.rs` | 7 | `desen` | `.jsonl.zst` okuma ve hız/tier toplamaları. |
| `rust/adapters/codex/src/{compaction_tests,compression_tests}.rs` + `snapshots/*` | 3 | `test` | Compaction ve `.zst` test vektörleri. |
| `rust/adapters/codex/{Cargo.toml,README.md,src/README.md}` | 3 | `atla` | Crate meta & belgeler. |
| `rust/adapters/antigravity/src/{paths,parser,loader}.rs` | 3 | `kullan` | 6. kök, `steps` tablosu, tam protobuf alanları, model ID haritası, çapraz tekilleştirme. |
| `rust/adapters/antigravity/{src/lib.rs,src/report.rs,snapshots/*,Cargo.toml,README.md}` | 5 | `atla` | Rapor yapıştırıcı, snapshot, meta. |
| `rust/adapters/opencode/src/{paths,parser,loader}.rs` | 3 | `kullan` | OpenCode SQLite v1/v2 + legacy JSON + fork `seq` + `claude-agent` tekilleştirme. |
| `rust/adapters/opencode/{src/lib.rs,src/report.rs,snapshots/*,Cargo.toml,README.md,src/README.md}` | 7 | `atla` | Rapor yapıştırıcı, snapshot, meta. |
| `rust/adapters/common/*` | 5 | `desen` | Esnek JSONL ayrıştırma ve paralel dosya okuma. |
| `rust/crates/ccusage/src/{blocks.rs,commands/mod.rs}` | 2 | `kullan` | Gerçek yanma hızı, `tokenLimitStatus`, `statusline` kancası, `mtime`+PID önbelleği, `[1,7,30]`d tarama. |
| `rust/crates/ccusage/tests/*` | 38 | `test` | Gerçek oturum fixture'ları (`issue_1970.jsonl`, `issue_2046.jsonl`) ve CLI eşlik testleri. |
| `rust/crates/ccusage/*` (kalan 11 dosya) | 11 | `atla` | Rust CLI kablolama & TLS HTTP. |
| `rust/crates/ccusage-core/src/{cost,pricing,model_aliases}.rs` + 3 `*-multiplier-overrides.json` | 6 | `desen` | Maliyet formülü, 1h cache `2.0x`, `200k` eşiği, fast/flex çarpanları. |
| `rust/crates/ccusage-core/*` (kalan 19) | 19 | `atla` | Rust biçimlendirme/yardımcılar. |
| `rust/crates/ccusage-adapter-all/src/loader.rs` | 1 | `desen` | `without_turns_counted_by_claude` çapraz ajan tekilleştirme. |
| `rust/crates/ccusage-adapter-all/*` (kalan 21) | 21 | `atla` | Çoklu ajan rapor iskeleti. |
| `rust/crates/ccusage-cli/src/types.rs` | 1 | `desen` | Statusline eşikleri (`refresh_interval=1`, `50/80`). |
| `rust/crates/ccusage-cli/*` (kalan 4) + `ccusage-pricing-snapshots/*` (6) + 5 diğer crate (52) | 62 | `atla` | 556 KB fiyat snapshot'ı (çok ağır), ANSI tablo/argüman ayrıştırıcı. |
| `apps/ccusage/test/*` | 9 | `test` | Gerçek Claude Code `statusline` JSON kanca örnekleri. |
| `apps/ccusage/*` (kalan 24: `cli.js`, betikler, 18k satır şema) | 24 | `atla` | İnce native binary başlatıcı ve paketleme betikleri. |
| Diğer 16 adaptör (`amp`, `cline`, `copilot`, `gemini`, `goose`, `grok`, `pi`, `qwen` vb.) + 2 README | 127 | `okunmadı` | 4 hedef platformun dışı (örnekleme notu: gelecekte `gemini` CLI gerekirse hazır). |
| `docs/` (62), `.github/` (44), `nix/` (35) | 141 | `okunmadı` | VitePress belgeleri, CI, Nix paketleme. |
| `.agents/` | 27 | `desen` | 17 `SKILL.md` tarandı; 16'sı depo içi araç, `agent-sources/SKILL.md` format kataloğu referans. |
| Kök (23), `packages/*` (6), `rust/` kök (4), `.claude`/`.codex`/`scripts` (4) | 37 | `atla` | Depo yapılandırma, boş npm platform sarmalayıcıları, direnv kancaları. |

---

## En İyi 3 Alım
1. **İki sessiz doğruluk hatasının acil düzeltilmesi:** `blocks.js` yanma hızı paydası (`last - first`) + `usage.js` Codex `cumulative_advanced` çift sayım düzeltmesi (`R01-001`, `R01-003`).
2. **OpenCode kullanım adaptörü (`opencodeUsage`) + Claude çapraz tekilleştirmesi** (`R01-005`).
3. **Antigravity `steps` tablosu, 6. kök, model ID haritası ve `statusline` `mtime`+PID stale-while-revalidate önbelleği** (`R01-004`, `R01-006`).

## Alınmayacaklar
- 556 KB `ccusage-pricing-snapshots` JSON dosyası ve canlı HTTP fiyat çekimi.
- Rust crate bölünmesi, ANSI tablo çizici (`ccusage-terminal`), 18k satırlık config şeması, diğer 16 adaptör ve `apps/ccusage/src/cli.js`.

## Projenin Hangi Eksiğini Kapatır
- `core/metrics/blocks.js`: erken blokta ~12x hatalı yanma hızı, eksik `tokenLimitStatus`, gerçek `usage_limit_reset_time` ve sağlam JSONL tekilleştirme.
- `core/metrics/usage.js`: Codex çift sayımı, eksik `.zst`/model/fork desteği, Antigravity `steps`/model eksikleri ve sıfır olan OpenCode desteği.
- `core/autonomy/livestatus.js`: <50 ms bloklamayan `cv status --line` önbelleği.
