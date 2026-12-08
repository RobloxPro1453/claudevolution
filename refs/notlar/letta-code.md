# R28 İnceleme Notu: `letta-code`

- **Kaynak:** `refs/yenirefs/letta-code` (2.447 dosya — TypeScript/Bun CLI, `src/` + `python/` + `vendor/`)
- **Lisans:** `Apache-2.0` (`LICENSE:1-166`; Letta, Inc.) — **Kod + Desen alınabilir (atıfla)**. **İstisna:** Letta adı/logo/wordmark/ASCII art Apache lisansı dışında bırakılmış (`LICENSE` sonundaki "Brand Assets Exclusion"); marka varlıkları kullanılamaz, kod kullanılabilir.
- **Akıllı Ofis Rolü:** Git-yerel hafıza deposunda **boyut/derinlik/read-only kısıtları**, frontmatter güvenlik kapısı ve **çakışma/bozuk-ağaç onarım durum makinesi**; `yetenekler/` ve kalıcı hafıza için doğrudan desen.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/memory-constraints.ts` | 320 | Ağaç kısıt doğrulayıcı: derinlik, dosya/çekirdek karakter limiti, glob override, read-only | **kullan (Apache-2.0, atıfla)** |
| `src/memory-frontmatter.ts` | 108 | MEMORY.md/frontmatter şema kapısı + `read_only` korumalı alan | **kullan (Apache-2.0, atıfla)** |
| `src/agent/memory-constraints.ts` | 240 | Git **pre-commit** doğrulayıcı: staged index (`git show :path`) üzerinden kontrol + insan onayı | **kullan (Apache-2.0, atıfla)** |
| `src/agent/memory-repair.ts` | 428 | Çakışma/geçersiz ağaç onarım işçisi: marker + pid liveness + `gave_up` | **kullan (Apache-2.0, atıfla)** |
| `src/agent/memory-git.ts` (35 KB), `memory-worktree.ts` (24 KB), `memory-sync.ts` (28 KB) | — | Git/worktree/senkron | **desen (arayüz; bu turda tüm gövde okunmadı)** |
| `src/permissions/`, `src/sandbox/` | — | İzin/kum havuzu | **atla (bu turda okunmadı; M12 kapsamı)** |
| `src/providers/`, `src/backend/` | — | LLM/backend adaptörleri | **atla (M04/M09 kapsamı)** |
| `python/`, `vendor/`, `nix/` | — | Gömülü Python, yamalı Ink, Nix | **atla (altyapı)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Ağaç kısıtları ve değişiklik-kapsamlı ratchet (`memory-constraints.ts:35-195`, `197-320`):**
   - Varsayılanlar `DEFAULT_MEMORY_CONSTRAINTS_CONFIG`: `maxDepth: 2`, `maxFileCharacters: 20_000`, `maxCoreMemoryCharacters: 65_536` (`308-314`). Config dosyası `.memfs.config.json`, `version: 1`.
   - `fileCharacterLimits` glob başına `maxCharacters` override'ı; `compilePattern()` `**/`, `**`, `*`, `?`, `[^/]` semantiğini kendi üretir (`77-99`).
   - `readOnlyFiles` desenleri için **kabul edilmiş ağaç** (`acceptedTree`) ile karşılaştırma yapılır; içerik bayt-eşitliği kontrol edilir (`100-131`).
   - `report()` yalnız `changedPaths` içindeki sorunları **hata**, önceden var olanları **uyarı** yapar (`40-45`): yeni commit yeni ihlal getiremez ama eski ihlali düzeltmeden ilerleyebilir. Ofis için "ratchet" (yalnız geriye gitmeyen kalite) deseni.
   - `root-marker` düzeninde `MEMORY.md` kök indeksi ve her dizin için `MEMORY.md` zorunlu (`52-76`).
   - Ofis için değer: hafıza dosyalarının sessizce şişmesini engelleyen, glob-override'lı, commit-kapsamlı boyut bekçisi.

2. **Frontmatter güvenlik kapısı (`memory-frontmatter.ts:8-108`):**
   - `memfs-v2` izinli anahtarlar `["name", "description"]`; `legacy` için `["description", "read_only", "limit"]` (`52-54`). V2'de `MEMORY.md` frontmatter **tamamen yasak** (`17-21`).
   - `read_only` **korumalı alan**: ajan tarafından yeni ayarlanamaz, değiştirilemez, kaldırılamaz (`77-106`).
   - Ofis için değer: hafıza dosyalarına ajanın kendi "beni koru/kaldır" yazmasını engelleyen, insan otoritesini koruyan şema düzeyi kapı.

3. **Staged-index pre-commit doğrulayıcı (`agent/memory-constraints.ts:133-233`):**
   - Tüm okumalar `git show :<path>` / `git show <accepted>:<path>` ile **index/HEAD** üzerinden yapılır, çalışma ağacından değil; commit'lenecek içerik doğrulanır (`172`, `189-228`).
   - `.memfs.config.json` değişikliği **insan onayı** gerektirir: `LETTA_MEMORY_CONSTRAINTS_UPDATE=1` yoksa hata (`147-151`).
   - Yerleşim politikası `legacy-only | root-marker | shared-memory`; `--audit` tüm ağacı denetler, normal mod yalnız bu commit'in getirdiği sorunları bloklar (`53-84`, `180-187`).
   - Ofis için değer: `yetenekler/` ve hafıza için "çalışma ağacını değil commit'i denetle" kuralı; limit değişikliğini insan onayına bağlar.

4. **Onarım marker'ı ve `gave_up` durumu (`memory-repair.ts:25-131`, `226-371`):**
   - `MemoryRepairMarker { signature, pid, started?, state: "running" | "gave_up" }` (`29-34`); imza `${kind}:${remoteHead||"none"}` (`38-43`).
   - `checkAndClaimRepairMarkerUnlocked()` aynı imza + canlı süreç (`isSameProcessRunning`) varsa `"running"`, `gave_up` ise tekrar denemez; değilse atomik olarak `running` yazar (`73-104`).
   - İşçi bitince: çakışma veya kirli durum, veya `kind=conflict` iken uzak HEAD'in merge edilmediği (`merge-base --is-ancestor` başarısız) tespit edilirse `gave_up` yazılır ve worktree temizlenir (`251-338`). Ağaç doğrulamayı hâlâ geçmiyorsa `landResult.status === "invalid"` → `gave_up`.
   - Ofis için değer: başarısız onarımın sonsuz yeniden denenmesini engelleyen, süreç-canlılığına dayalı (PID + start-time) kilit; "yarım kalan onarım sessizce kaybolmaz".

## 3. Hasat Kimlikleri
- `R28-001`..`R28-004` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-062` (`memory-tree-constraints`)
