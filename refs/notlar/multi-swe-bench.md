# R69 İnceleme Notu: `multi-swe-bench`

- **Kaynak:** `refs/yenirefs/multi-swe-bench` (2.636 dosya — Python; `multi_swe_bench/harness/repos/<dil>/<org>/*.py` altında 8+ dil için depo bazlı koşum/ayrıştırma sınıfları)
- **Lisans:** `Apache-2.0` (`LICENSE:1-201`; telif sahibi alanı **şablonda** — `LICENSE:189` "Copyright [yyyy] [name of copyright owner]"; dosya başlarında `Copyright (c) 2024 Bytedance Ltd.` yorumu, ör. `harness/report.py:1`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/bench/` için üç-aşamalı (`run` / `test` / `fix`) doğrulama matrisi, `p2p/f2p/s2p/n2p` sınıflandırması ve "yama yeni kırılma üretmeyecek + en az bir testi düzeltecek" geçerlilik kuralları.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `multi_swe_bench/harness/report.py` | 347 | `Report`: 3 aşamanın tri-state matrisi, `check()` geçerlilik kuralları, `p2p/f2p/s2p/n2p` sınıflandırma | **kullan (Apache-2.0)** |
| `multi_swe_bench/harness/test_result.py` | 157 | `TestStatus`, `TestResult` değişmezleri, `mapping_to_testresult`, `get_modified_files` | **kullan (Apache-2.0)** |
| `multi_swe_bench/harness/pull_request.py` | 211 | `PullRequest` şeması: `base.sha`, `fix_patch`, `test_patch`, `resolved_issues` | **kullan (Apache-2.0)** |
| `multi_swe_bench/harness/run_evaluation.py` | 833 | `fix.patch` yazımı, konteyner koşumu, `ThreadPoolExecutor` paralelliği, rapor üretimi | **desen** (Docker bağımlı) |
| `multi_swe_bench/harness/repos/golang/gin_gonic/gin.py` | 279 | Örnek depo adaptörü: `prepare.sh`/`run.sh`/`test-run.sh`/`fix-run.sh` + `parse_log()` | **kullan (Apache-2.0)** |
| `multi_swe_bench/harness/repos/{c,cpp,java,...}/*.py` | 2.000+ | Diğer dil/depo test-log ayrıştırıcıları | **desen** (yalnız Go örneği okundu) |
| `multi_swe_bench/collect/*` | — | GitHub PR/issue toplama hattı | **atla** (veri üretimi) |
| `multi_swe_bench/utils/*` | — | Docker/git/FS yardımcıları | **atla** (altyapı) |
| `docs/`, `scripts/` | — | Belge ve betikler | **atla** |

*(Kural: 2.636 dosyalık dev depo; tüm dil adaptörleri okunmadı — çekirdek rapor mantığı + tek dil örneği (Go) ile örneklendi. Okunmayan alan: `collect/`, `utils/`, 8 dilin kalan depo adaptörleri.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Üç aşamalı tri-state matrisi (`report.py:33-70`):**
   - `Report` üç `TestResult` taşır: `run_result` (yama yok), `test_patch_result` (yalnız test yaması), `fix_patch_result` (test + fix yaması) (43-45).
   - `__post_init__` üçünün de dolu olmasını zorunlu kılar (`ValueError`, 50-56); tüm test adlarının birleşimi üzerinden `Test(run, test, fix)` üçlüsü kurulur (58-68).
   - `short_report()` aşamaları birebir açıklar: `run` = yamasız, `test` = test yaması sonrası, `fix` = test+fix yaması sonrası (144-156).
   - Neden değerli: Tek "test geçti mi" sorusu, test yamasının kendisinin testleri kırdığını gizler; üç aşama nedenselliği ayırır.

2. **Geçerlilik kuralları (`report.py:90-142`):**
   - (1) `fix_patch_result.all_count == 0` → geçersiz: "fix sonrası hiç test sonucu yakalanmadı" (95-98).
   - (2) **Yeni kırılma yasak:** `test == PASS && fix == FAIL` → geçersiz (101-105).
   - (3) **Bir şey düzelmeli:** `test != PASS && fix == PASS` olan en az bir test yoksa geçersiz (108-117).
   - (4) **Anomalili örüntü:** `test in {NONE, SKIP} && fix == FAIL && run == PASS` → geçersiz (120-128).
   - Neden değerli: "Hiçbir şeyi düzeltmeyen ama testleri de kırmayan" yamayı başarı saymaz; regresyon ve sahte düzeltmeyi aynı anda yakalar.

3. **`p2p` / `f2p` / `s2p` / `n2p` sınıflandırması (`report.py:130-139`):**
   - `test PASS & fix PASS` → `p2p_tests` (pass-to-pass, korunmuş).
   - `test FAIL & fix PASS` → `f2p_tests` (fail-to-pass, düzeltilmiş).
   - `test SKIP & fix PASS` → `s2p_tests`; `test NONE & fix PASS` → `n2p_tests`.
   - `gen_report.py:456-482` her sınıfın beklenen testleri içerdiğini ayrıca doğrular.
   - Neden değerli: SWE-bench ailesinin standart dili; `ofis/` raporunda aynı adlandırma ile regresyon/düzeltme oranı hesaplanabilir.

4. **`TestResult` değişmezleri (`test_result.py:45-101`):**
   - `passed_count/failed_count/skipped_count` ile küme boyutları birebir eşleşmeli (70-81).
   - Kümeler **ayrık** olmalı: `passed & failed`, `passed & skipped`, `failed & skipped` boş (83-94).
   - `mapping_to_testresult` ham durumları normalize eder: `PASSED`/`XFAIL` → passed, `FAILED`/`ERROR` → failed, `SKIPPED` → skipped (126-136).
   - Neden değerli: Ayrıştırıcı hatası (aynı testi hem geçti hem kaldı sayma) sessizce skoru şişirmek yerine `ValueError` ile patlar.

5. **Depo bazlı log ayrıştırma (`repos/golang/gin_gonic/gin.py:221-279`):**
   - `parse_log(test_log)`: `--- PASS: (\S+)`, `--- FAIL: (\S+)`, `FAIL:?\s?(.+?)\s`, `--- SKIP: (\S+)` desenleri; alt-test adları `get_base_name()` ile son `/` sonrası kesilerek taban ada indirgenir (233-237).
   - Durum makinesi: pass görülen test failed'tan sonra gelirse atlanır; fail, passed/skipped'tan düşürür; skip yalnız daha önce failed olan testte kaydedilir (239-270).
   - Neden değerli: Alt-test patlaması (`TestFoo/case_1`) ana test adına indirgenmezse `p2p/f2p` karşılaştırması eşleşmez; bu normalizasyon şart.

6. **Üç betikli Docker hattı (`gin.py:79-163`, `run_evaluation.py:685-754`):**
   - `files()`; `fix.patch`, `test.patch`, `check_git_changes.sh` (kirli worktree'de `exit 1`), `prepare.sh` (`git reset --hard` → `checkout <base.sha>` → önce yamasız `go test ... || true`), `test-run.sh` (yalnız `test.patch`), `fix-run.sh` (test+fix) üretir (79-163).
   - `run_evaluation.py`: rapor varsa atlar (idempotent, 699-704), `fix.patch`'i diske yazıp konteynere `rw` bağlar (695-723), `ThreadPoolExecutor(max_workers=self.max_workers_run_instance)` (760-766), hata `stop_on_error` ise `shutdown(wait=False)` + `sys.exit(1)` (772-778).
   - Neden değerli: "temiz taban SHA + yama uygula + test et" tekrar üretilebilirliğin çekirdeği; `check_git_changes` kirli çalışma ağacını erken yakalar.

## 3. Hasat Kimlikleri
- `R69-001`..`R69-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-109` (`bench-tri-state-verifier`)
