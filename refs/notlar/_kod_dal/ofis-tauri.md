# ofis-tauri — KM3 Tauri v2 kabuğu

Dal: `evrim/km3-ofis-iskelet`. Bu ajan git/npm/cargo komutu çalıştırmadı.

## Yazılan dosyalar

- `ofis/src-tauri/Cargo.toml` — paket `ofis`, sürüm `0.1.0`, edition `2021`; `[lib] ofis_lib` (`staticlib`, `cdylib`, `rlib`); `tauri-build = "2"`, `tauri = "2"`, `serde = "1"` (`derive`), `serde_json = "1"`.
- `ofis/src-tauri/build.rs` — `tauri_build::build()`.
- `ofis/src-tauri/tauri.conf.json` — `$schema` v2; `productName: "XXX"`, `version: "0.1.0"`, `identifier: "com.claudevolution.ofis"`; `devUrl` `http://localhost:1420`, `beforeDevCommand` `npm run dev`, `beforeBuildCommand` `npm run build`, `frontendDist` `../dist`; tek pencere `main` 1280×860 (min 1080×720), başlık `XXX`; `csp: null`; `bundle.active: true`, `targets: "all"`, `icon: []`.
- `ofis/src-tauri/src/lib.rs` — `run()` + `tauri::generate_handler![ping]` + `#[tauri::command] ping() -> "pong"`.
- `ofis/src-tauri/src/main.rs` — Windows'ta release için `windows_subsystem = "windows"`, `ofis_lib::run()`.
- `ofis/src-tauri/capabilities/default.json` — `identifier: "default"`, `windows: ["main"]`, `permissions: ["core:default"]`.
- `ofis/README.md` — `npm.cmd install`, `npm.cmd run dev`, `cargo check`, `npm.cmd run tauri dev`; `APP_NAME`, mockClient, tasarım kırmızı çizgileri.

## Varsayılanlar ve kararlar

- Tauri sürümü sabitlenmedi, `"2"` aralığı istendiği gibi bırakıldı (Cargo.lock üretilmedi).
- `app.windows[0].label` `"main"` olarak açıkça yazıldı; capability dosyası bu etikete bağlanır.
- `src/config/app.ts` içindeki `APP_NAME = "XXX"` ile `productName` / pencere `title` aynı tutuldu. Sonradan ad değişirse iki yer birlikte güncellenmeli (Rust tarafı derleme zamanında `tauri.conf.json`'dan okur).
- Kullanılmayan `serde` / `serde_json` şimdilik yalnız gelecek komutlar için duruyor.

## Bilinen eksikler

- `bundle.icon` boş. `tauri build` / NSIS paketleme simge seti olmadan başarısız olabilir; `src-tauri/icons/` eklenip `bundle.icon` doldurulmalı.
- `cargo check` bu ajan tarafından çalıştırılmadı; `Cargo.lock` ve `target/` bilinçli olarak üretilmedi.
- `frontendDist: "../dist"` yalnız üretim derlemesinde aranır. `tauri build` öncesi `npm.cmd run build` gerekir; `cargo check` (debug) ve `tauri dev` için gerekmez.
- `ping` dışında köprü komutu yok. KM3'ün `worktree.rs`, `process.rs`, `git_diff.rs`, `bridge.rs`, tray/bildirim modülleri bu kabuğa henüz eklenmedi; sonraki adım.
- Eklenti izinleri (dialog, fs, notification, shell vb.) eklenmedi; gerektiğinde `capabilities/default.json` ve `Cargo.toml` birlikte güncellenmeli.

## Test / deneme notu

Derleme ve arayüz komutları **çalıştırılmadı** (ajan kuralı). Ana ajan `cargo check` ile doğrulamalı.
