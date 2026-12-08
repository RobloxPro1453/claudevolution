# R83 İnceleme Notu: `typescript-sdk` (resmi MCP SDK)

- **Kaynak:** `refs/yenirefs/typescript-sdk` (1.269 dosya — pnpm monorepo: `packages/{core,core-internal,server,client,middleware,codemod,server-legacy}`, `test/`, `skills/`, `docs/`)
- **Lisans:** **Geçiş dönemi** — `LICENSE:1-5`: yeni kod/şartname katkıları `Apache-2.0`, doküman katkıları `CC-BY-4.0`, izin vermeyen eski MIT katkıları `MIT` olarak kalır. **Sonuç: Kod + Desen alınabilir (atıfla, dosya bazında SPDX başlığını kontrol et).**
- **Akıllı Ofis Rolü:** 4 motorun ortak dili olan MCP protokolünün **resmi sözleşmesi** (`2025-11-25` / `2026-07-28`). `ofis/` için asıl değer: **veri olarak ifade edilmiş doğrulama merdiveni**, **yetenek (skills) uzantısı sözleşmesi** (`skills/list`, `skills/get`, 512 dosya/16 MB tavanı, SHA-256 özet) ve **sembol-anahtarlı önbellek ipucu taşıyıcısı**.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `packages/core/src/constants.ts` | 117 | `LATEST_PROTOCOL_VERSION='2025-11-25'`, `SUPPORTED_PROTOCOL_VERSIONS`, ayrılmış `_meta` anahtar ad alanı, JSON-RPC hata kodları | **kullan (MIT/Apache-2.0)** |
| `packages/core/src/ext/skills/constants.ts` | 29 | `SKILLS_EXTENSION_ID`, `skills/list`, `skills/get`, `SKILL_LIMITS={files:512, bytes:16_777_216}`, `SKILL_DIGEST_PATTERN` | **kullan (Apache-2.0)** |
| `packages/core/src/ext/skills/capability.ts` | 30 | `skillsCapabilityOf()`: `safeParse` başarısızsa `undefined` (sessiz düşürme, throw yok) | **kullan (Apache-2.0)** |
| `packages/core-internal/src/ext/skills/frontmatter.ts` | 544 | `splitFrontmatter`, `parseSkillMarkdown`, `Parser` — YAML 1.2 alt kümesi, **fail-closed**, `MAX_DEPTH=32`, satır numaralı hata | **kullan (Apache-2.0)** |
| `packages/core-internal/src/shared/toolNameValidation.ts` | 120 | `validateToolName()` `^[A-Za-z0-9._-]{1,128}$`; uyarılar vs geçersiz ayrımı, `validateAndWarnToolName` | **kullan (Apache-2.0)** |
| `packages/core-internal/src/shared/uriTemplate.ts` | 290 | RFC 6570 şablon motoru + **DoS tavanları** (`MAX_TEMPLATE_LENGTH=1e6`, `MAX_TEMPLATE_EXPRESSIONS=10_000`) | **kullan (Apache-2.0)** |
| `packages/core-internal/src/shared/inboundClassification.ts` | 1.025 | `INBOUND_VALIDATION_LADDER` (9 kademe, veri olarak), `LADDER_ERROR_HTTP_STATUS`, `httpStatusForErrorCode()` | **kullan (Apache-2.0)** |
| `packages/core-internal/src/shared/resultCacheHints.ts` | 138 | `CacheHint`, `CACHEABLE_RESULT_METHODS`, sembol-anahtarlı `RESULT_CACHE_HINT_FALLBACK` taşıyıcısı | **kullan (Apache-2.0)** |
| `packages/client/src/client/versionNegotiation.ts` | 682 | `resolveVersionNegotiation()`: `legacy` / `auto` / `{pin}`; sonda (probe) zaman aşımı devralma | **kullan (Apache-2.0)** |
| `packages/core-internal/src/shared/protocol.ts` | 2.308 | Protokol çekirdeği (istek/yanıt yaşam döngüsü) | **desen** — bu turda **açılmadı**, `doğrulanamadı` |
| `packages/core-internal/src/types/spec.types.2026-07-28.ts` | 3.172 | Sözleşme tip tanımları (üretilmiş) | **atla** (üretilmiş tip dosyası) |
| `packages/core/src/schemas.ts` / `types/spec.types.2025-11-25.ts` | 2.460 / 2.559 | zod şemaları ve üretilmiş tipler | **atla** (üretilmiş) |
| `packages/server/src/server/{mcp.ts,createMcpHandler.ts,server.ts}` | 1.824 / 1.034 / 1.376 | Sunucu fabrikası, handler, araç/prompt/kaynak kaydı | **desen** — açılmadı, `doğrulanamadı` |
| `packages/client/src/client/{client.ts,streamableHttp.ts,sse.ts}` | 2.726 / 1.307 / 504 | İstemci, HTTP/SSE taşımaları | **desen** — açılmadı, `doğrulanamadı` |
| `packages/server/src/server/middleware/{bearerAuth,hostHeaderValidation,originValidation,oauthMetadata}.ts` | 69–270 | Güvenlik ara katmanları (Host/Origin doğrulama, Bearer) | **desen** — açılmadı |
| `packages/{codemod,server-legacy,middleware}` | — | Göç aracı, eski sunucu, ara katman paketi | **atla (kapsam dışı)** |
| `test/`, `skills/`, `docs/`, `examples/` | — | Uygunluk testleri, örnekler, şartname dokümanları | **test / atla** |

