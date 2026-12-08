# R62 İnceleme Notu: `claude-squad`

> **LİSANS UYARISI:** `AGPL-3.0` — bu depodan **kod kopyalanmaz/aktarılmaz**. Tüm maddeler yalnız **kavramsal desen**; `adapt` adımları sıfırdan yazımı söyler.

- **Kaynak:** `refs/yenirefs/claude-squad` (85 dosya — Go/TUI, `session/`, `config/`, `app/`, `ui/`)
- **Lisans:** `AGPL-3.0` (`LICENSE.md:1-660`, GNU AGPL v3 metni) — **YALNIZ DESEN**
- **Akıllı Ofis Rolü:** `core/worktree/lifecycle.js` için **duraklat/devam et defteri**: iş `Pause` edilmeden önce yerel commit'lenir, worktree silinir ama dal korunur; `Resume` önce worktree'yi doğrular ve diskteki commit'lenmemiş işi ezmez.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `session/instance.go` | 671 | `Status` (Running/Ready/Loading/Paused), `Pause()`, `Resume()`, `TapEnter()`, `HasUpdated()` | **desen (AGPL)** |
| `session/storage.go` | 149 | `InstanceData` / `GitWorktreeData` / `DiffStatsData` JSON şeması, Save/Load/Update/Delete | **desen (AGPL)** |
| `config/state.go` | 139 | `state.json`: `help_screens_seen` bitmaskı + `instances` ham JSON; bozuk dosyada varsayılana dönme | **desen (AGPL)** |
| `app/app.go` | 1075 | Bubble Tea döngüsü: metadata turu, durum geçişleri, sürüm korumalı debounce | **desen (AGPL)** |
| `session/git/worktree*.go` | 138-236 | worktree oluştur/doğrula/temizle, commit | **desen (AGPL)** |
| `session/tmux/tmux.go` | 526 | tmux oturum yönetimi | **atla (AGPL + tmux bağımlı)** |
| `ui/**` | 98-407 | TUI bileşenleri | **atla (kozmetik)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Pause = önce commit, sonra sök (`instance.go:422-507`):**
   - Sıra: `IsValidWorktree` → `IsDirty` ise `CommitChanges("[claudesquad] update from '<title>' on <RFC822> (paused)")` → `DetachSafely` → worktree `Remove()` → `Prune()` → `Status = Paused`.
   - Dirty commit **başarısızsa erken dönülür** ("avoid corrupted state", `:467-472`) — yarım pause, iş kaybı demektir.
   - Dal korunur, yalnız worktree dizini gider; dal adı panoya kopyalanır (`:500`).

2. **Orphan worktree kurtarma (`instance.go:433-457`):**
   - `IsValidWorktree()` hata/`false` ise dirty kontrolü ve `Remove` atlanır; kalan dizin `os.RemoveAll`, ardından `Prune()`; yine `Paused`'a geçilir ki kullanıcı `Resume` ile kurtarabilsin.
   - Neden değerli: git worktree yolu silinmişse `git status` komutları hata verir ve naif kodda oturum "ölü ama kurtarılamaz" hâle gelir.

3. **Resume: doğrula, ez, sonra başlat (`instance.go:509-560`):**
   - `IsBranchCheckedOut()` ise **reddedilir** ("branch is checked out, please switch to a different branch", `:519-524`) — aynı dal iki worktree'de açılamaz.
   - Worktree geçerliyse **dokunulmaz** (tmux çöktüğü için pause edilmiş örnekte commit'lenmemiş iş diskte durur, `:526-539`); geçersizse `Setup()` yeniden kurar.
   - tmux oturumu hâlâ varsa `Restore()`, yoksa `Start()`; Start başarısızsa worktree temizlenir.

4. **Durum makinesi ve otomatik onay (`app/app.go:238-260`):**
   - `metadataUpdateDoneMsg` turunda: `Paused` atlanır; `updated` → `Running`; `!updated && hasPrompt` → `TapEnter()`; aksi `Ready`.
   - `TapEnter` yalnız `started && AutoYes` ise tuş gönderir (`instance.go:358-366`) — otomatik onay opt-in.
   - Her tur sonunda bir sonraki metadata turu planlanır (`:260`), yani döngü kendi kendini besler; `previewTickMsg` 100 ms (`:200-208`).

5. **Kalıcı defter (`session/storage.go:11-42`; `config/state.go:40-126`):**
   - `InstanceData`: `title, path, branch, status, height, width, created_at, updated_at, auto_yes, program, worktree{repo_path, worktree_path, session_name, branch_name, base_commit_sha, is_existing_branch}, diff_stats{added, removed, content}`.
   - `State`: `help_screens_seen uint32` (bitmask) + `instances json.RawMessage`.
   - Yükleme hatasında **varsayılan duruma düşer ve uyarır** (`:56-87`); dosya yoksa varsayılanı yazar.
   - Kaydetme yalnız başarılı `Start` sonrası yapılır (`app.go:223-226`); başarısız başlatma listeden silinir (`:217-221`).

6. **Sürüm korumalı debounce (`app/app.go:279-287`, `:880-885`):**
   - `branchSearchDebounce = 150 * time.Millisecond`; debounce mesajı geldiğinde `msg.version != BranchFilterVersion()` ise **sonuç atılır** (bayat yanıt yeni filtreyi ezmez).
   - Neden değerli: asenkron arama/LLM çağrılarında yarış koşulu; `ofis/` UI'ında da aynı desen gerekir.

7. **`base_commit_sha` (`storage.go:33`):**
   - Worktree'nin türediği commit saklanır; diff istatistiği bu tabana göre hesaplanır (`app.go:251-258`'de "base commit SHA not set" hatası özel olarak susturulur).
   - Neden değerli: "bu ajan ne değiştirdi" sorusu dalın tamamı değil, ayrılma noktasından itibaren yanıtlanır.

## 3. Hasat Kimlikleri
- `R62-001`..`R62-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-101` (`worktree-pause-resume-ledger`)
- **Lisans notu:** tüm `adapt` alanları sıfırdan yazım ister; AGPL kodu kopyalanmaz.
