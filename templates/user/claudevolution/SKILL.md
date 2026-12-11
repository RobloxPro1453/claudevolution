---
name: claudevolution
description: claudevolution (self-evolving work system for Claude Code, Codex, and Antigravity projects) is installed on this machine; package at {{pkg}}. Use it at the start of a session when the project has .evrim/config.json with "kurulum" "bekliyor" (a new project: read the first message, even "merhaba"; a concrete job is done at once, a vague idea starts the discovery conversation), when a claudevolution package folder sits in the project without .evrim/, when the owner asks to install or adopt claudevolution, or in an empty/new folder with ANY concrete job (first message "yap/build/make ..."): run the kip advisor first ({{pkg}}/bin/cv.cmd kip "<istek>") — it measures scope and picks duz/hafif/tam + a modern stack; following it is never optional to skip silently. Bu makinede claudevolution kurulu; boş klasörde somut işte bile önce kip ölçümü koşar.
---

# claudevolution: bu makinede kurulu

Paket: `{{pkg}}`; sistemin tamamı `{{pkg}}/README.md`. Claude Code, Codex ve Antigravity için hazırdır. Sahibiyle onun dilinde, sade konuş.

1. **`.evrim/config.json` var ve `"kurulum": "bekliyor"`:** ilk mesajda (merhaba bile) proje becerilerinden `cv-init` becerisini uygula (`.claude/skills/cv-init/SKILL.md`, `.codex/skills/cv-init/SKILL.md` veya `.agent/skills/cv-init/SKILL.md`). Önce isteği oku: somut iş ("X yap") hemen yapılır, çalışan ilk dilim teslim edilir; belirsiz fikir ya da selam keşif görüşmesini açar.
2. **`.evrim/config.json` var, kurulum tamam:** projenin `AGENTS.md`'sine uy. Selamlaşmaya `durum` becerisiyle kısa durum ver. `.evrim/version` paketten eskiyse `claudevrim guncelle` öner.
3. **`.evrim/` yok ama klasörde bir paket kopyası var** (içinde `bin/cv.js` olan alt klasör): sahibi kurulsun diye attı; sormadan kur: git deposu değilse `git init`, sonra `<o klasör>/bin/cv.cmd init` (ya da `claudevrim init`), sonra 1. adım.
4. **Hiçbiri:** kendiliğinden hiçbir şey kurma — ama önce ölç: sahibin ilk isteğiyle `{{pkg}}/bin/cv.cmd kip "<istek>"` koş. Öneri `duz` ise düz oturumda, hiç kurmadan yap (motorun potansiyeli küçük işte kullanılmamaktır; zorlama yok). `hafif`/`tam` ise `{{pkg}}/bin/cv.cmd kip "<istek>" --apply` ile o seviyede kur (çıplak `cv` PATH'te olmayabilir; paket başlatıcısını kullan), sonra 1. adım. Var olan düzeni geçirmek için `claudevrim adopt` (veya `{{pkg}}/bin/cv.cmd adopt --apply`).
