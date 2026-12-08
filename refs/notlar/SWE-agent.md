# R52 İnceleme Notu: `SWE-agent`

- **Kaynak:** `refs/yenirefs/SWE-agent` (409 dosya, Python)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2024 John Yang, Carlos E. Jimenez, Alexander Wettig, Shunyu Yao, Karthik Narasimhan, Ofir Press) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Bağlam hijyeni için "son N gözlem + polling + etiket" tarihçe işlemcileri, Anthropic prompt-cache işaretleme, çok katmanlı maliyet/çağrı bütçesi, sert komut/süre sınırları ve hata başına sınırlı yeniden sorgulama (requery) döngüsü.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `sweagent/agent/history_processors.py` | 399 | `LastNObservations`, `ClosedWindowHistoryProcessor`, `CacheControlHistoryProcessor`, `TagToolCallObservations`, `RemoveRegex`, `ImageParsingHistoryProcessor` | **kullan (MIT)** |
| `sweagent/agent/models.py` | 903 | `RetryConfig` (20 deneme, 10–120 s), `per_instance_cost_limit=3.0`, `total_cost_limit`, `per_instance_call_limit`, `max_input_tokens`, `fallbacks`, `choose_api_key_by_thread` | **kullan (MIT)** |
| `sweagent/agent/agents.py` | 1.294 | `max_requeries=3`, çıkış durumu taksonomisi, hata sonrası otomatik teslim, ardışık zaman aşımı sayacı | **kullan (MIT)** |
| `sweagent/tools/tools.py` | 430 | `execution_timeout=30`, `total_execution_timeout=1800`, `max_consecutive_execution_timeouts=3` | **kullan (MIT)** |
| `sweagent/agent/` diğer modülleri (`reviewer`, `action_sampler` dahil) | — | İnceleme ve eylem örnekleme | **desen** (bu turda açılmadı) |
| `sweagent/{environment,run,inspector,utils}/` | — | Docker/ortam, CLI, izleme | **atla** (bağlam/maliyet çekirdeği dışı) |
| `config/`, `docs/`, `tests/`, `trajectories/`, `assets/`, `tools/` | — | Yapılandırma, doküman, test, örnek izler | **atla** (kanıt için yalnız `tools/tools.py` açıldı) |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **`LastNObservations` — son N gözlem + polling + etiket (`history_processors.py:85-176`):**
   - `n: int` pozitif zorunlu; `polling = 1`; `always_remove_output_for_tags = {"remove_output"}`; `always_keep_output_for_tags = {"keep_output"}`.
   - `_get_omit_indices()`: `last_removed_idx = max(0, (len(observation_indices) // polling) * polling - n)`; ilk gözlem (instance template) asla silinmez.
   - Silinen gözlem `"Old environment output: (N lines omitted)"` (+ görsel varsa `"(K images omitted)"`) ile değiştirilir; satır/görsel sayısı `_get_content_stats()` ile hesaplanır.
   - `polling > 1` her adımda tarihçeyi değiştirmeyerek prompt cache'in bozulmasını yavaşlatır.
   - Ofis'in uzun ajan oturumlarında "son N aracın çıktısını tut, eskisini sayaçla değiştir" kuralı için doğrudan.

2. **`ClosedWindowHistoryProcessor` — dosya penceresi tekilleştirme (`history_processors.py:215-258`):**
   - Tarihçeyi sondan başa tarar; `^(\d+)\:.*?(\n|$)` satır numaralı pencereyi, `\[File:\s+(.*)\s+\(\d+\s+lines\ total\)\]` dosya başlığını yakalar.
   - Aynı dosyanın daha yeni penceresi görüldüyse eski pencere `"Outdated window with N lines omitted...\n"` ile değiştirilir.
   - "Aynı dosyayı 5 kez açtı" bağlam şişmesini, son pencereyi koruyarak keser.

