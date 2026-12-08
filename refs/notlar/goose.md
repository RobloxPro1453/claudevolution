# R51 İnceleme Notu: `goose`

- **Kaynak:** `refs/yenirefs/goose` (2.439 dosya, Rust çalışma alanı + Electron UI)
- **Lisans:** `Apache-2.0` (`LICENSE:1-201`, Copyright 2024 Block, Inc.) — **Kod + Desen alınabilir (atıfla; NOTICE korunmalı)**
- **Akıllı Ofis Rolü:** `Recipe` sözleşmesi, `RetryConfig` (başarı denetimi + `on_failure` temizliği + iki ayrı zaman aşımı), "kickoff mesajında deneme sayacı" ile konuşma sıfırlama, `/goal`–`/grind` erken-çıkış engeli, token eşikli sıkıştırma ve eklenti kancaları (`on_failure: block`).

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `crates/goose/src/agents/types.rs` | 138 | `DEFAULT_RETRY_TIMEOUT_SECONDS=300`, `DEFAULT_ON_FAILURE_TIMEOUT_SECONDS=600`, `RetryConfig`, `SuccessCheck`, `SessionConfig.max_turns` | **kullan (Apache-2.0)** |
| `crates/goose/src/agents/retry.rs` | 233 | Başarı denetimlerini zaman aşımlı çalıştırma, `cmd /C` / `sh -c` çapraz platform, stderr son 8 KiB kuyruk | **kullan (Apache-2.0)** |
| `crates/goose/src/agents/state_machine/ops_retry.rs` | 314 | `RetryOperation`: `/goal`, `/grind`, deneme sayacı, konuşmayı kickoff'a sıfırlama, `max_retries` aşımı | **kullan (Apache-2.0)** |
| `crates/goose/src/context_mgmt/mod.rs` | 632 | `DEFAULT_AUTO_COMPACT_TOKEN_LIMIT=225_000`, eşik sınırlama, bağlam oranı, araç-çağrısı özetleme bütçesi | **kullan (Apache-2.0)** |
| `crates/goose/src/agents/reply_parts.rs` | 1.505 | Sağlayıcı akışında `transient_only` yeniden deneme, `Retry-After`, `GOOSE_PROVIDER_SKIP_BACKOFF` | **kullan (Apache-2.0)** |
| `crates/goose/src/providers/gcpvertexai.rs` | 1.161 | 429/529 eşleme; 5.000 ms başlangıç, ×2,0 çarpan, 320.000 ms tavan, 6 deneme | **kullan (Apache-2.0)** |
| `crates/goose/src/hooks/mod.rs` | 2.227 | Eklenti kancaları: çıkış kodu 2 = politika reddi, JSON `decision/reason`, `on_failure: block` yalnız `PreToolUse` | **kullan (Apache-2.0)** |
| `crates/goose/src/recipe/mod.rs` | 836 | `Recipe` şeması, `response.json_schema` doğrulaması, Unicode-tag güvenlik taraması | **kullan (Apache-2.0)** |
| `crates/goose/src/agents/state_machine/ops_recipe.rs` | 170 | Recipe komutunun çalıştırılması, eklentilerin etkinleştirilmesi, şema doğrulaması | **kullan (Apache-2.0)** |
| `crates/goose/src/agents/` diğer modülleri (`services`, `state_machine_builder` dahil) | — | Ana ajan döngüsü ve sıralı işlem hattı | **desen** (bu turda açılmadı; yalnız dizin listelendi) |
| `crates/{goose-cli,goose-mcp,goose-acp-types,oi-kit-*}/`, `ui/`, `documentation/`, `evals/` | — | CLI/MCP/UI/eval yüzeyleri | **atla** (bu turda odağımız çekirdek ajan değil) |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **`RetryConfig` sözleşmesi (`agents/types.rs:3-62`, `agents/retry.rs:12-102,134-174`):**
   - Sabitler: `DEFAULT_RETRY_TIMEOUT_SECONDS = 300` (5 dk), `DEFAULT_ON_FAILURE_TIMEOUT_SECONDS = 600` (10 dk).
   - Alanlar: `max_retries: u32` (>0 zorunlu), `checks: Vec<SuccessCheck>` (bugün yalnız `Shell { command }`), `on_failure: Option<String>`, `timeout_seconds`, `on_failure_timeout_seconds` (ikisi de >0).
   - `execute_success_checks_with_timeout()` tüm kontroller geçerse `true`; `execute_shell_command()` Windows'ta `cmd /C`, diğerlerinde `sh -c`, `kill_on_drop(true)`, `tokio::time::timeout`, stderr'in yalnız son `MAX_COMMAND_STDERR_BYTES = 8 * 1024` baytını `capture_tail()` ile saklar.
   - Ofis'in "görev gerçekten bitti mi?" kapısı için doğrudan şablon; `on_failure` komutu artefakt temizliği (ör. `rm -f output.json`) olarak kullanılabilir.

2. **Deneme sayacı kickoff mesajında (`ops_retry.rs:48-78,252-313`):**
   - `RetryOperation::reset_conversation()` konuşmayı `messages_since_kickoff` ile kickoff mesajına kadar keser.
   - Deneme sayısı ilk (kickoff) mesajın `metadata["attempts"]` alanında tutulur; `attempts >= max_retries` ise `Maximum retry attempts (N) exceeded` hatası üretilir.
   - Yeniden deneme sırasında `on_failure` komutu çalıştırılır; ancak o başarısız olursa döngü ilerlemez.
   - Ofis'te "her denemede tüm konuşmayı taşıma" maliyetini önleyen, kalıcı ve denetlenebilir sayaç deseni.

