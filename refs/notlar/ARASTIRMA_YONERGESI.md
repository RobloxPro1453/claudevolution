# Açık Kaynak Depo Araştırma Yönergesi (`refs/yenirefs/` — DeepSeek & Alt Ajanlar İçin)

> **Bu belgenin amacı:** `claudevolution` / **Akıllı Ofis (`ofis/`)** projesinde kalan açık kaynak depoları (`refs/yenirefs/`) **sıfır uydurma, doğru lisans, eksiksiz kanıt ve makine-okunur format** ile tarayıp kalıcı hasat veritabanına eklemektir.

---

## 1. Ne İnşa Ediyoruz? (Neyi Arıyorsun?)

**Akıllı Ofis (`ofis/`):** Tauri v2 (Rust) + React 19/TypeScript/Tailwind v4 + Node.js ESM (`core/`) tabanlı, **4 birincil motoru** (`Claude Code`, `Antigravity`, `Codex CLI`, `OpenCode`) paralel yöneten otonom masaüstü yazılım fabrikası.

Depoları okurken özellikle şu alanlarda **somut mekanizma, algoritma, sabit, eşik, zaman aşımı, şema, kanca, test veya beceri** ara:
1. **Kota, Hız Sınırı & Otomatik Devam:** 5s/7g pencere takibi, 429 vs kota ayrımı, otomatik `continue`/backoff, yanma hızı tahmini.
2. **Takılma Tespiti & Sert Bütçe:** Döngü/tekrar dedektörü, zaman aşımı, adım/token tavanı, bağlam sıkıştırma (`condenser`), erken çıkış engeli.
3. **Hafıza & Bağlam Hijyeni:** Bağlam şişirmeyen seçici geri getirme (TF-IDF, decay, çelişki tespiti, git-yerel hafıza, otomatik arşivleme).
4. **Paralel Worktree & Birleştirme Treni:** Çakışmasız izole `git worktree`, Windows uyumluluğu, otomatik birleştirme/bisect kuyruğu.
5. **Çoklu-Platform Adaptör, Kanca & `yetenekler/`:** Dinamik beceri indeksleme, doğrulama kapısı, kanca protokolleri.
6. **Öz-Evrim & Bench (Sıfır-Token Doğrulama):** Çok boyutlu Pareto kabulü, anti-hile testleri, istatistiksel bench ölçümü (`pass^k`, Wilson CI).
7. **0-Token-First:** LLM çağırmadan yerel betik/kodla çözülebilen her deterministik işlem.

---

## 2. Nereden Başlayacaksın? (Sıra ve Tekrar Yasağı)

