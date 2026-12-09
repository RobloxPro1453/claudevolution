# ofis-modals — modallar + ortak durum bileşenleri

Dal: `evrim/km3-ofis-iskelet`. Yazılan dosyalar:

- `ofis/src/components/common/StateGate.tsx`
- `ofis/src/components/common/ToastHost.tsx`
- `ofis/src/components/modals/OnboardingModal.tsx`
- `ofis/src/components/modals/KillSwitchModal.tsx`
- `ofis/src/components/modals/SettingsModal.tsx`
- `ofis/src/components/modals/GeneralChatDrawer.tsx`

`App.tsx`, `types.ts`, `styles/*`, layout ve view dosyalarına dokunulmadı. Yeni CSS sınıfı/dosyası açılmadı; yalnız `app.css` sınıfları ve az miktarda satır içi stil (skeleton genişliği, modal genişliği, hizalama) kullanıldı.

## Props sözleşmeleri (uygulanan)

`types.ts` değişmedi; bileşenler doğrudan oradaki tipleri kullanıyor:

```ts
StateGateProps        { loading?, error?, empty?, emptyText?, onRetry?, children }
ToastHostProps        { toasts: Toast[]; onDismiss: (id: string) => void }
OnboardingModalProps  { open; snapshot: OfficeSnapshot; onClose; onRescan; onFinish }
KillSwitchModalProps  { open; onClose; onConfirm }
SettingsModalProps    { open; settings: Settings; onClose; onSave(patch: Partial<Settings>) }
GeneralChatDrawerProps{ open; rules: GeneralRule[]; onClose; onSend(text: string) }
```

App.tsx bu altı bileşeni hâlihazırda bu imzalarla render ediyor; ek props gerekmedi.

## Aksiyonlar

- **StateGate:** `loading` → 4 satır skeleton (`role="status"`); `error` → `error-box` + mesaj + `Yeniden dene` (`onRetry`); `empty` → `empty` kutusunda `emptyText` (yoksa "Gösterilecek içerik yok."); hiçbiri yoksa `children`.
- **ToastHost:** toast listesi, türe göre `toast-ok/warn/err` ve nokta rengi; her satırda metin + `Kapat` → `onDismiss(id)`. Otomatik kapanma yok (App'te timeout var). Liste boşsa hiç render etmez.
- **OnboardingModal:** `snapshot.onboarding.engines` kurulu/kurulu değil olarak yeşil-kırmızı nokta ve rozetle listelenir; kurulu olmayanda "Kurulu değil" notu, sahte kurulum butonu yok. Üstte `kurulu / toplam` rozeti. Footer: `Yeniden tara` → `onRescan`, `Kapat` → `onClose`, `Başla` → `onFinish`. Escape kapatır. Motor listesi boşsa `empty` kutusu. Hiç motor kurulu değilse başlanabileceğini söyleyen not gösterilir.
- **KillSwitchModal:** "Tüm işleri durdur" başlığı, üç sonuç satırı (görevler durur, yeni iş başlamaz, worktree'ler korunur) ve "yeniden başlatman gerekir" notu. `Vazgeç` (autoFocus, `onClose`) ve kırmızı `Durdur` (`btn-danger`, `onConfirm`). Escape = Vazgeç; arka plana tıklama bilinçli olarak kapatmıyor.
- **SettingsModal:** altı alan: otomatik başlatma (checkbox), uyku engelleme (checkbox), kota dolunca (select: bekle/API), 3 denemede (select: atla/dondur), bildirimler (checkbox), tema (select: koyu/aydınlık). Seçimler yerel `draft`ta tutulur; `Kaydet` yalnız değişen alanlardan `Partial<Settings>` üretip `onSave(patch)` çağırır, `Vazgeç`/Escape/arka plan `onClose`. Alan seçimine göre kısa açıklama metni değişir.
- **GeneralChatDrawer:** sağdan `drawer` (360px) + kendi `drawer-backdrop`'ü (App kökte render ettiği için backdrop burada gerekli). Mevcut `rules` `panel/list` içinde metin + `tr-TR` tarih olarak listelenir; boşsa "Henüz kural yok." Textarea + `Kuralı kaydet` (`onSend(trim)`, boşsa disabled, Ctrl/Cmd+Enter kısayolu). `Kapat` ve Escape/backdrop `onClose`. Gönderim sonrası textarea temizlenir, drawer kapanana kadar metin korunur.

## Ortak sınıflar

`stack, row, grow, small, hint, muted, secondary, strong, panel, list, list-row, list-main, list-title, list-sub, divider, grid grid-2, field, label, input/select/textarea, btn, btn-primary, btn-ghost, btn-danger, btn-sm, badge, badge-ok/err, dot, dot-ok/warn/err/run, empty, error-box, skeleton, modal-backdrop, modal, modal-head, modal-body, modal-foot, drawer-backdrop, drawer, drawer-head, drawer-body, drawer-foot, toast-host, toast, toast-ok/warn/err`.

## Eksikler / notlar

- `Toast.action` alanı render edilmiyor: `ToastHostProps` içinde aksiyon callback'i yok, ölü buton üretmemek için yalnız metin + kapat gösterildi.
- `StateGate` "busy" durumu sunmuyor; `StateGateProps`'ta böyle bir alan yok. Gerekirse `types.ts` sahibiyle konuşulmalı.
- `OnboardingModal` yalnız Escape ile kapanır; arka plan tıklaması kapatmıyor (kurulum sihirbazında yanlış kapanmayı önlemek için). `Kapat` butonu tam karşılığı.
- `SettingsModal` yerel `draft`ı `open` veya `settings` değişince kaynaktan yeniden yükler; modal açıkken dışarıdan gelen ayar güncellemesi yarım kalan düzenlemeyi sıfırlar (App'te bu durum pratikte yok).
- `GeneralChatDrawer` kendi backdrop'ünü kurar çünkü `App.tsx` onu `AppShell` içinde değil kökte render ediyor; `StationDrawer`'ın aksine çift karartma riski yok.
- `ToastHost` kapanma animasyonu yok; listeden anında çıkar (global `prefers-reduced-motion` ile uyumlu).
- Typecheck: `ofis/node_modules/.bin/tsc.cmd --noEmit -p tsconfig.json` doğrudan çalıştırıldı (npm değil). Altı dosyada hata yok; kalan hatalar yalnız `mockClient.ts` ve henüz yazılmamış dört view dosyasının eksik modül hataları. `build` çalıştırılmadı.
