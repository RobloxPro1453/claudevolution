# R53 İnceleme Notu: `repomix`

- **Kaynak:** `refs/yenirefs/repomix` (1.406 dosya, TypeScript/Node ESM + VitePress site + tarayıcı eklentisi)
- **Lisans:** `MIT` (`LICENSE:1-7`, Copyright 2024 Kazuki Yamada) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Depo paketleme için "token sayımı önbelleği", UTF-8 bayt bütçeli çıktı bölme, secretlint tabanlı sızıntı taraması, 50 MB dosya tavanı ve `--token-budget` çıkış kapısı; `core/delivery/` ve güvenlik taraması için doğrudan desen.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/core/metrics/TokenCounter.ts` | 95 | Tembel encoding yükleme (`Map` önbelleği), `disallowedSpecial` boş setiyle düz metin sayımı | **kullan (MIT)** |
| `src/core/metrics/tokenCountCache.ts` | 371 | `CACHE_VERSION=1`, `MAX_CACHE_ENTRIES=100_000`, FIFO tahliye, atomik tmp+rename, `seen/` işaretleri | **kullan (MIT)** |
| `src/core/output/outputSplit.ts` | 299 | `maxBytesPerPart`, kök-dizin gruplaması, tek seviye derinleşen bölme, tek dosya bölünemez hatası | **kullan (MIT)** |
| `src/core/security/securityCheck.ts` + `workers/securityCheckWorker.ts` | 170 + 100 | `@secretlint/core` preset-recommend, 50'lik yığınlar, √N işçi ölçekleme, Bun'da sabit 2 | **kullan (MIT)** |
| `src/cli/cliTokenBudget.ts` | 22 | Çıktı bütçesi aşılırsa sıfır olmayan çıkışla `RepomixError` | **kullan (MIT)** |
| `src/core/file/fileRead.ts` | 151 | `maxFileSize` denetimi, ikili uzantı atlama, NULL bayt sondası, UTF-8 hızlı yol, BOM istisnası | **kullan (MIT)** |
| `src/config/configSchema.ts` | 227 | Varsayılanlar: `maxFileSize=50*1024*1024`, `tokenCount.encoding='o200k_base'`, güvenlik açık | **kullan (MIT)** |
| `src/core/packager/` (paketleme/atomik yazma) | — | Üretim ve diske yazma | **atla** (bu turda açılmadı; yalnız dizin listelendi) |
| `src/mcp/`, `src/cli/`, `src/core/treeSitter/`, `src/core/skill/` | — | MCP araçları, CLI, Tree-sitter sembol çıkarma, beceri üretimi | **atla** (kanıt turu token/güvenlik/çıktı çekirdeğine odaklandı) |
| `website/`, `browser/`, `tests/`, `bin/`, `scripts/` | — | Site, tarayıcı eklentisi, testler, betikler | **atla** (ürün kodu dışı) |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Tembel token encoding yükleme (`TokenCounter.ts:16-45,62-90`):**
   - `encodingModules = new Map<string, CountTokensFn>()`; aynı encoding ikinci kez istenirse `cached` döner.
   - `resolveEncodingAsync(encodingName)` ile BPE rank verisi tembel yüklenir; `GptEncoding.getEncodingApi(...)` ve `encoder.countTokens.bind(encoder)`.
   - `PLAIN_TEXT_OPTIONS = { disallowedSpecial: new Set() }`; böylece `<|endoftext|>` gibi özel tokenlar sıradan metin sayılır (depo kodu için doğru davranış).
   - `countTokens` hata durumunda `0` döndürür ve dosya yolunu loglar; paketleme durmaz.
   - Ofis'in `core/context/token-counter.js` modülünde "encoding başına tek yükleme" için.

2. **Disk token sayımı önbelleği (`tokenCountCache.ts:11-38,192-356`):**
   - `CACHE_VERSION = 1`; sürüm uyuşmazsa sessizce boş önbellek.
   - `MAX_CACHE_ENTRIES = 100_000`; `setCached` ve kaydetme sırasında FIFO tahliye (Map ekleme sırası).
   - Anahtar: `` `${encoding}:${byteLength}:${md5_16}` `` (`contentCacheKey()`); MD5 çakışmasına karşı bayt uzunluğu da anahtarda.
   - Kaydetme: `writeFile(tmpFile, ..., {mode: 0o600})` + `rename`; tmp adı `pid` + `randomBytes(4)` içerir; `state.revision` yazma sırasında değişirse `dirty=true` bırakılır (eşzamanlı `setCached` kaybını önler).
   - `seen/{md5(rootDirs)}` sıfır baytlık işaret dosyası; "bu depo daha önce önbelleğe yazdı mı" sezgiseli.
   - `REPOMIX_TOKEN_CACHE=0` ile tümü kapanır; `REPOMIX_TOKEN_CACHE_PATH` ile konum değişir.
   - Ofis'in `cv pack`/`cv context` çıktısında tekrar eden token sayımını süreçler arası önbelleğe almak için.

3. **Bayt bütçeli çıktı bölme (`outputSplit.ts:30-108,174-299`):**
   - `maxBytesPerPart` güvenli tam sayı ve `> 0` doğrulanır; geçersizse `RepomixError`.
   - Gruplar dosya yolunun ilk segmentine göre (`getRootEntry`) kurulur; sığmazsa `subdivideSplitGroup()` ile bir dizin seviyesi derinleşir.
   - Her parça tam render edilip `Buffer.byteLength(content, 'utf8')` ile ölçülür; sığmazsa mevcut parça kapatılır, grup yeni parçaya alınır.
   - Tek dosya kendi başına sığmıyorsa bölünemez ve hata verilir: `'<root>' exceeds max size on its own`.
   - İlk parça dışında `includeDiffs=false`, `includeLogs=false` (git bölümleri tekrar etmesin).
   - Ofis'in büyük bağlam paketlerini LLM penceresine sığdırmak için "dizin sınırından böl" deseni.

4. **Secretlint işçi havuzu (`securityCheck.ts:22-61`, `securityCheckWorker.ts:29-95`):**
   - `BATCH_SIZE = 50`; `MIN_SECURITY_WORKER_CAP = 2`; `SECURITY_TASKS_PER_SQUARED_THREAD = 150`.
   - İşçi sayısı `ceil(sqrt(numOfItems / 150))`, çekirdek tavanı `floor(processConcurrency / 2)`, en az 2; Bun'da sabit 2.
   - `createSecretLintConfig()` `presetRecommend` kuralını bir kez kurar ve işçi başına yeniden kullanır.
   - `runSecretLint()` eşleşme sayısını loglar ama **mesaj içeriğini loglamaz** (sızıntı önleme).
   - Git diff ve git log içerikleri de aynı taramaya `type: 'gitDiff' | 'gitLog'` olarak girer.
   - Ofis'in `core/security/secret-scan.js` modülünde "dosya + diff + commit mesajı" tek geçişte taranabilir.

5. **Çıktı token bütçesi kapısı (`cliTokenBudget.ts:13-22`):**
   - `validateTokenBudget(totalTokens, tokenBudget)`: bütçe `undefined` veya altındaysa no-op; aşılırsa `RepomixError` ve öneri metni (`--compress`, `--include/--ignore`, `--token-budget`).
   - CLI akışının sonunda (yerel veya `--remote` çıktısı teslim edildikten sonra) çalışır; "paket içinde fail-fast" değil, "çalışmayı sıfır olmayan kodla bitir" davranışı.
   - Ofis'in `cv context --max-tokens` kapısında birebir kullanılabilir.

6. **Dosya okuma güvenliği (`fileRead.ts:70-119`, `configSchema.ts:123-169`):**
   - `maxFileSize` varsayılanı `50 * 1024 * 1024` bayt; aşan dosya `skippedReason: 'size-limit'`.
   - İkili uzantılar I/O öncesi atlanır (`binary-extension`); BOM yoksa ve `buffer.indexOf(0) !== -1` ise `binary-content`.
   - UTF-8 `TextDecoder('utf-8', {fatal:true})` hızlı yolu ~%99 kaynak dosyayı kapsar; BOM'lu metinler NULL sondasından muaf.
   - Ofis'in depo tarayıcısında "50 MB üstü ve ikili dosyayı bağlama koyma" kuralı.

7. **Güvenli varsayılan yapılandırma (`configSchema.ts:125-171`):**
   - `ignore.useGitignore=true`, `useDotIgnore=true`, `useDefaultPatterns=true`; `security.enableSecurityCheck=true`; `tokenCount.encoding='o200k_base'`; `output.topFilesLength=5`; `git.sortByChangesMaxCommits=100`.
   - `tokenBudget` varsayılanı yok → `undefined` "sınırsız" demek; bu, geriye dönük davranışı korur.
   - Ofis'in `cv pack` varsayılanlarında "güvenlik açık, ignore açık, bütçe opt-in" duruşu.

## 3. Hasat Kimlikleri
- `R53-001`..`R53-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-092` (`token-sayim-onbellegi` ← `src/core/metrics/tokenCountCache.ts:11-38,233-356`)
