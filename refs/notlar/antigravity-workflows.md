# R42 İnceleme Notu: `antigravity-workflows`

- **Kaynak:** `refs/yenirefs/antigravity-workflows` (66 dosya — 5 ESM JavaScript kaynağı, `workflows/` Markdown kataloğu, `registry.json`)
- **Lisans:** `Apache-2.0` (`LICENSE:1-47` — kısaltılmış Apache 2.0 metni; telif satırı yok) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Antigravity iş akışları için kayıt-defteri tabanlı katalog/kurulum CLI'si ve "stack-agnostic + soru-odaklı" iş akışı şablonu; `yetenekler/` için içerik biçimi referansı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `bin/cli.js` | 41 | `commander` ile `install/list/search/info` komutları, sürüm `package.json`'dan | **kullan (Apache-2.0)** |
| `src/commands/install.js` | 123 | Registry çekme, `.agent/workflows/` oluşturma, `--all`/`--category`, tekilleştirme, indirme | **kullan (Apache-2.0)** |
| `src/commands/list.js` | 55 | Kategoriye göre gruplama, kategori meta (`emoji`, `name`) ile biçimlendirme | **kullan (Apache-2.0)** |
| `src/commands/search.js` | 44 | Ad/açıklama/etiket üzerinde alt-dize araması | **desen** |
| `src/commands/info.js` | 37 | Tek iş akışının açıklama/kategori/etiket ve kurulum komutunu gösterme | **kullan (Apache-2.0)** |
| `workflows/registry.json` | 522 | `version` + `workflows{name: {category, description, tags}}` kataloğu | **kullan (Apache-2.0)** |
| `workflows/<kategori>/<ad>.md` | 51–59 (örnek) | `description:` frontmatter + Guardrails/Steps/Principles/Reference gövdesi | **desen** |
| `CONTRIBUTING.md` | 207 | 5 ilke, şablon, `// turbo` güvenlik kuralları, kalite kontrol listesi | **desen** |
| `package-lock.json`, `.github/` | — | Bağımlılık kilidi ve CI | **atla (bu inceleme için gerekli değil)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Kayıt-defteri tabanlı katalog ve kurulum (`src/commands/install.js:13-117`; `workflows/registry.json:1-46`):**
   - Registry uzak URL'den çekilir (`GITHUB_RAW_URL/.../registry.json`); `--all` tüm anahtarları, `--category` eşleşen kategorileri seçer (`:59-69`).
   - Seçim `[...new Set(workflows)]` ile tekilleştirilir (`:71-72`); hedef `.agent/workflows/<name>.md` (`:50-57,88`).
   - Var olan dosya uyarıyla **ezilir** (`:90-97`); iş akışı `workflows/<category>/<name>.md` yolundan indirilip yazılır (`:99-113`).
   - `registry.json` her iş akışı için `category`, `description`, `tags` taşır (ör. `:4-14`).
   - Neden değerli: Ofis'in beceri kataloğunda "tek indeks + içerik dosyaları" ayrımı; kurulum hedefi ve seçim bayrakları doğrudan uyarlanabilir. **Risk:** mevcut dosyayı sormadan ezmesi Ofis'te kabul edilemez; `force` bayrağı ve içerik hash'i eklenmeli.

2. **Stack-agnostic, soru-odaklı iş akışı şablonu (`CONTRIBUTING.md:5-18,31-83,154-177`; `workflows/development/new-feature.md:1-59`):**
   - Beş ilke: Stack-Agnostic, Question-Driven, Progressive Disclosure, Single Responsibility, Composable (`CONTRIBUTING.md:9-17`).
   - Şablon sırası: `--- description: [5-10 kelime] ---` → başlık → kısa giriş → `## Guardrails` → `## Steps` (1. Understand Context, 2. Analyze Project, 3. Implementation, 4. Verify) → `## Principles` → `## Reference` (`:35-83`).
   - "Don't hardcode tech" kuralı: `npm install react...` gibi somut stack yerine önce `package.json`/config dosyalarını algıla, belirsizse kullanıcıya sor (`:87-131`).
   - Kalite listesi: Guardrails, keşif fazı, stack algılama, hardcoded teknoloji yok, doğrulama adımları, registry kaydı, Antigravity'de test (`:154-165`).
   - Neden değerli: Ofis'in `yetenekler/` içerik standardı için "ne yapılacağını anlat, kopyala-yapıştır kod verme" kuralı; 4 farklı motorun aynı beceriyi farklı stack'lerde kullanmasına uygun.

3. **`// turbo` güvenli komut işaretleme sözleşmesi (`CONTRIBUTING.md:182-201`):**
   - `// turbo`, yalnız kullanıcı onayı gerektirmeyen, yıkıcı olmayan, hızlı ve girdi beklemeyen komutların üstüne konur (`:184-196`).
   - `rm`/silme, onay gerektiren veya global durumu değiştiren komutlarda **asla** kullanılmaz (`:198-201`).
   - Neden değerli: Ofis'in kanca/komut çalıştırma katmanında "otomatik çalıştırılabilir" ile "onay gerekir" ayrımı için basit, metin-içi ve taşınabilir bir işaretleme.

**Kalite/goğrulama notları (gerçek kod gözlemi):**
- `install.js:33-48` ağ hatasında yerel registry'ye düşme denemesi fiilen çalışmıyor: iç `catch` hemen `throw e` yapıyor, `fixedPath` kullanılmıyor. → yerel yedek **doğrulanamadı/etkin değil**.
- `package.json:10-12` test betiği `exit 1`; repoda otomatik test yok. Bu CLI'yi "test edilmiş" saymak için kanıt yok.
- `package.json:35-36` yazar `harikrishna8121999`, lisans `Apache-2.0`.

## 3. Hasat Kimlikleri
- `R42-001`..`R42-003` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-053` (`is-akisi-sablonu`)
