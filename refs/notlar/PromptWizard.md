# R74 İnceleme Notu: `PromptWizard`

- **Kaynak:** `refs/yenirefs/PromptWizard` (104 dosya; `promptwizard/glue/` altında `common`, `promptopt`, `paramlogger`)
- **Lisans:** `MIT` (`LICENSE:1-21`, `Copyright (c) Microsoft Corporation.`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/evolve` ve `yetenekler/` kalite hattında görev-farkındalıklı prompt/örnek optimizasyonu: aday üret → mini-batch puanla → iyi/kötü ayrımına göre iki farklı eleştiri şablonuyla iyileştir → en iyi N'i tut. Ayrıca her LLM aşamasını JSONL'e kaydeden sıfır-bağımlı izleme deseni.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `promptwizard/glue/promptopt/techniques/critique_n_refine/core_logic.py` | 528 | `CritiqueNRefine`: stil mutasyonu, mini-batch puanlama, eleştiri+iyileştirme, top-N seçimi, `get_best_prompt()` döngüsü | **kullan (MIT)** |
| `promptwizard/glue/promptopt/techniques/common_logic.py` | 104 | `DatasetSpecificProcessing`: `<START>/<END>`, `<ANS_START>/<ANS_END>` regex'leri, `normalize_prediction()`, `access_answer()` | **kullan (MIT)** |
| `promptwizard/glue/promptopt/techniques/critique_n_refine/base_classes.py` | 69 | `CritiqueNRefineParams`: `style_variation`, `questions_batch_size`, `min_correct_count`, `max_eval_batches`, `top_n`, `mutate_refine_iterations` | **kullan (MIT)** |
| `promptwizard/glue/promptopt/instantiate.py` | 153 | `GluePromptOpt`: YAML→sınıf, `seen_set_size`/`few_shot_count` veri boyutuna göre kısma | **kullan (MIT)** |
| `promptwizard/glue/paramlogger/__init__.py` | 118 | `ParamLogger.log_io_params` dekoratörü: her metodun girdi/çıktısını `io_logs.jsonl`; `CHAINED_LOG` ile tur bazlı birleşik kayıt | **kullan (MIT)** |
| `promptwizard/glue/common/llm/llm_mgr.py` | 175 | `LLMMgr.chat_completion`, isteğe bağlı `TokenCountingHandler`, `max_new_tokens=4096`; istisnayı yutup sabit yanıt dönme | **desen** |
| `promptwizard/glue/common/llm/custom_llm.py`, `llm_helper.py` | 17 / 23 | İnce sarmalayıcılar | **atla (ince)** |
| `demos/bbh/description.py` | 79 | Tek demo betiği | **atla (demo)** |

*(Kural: Önemli tüm dizinler/dosyalar tabloda gerekçesiyle yer almalı; sessiz atlama yok.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Mini-batch puanlama + erken kabul (`core_logic.py:170-215`):**
   - Exact: `get_prompt_score(self, instructions, params)`
   - Her aday için: `dataset_subset = random.sample(self.dataset, params.questions_batch_size)` (`:189`).
   - Döngü koşulu: `while not critique_example_set and correct_count < params.min_correct_count and count < params.max_eval_batches:` (`:191-193`).
   - Yanlış örnek yoksa yeni batch çekilir ve `correct_count += 1` (`:202-207`); skor `correct_count/count` (`:212`).
   - Neden değerli: Tek seferlik büyük değerlendirme yerine "iyi prompt erken biter" bütçesi; `count` tabanı sıfıra bölmeyi engeller. Ofis bench'inde pahalı LLM değerlendirmesini erken kesmek için doğrudan kullanılabilir.

2. **İki yönlü eleştiri: iyi promptu da iyileştir (`core_logic.py:122-168,217-237`):**
   - `critique_and_refine(prompt, critique_example_set, further_enhance)`; `further_enhance=True` → `meta_positive_critique_template`, aksi halde `meta_critique_template` (`:139-144`).
   - `refine_prompts`: `if score >= params.min_correct_count/params.max_eval_batches:` iyi dal, else kötü dal (`:229-234`).
   - Eleştiri yanıtı `re.findall(DatasetSpecificProcessing.TEXT_DELIMITER_PATTERN, refined_prompts)` ile sökülür; boşsa `ValueError("The LLM ouput is not in the expected format...")` (`:156-161`).
   - Neden değerli: "Sadece başarısızı düzelt" yaklaşımı yerel optimuma takılır; başarılı prompt için farklı eleştiri istemi kullanmak çeşitlilik üretir.

3. **Beraberlik kırıcı: skor eşitse prompt uzunluğu (`core_logic.py:274-296`):**
   - Exact: `select_top_prompts(prompt_score_list, top_n, resolve_tie_criteria)`
   - `resolve_tie_criteria == 'max'` → anahtar `[score, len(prompt)]`; `'min'` → `[score, -1*len(prompt)]`; `sorted(..., reverse=True)[:top_n]`.
   - Neden değerli: Skor eşitliğinde deterministik seçim sağlar; aynı girdiyle aynı sonucu üretmek bench tekrarlanabilirliği için şarttır.

4. **Sınırlayıcı tabanlı çıktı ayrıştırma ve normalizasyon (`common_logic.py:25-58,98-108`):**
   - Sabitler: `TEXT_DELIMITER_PATTERN = r"(?s)(?<=<START>)(.*?)(?=<END>)"`, `ANSWER_START = "<ANS_START>"`, `ANSWER_END = "<ANS_END>"`, `INVALID_ANS = "[invalid]"` (`:31-36`).
   - `normalize_prediction()`: ` and ` → boşluk, `Sentence 1:`/`Sentence 2:` temizliği, ilk satır, ilk cümle (`.`), küçük harf, `-`→boşluk, tüm noktalama silme (`:40-58`).
   - Neden değerli: LLM'in serbest biçimli yanıtını deterministik karşılaştırmaya çevirir; sıfır-token doğrulama kapısının temelidir.

5. **Her LLM aşamasını JSONL'e kaydeden dekoratör (`paramlogger/__init__.py:49-96`):**
   - `dump_chained_log_to_file(file_name="chained_logs")` → `chained_logs.jsonl` (`:49-57`).
   - `log_io_params` her çağrıda `run_method_get_io_dict()` ile girdi/çıktıyı alır, `uuid4` `SAMPLE_UNQ_ID` ekler, `io_logs.jsonl`'e append eder (`:86-95`).
   - `get_best_prompt()` her turda `append_dict_to_chained_logs({"round_num", "best_prompt", "score"})` (`core_logic.py:519-522`).
   - Neden değerli: Hangi turda hangi promptun kaç skor aldığını LLM'siz yeniden inşa etmeyi sağlar; ofis `core/bench` kanıt kaydı için birebir desen.

## 3. Hasat Kimlikleri
- `R74-001`..`R74-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-117` (`prompt-critique-batch-optimizer`)
