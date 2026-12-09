# ofis-shell — `AppShell.tsx` + `Sidebar.tsx`

Dal: `evrim/km3-ofis-iskelet`. Yazılan tek dosyalar:

- `ofis/src/components/layout/AppShell.tsx`
- `ofis/src/components/layout/Sidebar.tsx`

## Props sözleşmesi (diğer ajanlar için beklenen)

### `TopKpiBar` — `topbar` ajanı
AppShell şu props'ları geçiriyor:
```ts
{ snapshot: OfficeSnapshot; onNavigate: (v: ViewId) => void; onToggleSleep: () => void; onOpenKill: () => void }
```
Kök eleman **`<header className="topbar">`** olmalı; `.topbar` CSS'i `grid-column: 1 / -1` ile 48px şeridi kuruyor.

### `StationDrawer` — `topbar` ajanı
AppShell şu props'ları geçiriyor:
```ts
{
  snapshot: OfficeSnapshot;
  engineId: EngineId;          // seçili motor, null değil
  tasks: Task[];               // snapshot.tasks (tamamı; çekmece kendi filtreler)
  onPauseEngine: (id: EngineId) => void;
  onResumeEngine: (id: EngineId) => void;
  onHandoffTask: (taskId: string, target: EngineId) => void;
  onLeaveNote: (projectId: string, note: string) => void;
  onClose: () => void;
}
```
**Önemli:** Arka plan (`div.drawer-backdrop`) ve Escape dinleyicisi AppShell'de. `StationDrawer` yalnız `div.drawer` panelini render etmeli, kendi backdrop'ünü **eklememeli** (aksi hâlde çift karartma olur).

### `Sidebar` — bu dosya
Kendi props tipi `AppShellProps`'tan `Pick` ile türetildi (`types.ts` değişmedi):
`snapshot, activeView, onNavigate, onSelectProject, onTogglePriority, onCreateProject, onAdoptProject, onOpenSettings, onOpenChat, onToggleTheme`.

## Uygulananlar

- **AppShell:** `.app-shell` grid (48px üst / 240px sol / scroll'lu `main`). `TopKpiBar` ve `Sidebar` root'ları doğrudan grid çocuğu. `selectedEngine` doluysa backdrop + `StationDrawer`; boşsa hiçbiri. Backdrop tıklaması ve Escape `onSelectEngine(null)` çağırır.
- **Sidebar projeler:** durum noktası (`dot-ok/dot-warn/dot-err/dot`), ad (ellipsis), yıldız düğmesi (`aria-pressed`, öncelikte `--status-warn`), tıklayınca `onSelectProject`. `Yeni proje` / `Klasör devral` gerçek callback. Boş liste durumu var.
- **5 görünüm:** `VIEWS` üzerinden; aktif `nav-item active` + `aria-current="page"`; `title` olarak `hint`.
- **Alt:** `Ofis sohbeti`, tema düğmesi (`Koyu temaya geç` / `Aydınlık temaya geç`, gerçek `onToggleTheme`), `Ayarlar`. Ölü buton yok.
- Tema `data-theme` App.tsx'te; burada dokunulmadı. `APP_NAME` Sidebar'da kullanılmadı (marka üst şeritte), import edilmedi.

## Ortak sınıflar

`app-shell, topbar (TopKpiBar'da), sidebar, sidebar-section, sidebar-title, sidebar-list, sidebar-item, name, sidebar-nav, nav-item, nav-dot, sidebar-foot, main, btn, btn-sm, btn-ghost, grid grid-2, grow, dot, dot-ok/warn/err, tiny, muted, mono`.

İç düğme yerleşimi için az miktarda satır içi stil (proje satırındaki seçim ve yıldız düğmesi) — yeni CSS dosyası/sınıf açılmadı; `app.css` sahipliği başka ajanda olduğu için bilinçli tercih.

## Bilinen eksikler / derleme notları

- `TopKpiBar.tsx` ve `StationDrawer.tsx` henüz yok (layout klasörü boştu). Bu iki dosya gelene kadar `tsc` bu importlarda hata verir; sözleşme yukarıdaki gibi.
- `TopKpiBar` kökü `.topbar` sınıfını taşımazsa grid bozulur (AppShell sarmalayıcı eklemiyor).
- Tailwind kullanılmadı. Lucide kullanılmadı; yıldız inline SVG.
- Typecheck/build **çalıştırılmadı** (git/npm yasak; bağımlı dosyalar da eksik).
