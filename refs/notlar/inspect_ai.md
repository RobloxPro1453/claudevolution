# R65 İnceleme Notu: `inspect_ai`

- **Kaynak:** `refs/yenirefs/inspect_ai` (2.535 dosya — Python monorepo `src/inspect_ai` + `src/inspect_sandbox_tools`, `pyproject.toml`/`uv.lock`)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2024 UK AI Security Institute) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/bench/` için istatistiksel güven aralığı (`stderr`, `ci`, `ci_wilson`, `bootstrap_stderr`), çok-deneme birleştirme (`epochs`+`reducer`), çok eksenli sert bütçe (token/cost/turn/time/working), üstel geri çekilme ve hata eşiği politikası.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/inspect_ai/scorer/_metrics/std.py` | 604 | `bootstrap_stderr`, `stderr` (kümeli), `ci` (t/bootstrap), `ci_wilson`, `_t_inv_cdf`, `_reg_inc_beta` | **kullan (MIT)** |
| `src/inspect_ai/scorer/_metrics/accuracy.py` | 39 | `accuracy()` — boş skorda 0 dönen güvenli ortalama | **kullan (MIT)** |
| `src/inspect_ai/scorer/_reducer/reducer.py` | 783 | `mode`, `majority`, `mean`, `median` skor birleştiricileri | **kullan (MIT)** |
| `src/inspect_ai/util/_limit.py` | 2.054 | `SampleLimits`, token/cost/message/turn/working/time ağacı, token limit formül dili | **kullan (MIT)** — yalnız `Limit` iskeleti |
| `src/inspect_ai/model/_retry.py` | 278 | `model_retry_config`, exp-jitter bekleme, canlı `max_retries/timeout` geçersiz kılma | **kullan (MIT)** |
| `src/inspect_ai/_eval/task/error.py` | 85 | `fail_on_error`: bool / kesir / mutlak sayı eşiği | **kullan (MIT)** |
| `src/inspect_ai/util/_early_stopping.py` | 93 | `EarlyStopping` protokolü + `EarlyStop`/`EarlyStoppingSummary` şeması | **desen** |
| `src/inspect_ai/_eval/eval.py` | 2.303 | `epochs` çözümleme ve görev yürütme orkestrasyonu | **desen** (dev dosya) |
| `src/inspect_ai/_view/ts-mono`, `docs/`, `examples/` | — | UI alt modülü, belge, örnek eval'ler | **atla** (kapsam dışı) |

