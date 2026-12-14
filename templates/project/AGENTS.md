# Yapay zekâ ajanları için rehber

{{project}}: <tek cümle: bu proje nedir, kim için>. Başlamadan önce [{{docsVision}}]({{docsVision}}) dosyasını okuyun. Sahibi Türkçe konuşur; teknik bilmeyebilir, sade anlatın.

## Oturumun ilk işi

- Somut kod işinde `cv kip` veya `cv intent` kaynaklarını kullan. Aynı görev için seçim yoksa `cv select "<istek>"` çalıştır. İlgili beceri ve araştırma notundan yöntemi uygula. Teslimde değişikliği ve kanıtı veya eleme nedenini kısaca belirt.
- Seçim kayıtlıysa işin sonucunu etkileyen kararı commit öncesi `cv select "<istek>" --used <kaynak> --file <dosya> --evidence "<gözlem>"` veya `--reject <kaynak> --reason "<neden>"` ile kaydet. Önce ana akışı çalıştır. Süre yoksa sınır koyma. “Bi saatte yapsan iyi olur” esnek hedeftir, aşınca devam et. Yalnız açıkça kesin sınır verilirse ilk istekten sayıp süresinde dur.
- Kayıtlı isteği denetlerken `cv check --task "<istek>"` kullan. Arayüz varsa geniş ve dar ekran görüntülerini referansla karşılaştır, ana akışı dene ve teslimde çalıştırılacak dosyanın yolunu ver.