*(1.269 dosyanın tamamı okunmadı; iki protokol revizyonunun üretilmiş tip/şema dosyaları ve sunucu/istemci gövdeleri kapsam dışı bırakıldı — gerekçe: bu turun odağı protokol sözleşmesi sabitleri, yetenek uzantısı ve doğrulama merdiveni.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Protokol Sürüm Sabitleri ve Sıralama Anlamı (`core/src/constants.ts:1-3`):**
   - `LATEST_PROTOCOL_VERSION = '2025-11-25'`; `DEFAULT_NEGOTIATED_PROTOCOL_VERSION = '2025-03-26'`; `SUPPORTED_PROTOCOL_VERSIONS = [latest, '2025-06-18', '2025-03-26', '2024-11-05', '2024-10-07']`.
   - Değer: **en yeni = ilk eleman** kuralı; `ofis/` motor sürüm tespitinde aynı sıralı liste deseni kullanılmalı (indeks 0 = tercih).

2. **Ayrılmış `_meta` Anahtar Ad Alanı (`constants.ts:12-107`):**
   - Tüm anahtarlar `io.modelcontextprotocol/` öneki taşır: `protocolVersion`, `clientInfo`, `serverInfo`, `clientCapabilities`, `subscriptionId`, `logLevel` (`:19,28,37,45,58,69`).
   - İstisna açıkça yazılı: W3C izleme anahtarları (`traceparent`, `tracestate`, `baggage`) **öneksiz** bırakılır, "`_meta` önek kuralının açık istisnası" (`:71-77`).
   - `logLevel` deprecate edilmiş ama "en az 12 ay şartnamede kalır" (`:66-68`) — **kaldırma takvimi** deseni.
   - Değer: `ofis/` MCP istemcilerinde çakışmasız meta anahtarı; önek kuralı + belgelenmiş istisna listesi.

3. **JSON-RPC Hata Kodları Sayı Sabiti (`constants.ts:109-117`):**
   - `JSONRPC_VERSION = '2.0'`; `PARSE_ERROR = -32_700`, `INVALID_REQUEST = -32_600`, `METHOD_NOT_FOUND = -32_601`, `INVALID_PARAMS = -32_602`, `INTERNAL_ERROR = -32_603`.
   - Değer: sihirli sayı yerine adlandırılmış sabit; `core/lib/` RPC katmanında aynı isimler.

4. **Yetenek (Skills) Uzantısı Sözleşmesi (`core/src/ext/skills/constants.ts:7-29`):**
   - `SKILLS_EXTENSION_ID = 'io.modelcontextprotocol/skills'`; metotlar `skills/list`, `skills/get`, `resources/directory/read`; dizin MIME'ı `inode/directory` (`:8-20`).
   - **`SKILL_LIMITS = Object.freeze({ files: 512, bytes: 16_777_216 })`** — docstring: "Hosts MUST accept skills up to these; servers SHOULD NOT publish skills over them" (`:22-26`). Yani **512 dosya / 16 MiB** iki taraflı bir üst sınır.
   - `SKILL_DIGEST_PATTERN = /^sha256:[\da-f]{64}$/` — özet formatı `sha256:` + 64 küçük hex (`:28-29`).
   - Değer: `yetenekler/` için **hazır, iki taraflı, sayısal** bir tavan ve doğrulanabilir özet biçimi. R40 `plugin-eval`'in ">800 satır" eşiğini tamamlar.

5. **Bozuk Yetenek Beyanını Sessizce Yok Sayma (`capability.ts:23-30`):**
   - `skillsCapabilityOf(capabilities)`: `capabilities?.extensions?.[SKILLS_EXTENSION_ID]` yoksa `undefined`; varsa `SkillsCapabilitySchema.safeParse` → `success ? data : undefined`.
   - Throw yok, log yok. Docstring: "sunucular ne yayınladığını kontrol eder, istemciler `skills/list`/`skills/get`'i anlaşmaya bağlar" (`:19-22`).
   - Değer: karşı tarafın bozuk beyanı yüzünden **kendi** akışını çökertmeme kuralı; ajanlar arası protokolde kritik.

6. **`SKILL.md` Frontmatter Ayrıştırıcısı: Fail-Closed ve Sınırlı (`frontmatter.ts:1-100`):**
   - `splitFrontmatter()`: `\r\n`→`\n` normalizasyonu, BOM (`0xFEFF`) kırpma, `---\n` ile başlama zorunluluğu, kapanış `^---[\t ]*$` (çok satır bayrağı) (`:38-46`).
   - Tasarım kararı docstring'de: "YAML 1.2 core-schema yazımı; alt küme dışındaki her şey **`FrontmatterError` fırlatır**, tam YAML ayrıştırıcıdan farklı okunmak yerine" (`:1-10`).
   - `MAX_DEPTH = 32` (`:34`); sekme girintisi yasak `TAB_INDENT = 'tabs cannot be used for indentation'` (`:75`); frontmatter içinde BOM → hata (`:90-92`); frontmatter eşleme olmalı, dizi başlarsa reddet (`:93-95`).
   - Hata satır numarası **dosyanın ilk satırından** sayılır (`:49`, `:52` `firstLine=2`).
   - Değer: `yetenekler/*/SKILL.md` doğrulaması için hazır, bağımlılıksız; "sessizce farklı yorumlama" riskini sıfırlar.

7. **Araç Adı Doğrulama: Geçersiz vs Uyarı Ayrımı (`toolNameValidation.ts:18-85`):**
   - `TOOL_NAME_REGEX = /^[A-Za-z0-9._-]{1,128}$/` (`:18`).
   - Boş ad ve >128 karakter → **`isValid:false`** (`:32-44`). Boşluk, virgül, baş/son `-`, baş/son `.` → yalnız **uyarı** (`:47-62`). Yasadışı karakter → `isValid:false` (`:65-79`).
   - `validateAndWarnToolName()` her durumda uyarı basar ama kayıt **yine de sürer** (`:93-105`, `:119`).
   - Değer: R40'taki `[a-z0-9-]+` ≤64 kuralının MCP resmi karşılığı; "sert ret" ile "uyar ama devam" ayrımı `ofis/` kayıt yolunda gerekli.

8. **URI Şablonunda DoS Tavanları (`uriTemplate.ts:5-8, 59-62`):**
   - `MAX_TEMPLATE_LENGTH = 1_000_000`, `MAX_VARIABLE_LENGTH = 1_000_000`, `MAX_TEMPLATE_EXPRESSIONS = 10_000`, `MAX_REGEX_LENGTH = 1_000_000`.
   - `parse()` sırasında `expressionCount > MAX_TEMPLATE_EXPRESSIONS` → throw (`:60-62`); kapanışsız `{` → throw (`:56-57`).
   - Değer: kullanıcı/karşı-taraf kontrollü şablonla regex patlamasına karşı hazır tavanlar; `core/lib/` için doğrudan.

9. **Doğrulama Merdiveni "Kod Değil Veri" (`inboundClassification.ts:261-375`):**
   - `INBOUND_VALIDATION_LADDER` her kademesi `{rung, order, evaluatedAt: 'edge'|'pre-dispatch'|'dispatch', codes: number[], conformance: string[], rationale}` (`:230-247`).
   - 9 kademe: `http-method`(1) → `jsonrpc-shape`(2) → `era-classification`(3) → `envelope`(4) → `method-registry`(5) → `request-params`(6) → `standard-header-validation`(7) → `client-capabilities`(8) → `param-header-validation`(9).
   - Kural açıkça yazılı: "order is the precedence: a request that fails several rungs is answered by the earliest one" (`:258-260`).
   - **Dürüstlük örneği:** 7. ve 8. kademenin `rationale`'sında "belgelenen sıra (5–6'dan sonra) GÖZLENEN öncelik DEĞİL" (`:342-344`, `:355-358`). Yani doküman ile gerçek davranış uyuşmazlığı **gizlenmemiş, koda yazılmış**.
   - Değer: `ofis/` çok-katmanlı kapılarını kod yerine veri tablosu olarak tutmak → test/denetim/raporlama tek yerden. Ayrıca "rationale zorunlu" kuralı, sessiz karar birikmesini önler.

