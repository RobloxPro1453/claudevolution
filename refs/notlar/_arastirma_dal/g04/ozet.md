# g04 Grup Özeti

**Kapsam:** 6 depo — R88 `ruflo` (dev), R34 `openevolve`, R35 `agentic-context-engine`, R39 `workmux`, R43 `BMAD-METHOD`, R44 `spec-kit`.

## Sayılar
- **Depo:** 6/6 tamamlandı.
- **İnceleme notu:** 6 (`refs/notlar/ruflo.md`, `openevolve.md`, `agentic-context-engine.md`, `workmux.md`, `BMAD-METHOD.md`, `spec-kit.md`).
- **Hasat:** 40 kayıt — `R88-001`..`R88-007`, `R34-001`..`R34-007`, `R35-001`..`R35-007`, `R39-001`..`R39-006`, `R43-001`..`R43-006`, `R44-001`..`R44-007`.
- **Beceri adayı:** 10 — `BA-065`..`BA-074` (ayrılan blok tam kullanıldı, taşma yok).
- **Doğrulama:** her depo için OKUBENI §6 komutu ayrı çalıştırıldı; altısında da `bad=0, miss=0`.
- **dedup_key:** 40 kaydın 39'u yeni anahtar; `R43-004` bilinçli olarak mevcut `deep-shell-command-safety-parser` anahtarını kullanıyor. Grup içi çakışma yok.

## En değerli bulgular
1. **`openevolve`:** MAP-Elites ada arşivi + elite hücre korumalı budama; başarısız/NaN değerlendirmeyi dibe atan `(1,fitness)/(0,fitness)` sıralaması; 3 aşamalı eşikli değerlendirme ve timeout'ta executor yenileme; `EVOLVE-BLOCK` dışını geri koyan deterministik kapı.
2. **`agentic-context-engine`:** sürümlü `skillbook` (context/harness, KEEP kararı), RRF k=60 + anahtar kelime artırımlı geri getirme, 0.85 bölüm-içi tekilleştirme; alt-ajan sert bütçesi (500k token / 50 istek / depth 2 / %50 pay) ve iki katmanlı sıkıştırma; önbellek-ağırlıklı maliyet-eşdeğer muhasebe.
3. **`workmux`:** üç durumlu ajan durumu + auto-clear; 120 sn `TurnFence` ve saniye sınırı kaçınması; `done`'ı bayatlatmayan 3600 sn eşiği; idempotent kanca birleştirme; `wait` çıkış kodlarıyla merged/crashed ayrımı; kirli hedefi reddeden rebase→ff / squash-reset birleştirme.
4. **`BMAD-METHOD`:** kural kodlu beceri doğrulayıcı (SKILL/PATH/SEQ/TPL + CRITICAL..LOW); deterministik `prepass` metrikleri; 10 sn bütçeli, üç durumlu (passed/blocked/incomplete) stop gate; hedef-odaklı prompt kanonu.
5. **`spec-kit`:** semver uyumlu `extension.yml` + öncelikli kanca şeması; purge-then-readd idempotent kayıt; TTY'siz `PAUSED` + `verdict_input` onay kapısı; paket çakışma raporu; fail-closed resume.
6. **`ruflo`:** 9 durumlu claim makinesi ve geçiş tablosu; 30/60/10/75/5 eşikli iş çalma + itiraz penceresi; 1.5x/0.5x/%25 yük dengeleme; 30 sn skew guard'lı HLC toplam sırası; ayrıca `claim()` için TOCTOU riski (version/CAS şart).

## Sorunlar / açık noktalar
- **`ruflo` dev depo:** 9.567 dosya taranmadı; yalnız `claims` çekirdeği + CLI servisi örneklendi. Federasyon ADR'leri (ADR-101/325/326) ve `mcp-tools/cli-commands` incelenmedi; `ruflo.md` kapsam tablosunda gerekçeli. `federated-claim-repository.ts`'te CAS çözümü olup olmadığı **doğrulanamadı**.
- **`BMAD-METHOD`:** envanterde anılan `wake.py` depoda yok; yalnız `scripts/wake.py` varlığı `prepass.py:135`'te şekil sezgiseli olarak geçiyor. Bu yüzden ayrı bir "wake" bulgusu yazılmadı.
- **Apache-2.0 depolarda (`openevolve`, `agentic-context-engine`)**: kökte `NOTICE` ve lisans metninde açık telif satırı yok; notlarda bu şekilde belirtildi.
- **`R43-004`:** aynı mekanizma daha önce hasat edildiği için aynı `dedup_key` kullanıldı; yeni ID ile güçlendirme kaydı.
- **Kapasite:** `spec-kit` ve `ruflo` gibi büyük depolarda yalnız seçilmiş çekirdek dosyalar okundu; kapsam tabloları hangi alanların okunmadığını ve nedenini listeliyor. Okunmayan alanlar için satır/fonksiyon iddiası yok.
