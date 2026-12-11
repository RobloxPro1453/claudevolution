# V3 Yol Haritası — sorunlar adım adım, tek execute ajanı

Tarih: 2026-12-11. Kaynak: `docs/OTOPSI_2026-12-11.md` (§0-10) + sahibi emirleri
(K40 tek-exe kalktı, K41 iki kip + hız). Kural: her adım küçük, kanıtı segment
testiyle; uzun tam takım yalnız sonda bir kez. Sapma olursa adım atlanır,
yoluna devam edilir.

## Sorun listesi (otopsiden)

| # | Sorun | Kanıt |
|---|-------|-------|
| P1 | İskelet şişkin: init 98 dosya, beceriler 4 platform × 18 kopya | OTOPSI §2 |
| P2 | `cv check` ilk turda garantili FAIL (işleyici yoksa) + bayat exe görünmez | §5.4, §4.1 |
| P3 | single-exe kapısı kaliteyi boğuyor (libunwind turları) | §4 + K40 |
| P4 | INTENT «» şablonları boş kalabiliyor, coverage bunu saymıyor | §10 |
| P5 | İki kip yok: interaktif oturum gözetimsiz yükü ödüyor | §5, §7.1 |
| P6 | Kurulum `bekliyor`'da takılı kalıyor, akış tamamlanmış işaretlenmiyor | §3, §10 |
| P7 | Beceri bulma kırılgan (grafik→yanlış eşleşme) | §6 |
| P8 | Şablona dikey dilim yok (grafik tuvali örneği) | §6 |
| P9 | Ana oturum ölçümü yok (tur/token kaydı sıfır) | §8.6 |

## Adımlar

- [x] **S1** K40'ı ana hatta al (`evrim/kalite-vizyon` cherry-pick): single-exe
  danışma, intent "Tek .exe" yazmaz. Kanıt: check+factory segmenti.
- [x] **S2** P1+P5: `cv init --platform <claude|codex|agent|opencode|all>` +
  CLI'da ortamdan tek-platform otomatik algılama (OPENCODE/CLAUDECODE/CODEX
  ortamı veya projede var olan beceri dizini); varsayılan kütüphane davranışı
  (init() fonksiyonu) tüm platformlar (geriye uyum). Kanıt: boş klasöre init
  dosya sayısı ölçümü + ilgili segment.
- [x] **S3** P2: check'te işleyici yoksa (screenshot/self-test dosyası oluşmadı
  VE program bu seçenekleri desteklemiyor) sonuç FAIL yerine
  `setup-needed` danışması; ayrıca bayat exe kapısı: kaynaklar exe'den yeniyse
  FAIL `stale-exe` (nedeniyle). Kanıt: check segmenti.
- [x] **S4** P4: `cv intent coverage` boş «» şablon sayısını da raporlasın;
  INT​ENT'te kalan şablon coverage'ı eksik sayar (exit 1). Kanıt: factory/intent segmenti.
- [x] **S5** P7: beceri eşleşmesinde kategori (`tasarim-becerileri`) puana
  katılsın + `gösterici/görünüm/ekran/pencere` eşanlamlıları; grafik tuvali
  sorgusu tasarım becerisi getirsin. Kanıt: `cv skills find` çıktısı.
- [x] **S6** P6: `cv init` sonrası kurulum görüşmesi tamamlanınca
  `kurulum: "tamam"` yazan yolu denetle; yoksa `cv setup` akışına ekle.
  (Önce mevcut akışı oku; gerek yoksa "zaten var" kanıtıyla kapat.)
- [x] **S7** P8: rust-egui şablonuna hazır grafik tuvali dikey dilimi
  (sürükle/zoom/düğüm tıklama iskeleti + README notu). Kanıt: şablon dosyaları + cargo check (varsa).
- [x] **S8** P9: check turu zaten `check.json`'a yazılıyor — ana oturum için
  `cv round` özetine tur sayısı/süre ekle (varsa "zaten var" kanıtıyla kapat).
- [x] **S9** CodeRabbit hakkı 1/3: değişen çekirdek dosyalar üzerinde review.
- [x] **S10** Benchmark: boş klasör + tek ajan + aynı prompt (Obsidian grafik).
  Ölç: süre, dosya sayısı, check turları, exe tazeliği. Bitiremezse dürüst rapor.
- [x] **S11** CodeRabbit hakkı 2/3 (benchmark düzeltmeleri), gerekli düzeltmeler.
- [x] **S10b** `cv kip` öz-farkındalık danışmanı (ölçer, düz/hafif/tam seçer; makine becerisi önce onu koşar) — benchmark bulgusunun çözümü.
- [x] **S12** Hedefli segmentler yeşil → `cv evolve evrim/v3 --major` (v3.0.0).
  RED olursa tek test kanıtıyla yeniden koş (flake geçmişi var: 549/550 ×2).
- [x] **S13** CodeRabbit hakkı 3/3: son kontrol. Kapanış notu.

## Sapma kuralları

- Bir adım 2 denemede geçmezse: atla, roadmap'e "ertelendi + neden" yaz, devam et.
- Uzun tam test yalnız S12'de bir kez.
- Hiçbir adımda başka execute ajanı yok; araştırma gerekirse en fazla 3-5 ajan.

## Kapanış (2026-12-11)

- v3.0.0 kabul (major), v3.0.1 (CodeRabbit-3 düzeltmeleri), v3.0.2 (K43 modern stack barı) — hepsi evolve ile main'de ve push'lu.
- CodeRabbit hakları 3/3 kullanıldı; bulguların tamamı düzeltildi (son turda kip negatif tavanı, kayıtlı platform önceliği, json-apply, fingerprint sözleşme sürümü).
- CV'li veresiye benchmark'ı: ilk koşu Tkinter seçti (tetik + bar eksikliği) → K43 + kip-stack + genişletilmiş tetik sonrası tekrar: kip koşuldu, rust-egui, ~6 dk, exe taze, cargo test 3/3 (bkz. OTOSPI §11 devamı).
- Evolve'un 553/554 RED kök nedeni: agent-quality tohum testi baseline eşitliği istiyordu; tohum tarihsel, baseline her sürümde ilerler. Düzeltildi (tarihsel gerçek doğrulanır).
