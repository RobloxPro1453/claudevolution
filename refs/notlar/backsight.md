# R27 İnceleme Notu: `backsight`

- **Kaynak:** `refs/yenirefs/backsight` (1.950 dosya — Go CLI + yerel sunucu)
- **Lisans:** `MIT` (`LICENSE:1-17`, Copyright (c) 2026 Benjamin Barrois) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Geri bildirim defteri (kredi/miss yarı-ömürlü bozunma, sınırlı Bayesian boost) ve olay-günlüğü → türetilmiş önbellek (ledger) deseni ile hafıza kalitesini kendi kendine ayarlama.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `internal/feedback/ledger.go` | 397 | `Entry`/`Ledger` şeması, `Apply`, `decay` (`exp2(-Δ/h)`), `Boost` formülü | **kullan (MIT)** |
| `internal/feedback/settle.go` | 281 | `Params` (yarı-ömür, ağırlık, priorlar), `TurnTimeout`, `OpenTurnLimit`, `SettleWindow` | **kullan (MIT)** |
| `internal/feedback/curve.go` | 199 | Boost eğrisinin SVG grafiği, sınır hesabı, `curveBoost` | **desen** |
| `internal/config/config.go` | 696 | `Feedback` varsayılanları (90g/365g, `BoostWeight 0.1`, prior 3/9) | **kullan (MIT)** |
| `internal/cli/feedback*.go` | — | Kullanıcı komutları | **atla (CLI yüzeyi)** |
| `internal/retain/`, `index/`, `hindsight/`, `recall/` | — | Depolama/indeks/çağrı | **atla (bu turda okunmadı; M11/M12 kapsamı)** |
| `internal/sync/`, `server/`, `dashboard/` | — | Senkron/sunucu/panel | **atla (altyapı)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Yarı-ömürlü bozunma ve sıra-bağımsız toplam (`ledger.go:242-259`; `config.go:409-410`):**
   - `decay(v, ref, t, h) = v * math.Exp2(-float64(t.Sub(ref))/float64(h))`; `h <= 0` veya `t <= ref` ise değer değişmez (`254-259`).
   - `add(v, ref, t, h)` toplamı her eklemede en son referansa taşır; böylece ekleme sırası sonucu değiştirmez (`245-250`).
   - Varsayılanlar `Feedback{... MissHalfLifeDays: 90, CreditHalfLifeDays: 365 ...}` (`409-410`): miss 90 günde, kredi 365 günde yarıya iner.
   - Ofis için değer: "eski yanlış" ile "yeni doğru"yu aynı ağırlıkta saymaz; yarı-ömür, hafıza kaydının kendini zamanla unutmasını sağlar.

2. **Sınırlı Bayesian boost (`ledger.go:298-319`; `config.go:361-366`):**
   - `Boost = k × ((c + α)/(c + m + α + β) − α/(α+β))`, c/m = şu ana bozunmuş kredi/miss; k=`Weight`, α=`PriorCredits`, β=`PriorMisses`.
   - Sonuç `[−k·α/(α+β), +k·β/(α+β)]` aralığında kalır; kaydı olmayan veya hiç settle olmamış hafıza için tam 0 (`298-303`). `α+β <= 0` ise 0 (`314-316`).
   - Varsayılanlar: `BoostWeight: 0.1, PriorCredits: 3, PriorMisses: 9` (`409-410`) → teorik aralık `[-0.025, +0.075]` (k·3/12 ve k·9/12).
   - Ofis için değer: geri bildirim, arama skorunu **sınırlı** biçimde kaydırır; tek bir parlak seri skoru sonsuza taşımaz, "kırpma" formülün içindedir.

3. **Olay-günlüğü → yeniden-üretilebilir ledger (`ledger.go:56-67`, `185-240`, `328-359`):**
   - `Ledger` bir **önbellektir** (`cache of the journal's settle, import, forget, retire, hide and unhide events`); `Fold()` tüm olayları `(ts, seq)` sırasında uygular, her settle anahtarını bir kez sayar (`191-202`).
   - `SortByTime()` zaman eşitliğinde `Seq` ile kararlı sıralar (`231-240`). Kayan nokta toplamı sıra-bağımlı olabildiğinden, geç gelen satırda tüm günlük yeniden katlanır (`86-90`).
   - `LoadLedger()` eksik dosyayı boş ledger sayar; ayrıştırılamayan (`ErrCorruptLedger`) veya farklı şema (`ErrLedgerSchema`) dosyayı **tahmin etmeden** boş + hata döndürür (`337-359`).
   - Ofis için değer: kalıcı hafıza sayımları için "türetilmiş önbellek + tek doğruluk kaynağı günlük" deseni; bozuk önbellek sessizce yanlış sonuç vermez.

4. **Confident-miss tanımı ve pencereler (`settle.go:23-32`; `config.go:345-350`):**
   - `ConfidentRank = 2`: bir hafıza bu sırada veya daha iyi gösterildiyse ve kullanılmadıysa "confident miss" sayılır (`config.go:345-347`).
   - `TurnTimeout = 30 * time.Minute` (kredi birkaç tur sonra da bağlanabilsin diye gösterim en erken bu kadar sonra settle olur), `OpenTurnLimit = 2 * time.Hour` (hiç bitmeyen tur bu yaşta settle), `SettleWindow = 62 * 24 * time.Hour` (günlük geriye okuma) (`settle.go:23-31`).
   - `MaxRetirements = 10`, `StaleShows = 10` (`config.go:354-360`).
   - Ofis için değer: "gösterildi ama kullanılmadı"yı gürültüden ayıran üç eşik (sıra + tur sonu + pencere); yanlış-pozitif miss'i azaltır.

## 3. Hasat Kimlikleri
- `R27-001`..`R27-004` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-061` (`feedback-decay-boost`)
