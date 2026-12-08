# R47 İnceleme Notu: `Voyager`

- **Kaynak:** `refs/yenirefs/Voyager` (456 dosya — Python ajanlar + `skill_library/` örnek becerileri)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2023 MineDojo Team) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `yetenekler/` için anlamsal beceri kütüphanesi (`SkillManager`, `retrieval_top_k=5`), LLM hakemli doğrulama (`CriticAgent`) ve aşamalı gözlem ısınması (`CurriculumAgent`) referansı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `voyager/agents/skill.py` | 127 | `SkillManager`: Chroma vektör deposu, top-k geri getirme, beceri ekleme/yeniden yazma, kütüphane senkron assert'i | **kullan (MIT)** |
| `voyager/agents/critic.py` | 138 | `CriticAgent`: gözlem özeti, LLM JSON yanıtı + 5 deneme, manuel onay döngüsü | **kullan (MIT)** |
| `voyager/agents/curriculum.py` | 498 | Otomatik müfredat, 14 gözlem anahtarı, ısınma eşikleri, QA önbelleği | **kullan (MIT)** |
| `voyager/agents/action.py` | 280 | Eylem ajanı, sandık belleği, modele göre temel araç yüzeyi | **kullan (MIT)** |
| `voyager/voyager.py` | 411 | Öğrenme döngüsü, görev başına 4 deneme, zorluk kademesi, başarıda beceri ekleme | **kullan (MIT)** |
| `voyager/env/`, `voyager/control_primitives/` | — | Minecraft köprüsü ve kontrol ilkelleri | **okunmadı — bu tur kapsam dışı** |
| `skill_library/` | — | Trial bazlı üretilmiş `.js` beceri örnekleri | **atla (veri örneği)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Anlamsal beceri geri getirme ve kütüphane tutarlılığı (`voyager/agents/skill.py:13-50,114-127`):**
   - `retrieval_top_k=5` (`:18`); `retrieve_skills(query)` `k = min(vectordb.count(), retrieval_top_k)` yapar, sıfırsa boş liste döner, `similarity_search_with_score(query, k=k)` ile getirir (`:114-127`).
   - Kurulumda `Chroma(collection_name="skill_vectordb", persist_directory=.../vectordb)` açılır ve `vectordb.count() == len(skills)` assert edilir; uyuşmazsa "resume=False ile mi başlattınız?" yönlendirmesi verilir (`:40-50`).
   - `programs` özelliği tüm beceri kodlarını + kontrol ilkellerini tek istem gövdesinde birleştirir (`:52-59`).
   - Neden değerli: Ofis'in `yetenekler/` kataloğunda "tüm becerileri yükle" yerine sorguya göre 5 beceri getirme; vektör deposu ile JSON kataloğunun sayı eşitliği basit ama etkili bir bozulma denetimidir.

2. **Beceri ekleme ve dosya düzeyinde sürümleme (`skill.py:61-100`):**
   - "Deposit useless items..." görevleri yeniden kullanılmayacağı için atlanır (`:62-64`).
   - Aynı `program_name` varsa vektör deposundan `delete(ids=[program_name])` ile silinir; kod dosyası için `V2, V3...` boş olan ilk sürüm adı bulunur (`:71-79`).
   - Yeni açıklama `generate_skill_description()` ile LLM'den alınır ve `async function <ad>(bot) { // açıklama }` biçimine sarılır (`:102-112`).
   - `skills` sözlüğü **aynı `program_name`** altında güncellenir; yalnız diske yazılan kod dosyası `dumped_program_name` (V sonekli) olur (`:79-99`). Ardından `vectordb.count() == len(skills)` yeniden assert edilir.
   - Neden değerli: "Aynı beceri yeniden üretildiğinde eskiyi iz bırakmadan değiştir" deseni; ancak dikkat: geri getirme anahtarı sürümsüz, sürüm yalnız dosya adında. Ofis'te gerçek sürüm geçmişi isteniyorsa anahtarın da sürümlenmesi gerekir (kod bunu yapmıyor).

