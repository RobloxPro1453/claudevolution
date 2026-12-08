# R59 İnceleme Notu: `basic-memory`

> **LİSANS UYARISI:** `AGPL-3.0-or-later` — bu depodan **kod kopyalanmaz/aktarılmaz**. Aşağıdaki tüm maddeler yalnız **kavramsal desen** olarak tarif edilmiştir; uyarlama adımları sıfırdan yazımı söyler.

- **Kaynak:** `refs/yenirefs/basic-memory` (1.967 dosya)
- **Lisans:** `AGPL-3.0-or-later` (`LICENSE:1-661`, GNU AGPL v3 metni) — **YALNIZ DESEN**
- **Akıllı Ofis Rolü:** `core/memory/notes` için **Markdown'ı tek doğruluk kaynağı** tutan desen: geçerlilik niteleyicisi (`@effective[...]`), bölümsel/token-bütçeli dilimleme (belge-mutlak satır koordinatlarıyla), tek yönlü not kilidi ve türetilmiş indeksin nihai-tutarlılık sözleşmesi.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/basic_memory/markdown/temporal_qualifier.py` | 354 | `@effective[..)` / `@kind:"..."` geçerlilik niteleyicisini gözlemden soyma; reddedilen niteleyiciyi içerikte bırakma | **desen (AGPL)** |
| `src/basic_memory/markdown/sections.py` | 713 | `parse_section_selector`, `parse_line_range`, `_token_budget_line_count`, `slice_note_content` | **desen (AGPL)** |
| `src/basic_memory/markdown/note_lock.py` | 101 | `locked: true` tek yönlü kilit; yalnız host'un doğruladığı insan açabilir | **desen (AGPL)** |
| `src/basic_memory/markdown/markdown_processor.py` | 194 | checksum korumalı yazma, gözlem/ilişki bölüm biçimi, atomik dosya yazımı | **desen (AGPL)** |
| `src/basic_memory/markdown/entity_parser.py` | 444 | markdown-it eklentileriyle gözlem/ilişki ayrıştırma, frontmatter normalizasyonu | **desen (AGPL)** |
| `src/basic_memory/okf/{render,validation}.py` | 226-416 | OKF dışa aktarım/doğrulama | **atla (kapsam dışı)** |
| `src/basic_memory/index/**` | 43-1012 | SQLite indeks, dosya izleyici, wiki projeksiyonu | **atla (altyapı; AGPL)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Geçerlilik niteleyicisi dilbilgisi (`temporal_qualifier.py:1-64`, `:84-111`):**
   - Dört yazım biçimi: `[decision] @effective[2026-06-10,2026-07-27) ...` (aralık), `@effective:2026-07-27` (nokta), `@effective:"June 10, 2026"` (tırnaklı nokta), `@2026-07-27` (türsüz nokta).
   - Regex'ler: `_RANGE_QUALIFIER` (`:91`) `^` ankralı — e-posta/handle'ları dışarıda bırakır; `_QUOTED_POINT_QUALIFIER` (`:95`); `_KIND_POINT_QUALIFIER` (`:98`); `_BARE_POINT_QUALIFIER` (`:102`, yalnız rakamla başlayan token).
   - `DEFAULT_TIME_KIND = TimeKind.VALID` (`:84`); `_MIN_NUMERIC_POINT_WIDTH = 4` (`:107`) — "1" veya "3.5" liste işareti/sürüm sayısıdır, tarih değil.
   - Değişmez kural (`:47-50`): **yük okunamıyorsa token sıradan içerik olarak kalır, sessizce**; yalnız üç durum tanı üretir: bilinmeyen tür, kapatılmamış tırnak, reddedilen ama satırı rakamla süren nokta (`:52-59`).
   - Neden değerli: `ofis/` hafızasında "şu an geçerli / artık geçersiz" bilgisi **içeriğin yanında** taşınabilir; ayrıştırılamayan niteleyici veri kaybına yol açmaz, yalnız projeksiyon üretilmez (`:61-63`).

