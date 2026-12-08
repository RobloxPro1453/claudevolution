# R32 İnceleme Notu: `aider`

- **Kaynak:** `refs/yenirefs/aider` (676 dosya — Python 3.10–3.14, `aider-chat`)
- **Lisans:** `Apache-2.0` (`LICENSE.txt:1-202`, gövdede gerçek telif sahibi yok; `:190` yalnız `Copyright [yyyy] [name of copyright owner]` şablonu) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Büyük depolarda "hangi dosya bağlama girmeli?" sorusu için PageRank tabanlı repo haritası (`repomap.py`), istem önbelleği kırılım noktaları (`chat_chunks.py`) ve bağlam taşınca özyinelemeli sohbet özeti (`history.py`) referansı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `aider/repomap.py` | 867 | Tree-sitter etiket grafiği + kişiselleştirilmiş PageRank + token hedefli ikili arama | **kullan (Apache-2.0)** |
| `aider/coders/chat_chunks.py` | 64 | 8 parçalı istem düzeni ve 3 önbellek kırılım noktası | **kullan (Apache-2.0)** |
| `aider/history.py` | 143 | Kuyruk/baş bölmeli özyinelemeli sohbet özetleyici (`ChatSummary`) | **kullan (Apache-2.0)** |
| `aider/linter.py` | 304 | Tree-sitter sözdizimi hatası + flake8 ölümcül seçim + derleme denemesi, satır bağlamı | **kullan (Apache-2.0)** |
| `aider/repo.py` | 22.954 B | Git deposu tarama/commit yardımcıları | **okunmadı — bu tur kapsam dışı** |
| `aider/coders/base_coder.py` | — | Ana kodlayıcı döngüsü (parça birleştirme çağrıları) | **okunmadı — bu tur kapsam dışı** |
| `benchmark/`, `tests/`, `scripts/` | — | Ölçüm ve test altyapısı | **atla (bu inceleme için gerekli değil)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Kişiselleştirilmiş PageRank repo haritası (`aider/repomap.py:42-101,365-529`):**
   - Varsayılanlar: `map_tokens=1024`, `map_mul_no_files=8`, `refresh="auto"`, `cache_threshold=0.95` (`:49-68`).
   - `get_ranked_tags()`: `personalize = 100 / len(fnames)` (`:381-383`); sohbet dosyası `+personalize`, bahsedilen dosya `max(current, personalize)`, yol bileşeni eşleşmesi bir kez `+personalize` (`:422-445`).
   - Kenar ağırlığı çarpanları: bahsedilen tanımlayıcı `*10`, snake/kebab/camel ve uzunluk ≥8 `*10`, `_` ile başlayan `*0.1`, 5'ten fazla tanımlayıcı `*0.1`, sohbet dosyasından gelen referans `*50`; `num_refs = sqrt(num_refs)` (`:487-514`).
   - Ağırlıksız tanım için `weight=0.1` öz-kenar eklenir (`:472-479`). PageRank kişiselleştirme ve `dangling` aynı sözlükten verilir (`:519-525`); `ZeroDivisionError`'da kişiselleştirmesiz yeniden denenir (`:526-529`).
   - Neden değerli: Ofis'in "seçici geri getirme" katmanı için LLM'siz, deterministik dosya önceliklendirme; sohbet bağlamına göre ağırlık verme doğrudan uyarlanabilir.

2. **Token hedefli ikili arama ve önbellek (`repomap.py:576-706,89-101`):**
   - `get_ranked_tags_map()` önbellek anahtarı = sıralı sohbet/other dosyaları + `max_map_tokens`; `refresh="auto"` ise bahsedilen dosya/identifier da anahtara girer (`:585-597`). `auto` modda önbellek yalnız üretim `>1.0 sn` sürdüyse kullanılır (`:608-609`).
   - İkili arama: `middle = min(int(max_map_tokens // 25), num_tags)`, `ok_err = 0.15`; token hedefe %15 yaklaşınca erken durur, hedefi aşmayan en büyük ağaç saklanır (`:666-706`).
   - `token_count()` 200 karakterden büyük metinde her ~100 satırdan bir örnek alıp ölçeğe vurur (`:89-101`) — tam tokenizasyondan kaçınan hızlı tahmin.
   - Neden değerli: Repo haritasını sabit boyuta sığdırmak için modele sormadan, yerel ve hızlı bir boyutlandırma; Ofis'in `0-Token-First` ilkesine uygun.

