# R63 İnceleme Notu: `SWE-bench`

- **Kaynak:** `refs/yenirefs/SWE-bench` (679 dosya — `swebench/{harness,collect,inference,submit,task}`)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2023 Carlos E Jimenez, John Yang, Alexander Wettig, Shunyu Yao, Kexin Pei, Ofir Press, Karthik R Narasimhan) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `bench/` çekirdeği için **çift kapılı kabul** (`FAIL_TO_PASS` + `PASS_TO_PASS`) ve **yanlış-geçme savunması**: "test hiç koşmadı" durumunu "hiç hata yok" sanmaktan ayıran kanıt denetimleri.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `swebench/harness/grading.py` | 393 | `get_logs_eval`, `get_eval_tests_report`, `get_resolution_status`, `SUITE_RAN` savunmaları | **kullan (MIT)** |
| `swebench/harness/constants/__init__.py` | — | `ResolvedStatus`, `TestStatus`, `EvalType`, F2P/P2P anahtarları, log işaretleyicileri | **kullan (MIT)** |
| `swebench/harness/log_parsers/__init__.py` | — | `PARSER_REGISTRY`: 40+ dil/çatı ayrıştırıcısı | **desen** |
| `swebench/harness/log_parsers/python.py` | 311 | `parse_log_pytest`, `parse_log_pytest_options`, çatıya özel ayrıştırıcılar | **kullan (MIT)** |
| `swebench/harness/log_parsers/{javascript,c,java,go,php,ruby}.py` | 814 max | Diğer dil ayrıştırıcıları | **desen** |
| `swebench/harness/run_evaluation.py` | 853 | Container'lı değerlendirme, thread pool, timeout | **desen** |
| `swebench/inference/**`, `collect/**`, `submit/**` | 224-723 | Veri toplama/çıkarım/paketleme | **atla (bench dışı)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Çift kapılı çözüm durumu (`grading.py:288-327`; `constants/__init__.py:6-9`):**
   - `RESOLVED_FULL`: F2P oranı = 1 **ve** P2P oranı = 1.
   - `RESOLVED_PARTIAL`: 0 < F2P < 1 ve P2P = 1.
   - Aksi: `RESOLVED_NO`.
   - Neden değerli: "hedef testi geçirdi" tek başına yeterli değil; mevcut testlerin korunması (P2P) zorunlu — regresyon kapısı.

2. **P2P ile F2P'nin farklı SKIPPED semantiği (`grading.py:85-109`):**
   - F2P'de `SKIPPED` = **başarısız** ("a patch that makes every F2P test skip lands in neither list and scores RESOLVED_FULL" — bunu engellemek için, `:106-108`).
   - P2P'de `SKIPPED` = **korunmuş** sayılır (`test_maintained`, `:93-98`) — atlanan test regresyon değildir.
   - `XFAIL` her iki tarafta `PASSED` gibi değerlendirilir (`:78-81`).

3. **"Suite gerçekten koştu mu?" kanıtı (`grading.py:31-46`, `:150-160`):**
   - `SUITE_RAN` regex'i: `Executed [1-9]\d* of \d+`, `TOTAL: [1-9]\d* (SUCCESS|FAILED)`, `[1-9]\d* passing`, `Tests:\s+[1-9]\d*`, `Test Suites: ... [1-9]\d* total`, `^# tests [1-9]\d*`, `[1-9]\d* specs?, \d+ failures?`, `': ok$`.
   - Kural: ayrıştırılan durum haritası boş **ve** `SUITE_RAN` eşleşmiyorsa → `({}, False)`, yani **geçersiz koşu**.
   - Gerekçe (`:26-30`): karma "Executed 0 of 0" yazar; `FAIL_ONLY` modunda haritada olmayan test başarı sayıldığı için hiç koşmayan süit her F2P'yi çözerdi.

4. **Kirli log / sahte PASSED savunması (`grading.py:130-175`):**
   - `bad_codes` (`APPLY_PATCH_FAIL`, `RESET_FAILED`, `TESTS_ERROR`, `TESTS_TIMEOUT`) varsa koşu geçersiz (`:130-142`).
   - `START_TEST_OUTPUT`/`END_TEST_OUTPUT` yoksa yama uygulanmamış → geçersiz (`:143-145`).
   - Ayrıştırma yalnız işaretli bölgede; boşsa tüm log üzerinde bir kez daha denenir (`:148-154`).
   - `TEST_EXIT_CODE` işaretçisinden çıkış kodu okunur; **kod ≠ 0 ama haritada hiç FAILED/ERROR yoksa** log "gerçekten olan koşuyu" anlatmıyor demektir → geçersiz (`:162-175`).
   - Neden değerli: bir `conftest.py` kancası kendi "PASSED" satırlarını basabilir; çıkış kodu çapraz kontrolü bunu yakalar.

5. **Ayrıştırıcı kaydı (registry) (`grading.py:125`; `log_parsers/__init__.py`):**
   - `PARSER_REGISTRY[test_spec.log_parser]` → `(log, test_spec) -> dict[test_case, status]`.
   - Arayüz sözleşmesi: bilinmeyen satırları yok say, tanınan durum kelimeleriyle başlayan satırlardan `test_id` çıkar (`log_parsers/python.py:29-39`).
   - Neden değerli: `bench/` için "her çatı kendi çıktısını ayrıştırır, grader tek tip harita görür" sözleşmesi; yeni çatı eklemek grader'ı değiştirmez.

6. **Ayrıştırıcı tuhaflıkları (`log_parsers/python.py:5-17`):**
   - `_SKIP_SUMMARY_COUNT = r"^\[\d+\]$"`: pytest'in `SKIPPED [3] path:line: reason` özet satırındaki `[3]` bir test adı değildir; yalnız SKIPPED için atlanır.
   - Neden yalnız SKIPPED: `PASSED [100%]` biçimi iki gerçek P2P testinin adı olarak bekleniyor; genelleştirmek o iki instance'ı bozar (`:11-16`).

7. **Kesilmiş parametrik kimlik toleransı (`grading.py:61-82`):**
   - 676 Verified kimliği yarıda kesik (`test_ogip_grammar_fail[log(photon`); yalnız `[` sayısı `]`'den fazlaysa önek eşleşmesi denenir ve adayların geçti/kaldı sonucu **tek tipse** kabul edilir; aksi halde eşleşme yok.
   - Neden değerli: veri kusuru yüzünden yanlış eşleştirme yapmak yerine "eşleşmedi" demek — uydurma yok.

8. **Koşu sınırları (`run_evaluation.py:61`, `:824-839`):**
   - `DOCKER_CLIENT_TIMEOUT = int(os.environ["SWEBENCH_DOCKER_TIMEOUT"] or 1800)`.
   - `--max_workers` varsayılan **4**, yardım metni "should be <= 75% of CPU cores".
   - `--timeout` varsayılan **1800 s** (instance başına); `--run_id` zorunlu.
   - `get_resolution_status` kararı `report.json`'a yazılır; `run.json` "koşu neydi" kaydı olarak ayrı tutulur (`constants/__init__.py:37-41`).

## 3. Hasat Kimlikleri
- `R63-001`..`R63-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-102` (`bench-f2p-p2p-gate`)
