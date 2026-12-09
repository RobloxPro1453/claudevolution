# `ofis/` tasarım sistemi — koyu cam (glassmorphism)

Tek doğru bu dosya. Yeni renk, yeni CSS dosyası, yeni ikon seti yok.

## Yön

Koyu, katmanlı, yumuşak: arkada mor/camgöbeği ışık lekeleri, önde buzlu cam paneller.
Köşeler 18–24 px, saç teli yerine 1 px ışık kenarı, gölge yumuşak ve derin. Tek vurgu
gradyanı menekşe → camgöbeği (`#8B7CFF → #45D6E8`). Tipografi Segoe UI Variable; başlıklar
600 ve sıkı (`-0.02em`). Hareket 180–340 ms, `--ease` eğrisiyle, abartısız.

Yasak: düz siyah zemin + düz kutu, neon çerçeve, gölgesiz "flat" kart, beyaz tema, emoji,
unicode ikon, `A · B · C` süs dizimi, uydurma sayı/isim.

## Sayfa haritası

```
.shell (grid 272px + 1fr, 16px boşluk)
├── .sidebar            proje listesi · yeni proje · kota
└── .workspace (grid satır: topbar + sahne)
    ├── .topbar         proje adı, yol, durum çipi, % + eylem ikonları
    └── .stage          .office (1fr) + .chat (348px)
```

Sohbet kapalıyken `.stage.is-chat-closed`; proje bittiğinde `.stage.is-done` ve yalnız
`.chat.is-wide` (760 px, ortada). Başka düzen yok.

## Sınıf envanteri

| İş | Sınıflar |
|---|---|
| Kabuk | `.shell`, `.sidebar`, `.brand`, `.brand-mark`, `.brand-name`, `.brand-sub`, `.side-label`, `.side-foot` |
| Proje listesi | `.project-list`, `.project-card`, `.is-active`, `.project-name`, `.project-meta`, `.project-dot`, `.is-running/.is-waiting/.is-done`, `.project-bar`, `.project-bar-fill`, `.new-project` |
| Kota | `.quota`, `.quota-row`, `.quota-bar`, `.quota-bar-fill` |
| Üst çubuk | `.workspace`, `.topbar`, `.topbar-main`, `.project-title`, `.project-path`, `.phase-chip`, `.is-waiting`, `.is-done`, `.topbar-actions`, `.icon-btn`, `.is-on`, `.progress`, `.progress-fill`, `.progress-label` |
| Sahne | `.stage`, `.is-chat-closed`, `.is-done` |
| Ofis | `.office`, `.office-head`, `.office-title`, `.office-note`, `.desks`, `.desk`, `.is-architect`, `.desk-top`, `.desk-avatar`, `.desk-name`, `.desk-role`, `.desk-status`, `.status-dot`, `.is-working`, `.is-thinking`, `.is-waiting`, `.desk-task`, `.desk-bar`, `.desk-bar-fill`, `.tone-violet/.tone-cyan/.tone-green/.tone-amber/.tone-pink` |
| Ofis günlüğü | `.office-log`, `.log-row`, `.is-warn`, `.log-time` |
| Sohbet | `.chat`, `.is-wide`, `.chat-head`, `.chat-who`, `.chat-name`, `.chat-status`, `.chat-actions`, `.chat-scroll`, `.msg`, `.is-user`, `.msg-body`, `.msg-meta`, `.msg-attachments`, `.attach-chip`, `.chat-empty`, `.composer`, `.composer-box`, `.composer-input`, `.composer-hint`, `.send-btn` |
| Ayarlar | `.sheet-backdrop`, `.side-panel`, `.panel-head`, `.panel-title`, `.panel-body`, `.panel-section`, `.panel-label`, `.setting-row`, `.setting-text`, `.setting-title`, `.setting-note`, `.switch`, `.is-on`, `.switch-knob`, `.segmented`, `.segment`, `.is-active` |
| Sihirbaz | `.modal-backdrop`, `.wizard`, `.wizard-head`, `.wizard-brand`, `.wizard-dots`, `.dot`, `.is-on`, `.wizard-step`, `.wizard-question`, `.wizard-sub`, `.choice-grid`, `.choice-card`, `.is-picked`, `.choice-check`, `.choice-label`, `.choice-note`, `.wizard-foot`, `.wizard-note`, `.field`, `.field-label`, `.input`, `.input--area` |
| Ortak | `.btn`, `.btn--primary`, `.btn--ghost`, `.btn--danger`, `.btn-row`, `.empty`, `.empty-title`, `.empty-text`, `.kbd`, `.hint-line`, `.spinner` |

Satır içi `style` yalnız dinamik değer için: yüzde genişliği (`width`) ve masa konumu
(`left`, `top`). Başka satır içi stil yok.

## Dil

- Türkçe, sade cümle düzeni. Ekran başlıkları bir işi anlatır, süs değildir.
- Her dize `state`/`project` içinden gelir; uydurma veri yok. Örnek metin gerekiyorsa
  var olan alanı kullan.
- Standart eylemler: "Yeni proje", "Duraklat", "Sürdür", "Proje ayarları", "Gönder".
- Emoji yok. İkon yalnız `lucide-react` (16–18 px, `strokeWidth={1.8}`).

## Sınırlar

- Ajan yalnız kendi dosyasına yazar. `src/styles/*`, `src/api/*`, `src/App.tsx`,
  `src/components/layout/*`, `src/views/WorkspaceView.tsx` dokunulmaz.
- `npm install`, `npm run dev`, `npm run build` çalıştırılmaz. `npm run typecheck` serbest.
- Git komutu yok. Türkçe dışında metin yok.
