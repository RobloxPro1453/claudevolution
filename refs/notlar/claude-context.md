# R81 İnceleme Notu: `claude-context`

- **Kaynak:** `refs/yenirefs/claude-context` (177 dosya — pnpm monorepo: `packages/{core,mcp,vscode-extension,chrome-extension}`)
- **Lisans:** `MIT` (`LICENSE:1-21`, `Copyright (c) 2025 Zilliz`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Anlamsal kod indeksleme MCP eklentisi. `ofis/` için asıl değerli kısmı "vektör DB" tarafı değil; **Merkle DAG tabanlı artımlı yeniden indeksleme**, dosya-sınırında işbirlikçi iptal, chunk tavanı ve arama sonucu satır-aralığı tekilleştirmesi — yani **bağlamı şişirmeden geri getirme** altyapısı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `packages/core/src/context.ts` | 1.425 | `Context` orkestratörü: `indexCodebase`, `reindexByChange`, `semanticSearch`, `clearIndex`, `hasIndex`; `IndexAbortError`/`EmbeddingError`, `DEFAULT_IGNORE_PATTERNS`, `DEFAULT_SUPPORTED_EXTENSIONS` | **kullan (MIT)** |
| `packages/core/src/sync/merkle.ts` | 90 | `MerkleDAG`: SHA-256 düğüm kimliği, `parents`/`children`, `serialize`/`deserialize`, `static compare()` → `{added, removed}` | **kullan (MIT)** |
| `packages/core/src/sync/synchronizer.ts` | 262 | `FileSynchronizer`: SHA-256 dosya özeti, `~/.context/merkle/<md5>.json` snapshot, `checkForChanges()` → `{added, removed, modified}` | **kullan (MIT)** |
| `packages/core/src/splitter/ast-splitter.ts` | 169 | `AstCodeSplitter`: tree-sitter **açık yığın** ile özyinelemesiz bölme; `chunkSize=2500`, `chunkOverlap=300`; yedek `splitTextRange` satır/surrogate-farkında | **kullan (MIT)** |
| `packages/core/src/utils/ignore-matcher.ts` | 42 | `IgnoreMatcher`: `.` ile başlayan segmenti **otomatik yok say**, `ignore()` paketiyle gitignore `!` semantiği, dizinlerde sondaki `/` denemesi | **kullan (MIT)** |
| `packages/mcp/src/handlers.ts` | 1.117 | `ToolHandlers`: `index_codebase`, `search_code` (`limit=10`, `Math.min(limit, 50)`), snapshot mutabakatı | **kullan (MIT)** |
| `packages/mcp/src/snapshot.ts` | 667 | `SnapshotManager`: sunucu yeniden başlamaları arası kod-tabanı indeksleme durumu | **desen** (bu turda yalnız satır sayısı doğrulandı, okunmadı) |
| `packages/mcp/src/sync.ts` | 409 | `SyncManager`: arka plan artımlı yeniden indeksleme döngüsü | **desen** (okunmadı, `doğrulanamadı`) |
| `packages/core/src/embedding/*.ts` (5 sağlayıcı) | 76–252 | `base-embedding.ts` arayüzü + OpenAI/VoyageAI/Gemini/Ollama | **atla** (sağlayıcı-özel, `doğrulanamadı`) |
| `packages/core/src/vectordb/*.ts` | 26–891 | Milvus gRPC / RESTful, Zilliz `ClusterManager` | **atla (kapsam dışı)** — Akıllı Ofis vektör DB kullanmıyor |
| `packages/core/src/utils/env-manager.ts` | 101 | `envManager.get()`: `process.env` > `~/.context/.env` | **desen** |
| `packages/vscode-extension/`, `packages/chrome-extension/` | — | İnce ön yüzler | **atla (kapsam dışı)** |
| `python/` (langchain uygulaması), `evaluation/`, `docs/`, `scripts/` | — | Paralel Python portu, değerlendirme, doküman | **atla** |
| `packages/core/src/*.test.ts` (5 test) | 71–351 | `context.abort`, `context.ignore-patterns`, `context.splitter`, `context.delete-filter`, `context.embedding-error` | **test** (kanıt olarak kullanıldı, tümü okunmadı) |

*(1.245 → 177 dosyanın tamamı okunmadı; vektör DB ve ön yüz paketleri kapsam dışı bırakıldı, gerekçe yukarıda.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Merkle DAG ile Artımlı Değişiklik Sezgisi (`merkle.ts:11-90`, `synchronizer.ts:109-162`):**
   - `hash(data) = sha256 hex` (`merkle.ts:20-22`); `addNode()` düğüm kimliği **içeriğin özeti** → aynı içerik aynı id.
   - `buildMerkleDAG()`: dosya yolları **sıralanır**, kök düğüm `"root:" + concat(all file hashes)` (`synchronizer.ts:112-120`), her dosya `"path:hash"` ile kökün çocuğu (`:123-126`).
   - `checkForChanges()`: yeni DAG kurulur, `MerkleDAG.compare()` ile `{added, removed}` (`:144-148`); **fark yoksa dosya düzeyi karşılaştırmaya hiç girilmez** (`:160-161`) → O(1) kısa yol.
   - Değer: `claudevolution` git-durumu ile kod indeksi arasında "hangi dosya değişti" sorusuna LLM'siz cevap; `core/reference/` için 0-token ön kapı.

2. **Kod-tabanı Başına Snapshot Anahtarı (`synchronizer.ts:25-33, 243-249`):**
   - `path.resolve(codebasePath)` → `md5` → `~/.context/merkle/<md5>.json`. Aynı yol, aynı dosya; taşınan proje yeni anahtar alır.
   - `deleteSnapshot()` aynı türetimi tekrarlar (`:243-249`) → indeks ile snapshot asla ayrışmaz.
   - Değer: `ofis/` çoklu-worktree ortamında "hangi worktree'nin hangi önbelleği" sorusunu kazara karıştırmaz.

3. **Değişiklik Üçlüsü ve `modified` Ayrımı (`synchronizer.ts:164-188`):**
   - `compareStates()`: yeni semantiğe göre `added` (`!oldHashes.has`), `modified` (`hash farklı`), `removed` (`!newHashes.has`).
   - Değer: yeniden gömme (embedding) yalnız `modified + added` için gerekir; `removed` sadece silme. Token/maliyet tasarrufu.

4. **Katmanlı Yok-Sayma (`ignore-matcher.ts:3-42`, `context.ts:67-118, 711-740`):**
   - `IgnoreMatcher` yapıcısı: boş ve `#` ile başlayan desenleri atar (`:7-11`).
   - `ignores()`: **gizli segment** varsa derhal `true` (`:20-22, 37-41`); sonra `matcher.ignores(path)`; dizinse `${path}/` de denenir (`:24-28`).
   - `normalizePath()` Windows `\` → `/` ve baş/son `/` kırpma (`:31-35`) — **Windows uyumluluğu kanıtı**.
   - `DEFAULT_IGNORE_PATTERNS` (`context.ts:67-118`) hem glob (`node_modules/**`) hem düz ad (`node_modules`) biçimini birlikte taşır (`:115-117`) — iki farklı eşleştiricinin uyumu için.
   - Üç kademeli API: `updateIgnorePatterns` (birleştir), `addCustomIgnorePatterns` (ekle), `resetIgnorePatternsToDefaults` (sıfırla) (`:711-740`); birleştirme `dedupePatterns` ile.
   - Değer: `core/reference/` dosya taraması için hazır, Windows'ta test edilmiş yok-sayma katmanı.

5. **Chunk Tavanı + Toplu Gömme + `limit_reached` Durumu (`context.ts:859-919`, `handlers.ts:626-627`):**
   - `EMBEDDING_BATCH_SIZE = Math.max(1, parseInt(env || '100'))` (`context.ts:859`).
   - `CHUNK_LIMIT = 450000` sabit (`context.ts:860`); aşıldığında `limitReached = true` ve **iç + dış döngü kırılır** (`:915-927`).
   - Dönüş tipi `status: 'completed' | 'limit_reached'` (`:857`); MCP tarafı kullanıcıya "indeks eksik olabilir" uyarısı basar (`handlers.ts:626-627`).
   - Değer: sert bütçe + **dürüst kısmi-başarı raporu**; `core/bench/` ve `core/metrics/` için "sessiz yarım iş yok" deseni.

6. **`EmbeddingError` Fail-Fast vs Dosya Hatası Skip (`context.ts:44-54, 899-911, 929-934`):**
   - Dosya okuma/ayrıştırma hatası → `console.warn` + `continue` (`:929-934`).
   - `EmbeddingError` → **her zaman yeniden fırlatılır** (`:901-903`, `:930-932`); sınıf docstring'i gerekçeyi yazar: aksi halde "Milvus sıfır vektör alırken snapshot dosyaları bitmiş işaretler" (`:45-49`).
   - Değer: kısmi başarıyı "tamam" sayan sessiz bozulmaya karşı sınıf-tabanlı istisna ayrımı; `core/autonomy/gates.js` için birebir.

7. **Dosya Sınırında İşbirlikçi İptal (`context.ts:868-874, 937-938`):**
   - Her dosya başında `if (signal?.aborted) throw new IndexAbortError(...)`; yorumda gerekçe: "çağıran (ör. `clear_index`) iptal sonrası başka ekleme/snapshot yazımı olmayacağına güvenebilsin. See issue #199" (`:869-871`).
   - Son toplu iş de `!signal?.aborted` koşuluna bağlı (`:938`).
   - Değer: yarıda bırakılan işin **artık yazmaması** garantisi; `core/autonomy/recover.js` için kritik.

8. **Arama Sonucu Satır-Kesişimi Tekilleştirmesi (`context.ts:642-666`):**
   - Aynı `relativePath` + `[startLine, endLine]` kesişimi; `overlapSize / resultSize > 0.5` ise **yeni sonuç atılır** (`:656-658`), yani skoru yüksek olan (önce gelen) korunur.
   - Satır aralıkları **kapsayıcı**: `size = endLine - startLine + 1` (`:655-657`).
   - Değer: bağlam şişmesinin en yaygın nedeni aynı fonksiyonun 3 kez dönmesi; %50 eşiği `core/reference/` için doğrudan alınabilir.

9. **`topK` Varsayılanları ve MCP Sert Tavanı (`context.ts:531`, `handlers.ts:658-659, 775`):**
   - Kütüphane: `semanticSearch(codebasePath, query, topK = 5, threshold = 0.5)` (`context.ts:531`).
   - MCP: `limit = 10` varsayılan (`handlers.ts:658-659`), gerçek sorguda `Math.min(resultLimit, 50)` (`:775`).
   - Hibrit arama: yoğun `{"nprobe": 10}`, seyrek `{"drop_ratio_search": 0.2}`, `limit: topK` (`context.ts:562-575`).
   - Değer: "kullanıcı 500 ister, sistem 50 verir" tavanı; `ofis/` geri getirme API'sinde token patlamasını keser.

10. **AST Bölücü: Açık Yığın + Surrogate-Güvenli Yedek (`ast-splitter.ts:31-153`):**
    - `chunkSize = 2500`, `chunkOverlap = 300` (`:32-33`); ayarlayıcılar `RangeError` ile doğrular (`:91-103`).
    - `splitRange()` **özyineleme yerine açık `pending` yığını** kullanır — "derin iç içe üretilmiş kaynak" gerekçesiyle (`:105-107`).
    - Yedek `splitTextRange()`: yeni satır sınırına geri sarar (`lastIndexOf('\n')`), surrogate çiftini bölmez (`:135-147, 149-153`).
    - `lineAt()` **ikili arama** ile ofset → satır (`:155-164`).
    - Overlap "opsiyonel önek" olarak hesaplanır ve **boyut sınırını aşmaz**: `Math.min(chunkOverlap, chunkSize - (end - start))` (`:76`).
    - Değer: UTF-16 emoji/CJK metinde bozulmayan bölme; `yetenekler/` büyük beceri dosyalarını parçalarken doğrudan kullanılabilir.

11. **Koleksiyon Adı Türetimi ve Sığdırma (`context.ts:132, 289-343`):**
    - `MAX_COLLECTION_NAME_LENGTH = 255` (`:132`); `pathHash = md5(path).substring(0, 8)` (`:293`).
    - Override **her zaman** `_<pathHash>` sonekini korur → aynı sunucuda iki kod-tabanı tek koleksiyona çökemez (`:295-307`).
    - `sanitizeCollectionNameSuffix()`: `[^A-Za-z0-9_]` → `_`, uzunluğu prefix+sonek için kırpar, boşsa `'custom'` (`:320-332`); sanitizasyon uyarısı **anahtar başına bir kez** (`warnedOverrideSanitization`, `:334-339`).
    - Değer: "kullanıcı adı bozulunca çökme" sınıfı; `core/lib/` için isim-sığdırma + tek-seferlik uyarı deseni.

12. **Snapshot Kurtarmada "0/0 completed" Zehirlenmesini Engelleme (`handlers.ts:31-60, 62-90`):**
    - `queryCollectionStats()`: satır sayısı `< 0` (bilinmiyor) veya `=== 0` (gerçekten boş) ise **`null` döner ve snapshot'a YAZMAZ** (`:43-50`).
    - Docstring: `{indexedFiles:0, totalChunks:0, status:'completed'}` yazmak istemciyi "indeks yok" sanmaya, zorla yeniden indekslemeye, gerçek veriyi silmeye ve **sonsuz döngüye** sokar (Issue #295) (`:33-38`).
    - `validateLegacyZeroEntries()` eski 0/0 kayıtlarını gerçek satır sayısıyla iyileştirir veya siler; "koleksiyon yok" (kalıcı) ile "sorgu fırlattı" (geçici) ayrı ele alınır (`:86-89`).
    - Değer: `claudevolution` durum dosyalarında en sinsi hata sınıfı — "boş görünen ama dolu" durum; bu desen doğrudan `core/autonomy/recover.js`'e uyarlanabilir.

13. **Env Çözümleme Önceliği (`utils/env-manager.ts:1-101`):**
    - `envManager.get(name)` → `process.env` > `~/.context/.env` (depo `AGENTS.md`'de belirtilmiş; kaynak dosya satır satır okunmadı → `doğrulanamadı`).
    - `doğrulanamadı` — yalnız dosya boyutu (101 satır) ve konum doğrulandı.

## 3. Hasat Kimlikleri
- `R81-001`..`R81-012` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-126` (`incremental-index-gate`)
