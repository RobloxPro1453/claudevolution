# Vizyon

Bu belge sahibine aittir. Ajanlar hedefi değiştirmez; öneriyi `docs/ROADMAP.md`'ye yazar. `init` becerisi bu sayfayı sahibiyle konuşarak doldurur.

## Hedef

<İki üç cümle: ne yapıyoruz, kim kullanacak, bitince sahibi ne yapabiliyor olacak.>
Örnek: "Dükkânın stok ve satışını tek ekrandan izleyen masaüstü uygulaması. Yalnız ben kullanacağım; internet olmadan çalışmalı."

## Sahibinin kararları

> **Otomatik türetilir:** İşaretli aralığın arası `.evrim/beyanlar.jsonl` defterinden tek yönlü (jsonl -> md) üretilir; tarihli, tek satır, en yenisi üstte yazılır, değişen karar silinmez üstü çizilir. Burayı elle düzenlemeyin: sonraki açılışta ezilir ve elle yazılan deftere geri yazılmaz. Yeni karar için `cv statement add "<metin>"` kullanın. İşaretli aralığın dışı — bu başlık ve belgenin geri kalanı — türetmeye dokunulmaz, sahibine aittir; hedefi, bitiş çizgisini ve değişmezleri buradan düzenleyin.

<!-- cv:vision-kararlar baslangic -->
- {{date}}: <karar> (neden: <tek cümle>)
<!-- cv:vision-kararlar bitis -->

## Bitiş çizgisi

"Bitti" demek için hepsi gerekli; ölçülebilir yazın.

- [ ] <ör. "Günlük satış girişi 3 tıklamada bitiyor">
- [ ] <ör. "100 bin kayıtla açılış 2 saniyenin altında">

## His ve kalite ölçüsü

İş sayısı kaliteyi ölçmez. Sahibinin "iyi olmuş" diyeceği şeyi ilk günden tanımlayın ve nasıl sınanacağını yazın.

- <ör. "Kör test: referans uygulamanın ekranıyla yan yana konunca hangisi bizimki, ilk bakışta anlaşılmıyor">
- <ör. "Annem kılavuzsuz ilk kaydı girebiliyor">

## Değişmezler

Ne olursa olsun bozulmayacak şeyler (AGENTS.md > Kesin kurallar bunların denetlenebilir hâlidir).

- <ör. "Kullanıcının verisi asla sessizce silinmez.">
