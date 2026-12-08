# R30 İnceleme Notu: `codex` (DEV DEPO — örnekleme)

- **Kaynak:** `refs/yenirefs/codex` (10.798 dosya; Rust workspace `codex-rs/` + TypeScript `sdk/` + dokümanlar)
- **Lisans:** `Apache-2.0` (`LICENSE:1-202`, Apache License Version 2.0, January 2004; telif `NOTICE:1-2`, Copyright 2025 OpenAI) — **Kod + Desen (atıfla)**
- **Akıllı Ofis Rolü:** Sert rollout bütçesi ve eşik bildirimleri, ajan-ağacı spawn sahipliği/temizliği, token-bütçeli kompaksiyon ve `apply_patch` güvenlik değerlendirmesi. Codex CLI adaptörü ve `core/fleet` bütçe katmanı için birincil referans.
- **Kapsam notu:** Bu bir **dev depodur**; 10.798 dosyanın tamamı okunmadı. Bu turda yalnız `core/` ve `apply-patch/` çekirdeğinden örnekleme yapıldı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `codex-rs/core/src/rollout_budget.rs` | 237 | `RolloutBudget`: ağırlıklı token birimi muhasebesi, limit aşımında `stop_new_work()`, thread başına eşik bildirimi | **kullan (Apache-2.0)** |
| `codex-rs/core/src/rollout_budget/work_gate.rs` | 118 | `RolloutWorkGate` (tek yönlü `OnceLock` kapı) ve `TurnWork` iskeleti | **desen / dikkat: stub** |
| `codex-rs/core/src/config/mod.rs` | 3.280+ | `RolloutBudgetConfig`, `rollout_budget_threshold_reached()` ve config doğrulaması (bu turda 1420-1479 okundu) | **kullan (Apache-2.0)** |
| `codex-rs/core/src/compact_token_budget.rs` | 76 | Token-bütçeli kompaksiyon: model özeti atlanır, yeni bağlam penceresi kurulur, pre/post compact kancaları çalışır | **kullan (Apache-2.0)** |
| `codex-rs/core/src/agent/control.rs` | 1.000+ | `LocalAgentControl`: oturum kimliği, ajan ağacı runtime'ı, spawn/mailbox alt modülleri (bu turda 1-200 okundu) | **kullan (Apache-2.0)** |
| `codex-rs/core/src/agent/control/spawn_guard.rs` | 128 | `PendingSpawn`: iptal edilen çocuk spawn'ın sahipliğini ve graph kenarı temizliğini `Drop` ile tamamlar | **kullan (Apache-2.0)** |
| `codex-rs/core/src/agent/control/budget.rs` | 40 | `LocalAgentControl` üzerinden bütçe kaydı ve bildirim onayı | **kullan (Apache-2.0)** |
| `codex-rs/core/src/safety.rs` | 169 | `assess_patch_safety()`: yazılabilir yol kısıtı + sandbox varlığına göre AutoApprove/AskUser/Reject | **kullan (Apache-2.0)** |
| `codex-rs/core/src/apply_patch.rs` | 79 | Patch güvenlik değerlendirmesi ve protokol `FileChange` dönüşümü | **kullan (Apache-2.0)** |
| `codex-rs/apply-patch/src/parser.rs` | 642 | `apply_patch` Lark grameri ve lenient parser (bu turda 1-120 okundu) | **kullan (Apache-2.0)** |
| `codex-rs/tui/`, `app-server/`, `cli/`, `exec/`, `plugin/`, `memories/`, `protocol/` | — | Kullanıcı arayüzü, sunucu, CLI, yürütme, eklenti ve protokol katmanları | **okunmadı — dev depo örneklemesi** |

**Önemli doğrulama uyarısı:** Bu kopyadaki `rollout_budget/work_gate.rs` büyük ölçüde **stub**'tır: `defer_compaction_start()` her zaman `false`, `WorkCheckpoint::should_retry/is_finished/should_return` her zaman `false`, `TurnWork::accept_response()` yalnız `check_start()` çağırıp boş checkpoint döndürür, `ResponseWork::finish()` hiçbir şey yapmaz. Gerçek üretim politikası bu dosyadan **doğrulanamadı**; bütçe muhasebesi (`rollout_budget.rs`) ise gerçek ve testlidir.

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Rollout bütçesi muhasebesi (`rollout_budget.rs:25-166`):**
   - `record_usage(usage, hook_units)` tek kilit altında: sağlayıcı birimi varsa `usage.codex_rollout_budget_units` doğrudan; yoksa `output_tokens * sampling_token_weight + non_cached_input * prefill_token_weight`.
   - Hook birimi `f64`; negatif/sonsuz değer `CodexErr::Fatal`. Toplam `checked_add` ile taşma kontrolünden geçer; aşımda `stop_new_work()` çağrılır ve `RolloutWorkGate` bir daha açılmaz (`OnceLock`).
   - `limit_budget` pozitif ondalık birim; `enforce_limit` false ise yalnız muhasebe yapılır.
