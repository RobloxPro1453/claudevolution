# R90 İnceleme Notu: `opik`

- **Kaynak:** `refs/yenirefs/opik` (14.199 dosya — **dev depo; yalnız izleme/değerlendirme çekirdeğinden örneklendi**)
- **Lisans:** `Apache-2.0` (`LICENSE:1-203`, Copyright 2024 Comet ML, Inc.) — **Kod + Desen alınabilir (atıfla; NOTICE korunmalı)**
- **Akıllı Ofis Rolü:** Üretim izlerinde **güvenli rastgele örnekleme** (`sampling_rate`), değerlendirme başına **yumuşak USD bütçesi**, sınırlı araç-çağrısı döngüsü, kademeli iz sıkıştırma (FULL/MEDIUM/SKELETON), 10 MB okuma önbelleği ve yes/no karar puanlayıcı; `core/eval/` ve `core/fleet/` gözlemlenebilirliği için.

> **Kapsam notu (dev depo):** 14.199 dosyanın tamamı okunmadı. Bu turda yalnız `apps/opik-backend` altındaki **online scoring / trace tool / budget** çekirdeğinden örneklendi. Frontend, SDK'lar, optimizer, dokümantasyon, E2E/yük testleri ve deployment kapsam dışı bırakıldı (gerekçe: izleme/eval çekirdeği değil).

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `apps/opik-backend/.../events/OnlineScoringSampler.java` | 497 | `sampling_rate` ile güvenli rastgele örnekleme; `sampled/skipped_disabled/skipped_filter/skipped_sampling` kararları ve OTel sayacı | **kullan (Apache-2.0)** |
| `apps/opik-backend/.../events/BudgetGuard.java` | 162 | Değerlendirme başına `maxCostUsd`; yumuşak "wrap-up" eşiği, fail-open fiyatlama, `markBudgetEnforced()` | **kullan (Apache-2.0)** |
| `apps/opik-backend/.../events/ToolCallLoop.java` | 310 | `MAX_TOOL_CALL_ROUNDS=10`, kümülatif araç-çıktısı bütçesi `150_000` karakter, bütçe tükendi sentinel'i, iki farklı wrap-up mesajı | **kullan (Apache-2.0)** |
| `apps/opik-backend/.../events/BoundedSpanAccumulator.java` | 60 | Span ön-yüklemesini yaklaşık JSON baytıyla sınırlama; taşınca tamponu boşaltma | **kullan (Apache-2.0)** |
| `apps/opik-backend/.../events/tools/TraceCompressor.java` | 203 | FULL `< 8.000` token, MEDIUM `< 50.000` token, SKELETON; 1.000 karakterlik alan kırpma | **kullan (Apache-2.0)** |
| `apps/opik-backend/.../events/tools/ReadTool.java` | 662 | `CACHE_CAP_CHARS=10 MB`, `CAP_FALLBACK_LIMITS={100k,10k,1k}`, `OUTPUT_SAFETY_CHARS=40.000`, tier düşürme | **kullan (Apache-2.0)** |
| `apps/opik-backend/.../events/tools/Tokens.java` | 17 | `len(text)/4` token tahmini (±%20 İngilizce) | **kullan (Apache-2.0)** |
| `apps/opik-backend/.../events/DecisionScoringService.java` | 233 | Yes/no karar API'si; `TRUE_THRESHOLD=0.5`, soru anahtarları `q0..`, bağlam tahmini | **kullan (Apache-2.0)** |
| `apps/opik-backend/.../api/metrics/MetricType.java` | 24 | 20 izleme metriği (feedback, token, süre, maliyet, hata oranı, guardrail) | **desen** |
| `apps/opik-frontend/`, `apps/opik-documentation/`, `apps/opik-python-backend/`, `apps/opik-sandbox-executor-python/` | — | UI, doküman, Python backend, sandbox | **atla** (izleme/eval çekirdeği değil; ayrıca dev depo kapsam disiplini) |
| `sdks/{python,typescript,opik_optimizer,genui,code_generation}/` | — | SDK ve optimizer yüzeyleri | **atla** (bu turda backend çekirdeği esas) |
| `tests_end_to_end/`, `tests_load/`, `deployment/`, `extensions/`, `scripts/` | — | E2E/yük testi, dağıtım, eklenti, betik | **atla** (çalıştırma/altyapı; salt-okunur tarama kuralı) |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Güvenli örnekleme + karar metrikleri (`OnlineScoringSampler.java:72-120,354-405`):**
   - Kararlar: `sampled`, `skipped_disabled`, `skipped_filter`, `skipped_sampling`.
   - `secureRandom = SecureRandom.getInstanceStrong()`; `secureRandom.nextFloat() >= evaluator.getSamplingRate()` ise atlanır (yani `samplingRate=0.1` ≈ %10).
   - Yalnız `end_time != null` tamamlanmış izler puanlanır; `Source.EXPERIMENT` izlerinde filtre ve örnekleme uygulanmaz (deney akışı "üretim akışı" değildir).
   - OTel sayacı `online_scoring_sampler_decisions_total`; etiketler `workspace_id`, `workspace_name`, `evaluator_type`, `decision`.
   - Ofis'in "her izi LLM'e gönderme; %N örnekle ve kararı ölç" politikası için.

