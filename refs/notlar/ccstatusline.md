# R48 İnceleme Notu: `ccstatusline`

- **Kaynak:** `refs/yenirefs/ccstatusline` (523 dosya, TypeScript/React-Ink)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2025 Matthew Breedlove) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Claude Code `settings.json` içindeki yönetilen kancaların sil-ekle senkronu, 5s/7g kullanım penceresi matematiği ve durum çubuğu özel komutunun TTL'li, oturum-yalıtımlı önbelleği.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/utils/hooks.ts` | 242 | `_tag`'li kanca senkronu, eski etiketsiz kancaları iyileştirme, config yolu kimliği | **kullan (MIT)** |
| `src/utils/hook-handler.ts` | 53 | `PreToolUse:Skill` ve `UserPromptSubmit` `/komut` olaylarını oturum başına JSONL'e yazar | **kullan (MIT)** |
| `src/utils/custom-command.ts` | 354 | Özel komut; TTL'li bellek+disk önbelleği, çıktı/süre tavanları, hata işaretleri | **kullan (MIT)** |
| `src/utils/usage-windows.ts` | 325 | `resetAt` + süre → geçen/kalan yüzde; 5s ve 7g pencereleri | **kullan (MIT)** |
| `src/utils/usage-types.ts` | — | `FIVE_HOUR_BLOCK_MS`, `SEVEN_DAY_WINDOW_MS`, `UsageError` kümesi | **kullan (MIT)** |
| `src/utils/weekly-limit.ts` | 29 | Haftalık limitin ortalama hızla ne zaman dolacağını projeksiyonu | **kullan (MIT)** |
| `src/utils/claude-settings.ts` | 868 | `CLAUDE_CONFIG_DIR` çözümleme, `settings.json` yolu, mod korumalı yedek | **kullan (MIT)** |
| `src/utils/renderer.ts` | 1.443 | Terminal genişliği, 5 sütun rezerv, flex sentinel, powerline | **desen (MIT)** |
| `src/widgets/` | 200+ dosya | 100'den fazla widget | **atla (tek tek okunmadı; mekanizma utils'te)** |
| `src/tui/` | — | React/Ink yapılandırma arayüzü | **atla (kapsam dışı)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Yönetilen kanca senkronu + eski etiketsiz kancaları iyileştirme (`src/utils/hooks.ts:27-219`):**
   - Sabit: `HOOK_TAG = 'ccstatusline-managed'` (satır 27). **Not:** `YENI_ENVANTER.md`'deki `_tag: "cv-managed"` ifadesi bu depoda doğrulanamadı; gerçek sabit `ccstatusline-managed`.
   - Eski kancalar için `CCSTATUSLINE_HOOK_PATTERN = /ccstatusline.* --hook(?:\s|$)/` (satır 34); senkron önce **tüm** etiketli girdileri ve eski etiketsiz ccstatusline komutlarını siler, sonra ihtiyaç duyulanları ekler → birikme yok.
   - Yalnız durum çubuğu komutu `ccstatusline` içeriyorsa kanca eklenir (satır 178); başka aracın betiği her olayda koşmasın.
   - Durum çubuğunun yüklediği config ile düzenlenen config `fs.promises.realpath` ile karşılaştırılır (satır 194-200); farklıysa kanca eklenmez (yanlış config'e bağlanma yok).
   - `--hook` komutu durum çubuğu komutuna eklenir; `UserPromptSubmit` çıktısı isteme eklendiği için bu kapı önemli.

2. **Özel komut TTL önbelleği (`src/utils/custom-command.ts:45-347`):**
   - Sabitler: `DEFAULT_CUSTOM_COMMAND_CACHE_TTL_SECONDS = 0`, `MAX_CUSTOM_COMMAND_CACHE_TTL_SECONDS = 60`, `CUSTOM_COMMAND_CACHE_SCHEMA_VERSION = 1`, `MAX_CACHED_OUTPUT_CHARS = 16_384`, `MAX_STDOUT_BYTES = 1_048_576`.
   - Anahtar: komut + `timeoutMs` + `sessionId` + terminal genişliği (satır 82-89); token sayaçları bilinçli olarak anahtar dışında (her yeniden çizimde değişir).
   - Oturum kimliği yoksa sonuç yalnız süreç-içi kalır, oturumlar arası ortak dosyaya yazılmaz.
   - Disk önbelleği cwd hash'i (`sha256`, ilk 16 hex) ile ayrı dosyada; `version` uyuşmazsa "miss"; bozuk JSON "miss".
   - Yazma: dizin `0700`, dosya `0600`, sabit `.tmp` + rename; hata durumunda temizlik en-iyi-çaba.
   - `getFailureMarker()`: `ENOENT→[Cmd not found]`, `ETIMEDOUT→[Timeout]`, `EACCES→[Permission denied]`, sinyal→`[Signal: X]`, sıfır-dışı→`[Exit: N]`.
   - Saat ilerideyse (`age < 0`) girdi taze sayılmaz; TTL'den uzun süren komut yine tam TTL boyunca kullanılır (damga çalıştırmadan **sonra**).

3. **5s/7g kullanım penceresi matematiği (`src/utils/usage-windows.ts:16-90`, `usage-types.ts:3-4`):**
   - `FIVE_HOUR_BLOCK_MS = 5*60*60*1000`, `SEVEN_DAY_WINDOW_MS = 7*24*60*60*1000`.
   - `buildUsageWindow(resetAtMs, nowMs, durationMs)`: `start = reset - duration`; `elapsed = clamp(now-start, 0, duration)`; `remaining = duration - elapsed`; yüzde = elapsed/duration*100.
   - `resolveUsageWindowWithFallback()` önce `sessionResetAt`, yoksa blok metriklerinden (`startTime + 5s`) türetir.
   - Haftalık Sonnet/Opus/Fable pencereleri kendi `resetAt` alanı yoksa genel `weeklyResetAt`e düşer.
   - Ofis kota panelinde "reset zamanı geldi mi" yerine "şu an pencerenin yüzde kaçı geçti" hesabı.

4. **Haftalık limit hız projeksiyonu (`src/utils/weekly-limit.ts:1-29`):**
   - `MIN_ELAPSED_MS = 24*60*60*1000` — pencerenin ilk gününde projeksiyon yapılmaz (tek yoğun saat tüm hafta gibi okunmasın).
   - `msToLimit = (100 - percent) * elapsedMs / percent`; yalnız `msToLimit < leftMs` ise döner, aksi hâlde `null`.
   - `percent <= 0 || percent >= 100` veya okunamayan `resetAt` → `null`.
   - Ofis için: "bu hızla 7g limiti resetten önce dolar mı" sorusunun deterministik yanıtı.

5. **Beceri çağrısı izleyicisi (`src/utils/hook-handler.ts:14-52`):**
   - `handleHookInput()` stdin JSON'u okur; `session_id` yoksa çıkar.
   - `PreToolUse` + `tool_name === 'Skill'` → `tool_input.skill`; `UserPromptSubmit` → `/^\/([a-zA-Z0-9_:-]+)(?:\s|$)/` ile slash komutu.
   - Oturum başına dosyaya `{timestamp, session_id, skill, source}` satırı ekler; `mkdirSync(recursive)` + `appendFileSync`.
   - Ayrıştırma hatası sessizce yutulur (`catch {}`), durum çubuğunu bozmaz.
   - Ofis için: hangi becerinin gerçekten çağrıldığını LLM'e sormadan ölçme.

6. **Durum çubuğu genişlik/rezerv kuralı (`src/utils/renderer.ts:97-175`):**
   - `RESERVED_COLUMNS = 5`; `resolveEffectiveTerminalWidth()` `max(0, width - 5)`.
   - Powerline modunda ayırıcı/flex-separator widget'ları süzülür; flex konumları `\x01FLEX_SEP\x01` sentinel'i ile işaretlenir, son geçişte genişletilir.
   - Global ön plan rengi varsa widget'ların kendi ANSI ön planları korunmaz; `preservesIntrinsicForeground()` bunu tek yerde kararlaştırır.
   - Ofis TUI durum satırında Claude Code'un çevrelediği 5 sütunu hesaba katmak için doğrudan sabit.

7. **Claude config dizini + yedek izinleri (`src/utils/claude-settings.ts:95-179`):**
   - `CLAUDE_CONFIG_DIR` varsa `path.resolve` + dizin var mı kontrolü; yoksa oluşturulacak yol kullanılır; hata/geçersizse `~/.claude`.
   - `.claude.json` yolu: geçerli `CLAUDE_CONFIG_DIR` altında `configDir/.claude.json`, aksi hâlde `dirname(configDir)/.claude.json`.
   - Yedek (`settings.json.bak`) yazılmadan önce mevcut dosyanın `mode & 0o777` değeri alınır, eski yedek silinir, aynı modla yazılır (env/apiKeyHelper sırları yedekte de korunur).
   - Windows'ta tırnaklama: `cmd.exe` için `[\s&()<>|^"]`, Unix için `[\s()[\];&#|'"\\$`]` (satır 70-89).

## 3. Hasat Kimlikleri
- `R48-001`..`R48-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-082` (`statusline-ozel-komut-cache`)
