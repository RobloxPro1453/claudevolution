# ofis-interview — rapor

## Yazdığı dosyalar

- `ofis/src/views/InterviewView.tsx` — **YENİ**. Mülakat, devralma ve Teslim Özeti (Brief) ekranı.
- `refs/notlar/_kod_dal/ofis-interview.md` — bu rapor.

Ortak dosyalara (`App.tsx`, `types.ts`, `styles/*`, layout, mock) dokunulmadı. Yeni tip gerekmedi; tüm tipler `src/api/types.ts` içinden `import type` ile alındı.

## Akış

### Üst seviye

- İki sekme: `Yeni Proje / Devral` ve `Teslim Özeti (Brief)`; `role="tab"` + `aria-selected`.
- `props.interviewMode` değiştiğinde kip ve sekme otomatik güncellenir (sidebar’dan “Yeni proje” / “Klasör devral” akışı).
- Aktif proje `snapshot.activeProjectId` üzerinden izlenir; başlıkta proje adı rozet olarak gösterilir.

### Mülakat sekmesi

- **Kip seçimi:** `Sıfırdan yeni proje` / `Mevcut klasörü devral` çipleri. Yeni kipte proje adı + `Projeyi oluştur`; devral kipte klasör yolu + `Tara` düğmesi.
- **Referans alanı:** tıklanınca dosya seçici açılan, sürükle-bırak kabul eden alan. Dosya adları çip olarak listelenir, `Kaldır` ile silinir. Dosya içeriği okunmaz.
- **Sohbet:** `interview.messages` rolüne göre listelenir; sistem ve kullanıcı mesajları ayrışır, saat `mono` gösterilir.
- **Sorular:** yanıtlanan soru `Yanıt` rozetiyle; sıradaki açık soru seçenek çipleriyle; sonraki açık sorular `Sırada` olarak gösterilir. Seçenek veya serbest metin `sendInterviewMessage` üzerinden sıradaki açık soruya işlenir.
- **Durum paneli:** karmaşıklık rozeti (Basit/Orta/Karmaşık), kalan soru sayısı, yanıt ilerleme çubuğu, zımni ihtiyaç onay kutuları, kilitliyse sözleşme özeti.
- **Kapsam tavanı:** v1 ve v2 iki sütun; madde ekleme (Enter veya `Ekle`), çıkarma, sütunlar arası taşıma. Yerel düzenlemeler sunucudan gelen kapsamın üstüne bindirilir; böylece her mesajda kapsam yeniden hesaplansa da kullanıcı eklemeleri kaybolmaz.
- **Kilit:** `Sözleşmeyi kilitle ve başlat` yalnız açık soru yokken etkindir; neden `lockReason` metniyle gösterilir. Başarıda snapshot güncellenir, mülakat yeniden çekilir, Brief sekmesine geçilir.

### Brief sekmesi

- Sekme açılınca `getBrief` çağrılır; `StateGate` ile loading/error/empty yönetilir, `Yenile` ile tekrar çekilir.
- Özet kartı: `brief.lines` numaralı satırlar; kontrol rozetleri `passed` durumuna göre yeşil/kırmızı nokta ve rozet.
- Ekran görüntüsü galerisi: yollar `mono`; görsel yüklenemezse yer tutucu kutu gösterilir. Tık veya `aria-label` ile büyütme overlay’i açılır; `Kapat`, arka plana tık veya Escape ile kapanır.
- `Üretilen uygulamayı çalıştır` → `runGeneratedApp`; sonuç mesajı hem toast hem panelde gösterilir.

## Client çağrıları

- `client.getInterview(projectId)` — proje/sekme yenilemesinde.
- `client.createOrAdoptProject({ mode, name, path? })` — yeni proje veya devralma.
- `client.sendInterviewMessage(projectId, text, attachments?)` — mesaj ve seçenek gönderimi.
- `client.lockSpecAndStart(projectId)` — kilit; ardından `getInterview` ile güncel `specHash`/kapsam okunur.
- `client.getBrief(projectId)` — Brief sekmesi ve `Yenile`.
- `client.runGeneratedApp(projectId)` — uygulamayı çalıştır.

## Ortak sınıflar / ek ihtiyaçlar

- Kullanılan sınıflar: `view`, `view-head`, `view-title`, `view-sub`, `view-tabs`, `tab`, `panel`, `panel-head`, `panel-body`, `panel-title`, `grid`, `grid-2`, `grid-3`, `field`, `label`, `input`, `textarea`, `btn`, `btn-primary`, `btn-ghost`, `btn-sm`, `badge`, `badge-ok/warn/err/cobalt`, `chip`, `chip-btn`, `chip-on`, `list`, `list-row`, `list-main`, `empty`, `bar`, `bar-fill`, `dot`, `dot-ok/err`, `divider`, `muted`, `small`, `tiny`, `mono`, `hint`, `visually-hidden`.
- Yeni global CSS açılmadı; gölge/gradyan/neon/hover scale/ALL-CAPS/`→` kullanılmadı. Yalnız ölçü ve durum için sınırlı inline `style`.
- `StateGate` (loading/error/empty/onRetry) ve mevcut `modal-backdrop`/`modal` sınıfları büyütme overlay’i için kullanıldı.

## Bilinen eksikler

- **Kapsam ve ihtiyaç seçimleri kalıcı değil:** `types.ts`/`OfficeApi` kapsam veya ihtiyaç güncelleyen bir metod sunmuyor. v1/v2 ekleme-çıkarma ve ihtiyaç onayları yalnız ekran durumunda tutulur; `lockSpecAndStart` mock’un kendi kapsamını kullanır. Kilit sonrası gerçek kapsam yeniden çekilip gösterilir. API’ye `updateInterviewScope` benzeri bir metod eklenirse bu ekran bağlanabilir.
- **Devralmada ayrı tarama önizlemesi yok:** `Tara` doğrudan `createOrAdoptProject` çağırır; API’de yalnız tarama yapan bir metod olmadığı için proje anında oluşturulur/devralınır.
- **Ekran görüntüleri örnek dosya yolları:** mock gerçek görsel üretmediği için galeri çoğunlukla yer tutucu gösterir; yol varsa `<img>` denenir.
- **Brief yükleme tetiği:** Brief yalnız sekme açıldığında veya `Yenile`/kilit sonrası çekilir; mülakat sürerken arka planda canlı güncellenmez.
- **Görsel doğrulama yapılmadı:** Tarayıcıda render edilmedi; yalnız tip denetimi ve statik tasarım lint’i çalıştırıldı.

## Test / deneme notu

- `npm` çalıştırılmadı (paralel protokol gereği).
- Yerel TypeScript ikilisiyle `tsc -p ofis/tsconfig.json --noEmit` → **0 hata**.
- `finish_lint.py ofis/src/views/InterviewView.tsx` → **CLEAN** (0 blocker/high/warn).
- Sayfa tarayıcıda açılıp tıklanmadı; etkileşimler kod üzerinden doğrulandı.
