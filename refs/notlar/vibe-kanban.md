# R61 İnceleme Notu: `vibe-kanban` (`BloopAI/vibe-kanban`)

- **Kaynak:** `refs/yenirefs/vibe-kanban` (2.169 dosya — 33 Rust crate + 5 frontend paketi)
- **Lisans:** `Apache-2.0` (`LICENSE:1-201`) — **Kod + Desen alınabilir (atıf + NOTICE ile)**
- **Akıllı Ofis Rolü:** Tauri v2 Rust arka uç omurgası (`ofis/src-tauri/`): Windows uyumlu izole paralel `git worktree`, penceresiz alt süreç grubu, kilit çakışmasız canlı diff akışı ve çoklu-ajan tek tip log/yorum kokpiti.

## 1. Ana Modüller ve Kapsam

| Crate / Paket | Dosyalar | İşlev | Durum |
|---|---|---|---|
| `crates/worktree-manager/` | `src/worktree_manager.rs` (~580 satır) | Yol-bazlı `tokio::sync::Mutex`, `dunce::canonicalize`, 4 adımlı temizlik, 1 tekrarlı worktree oluşturma | **kullan (Apache-2.0)** |
| `crates/workspace-manager/` | `src/workspace_manager.rs` | İşlemsel geri alma (rollback), uygulama-sahipli alt klasör, öksüz worktree temizliği | **kullan (Apache-2.0)** |
| `crates/utils/` | `command_ext.rs`, `process.rs`, `msg_store.rs`, `log_msg.rs`, `path.rs` | Windows `CREATE_NO_WINDOW`, süreç-grubu sonlandırma, 100 MB halka tamponlu `MsgStore` | **kullan (Apache-2.0)** |
| `crates/git/` | `src/cli.rs` | `--no-optional-locks` + geçici `GIT_INDEX_FILE` ile sıfır-mutasyon diff (`diff_status`) | **kullan (Apache-2.0)** |
| `crates/executors/` | `executors/mod.rs`, `logs/mod.rs`, `logs/utils/patch.rs` | 10+ motor için `CodingAgent` enum'ı, `NormalizedEntry` şeması, RFC 6902 `ConversationPatch` | **desen / kısmi kullanım** |
| `crates/services/` | `diff_stream.rs`, `events.rs` | `notify_debouncer_full` canlı diff izleyici (200 MB tavan, `Drop`'ta iptal) + SQLite preupdate/update kancası | **desen / kısmi kullanım** |
| `crates/tauri-app/` | `src/main.rs`, `*_notifications.rs` | Tauri v2 giriş, yerel tıklanabilir OS bildirimleri ve workspace derin bağlantıları | **desen** |
| `packages/web-core/` | `useJsonPatchWsStream.ts`, `jsonPatch.ts`, `ReviewProvider.tsx` | Immer + RFC 6902 upsert kancası, üstel yeniden bağlanma, satır içi diff yorumlarını prompt Markdown'a derleme | **kullan (Apache-2.0)** |
| `crates/relay-*`, `embedded-ssh`, `remote*` | — | Uzak bulut/relay katmanı (yerel Akıllı Ofis kapsamı dışı) | **atla** |

## 2. Kritik Windows & Tauri v2 Bulgu Özeti

1. **Windows Güvenli Worktree (`worktree_manager.rs:16-388`):**
   - `WORKTREE_CREATION_LOCKS` yol-bazlı `tokio::sync::Mutex` ile eşzamanlı oluşturma/temizleme yarışını engeller.
   - `dunce::canonicalize` ile Windows `\\?\C:\...` UNC öneki uyuşmazlığını çözer; `libgit2` yerine Git CLI kullanarak `sparse-checkout reapply` uyumluluğunu korur.
   - 4 adımlı temizlik: `git worktree remove --force` → `<common_dir>/worktrees/<ad>` sil → `remove_dir_all` → `git worktree prune`.
2. **Penceresiz Süreç Grubu (`command_ext.rs:11-59`, `process.rs:5-31`, `container.rs:1415-1445`):**
   - Windows'ta `CREATE_NO_WINDOW = 0x08000000` ile git/ajan komutlarında siyah konsol penceresi yanıp sönmez.
   - Durdurma: `CancellationToken` + 5 sn zarif bekleme → `kill_process_group` (Windows Job Object / Unix `SIGINT→2s→SIGTERM→2s→SIGKILL`).
3. **Kilit Çakışmasız Canlı Diff (`git/src/cli.rs:173-243`, `diff_stream.rs:95-200`):**
   - `has_changes` için `--no-optional-locks`, `diff_status` için geçici `GIT_INDEX_FILE` kullanılır → çalışan ajanlarla `.git/index.lock` çakışması sıfırlanır.
   - `MAX_CUMULATIVE_DIFF_BYTES = 200 MiB`, `Drop` üzerinde izleyici otomatik iptal edilir.
4. **Tek Tip Ajan Akışı & Satır İçi İnceleme (`logs/mod.rs`, `msg_store.rs`, `ReviewProvider.tsx`):**
   - `NormalizedEntry` + `MsgStore` (100 MB ring buffer + `ready_chunks(1024)` + RFC 6902) tüm motorları tek zaman çizelgesinde birleştirir.
   - `ReviewProvider.tsx:59-88` kullanıcı satır içi diff yorumlarını tek yapısal Markdown bloğuna çevirip ilgili ajana takip komutu olarak gönderir.

## 3. Hasat Kimlikleri
- `R61-001`..`R61-008` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-030` (`worktree-isolation-checklist`), `BA-031` (`inline-diff-review-loop`)
