# Tuzaklar — pitfall derslerinin tek evi

Bu sayfa yalnız **yaşanmış** dersleri toplar; her madde kaynağını gösterir, kaynaksız madde girmez. Yeni ders önce ait olduğu kayda (`docs/PROGRESS.md`, kod yorumu vb.) düşer; buraya özeti ve kaynağıyla gelir.

## Kota ve koşu

- **Limit %100'e dayanırsa tur ölür ve uyanış planlanamaz.** Kapı tavsiyeyse kimse durdurmaz: önceki döngü kotayı yakıp öldü, bekçi/kanca zorlaması eklendi. — Kaynak: `core/autonomy/gates.js:11-12`; `docs/PROGRESS.md` 2026-11-21 (K39).
- **"Yük" tek anlam taşımalı.** Ham token toplamı, cache-okumalı oturumu dolu gösterirken gerçek sayaç düşük (tersi de olur); ağırlıklar config'de tek kaynak, bilinmeyen model en pahalısı sayılır. Kalibrasyon öncesi varsayılan sınır %31 gösterirken sayaç %90'daydı. — Kaynak: `core/metrics/blocks.js:13-18`; `docs/PROGRESS.md` 2026-11-21 (K39).
- **Şerit oturumun arka-plan işi yapılırsa oturumla ölür.** Şeritler ayrık (detached) süreçtir; pid kayıtları süreçten uzun yaşar. — Kaynak: `core/delegate/lanes.js:2-3` (ders 1); `core/autonomy/recover.js:31`.

## Dosya, süreç, Windows

- **Atomik rename iki süreci korumaz.** İkisi eski sürümü okursa ikinci yazan ilkininkini geri alır; süreçler arası kilit gerekir. — Kaynak: `core/lib/filelock.js:2-6`.
- **Kabuksuz spawn'da `npm` bulunamaz (ENOENT), süreç ağacı öldürmezse uygulama koşmaya devam edip build çıktısını kilitler.** Windows'ta `.cmd` shim yorumlayıcısıyla doğrudan başlatılır; ağaç `taskkill /T` ile öldürülür (Atlas'ta 5 iş kilitlendi). — Kaynak: `core/lib/process.js:42-44`; `core/delegate/agent.js:56,59-60`.
- **`cmd` üzerinden argüman sınırı:** satır sonu reddedilir, `%` genişlenir, satır kesilir; shim'i yorumlayıcısına çözmek gerekir. — Kaynak: `core/lib/process.js:3-5`.
- **Durmuş araç çağrısı sonraki isteği bozar.** Thinking açıkken eksik `reasoning_content` bir sonraki isteği 400 yapar; kesilen tool-call'a "koşmadı" cevabı verilir. — Kaynak: `core/delegate/agent.js:490-496`.
- **Okunamayan config "boş" değildir.** Varsayılanlara sessizce düşmek güncellemede sahibinkini ezer; güncelleme durur, önce yedek+geri alma. — Kaynak: `core/cli/migrate.js:9-13`; `docs/PROGRESS.md` 2026-11-21 (K33).
- **Olmayan dalın git-log hata metni "ileride commit" sayıldı.** Hata çıktısı kanıt değildir; kod ve metin birlikte bakılır. — Kaynak: `core/delegate/agent.js:738` (ders 2).

## Ölçüm ve "bitti"

- **"En yeni program" uygulama değildir.** Test binary'si ya da build script'i başlatıldı; check yalnız projenin bildirdiği programı koşar ve derleme sırası doğrudur. — Kaynak: `core/check/program.js:1-3`; `docs/PROGRESS.md` 2026-11-21 (ProMax M4).
- **Varsayılan emir değildir.** Sahibin açık sözü ("tauri/egui ile") varsayılanı ezer; istekteki hazır kalıp da öyle. — Kaynak: `core/stack/stack.js:16`; `core/intent/intent.js:6`.
- **Ölçümü değiştirerek geçmek (Goodhart).** Testi silmek/gevşetmek, `bench/`'e dokunmak, sayı azaltmak kapı ihlalidir; bozuk test dosyasını sessizce atlamak da bütün takımı gizler — koşucu artık atlamıyor. — Kaynak: `docs/PROGRESS.md` 2026-11-12 (v1.0 iş 4).
- **Maketle / kendi puanıyla "bitti" demek.** Öz-denetim kendi lehineydi ("neredeyse kusursuz"), koşu 45 dk'da uydurma veriyle maket verdi; bitti, derlenip açılan ve kendini sınayan ürünle söylenir. — Kaynak: `docs/PROGRESS.md` 2026-11-21 (teşhis); `ofis/BUYUK_RESIM.md` §2 madde 8.
- **Araç girdisini doğrulamamak dosya kirletir.** `adopt` "kalır" denen belgelere de `.new` bıraktı (14 dosya elle silindi); bir test `cmd`'ye tırnaksız `>` verip kökte `%39` dosyası üretti. — Kaynak: `docs/PROGRESS.md` 2026-11-12 (Atlas göçü) ve 2026-11-12 (Sıfır açıklama).

## Ofis (BUYUK_RESIM tuzakları)

- **Updater feed bizimkine çevrilmezse cihazlar upstream'den güncelleme çeker (en kritik tuzak).** Kanıt: paketlenmiş çıktıda `app-update.yml` yok. — Kaynak: `ofis/BUYUK_RESIM.md` Faz 2.
- **Tema tuzağı:** yalnız `palette` rengi v2 vurgusunu değiştirmez; `v2Overrides` mavi basamakları kilitler. — Kaynak: `ofis/BUYUK_RESIM.md` Faz 2.
- **Sıralama tuzağı:** tetikleyiciler, gömülü sunucunun hazır modeli bağlanmadan kapatılırsa kullanıcı kilitlenir; kapatma çekirdek bağlamasından sonra. — Kaynak: `ofis/BUYUK_RESIM.md` Faz 3.
- **`prod` desktop build hazır derlenmiş CLI ister;** önce `packages/cli` derlenir. — Kaynak: `ofis/BUYUK_RESIM.md` Faz 1.
- **Splash bulunamama:** CLI dal adından kanal türetip `service-<dal>.json` yazarken masaüstü `service.json` arıyordu (buluşamama döngüsü). — Kaynak: `ofis/BUYUK_RESIM.md` §7 (09.12.2026 düzeltme turu).
- **appId ilk yayından önce verilmelidir;** sonra değişirse kullanıcı verisi yetim kalır. — Kaynak: `ofis/BUYUK_RESIM.md` Faz 2.
- **Beyan sohbette kalırsa kaybolur, aynı karar ikinci kez sorulur.** Sahip bir şey söylerse aynı turda deftere işlenir; oturum başında defter okunur. — Kaynak: `ofis/BUYUK_RESIM.md` §4.
