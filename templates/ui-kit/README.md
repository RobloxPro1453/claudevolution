# ui-kit: tokenlar (bileşen değil)

`tokens.css`, `desktop-design` becerisinin tek ölçeğini CSS değişkeni olarak verir:
yüzeyler (`canvas`/`card`/`field`), iki tema, tipografi/boşluk/köşe ölçeği, odak halkası,
birincil/danger rolleri. **Bileşen kütüphanesi yoktur** — buton/kart sınıfı tanımlanmaz;
ekran kodu kendi öğesini bu tokenlarla kurar, ekrana sabit `#hex`/piksel yazılmaz.

Değerlerin kaynağı ve kontrast hesabı `tokens.css` üst yorumundadır: metin çiftleri
her yüzeyde ≥ 4.5:1, odak halkası ve kontrol kenarı her yüzeyde ≥ 3:1 (WCAG, hesaplanmış).
Özet sınır: `--primary` dolgu rengidir; üzerinde `--primary-foreground` kullanılır,
metin rengi olarak `--text`/`--danger-text` kullanılır. `--line` dekoratif ayraçtır,
kontrol kenarında `--border` kullanılır.

## CSS kullanımı

```html
<link rel="stylesheet" href="tokens.css">
```

Tema seçimi: öznitelik yoksa `prefers-color-scheme` geçerlidir; explicit seçim
`document.documentElement.dataset.theme = "dark"` (ya da `"light"`) ile yapılır ve
sistem tercihini ezer. Odak halkası tokenlarla:

```css
:focus-visible {
  outline: var(--focus-ring-width) solid var(--focus-ring);
  outline-offset: var(--focus-ring-offset);
}
```

## Token → egui eşlemesi

egui tarafı `templates/stacks/rust-egui/src/theme.rs` const'larıdır (bağımlılıksız;
renkler `[u8; 3]` RGB üçlüsüdür). Çevirme proje tarafındandır, örn.
`egui::Color32::from_rgb(c[0], c[1], c[2])` ile `Visuals` alanlarına bağlama.
Şablonda `main.rs`'e yalnız `mod theme;` bildirimi eklenmiştir, kullanım zorlanmaz.

### Renkler

| CSS değişkeni | Açık (`LIGHT_*`) | Koyu (`DARK_*`) | Açık değer | Koyu değer |
|---|---|---|---|---|
| `--canvas` | `LIGHT_CANVAS` | `DARK_CANVAS` | `#f4f1ea` | `#161616` |
| `--card` | `LIGHT_CARD` | `DARK_CARD` | `#ffffff` | `#1a1a1a` |
| `--field` | `LIGHT_FIELD` | `DARK_FIELD` | `#eeeeee` | `#333333` |
| `--text` | `LIGHT_TEXT` | `DARK_TEXT` | `#1a1a1a` | `#eeeeee` |
| `--text-muted` | `LIGHT_TEXT_MUTED` | `DARK_TEXT_MUTED` | `#595959` | `#aaaaaa` |
| `--border` | `LIGHT_BORDER` | `DARK_BORDER` | `#777777` | `#aaaaaa` |
| `--line` | `LIGHT_LINE` | `DARK_LINE` | `#dddddd` | `#333333` |
| `--primary` | `LIGHT_PRIMARY` | `DARK_PRIMARY` | `#6d5ef8` | `#8b7cff` |
| `--primary-foreground` | `LIGHT_PRIMARY_FOREGROUND` | `DARK_PRIMARY_FOREGROUND` | `#ffffff` | `#1a1a1a` |
| `--danger` | `LIGHT_DANGER` | `DARK_DANGER` | `#fb7185` | `#fb7185` |
| `--danger-foreground` | `LIGHT_DANGER_FOREGROUND` | `DARK_DANGER_FOREGROUND` | `#1a1a1a` | `#1a1a1a` |
| `--danger-text` | `LIGHT_DANGER_TEXT` | `DARK_DANGER_TEXT` | `#be123c` | `#fb7185` |
| `--focus-ring` | `LIGHT_FOCUS_RING` | `DARK_FOCUS_RING` | `#6d5ef8` | `#8b7cff` |

### Geometri ve tipografi (iki temada aynı)

| CSS değişkeni | egui const | Değer |
|---|---|---|
| `--space-2` | `SPACE_2` | 2.0 |
| `--space-4` | `SPACE_4` | 4.0 |
| `--space-8` | `SPACE_8` | 8.0 |
| `--space-12` | `SPACE_12` | 12.0 |
| `--space-16` | `SPACE_16` | 16.0 |
| `--space-24` | `SPACE_24` | 24.0 |
| `--space-32` | `SPACE_32` | 32.0 |
| `--radius-row` | `RADIUS_ROW` | 4.0 |
| `--radius-control` | `RADIUS_CONTROL` | 6.0 |
| `--radius-card` | `RADIUS_CARD` | 8.0 |
| `--control-toolbar` | `CONTROL_TOOLBAR` | 24.0 |
| `--control-default` | `CONTROL_DEFAULT` | 32.0 |
| `--control-main` | `CONTROL_MAIN` | 40.0 |
| `--control-primary` | `CONTROL_PRIMARY` | 48.0 |
| `--text-heading-l` | `TYPE_HEADING_L` | 26.0 |
| `--text-heading-m` | `TYPE_HEADING_M` | 18.0 |
| `--text-heading-s` | `TYPE_HEADING_S` | 16.0 |
| `--text-body` | `TYPE_BODY` | 15.0 |
| `--text-small` | `TYPE_SMALL` | 14.0 |
| `--text-label` | `TYPE_LABEL` | 13.0 |
| `--text-caption` | `TYPE_CAPTION` | 12.0 |
| `--leading-body` | `LEADING_BODY` | 1.45 |
| `--leading-heading` | `LEADING_HEADING` | 1.25 |
| `--focus-ring-width` | `FOCUS_RING_WIDTH` | 2.0 |
| `--focus-ring-offset` | `FOCUS_RING_OFFSET` | 2.0 |

Yazı aileleri egui tarafında const değildir: Windows'ta sistem yazı tipini yükleme
kuralı `desktop-design` becerisindedir (Segoe UI gövde, Consolas kod); CSS tarafı
`--font-ui`/`--font-mono` ile aynı aileleri verir.
