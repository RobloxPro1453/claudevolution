# R57 İnceleme Notu: `graphiti`

- **Kaynak:** `refs/yenirefs/graphiti` (459 dosya)
- **Lisans:** `Apache-2.0` (`LICENSE:1-201`, kök lisansta telif satırı yok; dosya başlıkları `dedup_helpers.py:2` "Copyright 2024, Zep Software, Inc.") — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/memory/graph` + `core/memory/dedupe` için **deterministik-önce tekilleştirme** (tam ad → MinHash/LSH → yalnız çözülemeyeni LLM'e) ve **bitemporal kenar geçersizleştirme** (`valid_at`/`invalid_at` + `expired_at`) deseni.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `graphiti_core/utils/maintenance/dedup_helpers.py` | 400 | `_normalize_string_exact`, Shannon entropi kapısı, 3-gram shingle, MinHash 32 / LSH band 4, Jaccard ≥0.9 | **kullan (Apache-2.0)** |
| `graphiti_core/utils/maintenance/node_operations.py` | 1373 | `_resolve_with_similarity` (deterministik) → `_resolve_with_llm` (yalnız kalanlar) | **kullan (Apache-2.0)** |
| `graphiti_core/utils/maintenance/edge_operations.py` | 1237 | `find_exact_duplicate_edge`, `_apply_temporal_invalidation`, `resolve_edge_contradictions` | **kullan (Apache-2.0)** |
| `graphiti_core/helpers.py` | — | `DEFAULT_SEMAPHORE_LIMIT=20`, `CHUNK_*` sabitleri | **kullan (sabitler)** |
| `graphiti_core/utils/content_chunking.py` | 826 | Yoğunluk kapılı parçalama (`should_chunk`, JSON anahtar yoğunluğu) | **kullan (Apache-2.0)** |
| `graphiti_core/search/search_config_recipes.py` | — | `COMBINED_HYBRID_SEARCH_RRF` / `_MMR` (`mmr_lambda=1`) | **desen** |
| `graphiti_core/driver/**` (neo4j, falkordb, neptune) | 386-723 | Çoklu graf sürücüsü | **atla (altyapı)** |
| `graphiti_core/prompts/**` | 368-710 | Çıkarım/tekilleştirme istemleri | **desen** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Deterministik-önce tekilleştirme (`dedup_helpers.py:321-372`):**
   - Sıra: (a) normalize tam ad eşleşmesi — **her ad için, entropi kapısından önce**; tek eşleşme → çözüldü (`:337-344`); (b) birden çok aynı ad → **belirsiz**, LLM'e (`:345-349`); (c) entropi kapısı; (d) MinHash/LSH adayları + Jaccard ≥ `_FUZZY_JACCARD_THRESHOLD = 0.9` → çözüldü (`:356-372`).
   - Neden değerli: LLM çağrısı yalnız gerçekten belirsiz olanlar için harcanır — "0-token-first" tam olarak bu.

2. **Entropi kapısı (`dedup_helpers.py:31-33`, `:53-86`):**
   - `_NAME_ENTROPY_THRESHOLD = 1.5` bit/karakter; `_MIN_NAME_LENGTH = 6`; `_MIN_TOKEN_COUNT = 2`.
   - Kural: `len < 6` **ve** token sayısı < 2 ise güvenilmez; aksi halde Shannon entropisi ≥ 1.5 olmalı.
   - Neden değerli: "SQL", "API", "test" gibi kısa/jenerik adlar fuzzy eşleşmede yanlış birleşmeye yol açar; kapı bunları LLM'e bırakır.

3. **MinHash + LSH (`dedup_helpers.py:35-36`, `:89-129`, `:293-318`):**
   - `_MINHASH_PERMUTATIONS = 32`, `_MINHASH_BAND_SIZE = 4` → 8 band; shingle = normalize edilmiş addan 3-gram (`:89-95`).
   - Deterministik hash: `blake2b(f"{seed}:{shingle}", digest_size=8)` (`:98-101`).
   - İndeks bir kez kurulur (`_build_candidate_indexes`, `:293-318`); shingle setleri `lru_cache(maxsize=512)` (`:144-147`).
   - Neden değerli: O(n·m) Jaccard yerine bant eşleşmesiyle aday daraltma; 10 bin kayıtta bile LLM'siz çalışır.

4. **Yalnız çözülemeyenler LLM'e (`node_operations.py:693-694`, `:764-772`):**
   - `if not state.unresolved_indices: return` — çözülecek bir şey yoksa istem hiç kurulmaz.
   - `dedupe_nodes_max_tokens = min(llm_client.max_tokens or 16384, 16384)` — tavan sabit.
   - Aday bağlamı kısaltılır: `summary[:120]` (`:737`).

5. **Bitemporal geçersizleştirme (`edge_operations.py:762-792`):**
   - Gelen kenar `invalid_at` ile gelmişse `expired_at = now` (tarihsel kayıt).
   - Adayın `valid_at`'i bu kenardan **sonraysa**: `resolved_edge.invalid_at = candidate.valid_at`, `expired_at = now` → yeni gerçek eskisini kapatır.
   - `resolve_edge_contradictions()` (`:795-830`): zaman aralıkları **örtüşmüyorsa** çelişki sayılmaz; yalnız `edge.valid_at < resolved.valid_at` olan eski kenar `invalid_at = resolved.valid_at` ile kapatılır.
   - Neden değerli: `ofis/` hafızasında "geçen hafta X idi, şimdi Y" gibi değişimlerde eski kaydı silmeden kapatmak gerekir; iki zaman ekseni (gerçek zamanı vs kayıt zamanı) ayrı tutulur.

6. **Kenar tekilleştirme (`edge_operations.py:666-693`):**
   - Anahtar: `(source, target, normalize(fact))`; ayrıca **ters yön** + aynı `name` ise de kopya sayılır (simetrik ilişki).
   - `DEFAULT_EDGE_NAME = "RELATES_TO"` (`:71`); tip imzası uymayan kenar `strict_edge_types` ise düşürülür, değilse varsayılana yeniden adlandırılır ve `attributes` temizlenir (`:718-758`).

7. **Yoğunluk kapılı parçalama (`helpers.py:54-64`, `content_chunking.py:59-80`):**
   - `CHUNK_TOKEN_SIZE=3000`, `CHUNK_OVERLAP_TOKENS=200`, `CHUNK_MIN_TOKENS=1000`, `CHUNK_DENSITY_THRESHOLD=0.15`.
   - `should_chunk()`: `tokens < 1000` → asla; JSON'da `anahtar/1000 token > 0.15*1000`, metinde `büyük harfle başlayan kelime/1000 token > 0.15*500` (`content_chunking.py:134`, `:212`).
   - Neden değerli: düz yazı/transkript parçalanınca bağlam kaybeder; yalnız varlık-yoğun girdi parçalanır. `ofis/` dosya-ingest için aynı kapı kullanılabilir.

8. **Eşzamanlılık ve hibrit arama (`helpers.py:46-48`, `search_config_recipes.py:34-79`):**
   - `DEFAULT_SEMAPHORE_LIMIT = 20` (fallback; çağıran `max_coroutines` geçmeli), `DEFAULT_PAGE_LIMIT = 20`.
   - `COMBINED_HYBRID_SEARCH_RRF`: kenar/düğüm/topluluk için `bm25 + cosine_similarity` → RRF; MMR varyantında `mmr_lambda=1` (`:60`, `:65`, `:76`).

## 3. Hasat Kimlikleri
- `R57-001`..`R57-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-097` (`deterministic-first-dedupe`)
