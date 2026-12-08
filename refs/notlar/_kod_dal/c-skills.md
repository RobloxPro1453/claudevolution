# c-skills — rapor (KM1: `core/skills/` motoru)

## Değişen dosyalar (yalnız kendi listem)

| Dosya | Satır | Ne yapar |
|---|---:|---|
| `core/skills/registry.js` | 241 | `yetenekler/<kategori>/<ad>/SKILL.md` taraması, bağımlılıksız frontmatter, token-dostu indeks, TR+EN eşleştirme |
| `core/skills/lint.js` | 300 | `agents` R40-003 uyarlaması: 7 ağırlıklı alt-puan + 6 anti-desen, çit-farkındalıklı gövde analizi |
| `core/skills/verify-receipt.js` | 127 | 10/10 okuma makbuzu: yol + sha256 + tazelik + uygulama kanıtı; sessiz vanilla düşüşünü reddeder |
| `core/skills/README.md` | 53 | Sözleşme, ağırlık tablosu, anti-desen listesi, ret kodları, sınırlar |
| `tests/skills-registry.test.js` | 213 | 8 test: registry/ayrıştırıcı/eşleştirme/lint/makbuz/vanilla/eskime/duman |

Yeni klasör `core/skills/`; `tests/docs.test.js`'in istediği README (>10 satır, yer tutucu değil) eklendi.

## Public export'lar (ana ajanın bağlayacağı arayüz)

`registry.js`
- `DEFAULT_SKILLS_DIR` (paket kökü + `yetenekler`), `DESCRIPTION_CAP = 280`
- `parseFrontmatter(text)` → `{ data, body, error }` (`E_NO_FRONTMATTER`, `E_UNCLOSED_FRONTMATTER`; `>`, `|`, `>-`, `|-` ve girintili devam; öndeki `<!-- source -->` tolere edilir)
- `scanSkills(root)` → `{ root, skills: [{ name, category, path, description, triggers }], problems: [{ path, code, detail }] }`
- `buildIndex(root, { refresh })` / `clearSkillCache()` — kök başına önbellek
- `detectTriggers(text)` → etiket dizisi; `fold(text)`; `matchSkills(task, limit = 3, index)` → `[{ ...skill, score }]`
- Problem kodları: `E_ROOT_UNREADABLE`, `E_NO_SKILL_MD`, `E_READ_FAILED`, `E_NO_FRONTMATTER`, `E_UNCLOSED_FRONTMATTER`, `E_MISSING_NAME`, `E_MISSING_DESCRIPTION`, `E_NAME_FORMAT`. Dizin/`name` farkı bilinçli olarak problem sayılmaz (hasatta `01-` sıra öneki yaygın); lint düşük önemde bildirir.

`lint.js`
- `WEIGHTS` (0.32/0.23/0.14/0.10/0.09/0.06/0.06), `ANTI_PATTERNS` (6), `ANTI_PENALTY = 0.05`, `ANTI_FLOOR = 0.5`, eşik sabitleri, `TRIGGER_RE`
- `lintSkill(text, { dir, name, known, path })` → `{ name, path, score, percent, grade, lines, tokens, subscores, antiPatterns, findings }`
- `lintSkills(root = DEFAULT_SKILLS_DIR)` → `{ count, average, grade, skills, worst[3], problems }`
- Çarpan: `max(0.5, 0.95^antiDesenSayısı)`; çit içindeki kod başlık/paragraf sayılmaz.

