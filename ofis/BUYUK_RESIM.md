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
- Upstream güncelleme kuralı: çekirdek dosyalar upstream'de kalır, bizim değişiklikler
  küçük izole patch'ler + build-time overlay olarak kenarda durur; her upstream çekişi
  ayrı turda, çakışma listesiyle. Kimlik saçmak (her yere dokunmak) yasaktır.

### Faz 2 — Tasarımı bozmadan giydirme
- Dokunulmaz: `session-ui`, `ui`, `theme` tasarım dili, düzen, tipografi, bileşenler.
- Yapılır: uygulama adı/logo/ikon; Türkçe yerelleştirme; marka vurgusu yalnız
  tema tokenı üzerinden, yeni CSS icadı yok. Nokta atışları: kimlik
  `packages/desktop/electron-builder.config.ts` + `identity.ts` (appId, productName,
  protokol, ikonlar) — **updater feed URL'si mutlaka bizimkine çevrilir ya da kapanır,
  yoksa cihazlar upstream'den güncelleme çeker (en kritik tuzak)**; başlık/favicon
  `packages/app/index.html`; GUI teması `packages/ui` içindedir (`oc-2.json`) —
  `packages/theme` yalnız TUI içindir, oraya dokunmak yanlış kapıdır.
- Türkçe hazır: uygulama sözlüğünde `tr` tam (app + ui i18n), yalnız varsayılan dil
  Türkçe değil; ilk kurulumda dil tercihi tohumlanır (stored → navigator → en zinciri).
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
  eksik native bağ = paketleme faili. "TUI'siz CLI" yolu var ama desktop prod'da çalıştığı
  doğrulanmadı — Faz 1'de deneme maddesi, varsayım değil.
- Provider/model seçim akışları arayüzde sahibe gösterilmez; bağlama işi çekirdeğin
  (faz 6). Arayüzde "model seç" ekranı yok.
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
- Sıradaki tur: sahibin plan onayı → Faz 1 (fork iskeleti). Bu tur kod başlatılmaz.
