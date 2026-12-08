# g05 — Grup Özeti

## Kapsam

**6 depo** incelendi; hepsi tamamlandı.

| R | Depo | Lisans | Hasat | Not |
|---|---|---|---|---|
| R89 | `claude-code-templates` | MIT | 6 | `refs/notlar/claude-code-templates.md` |
| R36 | `harbor` | Apache-2.0 | 7 | `refs/notlar/harbor.md` |
| R37 | `gastown` | MIT | 7 | `refs/notlar/gastown.md` |
| R38 | `worktrunk` | MIT OR Apache-2.0 | 7 | `refs/notlar/worktrunk.md` |
| R48 | `ccstatusline` | MIT | 7 | `refs/notlar/ccstatusline.md` |
| R49 | `claude-code-router` | MIT | 7 | `refs/notlar/claude-code-router.md` |

**Toplam:** 41 hasat kaydı, 10 beceri adayı.

## Öne Çıkan Mekanizmalar

1. **Birleştirme treni:** `gastown` batch-then-bisect (5 MR, 30 sn, flaky tekrar, iyi alt küme yeniden doğrulama) + açlık önleyici puanlama; `worktrunk` dondurulmuş onaylı kanca planı ve squash→rebase→ff hattı.
2. **Kota/gateway:** `claude-code-router` 429/408/409/5xx sınıflandırması, `retry-after` + üstel geri çekilme, çok pencereli limiter, %80 spillover ve 60 sn kimlik cooldown'u; `gastown` kilitli kota durumu + rotasyon planı.
3. **Dayanıklılık:** `harbor` uyku-duyarlı duvar-saati deadline'ı ve retry/grade/reward hata matrisi; `gastown` worktree bütünlük kapısı + çökme checkpoint'i.
4. **Katalog/kanca:** `claude-code-templates` sürümlü içerik-hash katalog API'si, Levenshtein ad çözümleme, kanca tarama/kurma; `ccstatusline` yönetilen kanca senkronu ve TTL'li özel komut.

## Doğrulama

Her depo için `OKUBENI.md` §6 Node komutu çalıştırıldı; altı dosyada da `bad=0, miss=0`. Ek olarak 41 kayıt için id öneki, effort/risk değerleri, adapt zorunlu alanları ve yinelenen id kontrolü yapıldı: `total=41, bad=0`.

## Beceri Adayları

`BA-075`..`BA-084` — blok tam kullanıldı, taşma yok. Ayrıntı: `refs/notlar/_arastirma_dal/g05/beceri_adaylari.md`.

## Sorunlar / Notlar

- `claude-code-templates` dev depo: 10.522 dosyanın tamamı okunmadı; katalog/kanca düzeni ve şablon bileşiminden örnekleme yapıldı. Okunmayan alanlar (dashboard, docs, cloudflare-workers, cli-rust, 7.637 katalog veri dosyası) notta gerekçelendirildi.
- `YENI_ENVANTER.md`'deki `ccstatusline` `_tag: "cv-managed"` ifadesi doğrulanamadı; gerçek sabit `ccstatusline-managed` (`src/utils/hooks.ts:27`). Hasat gerçek koda göre yazıldı.
- `harbor` kök `LICENSE` Apache-2.0 metni; ayrı telif satırı yok. Telif bilgisi `CITATION.cff` ve `pyproject.toml`den (Harbor Framework Team / Alex Shaw, v0.28.0) okundu.
- Depo içinde kod çalıştırılmadı, kurulum/ağ isteği yapılmadı, git komutu kullanılmadı.
- Paylaşılan `HASAT.jsonl`, `BECERI_ADAYLARI.md`, `PROGRESS.md`, `YENI_ENVANTER.md` dosyalarına yazılmadı.