10. **Hata Kodundan HTTP Durumuna Eşleme (`inboundClassification.ts:397-428`):**
    - `LADDER_ERROR_HTTP_STATUS`: ParseError→400, InvalidRequest→400, MethodNotFound→**404**, UnsupportedProtocolVersion→400, MissingRequiredClientCapability→400, HeaderMismatch(-32020)→400 (`:397-404`).
    - `httpStatusForErrorCode(code, origin)`: `in-band` → **200** (JSON-RPC hatası yüktür, HTTP hatası değil), **tek istisna** `-32021` → 400 (`:423-428`).
    - Yorum, transport'un neden bu fonksiyonu **çağırmadığını** da açıklar (dispatch-penceresi `-32602` 200'de kalmalı) (`:417-421`).
    - Değer: "hata var ⇒ HTTP 500" yanlış varsayımını düzeltir; `ofis/` IPC/HTTP köprüsünde kanal-hatası ile iş-hatası ayrımı.

11. **Sembol-Anahtarlı Önbellek İpucu Taşıyıcısı (`resultCacheHints.ts:62-106`):**
    - `RESULT_CACHE_HINT_FALLBACK: unique symbol = Symbol(...)`; ipucu **sembol anahtarıyla** sonuç nesnesine iliştirilir (`:67`, `:83-90`).
    - Gerekçe: "Sembol-anahtarlı özellikler JSON'a asla serileşmez, böylece ipucu iliştirmek 2025-sürümü yanıtın teldeki görünümünü değiştiremez" (`:16-21`).
    - Birleştirme: alan-alan "en özgül yazar kazanır" — `attached.ttlMs ?? hint.ttlMs` (`:91-99`).
    - Muhafazakâr varsayılan: `{ ttlMs: 0, cacheScope: 'private' }` (`:13`); `ttlMs` için `Number.isSafeInteger && >= 0` (`:108-117`).
    - `assertValidCacheHint()` yapılandırma anında `RangeError` fırlatır — "encode anında sessizce bozulmak yerine başlangıçta patla" (`:124-138`).
    - Değer: `ofis/` durum nesnelerine **görünmez** ek bilgi iliştirme tekniği; `core/reference/` önbellek TTL'leri için `ttlMs:0/private` güvenli varsayılanı.