3. **LLM hakemli doğrulama + JSON onarım döngüsü (`voyager/agents/critic.py:23-138`):**
   - `render_human_message()` son olayın `observe` olduğunu assert eder; herhangi bir `onError` varsa `None` döner (`:28,39-42`). Gözlem; biyom, zaman, yakın bloklar, can/açlık, konum, ekipman, envanter (`x/36`) ve sandık bilgisini içerir (`:44-77`).
   - `ai_check_task_success()` LLM yanıtını `fix_and_parse_json` ile ayrıştırır, `success` alanının bool olduğunu doğrular, `critique` yoksa boş ekler; ayrıştırma hatasında `max_retries` bir azaltılarak özyinelemeli dener (`:91-114`).
   - `check_task_success()` `mode="manual"` ise insan onay döngüsü (`success? y/n`, `critique`, `confirm?`) çalıştırır (`:79-89,131-136`).
   - Neden değerli: Ofis'in "done" kapısında hem otomatik hem insan-yalnız mod; LLM'in bozuk JSON'unu sessizce kabul etmek yerine sınırlı onarım turu.

4. **Aşamalı gözlem ısınması (`voyager/agents/curriculum.py:72-132,139-220`):**
   - `default_warmup`: `context 15`, `biome 10`, `time 15`, `other_blocks 10`, `nearby_entities 5`, `health 15`, `hunger 15`, `optional_inventory_items 7`; `position/equipment/inventory/chests` 0 (`:92-109`).
   - Gözlem anahtarları listesi 14 alan (`:111-128`); `progress = len(completed_tasks)` (`:130-132`).
   - `progress < warm_up["optional_inventory_items"]` iken envanter yalnız `core_inventory_items` regex'iyle süzülür (`:183-189`); ilerledikçe tüm envanter gösterilir.
   - `progress >= warm_up["context"]` olunca QA döngüsü devreye girer (`:214-220`). Biyom, yakında toprak/kütük/çim/kum/kar yoksa `"underground"` olarak yeniden etiketlenir (`:154-162`).
   - Neden değerli: Bağlamı baştan doldurmak yerine ajan ilerledikçe daha fazla gözlem açmak; Ofis'in "bağlam şişirmeyen seçici geri getirme" hedefine somut eşik tablosu.

5. **Modele göre araç yüzeyi ve kalıcı sandık belleği (`voyager/agents/action.py:40-100`):**
   - `chest_memory` konum → içerik sözlüğü olarak tutulur; `"Invalid"` gelen sandık silinir, yeni ve geçerli olan eklenir; her güncellemede JSON'a yazılır (`:40-54`). `render_chest_observation()` boş/`Unknown`/dolu durumlarını ayrı biçimde gösterir (`:56-73`).
   - `base_skills = [exploreUntil, mineBlock, craftItem, placeItem, smeltItem, killMob]`; model `gpt-3.5-turbo` değilse `useChest` ve `mineflayer` eklenir (`:78-90`).
   - Neden değerli: Aynı sistem isteminde model kapasitesine göre araç yüzeyini büyütmek; Ofis'in 4 motor arasında yetenek eşlemesine küçük bir örnek.

6. **Zorluk kademesi ve görev bütçesi (`voyager/voyager.py:18-51,165-183,203-285,295-368`):**
   - Varsayılanlar: `max_iterations=160`, `action_agent_task_max_retries=4`, `skill_manager_retrieval_top_k=5` (`:26,30,46`).
   - Her `reset()` sonrası zorluk: tamamlanan görev `>15` ise `"easy"`, değilse `"peaceful"` (`:176-178`).
   - `step()` başarıyı `CriticAgent` ile `max_retries=5` doğrular; başarısızsa ve `reset_placed_if_failed` ise yerleştirilen blokları geri alır (`:221-244`); görev `action_agent_task_max_retries` veya başarı ile biter (`:266-269`).
   - `learn()` döngüsü `recorder.iteration > max_iterations` olunca durur; `info["success"]` ise `skill_manager.add_new_skill(info)` çağırır (`:315-318,353-354`).
   - Neden değerli: Görev başına deneme tavanı + küresel iterasyon tavanı + başarıda beceri damıtma; Ofis'in sert bütçe ve öz-evrim döngüsüne doğrudan desen.

**Doğrulanamayan iddia:** `YENI_ENVANTER.md`'deki "sürümlü yeniden üretim" ifadesi **kısmen** doğrulandı: dosya adı `V{i}` ile sürümlenir, ancak `skills`/vektör anahtarı sürümsüzdür (bkz. madde 2). "`retrieval_top_k=5`" birebir doğrulandı (`skill.py:18`, `voyager.py:46`).

## 3. Hasat Kimlikleri
- `R47-001`..`R47-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-048` (`beceri-kutuphanesi`)
