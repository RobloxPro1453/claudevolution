# `ofis/` tasarım sistemi (Swiss)

Arayüzün tek doğrusu bu dosya. Yeni ekran, yeni renk, yeni CSS dosyası yok.

## Çapa

Swiss: beyaz/nötr yüzey, tek sans ailesi, tek vurgu rengi, 1 px saç teli çizgiler, sola dayalı
asimetrik denge, sayılar kompozisyon öğesi. Köşe yuvarlaması, gölge, gradyan, ikon, emoji yok.

- Yüzey: `--paper #F7F7F8` (sayfa), `--surface #FFFFFF` (panel/başlık).
- Mürekkep: `--ink #111112`, `--ink-2 #46464C`, `--ink-3 #66666E`.
- Çizgi: `--rule` (saç teli), `--rule-2` (biraz koyu, düğme kenarı). Değerleri token dosyasından oku.
- Vurgu: yalnız `--accent #E4002B`. Vurgu = "insan kararı bekliyor" ya da birincil eylem.
- Yazı: `--font` (Helvetica Neue → Segoe UI). Numara: `.num` (tabular). Kod: `--mono`.

> Token değerlerinin tek kaynağı `src/styles/tokens.css`; yukarıdaki satırlarda değer uydurma, dosyayı aç.

## Sayfa iskeleti

Her ekran aynı üç parçayı kullanır:

```tsx
<div className="page">
  <Sheet index="03" kicker="Görev">
    <PageHead title={...} lede={...} meta={<>...</>} />
    {/* bölümler */}
  </Sheet>
</div>
```

- `Sheet`: sol kenarda 76 px'lik dizgi sütunu (numara + tek kelime). Numara ekranın sabit kimliğidir.
- `PageHead`: 38 px başlık, 15 px giriş cümlesi, `.page-meta` satırı ve altında saç teli çizgi.
- Başlık bir cümledir ve o ekranın işini söyler: "İki karar bekliyor.", "Yeni işi tarif et."

## Bölüm

```tsx
<section className="section">
  <div className="section-head">
    <h2 className="section-title">Kararlar</h2>
    <span className="section-note">A onaylar, Enter inceler.</span>
  </div>
  ...
</section>
```

Bölüm başlığı çizgisi `--ink` (kalın), satır çizgileri `--rule` (ince).

## Hazır sınıflar

| İş | Sınıflar |
|---|---|
| Karar satırı | `.decision`, `.decision-mark`, `.decision-title`, `.decision-meta`, `.decision-summary`, `.decision-actions` |
| Gün defteri (yalnız Bugün) | `.ledger`, `.ledger-cell`, `.ledger-label`, `.ledger-value`, `.ledger-note` |
| Motor satırı | `.engine-row`, `.engine-quota`, `.engine-quota.is-high` |
| Basit satır | `.rows`, `.row`, `.row-title`, `.row-meta`, `.row-side` |
| Düğme | `.btn`, `.btn--primary`, `.btn--accent`, `.btn--quiet`, `.btn--danger`, `.btn-row` |
| Seçenek (radio) | `.choices`, `.choice`, `.choice.is-picked`, `.choice-mark`, `.choice-label`, `.choice-note` |
| Kapsam listesi | `.scope`, `.scope-item`, `.scope-item.is-on`, `.scope-check`, `.scope-label`, `.scope-note` |
| Ayar satırı | `.switch-row`, `.switch-text`, `.switch-title`, `.switch-note` |
| Form | `.field`, `.field-label`, `.input`, `.input--area` |
| Sakin bölüm satırı | `.section-quiet`, `.section-actions` |
| Ölçü | `.meter`, `.meter--wide`, `.bar`, `.bar-fill`, `.bar-fill.is-high` |
| Diff | `.diff`, `.diff-head`, `.diff-count`, `.dline`, `.dline--add`, `.dline--del`, `.dline-sign`, `.dline-text` |
| Yorum | `.comment`, `.comment-meta`, `.comment-text` |
| Boş durum | `.empty`, `.empty-title`, `.empty-text` |
| Klavye ipucu | `.hints`, `.hints-item`, `.key` |
| Görev eylem çubuğu | `.task-actions`, `.task-actions-note` |
| Brief adımı | `.step-line`, `.step-dot`, `.step-dot.is-on`, `.step-dot.is-now`, `.answers`, `.answer` |
| Kapsam grubu | `.scope-group`, `.scope-group-head`, `.scope-group-title`, `.scope-group-note` |
| Durum kelimesi | `.t-attention` (yalnız gerçekten insan bekleyen), `.t-ok`, `.t-mute` |

Satır içi `style` yalnız dinamik genişlik için (`style={{ width: ... }}`). Başka satır içi stil yok.

## Dil ve içerik

- Türkçe, sade cümle düzeni (sentence case). Başlık dışında büyük harf yok.
- Her dize gerçek bilgi taşır: sayı, ad, durum. Süs etiketi, `//` kicker, `A · B · C` meta
  dizimi, "yakında" yok.
- Standart eylemler standart kelimelerle: Onayla, Reddet, İncele, Duraklat, Sürdür, Geri al.
- Veri uydurma: ekranda ne varsa `snapshot` içinden gelir. Örnek metin gerekirse `snapshot`'taki
  gerçek alanı kullan.

## Hareket

Animasyon yok denecek kadar az: yalnız düğme/çizgi renk geçişi (120 ms). `prefers-reduced-motion`
zaten global.

## Sınırlar

- Ajan yalnız kendi görünüm dosyasına yazar. `src/styles/*`, `src/api/*`, `src/App.tsx`,
  `src/components/**`, `src/config/**` dokunulmaz.
- `npm install`, `npm run dev`, `npm run build` çalıştırılmaz. `npm run typecheck` serbesttir.
- Git komutu yok.
