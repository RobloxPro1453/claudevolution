# R70 İnceleme Notu: `dspy`

- **Kaynak:** `refs/yenirefs/dspy` (754 dosya — Python; `dspy/primitives`, `dspy/evaluate`, `dspy/teleprompt`, `dspy/adapters`)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2023 Stanford Future Data Systems) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/bench/` için `Example`/`Prediction` sözleşmesi, metrik tabanlı değerlendirme, hata bütçesi (`max_errors`), "geride kalan örnek" (straggler) yeniden gönderimi ve skorlu tahminlerin aritmetiği.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `dspy/evaluate/evaluate.py` | 415 | `EvaluationResult`, `Evaluate.__call__`, `max_errors`, `failure_score`, `timeout`, `straggler_limit`, CSV/JSON çıktısı | **kullan (MIT)** |
| `dspy/utils/parallelizer.py` | 307 | `ParallelExecutor`: sıralı/paralel, hata bütçesi ile iptal, straggler yeniden gönderimi, ilerleme | **kullan (MIT)** |
| `dspy/primitives/prediction.py` | 173 | `Prediction(Example)`: `score` ile karşılaştırma/aritmetik, `Completions`, `get_lm_usage()` | **kullan (MIT)** |
| `dspy/primitives/example.py` | 358 | `Example.with_inputs()` → `inputs()` / `labels()` ayrımı | **kullan (MIT)** |
| `dspy/teleprompt/*` | — | Bootstrap/MIPRO/GEPA optimizasyonları | **desen** (bu turda incelenmedi) |
| `dspy/adapters/*`, `dspy/signatures/*` | — | Prompt biçimleme ve imza çözümleme | **atla** (kapsam dışı) |
| `dspy/_vendor/`, `tests/` | — | Gömülü bağımlılıklar, testler | **atla** |

*(Kural: 754 dosya; değerlendirme çekirdeğinden örneklendi. Okunmayan alan: `teleprompt/`, `adapters/`, `signatures/`, `datasets/`.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **`Evaluate` sözleşmesi ve hata bütçesi (`evaluate.py:48-123, 176-198`):**
   - Parametreler: `max_errors: int | None = None`, `failure_score: float = 0.0`, `timeout: float = 120`, `straggler_limit: int = 3`, `num_threads`.
   - `max_errors` verilmezse `dspy.settings.max_errors` devralınır (179).
   - `process_item(example)`: `prediction = program(**example.inputs())`, `score = metric(example, prediction)` (186-189).
   - Başarısız/bitmemiş örnek `None` dönerse `(dspy.Prediction(), failure_score)` ile değiştirilir — yani hata **0 puan** sayılır ama koşu çökmez (194).
   - Skor: `score=round(100 * ncorrect / ntotal, 2)` (239-242).
   - Neden değerli: Metrik sözleşmesi `(example, prediction) -> float` kadar sade; `ofis/` bench'inde "hata = 0 puan, ama en fazla N hata" politikası doğrudan uygulanabilir.

2. **Straggler yeniden gönderimi — en fazla bir kez (`parallelizer.py:233-264`):**
   - Yalnız `0 < timeout` ve **kalan iş sayısı `<= straggler_limit`** iken kontrol edilir (234).
   - Her öğe için başlangıç zamanı `start_time_map`'te tutulur; `now - st >= timeout` ise yeniden gönderilir ve `resubmitted` kümesine eklenir — **öğe başına en fazla bir kez** (238-261).
   - Havuz kapanıyorsa (`RuntimeError`) yeniden gönderim "best-effort" atlanır; tüm eval çökertilmez (251-257).
   - Neden değerli: Tek bir takılan örnek tüm bench'i kilitlememeli; ama sınırsız yeniden gönderim de kaynak yakmamalı. Bu "son 3 örnekte, 120 sn'yi aşanı bir kez yeniden dene" kuralı doğrudan uyarlanabilir.

3. **Hata bütçesi aşılınca iptal (`parallelizer.py:77-94`):**
   - `safe_func` istisnayı yakalar, `error_count += 1`; `error_count >= max_errors` olunca `cancel_jobs.set()`.
   - `_execute_sequential` / `_execute_parallel` sonunda `cancel_jobs` set ise `Exception("Execution cancelled due to errors or interruption.")` fırlatır (123-125, 272-274).
   - `KeyboardInterrupt` da aynı bayrağı set eder (116-119).
   - Neden değerli: "Sert bütçe" yalnız token değil **hata sayısı** için de gerekli; %50 örnek patlarken koşuyu sürdürmek anlamsız.

4. **Skorlu `Prediction` aritmetiği ve karşılaştırma (`prediction.py:4-16, 53-77`):**
   - `Prediction` `Example`'dan türer; `score` alanı varsa `<, >, <=, >=` ve `+, /` skor üzerinden çalışır; eşitlik altta yatan veri deposuna göre (9-16).
   - `__float__`: `score` yoksa `ValueError` (53-56); `__add__`/`__truediv__` float/int veya `Prediction` kabul eder (58-77).
   - `_lm_usage` + `get_lm_usage()`/`set_lm_usage()` ile tahmin başına token kullanımı taşınır (24-31).
   - Neden değerli: Çok adımlı değerlendirmede skorları `sum(...)`/`ortala` ile birleştirmek tip güvenli olur; kullanım bilgisi sonuçla birlikte taşınır.

5. **Girdi/etiket ayrımı (`example.py:229-288`):**
   - `with_inputs(*keys)` yeni bir kopya döndürür ve `_input_keys` kümesini set eder (251-253).
   - `inputs()` `with_inputs` çağrılmamışsa `ValueError`; yalnız girdi anahtarlarını içeren yeni `Example` döndürür (269-277). `labels()` geri kalan alanları döndürür (279-288).
   - Neden değerli: Aynı örnek hem prompt'a giren alanları hem beklenen çıktıyı taşır; yanlışlıkla etiketi prompt'a sızdırmayı API düzeyinde engeller.

6. **Sonuç dışa aktarma ve ilerleme metriği (`evaluate.py:196-242, 289-307`):**
   - `ncorrect = sum(score for *_, score in results)`; log `Average Metric: ncorrect / ntotal (yüzde)`.
   - `save_as_csv` / `save_as_json`: örnek + tahmin birleştirilip metrik adı sütunu eklenir; sütun sırası ilk görülme sırasına göre (`dict.fromkeys`) (211-237, 244-255).
   - İlerleme çubuğu `compare_results=True` iken **ortalama metriği** gösterir: `Average Metric: nresults / ntotal` (`parallelizer.py:289-307`).
   - Neden değerli: Uzun bench koşusunda "kaç örnek işlendi" değil "ortalama skor ne" görmek gerekir; CSV/JSON çıktısı rapora hazır.

## 3. Hasat Kimlikleri
- `R70-001`..`R70-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-112` (`metric-contract-eval`)
