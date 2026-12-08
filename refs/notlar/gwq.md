# R84 İnceleme Notu: `gwq`

- **Kaynak:** `refs/yenirefs/gwq` (121 dosya — Go CLI, `cobra` + `doublestar`)
- **Lisans:** `Apache-2.0` (`LICENSE:1-2`, dosya `Copyright [yyyy] [name of copyright owner]` şablonu — telif satırı **doldurulmamış**; repo sahibi `d-kuro`, `go.mod` modülü `github.com/d-kuro/gwq`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Hafif git worktree yaşam döngüsü CLI'ı. `ofis/` için üç somut kazanç: **`.git` dosyası/dizini ayrımıyla worktree keşfi** (submodule ve bare-layout tuzakları), **süre-bazlı sona erme + kirli-ağaç koruması** ile güvenli temizlik, ve **`(mutlak yol, sha256)` anahtarlı güven defteri**.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `internal/git/git_worktree.go` | 119 | `git worktree list --porcelain` ayrıştırıcı, `AddWorktree`/`AddWorktreeFromBase`/`RemoveWorktree`/`PruneWorktrees` | **kullan (Apache-2.0)** |
| `internal/worktree/worktree.go` | 242 | `Manager`: `Add`, `RemoveWithBranch`, `GetWorktreePath`, `ValidateWorktreePath`, `preparePath`, `generateWorktreePath` | **kullan (Apache-2.0)** |
| `internal/worktree/copy_files.go` | 199 | `CopyFilesWithGlob`: glob + symlink-güvenli kopyalama, `.git` koruması, hedef-içi atlama | **kullan (Apache-2.0)** |
| `internal/cmd/prune.go` | 167 | `gwq prune [--expired] [--dry-run] [--force]`: ana worktree asla silinmez, kirli ağaç atlanır | **kullan (Apache-2.0)** |
| `internal/registry/registry.go` | 212 | `Registry` (`sync.RWMutex`): `Register`/`Unregister`/`ListExpired`/`Cleanup`, `~/.config/gwq/registry.json` | **desen** — kaydetme **atomik değil** (aşağıda) |
| `internal/discovery/discovery.go` | 293 | `DiscoverGlobalWorktrees`: `filepath.WalkDir` ile repo sınırı, `.git` dosyası vs dizini, submodule ve `.bare` düzeni ayrımı | **kullan (Apache-2.0)** |
| `internal/config/trust.go` | 273 | `TrustStore`: `(absPath, sha256)` güven defteri, atomik yazma, symlink reddi, terminal kontrol-karakter temizliği | **kullan (Apache-2.0)** |
| `internal/cmd/status_collector.go` | 506 | Durum toplayıcı (git durumu + aktif süreçler) | **desen** — açılmadı, `doğrulanamadı` |
| `internal/cmd/remove.go` | 381 | `remove` komutu (worktree + dal silme) | **desen** — açılmadı |
| `internal/tmux/*` (5 dosya) | 29–233 | tmux oturum eşleme | **atla (kapsam dışı)** |
| `internal/{ui,table,finder,shell,command,duration,utils,url,template,filesystem}` | 37–362 | Arayüz, tablo, bulanık bulucu, şablon, yol genişletme | **atla (kısmi)** — yalnız `template.go`/`url.go` dolaylı kullanıldı |
| `cmd/gwq/main.go` | 8 | Giriş noktası | **atla** |
| `*_test.go` (~25 dosya) | 28–1066 | Birim testleri (özellikle `trust_test.go` 604, `copy_files_test.go` 451) | **test** (okunmadı) |
| `docs/`, `.github/`, `Makefile`, `.goreleaser.yaml` | — | Doküman, CI, paketleme | **atla** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **`--porcelain` Ayrıştırma ve "İlk = Ana" Kuralı (`git_worktree.go:13-64`):**
   - `strings.CutPrefix(lines[i], "worktree ")` ile blok başlar; iç satırlarda `branch ` ve `HEAD ` önekleri okunur (`:23-36`).
   - `refs/heads/` öneki kırpılır (`:32`); dal boşsa `getCurrentBranch(path)` ile tamamlanır (`:39-41`).
   - Yorum: "git lists the main worktree, or the bare repository, first" → `worktrees[0].IsMain = true` (`:58-61`).
   - `CreatedAt` **`os.Stat(path).ModTime()`**'dan alınır (`:43-47`) — bu bir *yaklaşıklık*: dizin mtime'ı gerçek oluşturma zamanı değildir. Uyarlarken `RegisteredAt` kullanılmalı.
   - Değer: `ofis/` worktree envanteri için `git` çıktısına bağlı, sağlam ayrıştırma.

2. **Süre-Bazlı Sona Erme (Registry, `registry.go:14-30, 174-188`):**
   - `WorktreeEntry.ExpiresAt *time.Time` — **işaretçi** (pointer) ki "sona erme yok" ile "süresi geçmiş" ayrılabilsin (`:21`).
   - `IsExpired()`: `ExpiresAt == nil` → `false`; aksi halde `time.Now().After(*e.ExpiresAt)` (`:25-30`).
   - `ListExpired()` yalnız süresi geçenleri döner (`:175-188`).
   - Değer: `ofis/` geçici worktree'lerine **opsiyonel TTL** vermenin en temiz Go/JS karşılığı: `expiresAt: null | Date`.

3. **Güvenli Temizlik: Üç Bağımsız Koruma (`prune.go:82-157`):**
   - **Ana worktree asla silinmez**: `if entry.IsMain { skipped++; continue }` (`:83-90`).
   - **Kirli ağaç atlanır** (force yoksa): `isWorktreeDirty()` → `git -C <path> status --porcelain`, çıktı boş değilse kirli (`:92-109`, `:159-167`).
   - **`--dry-run`**: hiçbir mutasyon yok, yalnız "Would remove/skip" basar (`:85-131`, `:150-154`).
   - **Dizin zaten yoksa** git'e dokunmadan yalnız kayıt silinir (`:111-125`).
   - Her adımda `removed`/`skipped` sayacı ve sonda tek satır özet (`:150-154`).
   - Değer: `ofis/` worktree temizliği için birebir kural seti — `core/autonomy/recover.js` ve `vibe-kanban`'ın `cleanup_suspected` mantığını tamamlar.

4. **Repo Sınırında Keşif: `.git` Dosyası vs Dizini (`discovery.go:47-107`):**
   - `.git` **dizini** → ana checkout; `IsMain: true` ve `filepath.SkipDir` ile **içeri hiç girilmez** (`:72-75`).
   - `.git` **dosyası** ve içeriği `gitdir: ` ile başlıyorsa → bağlı worktree adayı (`:77-92`).
   - `isSubmoduleGitDir(gitDir)` → alt modüller **elenir** (`:88-92`).
   - `bareGitDir(path, gitDir)` → `.bare` düzeni: kök taranır, çıplak repo atlanır (`:94-99`).
   - WalkDir hatası `return nil` ile yutulur: "Skip errors and continue walking" (`:52-54`).
   - Değer: `ofis/` paylaşılan bir `basedir` altında birden çok repoyu tararken alt modül ve bare-layout tuzaklarına düşmez.

5. **Eşzamanlı `git` Alt Süreç Tavanı (`discovery.go:110-111`):**
   - `const maxGitWorkers = 8` — "bounds concurrent git subprocesses during discovery".
   - `extractAll` aday sırasını korur, bilgisi okunamayanları düşürür (`:118-120`).
   - Değer: Windows'ta eşzamanlı `git` süreç patlamasını önleyen sabit; `core/autonomy/` paralel işlerinde aynı tavan.

6. **`(Yol, SHA-256)` Anahtarlı Güven Defteri (`trust.go:30-119`):**
   - `trustEntry{Path, SHA256, TrustedAt}`; `IsTrusted(absPath, sha256)` **her ikisini** eşler (`:37-41`, `:80-90`).
   - Yani dosya **içeriği değişirse güven düşer** — yeniden onay istenir. `Add()` yolu anahtar kabul edip sha'yı günceller (`:96-113`).
   - **Bozuk/eksik defter ölümcül değil**: eksik dosya → boş defter; bozuk JSON veya bilinmeyen `version` → `stderr`'a uyarı + boş defter, "startup must not be blocked" (`:48-77`).
   - `trustStoreVersion = 1`, `trustStorePerm = 0o600` (`:19-21`).
   - Değer: `ofis/` proje-yerel yapılandırma/`AGENTS.md` onayı için hazır model; "içerik değişti ⇒ yeniden onay" kuralı R48'in `_tag: cv-managed` yaklaşımını tamamlar.

7. **Atomik ve Anti-Tamper Yazma (`trust.go:121-165`):**
   - `os.Lstat(path)` ve `ModeSymlink` → `"refusing to write trust store: ... is a symlink"` (`:123-127`).
   - `os.CreateTemp(dir, base+".tmp-*")` — yorum: "`O_CREATE|O_EXCL` + rastgele sonek + mod 0600, böylece saldırgan geçici yola symlink yerleştirip yazmayı yönlendiremez" (`:143-149`).
   - `Write` → `Close` → `os.Rename(tmp, path)`; her hata yolunda `os.Remove(tmpPath)` (`:151-163`).
   - Değer: **Windows'ta `os.Rename` var olan hedefi değiştirir** (Go 1.5+); bu desen `core/autonomy/lock.js`'in atomik yazımıyla uyumlu.

8. **Terminal Kontrol-Karakter Temizliği + 4 KiB Önizleme Sınırı (`trust.go:18-23, 216-273`):**
   - `promptPreviewLimit = 4096` — yorum: "hostile veya kazara büyük `.gwq.toml`, `[y/N]` istemini ekrandan kaydırmasın" (`:22`).
   - `sanitizeForTerminal()`: `\n`/`\t` geçer; `r < 0x20` veya `0x7f ≤ r ≤ 0x9f` → `\xHH` kaçışı (`:259-272`).
   - Gerekçe yorumda: ANSI/OSC dizileriyle ekran temizleme, imleç taşıma veya **sahte `[y/N]` istemi** üretilemesin; C1 kontrolleri modern terminallerde UTF-8 ile de çalıştığı için kaçışlanır (`:219-221`, `:256-258`).
   - `isStdinInteractive()` (`term.IsTerminal`) → TTY yoksa güven istemi çalışmaz (`:200-203`).
   - **"Asla stdout'a yazma"** kuralı: "shell integration (`gwq cd`, completion) uses stdout as a protocol" → istem `os.Stderr`'e yazar (`:205-213`).
   - Değer: `ofis/` onay istemlerinde (ve MCP stdio'da) **kanal ayrımı + kaçış temizliği** için birebir.

9. **Glob Kopyalamada Symlink ve `.git` Koruması (`copy_files.go:1-100`):**
   - `doublestar.GlobWalk(..., doublestar.WithNoFollow())` — `**` symlink'li dizinlere girmez (`:60-65`).
   - `isGitMetadata(relPath)`: `.git` segmenti **`strings.EqualFold`** ile aranır — "case-insensitive filesystems" için (`:192-199`). Yorum: kopyalamak yeni worktree'nin kendi `.git` dosyasını ezerdi (`:193-194`).
   - Symlink **dosya** → normal dosya olarak kopyalanır; symlink **dizin** → atlanır, hata sona saklanır (`:79-89`, `:118-125`).
   - `c.copied[relPath]` ile "Each file is copied at most once" (`:16-19`, `:74`).
   - Değer: `ofis/` worktree hazırlığında `.env`/`node_modules` kopyalarken `.git` bozulmasını önler.

10. **Hedef-İçinde Olma Tespiti: `os.SameFile` (`copy_files.go:127-147`):**
    - `inDestination()` her üst dizini `fs.Stat` + **`os.SameFile(info, c.dstInfo)`** ile karşılaştırır, sonucu `dstDirs` haritasında önbellekler (`:130-147`).
    - Gerekçe: `basedir = "./worktrees"` gibi hedef kaynak içindeyse sonsuz kopyalama olur; kimlik karşılaştırması **symlink ve harf büyüklüğü farkını** da yakalar (`:127-129`).
    - Değer: Windows'ta `C:\Proj\wt` vs `c:\proj\wt` tuzağı; yol-metin karşılaştırması yeterli değil, kimlik gerekli.

11. **Aynı Dosyaya Kesme Koruması (`copy_files.go:165-173`):**
    - Yorum: "Creating dstPath truncates it. When it resolves to the source file, e.g. through a symlink checked out in both worktrees, that would empty it."
    - Çözüm: kaynak `Stat()` + `os.SameFile(srcInfo, dstInfo)` → eşitse **hiç yazma** (`:167-173`).
    - Değer: iki worktree'de paylaşılan symlink'li dosyanın sıfırlanması gibi veri kaybı sınıfını kapatır.

12. **Şablon Adlandırmada Sessiz Geri Düşüş (`worktree.go:194-241`):**
    - `template.New(...)` hatası → `url.GenerateWorktreePath(...)` (`:223-227`); `processor.GeneratePath` hatası → aynı geri düşüş (`:229-234`).
    - Yani **bozuk kullanıcı şablonu işlemi durdurmaz**, varsayılana döner. Dezavantaj: kullanıcı hatasını görmez (log yok). **Uyarlarken en az bir uyarı basılmalı.**
    - Per-repo `BaseDir` genel ayarı ezer (`:208-218`).
    - Değer: `ofis/` isimlendirme şablonlarında "çalışmaya devam et" ilkesi; ancak `doğrulanamadı` olan kısım: `template.New`'in hangi durumlarda hata verdiği (dosya okunmadı).

## 3. Tespit Edilen Zayıflıklar (kopyalanmamalı)

- **`Registry.save()` atomik değil** (`registry.go:97-116`): doğrudan `os.WriteFile(r.path, data, 0644)` — geçici dosya + `rename` yok. Çökme anında `registry.json` yarım kalabilir ve `load()` bunu `failed to unmarshal` ile **ölümcül** hata yapar (`:82-84`). `trust.go`'nun aynı repodaki atomik deseni buraya uygulanmamış.
- **`CreatedAt` = dizin mtime** (`git_worktree.go:43-47`); gerçek oluşturma zamanı değil.
- **Keşifte `WalkDir` hataları yutulur** (`discovery.go:52-54`) — izin hatası sessizce "worktree yok" gibi görünür.

## 4. Hasat Kimlikleri
- `R84-001`..`R84-012` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-129` (`worktree-lifecycle-guard`)
