# ofis-fleet raporu (`evrim/km3-ofis-iskelet`)

## Yazılan dosyalar

- `ofis/src/views/FleetQuotaView.tsx` (yalnız bu dosya; yardımcı dosya açılmadı)

## Ekranın kapsamı

Ekran 4 "Kota ve Filo": yalnız bütçe ve politika. Canlı görev, log, worktree veya motor durumu gösterilmez.

- Dört motor kartı (`grid grid-2`): motor adı, `Abonelik CLI` / `API yedeği` rozeti, etkin/devre dışı rozeti, Başmimar rozeti.
- 5 saat ve 7 gün kota çubukları: yüzde, `bar-fill ok/warn/err` (70/85 eşikleri), sıfırlanma geri sayımı (30 sn'de bir tazelenen `useNow`).
- Başmimar skoru: Zekâ, Verim, Kota, Sıcak bağlam `score-row` kırılımı + `total / 100`.
- Karta küçük "Şu an ne yapıyor?" bağlantısı: `openEngine(id)` + `navigate("office")`; ayrıntı bu ekrana taşınmaz.
- Proje kota paylaşımı paneli: `Öncelikli proje` / `Eşit böl` seçimi, proje listesi, aktif proje rozeti, öncelikli pay işareti.
- Davranış paneli: kota dolunca `Sıfırlanmayı bekle` / `API yedeğine geç`, 3 denemede `Atla` / `Dondur`.

## Bağlanan gerçek aksiyonlar

| Aksiyon | Çağrı |
|---|---|
| Motoru etkinleştir / devre dışı bırak | `client.updateEngineConfig(engine.id, { enabled: !engine.enabled })` |
| Projeyi öncelikli yap / önceliği kaldır | `client.togglePriorityProject(id)` |
| Yeni öncelik seçerken tekilliği koruma | Önce diğer öncelikli projeler kapatılır, sonra hedef açılır (mock yalnız bayrak çeviriyor) |
| Eşit böl | Öncelikli tüm projeler `togglePriorityProject` ile tek tek kapatılır, son snapshot uygulanır |
| Öncelikli proje moduna geç | Aktif proje (yoksa ilk proje) öncelikli yapılır |
| Kota politikası | `client.updateSettings({ quotaPolicy })` (`wait` veya `api`) |
| Deneme politikası | `client.updateSettings({ stuckPolicy })` (`skip` veya `freeze`) |
| Başarısız işlem | `toast("error", ...)`, tüm aksiyonlarda `busy` kilidi |

## Durumlar ve ortak sınıflar

- `StateGate` ile motor listesi boş durumu; proje listesi için ayrı `empty` kutusu ve mülakat ekranına gerçek geçiş.
- `loading` / `error` uygulama seviyesinde (`App.tsx`) ele alındığı için view snapshot aldıktan sonra render edilir.
- Kullanılan sınıflar: `view`, `view-head`, `view-title`, `view-sub`, `grid`, `grid-2`, `panel`, `panel-head`, `panel-title`, `panel-body`, `stack`, `row`, `row-wrap`, `between`, `field`, `label`, `hint`, `muted`, `secondary`, `strong`, `small`, `tiny`, `mono`, `tabular`, `bar`, `bar-fill ok/warn/err`, `score-row`, `score-bar`, `score-fill`, `badge` (+ `badge-ok`, `badge-warn`, `badge-cobalt`), `chip`, `chip-on`, `btn`, `btn-sm`, `btn-primary`, `btn-ghost`, `divider`, `list`, `list-row`, `list-main`, `list-title`, `list-sub`, `empty`.
- Yeni global CSS, gölge, gradyan, `hover:scale`, ALL-CAPS, `·` veya buton sonunda `→` yok.

## Bilinen eksikler / sınırlar

- `Settings` tipinde "öncelikli / eşit böl" alanı yok. Mod, `projects.some(p => p.priority)` üzerinden türetiliyor; eşit böl seçimi kalıcı ayrı bir ayar yazmıyor, öncelik bayraklarını temizliyor. Kalıcı bir alan istenirse `types.ts` + mock sözleşmesi gerekir.
- Kota yüzdelerinin otomatik yenilenmesi yok; yalnız geri sayım 30 sn'de bir tazeleniyor. Snapshot yenileme API'si (`OfficeApi`) mevcut değil.
- Motor bazlı politika yok; `quotaPolicy` ve `stuckPolicy` global `Settings` alanları.
- `EngineQuota.five/week` ve `EngineScore` alanları 0-100 yüzde kabul edildi; gerçek istemci 0-1 döndürürse ölçek dönüşümü gerekir.
- Başmimar motoru devre dışı bırakma veya tüm motorları kapatma engellenmiyor; mock da engellemiyor.
- Canlı durum bilinçli olarak yok. "Şu an ne yapıyor?" yalnız ofis ekranına gidip istasyon çekmecesini açar.

## Test / doğrulama

- `npm`, `cargo`, git komutu çalıştırılmadı.
- Doğrudan TypeScript denetimi: `node ofis/node_modules/typescript/bin/tsc -p ofis/tsconfig.json --noEmit` → 0 hata (tüm `src` derlendi).
- `StateGate` bağımlılığı `modals` ajanının `src/components/common/StateGate.tsx` dosyasından gelir; sözleşme `StateGateProps` ile uyumlu.
