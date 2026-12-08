# R34 İnceleme Notu: `openevolve`

- **Kaynak:** `refs/yenirefs/openevolve` (634 dosya)
- **Lisans:** `Apache-2.0` (`LICENSE:1-169`; kökte `NOTICE` yok, lisans metninde proje sahibine ait açık bir telif satırı yok) — **Kod + Desen (atıfla)**
- **Akıllı Ofis Rolü:** `core/evolve/*` için MAP-Elites ada arşivi, kademeli (cascade) değerlendirme, erken durma ve `EVOLVE-BLOCK` dışı-dokunulmazlık kapısı; bench/öz-evrim hattının "hangi aday hayatta kalır" kararını LLM'siz deterministik kodla verir.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `openevolve/database.py` | 2.992 | `ProgramDatabase`: ada/feature-map/arşiv, `_is_better`, `_enforce_population_limit`, göç | **kullan (Apache-2.0)** |
| `openevolve/config.py` | 655 | `DatabaseConfig`/`EvaluationConfig` sabitleri (popülasyon, göç, eşik, timeout) | **kullan (Apache-2.0)** |
| `openevolve/evaluator.py` | 1.127 | `_cascade_evaluate` 3 aşamalı kapı, `_run_with_timeout`, executor yenileme | **kullan (Apache-2.0)** |
| `openevolve/process_parallel.py` | 1.431 | Süreç havuzu, erken durma (patience + yakınsama), sonuç sayacı | **kullan (Apache-2.0)** |
| `openevolve/utils/code_utils.py` | 464 | `EVOLVE-BLOCK` ayrıştırma ve blok dışını geri alma (`enforce_evolve_blocks`) | **kullan (Apache-2.0)** |
| `openevolve/utils/metrics_utils.py` | 240 | `get_fitness_score`, `is_failed_evaluation` — NaN/timeout/`error` normalizasyonu | **kullan (Apache-2.0)** |
| `openevolve/selection.py` + `population.py` | 27 + 67 | Kullanıcı seçim/popülasyon stratejisi kancaları (frozen snapshot + karar) | **desen (kanca tasarımı)** |
| `openevolve/llm/*` (openai, codex_app_server, claude_code, copilot_cli, ensemble) | — | LLM istemcileri; bu incelemede açılmadı (sağlayıcı katmanı `core/fleet` kapsamı dışı) | **atla (kota/istek katmanı; ayrı depoda incelendi)** |
| `openevolve/compat/*` | — | AlphaEvolve uyumluluk köprüleri; bu bulgular için gerekli değil | **atla (kapsam dışı)** |
| `tests/`, `examples/`, `configs/` | — | Örnek görevler/testler; mekanizma doğrulaması için okunmadı (kod kanıtı asıl modüllerden alındı) | **atla** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **MAP-Elites ada ızgarası + ada göçü (`database.py:533-722`, `config.py:343-377`):**
   - `DatabaseConfig.population_size = 1000`, `archive_size = 100`, `num_islands = 5`, `feature_bins = 10`, `feature_dimensions = ["complexity", "diversity"]`.
   - `feature_key` o adada yoksa hücre sahibi olur; varsa `population_strategy.replace_cell` veya `_is_better` karar verir.
   - `migration_interval = 50` (nesil), `migration_rate = 0.1`; `elite_selection_ratio = 0.1`, `exploration_ratio = 0.2`, `exploitation_ratio = 0.7`.
   - Ofis için: farklı ajanların ürettiği adayları tek bir "en iyi" skora ezmek yerine özellik ızgarasında çeşitlendirir; göç ile ada yakınsamasını kırar.

