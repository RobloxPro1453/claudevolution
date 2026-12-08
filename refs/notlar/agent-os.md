# R45 İnceleme Notu: `agent-os`

- **Kaynak:** `refs/yenirefs/agent-os` (22 dosya — 3 Bash betiği + 5 komut Markdown'ı + profil/config)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2025 CasJam Media LLC (Builder Methods)) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `yetenekler/` için standart kataloğu deseni: profil devralma zinciri (`common-functions.sh`), `index.yml` tek satır özet üretimi (`project-install.sh`) ve senaryoya göre standart enjeksiyonu (`inject-standards.md`).

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `scripts/common-functions.sh` | 226 | Basit YAML okuma, `inherits_from` ile profil zinciri, döngü tespiti, dosya kopyalama | **kullan (MIT)** |
| `scripts/project-install.sh` | 477 | Profil zincirini projeye uygulama (temel önce, sonra ezme), `index.yml` bakımı, komut kurulumu | **kullan (MIT)** |
| `scripts/sync-to-profile.sh` | 528 | Proje standartlarını profile geri senkronize etme, dosya keşfi/seçimi | **kullan (MIT)** |
| `commands/agent-os/index-standards.md` | 124 | `index.yml` şeması, kök anahtar kuralı, yeni/silinmiş kayıt işleme | **desen** |
| `commands/agent-os/inject-standards.md` | 291 | 3 senaryo tespiti, otomatik öneri, referans vs içerik kopyalama, açık mod | **desen** |
| `commands/agent-os/discover-standards.md` | — | Kod tabanından standart çıkarma akışı | **okunmadı — bu tur kapsam dışı** |
| `config.yml` | 10 | `version: 3.0`, `default_profile`, isteğe bağlı profil devralma | **kullan (MIT)** |
| `profiles/default/global/tech-stack.md` | — | Varsayılan profil teknoloji yığını standardı | **atla (içerik örneği)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Profil devralma zinciri ve döngü tespiti (`scripts/common-functions.sh:87-178`):**
   - `get_profile_inherits_from()` `config.yml` içinden ilgili profilin `inherits_from` değerini `awk` ile çeker (`:87-115`); alan yoksa boş döner.
   - `get_profile_inheritance_chain()` zinciri `inherits_from` bağlarını izleyerek kurar; her adımda `visited` listesinde tekrar var mı diye bakar (`:130-151`), döngüde `CIRCULAR:<yol>` döndürür; profil dizini yoksa `NOTFOUND:<ad>` (`:153-157`).
   - Zincir başa eklenerek kurulur, böylece taban profil ilk sırada olur (`:166-171`).
   - Neden değerli: Ofis'in host/ekip profilleri birbirinden türeyebilir; döngü ve eksik profil hatalarını LLM'e sormadan yakalayan deterministik bir çözümleyici.

2. **Temel-önce, sonra-ez kurulum (`scripts/project-install.sh:112-158,204-276`):**
   - `load_configuration()` önce `default_profile`'ı okur, zinciri kurar, `CIRCULAR:`/`NOTFOUND:` öneklerini kullanıcıya anlaşılır hata olarak basar (`:112-158`).
   - `install_standards()` zinciri **tabandan istenen profile doğru** dolaşır ve her `.md` dosyasını aynı göreli yola kopyalar; sonraki profil öncekini ezer (`:220-250`). Kaynak dosya takibi `relative_path|profile_name` biçiminde geçici dosyada tutulur, aynı yol için eski satır silinip yenisi eklenir (`:240-243`).
   - `--commands-only` bayrağı standartlara dokunmadan yalnız komutları günceller (`:204-208,384-411`); mevcut standart klasörü varsa açık onay ister (`:164-189`).
   - Neden değerli: `yetenekler/` çok katmanlı olacaksa "genel → ekip → proje" ezme sırası ve geri alma güvenliği için doğrudan desen.

3. **`index.yml` tek satır özet üretimi ve bayat kayıt temizliği (`scripts/project-install.sh:278-382`; `commands/agent-os/index-standards.md:64-99`):**
   - `create_index()` her çalıştırmada indeksi sıfırdan üretir: önce kök `.md` dosyaları `root:` altında, sonra alt klasörler alfabetik (`:329-368`).
   - Eski indeksten `folder + filename` ile `description` aranır (`get_existing_description`, `:299-327`); varsa korunur, yoksa `Needs description - run /index-standards` yazılır ve `new_count` artar (`:335-341`).
   - Dosya sisteminde olmayan kayıtlar yeni indekse hiç yazılmaz → **otomatik bayat temizlik**; `index-standards.md` bunu "Removed N stale index entries" olarak tarif eder (`:55-62`).
   - `root` ayrılmış anahtardır; gerçek klasör adı olarak kullanılmaz (`index-standards.md:23,99`).
   - Neden değerli: Ofis'in beceri indeksinde "tek satır tetikleyici açıklama + kaynak dosya" eşlemesi; LLM'e tüm becerileri okutmadan seçim yapmayı sağlar.

4. **Senaryoya göre standart enjeksiyonu (`commands/agent-os/inject-standards.md:29-90,124-226,243-278`):**
   - Üç senaryo: `Conversation`, `Creating a Skill`, `Shaping/Planning`; belirsizse `AskUserQuestion` ile sorulur, varsayılmaz (`:33-57`).
   - Otomatik modda `index.yml` açıklamaları iş bağlamıyla eşleştirilir, tipik olarak 2–5 öneri sunulur (`:76-90`).
   - Skill/plan senaryosunda "References" ( `@agent-os/standards/...` yolu, güncel kalır) veya "Copy content" (kendi kendine yeterli, güncellenmez) seçimi istenir (`:124-173,177-226`).
   - Açık modda `api`, `api/response-format`, `root`, `root/naming` sözdizimi desteklenir; bulunamazsa mevcut alternatifler listelenir (`:243-278`).
   - Neden değerli: Ofis'in dinamik beceri yönlendirmesinde "her zaman tüm beceriyi yükle" yerine bağlama göre enjeksiyon; referans-kopya ayrımı bakım maliyetini düşürür.

**Doğrulanamayan iddia:** `YENI_ENVANTER.md`'deki "`index.yml` dosya başı tek satır özet & senaryo standart enjeksiyonu" doğrulandı; ancak "22 dosya" dışında ek iddia yok. `sync-to-profile.sh`'in 201–528 aralığı okunmadı → o kısımdaki davranışlar `doğrulanamadı`.

## 3. Hasat Kimlikleri
- `R45-001`..`R45-003` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-051` (`standart-enjeksiyonu`)
