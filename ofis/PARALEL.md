# `ofis/` Paralel İskelet Protokolü (`evrim/km3-ofis-iskelet`)

Amaç: Tauri v2 + React 19 + TypeScript + Vite + Tailwind v4 iskeletini **çalışır** hâle getirmek. Bu bir tasarım denemesidir; kullanıcı açıp görecek, sonra revizyon döngüsüne gireceğiz.

## 1. Git ve Kurulum

- Dal: `evrim/km3-ofis-iskelet`. `main`'e dokunulmaz.
- Ajanlar **git komutu çalıştırmaz**; `npm install` / `cargo build` çalıştırmaz. Bunları ana ajan yapar.
- Yalnız kendi dosyalarına yazar. Ortak dosyalar: `package.json`, `tsconfig*`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/api/types.ts`, `src/api/client.ts`, `src/config/*`, `src/styles/*`, `src/components/common/*` (modallar ajanı hariç) — **dokunma**.

## 2. Dosya Sahipliği

| Ajan | Yalnız yazacağı dosyalar |
|---|---|
| `mock` | `src/api/mockClient.ts` |
| `shell` | `src/components/layout/AppShell.tsx`, `src/components/layout/Sidebar.tsx` |
| `topbar` | `src/components/layout/TopKpiBar.tsx`, `src/components/layout/StationDrawer.tsx` |
| `modals` | `src/components/modals/{OnboardingModal,KillSwitchModal,SettingsModal,GeneralChatDrawer}.tsx`, `src/components/common/{StateGate,ToastHost}.tsx` |
| `office` | `src/views/OfficeView.tsx` (+ yalnız `src/views/office/*`) |
| `interview` | `src/views/InterviewView.tsx` (+ yalnız `src/views/interview/*`) |
| `board` | `src/views/BoardDiffView.tsx` (+ yalnız `src/views/board/*`) |
| `fleet` | `src/views/FleetQuotaView.tsx` (+ yalnız `src/views/fleet/*`) |
| `skills` | `src/views/SkillsEvolutionView.tsx` (+ yalnız `src/views/skills/*`) |
| `tauri` | `src-tauri/**`, `ofis/README.md` |

View'ler **named export** olacak: `export function OfficeView(props: ViewProps)`, `export function InterviewView`, `export function BoardDiffView`, `export function FleetQuotaView`, `export function SkillsEvolutionView`.

## 3. Tasarım Kuralları (sert)

- `APP_NAME` yalnız `src/config/app.ts`'den import edilir.
- Renk/font/boşluk için `src/styles/tokens.css` değişkenleri; düzen için `src/styles/app.css` sınıfları kullanılır. Yeni global CSS dosyası açma.
- **Yasak:** neon/gradyan, zifiri siyah, `hover:scale`, `shadow-*`, bölüm bölüm `fade-slide-up`, ALL-CAPS etiket, `A · B · C` meta dizimi, buton sonunda `→`.
- Tüm metinler sade Türkçe cümle düzeni (sentence case).
- Her tıklanabilir öğe **gerçek bir state değiştirmeli**; ölü buton yok.
- Her ekran/panel için `loading`, `empty`, `error`, `busy` durumlarını düşün. `StateGate` kullan.
- `prefers-reduced-motion` zaten global; ağır animasyon yok.
- Sayılar `tabular` / `mono` sınıfı ile hizalanır.

## 4. Sözleşmeler

- Tüm veri: `src/api/types.ts` (`OfficeSnapshot`, `OfficeApi`, `ViewProps`, `AppShellProps` ...).
- İşlem: `import { client } from "../api/client"` (veya `../../api/client`).
- Yeni tip gerekiyorsa **`types.ts`'e yazma**; kendi dosyanda yerel tip tanımla ve raporda bildir.
- `ViewProps`: `{ snapshot, onSnapshot, navigate, toast, openEngine, interviewMode? }`.
- `AppShellProps`: `types.ts`'deki gibi.
- Mock client tüm `OfficeApi` metodlarını gerçek state değişimiyle uygular; `Promise` döndürür.

## 5. Rapor

Her ajan bitince `refs/notlar/_kod_dal/ofis-<ajan>.md`:
- Yazdığı dosyalar
- Kullandığı ortak sınıflar / ek ihtiyaçlar
- Bilinen eksik / derlenmeyen nokta
- Test/deneme notu (npm çalıştırmadıysan “çalıştırılmadı” yaz)
