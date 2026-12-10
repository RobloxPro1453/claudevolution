# core/lib: ortak temeller

Alan modüllerinin ve komutların paylaştığı en alt katman. Buradaki modüller yalnız `node:` yerleşiklerine
ve birbirlerine bağımlıdır; proje/ajan kavramı bilmezler.

| Modül | İş |
|---|---|
| `util.js` | Atomik metin/JSON yazma (`writeText`/`writeJson`), `readJson`/`readText`, git ve süreç çalıştırma, yol yardımcıları |
| `config.js` | `.evrim/config.json` yükleme/doğrulama/varsayılanlar, proje kökü bulma (`findRoot`), şablon config okuma |
| `filelock.js` | Süreçler arası dosya kilidi (atomaik değiş-tokuş + bekleme) |
| `process.js` | Platformdan bağımsız süreç çalıştırma ve çıktı sınırları |
| `home.js` | Makine evi yolları (`~/.claudevolution` vb.) |
| `secrets.js` | Anahtar desenleri (`SECRET_RES`): gizlilik taraması, config doğrulaması ve günlük maskeleme aynı listeyi kullanır |

Kurallar:

- Yeni ortak yardımcı buraya; aynı iş ikinci kez yazılmaz (mevcut kopyalar `walk`/`clamp` aileleridir, bkz. motor temizliği).
- Dosya yazımı `util.js` atomik yazıcısından geçer; yarışa açık doğrudan `writeFileSync` ancak kilit dosyalarında bilinçli kullanılır.
- `SECRET_RES` tek kaynaktır: yeni anahtar deseni buraya eklenir, tarayıcılar onu kendiliğinden alır.
