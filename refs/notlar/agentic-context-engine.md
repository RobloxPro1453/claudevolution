# R35 İnceleme Notu: `agentic-context-engine`

- **Kaynak:** `refs/yenirefs/agentic-context-engine` (310 dosya)
- **Lisans:** `Apache-2.0` (`LICENSE:1-169`; kökte `NOTICE` yok, lisans metninde proje sahibine ait açık bir telif satırı yok) — **Kod + Desen (atıfla)**
- **Akıllı Ofis Rolü:** `yetenekler/` ve `core/memory/*` için sürümlü beceri defteri (`skillbook`), iki-kollu RRF geri getirme, benzerlik/eşleştirme kapısı ve alt-ajan sert bütçe + iki katmanlı bağlam sıkıştırma.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `ace/core/skillbook.py` | 899 | `Skillbook`, `Skill`, `UpdateOperation` (`ADD/UPDATE/TAG/REMOVE`), `SimilarityDecision`, JSON kalıcılık | **kullan (Apache-2.0)** |
| `ace/implementations/skill_rendering.py` | 182 | XML `<strategy>` üretimi + BM25/yoğun RRF füzyonu + anahtar kelime artırımı | **kullan (Apache-2.0)** |
| `ace/deduplication/detector.py` | 238 | Kosinüs benzerliği, batch embedding, `detect_similar_pairs` | **kullan (Apache-2.0)** |
| `ace/protocols/deduplication.py` | 32 | `DeduplicationConfig` eşikleri (0.85, within-section) | **kullan (Apache-2.0)** |
| `ace/core/recursive_agent.py` | 823 | `AgenticConfig` sert bütçe, `cost_equivalent_tokens`, iki katmanlı compaction, alt oturum | **kullan (Apache-2.0)** |
| `ace/steps/load_traces.py` | 51 | `LoadTracesStep`: `requires/provides` sözleşmesi, bozuk JSONL satırını atlayan yükleyici | **kullan (Apache-2.0)** |
| `ace/cli/skills/kayba-pipeline/**` | — | 7 aşamalı SKILL.md boru hattı; bu bulgular için gerekli değil | **atla (kapsam dışı)** |
| `pipeline/`, `benchmarks/`, `sdk/` | — | Genel boru hattı motoru ve bench koşucuları; yalnız `steps` sözleşmesi örneklendi | **desen (ayrı mikro-kademe)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Sürümlü beceri defteri (`skillbook.py:20-30, 292-341, 349-387`):**
   - `SCHEMA_VERSION = "2"`, `VALID_SECTIONS = {"context", "harness"}`, `DEFAULT_LEGACY_SECTION = "context"`.
   - `OperationType = Literal["ADD", "UPDATE", "TAG", "REMOVE"]` — TAG deltası `_apply_operation` içinde `+1/-1`e kırpılır (`skillbook.py:766-778`).
   - `Skill` alanları: `occurrences`, `active`, `used_count`, `helpful_count/harmful_count/neutral_count`, `embedding`, `created_at/updated_at`.
   - `SimilarityDecision(decision="KEEP", similarity_at_decision, reasoning)` — "bunlar ayrı kalsın" kararı da veri olarak saklanır; sonraki taramada çifti atlar.
   - `RLock` + `clone()` ile eşzamanlı mutasyon güvenliği; `to_dict(exclude_embeddings=True)` ile dosyaya yazımda vektörler ayrılır.

2. **İki-kollu RRF + anahtar kelime artırımı (`skill_rendering.py:17-182`):**
   - `RRF_K = 60`; sözlüksel sıra (BM25 varsa `BM25Okapi`, yoksa token kesişimi) ve yoğun sıra (embedding kosinüs) ayrı ayrı hesaplanır.
   - `fused_scores[id] += 1/(60+rank)` iki koldan; anahtar kelime örtüşmesi başına `+0.25 * overlap`.
   - `retrieve_top_k(top_k=5)` varsayılanı; `section` filtresi ve `keywords` parametresi var; embedding yoksa `ensure_embeddings` ile üretilir.
   - Ofis'te `yetenekler/` geri getirmesi için LLM'siz, deterministik ve açıklanabilir bir sıralama.