2. **Başarısız değerlendirmeyi dibe atan sıralama anahtarı (`database.py:1363-1406`, `metrics_utils.py:87-203`):**
   - `_program_rank_key()` → `(1, fitness)` yalnız metriği olan, `isfinite` ve `is_failed_evaluation` temiz adaylar için; aksi halde `(0, fitness)`.
   - `get_fitness_score`: NaN `combined_score` → `-inf`; böylece `{"combined_score": 0.0}` dönen başarısız koşu, negatif skorlu geçerli çözümü (`loss = -5.0`) geçemez.
   - `is_failed_evaluation`: `timeout is True`, `stageN_passed == False/0.0`, `error` bool/string/sıfır-dışı veya `{"error": 0.0}` tek başına → başarısız.
   - Ofis bench'inde "hata 0 döndü" ile "gerçekten 0 skor" ayrımını deterministik olarak korur.

3. **Kademeli değerlendirme + eşik kapıları (`evaluator.py:753-832`, `config.py:417-430`):**
   - `cascade_evaluation = True`; `cascade_thresholds = [0.5, 0.75, 0.9]`; `timeout = 300` sn, `max_retries = 3`.
   - `evaluate_stage1` yoksa doğrudan değerlendirmeye düşer; stage1 eşiği geçmezse stage2/3 hiç çalışmaz.
   - Stage timeout'unda `metrics={"stage1_passed": 0.0, "error": 0.0, "timeout": True}` ve `artifacts={"failure_stage": "stage1"}` döner — hangi kapıda düştüğü kayıtlı kalır.
   - Ucuz sözdizimi kontrolü pahalı bench'ten önce çalışır: 0-token ön eleme.

4. **Timeout'ta executor yenileme (`evaluator.py:114-135`):**
   - `asyncio.wait_for(... timeout=self.config.timeout)`; `TimeoutError` yakalanınca eski executor `shutdown(wait=False)` ile bırakılır ve `self._executor = self._new_executor()`.
   - Gerekçe docstring'de: ölümsüz döngü bir thread slotunu sonsuza tutar ve sonraki değerlendirmeler hiç başlamadan sıraya girer. Ofis'in "takılma tespiti" için doğrudan uyarlanabilir.

5. **Erken durma: patience + yakınsama (`config.py:469-502`, `process_parallel.py:943-960,1225-1269`):**
   - `max_iterations = 10000`, `checkpoint_interval = 100`, `early_stopping_patience: Optional[int] = None`, `convergence_threshold = 0.001`, `early_stopping_metric = "combined_score"`.
   - `patience > 0`: iyileşme `>= 0.001` değilse sayaç artar, `patience`a ulaşınca `early_stopping_triggered = True`.
   - `patience <= 0`: olay-tabanlı mod; skor tam olarak `convergence_threshold`a eşitse "görev çözüldü" deyip durur.

6. **`EVOLVE-BLOCK` dışı dokunulmaz (`utils/code_utils.py:15-133`):**
   - `_EVOLVE_MARKER = re.compile(r"^\W*EVOLVE-BLOCK-(START|END)\b")`; `parse_evolve_blocks`, `_split_evolve_regions`.
   - `enforce_evolve_blocks()` LLM'in blok dışına yaptığı düzenlemeleri orijinalden geri koyar; blok sayısı değişmişse `ValueError("EVOLVE-BLOCK markers were changed or removed ...")` fırlatır.
   - Ofis'te "ajanın dokunma yetkisi olmayan bölge" garantisi için aynı yaklaşım (marker + geri alma + sayı denetimi) kullanılabilir.

7. **Popülasyon tavanı ve elite hücre koruması (`database.py:2048-2127`):**
   - `num_to_remove = population_count - population_size`; `best_program_id` ve eklenen yeni aday `protected_ids`.
   - Önce `island_feature_maps` sahibi olmayan (`non_elite`) adaylar skora göre artan sırada silinir; yetmezse elite hücre sahipleri silinir.
   - MAP-Elites ızgarasını "hepsi en iyiye" çökertmeden budama sağlar.

## 3. Hasat Kimlikleri
- `R34-001`..`R34-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-073` (`map-elites-island-archive`)
