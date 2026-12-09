# ofis-skills ajan raporu

Dal: `evrim/km3-ofis-iskelet`
Yazılan dosyalar:
- `ofis/src/views/SkillsEvolutionView.tsx`

Ek dosya açılmadı; `types.ts`, `App.tsx`, `client.ts` ve stil dosyalarına dokunulmadı.

## Sekmeler ve aksiyonlar

Ekran `export function SkillsEvolutionView(props: ViewProps)` olarak yazıldı. Üstte üç sekme (`view-tabs` / `tab`): Yetenekler, Verim Laboratuvarı, Arşiv ve Geri Alma.

### 1. Yetenekler

- **Beceri ekle paneli:** klasör sürükle-bırak alanı (`dataTransfer.items[0].webkitGetAsEntry`, klasör adından paket adı türetir) + `Klasör seç` düğmesi. Dosya seçici `webkitdirectory` ile klasör seçer; `webkitRelativePath` üst klasör adını beceri adına çevirir.
- Ad ve kategori alanları; kategori listesi mevcut becerilerden + `genel` ve varsayılan kategorilerden türetilir.
- `Beceri ekle` düğmesi `client.addSkillPackage({ name, category })` çağırır, dönen snapshot'ı `onSnapshot` ile yazar, formu sıfırlar, arama/filtreyi `Tümü` yapar ve başarı toast'ı gösterir. Boş ad, çift tıklama ve hata durumu kilitli/açıklamalı.
- Arama ad, kategori, açıklama ve tetikleyiciler içinde çalışır. Kategori chip'leri (`Tümü` + mevcut kategoriler) filtreyi değiştirir; sonuç sayısı rozette gösterilir.
- Beceri kartları: ad, kategori, açıklama, normalize kalite puanı (0-1 ise ×100), renkli puan rozeti + `score-row`/`bar`, tetikleyici chip'leri. Sonuç yoksa `StateGate` boş durumu; filtre boşu ile katalog boşu farklı metinler taşır.

### 2. Verim Laboratuvarı

- Evrim turları tarihe göre yeniden eskiye kartlarda. Her kartta başlık, tarih, not, token/hız/ilk deneme delta rozetleri ve bench rozeti var.
- Renk kuralı: token düşüşü ve hız/ilk deneme artışı yeşil (`badge-ok`), tersi kırmızı (`badge-err`), sıfır nötr. Bench yeşilse `badge-ok`, değilse `badge-warn`.
- Üstte tur sayısı, bench yeşil sayısı, son tur ve okuma anahtarı (hangi yön olumlu) gösterilir. Tur yoksa `StateGate` boş durumu.

### 3. Arşiv ve Geri Alma

- Arşiv kayıtları tarihe göre yeniden eskiye zaman çizelgesi (`list`/`list-row`): tür rozeti (ayar/belge/evrim), tarih, başlık, not.
- `Bu sürüme geri dön` satır içi onay açar: "Mevcut hâl arşivlenerek bu sürüme dönülecek." + `Geri dön` / `Vazgeç`.
- Onay `client.rollbackArchiveEntry(entry.id)` çağırır; snapshot yazılır, onay kapanır, başarı toast'ı çıkar. Hata hem satır üstü `error-box` hem toast olarak gösterilir. İşlem sırasında düğmeler kilitlenir ve `aria-busy` verilir.
- Kayıt yoksa `StateGate` boş durumu.

## Ortak sınıflar / ek ihtiyaç

Kullanıldı: `view`, `view-head`, `view-title`, `view-sub`, `view-tabs`, `tab`, `panel`, `panel-head`, `panel-title`, `panel-body`, `tight`, `grid`, `grid-2`, `stack`, `row`, `row-wrap`, `grow`, `field`, `label`, `input`, `select`, `btn`, `btn-primary`, `btn-ghost`, `btn-sm`, `badge`, `badge-ok`, `badge-warn`, `badge-err`, `badge-cobalt`, `chip`, `chip-btn`, `chip-on`, `bar`, `bar-fill`, `score-row`, `list`, `list-row`, `list-main`, `list-title`, `list-sub`, `empty`, `error-box`, `mono`, `muted`, `small`, `secondary`.

`StateGate` (`components/common/StateGate`) boş ve hata yüzeyleri için kullanıldı. Ek global CSS gerekmedi. Yalnız kalite çubuğu genişliği ve onay satırının üst boşluğu için satır içi stil var.

## Bilinen eksikler / dikkat

- `Skill.score` 0-1 mi 0-100 mü kesin değil; tek değer `<= 1` ise 0-1 kabul edilip ×100 yapılıyor. Karışık ölçekli veri gelirse puan yorumu bozulabilir.
- `EvolutionRound.delta` alanlarındaki sayıların yüzde mi mutlak mı olduğu sözleşmede yok; rozetler `%` varsayımıyla gösteriliyor.
- Klasör seçimi/görsel doğrulama yalnız istemci tarafında paket adı çıkarır; API yalnız `{ name, category }` aldığı için klasör içeriği bu ekranda okunmuyor (mock/backend işi).
- `addSkillPackage` ve `rollbackArchiveEntry` davranışı `mockClient` tamamlanmasına bağlı; bu ekran dönen snapshot'ı olduğu gibi yansıtır.
- Sekmelerde `role="tab"`/`aria-selected` var; `aria-controls` ve panel id'leri eklenmedi.
- Ekran verisi `App` tarafından `StateGate` ile yükleniyor; bu görünümde ayrıca sahte bir ilk yükleme durumu yok. Yükleme durumu gerçek API çağrılarında (`Ekleniyor`, `Geri dönülüyor`, `aria-busy`) gösteriliyor.

## Test

Typecheck/build çalıştırılmadı (ajan kuralı: git/npm/cargo yok).
