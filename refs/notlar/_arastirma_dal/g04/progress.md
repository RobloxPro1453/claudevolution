# g04 İlerleme

| R | Depo | Lisans | İnceleme notu | Hasat | Doğrulama | Durum |
|---|---|---|---|---|---|---|
| R88 | `ruflo` (DEV) | MIT | `refs/notlar/ruflo.md` | `R88-001`..`R88-007` (7) | `bad=0 miss=0` | tamamlandı |
| R34 | `openevolve` | Apache-2.0 | `refs/notlar/openevolve.md` | `R34-001`..`R34-007` (7) | `bad=0 miss=0` | tamamlandı |
| R35 | `agentic-context-engine` | Apache-2.0 | `refs/notlar/agentic-context-engine.md` | `R35-001`..`R35-007` (7) | `bad=0 miss=0` | tamamlandı |
| R39 | `workmux` | MIT | `refs/notlar/workmux.md` | `R39-001`..`R39-006` (6) | `bad=0 miss=0` | tamamlandı |
| R43 | `BMAD-METHOD` | MIT | `refs/notlar/BMAD-METHOD.md` | `R43-001`..`R43-006` (6) | `bad=0 miss=0` | tamamlandı |
| R44 | `spec-kit` | MIT | `refs/notlar/spec-kit.md` | `R44-001`..`R44-007` (7) | `bad=0 miss=0` | tamamlandı |

**Toplam:** 6 depo, 40 hasat kaydı, 10 beceri adayı (`BA-065`..`BA-074`).

**Notlar:**
- `ruflo` dev depo: 9.567 dosyanın tamamı okunmadı; `claims` çekirdeği + CLI servisi örneklendi. Federasyon ADR'leri ve `mcp-tools/cli-commands` kapsam dışı, `ruflo.md` kapsam tablosunda gerekçeli.
- `agentic-context-engine` notunda depo adı "ACE" olarak kısaltılmadı; tüm kanıtlar `ace/` yollarından.
- `R43-004` bilinçli olarak mevcut `deep-shell-command-safety-parser` dedup anahtarını kullanıyor (aynı mekanizmayı güçlendiriyor).
- `R88-007` bir risk kaydıdır: `claim()` oku-sonra-yaz yapıyor; uyarlama version/CAS olmadan yapılmamalı. Deponun federasyon katmanında çözüm olup olmadığı doğrulanamadı.
