# R21 İnceleme Notu: `deer-flow`

- **Kaynak:** `refs/yenirefs/deer-flow` (4.906 dosya — Python `backend/` + Next.js `frontend/` + Docker/Helm)
- **Lisans:** `MIT` (`LICENSE:1-18`, Copyright (c) 2025 Bytedance Ltd. and/or its affiliates; Copyright (c) 2025-2026 DeerFlow Authors) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Lead + alt-ajan orkestrasyonunda **tekrar dedektörü**, **todo erken-çıkış engeli**, **alt-ajan tavanı**, **token/tur bütçesi** ve **sağlayıcı güvenlik-sonlandırma sınıflandırması** için doğrudan uyarlanabilir LangChain middleware zinciri.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır / Sayı | İşlev | Durum |
|---|---:|---|---|
| `backend/packages/harness/deerflow/agents/middlewares/loop_detection_middleware.py` | 1.049 | Araç-çağrısı hash tekrar dedektörü; warn/hard-stop katmanları, LRU kapsam | **kullan (MIT)** |
| `backend/packages/harness/deerflow/agents/middlewares/todo_middleware.py` | 1.081 | Todo listesi hatırlatıcısı + **tamamlanmamış todo varken erken çıkışı engelleyen** `jump_to: model` kapısı | **kullan (MIT)** |
| `backend/packages/harness/deerflow/agents/middlewares/subagent_limit_middleware.py` | 152 | Tek yanıttaki fazla `task` çağrılarını budama + çalıştırma başına toplam alt-ajan tavanı | **kullan (MIT)** |
| `backend/packages/harness/deerflow/agents/middlewares/token_budget_middleware.py` | 461 | Çalıştırma başına input/output/total token bütçesi; soft-warn + hard-stop | **kullan (MIT)** |
| `backend/packages/harness/deerflow/agents/middlewares/safety_termination_detectors.py` | 208 | Sağlayıcıya özgü güvenlik sonlandırma dedektörleri (content_filter/refusal/safety) | **kullan (MIT)** |
| `backend/packages/harness/deerflow/subagents/turn_budget.py` | 110 | `max_turns` → LangGraph `recursion_limit` çevirimi (middleware düğüm sayısına göre) | **kullan (MIT)** |
| `backend/packages/harness/deerflow/subagents/capacity.py` | 183 | Süreç-içi FIFO alt-ajan kapasite denetleyicisi (kuyruk/red/ zaman aşımı) | **kullan (MIT)** |
| `backend/packages/harness/deerflow/config/` | — | Bütçe ve dedektör eşiklerinin Pydantic doğrulaması | **desen** |
| `backend/app/gateway/`, `channels/`, `scheduler/`, `mcp_tasks/` | — | Gateway/IM/MCP/planlayıcı yüzeyi | **atla (bu turda okunmadı; M04/M14 kapsamı)** |
| `frontend/` (Next.js) | — | Web arayüzü | **atla (UI; ofis Tauri/React tarafında ayrı ele alınacak)** |
| `deploy/`, `docker/`, `contracts/`, `examples/`, `docs/` | — | Dağıtım/örnek/belge | **atla (orkestrasyon mekanizması değil)** |

