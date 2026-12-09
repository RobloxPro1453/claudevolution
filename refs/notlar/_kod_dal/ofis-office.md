# ofis-office raporu (`evrim/km3-ofis-iskelet`)

## Yazdığım dosyalar

- `ofis/src/views/OfficeView.tsx` (yeni)
- `refs/notlar/_kod_dal/ofis-office.md` (bu rapor)

Başka dosyaya dokunulmadı; git/npm/cargo çalıştırılmadı.

## Ekran ve kart yapısı

- `export function OfficeView(props: ViewProps)`; veri yalnız `props.snapshot` ve `props.openEngine` üzerinden.
- Üst başlık: `Canlı Ofis Katı` + tek cümle açıklama. Sağda aktif proje adı, altında `Şu an` etiketi ve proje durumu rozeti (`Çalışıyor`, `Duraklatıldı`, `Tamamlandı`, `Hata`).
- Motor istasyonları: `grid grid-4` içinde 4 kart, `station` butonu. Kart içeriği:
  - motor adı; `isMaster` ise kobalt `badge badge-cobalt` + küçük taç SVG'si ve `Başmimar` yazısı,
  - durum noktası + sade durum metni (`Kodluyor`, `Denetliyor`, `Kota bekliyor`, `Bayrak devrediyor`, `Boşta`, `Duraklatıldı`),
  - üstlenilen görev; varsa `worktree` mono satır,
  - `5 saat kotası` etiketi, küçük yüzde ve `bar bar-sm` içinde ince `bar-fill`.
  - Karta tıklama `props.openEngine(engine.id)` çağırır; kartta başka düğme yok.
- Alt panel `Şu an akan işler`: `running` + `review` görevlerinden en çok 4 tanesi. Her satırda motor adı, görev başlığı, durum rozeti, ilerleme yüzdesi ve `bar bar-sm` çubuğu. Görev yoksa `empty` kutusu.
- `StateGate` iki yerde:
  - snapshot yoksa `loading` sarmalayıcı (savunmalı; `ViewProps.snapshot` normalde zorunlu),
  - `snapshot.engines` boşsa `empty` + `emptyText` ("Henüz kurulu motor yok...").

## Kullanılan ortak sınıflar

`view`, `view-head`, `view-title`, `view-sub`, `stack`, `row`, `between`, `strong`, `small`, `tiny`, `muted`, `tabular`, `mono`, `grid`, `grid-4`, `panel`, `panel-head`, `panel-title`, `panel-body`, `station`, `station-head`, `station-name`, `station-task`, `station-meta`, `is-master`, `is-paused`, `badge`, `badge-cobalt`, `badge-ok`, `badge-warn`, `badge-err`, `dot`, `dot-run`, `dot-ok`, `dot-warn`, `bar`, `bar-sm`, `bar-fill`, `bar-fill.ok/warn/err`, `list`, `list-row`, `list-main`, `list-title`, `list-sub`, `empty`.

Yalnız küçük hizalama için satır içi stil kullanıldı (başlık sağ bloğu, yüzde sütunu, çubuk üst boşluğu); yeni CSS dosyası açılmadı.

## Eksikler / dikkat

- `src/components/common/StateGate.tsx` yazım sırasında modals ajanı tarafından eklendi; `loading`, `empty`, `emptyText` imzaları bu ekranla uyumlu. Import yolu `../components/common/StateGate`.
- `snapshot.engines` boş olduğunda görev paneli de doğal olarak boş kalır; ayrı bir yönlendirme düğmesi bilinçli olarak konmadı (bu ekran yalnız "şu an" ekranı).
- Kota yüzdesi kullanım yüzdesi olarak gösterilir; renk eşiği `%70` uyarı, `%85` hata. Bu eşikler tasarım kararıdır, `types.ts`'te sabit yok.
- Kadrajda kota ayarı, motor aç/kapa, öncelik ve eşit böl yok; bunlar 4. ekranın (Kota ve Filo) işi.

## Test / deneme

- Çalıştırılmadı (npm/cargo/git yasak; `mockClient` paralel ajanlarda henüz yok, diğer görünümler de bu sırada mevcut değildi).