*(Kural: tüm önemli dizinler gerekçesiyle listelendi; dev depo olduğu için yalnız çekirdek eval/istatistik alanlarından örneklendi.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Kümeli ve Wilson güven aralıkları (`scorer/_metrics/std.py:17-54, 86-118, 171-258, 261-391`):**
   - `bootstrap_stderr(num_samples: int = 1000, to_float=value_to_float())` — boş skorda `0.0` döner (NaN değil).
   - `stderr(to_float, cluster: str | None = None)`; küme varsa `_clustered_stderr` kullanır: `sqrt(clustered_variance * C / (C - 1)) / len(values)`, `C < 2` ise `0.0` (std.py:86-118).
   - `ci(level: float = 0.95, method: Literal["t","bootstrap"] = "t", num_samples: int = 1000, cluster=None)`; `mean ± t·se`, `df = clusters-1` (kümeli) veya `n-1`; `n < 2` ise aralık noktaya çöker (std.py:237-240).
   - `ci_wilson(level=0.95, ...)`: `[0,1]` dışı skorda `ValueError`; Wilson skoru + Korn-Graubard etkin örneklem `p(1-p)/v̂` (n ile sınırlı), kümeli varyans için `clusters-1` t kritik değeri (std.py:261-391).
   - `_t_inv_cdf` bağımlılıksız: regülerleştirilmiş eksik beta + 100 adım bisection (std.py:437-470); `_reg_inc_beta` Numerical Recipes 6.4 (473-492).
   - Neden değerli: Akıllı Ofis bench raporu "74% vs 78%" gibi nokta tahminlerle karar veremez; bu dört metrik LLM'siz, `npm` bağımlılıksız JS'e taşınabilir (`core/bench/stats.js`).

2. **`epochs` + `reducer`: çok-deneme birleştirme (`scorer/_reducer/reducer.py:12-137`):**
   - `mode_score()` (12-42), `majority_score()` (45-87) — **strict majority**: `value if count * 2 > panel_size else nan` (74); oylar `panel` metadata'sında denetlenebilir saklanır (85).
   - `mean_score()` (90-115), `median_score()` (118-137) — sözlük skorlarda `None` "eksik" sayılır, `0.0`'a çevrilmez (94-98).
   - `eval.py:278-279` docstring: `epochs` tekrar sayısı, `reducer` varsayılan `"mean"`.
   - Neden değerli: Aynı görevi 3 kez koşup "2/3 çoğunluk" veya "medyan" ile karar vermek, tek koşunun gürültüsünü keser; `ofis/` kalite kapısında `mode`/`majority` doğrudan kullanılır.

3. **Çok eksenli sert bütçe ağacı (`util/_limit.py:392-440, 484-519, 647-719`):**
   - `SampleLimits` altı ekseni taşır: `token`, `cost`, `message`, `turn`, `working`, `time` (`_limit.py:398-414`).
   - `token_limit_usage()` sınır yoksa `None`, varsa `int(root.usage)` döner; `turn_count()` bir turu "bir üst düzey `generate()` çağrısı" sayar (`_limit.py:506-519`).
   - `TokenLimit(type="all"|"output"|formül)`: formül `+ - * /`, parantez, tekli eksi ve yalnız `input`/`output` değişkenlerini kabul eder; `ast.parse` ile **inşa anında** doğrulanır, çalışma ortasında patlamaz (`_limit.py:537-609, 655-663`).
   - Dize ayrıştırıcı: `[<type>:]<number>[k|m|b]`, ondalık birimler `k=1_000, m=1_000_000, b=1_000_000_000`; sonuç tam sayı değilse `ValueError` (`_limit.py:674-719`).
   - Neden değerli: "Sert Bütçe" için tek bir `maxTokens` yetersiz; maliyet ve duvar-saati ayrı eksen olmalı. Formül dili (ör. `(input * 0.1) + output:1m`) önbellekli girdiyi indirimli saymayı sağlar.

4. **Üstel geri çekilme + canlı yeniden ayar (`model/_retry.py:49-65, 73-96, 135-140, 171-180`):**
   - `wait_exponential_jitter(**backoff_multiplier(3), max=(30 * 60), jitter=3)` → 3 sn'den başlar, 10. denemede ~25 dk, sonrası 30 dk tavanlı, ±3 sn jitter (yorum 73-78, kod 136-140).
   - `max_retries` **retry sayısıdır**: N retry = N+1 toplam deneme; `timeout` tenacity `stop_after_delay` semantiği (171-180).
   - `live_overrides=True` iken `inspect ctl config` ile uçuş ortasında değiştirilen `max_retries/timeout` çalışan döngüye ulaşır; uçuştaki deneme önce tamamlanır (171-180).
   - Neden değerli: 429/5xx fırtınasında sabit bekleme ya da sonsuz sıkı döngü yerine ölçülü geri çekilme; canlı ayar "kota olayı anında müdahale" demek.

5. **`fail_on_error` eşik politikası (`_eval/task/error.py:5-85`):**
   - `_should_eval_fail(...)`: `False` → asla; `None|True|0` → herhangi bir hata; `< 1` → `error_count >= oran * total`; `>= 1` → `error_count >= mutlak sayı` (8-21).
   - `SampleErrorHandler(defer_fractional=True)` kesirli eşiği koşu sonuna erteler; aksi halde büyüyen `total` yüzünden erken iptal olur (38-45, 76-81).
   - Neden değerli: 200 görevlik bench'te %2 hata toleransı tanımlanabilir; tek geçici hata tüm raporu çöpe atmaz.

6. **Erken durdurma protokolü (`util/_early_stopping.py:13-93`):**
   - `EarlyStop(id, epoch, reason?, metadata?)` (13-27); `EarlyStopping` protokolü: `start_task(task, samples, epochs)`, `schedule_sample(id, epoch) -> EarlyStop | None`, `complete_sample(id, epoch, scores)`, `complete_task() -> dict` (42-93).
   - Neden değerli: "ilk N görevde %0 başarı → kalanı koşma" gibi bütçe koruması, `ofis/` bench'ine takılabilir bir kanca olarak modellenebilir.

## 3. Hasat Kimlikleri
- `R65-001`..`R65-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-105` (`bench-statistical-ci`), `BA-113` (`token-budget-formula-guard`)
