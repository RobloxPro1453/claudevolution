# R37 İnceleme Notu: `gastown`

- **Kaynak:** `refs/yenirefs/gastown` (1.565 dosya, Go)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2025 Steve Yegge) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/fleet/merge-train.js` için toplu-doğrula-sonra-bisect birleştirme kuyruğu, worktree bütünlük kapısı, çökme-kurtarma checkpoint'i ve hesap rotasyon planı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `internal/refinery/batch.go` | 630 | `BatchConfig`, rebase yığını, toplu kapı + flaky tekrar + bisect + iyi alt küme doğrulama | **kullan (MIT)** |
| `internal/refinery/score.go` | 155 | Açlık önleyici MR öncelik puanı | **kullan (MIT)** |
| `internal/worktree/integrity.go` | 129 | `.git` dizin/dosya bütünlüğü, `gitdir:` hedefi, `HEAD` varlığı | **kullan (MIT)** |
| `internal/checkpoint/checkpoint.go` | 222 | `.polecat-checkpoint.json` yaz/oku/sil, git durumundan yakala | **kullan (MIT)** |
| `internal/quota/state.go` + `rotate.go` | 329 + 215 | `flock`lu kota durumu, `MarkLimited(resetsAt)`, rotasyon planı | **kullan (MIT)** |
| `internal/hooks/merge.go` | 159 | Rol/rig bazlı kanca kaplamalarını matcher bazında birleştir | **kullan (MIT)** |
| `internal/refinery/engineer.go` | 99 KB | Birleştirme motorunun tamamı | **desen (bu tur yalnız batch/score okundu)** |
| `internal/{polecat,mayor,witness,deacon}/` | — | Aktör yaşam döngüleri | **atla (kapsam dışı)** |
| `docs/`, `.beads/` | — | Tasarım belgeleri / yerel sorun izleyici | **atla (kod değil)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Toplu-doğrula-sonra-bisect birleştirme kuyruğu (`internal/refinery/batch.go:202-303`):**
   - `BatchConfig` varsayılanları (`batch.go:29-35`): `MaxBatchSize = 5`, `BatchWaitTime = 30 * time.Second`, `RetryBatchOnFlaky = true`.
   - `ProcessBatch()` sırası: (1) rebase yığını kur, (2) yığın ucunda kapıları bir kez çalıştır, (3) yeşilse fast-forward, (4) kırmızıysa **tüm partiyi bir kez** tekrar dene (flaky test), (5) hâlâ kırmızıysa `bisectBatch()` ile suçluyu izole et, (6) iyi alt kümeyi yeniden kur, kapılardan geçir, geçerse birleştir.
   - Kritik güvenlik: iyi alt küme de kapılarda düşerse **hiçbir şey birleştirilmez** (`"good subset also failed gates, aborting batch"`, satır 297-300).
   - Tek MR'lı parti `processSingleMR()`e düşer (fazladan yük yok).

2. **Ancestry-koruyan rebase yığını + çakışmada sıfırla/yeniden kur (`batch.go:90-186`):**
   - `BuildRebaseStack()` hedefi checkout + pull eder, `baseSHA = git.Rev("HEAD")` saklar.
   - Her MR için önce `BranchExists`, sonra `CheckConflicts(mergeRef, target)`; çakışma varsa `ResetHard(baseSHA)` ve o ana kadarki `stacked` MR'lar `MergeNoFF` ile yeniden uygulanır.
   - `MergeNoFF` gönderilen baş SHA'yı ancestry'de korur; böylece "hangi commit gerçekten hedefe girdi" izlenebilir.

3. **Açlık önleyici puanlama (`internal/refinery/score.go:11-137`):**
   - `ScoreConfig` varsayılanları: `BaseScore = 1000`, `ConvoyAgeWeight = 10.0`/saat, `PriorityWeight = 100.0`, `RetryPenalty = 50.0`, `MRAgeWeight = 1.0`/saat, `MaxRetryPenalty = 300.0`.
   - Formül: `base + convoyAgeWeight*hours + priorityWeight*(4-priority) - min(retryPenalty*retryCount, max) + mrAgeWeight*hours`; P0 +400, P4 +0.
   - Geçersiz öncelik (<0 veya >4) uyarı basıp `priorityBonus = 0`a kırpılır; böylece `-1` sentinel'i P4'ten yüksek puan almaz.
   - Yeniden deneme cezası 300'de kapaklı: sürekli çakışan MR kalıcı olarak dibe itilmez, repo durumu stabilize olunca tekrar denenebilir.

4. **Worktree bütünlük kapısı — fail-closed (`internal/worktree/integrity.go:30-129`):**
   - `ErrIntegrityViolation` sentinel hatası; `Validate()` `.git` işaretini yukarı doğru arar (`TownRoot` sınırı).
   - Dizin ise `validateGitDir()`; dosya ise içerik `gitdir: ` ile başlamalı, hedef boş olmamalı, göreliyse işaretin dizinine göre çözülmeli, hedef var ve dizin olmalı, içinde `HEAD` bulunmalı.
   - `Require` true iken `.git` yokluğu da ihlaldir (polecat/crew/refinery/witness rolleri için).
   - Ofis için: agent worktree'si bozulmuşsa komutu çalıştırmak yerine net hata ile durmak.

5. **Çökme-kurtarma checkpoint'i (`internal/checkpoint/checkpoint.go:19-191`):**
   - Dosya adı sabiti `Filename = ".polecat-checkpoint.json"`; izin `0600`.
   - Alanlar: `molecule_id`, `current_step`, `step_title`, `modified_files`, `last_commit`, `branch`, `hooked_bead`, `timestamp`, `session_id`, `notes`.
   - `Capture()` `git status --porcelain`, `git rev-parse HEAD`, `git rev-parse --abbrev-ref HEAD` çalıştırır; her komutta `util.SetDetachedProcessGroup(cmd)`.
   - `IsStale(threshold)` ve `Summary()` ile yaş/özet; oturum kimliği yoksa `pid-<n>`.
   - Ofis için: bağlam limiti/timeout sonrası yeni oturumun "hangi adımdaydım, hangi dosyalar değişti" sorusunu LLM'e sormadan yanıtlar.

6. **Kilitli kota durumu + rotasyon planı (`internal/quota/state.go:44-112`, `rotate.go:57-120`):**
   - `Manager.lock()` `gofrs/flock` ile `quota.lock` üzerinde özel kilit; `WithLock(fn)` çok adımlı işlemlerde TOCTOU'yu kapatır; `SaveUnlocked` yalnız kilit tutulurken çağrılmalı.
   - `MarkLimited(handle, resetsAt)` `Status=Limited`, `LimitedAt`, `ResetsAt`, önceki `LastUsed` korunur.
   - `PlanRotation()` önce `ClearExpired(state)` ile süresi geçen limitleri açar; **müsait hesaplar yalnız kalıcı durumdan** gelir, pane'lerdeki eski 429 mesajlarından değil (bayat oturumlar havuzu daraltmasın).
   - Token doğrulaması başarısız hesaplar `SkippedAccounts`a yazılır; anahtarlık değişimi `ConfigDirSwaps` ile config-dir başına bir kez planlanır.

7. **Rol/rig bazlı kanca katmanlama (`internal/hooks/merge.go:11-130`):**
   - `MergeHooks()` önce rol kaplaması (`crew`, `witness`, `refinery`, `polecats`, `mayor`, `deacon`), sonra `rig/role` kaplaması uygular.
   - Aynı `matcher`: kaplama tabanı **tamamen değiştirir**; farklı `matcher`: ikisi de kalır; kaplamada boş `hooks` listesi o matcher'ı **açıkça devre dışı** bırakır.
   - Kaplama dosyası adı `gastown__crew.json` → `gastown/crew` (`__` → `/`); bozuk JSON uyarı ile atlanır.
   - `yetenekler/` için birebir desen: taban + rol + rig-rol katmanları, aynı anahtar "override", boş liste "sil", LLM'siz deterministik.

## 3. Hasat Kimlikleri
- `R37-001`..`R37-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-077` (`worktree-bisect-kuyrugu`), `BA-078` (`worktree-crash-checkpoint`), `BA-079` (`kota-hesap-rotasyonu`)
