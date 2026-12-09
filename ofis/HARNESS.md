# Harness tabanı — araştırma notu (09.12.2026)

> **Önce oku: [`BUYUK_RESIM.md`](BUYUK_RESIM.md)** — kanonik karar defteri ve faz planı.
> Bu dosya fork adaylarının gerekçesidir; karar ve sıra orada kilitlidir (OpenCode, önce arayüz, çekirdek en sonda).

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
| `LibreChat-AI/LibreChat` | MIT | TypeScript (web) | ~48k | 2026 | Çok sağlayıcılı sohbet arayüzü (ChatGPT tarzı), ajan/MCP özellikleri büyüyor. **Ama kodlama harness'i değil:** yerel dosya/shell/derleme/test döngüsü yok; tam kurulum MongoDB + Meilisearch + Postgres/pgvector ister → tek exe / çevrimdışı / sunucusuz kısıtını bozar. Arayüz ilhamı olur, taban olmaz. |

> **DÜZELTME (09.12.2026, alt ajan anatomisi):** Aşağıdaki satır v1 varsayımına dayanıyor.
> v2'de `packages/opencode` yok; `core`/`server`/`cli`/`client`/`protocol` ayrı paketler,
> masaüstü **Electron** (Tauri değil), zincir **Bun**. Ayrıntılar ve pin önerisi (v2.4.6):
> `BUYUK_RESIM.md` Faz 1-3.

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

## OpenCode mu, LibreChat mi? (09.12.2026 değerlendirmesi)

Ürün kısıtları: tek exe, çevrimdışı, kullanıcıya sunucu/port yok, veri yerel okunabilir
dosyalarda, işin kendisi kod yazıp derleyip sınamak (dosya araçları, kabuk, build/test,
ekran görüntüsü, self-test) ve bu işi arka planda nihai ürün çıkana kadar sürdürmek.

- **OpenCode** bu işin ta kendisi: ajan motoru + gömülü sunucu + SDK + masaüstü
  uygulaması tek repoda; subagent, izin, MCP, plugin, oturum veritabanı hazır ve
  sağlayıcıdan bağımsız. Masaüstü paketi sunucuyu kendi başlatır (kullanıcı port
  görmez). Zayıf yanı: varsayılan arayüz geliştiriciye yönelik; Ahmet profilinde
  panelleri sadeleştirip gizlemek ve tema/dil katmanını değiştirmek gerekir — bu,
  "sıfırdan arayüz yazmak" değil, fork üstünde giydirme işidir.
- **LibreChat** sohbet yüzeyi olarak güzel ama yanlış şekil: sunucu tarafı bir web
  servisi (MongoDB/Postgres ister), yerel geliştirme döngüsü yok. Onu taban yapmak,
  harness'in kendisini sıfırdan yazmak demek — tam kaçınılan iş. Yalnızca sohbet
  deneyimi için ilham/parça kaynağı olarak düşünülebilir.

**Sonuç önerisi değişmedi, gerekçe kuvvetlendi: taban OpenCode.** Üstüne binen
katmanlar bu paketin zaten var olan parçalarıdır: niyet kartı (`cv intent`), bitti
sözleşmesi ve kapsama (`finalForm`), görsel denetim (`cv check`), ucuz-model
delegasyonu ve kota bekçisi. Fork'ta yapılacak ilk iş: sabit bir upstream sürümünü
almak, kendi markasıyla derleyip açıldığını doğrulamak; sonra ekran ekran giydirmek.

## Açık sorular (sahibine)

1. Taban **OpenCode** mu, **OpenHands** mı? (öneri: OpenCode — LibreChat yukarıda elendi)
2. Fork bu repoda yeni klasörde mi dursun, ayrı repo mu?
3. İlk turda yalnızca marka + proje listesi mi, yoksa ofis görünümü de mi?
