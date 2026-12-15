# core/check — hedefe göre doğrulama (`cv check`)

`check.kind` ile denetimi seç. `build` ve `test` tanımlıysa önce onlar çalışır. `project` ve `target` her turda kendi komutlarını yeniden çalıştırır. Başarı kodu sıfırdır. Hangi davranışın sınandığını bu komutları yazan proje belirler.

| Tür | Beklenen kanıt |
|---|---|
| `project` | En az bir doğrulama gerekir. Tanımlı `test`, `finalForm.verifyCmd` ve kullanıcı örneği birlikte geçmeli. Tanımlı `finalForm.deliverable` boş olmamalı. |
| `target` | `finalForm.deliverable` dosyası, `finalForm.verifyCmd` ile paket denetimi ve ayrı `check.targetCmd` ile hedefte çalışma gerekir. Eksik cihaz testi `setup-needed` olarak görünür. |
| `web` | Sunucu veya web doğrulayıcısı ile sağlık kontrolü. |
| `console` | Yerel programın çıkışı ve yardım seçenekleri. Özel argümanlı araçlar için `project` kullan. |
| `window` | Ekran görüntüleri ve tanımlı etkileşim adımları. |

Örneğin `.evrim/config.json` içinde kendi araç zincirinin komutlarını ver. Burada örnek dosya adları kullanılıyor.

```json
{
  "build": ["cmake", "--build", "build"],
  "finalForm": {
    "deliverable": "build/game.vpk",
    "verifyCmd": ["python", "tests/package_check.py", "build/game.vpk"]
  },
  "check": { "kind": "target", "targetCmd": ["python", "tests/device_test.py", "build/game.vpk"] }
}
```

Hedef testi gerçek cihazda mı, emülatörde mi koştuğunu çıktısında belirtmeli. `cv check` bu ortamı bağımsız olarak tanımaz. Çıktı veya komutlar değiştiğinde denetimi yenile.

## Kullanıcı örneğini çalıştırma

