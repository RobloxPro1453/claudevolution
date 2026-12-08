# R68 İnceleme Notu: `OSWorld`

- **Kaynak:** `refs/yenirefs/OSWorld` (1.349 dosya — Python; `desktop_env/` ortam + `mm_agents/` ajanlar + `evaluation_examples/` görev tanımları)
- **Lisans:** `Apache-2.0` (`LICENSE:1-201`, `LICENSE:189` "Copyright 2024 XLANG NLP Lab") — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/bench/` için `getter → metric → postprocess` doğrulama hattı, çok-metrik birleştirme (`and`/`or` + erken çıkış), "yapılamaz" (infeasible) görev sentinel'i ve misafir çıktısını güvenli ayrıştırma.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `desktop_env/desktop_env.py` | 609 | `reset` (snapshot geri alma + kurulum), `step`, `evaluate` (postconfig → result getter → metric → conj), `_set_evaluator_info` | **kullan (Apache-2.0)** |
| `desktop_env/evaluators/metrics/general.py` | 886 | `check_include_exclude`, `check_line_include_exclude`, `exact_match`, `literal_match`, `diff_text_file` | **kullan (Apache-2.0)** |
| `desktop_env/evaluators/metrics/basic_os.py` | 90 | `check_gnome_favorite_apps` (güvenli `ast.literal_eval`), `is_utc_0`, `check_text_enlarged` | **kullan (Apache-2.0)** |
| `lib_run_single.py` | 1.486 | Adım döngüsü: `max_steps`, ekran görüntüsü + `traj.jsonl`, `env.evaluate()`, `result.txt` | **kullan (Apache-2.0)** |
| `desktop_env/evaluators/getters/*.py` | — | Alan bazlı "sonuç durumu" okuyucuları (chrome, libreoffice, vs.) | **desen** (alan bağımlı) |
| `desktop_env/evaluators/metrics/{chrome,docs,slides,table,...}.py` | — | Uygulama bazlı metrikler | **atla** (alan bağımlı, hacimli) |
| `desktop_env/providers/*` | 12 sağlayıcı | AWS/GCP/Docker/VirtualBox VM yönetimi | **atla** (altyapı) |
| `mm_agents/` | — | Ajan uygulamaları | **atla** (kapsam dışı) |
| `evaluation_examples/` | — | Görev JSON'ları (config/evaluator) | **desen** (şema örneği) |

*(Kural: 1.349 dosya; yalnız değerlendirme çekirdeği ve metrik yardımcılarından örneklendi. Okunmayan alan: uygulama bazlı metrik dosyaları, `getters/`, `providers/`, `mm_agents/`.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **`evaluator` sözleşmesi: func / conj / result / expected / options / postconfig (`desktop_env.py:444-458`):**
   - Yorum bloğu alanları birebir tanımlar: `func` metrik fonksiyon adı (veya liste), `conj` çoklu metrikte `"and"`/`"or"`, `result` getter yapılandırması, `expected` (opsiyonel) beklenen getter, `options` metrik seçenekleri; liste verilirse `result/expected/options` aynı uzunlukta olmalı (446-453).
   - `self.metric` `getattr(metrics, func)` ile çözülür; `self.metric_conj = evaluator.get("conj", "and")` (455-458).
   - Neden değerli: Doğrulamayı kod değil **veri** tanımlar; `ofis/` görev tanımlarında aynı şema ile yeni kabul testi eklemek kod değişikliği gerektirmez.

2. **Çok-metrik birleştirme ve erken çıkış (`desktop_env.py:557-587`):**
   - Önce uzunluk assert'leri: `len(metric) == len(result_getter)` ve `expected` varsa `len(metric) == len(expected_getter)` (560-562).
   - `and`: herhangi bir metrik `0.0` ise **hemen `return 0`**; `or`: herhangi biri `1.0` ise **hemen `return 1`** (580-583).
   - Sona kalanlarda `and` → ortalama (`sum(results)/len(results)`), `or` → `max(results)` (587).
   - `FileNotFoundError` özel: `and` ise 0, değilse sonuca `0.0` ekleyip devam (567-572).
   - Neden değerli: Kısa devre hem hızlı hem de "eksik dosya" davranışını politikaya bağlar.

3. **"Yapılamaz" görev sentinel'i (`desktop_env.py:545-555`):**
   - `evaluator['func'] == "infeasible"` ise: ajanın **son** eylemi `"FAIL"` (veya `{'action_type': 'FAIL'}`) ve `len(action_history) > 0` ise `return 1`, aksi halde `0`.
   - Diğer görevlerde son eylem `FAIL` ise `return 0`.
   - Neden değerli: "Bu görev imkânsız" diyebilme yeteneğini ölçer; halüsinasyonla görev uydurmayı cezalandırır.

4. **Postconfig temizliği ve snapshot gerçekliği (`desktop_env.py:533-543, 354-405`):**
   - `evaluate()` önce `postconfig` çalıştırır; başarısızsa `RuntimeError("Postconfig setup failed")` (538-543).
   - Postconfig misafiri değiştirebildiği için `is_environment_used = True` yapılır (539-541) → sonraki `reset` snapshot'a döner.
   - `reset` yalnız `is_environment_used` ise snapshot geri alır; aksi halde "Environment is clean, skipping snapshot revert" (369-378). Kurulum yarıda kalsa bile `is_environment_used = True` işaretlenir (380-384).
   - `MAX_RETRIES` denemesi ve `time.sleep(5)` ile kurulum yeniden denenir; tükenirse `RuntimeError` (354, 396-405).
   - Neden değerli: "test sonrası temizlik" ve "kirli ortamı tekrar kullanma" hatası, bench'in sinsi yalancı-pozitif kaynağıdır.

5. **Metin kapıları: include/exclude ve satır-bazlı eşleşme (`metrics/general.py:31-66`):**
   - `check_include_exclude(result, rules)`: tüm `include` alt-dize olarak var ve hiçbir `exclude` yoksa `1.` (38-41).
   - `check_line_include_exclude`: her desen **tam satıra** `re.fullmatch`; alternation satırla sınırlı, boşluk satır aşamaz (60-66). Docstring: terminal geçmişinde "54 bir yerde geçiyor" ile "bir satır 54 diyor" ayrımı.
   - `diff_text_file`: `difflib.SequenceMatcher(...).ratio()` ile 0-1 arası benzerlik (112-120).
   - Neden değerli: Log/terminal çıktısı doğrulamasında alt-dize eşleşmesi yanlış pozitif üretir; satır çapalı eşleşme gerekir.

6. **Misafir çıktısını koddan arındırarak ayrıştırma (`metrics/basic_os.py:4-32`):**
   - `check_gnome_favorite_apps(apps_str, rule)`: `apps_str` 64 KB'tan büyük veya string değilse `0`; `ast.literal_eval` ile **yalnız literal** ayrıştırma; `TypeError/ValueError/SyntaxError/RecursionError` → `0`; sonuç liste ve tümü string değilse `0`.
   - Docstring açıkça `eval()`'in yasak olduğunu söyler: çıktı, değerlendirilen ajanın VM'inde çalışan komuttan gelir, `eval` puanı hesaplayan host'ta keyfi kod çalıştırır (8-13).
   - Neden değerli: Doğrulayıcı, ajanın ürettiği metni **veri** olarak görmeli; bu, `ofis/` "Done kapısı" için doğrudan güvenlik kuralı.

7. **Adım izi: ekran görüntüsü + `traj.jsonl` (`lib_run_single.py:32-75`):**
   - `while not done and step_idx < max_steps`; her eylemde zaman damgası (`%Y%m%d@%H%M%S%f`), `step_N_<ts>.png` ve `traj.jsonl` satırı (`action`, `response`, `reward`, `done`, `info`, `screenshot_file`) yazılır (39-60).
   - Bitince `env.evaluate()` → `result.txt`; ayrıca `log_task_completion` (66-73).
   - Neden değerli: Başarısız koşuda "hangi adımda ne oldu" kanıtı kalır; `ofis/` bench raporuna aynı alanlarla taşınabilir.

## 3. Hasat Kimlikleri
- `R68-001`..`R68-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-108` (`desktop-getter-metric-verify`)
