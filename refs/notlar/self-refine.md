# R72 İnceleme Notu: `self-refine`

- **Kaynak:** `refs/yenirefs/self-refine` (114 dosya, 6 görev ailesi: `gsm`, `pie`, `commongen`, `sentiment_reversal`, `acronym`, `responsegen`)
- **Lisans:** `Apache-2.0` (`LICENSE:1-201`, doldurulmuş telif satırı yok; standart Apache-2.0 metni `LICENSE:1-3` başlığıyla) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/evolve` içindeki öz-iyileştirme döngüsüne (üret → eleştiri → düzelt → dur) kanıtlı durma ölçütü, tur-başına geri-bildirim biriktirme ve uzun koşularda kontrol noktalı devam deseni verir.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/gsm/run.py` | 107 | `iterative_gsm()`: `max_attempts` tavanı + `"it is correct"` görünce erken `break`; varsayılan `max_attempts=4` | **kullan (Apache-2.0)** |
| `src/pie/run.py` | 151 | Aynı döngünün `"this code is not slow"` durma ölçütü; 20'de bir ara kayıt; `backup_file` ile kaldığı yerden devam; `.v{v}` çıktı sürümleme | **kullan (Apache-2.0)** |
| `src/gsm/feedback.py` | 80 | `GSMFeedback`: `max_tokens=600`, `stop_token="### END"`, çıktıyı `def solution():` etrafında feedback/çözüm olarak ikiye ayırma, örnek havuzuna geri yazma | **kullan (Apache-2.0)** |
| `src/utils.py` | 41 | `Prompt.make_query()` ve `retry_parse_fail_prone_cmd` (`max_retries=3`, `ValueError/KeyError/IndexError`) | **kullan (Apache-2.0)** |
| `src/sentiment_reversal/task_iterate.py` | 273 | `feedback_history` + `transferred_reviews_history` ile çok-turlu örnek birikimi | **desen** |
| `src/commongen/run.py`, `src/acronym/run.py`, `src/responsegen/run.py` | 145 / 95 / 145 | Aynı iskeletin farklı görevlere kopyası; tekilleştirme yok | **atla (tekrar)** |
| `src/readability/*`, `src/pie/pie_eval.py` | 56–287 | Alana özgü ölçüm/`gpt-4` hakem betikleri | **atla (ölçüm hattı değil)** |

*(Kural: Önemli tüm dizinler/dosyalar tabloda gerekçesiyle yer almalı; sessiz atlama yok.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Geri-bildirim döngüsü ve iki katmanlı durma ölçütü (`src/gsm/run.py:15-51`, `src/pie/run.py:49-69`):**
   - Exact fonksiyon: `iterative_gsm(question, max_attempts, feedback_type, temperature)`
   - Döngü: `while n_attempts < max_attempts:` (`gsm/run.py:34`); erken çıkış: `if "it is correct" in fb_and_maybe_soln["feedback"].lower(): break` (`:44-45`). PIE varyantı `if "this code is not slow" in feedback.lower(): break` (`pie/run.py:62-63`).
   - Varsayılan tavan: `--max_attempts` `default=4` (`gsm/run.py:101`), PIE'de `default=3` (`pie/run.py:136`).
   - Neden değerli: Sert bütçe (tavan) ile anlamsal yakınsama (model "doğru" dedi) ayrı iki sinyaldir; sadece birine güvenmek ya sonsuz döngü ya erken kesme üretir. Ofis'in `core/evolve` döngüsü aynı ikiliyi kullanmalı.

2. **Geri bildirimi bağlama örnek olarak ekleme (`src/gsm/feedback.py:56-66`):**
   - Exact fonksiyon: `GSMFeedback.update_prompt(solution, improved_soln, feedback)`
   - `new_example = f"{prefix}{gen_ans}"`; `self.prompt = f"{self.prompt}{new_example}"` — her tur önceki eleştiri + düzeltilmiş çözüm kalıcı prompt'a eklenir.
   - Neden değerli/riskli: Modelin aynı hatayı tekrarlamasını azaltır; ancak prompt her turda büyür (bu depoda budama yok). Ofis'te "son N örnek" halkası ile sınırlandırılmalı (bkz. TextGrad `gradient_memory`).

3. **Kontrol noktalı devam (`src/pie/run.py:79-108`):**
   - `if i % 20 == 0: pd.DataFrame(results).to_json(outfile + f".{i}.jsonl", ...)` (`:102-103`); GSM'de `i % 10` (`gsm/run.py:68-69`).
   - `backup_file` verilirse `processed_inputs = set(backup_df["submission_id_v0"].tolist())` ve `if row["submission_id_v0"] in processed_inputs: continue` (`:84-94`).
   - Neden değerli: Uzun benchmark/evrim koşularında çökme sonrası yeniden iş yapmama.

4. **Çıktı dosyası sürümleme (`src/pie/run.py:144-151`):**
   - Çıktı varsa `while os.path.exists(args.outfile + f".v{v}"): v += 1` ile çakışmasız `v{n}` soneki; `gsm/run.py:106` ise parametreleri dosya adına gömer (`fb_{feedback_type}.temp_{temperature}.engine_{ENGINE}`).
   - Neden değerli: Aynı benchmark'ın farklı ayarlarla koşularını yan yana tutar, önceki sonucu ezmez.

5. **Ayrıştırma hatasına dayanıklı sarmalayıcı (`src/utils.py:26-45`):**
   - Exact: `retry_parse_fail_prone_cmd(func, max_retries=3, exceptions=(ValueError, KeyError, IndexError))`
   - `while retries:` → `return func(...)`; hata olursa `retries -= 1`, tükenince `return None`.
   - Neden değerli: LLM çıktısı ayrıştırma hataları geçicidir; ama `None` dönüşü çağıran tarafta kontrol edilmezse sessiz kayıp olur. Ofis'te `null` yerine `{ok:false, reason}` dönmeli.

## 3. Hasat Kimlikleri
- `R72-001`..`R72-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-115` (`feedback-refine-loop`)
