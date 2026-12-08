# g02 Grup Özeti

**Kapsam:** 6 depo — R31 `opencode` (dev), R32 `aider`, R45 `agent-os`, R46 `SuperClaude_Framework`, R47 `Voyager`, R42 `antigravity-workflows`.

## Sayılar
- **Depo:** 6/6 tamamlandı.
- **Hasat:** 27 kayıt (`R31-001..007`, `R32-001..004`, `R45-001..003`, `R46-001..005`, `R47-001..005`, `R42-001..003`).
- **Beceri adayı:** 10 (`BA-045`..`BA-054`; blok tam kullanıldı, blok dışı numara yok).
- **Doğrulama:** altı `hasat/R<NN>.jsonl` dosyasının tamamında `bad=0, miss=0`.

## Lisans Özeti
| Depo | SPDX | Telif / not | İzin |
|---|---|---|---|
| `opencode` | MIT | `LICENSE:1-21`, Copyright (c) 2025 opencode | Kod + Desen |
| `aider` | Apache-2.0 | `LICENSE.txt:1-202`; gerçek sahip yok, `:190` şablon `Copyright [yyyy]` | Kod + Desen |
| `agent-os` | MIT | `LICENSE:1-21`, Copyright (c) 2025 CasJam Media LLC | Kod + Desen |
| `SuperClaude_Framework` | MIT | `LICENSE:1-21`, Copyright (c) 2024 SuperClaude Framework Contributors | Kod + Desen |
| `Voyager` | MIT | `LICENSE:1-21`, Copyright (c) 2023 MineDojo Team | Kod + Desen |
| `antigravity-workflows` | Apache-2.0 | `LICENSE:1-47` kısaltılmış metin, telif satırı yok | Kod + Desen |

Kısıtlı lisans (AGPL/GPL/NO_ROOT_LICENSE) yok; hiçbir depo "yalnız desen" değil.

## Öne Çıkan Temalar
1. **Bağlam bütçesi:** opencode pencere rezervi + taşma küçültme merdiveni; aider özyinelemeli sohbet özeti + önbellek kırılım noktaları.
2. **Kota/retry:** opencode üstel geri çekilme, ağ-yok ayrı bütçesi, 15 dk `retry-after` tavanı, tek-atım koruması.
3. **İzin ve doğrulama:** opencode katmanlı izin örgüsü; SuperClaude ön-güven kapısı (0.9/0.7) ve kanıt kırmızı bayrakları.
4. **Beceri kataloğu:** Voyager top-k=5 anlamsal getirme + sürümlü yeniden yazma; agent-os `index.yml` + senaryo enjeksiyonu; antigravity registry + şablon.
5. **LLM'siz deterministik işler:** aider PageRank repomap, SuperClaude topolojik paralel dalgalar, agent-os profil döngü tespiti.

## Sorunlar / Doğrulanamayanlar
- `opencode` bir dev depodur: 16.006 dosyanın tamamı okunmadı; `tui/app/desktop/server/protocol/sdk/database` alanları `okunmadı — dev depo örneklemesi` olarak işaretlendi. Envanterdeki "ACP/SQLite v2.4.5" iddiası doğrulanamadı.
- `SuperClaude_Framework` için envanterdeki "yeşil/sarı/kırmızı tempo kipleri" repoda bulunamadı → `doğrulanamadı` (yalnız ✅/⚠️/❌ sonuç ikonları var).
- `agent-os/sync-to-profile.sh` 201–528 aralığı okunmadı; o kısımdaki davranışlar doğrulanamadı.
- `antigravity-workflows`: `install.js:33-48` yerel registry yedeği etkin değil; `package.json` test betiği `exit 1` (otomatik test yok); mevcut iş akışı dosyasını sormadan eziyor.
- `Voyager` "sürümlü yeniden üretim" kısmen doğru: dosya adı V2/V3 alır, ancak `skills` ve vektör anahtarı sürümsüzdür.
- Tüm notlarda yalnız açılan dosyalar ve okunan satırlar yazıldı; emin olunmayan yerler `doğrulanamadı` olarak işaretlendi.

## Yazılan Dosyalar
- Notlar: `refs/notlar/{opencode,aider,agent-os,SuperClaude_Framework,Voyager,antigravity-workflows}.md`
- Hasat: `refs/notlar/_arastirma_dal/g02/hasat/R{31,32,45,46,47,42}.jsonl`
- Beceri adayları: `refs/notlar/_arastirma_dal/g02/beceri_adaylari.md`
- İlerleme: `refs/notlar/_arastirma_dal/g02/progress.md`
- Bu özet: `refs/notlar/_arastirma_dal/g02/ozet.md`
