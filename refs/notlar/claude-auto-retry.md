# R19 İnceleme Notu: `claude-auto-retry`

- **Kaynak:** `refs/yenirefs/claude-auto-retry` (48 dosya; Node.js ESM, sıfır çalışma-zamanı bağımlılığı)
- **Lisans:** `MIT` (`LICENSE:1-3`, Copyright (c) 2026 CheapestInference) — **Kod + Desen (atıfla)**
- **Akıllı Ofis Rolü:** Kota/limit banner'ını tmux pane'inden okuyup sıfırlanma anında otomatik `continue` gönderen; ayrıca 529/500/503, AUP false-positive ve kesilmiş akış için ayrı bounded geri-çekilme makineleri çalıştıran referans. `core/fleet/` kota bekleme ve otomatik-devam katmanına doğrudan uyarlanabilir.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/patterns.js` | 1.015 | ANSI soyucu, chrome-farkındalıklı canlı kuyruk, limit/reset eşleme, "render vs prose" vetosu, tool-echo maskesi, menü seçimi, native bekleme | **kullan (MIT)** |
| `src/monitor.js` | 1.101 | Durum makineleri: `waiting` / `overload` / `safeguard` / `interrupted` / `stale-reset`, foreground güvenliği, log/status yayını | **kullan (MIT)** |
| `src/time-parser.js` | 213 | `parseResetTime()` + DST-güvenli `calculateWaitMs()`, `RESET_GRACE_MS` | **kullan (MIT)** |
| `src/config.js` | 275 | Tüm varsayılanlar ve alan-alan doğrulama (`DEFAULT_OVERLOAD`, `DEFAULT_CONFIG`) | **kullan (MIT)** |
| `src/events.js` | 81 | `StopFailure` kanca işareti (atomik tmp+rename), paneye göre anahtar, `RETRYABLE` kümesi | **kullan (MIT)** |
| `src/wrapper.sh` | 41 | `claude` shell fonksiyonu; zsh/bash trap farkı ve yetim sarmalayıcıda düz `claude`'a düşme | **desen** |

*(Bu turda açılmayan yardımcı/test dosyaları kapsam dışı bırakıldı; yalnız yukarıdaki dosyalardan kanıt kullanıldı.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Chrome-farkındalıklı canlı kuyruk (`src/patterns.js:79-149`):**
   - `CHROME_LINE` dizisi giriş kutusu, footer, todo widget'ı, spinner ve `/usage-credits` ipucunu satır şekline göre ayıklar; `contentTailRange(lines, n, maxRaw)` önce sondaki chrome'u düşürür, sonra `n` içerik satırı ve isteğe bağlı ham mesafe tavanı uygular.
   - Böylece uzun bir görev widget'ının banner'ı yukarı itmesi sahte "limit yok" sonucu üretmez; `isWorkingLine` chrome'dan muaf tutulur (`patterns.js:49-60,131`).
2. **"Render vs prose" reset vetosu (`src/patterns.js:253-327`):**
   - `presentsResetTime()` sırasıyla: prompt glyph `❯/>` → ret; satır limit adı içeriyorsa (`NAMES_A_LIMIT`) → kabul; mesaj bullet'ı `●⏺∙` ve reset clause ile başlamıyorsa → ret; cümle noktalaması `[.?!]` → ret; reset sonrası kalan kelime sayısı `RESET_TAIL_WORDS = 2`'den fazlaysa → ret.
   - Amaç: modelin "2 dakika sonra tekrar dene" cümlesini gerçek banner sanmamak; yanlış kısa bekleme kendini düzeltir, yanlış uzun bekleme latch'lenir.
3. **Tool-echo maskesi (`src/patterns.js:405-432`):**
   - `toolEchoMask()` `● Bash(grep …` / `⏺ Read(file …` başlığını ve altındaki `⎿/└`/girintili satırları maskeler. Böylece bir tool çıktısında alıntılanan "resets 9am" canlı banner sayılmaz; maske tam pane üzerinde hesaplanıp pencereye dilimlenir.
4. **Ayrık bounded hata aileleri (`src/monitor.js:501-766`):**
   - `overload`, `safeguard`, `interrupted`, `stale-reset` her biri kendi `*Attempts`, `*WaitUntil`, `_*GaveUp` alanlarıyla ayrı makine; her turda önce canlı limit kontrolü, sonra `isWorking()` ertelemesi, sonra `maxRetries` give-up, en son foreground kapısı ve gönderim.
   - Sabitler: `safeguard.maxRetries=3`, `retryDelaySeconds=8`; `streamInterrupted.maxRetries=2`, `5 sn`; `nativeStaleReset.maxRetries=2`, `3 sn` (`src/config.js:51-129`).
5. **DST-güvenli reset çözümleyici (`src/time-parser.js:50-213`):**
   - `RESET_GRACE_MS = 60 * 60 * 1000`; geçmiş reset 1 saat içindeyse "az önce sıfırlandı" sayılır, daha eskiyse takvim-günü ankrajlı `dayOffset=1` ile yarına taşınır.
   - `getTargetTimestamp()` hedef saat diliminde duvar-saati farkını 3 iterasyonda düzeltir; DST boşluğunda geç taraf, tekrarlanan saatte ikinci occurrence seçilir.
6. **Native auto-continue'a defer + yeniden kurma (`src/monitor.js:20-26,397-461`):**
   - `NATIVE_FIRING_MAX_SKIP_MS = 3 * 60_000`, `NATIVE_MAX_REARMS = 3`; `nativeDeferSeconds = 180` (`src/config.js:149`).
   - "Continuing shortly · esc to cancel" görülürse gönderim ertelenir; yeni bir limit için yeniden kurulduysa yalnız reset kimliği (`resetKey`: saat|dakika|ay|gün) değiştiyse ve reset gelecekteyse yeniden bekleme kurulur.
7. **StopFailure olay kanalı (`src/events.js:20-34,53-76`; `src/monitor.js:815-849`):**
   - `RETRYABLE = new Set(['overloaded', 'server_error'])`; `rate_limit` bilinçli olarak dışta (saatlik kota ayrı yolda).
   - Marker `~/.claude-auto-retry/events/<socket>_<pane>.json` altına `tmp + rename` ile atomik yazılır, `eventMaxAgeSeconds=120` sonrası yok sayılır; tüketilince silinir. Olay yolu edge-triggered: hata başına tek gönderim.
8. **Overload üstel backoff + jitter + toplam tavan (`src/config.js:8-45`; `src/monitor.js:64-80,501-606`):**
   - `backoffSeconds = [30, 60, 120, 240, 300]`, `steadyStateSeconds = 300`, `jitterPct = 15`, `maxTotalWaitMinutes = 120`.
   - `applyJitter()` ±%15 sarar; `overloadTotalWaitMs >= capMs` olunca `overload-gave-up` ile uzun cooldown'a geçer; `OVERLOAD_INCIDENT_GAP_MS = 15 dk` yeni olay ile eski olayı ayırır.
9. **Fallback beklemesini yalnız kısaltarak düzeltme (`src/monitor.js:239-250,336-375`):**
   - `_waitIsFallback` yalnız gerçek reset okunamadığında true; `correctUsageWait()` yeni parse gerçek ve `until < waitUntil - 1000ms` ise beklemeyi kısaltır ve latch'i temizler. Asla bekleme uzatılmaz.
10. **Menüde imleci bekleme satırına taşıma (`src/patterns.js:540-608`; `src/monitor.js:288-334`):**
    - `menuWaitTarget()` `❯` imlecini ve "wait here, then continue automatically" / "stop and wait for limit to reset" satırını bulur, `steps` döndürür; okunamazsa `null` → Enter'a **basılmaz** (yanlışlıkla "Upgrade your plan" onaylanmasın).

## 3. Hasat Kimlikleri
- `R19-001`..`R19-010` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-035` (`auto-retry-banner-detector`), `BA-036` (`failure-family-triage`)
