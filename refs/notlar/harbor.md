# R36 İnceleme Notu: `harbor`

- **Kaynak:** `refs/yenirefs/harbor` (3.802 dosya)
- **Lisans:** `Apache-2.0` (`LICENSE:1-202`; kök `LICENSE`de telif satırı yok — `CITATION.cff:1-10` "Harbor Framework Team", `v0.28.0`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/bench/` ve `core/fleet/` için deneme (trial) hata politikası, uyku-duyarlı duvar-saati deadline'ı, `pass@k`/maliyet istatistikleri ve çok-motorlu ajan yetenek beyanı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/harbor/models/trial/error_policy.py` | 126 | İstisna adına göre `should_retry`/`should_grade`/`has_valid_reward` matrisi | **kullan (Apache-2.0)** |
| `src/harbor/trial/deadline.py` | 63 | Ana makine uyurken de sayan deadline + watchdog | **kullan (Apache-2.0)** |
| `src/harbor/models/trial/result.py` | 191 | `TrialResult` şema v1, `reward_valid`, çok-adımlı token/maliyet toplamı | **kullan (Apache-2.0)** |
| `src/harbor/models/job/result.py` | 342 | `JobStats`, `pass_at_k`, ödül/istisna dağılımı, emekli deneme muhasebesi | **kullan (Apache-2.0)** |
| `src/harbor/agents/capabilities.py` | 72 | Dondurulmuş `AgentCapabilities` bayrakları (16 alan) | **kullan (Apache-2.0)** |
| `src/harbor/agents/installed/claude_code.py` | 2.576 | Claude Code kurulumu, oturum JSONL → ATIF dönüşümü, kullanım farkı | **kullan (Apache-2.0, seçmeli)** |
| `src/harbor/trial/hooks.py` | 77 | `TrialEvent` yaşam döngüsü + `LogEntry` | **kullan (Apache-2.0)** |
| `adapters/` | 50+ dizin | SWE-bench, Terminal-Bench, Aider Polyglot vb. dönüştürücüler | **desen (tek tek okunmadı)** |
| `src/harbor/environments/` | — | Docker/Daytona/Modal/E2B/GKE vb. | **atla (bu tur kapsam dışı)** |
| `apps/viewer/`, `docs-mintlify/` | — | Sonuç görüntüleyici + doküman | **atla (site katmanı)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Deneme hata politikası matrisi (`models/trial/error_policy.py:15-126`):**
   - `ErrorPolicy(should_retry, should_grade, has_valid_reward)` dondurulmuş dataclass; `ErrorPolicyOverride` yalnız `None` olmayan alanları `replace()` eder.
   - `UNKNOWN_ERROR_POLICY = (True, True, True)` — bilinmeyen hata yeniden denenir, notlanır, ödül geçerli sayılır (muhafazakâr değil, "şans ver" varsayılanı).
   - Beş grup: ortam/kurulum hataları `(retry=true, grade=false, reward=false)`; API/429/ağ `(retry=true, grade=true, reward=false)`; istemci hatası/kota aşımı/verifier hatası `(retry=false, grade=true, reward=false)`; kimlik/model-yok `(false,false,false)`; ajan çıkış/timeout/bağlam-taşması `(false,true,true)`.
   - `default_retry_exclusions()` `should_retry=False` olan tüm adları döndürür; `policy_for(exception_type, override)` canlı istisna ve kayıtlı sonucu aynı çözer.
   - Ofis için değer: "başarısız deneme" tek kavram değil; kotada yeniden dene, içerik reddini notla ve geçerli ödül say, kimlik hatasında hiç denemeden çık.

2. **Uyku-duyarlı duvar-saati deadline (`trial/deadline.py:7-63`):**
   - `POLL_INTERVAL_SEC = 5.0`; `wait_for_real_time(..., wall_tolerance_sec=30.0)`.
   - `sleep_aware_clock()` `time.CLOCK_BOOTTIME` varsa onu, yoksa (macOS) `time.time` kullanır; `asyncio`'nun `monotonic` saati uykuda durduğu için ikinci bir duvar saati watchdog'u çalışır.
   - Watchdog her 5 sn'de bakar; `now() >= wall_deadline` ise `cm.reschedule(loop.time())` ile `TimeoutError` fırlatır. İş bitince de son bir kontrol yapılır (uyandıktan sonra poll'u beklemeden).
   - Windows dizüstü/uyku senaryosunda "30 sn tolerans" NTP sıçramalarını yutar; ofis uzun ajanlarında sert bütçe için doğrudan desen.

