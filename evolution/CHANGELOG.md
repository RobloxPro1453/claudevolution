# Evrim günlüğü

Her satır: tarih · değişiklik · beklenen etki · doğrulama ölçüsü · sonuç (bekliyor / tuttu / geri alındı).

- 2026-11-12 · v0 tohum dersleri (atlas haftası) · — · — · tohum
- 2026-11-12 · yedek-ana-model (v1.0.1) · sahibinin isteği: anahtar yoksa ana model (Opus) devam etsin, kod kalitesi düşmesin; ölçü: Kat A/B aynı kalmalı · ölçüler eşit · kabul
- 2026-11-12 · uzaktan-izleme (v1.0.2) · sahibinin isteği: okuldayken telefondan izleyebilsin; ölçü: A/B aynı kalmalı · ölçüler eşit · kabul
- 2026-11-12 · kullanim-karti (v1.0.3) · sahibinin isteği: telefonda ve PC'de duracak tek sayfalık kullanım kartı · ölçüler eşit · kabul
- 2026-11-12 · sayac-tum-dallar (v1.0.4) · Ayrı çalışma kopyasında commit edilen iş 'commit'siz çevrim' sayılmasın; ölçü: bosa-cevrim (şimdi 1), K=5 · ölçüler eşit · kabul
- 2026-11-12 · izin-red-dal (v1.0.5) · reddedilen geri alınamaz git işini tekrar denemekle yanan çevrim azalır; ölçü bosa-cevrim şimdi 0.46, K=5 · ölçüler eşit · kabul
- 2026-11-12 · ders-aninda (v1.0.6) · evrensel ders aninda pakete (cv lesson --evrensel); olcu: bosa-cevrim 0.46, K=5; gunluk bozulmasi (cv.cmd call) duzeldi · test 61 → 66 · kabul
- 2026-11-12 · temizlik-yuzde39 (v1.0.7) · yanlislikla eklenen %39 dosyasi silindi · ölçüler eşit · kabul
- 2026-11-12 · ders-test-takimi-arka-planda-kosarken-926289 (v1.0.8) · evrensel ders: Test takımı arka planda koşarken aynı uygulamayı derleme: çıktı dosyası kilitli  · ölçüler eşit · kabul
- 2026-11-12 · ders-yardimci-betige-yoklama-test-araci-024715 (v1.0.9) · evrensel ders: Yardımcı betiğe (yoklama, test aracı) çok satırlı ya da tırnaklı kodu komut satı · ölçüler eşit · kabul
- 2026-11-12 · ders-arayuz-isinde-her-adimda-gercek-116356 (v1.0.10) · evrensel ders: Arayüz işinde her adımda gerçek uygulamadan ekran görüntüsü al ve referans görse · ölçüler eşit · kabul
- 2026-11-12 · ders-ara-sira-dusen-bir-test-205631 (v1.0.11) · evrensel ders: Ara sıra düşen bir test ilk kez görülünce yeniden koşmadan önce hata yakalayıcıs · ölçüler eşit · kabul
- 2026-11-12 · sifir-baslangic (v1.0.12) · soğuk başlayan model sistemi tek giriş noktasından anlasın: README + şablon AGENTS claudevolution bölümü + CLAUDE.md; ölçü: sahip-itirazi, COLD_START testi; K=10 · test 66 → 68 · kabul
- 2026-11-12 · is-dagitimi-ayari (v1.0.13) · sahibi kodu kimin yazacağını seçer (delegate.policy); Haiku yalnız açıkça · test 68 → 69 · kabul
- 2026-11-12 · claudevrim (v1.0.14) · sahibi exe'yi indirip claudevrim init + merhaba ile projeye başlar; evrensel dersler iki katmanla her projeye gider; ölçü: sahip-itirazi, COLD_START · test 69 → 74; kötü: codeLines %9 arttı (3168 → 3454); kötü: skillLines %5 arttı (529 → 557) · kabul
- 2026-11-12 · cmd-guvenli (v1.0.15) · cv update kendi cv.cmd'sini yeniden yazınca fazladan satır çalışmasın; yeni .gitignore satırları var olan projelere de girsin · ölçüler eşit · kabul
- 2026-11-12 · sessiz-init (v1.0.16) · yeni projede init sessiz; kurulum sonrası selam /loop başla'yı gösterir; yalnız-Opus ve kota açık söylenir (soğuk senaryo bulguları) · ölçüler eşit · kabul
- 2026-11-12 · ders-windows-ta-calisirken-kendini-yeniden-108236 (v1.0.17) · evrensel ders: Windows'ta çalışırken kendini yeniden yazan bir .cmd dosyası kayan bayt konumund · ölçüler eşit · kabul
- 2026-11-12 · ders-sayfaya-enjekte-edilen-test-betigi-183241 (v1.0.18) · evrensel ders: "Sayfaya enjekte edilen test betiği hiç sonuç vermiyor ve içindeki zaman bekçisi · ölçüler eşit · kabul
- 2026-11-13 · test-yuvalari (v1.0.19) · 20 şerit aynı makinede: aynı anda en çok n build/test (delegate.slots), makine çökmesin; ölçü: Kat A/B aynı kalmalı · test 74 → 76 · kabul
- 2026-11-14 · ders-ucuz-model-ajanina-derleme-test-412312 (v1.0.20) · evrensel ders: "Ucuz model ajanına derleme/test betiklerini (scripts/, build betiği, test koşuc · test 76 → 78 · kabul
- 2026-11-14 · promax-polish (v1.0.21) · bugfix test-file guard, cycle.end fallback, dedup secrets, multi-lens --review · test 78 → 86; kötü: codeLines %70 arttı (3611 → 6146) · kabul
- 2026-11-14 · evolve-bundle-sync (v1.0.22) · cv evolve kabulunde bin/claudevrim.js BUNDLE_VERSION senkronizasyonu · ölçüler eşit · kabul
- 2026-11-14 · yazilim-ofisi (v1.0.23) · otonom yazilim ofisi, 3 platform (Claude/Codex/Antigravity), uyarlanabilir meclis, BITTI kapisi, surum denetimli claudevrim ve guncel README · test 86 → 92; kötü: codeLines %27 arttı (6156 → 7814) · kabul
- 2026-11-14 · antigravity-uyumu (v1.0.24) · Antigravity platform oz-farkindaligi (/goal, /schedule, schedule araci, [quota] ve dogrudan basla destegi) · ölçüler eşit · kabul
- 2026-11-21 · m1-temel-hatalar (v1.0.25) · "M1: · test 92 → 101; kötü: codeLines %7 arttı (7824 → 8362) · kabul
- 2026-11-21 · m2-token-ve-yedek (v1.0.26) · "M2: · test 101 → 108; kötü: codeLines %7 arttı (8362 → 8908) · kabul
- 2026-11-21 · m3-masaustu-denetim (v1.0.27) · "M3: · test 108 → 114; kötü: codeLines %7 arttı (8908 → 9554) · kabul
- 2026-11-21 · m4-rust-fabrika-kiti (v1.0.28) · "M4: · test 114 → 121; kötü: skillLines %37 arttı (565 → 773); kötü: templateLines %100 arttı (739 → 1475) · kabul
- 2026-11-21 · m5-kapali-kutu-gece (v1.0.29) · "M5: · test 121 → 127; kötü: codeLines %6 arttı (9908 → 10496) · kabul
- 2026-11-21 · m6-yasayan-evrim (v1.0.30) · "Her · test 127 → 149; kötü: codeLines %9 arttı (10496 → 11434); kötü: templateLines %31 arttı (1475 → 1939) · kabul
- 2026-11-21 · promax-yayin (v1.0.31) · "ProMax · ölçüler eşit · kabul
- 2026-11-21 · esnek-cekirdek (v1.0.32) · Somut istekte maket yerine calisan ilk dilim; tasarim kutuphanesi; cv check kayma/dar pencere/tek-exe; karsilama tablosu · test 149 → 163; kötü: skillLines %52 arttı (777 → 1184) · kabul
- 2026-12-09 · yayin-hazirlik (v1.0.33) · KM1+KM2: 8 hata, beceri motoru, filo cekirdegi; kilit ve test duzeltmeleri · test 163 → 360; kötü: codeLines %45 arttı (11615 → 16833) · kabul
- 2026-12-10 · temizlik-blokaj (v1.0.34) · privacy sahte pozitifi kalktigi icin her evrim temiz gecer; testler peak saatinde takilmadan her zaman kosar; paket kendi gizlilik taramasindan gecer · test 360 → 361 · kabul
- 2026-12-10 · butunluk1 (v1.0.35) · yol asimi kapatildi: rollback ve adopt kok disi yollari reddeder; makbuz fail-closed ve runnerScripts dolayli betik korumasi; parseArgs --flag=deger ve claudevrim sync guvenligi · test 361 → 368 · kabul