2. **Değerlendirme başına yumuşak bütçe (`BudgetGuard.java:16-162`):**
   - `maxCostUsd == null` veya `<= 0` → `UNLIMITED` singleton; model çözülemezse fail-open.
   - `track(Mono<ChatResponse>)` her LLM çağrısını `doOnNext` ile ücretlendirir; maliyet `CostService.price(model, provider, usage, null, priceLayers)` ile süreç içinde hesaplanır (DB/ağ turu yok).
   - `shouldWrapUp()`: `spentUsd >= limitUsd`; **sert tavan değil**, yeni tur başlatmayı durdurur; wrap-up çağrısı da ücretlendirildiği için hafif aşım tasarım gereğidir.
   - `markBudgetEnforced()` yalnız gerçekten bekleyen araç çağrıları terk edildiğinde çağrılır; doğal duruş "bütçe kesti" diye etiketlenmez.
   - Ofis'in `core/agents/budget.js` modülünde "sert kill değil, dürüst bitirme" kuralı.

3. **Sınırlı araç-çağrısı döngüsü (`ToolCallLoop.java:51-94,192-275`):**
   - `MAX_TOOL_CALL_ROUNDS = 10`; `CUMULATIVE_TOOL_OUTPUT_BUDGET_CHARS = 150_000` (~2 karakter/token varsayımıyla ~75 bin token; 128 K pencerede ~50 K token başka içeriğe pay).
   - Bütçe aşılınca sonraki araç çağrıları `BUDGET_EXHAUSTED_MESSAGE` sentinel'i döner; model eldeki veriyle cevap vermek zorunda kalır.
   - `WRAP_UP_USER_MESSAGE` ("araştırma tamamlandı") ile `BUDGET_WRAP_UP_USER_MESSAGE` ("bütçe kesildi, kısmi veriyle en iyi cevabı ver") ayrı; ikincisi yalnız `wasBudgetEnforced()` true ise.
   - Araç sonuçları `concatMap` ile sırayla yürütülür (OpenAI/Anthropic araç sonuç sırasını reddeder).
   - Ofis'in alt-ajan araç döngüsünde "10 tur + 150 K karakter" çift tavanı.

4. **Kademeli iz sıkıştırma (`TraceCompressor.java:17-41,130-142`):**
   - `FULL_TOKEN_LIMIT = 8_000`, `MEDIUM_TOKEN_LIMIT = 50_000`, `STRING_TRUNCATION_LENGTH = 1000`.
   - `pickTier()`: `Tokens.estimate(fullJson)` `< 8k` → FULL; `< 50k` → MEDIUM (1.000 karakterden uzun string alanlar `PathAwareTruncator` ile kırpılır, jq yolu ipucu bırakılır); üstü → SKELETON.
   - SKELETON yalnız kimlik, `span_count`, `error_count`, `total_duration_ms` ve `id/name/type` span ağacı taşır; SUMMARY de SKELETON'a düşer.
   - Ofis'in iz görüntüleyicisinde "önce özet, gerekirse jq ile tam alan" deseni.

5. **Okuma önbelleği ve çıktı güvenliği (`ReadTool.java:66-105`):**
   - `CACHE_CAP_CHARS = 10 * 1024 * 1024`; FULL form bu sınırı aşarsa MEDIUM kırpılmış form önbelleğe alınır ve `cache_warning` eklenir.
   - `CAP_FALLBACK_LIMITS = {100_000, 10_000, 1_000}` sırayla denenir.
   - `OUTPUT_SAFETY_CHARS = 40_000` (~2 karakter/token ile ~20 K token); aşılırsa tier bir kademe düşürülür (FULL→MEDIUM→SKELETON); SKELETON'da da aşılırsa uyarı loglanır ve sonuç yine döner (JSON zarfı bozulmasın).
   - Ofis'in `read` aracında "önbellekte tam, modele kırpılmış" ayrımı.

6. **Sınırlı span ön-yüklemesi (`BoundedSpanAccumulator.java:11-59`):**
   - `maxPreloadBytes` eşiği; her span için `JsonUtils.getSerializedLengthInBytes(input/output/metadata)` toplanır.
   - Eşik aşılırsa `spans.clear()` + `overflowed=true`; araç yolu trace başına isteğe bağlı drillemeye düşer.
   - Tek reaktif abonelikte, kilitsiz; alan mutasyonları sıralı sinyallere dayanır.
   - Ofis'in "thread izlerini önden yükleme" yolunda bellek patlamasını önler.

7. **Kaba token tahmini (`Tokens.java:5-16`):**
   - `estimate(text) = text.length() / 4`; İngilizce için ±%20; yalnız tier seçimi için yeterli, gerçek sayım gerekirse model tokenizörüne geçilir.
   - Ofis'te hızlı yol: pahalı tokenizörden önce kaba eleme.

8. **Yes/no karar puanlayıcı (`DecisionScoringService.java:43-116`):**
   - `TRUE_THRESHOLD = 0.5`; her puan için `DecisionsQuestion.noul(...)` (yes/no) sorusu; sorular `q0`, `q1`… konum anahtarıyla (serbest metin adı API'de reddedilebilir).
   - `MAX_SUMMARY_CHARS = 1000`; `estimateTokens()` `chars / charsPerToken`; `exceedsContext()` modelin bağlam uzunluğuyla karşılaştırır.
   - Ofis'in "LLM hakemi yerine ucuz karar API'si" için ikinci yol.

## 3. Hasat Kimlikleri
- `R90-001`..`R90-009` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-093` (`izleme-ornekleme-ve-butce`), `BA-094` (`kademeli-iz-kompaktlama`)
