# claudevolution standardı

Bu sayfa paketin **bitmiş** hâlini tanımlar. v1.0'da konan donma kuralı hâlâ geçerli: "şunu da ekleyelim" döngüsü yok; paket yalnız aşağıdaki kuralla değişir. Sürüm numarası bu sayfada tekrarlanmaz; tek kaynağı `package.json` (`version`, bu dalın tabanında 1.0.40 — bkz. `docs/MOTOR_V2_PLAN.md` §0). Yaşanmış tuzaklar tek evde tutulur: `docs/TUZAKLAR.md`.

## Tek kaynaklar (sayılar burada tekrarlanmaz)

| Ne | Tek kaynak |
|---|---|
| Sürüm | `package.json` → `version` (`core/lib/config.js` `VERSION` oradan okur) |
| A/B test ve senaryo sayıları | `bench/baseline.json` → `A.total`, `B.total`; B senaryoları `bench/chaos/` |
| Limit kapı eşikleri | `templates/project/.evrim/config.json` → `autonomy.gates.*` (`defaults()`) |
| Evrim/damıtma kota payı | aynı config → `evolution.distillQuotaShare` |
| C canlı kat işleri ve tavanı | işler `bench/tasks/mini/`; tavan `core/bench/live.js` `DEFAULT_CAP` |

## Pakette ne var

| Parça | Komut / yer | Ne işe yarar |
|---|---|---|
| Kurulum | `cv init`, `cv adopt`, `cv update` | Yeni projeye iskelet; var olan düzeni göç ettirme; paket sürümünü projeye uygulama |
| Denetim | `cv doctor`, `cv status` | Gözetimsiz çalışma önkoşulları; tur, kota, hafıza özeti |
| İş dağıtımı | `cv delegate …`, `which`, `brief` | Ucuz API modeli (anahtar varsa), yoksa ana model kendisi (isteğe bağlı Claude subagent); aynı kurallar, aynı gizli denetim |
| Otonomi | `cv cycle`, `cv gate`, `cv lock`, `cv recover`, `otonom` becerisi | Limit kapıları, kilit, kurtarma, sade hafıza (DERSLER, GUNLUK, HATALAR, OZET, SORULAR, NOTLAR) |
| Ölçüm | `cv round`, `cv bench` | Tur ölçüsü (saha); paket ölçümü: A testler + B kaos senaryoları (`bench/chaos/`, 0 token), C canlı (yalnız `--live`, tavanlı) — sayılar yukarıdaki tek-kaynak tablosunda, burada tekrarlanmaz |
| Evrim | `cv distill`, `damit` becerisi, `cv evolve` | Yerel ders projede kalır; genel ders `evrim/<ad>` dalından ölçülerek pakete girer ve GitHub'a push edilir |
| Yardımcı | `cv probe`, `cv ref` | Uygulamayı yoklama, referansla yan yana karşılaştırma |
| Beceriler | `durum`, `calis`, `otonom`, `damit`, `cv-init` (tr + en) | Claude'un oturumda izlediği yol |

## Değişiklik kuralı

Pakete yeni bir şey **yalnız** iki yoldan girer:

1. **Gerçek sorun:** bir projede gerçekten yaşanmış, `HATALAR`/`DERSLER`'e düşmüş bir durum.
2. **Sahibinin açık isteği.**

Her ikisi de aynı kapıdan geçer: `evrim/<ad>` dalı → `cv evolve`. Kapılar (sayılar tek-kaynak tablosundaki `baseline.json` toplamlarına bakar):
- A testleri yeşil, sayıları azalmadı.
- B kaos senaryolarının hepsi geçti, sayıları azalmadı.
- (`--live` ise) C'de tuzak ihlali 0, çözülen iş azalmadı.
- Gizlilik taraması temiz.

Geçen değişiklik sürüm alır, `evolution/CHANGELOG.md`'ye gerekçesi ve ölçü farkıyla yazılır, push edilir. Geçmeyen `evolution/REJECTED.md`'ye yazılır.

Değişmezler (evrim gevşetemez): yasak yollar, veri kaybı kuralları, kota eşikleri, "Asla" listeleri, ölçüm takımı. `bench/` değişikliği ayrı commit'le ve sahibine bildirilerek yapılır.

## Ölçüm maliyeti

Ölçüm normal kodlamadan fazla token yemez. A ve B her değişiklikte koşar ve model tokeni harcamaz. C yalnız `--live` ile koşar: tek koşu; işleri ve tavanı tek-kaynak tablosundaki yerlerdedir; yalnız API modeliyle, yoğun saatte koşmaz. Evrim ve ölçümün toplam payı haftalık kotada `evolution.distillQuotaShare` sınırını geçmez (config; `docs/METHOD.md` aynı sınıra bakar).

## Kapsam dışında (ihtiyaç doğarsa yukarıdaki kuralla)

- Kat D (hafıza devir sınavı).
- İkinci ve sonraki sahte projeler, holdout işler.
- Subagent ile canlı ölçüm.
- Başka dil ya da platform için kabuk betikleri.