2. **Eşik bildirimi (`rollout_budget.rs:168-211`; `config/mod.rs:1435-1451`):**
   - `reminder_at_remaining_tokens: Vec<i64>` eşikleri; `rollout_budget_threshold_reached(remaining, threshold)` **kalanı yukarı yuvarlayıp** `i128` karşılaştırır (`remaining.ceil() as i128 <= threshold`), böylece 2^53 üstü `i64` eşik de kayıpsızdır.
   - `pending_reminder()` yalnız yeni eşik geçildiğinde veya `reminder_at_context_start` ile yeni pencerede bildirim döndürür; `mark_reminder_delivered()` geçmişe eklendikten **sonra** çağrılır (iptal edilen tur yeniden dener).
3. **Spawn sahipliği ve iptal temizliği (`agent/control/spawn_guard.rs:30-128`):**
   - `PendingSpawn::new(state, child, membership, owner)`; `disarm()` başarılı spawn'da `V2ResidencySlot`'u commit eder.
   - `Drop`: çocuk thread'i kaldırır, `shutdown_and_wait()`, kalıcı kaydı `discard()`, açık graph kenarını `set_thread_spawn_edge_status(Closed)` yapar; hata `teardown.record_shutdown_failure(...)` ile raporlanır. Sahiplik slotu temizlik bitene kadar tutulur.
4. **Token-bütçeli kompaksiyon (`compact_token_budget.rs:16-76`):**
   - `run_manual_compact_task` / `run_inline_auto_compact_task` → `run_compact_task_inner(trigger)`.
   - Sıra: `run_pre_compact_hooks` (Stop → `TurnAborted`) → `ContextCompaction` turn item başlat → `start_new_context_window` (model/sunucu özeti **yok**) → item tamamla → `run_post_compact_hooks` (Stop → `TurnAborted`).
5. **Patch güvenlik değerlendirmesi (`safety.rs:67-125`):**
   - Boş patch → `Reject("empty patch")`.
   - `AskForApproval::UnlessTrusted` → doğrudan `AskUser`; `Never`/`OnRequest`/`Granular` devam eder.
   - `is_write_patch_constrained_to_writable_paths(action, matching)` ve sandbox mevcutsa `AutoApprove`; aksi halde sandbox onayı reddediliyorsa `Reject`, yoksa `AskUser`.
   - Sabit gerekçeler: `PATCH_REJECTED_OUTSIDE_PROJECT_REASON`, `PATCH_REJECTED_READ_ONLY_REASON` (`safety.rs:13-16`).
6. **`apply_patch` grameri (`apply-patch/src/parser.rs:1-53`):**
   - Resmi Lark grameri yorumda: `begin_patch environment_id? hunk+ end_patch`; `hunk` = add/delete/update; update içinde `*** Move to:`, `@@`/`@@ <ctx>`, `+`/`-`/boşluk satırları, `*** End of File`.
   - `PARSE_IN_STRICT_MODE: bool = false`; parser marker çevresinde baş/son boşluğa toleranslı ("lenient"), gpt-4.1 için bilinçli.
7. **Ajan ağacı kontrolü (`agent/control.rs:100-137`; `agent/control/budget.rs:10-39`):**
   - `LocalAgentControl` oturum kimliğini ve `LocalAgentRuntime`'ı taşır; `with_session_id(session_id, max_threads)` eşzamanlılık sınırlayıcısını başlatır.
   - Bütçe kaydı/ Bildirim onayı controller üzerinden tek noktadan yapılır; `record_rollout_budget_usage` tüketilmiş yanıtı bütçe dursa bile korur.

## 3. Hasat Kimlikleri
- `R30-001`..`R30-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-042` (`rollout-budget-gate`)