3. **Benzerlik kapısı ve "KEEP" muafiyeti (`detector.py:190-238`, `protocols/deduplication.py:12-22`):**
   - `DeduplicationConfig`: `similarity_threshold = 0.85`, `within_section_only = True`, `min_pairs_to_report = 1`, `embedding_model = "text-embedding-3-small"`, yerel model `all-MiniLM-L6-v2`.
   - `detect_similar_pairs` eşik üstü çiftleri skora göre azalan sıralar; `has_keep_decision` olan çift atlanır.
   - `within_section_only` ile `context` ve `harness` becerileri birbirine karıştırılmaz.

4. **Alt-ajan sert bütçesi ve derinlik tavanı (`recursive_agent.py:218-301`):**
   - `AgenticConfig`: `max_tokens = 500_000`, `max_requests = 50`, `context_window = 128_000`, `max_depth = 2`, `child_budget_fraction = 0.5`, `max_compactions = 3`, `microcompact_keep_recent = 3`, `timeout = 60.0`, `max_output_chars = 50_000`.
   - Alt oturum bütçesi: `remaining = max(0, max_tokens - parent_usage_tokens)`; `child_token_budget = max(10_000, int(remaining * 0.5))` — taban 10k token.
   - `build_usage_limits()` PydanticAI `UsageLimits(total_tokens_limit, request_limit)` üretir.

5. **Maliyet-eşdeğer token muhasebesi (`recursive_agent.py:367-408`):**
   - `cost_input = input_tokens - 0.90 * cache_read + 0.25 * cache_write`; `return int(cost_input + output)`.
   - Gerekçe: Bedrock girdi fiyatı önbellek okumada 0.10x, önbellek yazmada 1.25x; ham `input_tokens` bunları 1.0x sayar.
   - `is_budget_exhausted()` önce bu maliyet-eşdeğer sayacı, sonra kaba `total_tokens_limit` ve `request_limit`i kontrol eder.
   - Ofis kota havuzunda "önbellek isabeti ucuz, yazımı pahalı" gerçeğini bütçeye yansıtır.

6. **İki katmanlı bağlam sıkıştırma (`recursive_agent.py:410-440, 481-587`):**
   - Tier 1 `microcompact`: yalnız belirtilen araç sonuçlarını (`tool_names`) son `keep_recent=3` hariç `[cleared — use tools to re-inspect if needed]` ile değiştirir; hiçbir şey silinmediyse **aynı liste nesnesini** döndürür (kimlik kontrolü).
   - Tier 2 `summarize_and_compact`: kimlik kontrolü "değişmedi" derse `compaction_count += 1`; `> max_compactions (3)` ise `BudgetExhausted` fırlatır.
   - Döngü `user_prompt = "Continue your analysis."` ile devam eder; her compaction `on_compaction(deps, count, messages)` kancasına bildirilir.
   - Böylece "sonsuz özetleme" yerine sert bir üst sınır ve geri dönüşsüz bütçe hatası var.

7. **Adım sözleşmesi ve değişmez bağlam (`load_traces.py:14-51`):**
   - `requires = frozenset({"sample"})`, `provides = frozenset({"trace"})`; `__call__(ctx) -> ctx.replace(trace=events)`.
   - Dosya yoksa/okunamazsa boş liste ile devam eder (uyarı loglar); bozuk satır `JSONDecodeError` ile atlanır, satır numarası debug loglanır.
   - `pipeline/` için "her adım neyi okur/ne üretir" beyanı; ofis boru hattında statik doğrulama kapısı olarak kullanılabilir.

## 3. Hasat Kimlikleri
- `R35-001`..`R35-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-074` (`skillbook-rrf-dedup`)