3. **`CacheControlHistoryProcessor` — Anthropic önbellek işareti (`history_processors.py:261-302`):**
   - `last_n_messages = 2` (çok turlu konuşma), `last_n_messages_offset = 0`, `tagged_roles = ["user", "tool"]`.
   - Önce tüm eski `cache_control` alanları temizlenir; son N uygun mesaja `{"type": "ephemeral"}` eklenir; `tool` rolünde içerik yerine mesaj düzeyine yazılır (paket içi "weird bug" workaround'u).
   - `<= 0` verilirse tüm işaretler kaldırılır.
   - Ofis'in Claude Code adaptöründe gereksiz cache kırılmasını önleyen küçük ama etkili kural.

4. **`TagToolCallObservations` + `RemoveRegex` + `ImageParsing` (`history_processors.py:179-212,305-387`):**
   - `TagToolCallObservations`: belirtilen `function_names` ile eşleşen `action` kayıtlarına `tags` ekler (varsayılan `keep_output`), böylece `LastNObservations` bunları korur.
   - `RemoveRegex`: `remove = ["<diff>.*</diff>"]`, `keep_last = 0`; son N kayıt değiştirilmez, regex `DOTALL` ile uygulanır.
   - `ImageParsing`: `allowed_mime_types = {"image/png", "image/jpeg", "image/webp"}`, `image/jpg` → `image/jpeg`; base64 data URI'yi `image_url` parçasına çevirir.
   - Ofis'te "diff'i tarihçeden çıkar ama son turu koru" ve "yalnız izinli görsel türlerini gönder" kuralı.

5. **Yeniden deneme ve çok katmanlı maliyet (`models.py:55-150,372-382`):**
   - `RetryConfig`: `retries = 20`, `min_wait = 10`, `max_wait = 120` (rastgele üstel bekleme).
   - `per_instance_cost_limit = 3.0` USD, `total_cost_limit = 0.0` (kapalı), `per_instance_call_limit = 0` (kapalı); `delay`, `fallbacks`, `choose_api_key_by_thread = True` (tek thread'de aynı API anahtarı → prompt cache korunur).
   - `max_input_tokens` / `max_output_tokens`; `0` değeri denetimi kapatır, aşımda `ContextWindowExceededError`.
   - `HumanModel._update_stats()`: `instance_cost` sınırı aşılırsa `InstanceCostLimitExceededError`, `total_cost_limit` aşılırsa `TotalCostLimitExceededError`.
   - **Dikkat (doğrulanmış uygulama ayrıntısı):** `total_cost_limit` kontrolü de `self.stats.instance_cost` ile karşılaştırılıyor (`models.py:380`); uyarlarken toplam ve örnek sayaçları ayrı tutulmalı.

6. **Çıkış durumu taksonomisi + hata sonrası otomatik teslim (`agents.py:1062-1218`):**
   - `handle_error_with_autosubmission(exit_status, message)` `StepOutput(done=True)` üretir ve `attempt_autosubmission_after_error()` ile yamayı çıkarmaya çalışır.
   - Durumlar: `exit_forfeit`, `exit_total_execution_time`, `exit_command_timeout`, `exit_context`, `exit_cost`, `exit_api`, `exit_environment_error`, `exit_error`, `exit_format`.
   - `total_cost_limit` aşımı bilinçli olarak yeniden fırlatılır (`except TotalCostLimitExceededError: raise`) — küresel bütçe kesilir.
   - Ofis'in "hata olsa da eldeki işi kaydet" politikası için.

7. **Sert komut/süre sınırları (`tools.py:139-152`, `agents.py:958-991,1018-1019`):**
   - `execution_timeout = 30` s (tek komut), `install_timeout = 300` s, `total_execution_timeout = 1800` s (tüm komutlar), `max_consecutive_execution_timeouts = 3`.
   - `_n_consecutive_timeouts` artar; eşiğe gelince `CommandTimeoutError` yükseltilir ve ajan çıkar; başarılı komutta sayaç sıfırlanır.
   - `forward()` başında `_total_execution_time > total_execution_timeout` ise `_TotalExecutionTimeExceeded`.
   - Not: toplam süre "çalışan komutu kesmez, sonraki adımda durdurur" (yorum satırı `tools.py:146-147`).

8. **Sınırlı yeniden sorgulama (`agents.py:158-161,1106-1147`):**
   - `max_requeries = 3`; `FormatError`, `_BlockedActionError`, `BashIncorrectSyntaxError`, `_RetryWithOutput` için `n_format_fails` artırılır.
   - Her hata için ilgili şablon (`format_error_template`, `blocklist_error_template`, `shell_check_error_template`, `next_step_template`) ile model yeniden sorgulanır.
   - `_RetryWithoutOutput` sayaç artırmadan aynı şablonla tekrar dener; `ContentPolicyViolationError` yalnız yeniden örnekleme için sayaç artırır.
   - Ofis'in "biçim hatasında hemen öldürme, N kez düzeltme şansı ver" politikası.

## 3. Hasat Kimlikleri
- `R52-001`..`R52-008` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-089` (`gozlem-kirpma`), `BA-090` (`prompt-onbellek-isaretleme`)
