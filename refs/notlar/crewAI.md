# R79 İnceleme Notu: `crewAI`

- **Kaynak:** `refs/yenirefs/crewAI` (3.236 dosya; `lib/{crewai,crewai-core,crewai-tools,cli,devtools}` monorepo)
- **Lisans:** `MIT` (`LICENSE:1-19`, `Copyright (c) 2025 crewAI, Inc.`; SPDX başlığı yok, MIT gövde metni) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/orchestrate` için hiyerarşik yönetici ajan sözleşmesi (`manager_llm`/`manager_agent`), `PlanningConfig` ile ayarlanabilir gözlem/yeniden planlama; `core/autonomy` için `MAX_REPEATED_TOOL_CALLS` tekrar kırıcı, RPM denetleyicisi, kümülatif token sayacı ve bağlam penceresi özetleme.
- **Kapsam notu:** Bu dev depoda tüm dosyalar okunmadı. Yalnız orkestrasyon (`crew.py`), ajan bütçesi (`agent/core.py`), planlama (`planning_config.py`, `planner_observer.py`, `step_executor.py`), tekrar koruması (`agent_utils.py`), RPM/token (`rpm_controller.py`, `token_counter_callback.py`) ve bağlam sıkıştırma (`llms/context_window.py`) örneklendi. `a2a/`, `flow/runtime` (3.591 satır), `events/`, `llms/providers/*`, `tests/*` **okunmadı** — gerekçe: protokol/UI/altyapı katmanları ve kapsam dışı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `lib/crewai/src/crewai/crew.py` | 2284 | `Process.hierarchical`, `_create_manager_agent()`, görev yürütme sırası, delegasyon araçları | **kullan (MIT)** |
| `lib/crewai/src/crewai/agent/planning_config.py` | 151 | `PlanningConfig`: `reasoning_effort`, `max_steps=20`, `max_replans=3`, `max_step_iterations=15`, `step_timeout` | **kullan (MIT)** |
| `lib/crewai/src/crewai/agents/planner_observer.py` | 315 | `PlannerObserver.heuristic_observation()` (LLM'siz) ve `observe()` (her adımda) | **kullan (MIT)** |
| `lib/crewai/src/crewai/agents/step_executor.py` | 647 | Adım içi çok-turlu araç döngüsü, `max_step_iterations`, `step_timeout`, tekrar kontrolü | **kullan (MIT)** |
| `lib/crewai/src/crewai/utilities/agent_utils.py` | 2135 | `MAX_REPEATED_TOOL_CALLS=5`, `check_repeated_tool_call()`, `has_reached_max_iterations()`, `handle_max_iterations_exceeded()` | **kullan (MIT)** |
| `lib/crewai/src/crewai/utilities/rpm_controller.py` | 89 | `RPMController`: kilitli sayaç, `threading.Timer(60.0)` sıfırlama, limite gelince `sleep(60)` | **kullan (MIT)** |
| `lib/crewai/src/crewai/utilities/token_counter_callback.py` | 80 | `TokenCalcHandler`: prompt/completion/**cached** token ayrımı | **kullan (MIT)** |
| `lib/crewai/src/crewai/llms/context_window.py` | 421 | `CONTEXT_WINDOW_USAGE_RATIO=0.85`, `summarize_messages()`, parçalı özet, `MESSAGE_SPLIT_BUDGET_RATIO=0.75` | **kullan (MIT)** |
| `lib/crewai/src/crewai/agent/core.py` | 2419 | `max_execution_time`, `max_retry_limit=2`, `respect_context_window`, ThreadPool zaman aşımı | **kullan (MIT)** |
| `lib/crewai/src/crewai/agents/agent_executor.py` | 3170 | `max_iter=25`, `max_method_calls = max_iter * 10` | **desen** |
| `lib/crewai/src/crewai/flow/runtime`, `a2a/*` | 3591 / 1567 | Akış motoru ve A2A protokolü | **atla (kapsam dışı)** |
| `lib/crewai-tools`, `lib/cli`, `lib/devtools` | — | Araç kataloğu, CLI, yayın araçları | **atla (ürün hattı dışı)** |

*(Kural: Önemli tüm dizinler/dosyalar tabloda gerekçesiyle yer almalı; sessiz atlama yok.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Hiyerarşik yönetici ajan sözleşmesi (`crew.py:740-757,1541-1588,1890-1902`):**
   - `check_manager_llm`: `Process.hierarchical` ise `manager_llm` veya `manager_agent` zorunlu; yoksa `missing_manager_llm_or_manager_agent` (`:740-749`).
   - `manager_agent` aynı zamanda `agents` listesindeyse `manager_agent_in_agents` hatası (`:752-756`).
   - `_create_manager_agent`: mevcut yöneticiye `allow_delegation = True`; yöneticiye normal araç verilmişse "Manager agent should not have tools" + `raise` (`:1547-1561`).
   - Yönetici yoksa `AgentTools(agents=self.agents).tools()` ile yalnız delegasyon araçları verilir (`:1565-1573`).
   - `_update_manager_tools`: görev başka bir ajana atanmışsa o ajanı, değilse tüm ekibi delegasyon hedefi olarak enjekte eder (`:1893-1901`).
   - Neden değerli: Yönetici ile işçi rolleri karışırsa sonsuz delegasyon oluşur; bu sözleşme ofis "başmimar" modeline doğrudan uyarlanabilir.

2. **`PlanningConfig` ile üç kademeli gözlem (`planning_config.py:11-149`):**
   - `reasoning_effort: Literal["low","medium","high"] = "medium"` (`:79-80`).
   - Anlamlar: `low` → adım başına LLM gözlemi yok, yalnız sezgisel; `medium` → her adımda LLM gözlemi, başarısızlıkta yeniden plan; `high` → tam gözlem + `decide_next_action`, erken hedef tespiti, yeniden plan/iyileştirme (`:22-30`).
   - `observe_steps: bool | None = None` → `None` iken `medium/high` LLM, `low` sezgisel (`:89-97`).
   - Diğer sabitler: `max_steps=20 (ge=1)`, `max_replans=3 (ge=0)`, `max_step_iterations=15 (ge=1)`, `step_timeout=None` (`:105-142`).
   - `PlannerObserver.heuristic_observation`: LLM yok; `remaining_plan_still_valid=True`, `needs_full_replan=False` (`planner_observer.py:87-111`).
   - Neden değerli: Aynı planlama hattı üç maliyet seviyesinde çalışır; ofis "hızlı mod / dengeli / derin" anahtarı için hazır şema.

3. **Tekrarlayan araç çağrısı kırıcı (`agent_utils.py:2032-2093`):**
   - `MAX_REPEATED_TOOL_CALLS = 5` (`:2032`).
   - Anahtar: `hash(json.dumps([tool_name, tool_args, str(result)], sort_keys=True, default=str))` (`:2072-2074`); yeni anahtar gelirse `counts.clear()` — yalnız **güncel seri** tutulur (`:2075-2078`).
   - `streak == 4` → sonuca "You have called ... 4 times in a row ... use what you have and give your final answer." eklenir (`:2080-2085`).
   - `streak == 5` → `ToolFailureReason.REPEATED_CALL` ve `repeated_tool_call_limit_reached()` `True`; çağıran döngü kırılır (`:2086-2093,2133-2135`).
   - `step_executor.py:389-401`: her araç çağrısından sonra kontrol; limit dolunca `break`.
   - Neden değerli: Aynı araç+argüman+sonuç üçlüsü gerçekten "yeni bilgi yok" demektir; ofis `core/autonomy/guard` için LLM'siz, ucuz ve kesin bir döngü kırıcı.

4. **Maksimum iterasyonda zorunlu final cevap (`agent_utils.py:375-395`, `agent_executor.py:227,281`):**
   - `has_reached_max_iterations(iterations, max_iterations)` → `iterations >= max_iterations` (`:375-385`).
   - `handle_max_iterations_exceeded(...)`: "Performs one more LLM call to get the final answer" — bütçe bittiğinde son bir kez cevap ürettirir (`:388-408`).
   - `max_iter: int = Field(default=25)` (`agent_executor.py:227`); `self.max_method_calls = self.max_iter * 10` (`:281`).
   - `max_retry_limit: int = 2` (`agent/core.py:408-411`).
   - Neden değerli: Sert kesme yerine "son cevabı zorla" deseni, kullanıcıya kısmi sonuç verir; ofis `max_steps` davranışıyla aynı olmalı.

5. **RPM denetleyicisi (`rpm_controller.py:12-89`):**
   - `max_rpm: int | None = None`; `_current_rpm`, `_timer`, `_lock` özel alanlar (`:15-23`).
   - `check_or_wait`: `if self._current_rpm < self.max_rpm: self._current_rpm += 1; return True`; aksi halde log + `_wait_for_next_minute()` + `self._current_rpm = 1` (`:47-57`).
   - `_wait_for_next_minute`: `time.sleep(60)`; `_reset_request_count`: `threading.Timer(60.0, ...)`, `daemon=True` (`:73-83`).
   - Neden değerli: Dakikalık pencereyi kayan sayaç + zamanlayıcı ile tutar; ofis `core/fleet/quota-pool` için "pencere başına sabit sıfırlama"nın en küçük kanıtı.

6. **Token sayacı ve önbellekli prompt ayrımı (`token_counter_callback.py:17-80`):**
   - `TokenCalcHandler.log_success_event(...)`: `sum_successful_requests(1)`, sonra `UsageMetrics.from_provider_dict(usage)` (`:50-66`).
   - Ayrı sayaçlar: `sum_prompt_tokens`, `sum_completion_tokens`, `sum_cached_prompt_tokens` (`:57-65`); nesne biçimli `usage` için `usage.prompt_tokens_details.cached_tokens` (`:73-80`).
   - Neden değerli: Önbellekli prompt tokenı faturalamada farklı; ofis maliyet raporu bunu ayrı göstermezse yanlış "tasarruf" algısı oluşur.

7. **Bağlam penceresi sıkıştırma (`llms/context_window.py:38-40,299-359,362-421`):**
   - Sabitler: `DEFAULT_CONTEXT_WINDOW_SIZE = 8192`, `CONTEXT_WINDOW_USAGE_RATIO = 0.85`, `MESSAGE_SPLIT_BUDGET_RATIO = 0.75` (`:38-40`).
   - `summarize_messages`: sistem mesajları ayrılır, `collect_user_message_files(messages)` ile kullanıcı dosyaları korunur, iş mesajları `_chunk_messages` ile bölünür, `_summarize_chunks` eşzamanlı (semaphore=4) özetler, sonuç `<summary>` etiketinden sökülür (`:306-349`).
   - Parçalama: `if _summary_request_tokens(llm, [*current, message]) <= max_tokens` → ekle; taşarsa önce chunk kapat, tek mesajı `_split_message_to_fit` ile `available*0.75` bütçesine böl (`:370-396,399-421`).
   - Neden değerli: Kör "eski mesajları at" yerine özet + dosya koruma; ofis bağlam hijyeni için doğrudan desen.

8. **Duvar-saati zaman aşımı: ThreadPool + beklemesiz kapanış (`agent/core.py:1208-1252`, `step_executor.py:359-363`):**
   - `_execute_with_timeout`: `ThreadPoolExecutor()`, `future = executor.submit(ctx.run, self._execute_without_timeout, ...)`, `future.result(timeout=timeout)` (`:1223-1234`).
   - Aşımda `future.cancel()` + `TimeoutError(f"Task '{task.description}' execution timed out after {timeout} seconds. Consider increasing max_execution_time or optimizing the task.")` (`:1235-1239`).
   - `finally: executor.shutdown(wait=False, cancel_futures=True)` — "A context manager would call shutdown(wait=True), which blocks until a timed-out worker returns" (`:1248-1252`).
   - Adım içi işbirlikli kontrol: `for _ in range(max_step_iterations): if step_timeout and start_time: elapsed = time.monotonic() - start_time; if elapsed >= step_timeout: return last_tool_result or "Step timed out ..."` (`step_executor.py:359-363`).
   - Neden değerli: Python'da iş parçacığı zorla öldürülemez; "beklemeden kapat" + döngü içi kontrol birleşimi, zaman aşımının gerçekten hızlı raporlanmasını sağlar. Ofis `core/stack` komut zaman aşımında aynı tuzak var.

## 3. Hasat Kimlikleri
- `R79-001`..`R79-008` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-122` (`repeat-tool-call-breaker`)