- `.evrim/config.json` > `kurulum` `"bekliyor"` ise `cv-init` becerisini uygula; önce isteği oku (§0b): **somut işse hemen yap** (çalışan ilk dilim, maket yok), belirsizse ya da selamsa sessiz tarama, başmimar sohbeti, `finalForm` sözleşmesi, sonunda kendi platformunun gerçek başlatma yolunu söyle (**Antigravity**'de `"başla"`, `/goal` veya `/schedule` — `/loop` yoktur; **Claude Code**'da `/loop başla`; **Codex**'te `"başla"`).
- Kurulum tamamsa: selama `durum` becerisiyle kısa durum ve bulunulan platforma uygun otonom başlatma yolu. `"başla"`, `"otonom başla"`, Antigravity'de `/goal` / `/schedule` / `.agent/workflows/loop.md` veya Claude Code'da `/loop başla` = `otonom` becerisiyle çevrim; `finalForm` tamamlanınca `KARAR: BITTI` döngüyü durdurur.

## claudevolution

Bu proje **claudevolution** düzeniyle çalışır (`Claude`, `Codex`, `Antigravity` uyumlu). Sistemin tamamı paketin README'sindedir: paketin yeri `.evrim/local.json` > `packageHome` (`<packageHome>/README.md`). Kısaca:

- `cv` = `.evrim\cv.cmd` (Windows) ya da `.evrim/cv`. Ayarlar `.evrim/config.json` (`licensePolicy`, `finalForm`, `delegate`, `autonomy`), otonom hafıza `.evrim/otonom/` (`KARARNAMELER.md` dahil).
- Beceriler (`.claude/skills/`, `.codex/skills/`, `.agent/skills/`): `durum` ("neredeyiz"), `calis` ("çalış": bir tur iş), `otonom` (gözetimsiz tek çevrim; `TEMPO`, `OFIS_MUHAKEMESI`, `KARAR: BITTI`), `damit` ("damıt"), `cv-init` (kurulum, VISION). Zor kararlar ve maliyet tartımı için `cv council` (Meclis) kullanılabilir.
- **Kota bekçisi (her zaman açık):** Claude Code'da `cv guard` kancası her iş aracında kotaya bakar. `KOTA_TEMPO` / `KOTA_FRENI` notlarına uy; yeni işi engellediğinde commit et ve uyu.
- **Ders ve kararname kuralı, her oturumda (döngü dışında da):** tekrar eden ya da pahalıya patlayan bir şey öğrendiğin an tek satır yaz. Yalnız bu projeye özgüyse `cv lesson "<ders>"` (`.evrim/otonom/DERSLER.md`); projeye özgü kalıcı yöntem/mimari kuralı için `.evrim/otonom/KARARNAMELER.md`. Proje adı çıkınca da doğruysa `cv lesson "<genelleştirilmiş ders>" --evrensel`: ders hemen bütün projelere gider (geliştirici makinesinde pakete: ölçülür, GitHub'a push edilir; diğer makinelerde bu makinenin evrensel katmanına, `~/.claudevrim/evrensel/`); damıtmayı bekleme. Bu projenin gördüğü evrensel dersler (paket + bu makine, birleşik): `.evrim/evrensel.md`. Ciddi hata kalıbı: `--hata`. Sahibinin kalıcı beyanıysa ayrıca aynı turda `cv statement add "<beyan>"` ile deftere yazın; defter özeti açılışta KARARLAR olarak gelir.
- **Push:** bu projenin deposunda yok (sahibi istemedikçe). Paketin push'unu yalnız `cv lesson --evrensel` ve `cv evolve` yapar. Paket yeni sürüm aldıysa: `claudevrim guncelle` (ya da `cv update --apply`).

## Nereye bakmalı

| Soru | Belge |
|---|---|
| Ne isteniyor, hangi kararlar alındı? | `{{docsVision}}` |
| Sistem nasıl işliyor? | `{{docsArchitecture}}` |
| Derleme, test, özellik ekleme? | `{{docsDevelopment}}` |
| Denenerek öğrenilmiş bilgiler, tuzaklar? | `{{docsKnowledge}}` |
| En son ne yapıldı? | `{{docsProgress}}` (yalnız en üstteki kayıt) |
| Sırada ne var? | `{{docsRoadmap}}` (yalnız açık maddeler) |
| Bilinen hata, elle denenecekler? | `{{docsCheckup}}` |
| Kendi başına sürekli çalışma? | `{{docsWorker}}`; gözetimsiz döngü: `otonom` becerisi |
| Kod işini ucuz modele nasıl veririm? | `calis` becerisi; ajan kuralları ve tarifler `{{tasksDir}}/` |
| Gözetimsiz döngünün hafızası, kararnameler, sahibinin notları? | `.evrim/otonom/` (DERSLER, GUNLUK, HATALAR, KARARNAMELER, OZET, SORULAR, NOTLAR) |

Belgeleri baştan sona okumayın: tablodaki "yalnız" notlarına uyun, gerisini `grep` ile arayın.

## Kesin kurallar

<!-- Bu projeye özgü, pazarlıksız kurallar. Her kural tek cümle ve denetlenebilir olsun. Örnekler:
     "Üretilmiş dosya `build/generated/*` elle düzenlenmez."  "Sunucu bağımlılığı eklenmez." -->

1. Veri kaybı en ağır hata türüdür: kaydetme, silme ve taşıma akışları test edilmeden değiştirilmez.
2. `.evrim/config.json` > `forbiddenWrite` içindeki yollara ucuz model yazamaz; bu listeyi yalnız sahibi daraltır.
3. Anahtar, parola, kişisel bilgi hiçbir dosyaya, loga ya da commit'e yazılmaz; anahtarlar yalnız ortam değişkeninden okunur.
4. <projeye özgü kural>
5. <projeye özgü kural>

## Her değişiklikten sonra

```
{{build}}
```

```
{{test}}
```

- Yeni davranış için test ekleyin; her zaman doğru dönen kontrol test değildir.
- Testin geçmesi gerçek kullanımı kanıtlamaz: sahibinin göreceği akışı bir kez gerçekten deneyin.
- Raporladığınız her sayıyı (test sayısı, satır, maliyet) bir komutun çıktısından alın; ezberden sayı yazmayın.

## İş bölümü

Claude düşünür, planlar, denetler ve belgeler; kod emeği ucuz modele gider (`calis` becerisi: turda 8-30 kısa tarif, paralel şeritler, gözden geçir, birleştir). **Claude'da kalır:** veri kaybı riski olan akışlar, ne yapılacağı belli olmayan işler, tarifi kodundan uzun sürecek küçük düzeltmeler, <projeye özgü kritik alanlar>. Ucuz model isen kuralların `{{tasksRules}}`.

## Projeyi ilerletme

Sahibi her adımı tarif etmek istemiyor; hedef `{{docsVision}}` içindedir, kararı siz verin.

- Belirli bir görev verildiyse önce onu yapın. "Çalış", "devam et" gibi genel sözde `{{docsWorker}}` uygulanır.
- İşler `{{baseBranch}}` dalına commit edilir. Uzak depo eklenmez, push yapılmaz (sahibi açıkça istemedikçe).
- Yanından geçtiğiniz küçük hatayı düzeltin; büyükse `{{docsCheckup}}`'ye yazıp göreve devam edin.
- Yol haritasının sırası kanıta göre değişebilir; nedenini kayda yazın.

## Proje hafızası

Amaç: gelen her ajan öncekinin kaldığı yerden devam etsin. Her değişiklik her belgeye yazılmaz.

| Olay | Yazılacak yer |
|---|---|
| Küçük düzeltme (yazım, renk, tek satır) | Yalnız commit mesajı |
| Kullanıcının göreceği özellik ya da hata düzeltmesi | `{{docsChangelog}}`; yol haritası maddesi bittiyse işaretleyin |
| Oturumda anlamlı iş bitti | `{{docsProgress}}` en üste tek kayıt (≤5 satır) |
| Koddan görülemeyen tuzak, denenip bırakılan yol | `{{docsKnowledge}}` |
| Düzeltilmeden bildirilen ya da elle denenecek hata | `{{docsCheckup}}` |
| Mimari, klasör ya da akış değişti | `{{docsArchitecture}}` ya da `{{docsDevelopment}}` |
| Hedef ya da sahibinin kararı değişti | `{{docsVision}}` (yalnız sahibinin sözüyle) |
| Tekrar eden ya da pahalıya patlayan durum | `cv lesson "<ders>"` (yerel) ya da `cv lesson "<genelleştirilmiş ders>" --evrensel` (pakete); bkz. § claudevolution |

**Belge diyeti:** bir turda yazılan yalnız CHANGELOG satırları, ROADMAP işaretleri ve PROGRESS'e tek kısa kayıttır. KNOWLEDGE ve CHECKUP yalnız gerçekten yeni bulgu varsa, birkaç satır. Yeni plan ya da rapor belgesi açılmaz. Eski ya da yanlış bilgi görürseniz o an düzeltin; doğrulanmamışı doğrulanmış gibi yazmayın.
