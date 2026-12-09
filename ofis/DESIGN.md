# `ofis/` tasarım sistemi — koyu cam (glassmorphism)

> ## YÖN DEĞİŞTİ — TASARIM İPTAL, VAR OLAN HARNESS MODİFİYE EDİLECEK
>
> "Ofis" **sıfırdan yazılmayacak**. Var olan, açık kaynak, büyük bir harness programı fork edilip
> modifiye edilecek. Mevcut cam tasarım, sihirbaz adımları ve başlangıç soruları **çöp**; hiçbiri
> taşınmaz. Adaylar, lisanslar ve öneri: **`HARNESS.md`** (öneri: OpenCode). Tasarımı ben
> yapmıyorum; yalnızca açıkça söylenen mekanik işleri yapıyorum.
>
> Aşağısı **eski** tasarımın kaydıdır; referans olarak okunmaz.

> ## DURUM — REDDEDİLDİ, ARAYÜZ SIFIRDAN YAZILACAK
>
> Bu dosyadaki koyu cam (glassmorphism) arayüz sahibi tarafından **"AI slop"** olarak
> reddedildi. Aşağıdaki yön, palet, sınıf envanteri ve bütün görsel kararlar **geçersiz**.
> Arayüz baştan, yeni bir tasarım sistemiyle yazılacak. Sahibi açıkça "başla" demeden
> **hiçbir tasarım veya kod değişikliği başlamaz**. Bu bölüm yalnızca kayıt içindir.
>
> ### Neden reddedildi (sahibin eleştirisi)
>
> - Mor → camgöbeği gradyan + buzlu cam + yumuşak glow: jenerik "AI estetiği"; marka yok.
> - Her yüzey aynı yuvarlak kart, aynı 18–24 px köşe, aynı gölge → hiyerarşi ve ritim yok.
> - "Ofis katı / masalar / BAŞMİMAR" metaforu dekoratif gimmick; içeriği değil sahneyi öne
>   çıkarıyor.
> - Sol panel + üst bar + sağ sohbet: standart dashboard iskeleti; bu ürüne özel bir düzen yok.
> - Tipografi ölçeği zayıf; başlık, gövde ve meta neredeyse aynı ağırlıkta. Renk anlam taşımıyor.
>
> ### Yeni tasarım için bağlayıcı notlar
>
> - Sıfırdan: mevcut `tokens.css`, `app.css`, sınıf adları ve bileşen düzeni kullanılmayacak.
> - Kullanıcının verdiği ~20 tasarım becerisi uygulanacak: gerçek tipografi ölçeği, 8 pt grid,
>   sınırlı ve anlamlı palet, dekorasyon yerine içerik, ekran başına tek iş; abartılı
>   blur/glow/"hero" yok.
> - Ürün akışı korunacak: proje listesi → yeni proje adımları → çalışan proje → yan sohbet →
>   bitince özet. Akış değişecekse sahibi söyler.
> - Kısıt: sunucu/port yok; çift tıkla açılan tek exe olacak.
> - Başlandığında ilk adım: 2–3 farklı yön, küçük statik örnek; seçimden sonra tek ekran
>   dikey dilim; onaydan sonra tamamı.
>
> ### Sahibin son notları (sihirbaz ve kalite)
>
> - Kalite: **rezalet**. Gerekli olanların hiçbiri yok, gereksiz olanlar doldurulmuş;
>   hiçbir şey doğru değil.
> - "İlk sürümde ne görünsün?" adımı **3 sabit seçenek olmayacak**: serbest metin kutusu
>   olacak. Kullanıcıyı hazır seçeneklere zorlamak yasak.
> - "Hangi motor başlasın?" adımı **tamamen kalkacak**. Motoru kullanıcı seçmez; ürün kendi
>   karar verir (vizyon gereği). Motor seçimi arayüzde hiçbir yerde sorulmaz.
> - Bu saatten sonra **arayüz tasarlamıyorum**. Yalnızca açıkça söylenen **amele işlerini**
>   (silme, taşıma, metin değiştirme, derleme, dosya işleri) yapacağım; kendi başıma tasarım
>   kararı almayacağım.
> - Yeni bir talimat gelene kadar hiçbir ekran/düzen değişikliği yok.
>
> ### Referans iskelet (sahibin gösterdiği DeepSeek Harness ekranı)
>
> İstediği seviye bu; süs değil, iskelet. Birebir uygulanacak yapı:
>
> - İki bölme: ~300 px sol ray + geri kalanı tek boş sahne. Başka panel yok.
> - Sol ray: en üstte logo + küçük rozet; altında tam genişlikte sade "New Session"
>   düğmesi; "Workspaces" etiketi + üç küçük ikon (ara, filtre, yeni); boş durum metni;
>   en altta "Settings". Proje/oturum listesi burada, kart değil satır.
> - Sahne: ortada logo + tek başlık + küçük "Preview" rozeti; altında iki küçük açılır
>   metin (proje seç / mod); altında geniş, kesikli çerçeveli tek yazma kutusu; sol altta
>   "+", sağ altta yuvarlak gönder düğmesi.
> - Görsel dil: düz koyu zemin, gradyan/cam/glow/ışık lekesi **yok**; 1 px gri çizgi;
>   8–16 px köşe; nötr gri metin; tek vurgu gönder düğmesi. Tipografi küçük ve sakin.
> - İçerik gelince aynı iskelet: sol ray oturumlar, sahne sohbet + ofis; yeni ekran yok.
>
> Bu iskelet sahibin açık onayıyla uygulanır; kendi başıma başlamam.
>
> Aşağısı **eski** tasarımın kaydıdır; referans olarak okunmaz.

