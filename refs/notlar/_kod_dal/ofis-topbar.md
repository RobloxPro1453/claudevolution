# ofis-topbar ajan raporu

Dal: `evrim/km3-ofis-iskelet`
Yazılan dosyalar:
- `ofis/src/components/layout/TopKpiBar.tsx`
- `ofis/src/components/layout/StationDrawer.tsx`

## Props sözleşmesi

`TopKpiBar` (kök `<header className="topbar">`):

```ts
interface TopKpiBarProps {
  snapshot: OfficeSnapshot;
  onNavigate: (view: ViewId) => void;
  onToggleSleep: () => void;
  onOpenKill: () => void;
}
```

`StationDrawer` (kök `<aside className="drawer">`, backdrop **yok**; AppShell yönetir):

```ts
interface StationDrawerProps {
  snapshot: OfficeSnapshot;
  engineId: EngineId;
  tasks: Task[];
  onPauseEngine: (id: EngineId) => void;
  onResumeEngine: (id: EngineId) => void;
  onHandoffTask: (taskId: string, target: EngineId) => void;
  onLeaveNote: (projectId: string, note: string) => void;
  onClose: () => void;
}
```

Not: ilk sürümde `activeView` prop'u vardı; shell sözleşmesine göre kaldırıldı. `tasks` önce snapshot'tan türetiliyordu, sözleşme gereği dışarıdan geliyor (`snapshot.tasks` geçiliyor) ve motora göre filtreleniyor.

## Üst şerit (5 KPI)

1. **Başmimar** → `office`. `engines.find(isMaster)` adı + `score.total`; motor yoksa `kpis.master`.
2. **Kota (5s)** → `fleet`. `kpis.fivePct` ve `kpis.fiveReset`.
3. **Paralel iş** → `office`. Etkin motorların benzersiz `worktree` sayısı (`idle`/`paused` hariç); sıfırsa `kpis.parallel`.
4. **Kalite kapısı** → `board`. `kpis.quality`.
5. **Öz-evrim** → `skills`. `kpis.evolution`.

Sol: `APP_NAME` (yalnız `config/app.ts`), marka işareti, aktif proje adı (taşarsa ellipsis + `title` yol), proje durum rozeti (`running/paused/done/error`).
Sağ: `Uyku engelleme açık/kapalı` gerçek `onToggleSleep` + `aria-pressed` (`settings.sleepPrevention`); `Acil durdur` gerçek `onOpenKill` (onay modalını açar). Tüm KPI'lar `<button className="kpi">`, sayılar `mono tabular`.

## Sağ çekmece sekmeleri

- **Özet ve kontrol:** görev, worktree, 5s kota çubuğu + sıfırlanma, Başmimar skoru (Zekâ, Verim, Kota, Sıcak bağlam; `score-row`), `Duraklat`/`Devam ettir` (`engine.status === "paused"` ise devam), `Başka motora devret` (açık görev seçimi + etkin hedef motor seçimi, ikisi de hazır değilse seçim yok/açıklama).
- **Canlı log:** motor durumuna göre 4–6 deterministik satır (uydurma ama gerçekçi akış), zamanlar `motor id` tohumundan üretilen `mono tabular` saatler. Gerçek Tauri bağlantısında buradan besleneceği belirtilir.
- **Masa notu:** aktif projeye `textarea` + `Notu bırak`; boş/yalnız boşluksa `disabled`. Gönderim sonrası `Not iletildi` rozeti; aktif proje yoksa kilitli.

Başlıkta motor adı, durum rozeti (`coding/reviewing/waiting_quota/handoff/idle/paused`), `Başmimar` rozeti ve `Kapat` (`onClose`) var. Footer aktif proje + skor özeti. Motor snapshot'ta yoksa bileşen `null` döner. Motor değişince sekme/not/seçimler sıfırlanır. Escape kapatma AppShell'e ait (burada dinlenmiyor).

## Ortak sınıflar / ek ihtiyaç

Kullanıldı: `topbar`, `topbar-brand`, `brand-mark`, `brand-name`, `kpi-strip`, `kpi`, `kpi-label`, `kpi-value`, `topbar-actions`, `badge*`, `dot*`, `chip*`, `btn*`, `drawer`, `drawer-head`, `drawer-body`, `drawer-foot`, `view-tabs`, `tab`, `stack`, `row`, `row-wrap`, `between`, `grow`, `grid grid-2`, `field`, `label`, `hint`, `bar`, `bar-fill`, `score-row`, `score-bar`, `score-fill`, `list`, `list-row`, `select`, `textarea`, `divider`, `mono`, `tabular`, `muted`, `small`, `tiny`, `secondary`, `strong`.

Ek CSS gerekmedi. Yalnız üç yerde küçük satır içi stil: proje adı ellipsis, sekme şeridi yan boşluğu, `score-bar` span'inin blok davranışı.

## Bilinen eksikler / dikkat

- `kpis.fiveReset`, `kpis.quality`, `kpis.evolution` mock'tan gelen hazır metin olarak gösteriliyor; ISO tarih gelirse biçimlendirme yok.
- Log içeriği gerçek değil, duruma göre deterministik örnek metin (şartname istediği gibi).
- Sekmeler `role="tab"` ile işaretli; `aria-controls`/panel id'leri eklenmedi.
- `liveWorktrees` sıfır olduğunda `kpis.parallel` yedeği kullanılıyor; iki kaynak çelişirse üst şerit KPI özetini esas alır.

## Test

Typecheck/build çalıştırılmadı (ajan kuralı: npm/git/cargo yok).