2. **Bölüm seçici ve satır aralığı dilbilgisi (`sections.py:238-292`, `:295-331`):**
   - `HEADING_PATH_SEPARATOR = "/"` (`:25`): `"Auth/Decisions"` yol biçimi; `"Heading[1]"` son segmentte **yinelenen başlık indeksi** (`:277-285`); `"## Auth"` gibi ATX öneki bir kez soyulur (`:235`, `:266`).
   - `parse_line_range`: `"N-M"`, `"N-"` (sona kadar), `"N"`; `start<1` veya `end<start` → `None` (`:314-331`).
   - `line_range_past_end`: boş belgede 1. satır okunabilir, son satırdan sonrası hata (`:303-311`).

3. **Token bütçeli dilimleme, kesme tercihi sırası (`sections.py:578-626`, `:629-648`):**
   - `_CHARS_PER_TOKEN = 4` (tokenizer bağımlılığı yok, `:224`); bütçe karakter üzerinden.
   - Kesme sırası: **bölüm sınırı** → **paragraf (boş satır) sınırı** → son tam satır; asla satır ortası kesilmez, ilk boş olmayan satır her zaman korunur (`:579-584`, `:604-626`).
   - Taşan tek satır bütün servis edilir (kesilecek sınır yok, `:584`).
   - `slice_note_content` koordinatları **belge-mutlak 1-tabanlı satır**; section+lines birlikte verilemez (`:645-648`).

4. **Açık kırpma işareti (`sections.py:228-230`):**
   - `TRUNCATION_MARKER_TEMPLATE = "… [truncated at max_tokens={max_tokens}; continue with lines={continue_line}-]"`.
   - Bütçe dışında tutulur ve **devam edilecek satırı** söyler — `ofis/` "count-only page injection" deseninin doğal tamamlayıcısı: model nereden devam edeceğini bilir.

5. **Tek yönlü not kilidi (`note_lock.py:14-59`):**
   - Kilit yalnız YAML boolean `true` ile açılır (`metadata.get("locked") is True`, `:59`); `"true"` string'i kilit saymaz.
   - Bozuk frontmatter kilit sayılmaz ama "API düzenlemesi bu kaçış deliğine ulaşamaz: kabul edilen önceki kilit kontrol edilir" (`:54-58`).
   - Yetki modeli (`:24-45`): `PersonInWebApp` (host'un doğruladığı insan) vs `AgentWriter` (herkes, kilit tek yönlü). Çekirdek insan/ajan ayıramaz; kararı **host** verir.
   - `is_unlock_only()` (`:62-101`): kilit açma yazımı **başka hiçbir şeyi değiştiremez**; beklenen farklar yalnız `locked` alanının düşmesi + sunucunun her yazımda eklediği `permalink`/`updated_by`.

6. **Kanıtlı (canonical) vs türetilmiş durum (`markdown_processor.py:92-97`, `:130-134`; `entity_parser.py:148-160`):**
   - Yazmadan önce `expected_checksum` ile okunan içerik doğrulanır; değişmişse `DirtyFileError` (`:92-97`) — kayıp güncelleme koruması.
   - Yazım `write_file_atomic` + yeni checksum döndürme (`:130-134`).
   - Frontmatter'da okunamayan tarih (`{{date}}` gibi) notu **indeksten düşürmez**: dosya zamanına düşer ve yoluyla uyarır (`:148-160`).
   - AGENTS.md sözleşmesi (kavramsal): markdown baytları kanonik; gözlem/ilişki satırları, arama indeksi ve materyalizasyon durumu **tasarım gereği nihai-tutarlı**; geçici gecikme hata değil, kalıcı yanlış durum hatadır.

7. **Gözlem/ilişki Markdown dilbilgisi (`markdown_processor.py:180-194`; `entity_parser.py:31`):**
   - Gözlem: `- [category] content #tag1 #tag2 (context)`; ilişki: `- relation_type [[target]] (context)`.
   - Ayrıştırma markdown-it eklentileriyle (`observation_plugin`, `relation_plugin`) yapılır — regex yığını yerine gerçek Markdown ağacı.

## 3. Hasat Kimlikleri
- `R59-001`..`R59-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-099` (`note-lock-and-validity-qualifier`)
- **Lisans notu:** tüm `adapt` alanları sıfırdan yazım ister; AGPL kodu kopyalanmaz.
