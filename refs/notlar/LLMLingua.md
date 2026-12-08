# R55 İnceleme Notu: `LLMLingua`

- **Kaynak:** `refs/yenirefs/LLMLingua` (69 dosya)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) Microsoft Corporation) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/context/condenser` için LLM çağırmadan çalışan **deterministik bağlam sıkıştırma** çekirdeği: üç kademeli (bağlam → cümle → token) bütçe, dağılım-yüzdelik eşiği, zorunlu-token koruması ve KV-cache farkındalıklı kırpma.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `llmlingua/prompt_compressor.py` | 2488 | `PromptCompressor`: üç kademeli filtre, yüzdelik eşik, KV-cache sıkıştırma, `recover` | **kullan (MIT)** |
| `llmlingua/utils.py` | 244 | `TokenClfDataset`, `is_begin_of_new_word`, `get_pure_token`, yapısal JSON segmentasyonu, `remove_consecutive_commas` | **kullan (MIT)** |
| `experiments/llmlingua2/data_collection/label_word.py` | 213 | Sıkıştırılmış çıktıdan kelime etiketi hizalama (window_size=150) | **desen** |
| `experiments/llmlingua2/evaluation/metrics.py` | 280 | Sıkıştırma kalite metrikleri | **atla (ölçüm betiği, motor değil)** |
| `experiments/securitylingua/*` | 102-326 | Güvenlik istemi sıkıştırma varyantı (sabit 0.5 eşik) | **desen** |
| `tests/test_llmlingua2.py` | 192 | Sıkıştırma oranı/eşik davranış testleri | **test** |
| `examples/*.ipynb` | — | Kullanım defterleri | **atla** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Üç kademeli pahalıdan-uca filtre (`prompt_compressor.py:634-692`):**
   - Sıra: `control_context_budget()` → (isteğe bağlı) `control_sentence_budget()` → `iterative_compress_prompt()`.
   - Varsayılanlar (`:459-501`): `rate=0.5`, `target_token=-1`, `iterative_size=200`, `high_priority_bonus=100`, `context_budget="+100"`, `token_budget_ratio=1.4`, `keep_first_sentence=0`, `keep_last_sentence=0`.
   - Bağlam filtresi kapalıysa `dynamic_ratio = [0.0] * len(context)` (`:658-659`); cümle filtresi kapalıyken segment bilgisi yine korunur (`:678-689`).
   - `origin_tokens` sayımı tek bir OAI tokenizer ile yapılır (`oai_tokenizer = tiktoken.encoding_for_model("gpt-3.5-turbo")`, `:122`, kullanım `:611-615`) — yani "kazanç" iddiası model tokenizer'ına bağlanır, karakter tahminine değil.

2. **Dağılım-yüzdelik eşiği (sabit eşik değil — `prompt_compressor.py:2440-2442`, `:1541-1554`):**
   - Token seviyesinde: `threshold = np.percentile(new_token_probs, int(100 * reduce_rate + 1))`; `word_prob > threshold` kalanlar tutulur (`:2447-2450`).
   - Bağlam seviyesinde aynı mantık: `np.percentile(context_probs, int(100 * (1 - context_level_rate)))` (`:883-885`).
   - `get_estimate_threshold_base_distribution()` `ppl != 10000` sentinel'ini atar ve `int(len(ppl)*ratio)-1` indeksini eşik yapar (`:1546-1553`).
   - Neden değerli: eşik mutlak skora değil **kendi dağılımına** bağlı; farklı bağlam boylarında kalibrasyon gerekmez → `ofis/` condenser'ında dil/model bağımsız çalışır.

3. **Zorunlu token / korunan segment (`prompt_compressor.py:145-149`, `:2418-2430`):**
   - `max_force_token = 100`, `added_tokens = [f"[NEW{i}]" for i in range(max_force_token)]`, tokenizer'a additional_special_tokens olarak eklenir (`:145-149`).
   - `force_tokens`, `force_reserve_digit`, `drop_consecutive` parametreleri (`:496-499`): rakam içeren token'lar korunur; ardışık tekrar eden zorunlu token'lar eşiğin altına çekilerek (`word_probs[i] = 0.0`) tekilleştirilir (`:2418-2430`).
   - `strict_preserve_uncompressed=True` iken, `compress=False` işaretli segmentler `used` listesine zorla eklenir (`:1237-1240`).

4. **Satır-içi segment DSL'i (`prompt_compressor.py:307-457`, `utils.py:123-151`):**
   - `<llmlingua, rate=0.3, compress=True>` etiketleriyle metin dilimlenir; `structured_compress_prompt()` her dilimin kendi oranını taşır (`:338-342`).
   - JSON yolu: `process_structured_json_data()` anahtar/değer çiftlerini etiketleyip `forced_context_ids` üretir; `compress=False` olan çiftler (`pair_remove`) zorunlu tutulur (`utils.py:134-151`).
   - `precess_jsonKVpair()` tip bazlı (`str/int/float/bool/list/dict/tuple`) etiketleme yapar; `set` reddedilir (`utils.py:209-210`).

5. **KV-cache farkındalıklı kırpma (`prompt_compressor.py:1621-1643`):**
   - `end > self.max_position_embeddings` olduğunda atılan miktar `e = end - max_position_embeddings`, korunan "attention sink" `s = min(self.cache_bos_num + start, max_position_embeddings)` (`:1623-1625`).
   - `cache_bos_num = 10`, `prefix_bos_num = 100` (`:120-121`); `past_key_values` ilk `s` ve sonuncuları birleştirilerek yeniden yazılır (`:1634-1640`).
   - Neden değerli: uzun bağlamda "ilk N token'ı at" naif kırpması cache'i bozar; bu desen **başı koruyup ortayı atarak** yeniden hesaplamayı azaltır — `ofis/` uzun oturum devamında aynı numara kullanılabilir.

6. **`apply_context_budget()` mini-DSL (`prompt_compressor.py:35-66`):**
   - `_CONTEXT_BUDGET_PATTERN = r"^\s*([+\-*/])\s*(\d+(?:\.\d+)?)\s*$"`; yalnız tek operatör + negatif olmayan sayı.
   - Boş string → değişmez; `0` ile bölme `ValueError("Invalid context_budget: division by zero.")` (`:64-65`).
   - Bütçe taban: `control_context_budget` içinde `if target_token < 0: target_token = 100` (`:1232-1233`), cümle tarafında `target_token *= token_budget_ratio` (`:1405`).