`verify-receipt.js`
- `RECEIPT_VERSION = 1`, `DEFAULT_MAX_AGE_MS = 30 dk`
- `hashText(text)`, `readSkill(name, { root, index })` → `{ name, category, path, sha256, bytes, text }`
- `createReceipt(skillNames, task, { root, index, now, reads })` → `{ version, id, task, at, skills: [{ name, category, path, sha256, bytes, readAt }], problems, vanilla }`
- `markApplied(receipt, name, note, now)` → yeni makbuz (uygulama varsayılmaz, işaretlenir)
- `verifyReceipt(receipt, { requireRead = true, requireApplied = true, maxAgeMs, now, root, requiredSkills })` → `{ ok, reasons, message, checked }`
- `receiptDigest(receipt)`, `describeReceipt(receipt)`
- Ret kodları: `E_BAD_RECEIPT`, `E_VERSION`, `E_UNRESOLVED`, `E_EMPTY_RECEIPT`, `E_VANILLA_FALLBACK`, `E_REQUIRED_MISSING`, `E_BAD_ENTRY`, `E_SKILL_MISSING`, `E_STALE_CONTENT`, `E_NOT_READ`, `E_EXPIRED`, `E_FUTURE`, `E_NOT_APPLIED`.

## Test sonucu

Komut (yalnız kendi dosyam):

```
node -e "import('./tests/skills-registry.test.js').then(async()=>{const {runAll}=await import('./tests/harness.js');process.exit((await runAll())?1:0)})"
```

**8/8 test geçti, 0.2 sn.** Kapsam: sahte ağaçta indeks/kategori/gövde sızmaması/problem raporu; çok satırlı ve literal frontmatter; TR/EN eşleştirme + limit + önbellek; 6 anti-desenin ayrı ayrı yakalanması (OVER_CONSTRAINED, EMPTY_DESCRIPTION, MISSING_TRIGGER, BLOATED_SKILL, ORPHAN_REFERENCE, DEAD_CROSS_REF); lint ortalaması/en zayıf 3; makbuz geçişi, değişen dosya (E_STALE_CONTENT), eski makbuz (E_EXPIRED), eksik okuma kanıtı (E_NOT_READ), vanilla/çözülemeyen beceri reddi; gerçek ağaç dumanı (`>=30`, tekil ad, dashboard eşleşmesi).

Gerçek `yetenekler/tasarim-becerileri/` (33 beceri): tarama 0 problem, lint ortalama **0.838 (B)**, ~140 ms. Gerçek anti-desenler: 4 `ORPHAN_REFERENCE` (hasatta `assets/`, `templates/` yan dosyaları düşmüş: algorithmic-art, design-qa, frontend-enhancer, mobile-design), 1 `OVER_CONSTRAINED` (mobile-design, 16 vurgu), 2 `MISSING_TRIGGER`, 1 `BLOATED_SKILL` (claude-d3js-skill, 817 satır, `references/` yok). Bunlar gerçek eksikler; testler sayıyı sabitlemiyor.

## Bilinen eksikler / doğrulanamadı

- `lint` yapıyı ölçer, anlamsal kaliteyi değil (LLM hakem kapsam dışı); `grade` eşikleri (0.85/0.7/0.5) bu ağaçta kalibre edildi, farklı ağaçta kayabilir.
- İndekste `description` 280 karakterde kırpılır; eşleştirme tetikleyici etiketleri + ad üzerinden yapıldığı için kuyruk açıklamalar eşleşmeye katkı vermez.
- `ORPHAN_REFERENCE` yalnız beceri dizinine göre çözer; kategori köküne göre yazılmış göreli yollar geri çözülmez. `DEAD_CROSS_REF` yalnız `#başlık` ve `skill:<ad>` biçimlerini denetler; serbest metinde geçen kardeş beceri adları denetlenmez.
- `verifyReceipt` okumayı ve içerik değişmezliğini kanıtlar; "gerçekten uygulandı" iddiası `markApplied` notuna dayanır (LLM'siz kanıtlanabilir üst sınır).
- Önbellek dosya değişimini kendiliğinden görmez: `buildIndex(root, { refresh: true })` veya `clearSkillCache()` gerekir.
- CLI/UI bağlantısı yok: `bin/cv.js` komutu ve `ofis/` ekranı ana ajanda; bu modüller yalnız kütüphane.
- `mp`/`node` dışında çalıştırma denenmedi (Deno 2 `node:` katmanı bekleniyor); tam takım ve `tests/docs.test.js` talimat gereği çalıştırılmadı.
