# R41 İnceleme Notu: `skills` (Anthropic — **NO_ROOT_LICENSE / YALNIZ DESEN**)

- **Kaynak:** `refs/yenirefs/skills` (469 dosya; 19 beceri klasörü + `spec/` + `template/`)
- **Lisans:** **`NO_ROOT_LICENSE`** — depo kökünde `LICENSE*` **yok**; yalnız klasör bazlı `LICENSE.txt` var. İncelenen `skills/skill-creator/LICENSE.txt:1-2` **Apache-2.0**'dır, ancak yönerge gereği bu depo **YALNIZ DESEN** kapsamındadır: kodu kopyalama/aktarma, yalnız kavramsal mimari deseni uyarla.
- **Akıllı Ofis Rolü:** Beceri tanımının (`description`) tetiklenme oranını ölçen eval döngüsü, train/test holdout ile aşırı-uyumu engelleyen iyileştirme ve pass/time/token istatistiklerini birleştiren bench özeti. `yetenekler/` kabul kapısı ve `core/bench` beceri ölçümü için desen kaynağı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `skills/skill-creator/scripts/run_eval.py` | 310 | Sorgu setiyle `claude -p` çalıştırıp `Skill`/`Read` tetiklenmesini ölçer; `should_trigger` başına geçme oranı | **desen (NO_ROOT_LICENSE)** |
| `skills/skill-creator/scripts/run_loop.py` | 328 | Eval + description iyileştirme döngüsü; stratified train/test holdout, körleştirilmiş geçmiş, test skoruna göre en iyi seçim | **desen** |
| `skills/skill-creator/scripts/aggregate_benchmark.py` | 401 | `grading.json`'lardan mean/stddev/min/max ve config'ler arası delta; `benchmark.json` + `benchmark.md` | **desen** |
| `skills/skill-creator/scripts/utils.py` | 47 | `SKILL.md` frontmatter ayrıştırıcı; `>`/`|` blok skaler ve girintili devam satırları | **desen** |

*(Bu turda yalnız yukarıdaki 4 dosya açıldı; `eval-viewer/`, `agents/` ve diğer 18 beceri kapsam dışı.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Tetiklenme oranı eval'i (`run_eval.py:184-256,264-268`):**
   - CLI varsayılanları: `--num-workers 10`, `--timeout 30`, `--runs-per-query 3`, `--trigger-threshold 0.5`.
   - Her sorgu için `trigger_rate = sum(triggers)/len(triggers)`; `should_trigger=true` ise `rate >= 0.5` geçer, `false` ise `rate < 0.5` geçer. Sonuç `{query, should_trigger, trigger_rate, triggers, runs, pass}`.
   - `run_single_query()` geçici bir `.claude/commands/<ad>-skill-<uuid>.md` oluşturur (description'ı YAML blok skaler olarak yazar), `claude -p ... --output-format stream-json --include-partial-messages` çalıştırır ve `finally`'de dosyayı siler.
2. **Erken tetikleme algılama (`run_eval.py:96-181`):**
   - `stream_event` / `content_block_start` içinde tool `Skill` veya `Read` ise `pending_tool_name` işaretlenir; `input_json_delta` biriktirilip geçici komut adı görülünce **tam asistan mesajını beklemeden** `True` döner.
   - Başka tool çağrısı görülürse `False`; `message_stop`'ta biriken JSON kontrol edilir; `finally` süreç hâlâ canlıysa `kill()+wait()`.
3. **Stratified holdout + körleştirilmiş iyileştirme (`run_loop.py:24-44,193-241`):**
   - `split_eval_set(eval_set, holdout, seed=42)` `should_trigger` bazında ayırır, her gruptan en az 1 test örneği alır; varsayılan `--holdout 0.4`.
   - İyileştiriciye verilen geçmiş `test_` ile başlayan alanlar **çıkarılarak** körleştirilir; en iyi iterasyon **test** skoruna göre seçilir (test yoksa train).
   - `--max-iterations 5`; train tamamen geçerse erken çıkar.
4. **Bench özet istatistikleri (`aggregate_benchmark.py:45-64,176-224,281-335`):**
   - `calculate_stats()`: ortalama, örneklem stddev (`n-1`), min, max; 4 ondalığa yuvarlar.
   - Config başına `pass_rate/time_seconds/tokens` özeti; ilk iki config arasında `delta` (`+0.00`, `+0.0`, `+0` biçimleri).
   - `generate_markdown()` pass/time/token satırlarını `% ± %`, `s ± s` ve tam sayı olarak tabloya yazar; `notes` varsa listeler.
   - İki dizin düzeni desteklenir: doğrudan `eval-*` veya `runs/eval-*`; config adları sabit değil, `run-*` içeren dizinlerden dinamik keşfedilir.
5. **Frontmatter ayrıştırıcı (`utils.py:7-47`):**
   - Açılış/kapanış `---` zorunlu; `name:` tek satır, `description:` `>`, `|`, `>-`, `|-` ise girintili devam satırları tek boşlukla birleştirilir; tırnaklar sıyrılır.
   - YAML kütüphanesi yok; beceri meta verisi için sıfır bağımlılıklı yeterli çözüm.
6. **Canlı HTML rapor döngüsü (`run_loop.py:139-151,270-279`):**
   - Her iterasyonda `generate_html(... auto_refresh=True)` ile canlı rapor yazılır ve tarayıcıda açılır; sonuç `results.json` + `report.html` olarak timestamp'li dizine kaydedilir.

## 3. Hasat Kimlikleri
- `R41-001`..`R41-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-041` (`skill-trigger-eval-loop`)