7. **`recover()` — sıkıştırılmış çıktıyı orijinale geri eşleme (`prompt_compressor.py:1784-1850`):**
   - `match_from_compressed()` cevap kelimesini orijinal token id'lerine karşı arar, en kısa mesafeli eşleşmeyi seçer (`:1790-1799`).
   - Neden değerli: sıkıştırılmış istemle üretilen cevabın alıntıları orijinal metinde bulunabilsin diye kullanılır; `ofis/` "kanıt alıntısı" üretirken sıkıştırma sonrası kaybolan konumu geri kazanmanın yolu.

8. **Maliyet raporu sabiti (`prompt_compressor.py:747-757`):**
   - `saving = (origin_tokens - compressed_tokens) * 0.06 / 1000`, çıktı `"ratio": f"{ratio:.1f}x"`, `"rate": f"{rate*100:.1f}%"`.
   - `rate = 1/ratio`; `compressed_tokens == 0` iken `ratio = 1` (sıfıra bölme koruması).
   - Not: `0.06` GPT-4 $/1k sabitidir; `claudevolution` bunu **kendi fiyat tablosundan** okumalı, kopyalanmamalı.

9. **Kelime-token hizalama (`prompt_compressor.py:2288-2335`, `utils.py:81-121`):**
   - `__merge_token_to_word()`, `__token_prob_to_word_prob(convert_mode="mean"|"first")` (`:2327-2333`).
   - `is_begin_of_new_word()` BERT `##` ve XLM-R `▁` öneklerini ayırt eder; bilinmeyen modelde `NotImplementedError` (`utils.py:100-101`) — sessiz yanlış hizalama yok.

## 3. Hasat Kimlikleri
- `R55-001`..`R55-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-095` (`context-condense-protocol`)
