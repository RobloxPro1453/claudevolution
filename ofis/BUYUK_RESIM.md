# BÜYÜK RESİM — kanonik karar defteri (sahip beyanları, kalıcı)

> **Bu dosya tek kaynaktır.** Sahidin söylediği her önemli şey buraya, **aynı turda** işlenir.
> Yeni oturumda ilk iş: bunu okumak. Sahibe aynı şeyi ikinci kez sormak kural ihlalidir.
> Çelişen eski karar silinmez; altına "üstüne yazıldı: <tarih>" düşülür.
> İlgili belgeler: `HARNESS.md` (fork kararı), `SENARYO.md` (kullanım hâlleri), `DESIGN.md` (tarihsel kayıt).

---

## 1. Ürün ne?

Kendi **harness**'imiz: teknik olmayan sahibin sade Türkçeyle söylediği isteği, çalışan
masaüstü programına çeviren otonom yazılım ofisi. Sahip kod/motor/klasör/git/terminal/port/
hesap/anahtar bilmez ve bunlarla uğraşmaz. Sonuç: çift tıkla açılan **tek exe**, çevrimdışı,
veri sahibin yerel okunabilir dosyalarında (`Belgeler\<Proje>`), günlük yedek + geri dönüş.

## 2. Kilitli kararlar (tartışma kapalı)