1. Önce şu iki dosyayı oku:
   - `refs/notlar/PROGRESS.md` (hangi depolar `[x]` tamamlandı — **tamamlananları ASLA tekrar tarama!**)
   - `refs/notlar/YENI_ENVANTER.md` (kalan depoların kesin `R18`..`R90` ID'leri, lisansları ve `M01`–`M20` mikro-kademe sırası)
2. **Mikro-Kademe Disiplini:** Her turda **en fazla 1 mikro-kademe (3–4 depo)** tara, sonuçları diske yaz ve doğrula; 10 depoyu birden hafızada tutmaya çalışma.
3. `refs/yenirefs/{ILK-TARAMA-RAPORU.md,KAYNAKLAR.md,GEMINI_PROMPT.md}` gibi özet dosyalarındaki iddiaları **asla kopyalama** — her bulguyu ilgili deponun kendi kaynak kodundan doğrula.

---

## 3. 6 Kırmızı Çizgi (İhlal Edilemez Kurallar)

1. **SIFIR UYDURMA & YALNIZ README YASAĞI (Zero Fabrication):**
   - Açıp doğrudan okumadığın hiçbir dosya yolunu, satır aralığını, fonksiyon adını, sınıf adını veya sabiti **YAZMA**.
   - **Yalnız `README.md` okuyarak inceleme yazmak KESİNLİKLE YASAKTIR.** Her depoda en az 3 gerçek kaynak kod dosyasını (`.js`/`.ts`/`.py`/`.rs`/`.go` vb.) doğrudan açıp satır numarasıyla kanıtla; dev depolarda (`codex`, `opencode`, `deer-flow`, `opik`, `ruflo`) her turda **yalnız 1 depo** tara.
   - Bir bilgiyi kodda bulamadıysan veya emin değilsen açıkça `"doğrulanamadı"` yaz.
2. **LİSANS KİLİDİ (Her Depoda İlk Adım):**
   - İncelemeye her zaman deponun kök `LICENSE*` dosyasını okuyarak başla.
   - `MIT`, `Apache-2.0`, `MIT OR Apache-2.0`, `ISC` → **Kod + Desen alınabilir (atıfla)**.
   - `AGPL-3.0`, `GPL`, `MIT+Commons-Clause`, `NO_ROOT_LICENSE` (`basic-memory`, `claude-squad`, `claude-task-master`, `claude-code-hooks-mastery`, `skills`) → **YALNIZ DESEN** (asla "kodu kopyala/aktar" yazma; yalnız kavramsal mimari deseni tarif et!).
3. **SALT-OKUNUR TARAMA:**
   - Depoların içinde kod çalıştırma, `npm install` / `pip install` / `cargo build` yapma, ağ isteği atma.
   - `core/`, `bin/`, `tests/`, `skills/` gibi paket kodlarına **ASLA dokunma**; yalnız `refs/notlar/` içindeki 4 araştırma dosyasını güncelle.
4. **SINIRSIZ AMA NİTELİKLİ HASAT:**
   - "En fazla 3 madde yazayım" diye değerli mekanizmaları atma; işe yarayacak **her somut mekanizmayı** kaydet.
   - Ama sıradan boilerplate'i ("Express sunucusu var", "TypeScript kullanıyor") hasat diye şişirme.
5. **TEKİLLEŞTİRME (`dedup_key`):**
   - Yeni kayıt eklemeden önce `refs/notlar/HASAT.jsonl` içindeki mevcut `dedup_key` değerlerine göz at.
   - Önceki bir kayıtla aynı mekanizmayı güçlendiriyorsa **aynı `dedup_key`** kullan; yeni bir fikirse küçük harf `kebab-case` (`<konu>-<mekanizma>`) ver.
6. **GİZLİLİK:**
   - Çıktılarda kişisel kullanıcı yolu (`C:\Users\...`), e-posta veya gizli anahtar yazma; hep görece yol (`refs/yenirefs/<depo>/...`) kullan.

---

## 4. Zorunlu Çıktı Formatları (Her Depo Bitince Anında Diske Yaz)

Her bir depo bittiğinde **4 dosyayı** aşağıdaki kesin şablonlara göre güncelle:

### A. Depo İnceleme Notu: `refs/notlar/<depo-klasor-adi>.md`

```markdown
# R<NN> İnceleme Notu: `<depo-adi>`

- **Kaynak:** `refs/yenirefs/<depo-klasor-adi>` (<dosya-sayisi> dosya)
- **Lisans:** `<SPDX>` (`LICENSE:1-N`, <telif-satiri>) — **Kod + Desen (atıfla)** veya **YALNIZ DESEN**
- **Akıllı Ofis Rolü:** <Bu depo hangi modüle / soruna çözüm oluyor — 1–2 cümle>

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır / Sayı | İşlev | Durum (`kullan / desen / test / atla`) |
|---|---:|---|---|
| `src/...` | 240 | <kısa açıklama> | **kullan (MIT)** / **desen** / **atla (gerekçe)** |

*(Kural: Önemli tüm dizinler/dosyalar tabloda gerekçesiyle yer almalı; sessiz atlama yok.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **<Mekanizma Adı> (`<dosya>:<başlangıç>-<bitiş>`):**
   - Exact fonksiyon/sınıf adı: `fooBar()`
   - Exact sabitler/eşikler: `MAX_RETRIES = 5`, `TIMEOUT_MS = 30_000`
   - Nasıl çalışır ve `claudevolution` / `ofis/` için neden değerli?

## 3. Hasat Kimlikleri
- `R<NN>-001`..`R<NN>-00K` → `refs/notlar/HASAT.jsonl`
- Beceri adayları (varsa): `BA-0XX` (`<ad>`)
```

### B. Makine-Okunur Hasat Satırı: `refs/notlar/HASAT.jsonl` (Sona Ekle)

- **Her bulgu TEK SATIR geçerli JSON olmalıdır** (asla çok satırlı JSON veya boş satır ekleme!).
- `id` mutlaka `YENI_ENVANTER.md`'deki depo numarasıyla başlar (`R18-001`, `R18-002`...).
- **Zorunlu alanlar (birebir bu şema):**

```json
{"id":"R18-001","dedup_key":"kisa-kebab-case-anahtar","source":{"repo":"Claude-Code-Usage-Monitor","file":"src/yol/dosya.py","lines":"42-118"},"what":"Somut mekanizma, fonksiyon adi ve dogrulanmis sabit/esik ozeti","why":"claudevolution / Akilli Ofis'te hangi gercek acigi veya ihtiyaci kapatir","adapt":{"target":"core/fleet/quota-pool.js","platforms":["claude","antigravity","codex","opencode"],"steps":["1. somut uyarlama adimi","2. somut test adimi"]},"effort":"S","license":"MIT","risk":"dusuk"}
```

- `effort`: yalnız `"S"` (küçük), `"M"` (orta) veya `"L"` (büyük).
- `risk`: yalnız `"dusuk"`, `"orta"` veya `"yuksek"`.
- `source.lines`: mutlaka gerçek okunmuş satır aralığı (ör. `"14-88"` veya `"fileA.js:10-40; fileB.js:5-22"`).

### C. Beceri Adayları: `refs/notlar/BECERI_ADAYLARI.md` (Varsa Sona Ekle)

- Dosyanın sonundaki en yüksek `BA-0XX` numarasından 1 artırarak tek tablo satırı ekle:

```markdown
| BA-034 | `beceri-adi` (Kısa Türkçe Başlık) | Ne yapar (somut kural/akış) | Ne zaman tetiklenir | `<depo>` — `<dosya>:<satır>` | MIT |
```

### D. İlerleme Takibi: `refs/notlar/PROGRESS.md`

- Biten deponun satırını `- [ ]` → `- [x]` yap, hasat kimliklerini ve not dosyasını yaz, üstteki toplam depo/hasat/beceri sayılarını güncelle.

---

## 5. Zorunlu Bitiş Doğrulama Komutu (Her Tur Sonunda Çalıştır!)

Her mikro-kademe bittiğinde aşağıdaki komutu çalıştır; **`badJsonOrSchema: 0`, `dupIds: 0` ve `missingSourceFiles: 0`** görmeden turu bitirme (bu komut uydurma dosya yollarını anında yakalar):

```powershell
node -e "const fs=require('fs'), path=require('path'); const raw=fs.readFileSync('refs/notlar/HASAT.jsonl','utf8'); const lines=raw.split(/\r?\n/).filter(l=>l.trim().length>0); const req=['id','dedup_key','source','what','why','adapt','effort','license','risk']; const ids=new Set(); let bad=0, dup=0, miss=0; for(const [i,l] of lines.entries()){ try{ const o=JSON.parse(l); if(ids.has(o.id)) dup++; ids.add(o.id); for(const k of req){ if(!(k in o)){ console.error('MISSING KEY', k, 'line', i+1); bad++; } } const repo=o.source?.repo; if(repo && fs.existsSync(path.join('refs/yenirefs', repo))){ const firstFile=String(o.source.file||'').split(';')[0].trim(); if(firstFile && !fs.existsSync(path.join('refs/yenirefs', repo, firstFile))){ console.error('FAKE/MISSING FILE line', i+1, repo, firstFile); miss++; } } }catch(e){ console.error('BAD JSON line', i+1, e.message); bad++; } } console.log({ totalHasat: lines.length, badJsonOrSchema: bad, dupIds: dup, missingSourceFiles: miss }); if(bad>0||dup>0||miss>0) process.exit(1);"
```

---

## 6. DeepSeek İçin Hazır Başlatma İstemi (Kopyala-Yapıştır)

DeepSeek oturumu açtığında doğrudan şu mesajı yapıştırabilirsin:

```text
refs/notlar/ARASTIRMA_YONERGESI.md, refs/notlar/PROGRESS.md ve refs/notlar/YENI_ENVANTER.md dosyalarını oku.
Yönergedeki 6 kırmızı çizgiye (sıfır uydurma, lisans kilidi, salt-okunur tarama, exact file:line kanıtı, tek satır geçerli JSON şeması) birebir uyarak PROGRESS.md'deki sıradaki ilk tamamlanmamış mikro-kademeyi (en fazla 3-4 depo) incele.
Her depo bitince refs/notlar/<depo>.md dosyasını yaz, refs/notlar/HASAT.jsonl, refs/notlar/BECERI_ADAYLARI.md ve refs/notlar/PROGRESS.md dosyalarını güncelle.
Tur sonunda yönergedeki 5. Bölüm Node doğrulama komutunu çalıştırıp badJsonOrSchema=0 ve dupIds=0 olduğunu kanıtla, sonra bana kısa Türkçe özet ver ve sonraki mikro-kademe için onay bekle.
```
