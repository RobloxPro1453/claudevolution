# R58 İnceleme Notu: `mem0`

- **Kaynak:** `refs/yenirefs/mem0` (1.834 dosya — Python SDK + `mem0-ts` + `cli/` + `integrations/`)
- **Lisans:** `Apache-2.0` (`LICENSE:1-201`, kök lisansta telif sahibi satırı yok; `pyproject.toml` `license = "Apache-2.0"`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/memory/extract.js` + `core/memory/search.js` için **fazlı toplu hafıza yazma hattı** (tek LLM çağrısı, hash tekilleştirme, UUID→int maskeleme) ve **uyarlanabilir BM25-sigmoid hibrit skorlama**.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `mem0/memory/main.py` | 3916 | `Memory`: `_add_to_vector_store` 7 fazlı hat, `_search_vector_store`, doğrulama | **kullan (Apache-2.0)** |
| `mem0/configs/prompts.py` | 1062 | `DEFAULT_UPDATE_MEMORY_PROMPT` (ADD/UPDATE/DELETE/NONE), `ADDITIVE_EXTRACTION_PROMPT`, `PROCEDURAL_MEMORY_SYSTEM_PROMPT` | **kullan (Apache-2.0)** |
| `mem0/utils/scoring.py` | 130+ | `get_bm25_params` (sorgu boyuna uyarlanan sigmoid), `normalize_bm25`, `score_and_rank` | **kullan (Apache-2.0)** |
| `mem0/memory/utils.py` | — | `parse_messages`, `normalize_facts`, `remove_code_blocks`, `extract_json` | **kullan (Apache-2.0)** |
| `mem0/vector_stores/*` (30 sağlayıcı) | 388-887 | Backend adaptörleri | **atla (altyapı)** |
| `mem0-ts/`, `cli/`, `integrations/` | — | TS SDK / CLI / editör eklentileri | **atla (kapsam dışı)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Dört işlemli hafıza kararı (`prompts.py:176-324`):**
   - `ADD | UPDATE | DELETE | NONE`; her işlem için kural ve örnek var.
   - Kritik kısıt: güncellemede **aynı ID korunur**, çıktıda yalnız girdi ID'leri dönebilir ("do not generate any new ID", `:221-222`).
   - `UPDATE` iki alt durum: bilgi tamamen farklıysa değiştir; aynı şeyi söylüyorsa **daha çok bilgi içereni** tut (`:216-219`).
   - Çıktı şeması: `{memory:[{id, text, event, old_memory?}]}`.

2. **Toplamalı (additive) çıkarım istemi (`prompts.py:468-597`):**
   - Yalnız `ADD` üretir; "şüphedeysen çıkar" (`:578`) — eksik hatırlama, fazla hatırlamadan daha pahalı.
   - **Bağlama bağlama**: `linked_memory_ids` ile ilgili mevcut hafızaya bağlar, ama çıkarım yalnız yeni mesajlardan (`:511-516`).
   - Zaman çapası: `Observation Date` zorunlu; "geçen hafta" → somut tarih (`:524-535`), `Current Date` yalnız sistem tarihi, göreli ifade çözümünde kullanılmaz (`:538-540`).
   - "Aynı varlık hakkında mevcut kayıt var" ≠ "bu olay kayıtlı": `User has a dog named Max` ile `camping trip with Max` iki ayrı hafızadır (`:516`).
   - `PAST_MESSAGE_TRUNCATION_LIMIT = 300` (`:965`) — geçmiş mesaj kırpma tavanı.

3. **Yedi fazlı yazma hattı (`main.py:918-1166`):**
   - Faz 0: `get_last_messages(limit=10)`; Faz 1: `vector_store.search(top_k=10)` mevcut hafıza (`:922-933`).
   - Faz 2: **tek** LLM çağrısı (`response_format={"type":"json_object"}`), hata → `LLMError` fırlatılır; sessiz `return []` kaldırılmış (`:965-971`).
   - Faz 3: `embed_batch`, hata → tek tek embed fallback (`:996-1005`).
   - Faz 5: `hashlib.md5(text)` ile hash tekilleştirme; hem mevcut kayıtlara hem aynı yığın içine karşı (`:1009-1026`).
   - Faz 6: toplu `insert`, hata → tek tek insert; hiçbiri yazılamazsa `VectorStoreError` (`:1056-1076`).
   - Faz 7: varlık çıkarımı → global normalize tekilleştirme → toplu embed → `search_batch(top_k=1)`; `score >= 0.95` ise mevcut varlığa bağla (`:1100-1166`).
   - Kural: yazılamayan kayıt `history`/varlık bağı/yanıtta **görünmez** (`:1052-1055`).

4. **UUID→int maskeleme (anti-hallucination) (`main.py:935-940`):**
   - Modele `{"id": "0", "text": ...}` verilir; gerçek UUID `uuid_mapping[str(idx)]`'te tutulur.
   - Neden değerli: model uzun UUID'yi yanlış kopyalayıp yanlış kaydı siliyor/güncelliyor; küçük tamsayı bu hata sınıfını kapatır.

5. **Uyarlanabilir BM25 sigmoid normalizasyonu (`utils/scoring.py:16-54`):**
   - `get_bm25_params(query)`: token ≤3 → `(midpoint 5.0, steepness 0.7)`; ≤6 → `(7.0, 0.6)`; ≤9 → `(9.0, 0.5)`; ≤15 → `(10.0, 0.5)`; >15 → `(12.0, 0.5)`.
   - `normalize_bm25 = 1 / (1 + exp(-steepness * (raw - midpoint)))` → [0,1].
   - Neden değerli: ham BM25 sınırsız; aynı formülle farklı sorgu boylarında karşılaştırılabilir skor üretir.

6. **Toplamalı birleşik skor (`utils/scoring.py:57-119`):**
   - `ENTITY_BOOST_WEIGHT = 0.5`; `max_possible` dinamik: yalnız semantik 1.0, +BM25 2.0, +varlık 2.5, BM25'siz+varlık 1.5.
   - `combined = min((semantic + bm25 + entity) / max_possible, 1.0)`; **eşik semantik skora birleştirmeden önce** uygulanır (`:111-112`) — BM25 bir ölü kaydı yukarı taşıyamaz.
   - `top_k` sonrası sıralama tek yerdedir.

7. **Parametre doğrulama (`main.py:212-235`):**
   - `threshold ∈ [0,1]`, `top_k` negatif olmayan tamsayı; `bool` tamsayı sayılmaz (`isinstance(top_k, bool)` reddi).
   - Hata mesajı alan adı + geçerli aralık verir.

8. **Diğer operasyonel sabitler (`main.py`):**
   - `get_all(top_k=20)` varsayılanı (`:1269-1273`).
   - `lemmatize_for_bm25(text)` her hafıza yazımında hesaplanıp payload'a konur (`:1028`, `:1033`) — arama tarafında yeniden lemmatize maliyeti yok.

## 3. Hasat Kimlikleri
- `R58-001`..`R58-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-098` (`memory-fact-verdict-ops`)