*(Kural notu: 4.906 dosyanın tamamı okunmadı. Dev depo olduğu için yalnız çekirdek middleware/subagent alanlarından örneklendi; okunmayan alanlar yukarıda gerekçelendi.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Hash tabanlı tekrar dedektörü (`loop_detection_middleware.py:105-131`, `243-261`, `678-835`):**
   - Sabitler: `_DEFAULT_WARN_THRESHOLD = 3`, `_DEFAULT_HARD_LIMIT = 5`, `_DEFAULT_WINDOW_SIZE = 20`, `_DEFAULT_MAX_TRACKED_THREADS = 100`, `_DEFAULT_TOOL_FREQ_WARN = 30`, `_DEFAULT_TOOL_FREQ_HARD_LIMIT = 50`, `_MAX_PENDING_WARNINGS_PER_RUN = 4`.
   - `_hash_tool_calls()` araç adı + normalize argüman anahtarını sıralayıp md5'in ilk 12 karakterini alır; `read_file` için satır aralığı, `write_file`/`str_replace` için tam argüman hash'i ayrı normalize edilir (`209-240`). Aynı parmak izi `hard_limit` kez görülürse `tool_calls` **her sağlayıcı yüzeyinden** sıyrılır ve zorunlu son metin cevabı üretilir (`899-926`).
   - Uyarı `after_model`'de kuyruğa alınır, **`wrap_model_call`**'da `HumanMessage` olarak eklenir; böylece `AIMessage(tool_calls) → ToolMessage` eşleşmesi bozulmaz (`1012-1044`). `consume_stop_reason()` ile `stop_reason=loop_capped` dışarı verilir (`596-610`).
   - Ofis için değer: 4 motorun her birinde "aynı aracı aynı argümanla tekrar çağırma" döngüsünü framework-bağımsız keser; hard-stop'un hata fırlatmak yerine "son cevabı zorlama" deseni, üst katmanın işi yarıda bırakmadan sonuç toplamasını sağlar.

2. **Todo erken-çıkış engeli (`todo_middleware.py:732-735`, `920-995`):**
   - `_MAX_COMPLETION_REMINDERS = 2`; terminal durumlar `{"completed", "blocked", "waiting"}` (`84-85`).
   - `after_model` son AI mesajında araç çağrısı yokken ve todo listesinde terminal olmayan madde varsa `{"jump_to": "model"}` döndürür ve bir hatırlatıcı kuyruklar; böylece ajan "iş yarım" iken çıkamaz (`974-995`). Loop/token/safety `stop_reason` varsa hatırlatıcı bastırılır (`947-953`). Hatırlatıcı sayısı 2'ye ulaşınca çıkışa izin verilir (`988-989`).
   - Ofis için değer: "todo listesi var ama ajan boş cevapla bitirdi" sessiz başarısızlığını engelleyen **sert çıkış kapısı**; tavan sayesinde sonsuz yeniden-dahil (re-engagement) döngüsüne dönüşmez.

3. **Alt-ajan tavanı (`subagent_limit_middleware.py:104-186`):**
   - Tek yanıtta `task` çağrılarını `max_concurrent` (varsayılan `MAX_CONCURRENT_SUBAGENTS = 3`) ile sınırlar; çalıştırma başına toplam `max_total` (varsayılan 6, `clamp_total_subagents_per_run` ile [1,50]) uygular.
   - Önceki delegasyonlar `(call id, dispatch_message_id)` çiftiyle sayılır (`60-101`); yalnız `call id` kullanmak, sağlayıcı aynı id'yi yeniden kullandığında sayımı eksik bırakır. Tavan dolunca `stop_reason=subagent_limit_capped` yazılır (`176-177`).
   - Ofis için değer: "planlama checkpoint'i her turda yeni yasal boyutta parti başlatır" açığını kapatır; prompt tabanlı değil kod tabanlı sınır.

4. **Token bütçesi (`token_budget_middleware.py:1-41`, `344-392`):**
   - `input`, `output` ve `total` oranlarından **en yükseğini** izler; `warn_threshold` aşılırsa bir kez uyarı kuyruklar, `hard_stop_threshold` aşılırsa yürütülmemiş `tool_calls`'ı sıyırıp son cevabı zorlar. `stop_reason=token_capped`.
   - Bütçe `run_id` ile anahtarlanır ve `after_agent`'ta silinmez; tek Gateway çalıştırmasının gizli "goal continuation" turları **aynı bütçeyi** paylaşır (`20-28`, `230-245`).
   - Ofis için değer: 5s/7g kota tükenmesinden bağımsız **yerel token freni**; alt-ajan üst ajandan ayrı taze middleware örneği aldığı için çapraz kontaminasyon yok.

5. **Turn bütçesi → recursion limit (`subagents/turn_budget.py:52-138`):**
   - `_LOOP_NODES_PER_TURN = 2` + her uygulanan middleware hook çifti için 1 düğüm; `resolve_recursion_limit = max(1, max_turns) * count_turn_steps(middlewares) + count_invocation_steps(middlewares)`.
   - Sorun: `max_turns` doğrudan `recursion_limit`'e verilirse middleware zinciri derinliği kadar bölünür; `max_turns=150` ~18 tura düşer (`15-20`). `find_jumping_hooks()` `can_jump_to` beyan eden hook'ları uyarır.
   - Ofis için değer: adım tavanını middleware sayısından bağımsız, **operatörün anladığı birimde** (tur) tutar.

6. **Sağlayıcı güvenlik sonlandırma dedektörleri (`safety_termination_detectors.py:82-247`):**
   - `OpenAICompatibleContentFilterDetector` (`finish_reason`), `OpenAIResponsesContentFilterDetector` (`status=incomplete` + `incomplete_details.reason=content_filter`), `AnthropicRefusalDetector` (`stop_reason=refusal`), `GeminiSafetyDetector` (`SAFETY/BLOCKLIST/PROHIBITED_CONTENT/SPII/RECITATION/IMAGE_*`).
   - `_get_metadata_value()` önce `response_metadata` sonra `additional_kwargs` okur, yalnız string kabul eder (`61-79`).
   - Ofis için değer: 4 motorun farklı "güvenlik nedeniyle durdu" sinyallerini tek `SafetyTermination` yapısında normalize eder; içerik filtresi ile token tükenmesini karıştırmaz.

7. **Alt-ajan FIFO kapasitesi (`subagents/capacity.py:37-158`):**
   - `max_running` doluysa ve `admission_policy == "reject"` ise `SubagentCapacityRejected`; aksi halde `max_queued` sınırına kadar `asyncio.Future` kuyruğu ve `queue_timeout_seconds` zaman aşımı (`72-95`). Slot devri `_release_locked()` ile kuyruktaki ilk canlı bekleyiciye aktarılır (`107-117`); iptal temizliği `asyncio.shield` ile tamamlanır (`127-150`).
   - Ofis için değer: alt-ajan dalgasında süreç/thread patlamasını önleyen bounded kuyruk; iptal sırasında slot sızıntısını engeller.

## 3. Hasat Kimlikleri
- `R21-001`..`R21-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-055` (`loop-repeat-guard`), `BA-056` (`todo-exit-guard`), `BA-057` (`subagent-budget-cap`)