12. **Sürüm Anlaşması: Varsayılan Legacy, Pin Yalnız Modern (`versionNegotiation.ts:110-154`):**
    - `DEFAULT_VERSION_NEGOTIATION_MODE: VersionNegotiationMode = 'legacy'` — "varsayılanı sonra değiştirmek bu tek satırın çevrilmesidir" (`:110-112`).
    - `{ pin: '...' }` modern olmayan sürüm için **`TypeError`** fırlatır, mesajda çözümü söyler (`:142-147`).
    - `fallbackAvailable`, `supportedProtocolVersions` listesinde legacy sürüm var mı diye **türetilir** (`:152`).
    - Sonda (probe) zaman aşımı: `negotiation.probe.timeoutMs ?? deps.defaultTimeoutMs` — standart istek zaman aşımını **devralır** (`:469`), yani ekstra sabit yok.
    - `detectProbeTransportKind()`: `'stderr' in transport && 'pid' in transport` → `stdio`, aksi `http` — **`instanceof` yerine yapısal** tanıma, paket sınırları arası güvenli (`:162-170`).
    - Değer: `ofis/` motor sürüm tespiti için "önce eski, sonra yeni" ve "yapısal tanıma" deseni.

13. **Sözleşme Tip Dosyaları (`types/spec.types.2026-07-28.ts`, 3.172 satır):**
   - Üretilmiş tip dosyası; `doğrulanamadı` (yalnız satır sayısı doğrulandı, içeriği okunmadı).

## 3. Hasat Kimlikleri
- `R83-001`..`R83-012` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-128` (`skill-bundle-contract`)
