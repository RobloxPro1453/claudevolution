# R46 İnceleme Notu: `SuperClaude_Framework`

- **Kaynak:** `refs/yenirefs/SuperClaude_Framework` (426 dosya — Python paketi `src/superclaude/`, TypeScript `skills/confidence-check/`, mod Markdown'ları)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2024 SuperClaude Framework Contributors) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Uygulamaya başlamadan önce "yön doğru mu?" kapısı (`confidence.ts` / `confidence.py`), uygulama sonrası kanıt denetimi (`self_check.py`) ve karmaşıklığa göre token bütçesi (`token_budget.py`) referansı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `skills/confidence-check/confidence.ts` | 332 | 5 ağırlıklı ön-kontrol, 0.90/0.70 eşikleri, TS API | **kullan (MIT)** |
| `src/superclaude/pm_agent/confidence.py` | 375 | Aynı kontrolün Python sürümü + bellek içi sezgiler (vague kelimeler, kopya arama) | **kullan (MIT)** |
| `src/superclaude/pm_agent/self_check.py` | 249 | 4 soruluk kanıt denetimi, 7 halüsinasyon kırmızı bayrağı | **kullan (MIT)** |
| `src/superclaude/pm_agent/token_budget.py` | 85 | `simple/medium/complex` → 200/1.000/2.500 token bütçesi | **kullan (MIT)** |
| `src/superclaude/execution/parallel.py` | 341 | Bağımlılık grafiğinden paralel dalgalar, `ThreadPoolExecutor` ile yürütme | **kullan (MIT)** |
| `src/superclaude/modes/MODE_Token_Efficiency.md` | 75 | `>75%` bağlam tetikleyicisi, sembol/ksaltma sözlüğü | **desen** |
| `src/superclaude/cli/`, `src/superclaude/hooks/`, `src/superclaude/mcp/` | — | Kurulum, kanca ve MCP istemcileri | **okunmadı — bu tur kapsam dışı** |
| `plugins/`, `docs/`, `tests/` | — | Eklenti kopyaları, belge ve testler | **atla (bu inceleme için gerekli değil)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Ön-uygulama güven kapısı (`skills/confidence-check/confidence.ts:24-120,303-311`; `pm_agent/confidence.py:43-101,360-375`):**
   - Beş ağırlık: kopya yoklama `0.25`, mimari uyum `0.25`, resmî doküman `0.20`, çalışan OSS referansı `0.15`, kök neden `0.15` (`confidence.ts:58-109`).
   - Eşikler: `>= 0.9` → uygula; `>= 0.7` → seçenek sun, uygulama; `< 0.7` → dur ve bağlam iste (`:303-311`).
   - Python sürümü sezgi ekler: `"maybe/probably/might/possibly/unclear/unknown"` içeren kök neden reddedilir (`confidence.py:245-255`), kök neden >10 karakter olmalı (`:257-258`); `test_` öneki normalize edilip `src/`, `lib/`, kök altında `.py` adlarında kopya aranır (`:280-306`); mimari için `CLAUDE.md/PLANNING.md/ARCHITECTURE.md` veya `pyproject.toml/package.json/Cargo.toml/go.mod/pom.xml/build.gradle` varlığı yeter (`:180-194`).
   - Neden değerli: Ofis'in otonom görev başlatma kapısında "belirsizse başlama" kuralını sayısal ve denetlenebilir hale getirir; LLM'e sormadan yerel dosya sezgileriyle puan üretir.

2. **Kanıt denetimi ve 7 kırmızı bayrak (`pm_agent/self_check.py:53-127,187-229`):**
   - `HALLUCINATION_RED_FLAGS`: test çıktısı göstermeden "tests pass", kanıtsız "everything works", testler geçmeden "implementation complete", hata/uyarı atlama, gizleme, "probably works" (`:53-62`).
   - `validate()` dört soru: testler geçiyor mu, gereksinimler tam mı, varsayımlar doğrulandı mı, kanıt var mı (`:83-107`).
   - `_check_tests_passing()` yalnız `tests_passed=True` yetmez; `test_output` içinde `passed/OK/✓/✅` arar (`:109-127`).
   - `_detect_hallucinations()`: (1) test çıktısı yok, (2) `status=complete` + kanıt yok, (3) `status=complete` + test geçmiyor, (4) `errors`/`warnings` varken `complete`, (5) `probably/maybe/should work/might work` ifadeleri (`:205-228`).
   - Neden değerli: Ofis'in "bitti" kapısında modelin sözlü iddiasını değil kanıt alanlarını arar; `BA-019 prove-it` becerisinin kodlaştırılmış, alan-adlı sürümü.

3. **Karmaşıklığa göre token bütçesi (`pm_agent/token_budget.py:27-61`):**
   - `LIMITS = {"simple": 200, "medium": 1000, "complex": 2500}`; geçersiz karmaşıklık `medium`'a düşer (`:40-45`).
   - `allocate(amount)` bütçe aşılırsa `False` döner ve `used` artmaz (`:48-61`); `remaining` özelliği kalanı verir.
   - Neden değerli: Görev büyüklüğüne göre sert token tavanı; Ofis'in adım/token tavanı katmanına küçük ve test edilebilir bir başlangıç.

4. **Sembol-sıkıştırmalı token verimliliği modu (`src/superclaude/modes/MODE_Token_Efficiency.md:5-15,17-63`):**
   - Tetikleyiciler: bağlam kullanımı `>75%`, kaynak kısıtı, `--uc` / `--ultracompressed`, büyük ölçekli işler (`:5-9`).
   - Hedef: **%30–50 token azaltımı, ≥%95 bilgi kalitesi**; sembol tabloları (→, ⇒, ✅, ❌, ⚡, 🛡️) ve `cfg/impl/arch/perf` gibi kısaltmalar (`:11-63`).
   - Neden değerli: Ofis'in durum satırı/özet çıktılarında insan-okur ama token-cimri bir sözlük; LLM'siz uygulanabilir biçim kuralları.

5. **Bağımlılık grafiğinden paralel dalgalar (`src/superclaude/execution/parallel.py:103-167,169-238,273-279`):**
   - `plan()` topolojik dalgalar üretir: her turda bağımlılıkları tamamlanmış görevler `ParallelGroup` olur; hiç hazır görev yoksa `Circular dependency detected: [...]` fırlatır (`:118-141`).
   - `ParallelExecutor(max_workers=10)`; grup içi görevler `ThreadPoolExecutor` ile eşzamanlı, `as_completed` ile sonuç toplanır; hata `TaskStatus.FAILED` olarak kaydedilir (`:100-101,208-238`).
   - `should_parallelize(items, threshold=3)` eşiği (`:273-279`).
   - Neden değerli: Ofis'in paralel ajan/worktree planlamasında "aynı dalgada çakışmayan işler" ayrımı; döngü tespiti LLM'e gitmeden yapılır.

**Doğrulanamayan iddia:** `YENI_ENVANTER.md`'deki "yeşil/sarı/kırmızı tempo kipleri" ifadesi bu depoda **doğrulanamadı**. Repo içinde `tempo`, `green mode`, `yellow mode`, `red mode` aramalarında ilgili bir mekanizma bulunmadı; bulunan tek renk kullanımı `confidence` sonuçlarının ✅/⚠️/❌ işaretleri ve `RULES.md`'deki öncelik ikonlarıdır. → `doğrulanamadı`.

## 3. Hasat Kimlikleri
- `R46-001`..`R46-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-049` (`on-guven-kapisi`), `BA-050` (`kanit-kirmizi-bayraklari`), `BA-052` (`paralel-dalga-plani`)
