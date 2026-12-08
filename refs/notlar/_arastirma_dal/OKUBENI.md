# Paralel Araştırma Protokolü (`evrim/arastirma`)

Bu klasör, 10 alt ajanın **aynı çalışma ağacında** çakışmadan araştırma yapması için ayrılmıştır.

## 1. Zorunlu Okuma

Her ajan önce şunları okur:

1. `refs/notlar/ARASTIRMA_YONERGESI.md` (6 kırmızı çizgi + zorunlu şablonlar)
2. `refs/notlar/PROGRESS.md` (tamamlananlar — asla tekrar taranmaz)
3. `refs/notlar/YENI_ENVANTER.md` (R ID, lisans, mikro-kademe)
4. Kendi grubunun görev listesi (aşağıda)

## 2. Yazma Çakışması Kuralı

Aynı dosyaya iki ajan yazmayacak. **Paylaşılan 3 dosya asla doğrudan düzenlenmez:**

- `refs/notlar/HASAT.jsonl`
- `refs/notlar/BECERI_ADAYLARI.md`
- `refs/notlar/PROGRESS.md`

Bunun yerine her ajan yalnız kendi klasörüne yazar:

```
refs/notlar/_arastirma_dal/gNN/
  hasat/R<NN>.jsonl          # depo başına ayrı dosya, tek satır geçerli JSON
  beceri_adaylari.md         # varsa tablo satırları
  progress.md                # depo durum satırları
  ozet.md                    # grup bitince kısa özet
```

Depo inceleme notları ise doğrudan `refs/notlar/<depo-klasor-adi>.md` yoluna yazılır; her depo yalnız **tek** ajana atandığı için burada çakışma yoktur. Dosya zaten varsa **yazma, dur ve bildir**.

## 3. Git Kuralı

- Ajanlar **hiçbir git komutu çalıştırmaz**: `git add`, `git commit`, `git checkout`, `git switch`, `git stash`, `git reset` yasak.
- Dal zaten `evrim/arastirma`; ana `main` dalına hiçbir şekilde dokunulmaz.
- Commit ve birleştirme işini ana ajan yapar.

## 4. Kod ve Ağ Kuralı

- `core/`, `bin/`, `tests/`, `skills/`, `yetenekler/` içine **yazma**.
- Depo içinde kod çalıştırma, `npm install`, `pip install`, `cargo build`, ağ isteği yok.
- Yalnız dosya okuma ve kendi JSON doğrulaması serbest.

## 5. Beceri Adayı Numarası

Ortak `BA-0XX` numaraları çakışmasın diye her gruba ayrı blok verilmiştir:

| Grup | Ayrılmış BA aralığı |
|---|---|
| g01 | BA-035..BA-044 |
| g02 | BA-045..BA-054 |
| g03 | BA-055..BA-064 |
| g04 | BA-065..BA-074 |
| g05 | BA-075..BA-084 |
| g06 | BA-085..BA-094 |
| g07 | BA-095..BA-104 |
| g08 | BA-105..BA-114 |
| g09 | BA-115..BA-124 |
| g10 | BA-125..BA-134 |

Blok biterse yeni numara uydurma; `BA-XXX` yaz ve `ozet.md`'de bildir.

## 6. Kendi Kendini Doğrulama

Her depo bittikten sonra kendi `hasat/R<NN>.jsonl` dosyasını şu komutla kontrol et:

```powershell
node -e "const fs=require('fs');const f=process.argv[1];const raw=fs.readFileSync(f,'utf8');const lines=raw.split(/\r?\n/).filter(l=>l.trim());const req=['id','dedup_key','source','what','why','adapt','effort','license','risk'];let bad=0,miss=0;for(const [i,l] of lines.entries()){try{const o=JSON.parse(l);for(const k of req)if(!(k in o)){console.error('MISSING',k,i+1);bad++}const repo=o.source?.repo;const first=String(o.source?.file||'').split(';')[0].trim();if(repo&&first&&!fs.existsSync('refs/yenirefs/'+repo+'/'+first)){console.error('NO FILE',repo,first);miss++}}catch(e){console.error('BAD JSON',i+1,e.message);bad++}}console.log({file:f,total:lines.length,bad,miss});if(bad||miss)process.exit(1)" "refs/notlar/_arastirma_dal/gNN/hasat/R<NN>.jsonl"
```

`bad=0` ve `miss=0` görmeden depoyu bitmiş sayma.

## 7. Grup Görevleri

Ayrıntılı depo listesi ana ajanın görev isteminde verilir. Her ajan yalnız kendi listesindeki depoları tarar; listede olmayan depoya dokunmaz.
