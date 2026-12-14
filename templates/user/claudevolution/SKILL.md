---
name: claudevolution
description: claudevolution is installed at {{pkg}}. Use for setup/adoption, projects containing a claudevolution package or .evrim/config.json (including "kurulum" "bekliyor" on first greeting), and ANY concrete coding task in a new/empty folder. Run {{pkg}}/bin/cv.cmd kip "<istek>" first in new folders. Apply its selected skills and research to the task, even in duz mode. Kurulu projede somut işte kaynak seçimini uygula. Boş klasörde önce kip ölçümü koşar.
---

# claudevolution: bu makinede kurulu

Paket: `{{pkg}}`; sistemin tamamı `{{pkg}}/README.md`. Claude Code, Codex ve Antigravity için hazırdır. Sahibiyle onun dilinde, sade konuş.

## Somut işte kaynak kullanımı

Hedefi kullanıcının isteği, mevcut kod, araç zinciri ve beklenen çıktıyla belirle. Önerilen tür ve teknoloji bağlayıcı değildir. İlk gerçek örneği çalıştır. Kütüphaneyi tüketiciyle, derleyiciyi geçerli ve hatalı girdilerle, servisi gerçek istekle sına. Özel projelerde projenin kendi doğrulamasını kullan. Başka cihaz için üretilen paketi yerel program gibi açma. Derleme, paket doğrulama ve hedefte çalışma sonuçlarını ayrı bildir. Arayüz denetimlerini ilgili yüzeye uygula.

Yeni klasörde aşağıdaki `kip` çıktısı kaynakları da içerir. Kurulu projede aynı görev için `kip` veya `intent` çıktısı yoksa `"{{pkg}}/bin/cv.cmd" select "<istek>"` çalıştır (Windows dışında `bin/cv`). Tek seçim yeter. `duz` da dahil tüm yollarda paket köküne göre verilen en ilgili beceri bölümünü ve araştırma notunu incele. Yöntemi ilk çalışan dilime uygula. Hazır bileşen veya proje uyuyorsa lisansına göre uyarla. Hasat kaydı tek başına hazır bileşen değildir. Teslimde hangi kaynak hangi değişikliğe yol açtı, nerede sınandı veya neden elendi kısaca belirt. Eşleşme yoksa doğrudan devam et.

Kurulu projede işin sonucunu etkileyen öneriyi commit öncesi aynı görevle kaydet. `cv select "<istek>" --used <kaynak> --file <dosya> --evidence "<gözlem>"` veya `--reject <kaynak> --reason "<neden>"` kullan. Önce ana akışı çalıştır. Süre belirtilmezse sınır koyma. “Bi saatte yapsan iyi olur” gibi istekleri esnek hedef say, aşınca kaliteyi koruyarak devam et. Yalnız açıkça kesin sınır verilirse ilk istekten sayıp süresinde dur. Teslimde gözlediğin sonucu ve çalıştırılacak dosyanın yolunu söyle.

## Başlangıç

1. **`.evrim/config.json` var ve `"kurulum": "bekliyor"`:** ilk mesajda (merhaba bile) proje becerilerinden `cv-init` becerisini uygula (`.claude/skills/cv-init/SKILL.md`, `.codex/skills/cv-init/SKILL.md` veya `.agent/skills/cv-init/SKILL.md`). Önce isteği oku: somut iş ("X yap") hemen yapılır, çalışan ilk dilim teslim edilir; belirsiz fikir ya da selam keşif görüşmesini açar.
2. **`.evrim/config.json` var, kurulum tamam:** projenin `AGENTS.md`'sine uy. Selamlaşmaya `durum` becerisiyle kısa durum ver. `.evrim/version` paketten eskiyse `claudevrim guncelle` öner.
3. **`.evrim/` yok ama klasörde bir paket kopyası var** (içinde `bin/cv.js` olan alt klasör): sahibi kurulsun diye attı; sormadan kur: git deposu değilse `git init`, sonra `<o klasör>/bin/cv.cmd init` (ya da `claudevrim init`), sonra 1. adım.
4. **Hiçbiri:** kendiliğinden hiçbir şey kurma — ama önce ölç: sahibin ilk isteğiyle `{{pkg}}/bin/cv.cmd kip "<istek>"` koş. Öneri `duz` ise düz oturumda, hiç kurmadan yap (motorun potansiyeli küçük işte kullanılmamaktır; zorlama yok). `hafif`/`tam` ise `{{pkg}}/bin/cv.cmd kip "<istek>" --apply` ile o seviyede kur (çıplak `cv` PATH'te olmayabilir; paket başlatıcısını kullan), sonra 1. adım. Var olan düzeni geçirmek için `claudevrim adopt` (veya `{{pkg}}/bin/cv.cmd adopt --apply`).
