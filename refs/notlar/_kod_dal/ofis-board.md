# ofis-board — Görev ve Diff ekranı

## Yazılan dosyalar

- `ofis/src/views/BoardDiffView.tsx` (tek dosya; `views/board/` altına yardımcı dosya gerekmedi)

## Akış

- **Kapsam:** `snapshot.tasks` yalnız `snapshot.activeProjectId` ile süzülür. Üstte proje adı, görev sayısı ve incelemedeki görev sayısı rozet olarak durur.
- **Filtre:** `view-tabs` + `tab` sınıflarıyla Tümü, Sırada, Çalışıyor, İncelemede, Tamamlandı, Atlandı. Her sekmede o durumun görev sayısı görünür. Filtre değişince seçim sıfırlanır, ilk görev otomatik seçilir.
- **Görev listesi:** Sol panelde `list` / `list-row`. Her satırda başlık, durum rozeti, motor adı, worktree (`mono`), CodeRabbit durumu ve ince ilerleme çubuğu + yüzde (`mono`). Seçili satır `studio-elevated` zemin ve kobalt sol çizgiyle vurgulanır; satır `role="button"` + Enter/Space ile seçilir.
- **Diff:** Sağ kolonda seçili görevin `diff` dosyaları ayrı panel olarak açılır. Dosya başlığında yol (`mono`) ve `+/-` sayıları; hunk başlığı `diff-line` içinde; her satır `diff-line add|del|ctx`, satır numarası `diff-no mono`, işaret sütununda `+`/`-`/boşluk.
- **Satır içi yorum:** Herhangi bir diff satırına tıklanınca satırın altında kutu açılır (`file:line`, `textarea`, "Yorumu ekle", "Vazgeç", Ctrl+Enter kısayolu). "Yorumu ekle" yorumu yerel taslak listesine koyar; kutu kapanır.
- **Gönderim:** Sağ alttaki panel `reviewComments` (sunucudan gelen) + yerel taslakları birleşik listeler; taslaklar "taslak", gönderilmişler "ajana iletildi" rozetlidir. Taslak satırındaki "Sil" sadece yerel taslağı kaldırır. "Yorumları ajana gönder (N)" yalnız **gönderilmemiş taslakları** `client.submitInlineReviews(taskId, comments)` ile yollar; dönen snapshot `onSnapshot` ile uygulanır, taslaklar temizlenir, `toast("success", ...)` çıkar. Hata `toast("error", ...)` ile bildirilir; buton `busy` iken "Gönderiliyor" olur.
- **Durumlar:** Görev yoksa ve filtre boşsa `empty` + "Tüm görevleri göster"; seçili görevde diff yoksa görev durumuna göre `empty`; görev seçilmemişse sağda `empty`. Yükleme durumu App'teki `StateGate` ile karşılanır; bu ekranda ek ağ çağrısı olmadığı için yalnız gönderim sırasında `busy` vardır.

## Ortak sınıflar

`view`, `view-head`, `view-title`, `view-sub`, `panel`, `panel-head`, `panel-title`, `panel-body`, `grid`, `stack`, `row`, `row-wrap`, `between`, `grow`, `view-tabs`, `tab`, `list`, `list-row`, `list-title`, `list-sub`, `bar`, `bar-fill`, `bar-sm`, `diff`, `diff-line`, `diff-no`, `diff-mark`, `badge`, `badge-ok/warn/err/cobalt`, `btn`, `btn-primary`, `btn-ghost`, `btn-sm`, `empty`, `muted`, `small`, `mono`.

Yerel tipler: `Filter`, `ComposerState`. `types.ts` değiştirilmedi.

## Bilinen eksik / notlar

- CodeRabbit durumu `Task` tipinde alan olmadığı için yerel olarak türetildi (`blocked`, `status`). Gerçek CR alanı gelirse bu fonksiyon tek yerde değişir.
- `submitInlineReviews` mock tarafının yorumları **ekleme** mi **değiştirme** mi yaptığı bilinmiyor; ekran yalnız yeni taslakları gönderir. Mock değiştirirse (replace) önceden gönderilmiş yorumlar kaybolabilir; mock'un append etmesi bekleniyor.
- Yorum silme yalnız yerel taslaklar için var; sunucuya gönderilmiş yorumu geri çekme API'si `OfficeApi` içinde yok.
- Diff satırları klavye ile de açılır (`role="button"`, Enter/Space) ancak satır başına `tabIndex` verildiği için uzun diff'lerde sekme sırası uzun olabilir.
- Sol/sağ oran `grid` üzerine inline `gridTemplateColumns` ile verildi; `app.css` değiştirilmediği için tek seçenek buydu.

## Test

- `npm` / `cargo` / `git` çalıştırılmadı.
- `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` elle koşuldu; çıktıda `BoardDiffView.tsx` kaynaklı hata yok (kalan hatalar henüz yazılmamış `mockClient`, `InterviewView`, `FleetQuotaView` modülleri).