3. **`pass@k` + emekli deneme muhasebesi (`models/job/result.py:15-260`):**
   - `AgentDatasetStats`: `n_trials`, `n_errors`, `metrics`, `pass_at_k`, `reward_stats`, `exception_stats`.
   - `increment()` yalnız `reward_valid` ve `verifier_result.rewards` varsa ödül sayar; istisna tiplerini `recorded_exceptions()` üzerinden toplar; `CancelledError` ayrıca `n_cancelled_trials`.
   - `retire_attempt()` değiştirilen denemenin deneme/ödül/hata sayılarını geri alır **ama harcamayı korur**; yalnız `is_regrade` ise token/maliyeti de düşer.
   - `keep_recorded_usage()` yeniden inşa edilen istatistikte her kullanım alanı için `max(recorded, current)` alır; böylece yeniden denemeler ve silinen denemeler harcamadan kaybolmaz.
   - Ofis bench'inde "her deneme faturalanır, yalnız son deneme puanlanır" kuralı.

4. **Sonuç şeması v1 + türetilmiş ödül geçerliliği (`models/trial/result.py:93-191`):**
   - `schema_version: Literal[1] = 1`; yoruma göre sürümsüz belge kalıcı olarak v1'dir, eksik sürüm v1'e göç ettirilmelidir.
   - `ExceptionInfo.from_exception()` `exception_type=type(e).__name__`, tam traceback, UTC zaman ve isteğe bağlı `policy_override` saklar; `policy` computed field.
   - `recorded_exceptions()` önce trial, sonra adım istisnalarını sırayla verir.
   - `reward_valid`: `verifier_result.rewards` dolu **ve** tüm kayıtlı istisnaların `has_valid_reward` bayrağı true.
   - `compute_token_cost_totals()` tek-adımda `agent_result`, çok-adımda `step_results[i].agent_result` üzerinden `(input, cache, output, cost)` toplar.

5. **Claude Code JSONL → ATIF normalizasyonu (`agents/installed/claude_code.py:915-1076`, ters yön `510-635`, kullanım farkı `124-162`):**
   - `_convert_event_to_step()` üç olay türü: `message`, `agent_step`, `tool_call`; `tool_call` eksik `call_id`/`tool_name`'de `ValueError`.
   - `_extract_text_reasoning_tool_uses()` `thinking|reasoning|analysis` bloklarını ayrı toplar; `redacted_thinking` içinde `openrouter.reasoning:` öneki varsa base64 çözüp düz metni reasoning'e taşır, gerçek Anthropic şifreli bloğu insan mesajına dökmez.
   - `_build_metrics()` `usage` alanları `None` gelse bile `or 0` ile toplar; yarıda kesilen stream'in `TypeError` ile tüm trayektoriyayı düşürmesini engeller.
   - `_usage_since()` oturum toplamlarından fark alır; maliyet `None` ise adım tahminlerini toplar, oturum toplamı eksi adım tahmini yapmaz.
   - `atif_to_native_trajectory()` `uuid`/`parentUuid` zinciriyle `claude --resume` dosyası üretir; system adımları atlanır.

6. **Ajan yetenek beyanı (`agents/capabilities.py:8-72`):**
   - `AgentCapabilities` `frozen=True, extra="forbid"`; 16 bayrak: `base_url`, `atif`, `resume`, `load_native_trajectory`, `load_atif_trajectory`, `handoff`, `native_config`, `native_web_tools`, `reasoning_effort`, `windows`, `skills`, `mcp_servers`, `mcp_http_headers`, `bridges`.
   - `ClaudeCode.capabilities` (`claude_code.py:182-196`) 12'sini açıkça açar (ör. `windows` yok).
   - Ofis çok-motor adaptöründe "özellik var mı" tahmini yerine beyan + doğrulama kapısı.

7. **Deneme yaşam döngüsü olayları (`trial/hooks.py:14-77`):**
   - `TrialEvent`: `start`, `environment-start`, `agent-start`, `agent-end`, `verification-start`, `end`, `cancel`.
   - `TrialHookEvent` `event/task_name/config/result/lock/timestamp` taşır; `trial_name`/`trial_id` computed.
   - `LogEntry` `trial_id/phase/stream/text/timestamp/step_name` ile yapısal log; `phase` yalnız `agent_setup|agent|verification`.
   - Ofis olay veriyolunda (event bus) kanca noktalarını bu enum ile sabitlemek için desen.

## 3. Hasat Kimlikleri
- `R36-001`..`R36-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-083` (`bench-hata-politikasi`)