3. **Erken çıkış engeli: `/goal` ve `/grind` (`ops_retry.rs:63-78,212-250`):**
   - Tur bitmek üzereyken (`ends_turn`) ve `goal` henüz "nudged" değilse, ajana gizli (`with_visibility(false, true)`) kullanıcı mesajı eklenir: "Bitirmeden önce hedefin tam karşılandığını kontrol et".
   - `grind` hedefi varsa her turda "max_turns'e kadar çalışmaya devam et" mesajı eklenir.
   - `/goal off`, `/goal clear`, `/goal none` hedefi temizler; `GoalState` eklenti durumuna yazılır.
   - Ofis'in "ajan erken 'bitti' diyorsa" sorununa sıfır ek maliyetli, mesaj tabanlı çözüm.

4. **Sıkıştırma eşiği ve araç-çifti özetleme (`context_mgmt/mod.rs:27-57,98-144,229-269`):**
   - `DEFAULT_AUTO_COMPACT_TOKEN_LIMIT = 225_000` (OpenAI uzun-bağlam fiyat kademesinin altında güvenlik payı).
   - `capped_compaction_threshold(threshold, token_limit, context_limit)` → `min(threshold, token_limit/context_limit)`; `threshold <= 0` veya `>= 1` ise otomatik sıkıştırma kapalı.
   - `check_if_compaction_needed()` önce `session.usage.total_tokens`, yoksa token sayacıyla tahmin; `usage_ratio > threshold` ise sıkıştırma.
   - `TOOLCALL_SUMMARIZATION_BATCH_SIZE = 10`; `compute_tool_call_cutoff()` → `(3 * effective_limit / 20_000).clamp(10, 500)`; son `protect_last_n` araç çağrısı asla özetlenmez.
   - Ofis'in bağlam şişmesini "tüm konuşmayı özetle" yerine yalnız eski araç çiftlerini özetleyerek durdurma deseni.

5. **Sağlayıcı akışında seçici yeniden deneme (`reply_parts.rs:344-402`):**
   - `provider.retry_config().transient_only()`; `should_retry(&error, &retry_config) && attempts < max_retries`.
   - `RateLimitExceeded { retry_delay: Some(...) }` varsa sağlayıcının verdiği gecikme, yoksa `retry_config.delay_for_attempt(attempts)`.
   - `GOOSE_PROVIDER_SKIP_BACKOFF` ortam değişkeni test/otomasyon için bekleme olmadan yeniden dener.
   - Ofis'in 429/5xx ayrımında "kalıcı hatayı yeniden denememe" kuralı.

6. **Vertex 429/529 bütçesi (`providers/gcpvertexai.rs:40-82`):**
   - `DEFAULT_INITIAL_RETRY_INTERVAL_MS = 5000`, `DEFAULT_MAX_RETRIES = 6`, `DEFAULT_BACKOFF_MULTIPLIER = 2.0`, `DEFAULT_MAX_RETRY_INTERVAL_MS = 320_000`.
   - `map_429_retry()`: gövdeyi ayrıştırıp `extract_retry_after(headers, payload)` ile sunucu ipucunu, yoksa `retry_config.delay_for_attempt(attempt)` kullanır.
   - `STATUS_API_OVERLOADED = 529`; "Provisioned Throughput" ve "Pay-as-you-go resource exhausted" ayrımı.
   - Ofis'in çoklu sağlayıcı adaptöründe 429 ile 529'u aynı "yeniden dene" kovasına koymama deseni.

7. **Eklenti kancası karar zinciri (`hooks/mod.rs:127-215,856-929`):**
   - `RawCommandAction`: `command`, `timeout`, `on_failure` (`allow` varsayılan / `block`).
   - `classify_output()`: çıkış kodu `2` → `PolicyDeny { reason: stderr }`; stdout JSON ise `decision`/`reason`; geçersiz UTF-8 → `HookFailure`.
   - `classify_run()`: `stdin` teslim edilemediyse ve politika reddi değilse `HookFailure`.
   - `apply_verdict()`: `HookFailure` + `on_failure=Block` + `PreToolUse` → `Denied`; diğer tüm durumlarda `FailedOpen` (kanca arızası ajanı kilitlemez).
   - Ofis `yetenekler/` kancalarında "fail-open by default, yalnız araç-öncesi blok" güvenlik duruşu.

8. **Recipe sözleşmesi ve güvenlik taraması (`recipe/mod.rs:43-88,114-123,279-296`, `ops_recipe.rs:73-77`):**
   - Zorunlu `title` + `description`; `instructions` veya `prompt` en az biri; `version` varsayılan `1.0.0`.
   - `response.json_schema` `FinalOutputTool::try_new()` ile doğrulanır; geçersizse recipe çalıştırılmaz.
   - `check_for_security_warnings()` `instructions`, `prompt`, `activities` içinde Unicode tag (ör. `U+E0041`, `U+E0042`) arar; `contains_unicode_tags()` ile gizli talimat enjeksiyonu engellenir.
   - Ofis'in `yetenekler/` ve görev şablonlarında "şema + görünmez karakter" çift kapısı.

## 3. Hasat Kimlikleri
- `R51-001`..`R51-008` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-086` (`tarifli-retry-butcesi`), `BA-087` (`erken-cikis-engeli`), `BA-088` (`sikistirma-esigi-ve-arac-ozetleme`)