3. **3 önbellek kırılım noktalı istem düzeni (`aider/coders/chat_chunks.py:5-64`):**
   - `ChatChunks` alanları ve `all_messages()` sırası: `system + examples + readonly_files + repo + done + chat_files + cur + reminder` (`:5-26`).
   - `add_cache_control_headers()`: `examples` varsa oraya, yoksa `system`'e; `repo` varsa `readonly_files`+repomap birlikte, yoksa yalnız `readonly_files`; son olarak `chat_files` (`:28-41`). Her işaret son mesajın içeriğine `{"type":"ephemeral"}` olarak eklenir (`:43-55`).
   - `cacheable_messages()` sondan geriye ilk `cache_control` işaretine kadar olan öneki döndürür (`:57-64`).
   - Neden değerli: Değişen/az değişen bağlamı ayrı önbellek segmentlerine bölmek, Ofis'in çok adımlı oturumlarında maliyeti düşürür; segment sırası doğrudan kopyalanabilir bir desen.

4. **Özyinelemeli sohbet özeti (`aider/history.py:7-123`):**
   - `ChatSummary(max_tokens=1024)`; `too_big()` toplamı eşikle karşılaştırır (`:7-25`).
   - `summarize_real()`: kuyruktan geriye `half_max_tokens = max_tokens // 2` kadar mesajı korur (`:46-57`), baş kısmı `model_max_input_tokens - 512` bütçesiyle toplar (`:72-84`), `summarize_all()` ile özetler (`:87`).
   - Özet+kuyruk hâlâ sığmıyorsa `depth + 1` ile özyinelemeli sıkıştırır; `depth > 3` veya mesaj ≤ `min_split = 4` ise hepsini özetler (`:42-96`).
   - `summarize_all()` yalnız USER/ASSISTANT içeriğini `# ROLE` başlıklarıyla birleştirir; birden çok model sırayla denenir (`:98-123`).
   - Neden değerli: Sohbet geçmişini sabit token bütçesine indiren, LLM'e en az iki çağrı yapan ölçülü bir `condenser` deseni; Ofis'in bağlam hijyeni katmanına uyarlanabilir.

5. **Kanıta dayalı lint ve satır bağlamı (`aider/linter.py:82-168,177-269`):**
   - `lint()` önce özel komut, yoksa dil linter'ı, yoksa `basic_lint` kullanır; sonuç `# Fix any errors below, if possible.` başlığı ve `tree_context()` ile satır işaretli bağlama çevrilir (`:82-116`).
   - Python için üç kaynak birleştirilir: tree-sitter `basic_lint`, `compile()` denemesi, flake8 (`:118-134`). Flake8 yalnız ölümcül kodları seçer: `E9,F821,F823,F831,F406,F407,F701,F702,F704,F706` (`:137-146`).
   - `traverse_tree()` `ERROR` düğümü veya `is_missing` olan satırları toplar (`:260-269`); `tree_context()` `loi_pad=3`, `mark_lois=True` ile `█` işaretli bağlam üretir (`:234-256`).
   - Neden değerli: Ofis'in "doğrulama kapısı" için LLM'siz sözdizimi kapısı; hata satırlarını modele kısa bağlamla besleyen çıktı biçimi.

**Doğrulanamayan iddia:** `YENI_ENVANTER.md`'deki "`chat_chunks.py` (3 önbellek kırılımı)" ifadesi doğrulandı; ancak "`linter.py`" dışındaki iddialar bu turda okunmadı. Ek doğrulanamayan nokta yok.

## 3. Hasat Kimlikleri
- `R32-001`..`R32-004` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-054` (`sayfa-sirali-depo-haritasi`)
