# Harness tabanı — araştırma notu (09.12.2026)

## Karar

- "Ofis" **sıfırdan yazılmayacak**. Var olan, açık kaynak, büyük ve sağlam bir harness programı
  fork edilip modifiye edilecek.
- Mevcut cam tasarım, sihirbaz ve başlangıç soruları **iptal / çöp**. Hiçbiri yeni tabana
  taşınmayacak.
- Tasarımı ben yapmıyorum; sahibin açık talimatıyla yalnızca mekanik değişiklikler yapılacak.
- Kısıt: kullanıcıya sunucu/port açtırılmayacak; sonuç tek exe olacak.

## Adaylar (GitHub API, 09.12.2026)

| Repo | Lisans | Dil | Yıldız | Son push | Ne var / ne yok |
|---|---|---|---|---|---|
| `anomalyco/opencode` (eski `sst/opencode`) | MIT | TypeScript | 232k | 09.12.2026 | CLI/TUI + **server** + SDK + **masaüstü uygulaması** (`packages/desktop`) + ortak UI, `session-ui`, `theme`, `locale`. Ajan/subagent, izinler, MCP, plugin, sağlayıcı bağımsız. |
| `OpenHands/OpenHands` | MIT | TypeScript + Python | 95k | 09.12.2026 | Tam ajan platformu: React UI + Python ajan sunucusu + Docker sandbox. Ağır; masaüstü kabuğu yok, web/Docker odaklı. |
| `openai/codex` | Apache-2.0 | Rust | 138k | 09.12.2026 | Terminal ajanı (CLI/TUI). Repoda masaüstü arayüzü yok; UI yazmak gerekir → "sıfırdan UI" olur. |
| `aaif-goose/goose` (eski `block/goose`) | Apache-2.0 | Rust + Electron | 57k | 09.12.2026 | Masaüstü ajan uygulaması, MCP, sağlayıcı bağımsız. Tek sohbet; çoklu ajan/ofis yok. |
| `BloopAI/vibe-kanban` | Apache-2.0 | Rust + React (+Tauri) | 29k | 05.12.2026 | Codex / Claude Code / OpenCode oturumlarını paralel yönetir: iş listesi, worktree, canlı log. Konsept ürüne yakın; UI kanban. |
| `stravu/crystal` (artık Nimbalyst) | MIT | TypeScript + Electron | 3.1k | 26.02.2026 | Çoklu Codex/Claude oturumu, masaüstü. Küçük ve yavaşlamış. |

## Öneri: OpenCode

Neden:

- MIT, günlük commit, 232k yıldız / 31k fork: "büyük ve sağlam" ölçütünü karşılıyor.
- Tek repoda motor (server, core, SDK) **ve** masaüstü uygulaması + ortak UI var. Arayüzü
  değiştirmek için ajan motorunu yeniden yazmak gerekmiyor.
- Sağlayıcı bağımsız (DeepSeek/OpenAI uyumlu dahil), ajan/subagent, izinler, MCP, plugin,
  oturum veritabanı hazır.
- TypeScript; mevcut araç zinciri ve Tauri deneyimiyle hızlı ilerler. `packages/locale` ile
  Türkçe mümkün.
- Lisans MIT: fork, yeniden markalama ve dağıtım serbest; upstream atıf korunur.

Sıralama: **1) OpenCode**, 2) OpenHands (daha güçlü otonomi/sandbox ama ağır ve masaüstü kabuğu
yok), 3) Vibe Kanban (çoklu ajan izleme mantığı birebir yakın; UI'ı kanban olduğu için yine
arayüz işi var).

## Modifiye planı (öneri — henüz uygulanmadı)

- `anomalyco/opencode` fork'u; `packages/desktop` + `packages/app` bizim kabuk.
- Sohbet yüzeyi `packages/session-ui`; bileşenler `packages/ui`; palet `packages/theme`.
- "Ofis" görünümü: proje = workspace/oturum grubu; ajanlar = subagent oturumları; canlı durum
  server event'lerinden.
- Yeni proje akışı: mevcut "new session" üzerine tek serbest metin + klasör; **motor seçimi yok**.
- Sunucu/port kullanıcıya açılmaz: masaüstü paketi gömülü server'ı kendi başlatır; release tek exe.
- İlk adım: fork'u al, kendi markamızla derle, açıldığını doğrula; sonra ekran ekran modifiye.

## Açık sorular (sahibine)

1. Taban **OpenCode** mu, **OpenHands** mı? (öneri: OpenCode)
2. Fork bu repoda yeni klasörde mi dursun, ayrı repo mu?
3. İlk turda yalnızca marka + proje listesi mi, yoksa ofis görünümü de mi?
