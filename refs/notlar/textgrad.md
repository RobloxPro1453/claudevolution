# R73 İnceleme Notu: `textgrad`

- **Kaynak:** `refs/yenirefs/textgrad` (108 dosya; `textgrad/` çekirdek + `evaluation/` + `examples/` + `tests/`)
- **Lisans:** `MIT` (`LICENSE:1-21`, `Copyright (c) 2024 Zou Group`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/evolve` içinde LLM çıktısına "metinsel gradyan" (eleştiri) alıp prompt/bileşen metnini etiketli çıktıdan sökerek güncelleyen, disk önbellekli ve tenacity-tekrarlı optimizer deseni; ayrıca deterministik test için sahte motor sözleşmesi.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `textgrad/variable.py` | 326 | Hesaplama grafiği düğümü `Variable`: `role_description`, `gradients` set'i, `predecessors`, `grad_fn`, `get_short_value()` | **kullan (MIT)** |
| `textgrad/optimizer/optimizer.py` | 279 | `TextualGradientDescent.step()` etiket sökme, `gradient_memory` son-N, `TextualGradientDescentwithMomentum` | **kullan (MIT)** |
| `textgrad/engine/base.py` | 43 | `CachedEngine`: `diskcache` + `sha256` yardımcısı + `__getstate__`'te cache'i çıkarma | **kullan (MIT)** |
| `textgrad/engine/openai.py` | 202 | `BaseOpenAIEngine`: `tenacity` 5 deneme, varsayılan `temperature=0`, `max_tokens=2000`, önbellek okuma/yazma | **kullan (MIT)** |
| `textgrad/loss.py` | 208 | `TextLoss`, `MultiFieldEvaluation`: rol açıklamalarından format alanları üretimi, zorunlu `set_backward_engine` | **kullan (MIT)** |
| `textgrad/autograd/{llm_ops,string_based_ops,algebra}.py` | 454 / 196 / 140 | `LLMCall`, `FormattedLLMCall`, toplama/azaltma geri-yayılımı | **desen** |
| `textgrad/engine/*.py` (anthropic/bedrock/gemini/groq/cohere/together/vllm) | 38–129 | Sağlayıcı adaptörleri; aynı `generate(content, system_prompt, **kwargs)` sözleşmesi | **desen (yalnız imza)** |
| `evaluation/*`, `examples/*` | 8–556 | LeetCode/MM/ScienceQA değerlendirme ve örnek not defterleri | **atla (ürün hattı dışı)** |
| `tests/test_basics.py` | 182 | `DummyEngine`, `IdempotentEngine` ile LLM'siz birim test | **test** |

*(Kural: Önemli tüm dizinler/dosyalar tabloda gerekçesiyle yer almalı; sessiz atlama yok.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Etiketli çıktıdan yeni değer sökme + eyleme dönük hata (`textgrad/optimizer/optimizer.py:168-194`):**
   - Exact: `def step(self)` içinde `new_value = new_text.split(self.new_variable_tags[0])[1].split(self.new_variable_tags[1])[0].strip()`
   - Varsayılan etiketler: `new_variable_tags = ["<IMPROVED_VARIABLE>", "</IMPROVED_VARIABLE>"]` (`:110-111`).
   - `IndexError` yakalanınca ham yanıtla birlikte "daha güçlü model veya bağlamı azalt" mesajı fırlatılır (`:183-185`).
   - Neden değerli: Serbest metin yerine sınırlı etiket sözleşmesi, modelin açıklama eklemesini güvenle ayıklar; hata mesajı operatöre ne yapacağını söyler. Ofis'in `core/evolve` çıktı ayrıştırıcısı aynı deseni kullanmalı.

2. **Gradyan hafızası ve momentum (`textgrad/optimizer/optimizer.py:89-123,136-144,196-279`):**
   - `gradient_memory: int = 0`; `self.gradient_memory_dict = defaultdict(list)`; `variable_grad_memory = self.gradient_memory_dict[variable][-self.gradient_memory:]` (`:136-144`).
   - Momentum: `self.momentum_storage = [[] for _ in range(len(parameters))]`; `if len(...) >= self.momentum_window: pop(0)` (`:216,260-264`).
   - Neden değerli: Önceki eleştirilerin yalnız son N tanesini tutmak, self-refine'ın sınırsız büyüyen prompt'una karşı somut bir çözümdür; `momentum_window=0` ise düz TGD'ye düşer (`:212-213`).

3. **Disk önbellekli motor + tenacity (`textgrad/engine/base.py:16-43`, `textgrad/engine/openai.py:46-99`):**
   - `self.cache = dc.Cache(cache_path)`; `_check_cache(prompt)` → `if prompt in self.cache: return self.cache[prompt]`; `_save_cache`.
   - `_hash_prompt` `sha256` döndürür ama önbellek anahtarı olarak **ham `system_prompt + prompt`** kullanılır (`openai.py:79-81,98`) — hash yardımcısı fiilen kullanılmıyor.
   - `@retry(wait=wait_random_exponential(min=1, max=5), stop=stop_after_attempt(5))` (`:46`).
   - Neden değerli: Aynı prompt'un tekrar tekrar faturalandırılmasını keser; ancak ham prompt anahtarı çok uzun dosya adları/anahtar şişmesi üretir. Ofis'te hash anahtarı + TTL kullanılmalı.

4. **Rol açıklamasından değerlendirme alanları (`textgrad/loss.py:54-111`):**
   - `MultiFieldEvaluation.__init__` `format_string_items = ["{{instruction}}"]`; her rol için `f"**{role_description}**: {{{role_description}}}"` (`:94-97`).
   - `forward()` önce `var.set_role_description(role_description)` yapar (`:106-107`).
   - `TextLoss`/`MultiFieldEvaluation`, motor yoksa `SingletonBackwardEngine().get_engine()` arar; ikisi de yoksa açıklayıcı `Exception` (`:35-40`, `:80-85`).
   - Neden değerli: Alan adlarını serbest metinden değil tek kaynaklı rol tanımından üretmek, şema kaymasını engeller.

5. **LLM'siz deterministik test motorları (`tests/test_basics.py:14-62`):**
   - `DummyEngine.generate()` → `"Hello World"`; `IdempotentEngine.generate(prompt, ...)` → `return prompt` (`:43-48`).
   - `test_variable_object_passing()` gerçek API çağrısı yapmadan optimizer'ın değer/gradyan davranışını doğrular (`:51-61`).
   - Neden değerli: `core/bench` için sıfır-token, tekrarlanabilir birim test deseni; ağ isteği olmadan regresyon yakalar.

## 3. Hasat Kimlikleri
- `R73-001`..`R73-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-116` (`textual-gradient-optimizer`)
