# R22 İnceleme Notu: `software-agent-sdk`

- **Kaynak:** `refs/yenirefs/software-agent-sdk` (2.323 dosya — `uv` çok-paketli Python monorepo: `openhands-sdk`, `openhands-tools`, `openhands-agent-server`, `openhands-workspace`)
- **Lisans:** `MIT` (`LICENSE:1-17`, Copyright (c) 2026 OpenHands contributors) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Takılma tespiti (`StuckDetector` 5 kalıp), kademeli bağlam sıkıştırma (`condenser/`), LLM retry/backoff ve timeout bütçesi için doğrudan uyarlanabilir SDK çekirdeği.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `openhands-sdk/openhands/sdk/conversation/stuck_detector.py` | 539 | 5 kalıplı takılma dedektörü + aksiyon-hata "nudge" metni | **kullan (MIT)** |
| `openhands-sdk/openhands/sdk/conversation/types.py` | 251 | `StuckDetectionThresholds` (4 eşik) | **kullan (MIT)** |
| `openhands-sdk/openhands/sdk/context/condenser/base.py` | 256 | `CondenserBase`, `RollingCondenser`, SOFT/HARD `CondensationRequirement`, hard context reset | **kullan (MIT)** |
| `openhands-sdk/openhands/sdk/context/condenser/pipeline_condenser.py` | 67 | Sıralı kondenser zinciri; `Condensation` dönünce erken çıkış | **kullan (MIT)** |
| `openhands-sdk/openhands/sdk/llm/utils/retry_mixin.py` | 305 | Tenacity retry + exponential backoff + timeout bütçesi + kota hariç tutma | **kullan (MIT)** |
| `openhands-sdk/openhands/sdk/subagent/`, `critic/`, `security/`, `mcp/` | — | Alt-ajan, kritik, güvenlik, MCP | **atla (bu turda okunmadı; M02/M04 kapsamı)** |
| `openhands-tools/`, `openhands-workspace/`, `openhands-agent-server/` | — | Araç/çalışma alanı/sunucu paketleri | **atla (transport/kabuk; çekirdek mekanizma değil)** |
| `clients/typescript/`, `examples/`, `tests/` | — | TS istemci, örnekler, testler | **atla (doğrulama/örnek)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **5 kalıplı takılma dedektörü (`stuck_detector.py:21-179`, `367-435`; `types.py:226-251`):**
   - Tarama penceresi: `MAX_EVENTS_TO_SCAN_FOR_STUCK_DETECTION = 20` (`24`). Son kullanıcı mesajından sonrası ve (varsa) `mark_resumed()` sonrası esas alınır (`82-113`).
   - Eşikler `StuckDetectionThresholds`: `action_observation = 4`, `action_error = 3`, `monologue = 3`, `alternating_pattern = 6` (`240-251`).
   - Kalıplar: (1) aynı aksiyon + aynı gözlem, (2) aynı aksiyon + aynı hata, (3) monolog (ardışık ajan mesajları), (4) A/B/A/B alternatif aksiyon-gözlem, (5) bağlam-penceresi hatası döngüsü — **5. kalıp bu sürümde `return False` ile TODO** (`476-485`, doğrulanamadı: gerçek uygulaması yok). `1-4` `is_stuck()`'ta çağrılır (`156-179`).
   - `get_action_error_nudge()` eşiğe **ilk** ulaşınca tek seferlik düzeltici metin üretir; aynı hata olayı için tekrar etmez (`367-407`).
   - Ofis için değer: alt-ajan/lead döngüsünü "kaç kez tekrar" seviyesinde yakalar; tek seferlik nudge, sert durdurmadan önce modele kendini düzeltme şansı verir.

2. **Kademeli kondenser (soft/hard) ve pipeline (`condenser/base.py:99-236`, `pipeline_condenser.py:45-62`):**
   - `CondensationRequirement.HARD` → ajan devam edemez, kondenzasyon zorunlu; `SOFT` → istenir ama zorunlu değil. `NoCondensationAvailableException` durumunda SOFT ise ham `View` döner, HARD ise `hard_context_reset()` denenir (`163-202`).
   - `PipelineCondenser.condense()` kondenserleri sırayla uygular; biri `Condensation` döndürürse **erken çıkar** (`45-51`). Aynı davranış async (`53-62`).
   - Ofis için değer: bağlam sıkıştırmayı "tek dev LLM çağrısı" yerine sıralı, kısa devreli bir boru hattına böler; her aşama kendi eşiğiyle çalışır.

3. **Retry/backoff + timeout bütçesi (`llm/utils/retry_mixin.py:32-269`):**
   - Varsayılanlar: `num_retries = 5`, `retry_min_wait = 8`, `retry_max_wait = 64`, `retry_multiplier = 2.0`. Bekleme = `max(exponential, retry_after_seconds(error))` (`187-255`).
   - `TIMEOUT_RETRY_BUDGET_MULTIPLIER = 2`: her deneme tam `timeout` süresini yaktıysa, toplam `2 × timeout` duvar-saati sonrası timeout retry'ı durur (`69-81`, `222-225`).
   - `transient_error_condition()` geçici HTTP hatalarını retry eder ama **kota tükenmesini asla** (`is_quota_exhaustion_error` hariç) (`50-57`).
   - `LLMNoResponseError` + `temperature=0` ise sonraki deneme için `temperature` 1.0'a çekilir (`160-184`).
   - Ofis için değer: 429/5xx/timeout ayrımı ve "timeout'u sonsuz tekrar etme" freni; kota hatasını boşuna retry etmeyerek kotayı korur.

## 3. Hasat Kimlikleri
- `R22-001`..`R22-003` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-058` (`stuck-detector`)