Tek doğru bu dosya. Yeni renk, yeni CSS dosyası, yeni ikon seti yok.

## Yön

Koyu, katmanlı, yumuşak: arkada mor/camgöbeği ışık lekeleri, önde buzlu cam paneller.
Köşeler 18–24 px, saç teli yerine 1 px ışık kenarı, gölge yumuşak ve derin. Tek vurgu
gradyanı menekşe → camgöbeği (`#8B7CFF → #45D6E8`). Tipografi Segoe UI Variable; başlıklar
600 ve sıkı (`-0.02em`). Hareket 180–340 ms, `--ease` eğrisiyle, abartısız.

Yasak: düz siyah zemin + düz kutu, neon çerçeve, gölgesiz "flat" kart, beyaz tema, emoji,
unicode ikon, `A · B · C` süs dizimi, uydurma sayı/isim.

## Sayfa haritası

```
.shell (grid 272px + 1fr, 16px boşluk)
├── .sidebar            proje listesi · yeni proje · kota
└── .workspace (grid satır: topbar + sahne)
    ├── .topbar         proje adı, yol, durum çipi, % + eylem ikonları
    └── .stage          .office (1fr) + .chat (348px)
```

Sohbet kapalıyken `.stage.is-chat-closed`; proje bittiğinde `.stage.is-done` ve yalnız
`.chat.is-wide` (760 px, ortada). Başka düzen yok.

## Sınıf envanteri

| İş | Sınıflar |
|---|---|
| Kabuk | `.shell`, `.sidebar`, `.brand`, `.brand-mark`, `.brand-name`, `.brand-sub`, `.side-label`, `.side-foot` |
| Proje listesi | `.project-list`, `.project-card`, `.is-active`, `.project-name`, `.project-meta`, `.project-dot`, `.is-running/.is-waiting/.is-done`, `.project-bar`, `.project-bar-fill`, `.new-project` |
| Kota | `.quota`, `.quota-row`, `.quota-bar`, `.quota-bar-fill` |
| Üst çubuk | `.workspace`, `.topbar`, `.topbar-main`, `.project-title`, `.project-path`, `.phase-chip`, `.is-waiting`, `.is-done`, `.topbar-actions`, `.icon-btn`, `.is-on`, `.progress`, `.progress-fill`, `.progress-label` |
| Sahne | `.stage`, `.is-chat-closed`, `.is-done` |
| Ofis | `.office`, `.office-head`, `.office-title`, `.office-note`, `.desks`, `.desk`, `.is-architect`, `.desk-top`, `.desk-avatar`, `.desk-name`, `.desk-role`, `.desk-status`, `.status-dot`, `.is-working`, `.is-thinking`, `.is-waiting`, `.desk-task`, `.desk-bar`, `.desk-bar-fill`, `.tone-violet/.tone-cyan/.tone-green/.tone-amber/.tone-pink` |
| Ofis günlüğü | `.office-log`, `.log-row`, `.is-warn`, `.log-time` |
| Sohbet | `.chat`, `.is-wide`, `.chat-head`, `.chat-who`, `.chat-name`, `.chat-status`, `.chat-actions`, `.chat-scroll`, `.msg`, `.is-user`, `.msg-body`, `.msg-meta`, `.msg-attachments`, `.attach-chip`, `.chat-empty`, `.composer`, `.composer-box`, `.composer-input`, `.composer-hint`, `.send-btn` |
| Ayarlar | `.sheet-backdrop`, `.side-panel`, `.panel-head`, `.panel-title`, `.panel-body`, `.panel-section`, `.panel-label`, `.setting-row`, `.setting-text`, `.setting-title`, `.setting-note`, `.switch`, `.is-on`, `.switch-knob`, `.segmented`, `.segment`, `.is-active` |
| Sihirbaz | `.modal-backdrop`, `.wizard`, `.wizard-head`, `.wizard-brand`, `.wizard-dots`, `.dot`, `.is-on`, `.wizard-step`, `.wizard-question`, `.wizard-sub`, `.choice-grid`, `.choice-card`, `.is-picked`, `.choice-check`, `.choice-label`, `.choice-note`, `.wizard-foot`, `.wizard-note`, `.field`, `.field-label`, `.input`, `.input--area` |
| Ortak | `.btn`, `.btn--primary`, `.btn--ghost`, `.btn--danger`, `.btn-row`, `.empty`, `.empty-title`, `.empty-text`, `.kbd`, `.hint-line`, `.spinner` |

Satır içi `style` yalnız dinamik değer için: yüzde genişliği (`width`) ve masa konumu
(`left`, `top`). Başka satır içi stil yok.

## Dil

- Türkçe, sade cümle düzeni. Ekran başlıkları bir işi anlatır, süs değildir.
- Her dize `state`/`project` içinden gelir; uydurma veri yok. Örnek metin gerekiyorsa
  var olan alanı kullan.
- Standart eylemler: "Yeni proje", "Duraklat", "Sürdür", "Proje ayarları", "Gönder".
- Emoji yok. İkon yalnız `lucide-react` (16–18 px, `strokeWidth={1.8}`).

## Sınırlar

- Ajan yalnız kendi dosyasına yazar. `src/styles/*`, `src/api/*`, `src/App.tsx`,
  `src/components/layout/*`, `src/views/WorkspaceView.tsx` dokunulmaz.
- `npm install`, `npm run dev`, `npm run build` çalıştırılmaz. `npm run typecheck` serbest.
- Git komutu yok. Türkçe dışında metin yok.