1. **Taban: OpenCode fork edilir** (`anomalyco/opencode`, MIT). Arayüz ve sistem sıfırdan
   yazılmaz. **OpenCode'un tasarımı güzeldir — BOZULMAZ.** Bizim iş giydirmek: marka,
   Türkçe dil, tema tokenı, sade kullanıcı profili. (LibreChat elendi: kodlama harness'i
   değil, MongoDB'li web servisi ister; tek exe kısıtını bozar. Bu karar tekrar tartışılmaz.)
2. **Sıra: önce dış, sonra motor.** Arabanın önce dışını tasarlıyoruz: fork + arayüz +
   ürün akışı bitirilir. Çekirdek (niyet motoru, delegasyon, kota, evrim) **en son**,
   güçlü modellerle yapılır ve arayüze cuk diye oturtulur. Çekirdek işine erken dalmak yasak.
3. **Geliştirme döngüsü yok.** "Bugün şunu yaptım, yarın şunu yaparım" anlatımı yasak.
   Tek derin analiz → bitti sözleşmesi → **tek seferde nihai ürün**. Build/check turları
   programın içinde döner, kullanıcıya gün gün anlatılmaz. Tek istisna: aşırı karmaşık
   projede önceden ilan edilmiş kilometre taşları, her biri çalışan exe ile.
4. **Derin niyet analizi (psikolog düzeyi)** çekirdeğin kalbidir: sistem istenen şeyi
   araştırır, söylenmeyen beklentileri çıkarır (kim, neden, istenen his, neye sinirlenilir,
   "X gibi"nin hangi yanı), eksik noktaları kendisi tamamlar. Az ama akıllı soru: yalnız
   seçimi sahibe ait ve yanlış tahmini pahalı olanlar; "bilmiyorum" = güvenli varsayılan.
5. **Motor/model/kütüphane kullanıcıya sorulmaz.** "Hangi motor başlasın?" adımı kalktı,
   bir daha gelmez. Program seçer, tek cümleyle söyler.
6. **Serbest istek, hazır seçenek değil.** "İlk sürümde ne görünsün?" gibi sabit seçenekli
   formlar yasak; tek serbest metin kutusu var.
7. **Sunucu/port kullanıcıya yok.** Gömülü sunucu varsa da kullanıcı görmez; hesap,
   anahtar, localhost, kurulum sihirbazı yok.
8. **Kalite kapısı:** "bitti" ancak derlenip açılan, penceresi çizen, kendi kendini sınayan
   (`--self-test`) ve ekran görüntüsüyle denetlenen ürünle söylenir. Maket asla teslim değildir.
9. **Kimlik (09.12.2026 sahip kararı):** appId `com.claudevolution.desktop`
   (+ `.dev/.beta/.local`), ürün adı "Ofis". "Şimdilik" — ilk yayından önce değişirse buraya yazılır.
10. **Renk (09.12.2026 sahip kararı):** premium beyaz / grimsi. Vurgu rengi mavi değil,
    nötr gri basamaklardan gelir (mevcut gri ölçeğin hex'leri yeniden kullanılır, yeni hex icat edilmez);
    yüzeyler beyaz/grimsi premium hissi verir, kontrast kapıları aynen geçerli (metin ≥4.5:1, odak ≥3:1).
11. **Çalışma dalı (09.12.2026 sahip emri):** bu repo `main` dalında çalışılır; eski `evrim/*`
    dalları `main`'e girdiği için silindi. Her büyük iş öncesi lokal commit + tag (geri dönüş).
    Fork reposunda yamalar `evrim/ofis-giydirme` dalındadır (upstream çekişi için; kod oradadır, kararlar burada).
12. **Tasarım kuralı GÜNCELLENDİ (09.12.2026 sahip emri):** OpenCode artık şablondur;
    ona aşırı bağlı kalınmayacak. Hedef his: DeepSeek Harness iskeleti + iOS ayarında
    akıcılık (sol ray: marka, tam genişlik "Yeni oturum", proje/oturum listesi, altta
    profil/ayarlar; ortada büyük başlık + tek composer). Tasarım sancılı süreçtir:
    her piksel düşünülür, senaryolar psikolojik açıdan incelenir, mevcut UI/UX
    becerileri (ux-psychology, turkish-ui-copy, desktop-design, beautiful-ui, ui-review)
    kullanılır. "Yaptım oldu" yok; ekran görüntüsüyle denetlenir.
13. **"Bunu böyle biliyorum" adı KALDIRILDI (sahip reddi):** panelin adı **Kararlar**;
    beyan/jargon kelimeleri yok ("yerine geç" metni de yok, durumlar: Geçerli/Eski).
14. **Veri izolasyonu (sahip bug'ı):** Ofis, gerçek OpenCode ile aynı veri kökünü
    paylaşmayacak (sahibin "merhaba" denemesi gerçek OpenCode'da oturum açtı).
    Kök klasör `opencode` → `ofis`, DB adı da öyle; ilk yayından önce tek seferlik.
15. **Tema varsayılanı (sahip geri bildirimi):** ilk açılış **açık** premium beyaz;
    koyu tema kullanıcı seçerse sonra gelir (OS koyu diye uygulama koyu açılmayacak).
16. **İskelet ilkesi (09.12.2026 sahip sorusu üzerine netleşti):** Sistem zaten
    OpenCode/Claude/Codex/Antigravity kullanılsın diye yapıldı; Ofis fork'u gövde +
    arayüzdür, **ikinci motor değildir**. OpenCode'un ajan/araç/terminal/sağlayıcı/
    oturum altyapısı aynen kullanılır, tekrar yazılmaz. Bizim katman yalnız OpenCode'da
    OLMAYAN parçalardır ve plugin/ajan/cv-komutu yüzeylerinden bağlanır: niyet motoru +
    kapsama, bitti sözleşmesi + `cv check` kapısı, kota temposu/bekçisi, ders-evrim
    döngüsü, ucuz-yazar/güçlü-doğrular delegasyonu, sahip beyanı hafızası (tekrar
    anlatmama), Ahmet sade-dil katmanı. Faz 6 "çekirdek" bu anlamdadır.
    DeepSeek Harness (`refs/deepseek-harness-master`, MIT, developer preview,
    web-sunucu modeli) taban adayı değildir; tasarım/desene referanstır.
17. **Sıra + tek-exe üstüne yazıldı (10.12.2026 sahip emri "başla"):** Ofis artık motor
    v2 (fabrika planı, `docs/MOTOR_V2_PLAN.md`) bitmesi beklenmeden **paralel** ilerler;
    motor ve Ofis aynı oturumda koşar. Ofis tesliminde **tek-exe kısıtı kalktı** —
    paketli klasör (Electron `pack` çıktısı / kurulumcu) geçerlidir; madde 1'deki
    LibreChat elemesinin tek-exe gerekçesi düşer (MongoDB/web-servisi gerekçesi aynen
    geçerlidir, taban kararı değişmez: OpenCode fork, MIT). §1'deki "tek exe" hedef
    cümlesi bu maddeyle güncellenmiş sayılır.
18. **Frontend düzeltmesi (10.12.2026 sahip geri bildirimi):** Arayüz, DeepSeek
    Harness'ın FRONTEND düzeni esas alınarak baştan kurulur (proje-merkezli sol ray,
    tek sürekli composer, oturum yönetimi kullanıcıya kapalı, sistem oturumu/
    bağlamı kendi yönetir); backend OpenCode motoru olarak kalır ama **tamamen
    izole** kendi config/data köklerinde çalışır — sahibin gerçek OpenCode
    kurulumuyla sıfır paylaşım (ilk açılışta sağlayıcı/auth bir kez kopyalanır,
    sonrası bağımsız). "Tasarım bozulmaz" kuralı token/bileşen diline uygulanır,
    kabuk bileşimi yeniden kurulur; sıfırdan icat yok, mevcut bileşenlerle desen
    uygulanır. Madde 16'nın backend kararı aynen geçerlidir.
19. **Mimari düzeltme (10.12.2026 sahip emri — madde 16/18'in fork yorumu üstüne yazıldı):**
    Ofis bir harness ve bir sohbet programı DEĞİLDİR; birleştiren bir YÖNETİM
    programıdır. Kendi ajanı/modeli yoktur, "merhaba" demez. Akış: "Yeni proje" →
    motor mülakatı (az soru, seçenekli, "bilmiyorum" = güvenli varsayılan) → iş
    çalışanlara verilir → yönetim panelinden izlenir (kim ne yapıyor grafiği,
    durumlar, kota) → arada küçük yönlendirme kutusu ve görsel geri bildirim →
    bitince teslim kartı + "Uygulamayı aç". Çalışanlar harness'ların kendileridir
    (Claude Code, Codex, Antigravity, OpenCode — her biri kendi ajan sistemiyle;
    OpenCode artık gömülü motor değil, işçilerden biridir); beyin claudevolution
    motorudur (niyet, filo/kota seçimi, delegasyon, beyan, check kapıları).
    OpenCode fork'u taban olmaktan çıkar (arşiv/referans olarak durur); yeni
    iskelet hafif bir kabuk + motor CLI köprüsüyle kurulur. Gerekçe: fork'un
    gövdesiyle savaşmak (yüzeyleri tek tek temizlemek) yerine, hiç gerekmeyen
    kodu taşımamak. Tasarım sistemi (tokenlar/tema) yeni kabuğa aynen taşınır.
20. **Ürün barı (10.12.2026 sahip emri):** Tek-exe sınırı ve performans pornosu kalktı.
    Bar: köklü enterprise uygulamalar kadar iyi görünen ürün. Bileşen setini biz
    gömmeyiz; ajan işine yarayan olgun (MIT/Apache) seti webden bulur, seçer,
    kurar. Öncelik hız ve kalitedir; kısıtlar modeli boğmayacak. Bu bar motorun
    `cv check`inde de geçerlidir (K40: single-exe danışmadır, kapı değildir).

## 3. Reddedilenler (tarihsel kayıt — geri gelmez)

- Koyu cam (glassmorphism) tasarım: sahip "AI slop" dedi, reddetti (mor-camgöbeği gradyan,
  buzlu cam, her yüzey aynı kart). `ofis/src` altındaki Tauri+React prototip bu yüzden ölüdür;
  taban değil, en fazla ders/referanstır.
- "Ofis katı / masalar / Başmimar" dekoratif metaforu; 5 adımlı yeni-proje sihirbazı;
  motor seçim ekranı; sabit özellik seçenekleri.
- 12 oturum / 30 günlük Ahmet "geliştirme döngüsü" anlatımı (`SENARYO.md` başındaki düzeltmeye bak).
- Sıfırdan arayüz yazmak; tasarımı "iyileştirmek" adına icat çıkarmak.
- DeepSeek'in parçalı yazması: onlarca paragrafı parça parça not edip büyük resmi göremedi.
  Bu dosya o hatanın tekrarını önlemek içindir.

## 4. Tekrar anlatmama protokolü (bu oturumda da geçerli, harness'te de çözülecek)

Problem: sahip aynı kararı defalarca söylemek zorunda kalıyor; parçalar sohbet/notlara
dağılıyor, yeni oturum/ajan bütünü göremiyor.

Şimdiki çözüm (bu dosya):
1. Sahip bir beyan/karar söylerse **aynı turda** buraya ilgili maddeye işlenir; sohbette bırakılmaz.
2. Her oturumda ilk okuma: bu dosya → sonra konu ilgiliyse `HARNESS.md` / `SENARYO.md`.
3. Yeni karar eskiyle çelişirse eski silinmez, yanına "üstüne yazıldı (<tarih>): <yeni>" yazılır.
4. Ajan, sahibe "kabul ettim ama sonra unutur" türü söz vermez; yazdıysa söyler, yazmadıysa yazar.

Harness'te çözülecek hâli (çekirdek fazı): sahip beyanı → aynı turda karar defterine →
oturum başı otomatik okuma → çelişki tespiti → kullanıcıya tekrar sormama. Arayüzde bu
davranışın yeri: kararların listelendiği sade bir "Bunu böyle biliyorum" yüzeyi ve
oturum açılışında özet satırı (faz 4'te tasarlanır, faz 6'da motor bağlanır).

Mevcut durumun teşhisi (envanter 09.12.2026): bugün oturum başında bağlama giren hiçbir
kanca yok (yalnız kota bekçisi kancaları var); hafıza yalnız otonom çevrimde
(`cycle begin`) damıtılıyor, düz sohbette söylenen beyan oturum kapanınca kayboluyor.
Ürün projelerinde kanonik insan-okur defter mevcut `docs/VISION.md`'deki "Sahibinin
kararları" bölümüdür (kimlikli, tarihli, üstü çizilerek üstüne yazılır) — bu dosya
(`BUYUK_RESIM.md`) ürünün kendi geliştirme defteridir; ikisi aynı biçime uyar.
Makine defteri sözleşmesi faz 5'te kilitlenir: eklemeli `.evrim/beyanlar.jsonl`,
tek yazma noktası `cv statement add`, açılışta yürürlüktekilerin özeti (en çok 20),
yazım başarısızsa outbox kuyruğu. Arayüz dosyaya doğrudan yazmaz; yalnız
listele/ekle/yerine-geç çağırır, "üstüne yaz" diye bir işlem yoktur.

## 5. Yol planı — dıştan içe

### Faz 0 — Büyük resim + kalıcı not (BU TUR)
- Bu dosya. `HARNESS.md`'den buraya işaret. Alt ajan taramaları (kararlar, hafıza zinciri,
  OpenCode anatomisi, ölü kod, tasarım kuralları) sonuçları buraya ve plana işlenir.

### Faz 1 — OpenCode fork iskeleti (sonraki tur, ilk iş)
- Sabit upstream sürüm/tag'a sabitle (hareketli dal yok); fork'un yeri sahibine sorulur
  (ayrı repo önerilir — repo ~800 MB, exe ~265 MB; monorepo buraya gömülmez).
  Önerilen pin: **v2.4.6** (8 Ara 2026) — v2.5.0 bugün çıktı, bir patch ıslanma payı bırak.
- **v2 anatomisi (v1 varsayımları geçersiz):** `packages/opencode` diye paket yok;
  `core`/`server`/`cli`/`client`/`protocol` ayrı. Masaüstü **Electron** (Tauri değil,
  2026'da geçildi), araç zinciri **Bun 1.4.4** zorunlu, Rust gerekmez.
- Tuzak: `prod` kanalında desktop build, hazır derlenmiş CLI ister — önce
  `packages/cli` derlenir. Gömülü servis sidecar daemon olarak yaşar (app kapansa da),
  sabit port + diske kalıcı rastgele parola; parola kullanıcıya/renderer'a hiç görünmez.
- Lisans/atıf dosyaları korunur (MIT, "Copyright (c) 2025 opencode";
  `THIRD_PARTY_NOTICES.md`'ye işlenir). "OpenCode" adı/logo bu üründe kullanılmaz.
- Hiçbir şey değiştirmeden **derle + açıldığını kanıtla**. Kanıt yoksa ilerleme yok.
  Durum (09.12.2026, saldırı dalgası): klon `../opencode-ofis` v2.4.6 temiz ✓,
  Bun 1.4.4 kullanıcı düzeyine kuruldu ✓, `bun install` ✓ (1.550 paket),
  CLI build ✓ (windows-x64-baseline, ~276 MB), desktop build (dev kanalı) ✓,
  pack ✓ (`OpenCode Dev.exe` ~247 MB + gömülü CLI). Açılış kanıtı: paketlenmiş exe
  başlatıldı, süreçleri yaşadı (ekran görüntüsü kapısı hâlâ açık — CDP yalnız
  debug/beta'da; bu oturumda GUI açılışı sunucuyu iki kez kopardı, görüntü kanıtı
  kontrollü yolla kapanacak). Fork dalı: `evrim/ofis-giydirme` (tag HEAD'inden).
  Not: dal adı CLI kanalına sızıyor (kanal = dal adı) — kimlik yaması bunu da kapatır.
- Upstream güncelleme kuralı: çekirdek dosyalar upstream'de kalır, bizim değişiklikler
  küçük izole patch'ler + build-time overlay olarak kenarda durur; her upstream çekişi
  ayrı turda, çakışma listesiyle. Kimlik saçmak (her yere dokunmak) yasaktır.

### Faz 2 — Tasarımı bozmadan giydirme
- Dokunulmaz: `session-ui`, `ui`, `theme` tasarım dili, düzen, tipografi, bileşenler.
- Yapılır: uygulama adı/logo/ikon; Türkçe yerelleştirme; marka vurgusu yalnız
  tema tokenı üzerinden, yeni CSS icadı yok. Nokta atışları: kimlik
  `packages/desktop/electron-builder.config.ts` + `identity.ts` (appId, productName,
  protokol, ikonlar) — **updater feed URL'si mutlaka bizimkine çevrilir ya da kapanır,
  yoksa cihazlar upstream'den güncelleme çeker (en kritik tuzak)**. Kapatma tarifi
  (şartnameyle kesinleşti): üç `publish` kaldırılır **ve** `script/pack.ts`'teki
  `writeUpdateConfig` de kaldırılır (yoksa `--dir` paketine beslemesiz dosya yine
  yazılır); kanıt = paketlenmiş çıktıda `app-update.yml` YOK. Başlık/favicon
  `packages/app/index.html`; GUI teması `packages/ui` içindedir (`oc-2.json`) —
  `packages/theme` yalnız TUI içindir, oraya dokunmak yanlış kapıdır.
- Türkçe (düzeltme, şartnameyle sayıldı): sözlükte `tr` var ama **396 anahtar eksik**
  (app 378 + ui 18, ~%18); eksik anahtar İngilizce base'e düşer, çökme yok. Backfill
  ayrı iştir, bloklayıcı değil. Varsayılan TR: stored'a seed **yazılmaz**; fallback
  sırası statteless değiştirilir (`language.tsx` iki satır: stored yoksa "tr") +
  masaüstü startup'ta sözlük önden yüklenir (EN flaşı olmasın). Kullanıcı sonra EN
  seçerse stored kazanır; depo silinirse TR'ye döner.
- appId kararı ilk yayından ÖNCE verilmeli (sonra değişirse kullanıcı verisi yetim kalır):
  öneri `com.ofis.desktop` (+ `.dev/.beta/.local`), productName "Ofis", protokol `ofis://`
  (kayıt + main + ayrıştırıcılar birlikte). Sahip alan adını değiştirirse ilk derlemeden önce buraya yazılır.
- Tema tuzağı: yalnız `palette` rengi v2 vurgusunu değiştirmez — `oc-2.json`'daki
  `v2Overrides` mavi basamaklarını kilitliyor; marka yalnız vurgu basamaklarından
  (light 500/600/700, dark 300/400/600 + weak yüzey + swatch) değişir, durum renkleri
  ve nötr omurga sabit. Light odak halkası bugün zaten 2.73:1 (< 3:1) — marka
  basamağı seçiminde kötüleştirilmeyecek, düzeltilirse 1-3 öncelik hakkından gider.
  Marka tohumu rengi sahibin/importun seçimidir; hex icat edilmez.
- Varsayılan profil "sade": geliştirici panelleri (terminal, diff, kod editörü, ayar
  labirenti) Ahmet profilinde gizli; uzman görünümü ayarda. Gizlemek ≠ silmek.
- Doğrulama: her ekran ekran görüntüsüyle; upstream UI dosyalarında istenmeyen diff = hata.
- Tasarım kuralları (mevcut beceriler tarandı, 09.12.2026): upstream marka/bileşen/token
  korunur; ekrana yeni `#hex`/piksel/radius/gölge icat edilmez, yeni sayı ölçeğe eklenir;
  iki tema + kontrast (metin ≥4.5:1) + odak halkası + gerçek Türkçe glif denetimi yapılır;
  tek vurgu rengi, tek birincil iş; Türkçe metin aynı terimle, kısa fiil butonla, suçlamasız
  hata diliyle (`turkish-ui-copy-tr`). En fazla 1-3 öncelikli düzeltme, sonra yeniden tasarım yok.
- Bu fazda YASAK: sıfırdan token/palet/font/layout icadı, hero/gradient/glass/glow/blur,
  her içeriğe aynı kart, ALL-CAPS eyebrow süsü, başlıkta tek kelimeyi vurgulama, uydurma logo,
  emoji/ASCII-ok ikon, çalıştırıp görmeden görünüş iddiası, kendi işini kendin puanlamak.
  Psikoloji ilkeleri yeni ölçü/akış türetmez; yalnız mevcut etiket-durum görünürlüğünün süzgecidir.

### Faz 3 — Gereksizi at (budama, silmeden)
- Desktop exe için gerekmeyen paketler build/yayın dışına alınır (TUI ürüne girmez);
  silme son çare — silmek upstream güncellemeyi öldürür, tercih: gizle > build dışı bırak > sil.
  Protokol istemcisi üretilmiş kod sayısı yapılır: endpoint/paket silme zincirleme bozar;
  eksik native bağ = paketleme faili. "TUI'siz CLI": build-node yolu da TUI'yi bundle'a
  alıyor (dinamik import) ve isim uyumsuz — varsayılan **Bun CLI kalır**; TUI'siz varyant
  ancak stub-adapter deneyi kanıtıyla (overlay patch sıra: vite alias stub > handler
  kaldırma > dep çıkarma). İlk aşamada workspace'ten paket çıkarma YOK (lockfile herkesi etkiler).
- Provider/model seçim akışları arayüzde sahibe gösterilmez; bağlama işi çekirdeğin
  (faz 6). Arayüzde "model seç" ekranı yok. **Sıralama tuzağı:** tetikleyiciler,
  gömülü sunucunun hazır modeli bağlanmadan kapatılırsa kullanıcı kilitlenir —
  kapatma, çekirdek bağlamasından sonra; o zamana dek sade profilde yalnız görünürlük
  azaltılır. Diyalog kodları silinmez (lazy, tetiklenmezse yüklenmez).
- Gizleme mekanizması (şartnameyle kesinleşti): yan paneller app içinde değil
  gui-plugin; sade profil = `gui-plugins` compose listesinden çıkarma (renderer + main
  birlikte; terminal/file/review/browser/sources/btw/details/context/goal/pairing/debug)
  + aynı patch'te Electron menü öğesi ve yan-panel düğmesi (yoksa sahte işlevli düğme).
  Ayar sekmeleri: shortcuts/projects/workspaces/providers/models/extensions/servers
  gizli (+ derin link yönlendirmesi), experimental tek satır `false`, general'da yalnız
  terminal/shell satırları elenir. Dokunulmaz çekirdek: composer, timeline + satır içi
  diff'ler, soru/izin dock'ları, shell paneli, kota-aşımı dialogları, ilk-bağlantı
  fallback ekranı, lisans bildirim yüzeyi.
- Ölü `ofis/` prototipinden taşınacaklar (envanter 09.12.2026, `src` ~3.530 satır ama
  ~%64'ü atılacak CSS + demo veri): KEEP yalnız kavram/akış — proje fazları
  (running/waiting/paused/done), "cevap verince iş kaldığı yerden sürer" akışı,
  bitince özet/geniş sohbet. DROP: cam CSS'in tamamı, `mockClient` sahte verisi,
  5 adımlı sihirbaz, masa metaforu, sahte yüzde/gün/kota sayıları, Tauri kabuğu.
  REFERENCE-ONLY: composer mikro-davranışları (Enter gönderir, ek çipi), duraklatma
  kavramı, açılış hata ekranı deseni. Bu seferin yasakları: sorulup cevabı çöpe giden
  karar (ölü motor seçimi), sahte işlevli düğme, uydurma yüzde, stringly-typed cevaplar,
  kanıtsız "bitti" (kapı: derle + aç + self-test + görüntü).

### Faz 4 — Ürün akışı (dışarıdan görünen davranış)
- Açılış: solda projeler/oturumlar (upstream workspace/session listesi aynen), sahnede tek
  büyük serbest metin kutusu: "Ne yapmak istiyorsun?"
- İstek sonrası: ilerleme upstream session/subagent olaylarından okunur; kullanıcı beklemez,
  beklemeyi de bilmez (arka planda sürer, bitince haber verir).
- Bitince: tek exe + özet ekranı; verisi `Belgeler\<Proje>`, yedeği ve geri dönüşü görünür.
- Sonraki istekler: aynı sohbete yazılır (düzeltme/ekleme → yeni sürüm), döngü anlatısı yok.
- "Bunu böyle biliyorum" yüzeyi: karar defterinin sade görünümü (faz 0 protokolünün yüzü).
- Eşleme bulguları (şartname, 09.12.2026): akışın gövdesi upstream'de aynen var —
  açılış draft'ı (`/new-session` composer), ilerleme (timeline + todo kapsülü +
  StatusLane), soru dock'ı (`session-question-dock`, FormInfo alanları).
  Yamalar küçük ve izole: placeholder tek satır TR; soru varsayılanını ön-seçen
  tek fonksiyon patch'i (`question-machine`); "intent kartı" = question formunun
  ilk alanının metni (Doğru/böyle yap — Değiştirmek istiyorum); teslim = yeni builtin
  gui-plugin `ComposerPill` ("Raf hazır": Aç / Klasörü göster / Yedeğe dön);
  karar paneli = `TitlebarItem` → SettingsPage (her beyan bir satır).
  `session-ui` ve `ui`'a dokunulmaz; iki yeni yüzey de upstream plugin genişlemesinden.
- **Açılış hissi (sahip sketch'i, 09.12.2026 — nihai karar değil, his referansı):**
  sol panelde "+ new project" ve proje listesi, en altta hesap/profil+ayarlar;
  ortada **kutusuz**, güzel fontlu büyük "Ne yapmak istersiniz?" yazısı, altında chat textbox'ı.
  Geçişte yazı güzel animasyonla kaybolur, textbox yukarı çıkar.
  Standart: **iOS ayarında** akıcı/spring animasyon, milimetrik yerleşim, küçücük
  detayların hoşluğu; bütün arayüz responsive, smooth, oynak. (Sketch görseli sohbetten
  geldi; diskte `image.png` bulunamadı, betimleme buraya işlendi.)

### Faz 5 — Çekirdek sözleşmesi (arayüz ↔ motor arayüzü, koda dökülmeden)
Arayüzün bugün mock/sahte olaylarla hazır duracağı sözleşme. Çekirdek faz 6'da bunu doldurur:
- `intent_card`: "Anladığım şu" özeti + söylenmeyen beklentiler listesi (kapsama tablosu).
- `smart_questions[]`: en çok 7, seçenekli, varsayılanı işaretli; "bilmiyorum" geçerli.
- `progress`: adım/adım durum (upstream session event'leriyle aynı kanaldan).
- `check_result`: derleme + ekran görüntüsü + self-test adımları geçti/kaldı tablosu.
- `deliverable`: nihai exe yolu + veri klasörü + yedek bilgisi.
- `decision_log`: sahibin kalıcı beyanları — makine defteri eklemeli `.evrim/beyanlar.jsonl`
  (`{id, kind, actor, status, supersedes, source{oturum,tur,kanal}, confidence}`), insan-okur
  türevi `docs/VISION.md` "Sahibinin kararları" bölümü (tek yön: jsonl → md). Çekirdek sözleşmesi:
  harness her turda `statement.candidate` önerir, motor tur kapanmadan `cv statement add`
  ile yazar (idempotent), başarısızsa outbox'a düşer; açılışta yürürlüktekilerin özeti
  (en çok 20) bağlama girer, kanca yoksa `cycle begin` `KARARLAR:` bloğuna düşer.

### Faz 4b — Ekran kontrol listesi (envanter 09.12.2026)

Harness ekranları (fork arayüzü, kanıt = ekran görüntüsü + yasak yüzey taraması negatif):
- **A1 Açılış:** sol rayda projeler/oturumlar, sahnede tek serbest kutu; menü/şablon/tür/
  motor/model/port/hesap yok. **A2 "Bunu böyle biliyorum":** yürürlükteki beyanlar özeti
  (en çok 20), yalnız listele/ekle/yerine-geç. **A3 "Anladığım şu":** niyet kartı + kapsama
  satırları, onay sihirbazı yok. **A4 Akıllı sorular:** toplam ≤7, 1-3'lük parti, varsayılan
  işaretli, "bilmiyorum" geçerli (8. soru üretilemez — sayaç kanıtı).
- **A5 İlerleme:** sade durum satırları, uydurma yüzde/gün yok, kapatınca da sürer.
  **A6 Bildirim:** tek "hazır, açayım mı?" bildirimi. **A7 Sohbet:** sonraki istekler aynı
  sohbete; görüntü eki + tek cümle; hata savunmasız söylenir. **A8 Teslim:** tek exe + Aç,
  veri klasörü/yedek/geri-dönüş görünür, kapanış özeti; internet kapalıyken açılır.
  **A9 Sade profil:** terminal/diff/editör/ayar labirenti/provider seçimleri gizli (silme yok).
  **A10 Giydirme:** markamız, "OpenCode" adı/logosu yok, ilk kurulumda TR, upstream güncelleme
  istemi kullanıcıya hiç çıkmaz.

Üretilen ürün ekranları (örn. Raf'ın kitap/müşteri/grafik ekranları) harness'e eklenmez:
baştan **kabul maddesidir** (A3) ve teslimde `check_result` kanıtıyla doğrulanır.
Çekirdek maddelerinin (niyet, kapsama, soru seçimi, yedek, beyan motoru, `cv check`,
delegasyon/kota, veri çıkarma, arka plan) arayüzde şimdilik yeri ve sözleşmesi sabittir;
içi faz 6'da dolar, ekranlar değişmez.

### Faz 6 — Çekirdek (en son, güçlü modellerle)
- Niyet motoru + derin analiz, bitti sözleşmesi/kapsama, ucuz-model delegasyonu,
  `cv check` görsel denetimi, kota bekçisi, ders/evrim döngüsü: OpenCode üstüne
  claudevolution katmanı olarak biner; arayüz değişmez, sözleşme (faz 5) doldurulur.
- Kalıcı-beyan özelliği burada gömülür: beyan → defter → oturum başı → çelişki işareti.
- Bu fazda planlama/denetim güçlü modele, alt işler ucuz modele; yazan ≠ onaylayan.

## 6. Çalışma düzeni

- Alt ajan kullanımı serbest, üst sınır 10; paralel tarama/audit işleri alt ajanlarda,
  yazma tek elde (dosya sahipliği; ortak dosyalar önce dondurulur — `PARALEL.md` dersi).
- Pakete değişiklik: `evrim/<ad>` dalı → `cv evolve` (bench + gizlilik). `bench/` dokunulmaz.
  (Üstüne yazıldı 09.12.2026, §2 madde 11: `ofis/` ürün kararları/belgeleri bu depoda doğrudan `main`'de
  işlenir; paket çekirdeği — `core/ bin/ skills/ templates/ bench/ package.json .github/` — madde 11
  kapsamı dışındadır, `evrim/*` + `cv evolve` disiplini aynen geçerlidir.)
- Her faz kanıtla kapanır: derleme çıktısı + açılan exe + ekran görüntüsü. Kanıtsız "bitti" yok.
- Bu dosya her tur güncellenir; plan değişirse önce burası değişir, sohbet sonra.

## 6b. Kaynak haritası ve çözülen çelişkiler (envanter 09.12.2026)

- Öncelik sırası: bu dosya (ürün kararları) > `PROMAX_CLAUDE_PLAN.md` §2b ERRATA
  (raporla çelişirse ERRATA geçerli) > `HARNESS.md`/`SENARYO.md` > `PROGRESS.md` (günlük, karar değil).
- ProMax'in 21 kilitli kararı paket için geçerlidir; bu ürünle ilgili olanlar: sade dil,
  baştan kilitli bitti sözleşmesi + tek exe, premium müşteri (yolu sistem çizer), hibrit
  bütçe + ana modele devir, veri kayıpsız güncelleme, kota bekçisi şartı (önceki döngü
  %100'e dayanıp öldüğü için), az-ama-akıllı soru + kabul maddesine bağlama şartı.
  "Masaüstü işleri %80-90 Rust" kararı, **kullanıcıya üretilecek uygulamalar** içindir
  (çekirdek fazı `cv stack`); bu harness'in kendi arayüzü OpenCode fork'udur — çelişki değil,
  ayrı katmanlar.
- Çözülen çelişki 1 — soru sayısı: SENARYO'daki "oturum başına en fazla iki soru" ile
  niyet motorundaki "toplam en çok 7, 1-3'lük partiler" çelişiyordu. Kanonik kural:
  günlük oturumlar olmadığı için ölçü **toplam**dır — yalnız sahibe ait ve yanlış tahmini
  pahalı sorular, en çok 7, "bilmiyorum" = güvenli varsayılan.
- Çözülen çelişki 2 — "ajan tasarım yapmaz" sınırı: bu ürün için geçerli hâli,
  upstream OpenCode tasarımı üstünde icat yapmamaktır (faz 2 yasağı). Sistemin
  stil/maket seçmesi kuralı ürünün **ürettiği** uygulamalara aittir (çekirdek fazı),
  harness arayüzünün giydirilmesine değil.
- Hâlâ açık (sahip söylemedikçe açılmayacak): fork'un repo yeri, ilk dilimin kapsamı.
  Taban (OpenCode) ve sıra (önce arayüz) kapalıdır.

## 7. Durum anı (09.12.2026)

- Yön: OpenCode fork, tasarım aynen, önce arayüz (`ofis/HARNESS.md` kararı + bu dosya §2).
- Yapılanlar: `SENARYO.md` düzeltme bandı + zorunluluk 11–13; `HARNESS.md` LibreChat elemesi;
  bu dosya açıldı.
- 5 alt ajan taramasının beşi de bitti, hepsi bu dosyaya işlendi: tasarım kuralları (Faz 2),
  ölü ofis kodu (Faz 3), dağınık kararlar (§6b), hafıza zinciri (§4 + Faz 5),
  OpenCode anatomisi (Faz 1-3 düzeltmeleri: v2 paketleri, Electron, Bun, updater tuzağı).
- Temizlik (09.12.2026, sahip emri): ölü Tauri cam prototipi silinmeden
  `arsiv/2026-12-09-tauri-cam-prototip/` altına taşındı (gerekçe: `arsiv/README.md`);
  `ofis/` kökünde yalnız kanonik belgeler kaldı. Lokal geri dönüş tag'i:
  `checkpoint-20261209-temizlik` (push edilmedi).
- Sahip onayı geldi: şimdi saldırı — önce arayüzü bitir, motora dokunma.
  Fork konumu: repo dışı kardeş klasör `../opencode-ofis`, pin v2.4.6.
- Saldırı dalgası 1 BİTTİ (10/10 ajan şartnamesi bu dosyaya işlendi). Faz 1 zinciri:
  klon ✓ Bun ✓ install ✓ CLI ✓ desktop ✓ pack ✓ açılış-süreç kanıtı ✓
  (ekran görüntüsü kapısı açık — CDP yalnız debug/beta; GUI açılışı bu oturum
  sunucusunu iki kez kopardı, görüntü kontrollü yolla kapanacak).
- Dalga 2 TAMAMLANDI (fork commit `dfaf9a07`, dal `evrim/ofis-giydirme`):
  kimlik `com.claudevolution.desktop` + Ofis adı, updater kapalı (pakette
  `app-update.yml` YOK kanıtı ✓), TR varsayılan + placeholder, gui-plugin gizleme
  listesi (terminal/file/review/browser/sources/btw/details/context/goal/pairing/
  debug/ssh/wsl/microsoft-office), teslim hapı (gizli; Faz 6 olayı açacak) +
  "Bunu böyle biliyorum" paneli, ayar/composer sade profil gizlemeleri
  (`OFIS_SIMPLE_PROFILE`), premium beyaz/grimsi vurgu (kontrast kanıtlı),
  soru varsayılanı ön seçimi, açılış başlığı+animasyonu, Ofis ikon seti, lisans yüzeyleri.
  Kanıtlar: hedefli testler yeşil (desktop 36, ui 66, app 49+21), app tsc temiz,
  gui-plugins typecheck temiz, desktop build+pack temiz (`Ofis Dev.exe`).
- Ekran görüntüsü kapısı KAPANDI (09.12.2026): beta paket + CDP ile Home ve
  yeni-oturum çekildi (`kanitlar/2026-12-09-beta/`, PNG'ler yerelde gitignore'lu).
  İlk çekimde görülen üç kusur düzeltildi ve tekrar çekildi: başlık+placeholder
  tekrarı (placeholder boşaldı), composer "Build" seçici (sade profilde gizli),
  Home sol listesindeki Automations (gizli; görsel tekrarı draft'a geri döndüğü
  için çekilemedi, kod+tsc kanıtı var). Fork ek commit: `91e81a4d`.
- Düzeltme turu (09.12.2026 sahip geri bildirimi, fork `b3ac760f`): hover'da beliren
  "Default" variant seçici sade profilde kaldırıldı (hover çekimiyle kanıtlı);
  başlık 20px tokenı aşılarak büyütüldü (clamp 30-44px, 670 ağırlık — sahip kararı);
  sol panel sade profilde varsayılan açık (asıl kapı tabLayout dikey varsayılanı +
  kabuk zorlaması; `sidebar.opened` legacy alanmış). E2E yardımcıları/spec'leri
  sade profile uyarlandı. Çekimler: `kanitlar/2026-12-09-beta/04-06`.
  Splash takılması kök sebebi bulundu ve düzeltildi: gömülü CLI dal adından kanal
  türetip `service-<dal>.json` yazıyordu, masaüstü `service.json` arıyordu (buluşamama
  döngüsü); CLI artık beta kanalıyla derleniyor + servis portu Ofis'e özel (0x70e1).
  Ekran kanıtı: `kanitlar/2026-12-09-beta/08-10` (sol panel, Ofis menüsü, Kararlar).
  Başlık fontu (sahip geri bildirimi): upstream Inter/Arial hissi reddedildi;
  başlık artık **DM Sans** (OFL, repoya gömülü woff2, 500 ağırlık, clamp 32-48px) —
  fork `dc4d1511`, çekim `07-acilis-dm-sans.png`. Exe teslimi: masaüstünde
  `Ofis` klasörü + `Ofis.lnk` kısayolu (beta paket, updater kapalı).
- Açık kapılar: e2e koşusu (seçici uyarlaması yapıldı, tam koşu henüz yok),
  (prompt-project/worktree), TR backfill 396 anahtar, oc-2 state kontrast borcu
  (success 3.97/warning 2.35, upstream), upstream release scriptleri
  (`.github/release/*` eski artifact adlarıyla — kullanılmıyor, dokunulmadı),
  başlık 20px token sınırı (büyütmek ayrı token kararı).
- Ana dal düzeni (09.12.2026 sahip emriyle): `main`'e fast-forward ile geçildi,
  birleşmiş 13 eski dal silindi; `cv/T-001`/`cv/T-003` worktree'leri git validation
  hatası yüzünden yerinde bırakıldı (commitleri `main`'de, kayıp yok).
  Lokal tag: `checkpoint-20261209-anadal`; push yok.
- Sıradaki tur: sahibin plan onayı → Faz 1 (fork iskeleti). Bu tur kod başlatılmaz.
- MOTOR v2 (10.12.2026): 52 motor paketi tek oturumda koşulup `evrim/v2-entegrasyon`da birleştirildi; Ofis O1–O10 paketleri fork dalına ayrı entegrasyonla girecek (O3 e2e koşusu sürerken). Tek-exe kısıtı kalktı (madde 17): O4 beta pack klasör teslimi + ekran kanıtları hazır.
- Ofis birleşimi (10.12.2026): O1–O10 + W1 (tam izolasyon) + W2/W8 (marka) + W3 (Kararlar ikonu) + W7/W7b (i18n) + W4 (proje-merkezli kök kabuk) + W5 (proje görünümü) `evrim/ofis-giydirme`ye birleşti; typecheck temiz. Final pack + ekran kanıtı bu dalda alınacak.
- Ofis canlı deneme (10.12.2026): beta pack yeni kabukla açıldı — sol rayda marka/Yeni proje/Projeler, merkezde "Ne yapmak istiyorsunuz?" + Proje seç; oturum/Ana Sayfa yüzeyleri yok, izolasyon nedeniyle kullanıcının OpenCode oturumları görünmüyor. Kalan küçük kusurlar: hero'da makine adı sızıntısı ve hata sayfası upstream metinleri (W9'da).
