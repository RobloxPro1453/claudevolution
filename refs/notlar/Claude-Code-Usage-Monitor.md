# R18 İnceleme Notu: `Claude-Code-Usage-Monitor`

- **Kaynak:** `refs/yenirefs/Claude-Code-Usage-Monitor` (108 dosya)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2025 Maciej) — **Kod + Desen (atıfla)**
- **Akıllı Ofis Rolü:** Kota katmanının güven çapası — resmî `rate_limits` yakalama, 5s/7g blok kurma, yanma hızı projeksiyonu, plan bilinmese bile P90 ile limit kalibrasyonu ve bildirim soğuma makinesi.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/claude_monitor/output/official.py` | 142 | Statusline'dan resmî `rate_limits` yakalama, temizleme, bayat/expired işaretleme | **kullan (MIT)** |
| `src/claude_monitor/core/p90_calculator.py` | 84 | Geçmiş bloklardan P90 ile limit kalibrasyonu | **kullan (MIT)** |
| `src/claude_monitor/core/calculations.py` | 160 | Yanma hızı, blok sonu projeksiyonu, son saat oransal payı | **kullan (MIT)** |
| `src/claude_monitor/data/analyzer.py` | 341 | 5 saatlik blok kurma, gap bloğu, aktif işareti, limit mesajı avı | **kullan (MIT)** |
| `src/claude_monitor/data/reader.py` | 321 | JSONL okuma, `message_id:requestId` tekilleştirme, model filtresi | **kullan (MIT)** |
| `src/claude_monitor/data/warehouse.py` | 291 | Sürümlü JSON ambar, sha256 kayıt anahtarı, retention, günlük toplama | **kullan (MIT)** |
| `src/claude_monitor/core/plans.py` | 199 | Plan limit tablosu ve %95 limit tespit eşiği | **desen (sabitler güvenilmez, bkz. §2.3)** |
| `src/claude_monitor/utils/notifications.py` | 102 | 3 tetikli bildirim durumu + 24 saat soğuma | **kullan (MIT)** |
| `src/claude_monitor/data/analysis.py` | 236 | `analyze_usage` boru hattı, limit-blok eşleştirme, çıktı sözlüğü | **desen** |
| `src/claude_monitor/core/pricing.py` | 268 | Model fiyat tablosu ve cache çarpanları | **desen (fiyatlar eskime riski)** |
| `src/claude_monitor/utils/time_utils.py` | 454 | Zaman dilimi/saat formatı sezgisi, timestamp ayrıştırma | **desen (Windows registry kısmı atla)** |
| `src/claude_monitor/monitoring/*.py` | 488 | Canlı yenileme orkestrasyonu | **desen** |
| `src/claude_monitor/ui/*.py` | 2.088 | Terminal arayüzü (tablo, tema, ilerleme çubuğu) | **atla (ofis/ arayüzü React)** |
| `src/claude_monitor/terminal/themes.py` | 588 | Renk teması | **atla (sunum)** |
| `src/claude_monitor/cli/main.py` | 617 | Argüman ayrıştırma, `--statusline` kancası | **desen** |
| `src/tests/*` (23 dosya) | ~11.000 | Birim testleri | **desen (senaryo fikirleri)** |
| `doc/`, `README.md`, `TROUBLESHOOTING.md` | — | Belge | **atla (kanıt koddan alındı)** |

*(Kapsam: 108 dosyanın tamamı listelendi; sunum katmanı hariç tüm mantık dosyaları satır satır okundu.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

### 2.1 Resmî kota kaynağı (`official.py:1-12,45-47,115-144,147-174`)
- Claude Code v2.1.80+ statusline'a stdin ile oturum JSON'u basıyor; içinde `rate_limits.{five_hour, seven_day}` var: `used_percentage` (0-100) ve `resets_at` (Unix epoch saniye).
- `capture_statusline()` bunu `~/.claude-monitor/statusline/latest.json`'a yazıyor; `read_official_limits()` geri okuyup etiketi `confidence="official"` yapıyor.
- **Ağ isteği yok, 0 token.** Bizim `blocks.js` tahmini varken bu, gerçek veri kaynağı.
- `format_statusline()` tek satırda `5h 42% · 7d 63%` üretiyor.

### 2.2 Savunmacı temizlik (`official.py:42,50-77,100-112`)
- `OFFICIAL_TTL_SECONDS = 600` — 10 dakikadan eski yakalama `stale` işaretleniyor.
- `_clean_pct()`: `>101` değer epoch sızması sayılıp **atılıyor** (bilinen hata #52326), `100 < v <= 101` yuvarlama artığı sayılıp 100'e çekiliyor, negatif/NaN/Infinity/bool reddediliyor.
- `_window()`: `now >= resets_at` ise yüzde `None` yapılıyor — süresi dolmuş pencerenin yüzdesi canlı limiti göstermiyor.
- `_finite_int()`: JSON `NaN`/`Infinity` `int()`'i patlatmasın diye `math.isfinite` kontrolü.

### 2.3 P90 ile kendini kalibre eden limit (`p90_calculator.py:17-49,52-97`)
- `COMMON_TOKEN_LIMITS = [19_000, 88_000, 220_000, 880_000]`, `LIMIT_DETECTION_THRESHOLD = 0.95` (`plans.py:102-103`).
- Geçmiş bloklardan, bu limitlerin %95'ine ulaşmış olanlar seçilir; hiçbiri yoksa boşluk-dışı tüm bloklar; `quantiles(hits, n=10)[8]` = P90; `max(q, default_min_limit)`.
- 1 saatlik TTL önbellek (`cache_ttl_seconds = 60*60`), anahtar `int(time.time() // ttl)` + blok özeti.
- **Uyarı:** `plans.py:51-87` içindeki sabit limitler elle yazılmış ve eskimiş; `TEAM` planı açıkça `unverified=True`. Bunlar doğru kabul edilmemeli, yalnız ipucu olmalı.

### 2.4 5 saatlik blok kurma (`analyzer.py:124-150,208-250`)
- Blok başlangıcı **ilk kaydın saatine** yuvarlanıyor (`_round_to_hour`), UTC saat başına değil — bizim `blocks.js:248-252` hatasının doğrusu.
- Yeni blok koşulu: kayıt `block.end_time`'ı geçtiyse **veya** son kayıtla arası ≥ 5 saat.
- `_check_for_gap()`: 5 saatten uzun boşlukta `is_gap=True` blok ekliyor; böylece boşta geçen süre yanma hızına karışmıyor.
- `_mark_active_blocks()`: `end_time > now` ise `is_active=True`.

### 2.5 Yanma hızı ve projeksiyon (`calculations.py:34-91,167-187`)
- `tokens_per_minute = (input+output+cache_creation+cache_read) / duration_minutes`; `duration_minutes < 1` ise hesap yok.
- `project_block_usage()`: `kalan dakika × hız` = blok sonunda beklenen toplam; maliyet için `cost_per_hour`.
- Son 1 saat hesabı **oransal**: oturumun o saate düşen dilimi `hour_duration / total_session_duration` ile çarpılıyor — "son 1 saat = tüm blok" kaba hatası yok.

### 2.6 Limit mesajı avı (`analyzer.py:104-122,254-308,331-364,386-420`)
- `type: system` + içerikte `limit`/`rate` → limit kaydı; içerikte `opus` varsa `opus_limit` ayrı tip.
- `tool_result` içinde `"limit reached"` → `general_limit`.
- `wait N minutes` kalıbı → `reset_time = timestamp + N dk` (`:397-406`).
- `limit reached|<epoch>` kalıbı → kesin reset zamanı (`:408-420`).
- `analysis.py:84-98`: blok zaman aralığına düşen limitler bloğa bağlanıyor; **en yeni** mesajın reset zamanı tercih ediliyor (en büyük değer değil).

### 2.7 Kalıcı, atomik, tekilleştiren ambar (`warehouse.py:21-60,62-92,116-182,184-237`)
- `schema_version = "1.0"`, `record_version = 1`; bilinmeyen şema sürümünde yüklemeyi reddediyor.
- Kayıt anahtarı: `sha256(kind|account|timestamp|project|model|message_id|request_id)`.
- `retention_days` (varsayılan 365) ile gün bazlı budama.
- Yazma: `path.with_name(f"{name}.{os.getpid()}.tmp")` + `os.replace` → yarım dosya okunamıyor.
- Sorgu: gün/proje/model/`source.kind`/`source.account` boyutlarında toplama.

### 2.8 Çok hesap / çok kaynak ayrımı (`analyzer.py:47-69,146-165`)
- Kayıtlar `(source.kind, source.account)` çiftine göre gruplanıyor; her kaynak için ayrı blok üretiliyor.
- Blok kimliği `start|kind:account` biçiminde; aynı saatte iki hesabın kullanımı karışmıyor.

### 2.9 Tekilleştirme ve model filtresi (`reader.py:74-78,120-125,244-272`)
- `_create_unique_hash()`: `f"{message_id}:{requestId}"`; dosyalar arası tekrar bu anahtarla atılıyor.
- `filter_models="anthropic"`: router üzerinden giden yabancı modeller Claude limitine sayılmıyor (ham kayıtlar filtrelenmiyor, limit avı model-bağımsız kalıyor).

### 2.10 Bildirim soğuma makinesi (`notifications.py:12-31,54-76,78-104`)
- 3 kalıcı tetik: `switch_to_custom`, `exceed_max_limit`, `tokens_will_run_out`.
- `should_notify(key, cooldown_hours=24)`: tetiklenmemişse veya soğuma dolduysa `True`.
- Bozuk/eksik durum dosyasında güvenli varsayılana dönüyor; yazma hatası yalnız uyarı logu.

## 3. Hasat Kimlikleri
- `R18-001`..`R18-010` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-034` (`kota-butcesi`)