`check.example` tanımlıysa `check.exampleCmd` komutuna `CV_EXAMPLE_INPUT` üzerinden `input` metni aktarılır. Komut sıfırla çıkmalı ve standart çıktısı `expected` ile eşleşmeli. Karşılaştırma CRLF satır sonlarını LF yapar ve sondaki tek satır sonunu yok sayar. Tanı mesajları için standart hata kanalını kullan. Her alan en fazla 16.000 karakter olabilir. [Örnek kurulum](../intent/README.md#kullanıcı-örneği).

`[E:owner-example]` kartta `- [E:owner-example] "girdi" → "sonuç"` biçiminde yazılır. Kilit varsa onun `input` ve `expected` değerleri geçerlidir. Etkin örnek değiştiğinde `check.example` ve `finalForm.criteria` içindeki karşılığını birlikte güncelle. Uyuşmazlıkta `cv check` kurulum eksikliği bildirir.

## Eksik kararlar ve sınır örnekleri

`docs/INTENT.md` içinde `Ek karar: [E:blank] Boş kayıtları at` veya `Additional decision: [E:blank] Boş kayıtları at` yaz. Etiketsiz ek karar teslimi açık tutar. `check.testSteps` veya `check.cases` seçildiğinde etkin karttaki `[E:id]` satırlarını aynı metinle `finalForm.criteria` içine al ve her birini ölç. `owner-example` kendi komutuyla sınanır. Kilit varsa doğrulanmış kapsam geçerlidir. Kod blokları ve taslak kartlar ek karar sayılmaz.

```json
{
  "check": {
    "kind": "project",
    "exampleCmd": ["node", "filter.cjs"],
    "cases": [{"id": "blank", "input": "a,,b", "expected": "a,b"}]
  },
  "finalForm": {"criteria": ["[E:blank] Boş kayıtları at"]}
}
```

`cv check` her örneği ayrı süreçte `CV_EXAMPLE_INPUT` ile çalıştırır. Program yalnız sonucu stdout'a yazar. Beklenen değer programa verilmez. En çok 20 örnek eklenebilir. Her kimliği bir kez kullan ve `testSteps` ile paylaşma. `cv intent coverage --delivered` yanlış çıktı ile eksik sınamayı ayırır. Örnekleri hazırlayan kişi beklenen sonuçları ürün sözleşmesinden çıkarmalıdır.

## Mevcut testle kullanıcı akışını doğrulama

Önce projenin testini çalıştırıp hangi davranışı ölçtüğüne bak. Örneğin sırayı koruma testi zaten varsa aynı testin gözlemini paylaşabilirsin. Aşağıdaki alanları mevcut `.evrim/config.json` ayarlarına ekle.

```json
{
  "test": ["node", "test.cjs"],
  "check": {"kind": "project", "testSteps": ["order"]},
  "finalForm": {"criteria": ["[E:order] Kayıtların ilk görünme sırasını koru"]}
}
```

`cv check` test komutuna her tur için yeni bir `CV_TEST_REPORT` dosya yolu verir. Test gerçek sonucu ölçüp o yola UTF-8 JSON yazar. Örneğin `test.cjs` ürünün `clean.cjs` modülünü çağırabilir.

```js
const clean = require('./clean.cjs');
const rows = clean(['b', 'a', 'b']);
const passed = JSON.stringify(rows) === JSON.stringify(['b', 'a']);
if (process.env.CV_TEST_REPORT) {
    require('node:fs').writeFileSync(process.env.CV_TEST_REPORT, JSON.stringify({
        version: 1, steps: [{step: 'order', passed, detail: JSON.stringify(rows)}]
    }));
}
if (!passed) process.exitCode = 1;
```

`check.testSteps` isteğe bağlıdır. `finalForm.criteria` içinden en çok 20 benzersiz kimlik seç. Her kimlik için tek sonuç, boolean `passed` ve gözlemi açıklayan boş olmayan bir `detail` metni gerekir. Hassas verileri rapora yazma. `cv intent coverage --delivered` ölçülmeyen adımı denenmedi, yanlış sonucu başarısız gösterir. İkisi de denetimi durdurur. `owner-example` doğrudan ürün çıktısıyla ayrıca karşılaştırılır. Test raporu ürünün kullanıcı tarafından kabul edildiğini göstermez.

Web projesinde `test` ile `finalForm.verifyCmd` aynı komutsa `cv check` sunucu hazır olduğunda komutu bir kez çalıştırır. Test bu çağrıda `CV_CHECK_URL` ile sunucuya ulaşır. Bağımsız görev doğrulaması da seçtiğin adımların raporunu ister. Adım veya ölçüt değişince önceki görev makbuzu geçerliliğini yitirir.

## Ürün kabulü

`window`, ekran görüntüsü alınan işler ve varsayılan olarak `web` için `BITTI` kararı güncel görsel inceleme gerektirir. Yalnız HTTP hizmetinde `check.surface` değerini `nonvisual` yap. Başka denetim türleriyle görsel ürün teslim ederken `visual` seç. Arayüzsüz işlerde projenin kendi kabul örneğini çalıştır.

1. `cv check` çalıştır. `--self` geliştirme sırasında bakmak içindir. İnceleme için sayılan bir tur gerekir. Teknik başarıyı ve eksik incelemeyi ayrı bildir.
2. `cv check review --template` çıktısını `.evrim/state/checks/review.json` için taslak olarak al. Önceki kararı sakla. Pencere denetimi görüntüleri otomatik bağlar. Web ve diğer görsel işlerde `--wide .evrim/wide.png --narrow .evrim/narrow.png --reference .evrim/reference.png` ekle. Yollar proje köküne göredir. Dosyaları kaynaktan ayrı tut.
3. `builder` işi yapan, `reviewer` bağımsız inceleyen kişidir. `observation` alanına denenen işi ve gözlenen sonucu yaz. `visual.design` için olgun bir referansla hiyerarşiyi, yazıyı, renkleri ve taşmayı karşılaştır. `visual.interaction` için gerçek veride ana eylemi ve sonucunu, `visual.states` için ilgili boş, hata ve odak durumlarını kaydet. Görülmeyen durumu geçti sayma.
4. İnceleyen `visual.verdict`, kullanıcı `ownerVerdict` için `accepted` veya `rejected` kararı verir. Bilinmeyen kararı boş bırak. `cv check review [--json]` kabulde 0, ret veya eksik kanıtta 1 döndürür. Kaynak, çıktı veya görüntü değiştiğinde kontrolü ve incelemeyi yenile. Dosya özetleri içeriği karşılaştırır. Kişilerin kimliğini ve gözlemlerinin doğruluğunu insan doğrular.

## Masaüstü uygulamaları

Yazılan masaüstü programının **gerçekten açıldığını, bir şey çizdiğini ve asıl işini yaptığını** model jetonu harcamadan, sayıyla gösterir. Ölçüt ve uyarlama kaynağı: Craft Anything `crates/ai/src/rebuild/` (MIT OR Apache-2.0; `THIRD_PARTY_NOTICES.md`).

| Dosya | Tek işi |
|---|---|
| `check.js` | Tur koşucusu: derle → programı bul → `--screenshot` ya da konsol koşuları → `--self-test` → `check.json`; değişmeyen geçmiş turu yeniden kullanır |
| `pe.js` | `.exe`nin içe aktarma tablosu (PE32/PE32+): hangi DLL'leri istiyor, hangileri Windows'ta yok (tek dosya kontrolü) |
| `program.js` | Hangi program başlatılır: `check.program` → `finalForm.deliverable` → Cargo (`default-run`, pencere kütüphanesi kullanan paket, kök paket); en yeni dosya değil |
| `selftest.js` | `--self-test` ve `--screenshot` sözleşme metinleri; rapor okuma ve hüküm (istenen adımlar + uygulamanın kendi adımları) |
| `image.js` | Küçültme, boş ekran (tek renk), SSIM benzerliği, referansa en yakın görüntü, kare farkı (`diffShare`) |
| `png.js` | Bağımlılıksız PNG okuma/yazma (`node:zlib`) |

## Sözleşme (uygulamanın vermesi gereken)

- `--screenshot <dosya.png>`: normal açıl, ~120 kare çiz, pencere görüntüsünü PNG kaydet, çık. Odak çalma (egui: `with_active(false)`, Windows'ta `WindowLevel::AlwaysOnBottom`). İki ek koşu ortam değişkeni verir: `CV_SHOT_FRAMES` (kare sayısı, varsayılan 120) ve `CV_SHOT_SIZE` (`800x560` gibi iç boyut) — tek resim her karede büyüyen yerleşimi göstermez.
- `--self-test <dosya.json>`: kendini betikli girdiyle sür, her adımı kendi durumundan ölç, `{"version":1,"steps":[{"step","passed","detail"}]}` kaydet, çık. İstenen adımlar `check.selfTest.steps` (ör. not uygulaması: `create`, `save`, `reopen`, `search`).
- Metinler: `cv check contract` (tarife ve M4 şablonlarına girer).

## Kapı (ERRATA E4/E7)

- **Teknik denetim** derleme, çalıştırma, görüntülerin boş olmaması, yerleşim kararlılığı (`diffShare` <= 0.03) ve tanımlı self-test adımlarını kapsar. Konsol programında `--help` ve `--version` sınanır.
- **Görsel inceleme** için `visual` alanına bakılır. İlk resim 800 pikselden geniş, ikinci boyut 800×560 ve okunabilir referans mevcutsa `ready-for-review` görünür. Eksik kanıt `incomplete`, görüntü denetimi başarısızsa `failed` olarak belirtilir. Resimleri açıp hiyerarşi, okunabilirlik, ayarlar, gezinme ve taşmayı karşılaştır. Benzerlik puanı ürün kabulü sağlamaz.
- **Tek dosya:** program `.exe` ise içe aktarma tablosu okunur; Windows'un taşımadığı bir DLL istiyorsa (ör. `libunwind.dll`) tur kalır ve not çözümü söyler: statik C çalışma zamanıyla derle (Rust: `-C target-feature=+crt-static`). DLL'ler `.exe`nin yanındaysa program açılır ama tek dosya değildir; not bunu söyler.
- Referans görüntüye benzerlik (`references/shots/*.png`, 0–100) yalnız `check.referenceGate` verilmişse kapıdır ("şunu yeniden kur"); yeni fikirde yalnız not. Görüntüler modelin bakması için `artifacts` olarak listelenir; DeepSeek de görebilir, ama karar `check.json`'dadır.
- En çok 20 iddia (`claims`); kesilen liste kesildiğini söyler.

## Turlar

`cv check --task "<istek>"` aynı metinle kaydedilmiş seçimin zamanını başlangıç alır. Kayıt yoksa veya `--task` verilmediyse ölçüm ilk denetimde başlar. `timing.origin` kaynağı, `buildMs` bu turdaki derleme süresini, `firstWorkingMs` çalıştırma içeren ilk başarılı teknik tura kadar geçen süreyi gösterir. Önceki sonuç kullanıldıysa yeni derleme süresi boş kalır. `cv check last --json` son raporu tekrar çalıştırmadan döndürür. `program.file` denetlenen programın yoludur.

`.evrim/state/checks/round-<n>/check.json` = `{ version, round, at, fingerprint, program {file, why}, passed, results: [{ id, passed, note, claims: [{title, passed, detail}], artifacts, confidence: "observed", similarity? }] }`. `cv check --self` = tur 0 (çalışırken kendi bakışı, sayılmaz). Her şey geçmiş bir tur, baktığı şeyler (HEAD, çalışma ağacı içeriği, program dosyası, `check` ayarları) değişmedikçe geçerli kalır (`kept`); `--force` yeniden koşar. Başarısız tur hiç saklanmaz.

## Güvenlik

Program `cwd` = proje kökü, süre sınırlı (`runSeconds`, konsolda 8 sn), Windows'ta süreç ağacıyla öldürülür; askıda kalan geliştirme sunucusu da sınırda kesilir. Hiçbir şey yüklenmez, ağa çıkılmaz.
