//! UI token const'lari: templates/ui-kit/tokens.css eslemesi (bkz. ui-kit/README.md),
//! D7 (MOTOR_V2_PLAN.md dalga D) ile premium beyaz/gri yuzey + notr gri vurguya cekildi:
//! sicak canvas (#f4f1ea) ve mor/mavi vurgu (#6d5ef8/#8b7cff) yok; butun renkler ayni
//! gri rampanin mevcut hex'lerinin yeniden kullanimi, yeni hex yok:
//! acik canvas = eski field (#eeeeee), acik field = eski line (#dddddd),
//! acik primary/focus = text (#1a1a1a), koyu primary/focus = text (#eeeeee).
//! Bagimliliksizdir: renkler [u8; 3] RGB uclu, olculer f32. egui'ye cevirme ui katmaninindir
//! (orn. egui::Color32::from_rgb(c[0], c[1], c[2]) ile Visuals alanlarina baglama).
//! Proje kullanana kadar olu kod uyarisi vermez; kullanim zorlanmaz.
//!
//! Kontrast (WCAG goreceli parlaklik, hesaplandi; en dusuk deger yuzey uzerinde):
//! metin her yuzeyde >= 4.5:1, odak/border >= 3:1 — acik: text 12.81, muted 5.16,
//! danger-text 4.63, focus 12.81, border 3.30; koyu: text 10.89, muted 5.44,
//! danger-text 4.69, focus 10.89, border 5.44; dolgu ciftleri: primary-fg/primary
//! acik 17.40, koyu 15.00; danger-fg/danger iki temada 6.47.
#![allow(dead_code)]

pub const LIGHT_CANVAS: [u8; 3] = [238, 238, 238];
pub const LIGHT_CARD: [u8; 3] = [255, 255, 255];
pub const LIGHT_FIELD: [u8; 3] = [221, 221, 221];
pub const LIGHT_TEXT: [u8; 3] = [26, 26, 26];
pub const LIGHT_TEXT_MUTED: [u8; 3] = [89, 89, 89];
pub const LIGHT_BORDER: [u8; 3] = [119, 119, 119];
pub const LIGHT_LINE: [u8; 3] = [221, 221, 221];
pub const LIGHT_PRIMARY: [u8; 3] = [26, 26, 26];
pub const LIGHT_PRIMARY_FOREGROUND: [u8; 3] = [255, 255, 255];
pub const LIGHT_DANGER: [u8; 3] = [251, 113, 133];
pub const LIGHT_DANGER_FOREGROUND: [u8; 3] = [26, 26, 26];
pub const LIGHT_DANGER_TEXT: [u8; 3] = [190, 18, 60];
pub const LIGHT_FOCUS_RING: [u8; 3] = [26, 26, 26];

pub const DARK_CANVAS: [u8; 3] = [22, 22, 22];
pub const DARK_CARD: [u8; 3] = [26, 26, 26];
pub const DARK_FIELD: [u8; 3] = [51, 51, 51];
pub const DARK_TEXT: [u8; 3] = [238, 238, 238];
pub const DARK_TEXT_MUTED: [u8; 3] = [170, 170, 170];
pub const DARK_BORDER: [u8; 3] = [170, 170, 170];
pub const DARK_LINE: [u8; 3] = [51, 51, 51];
pub const DARK_PRIMARY: [u8; 3] = [238, 238, 238];
pub const DARK_PRIMARY_FOREGROUND: [u8; 3] = [26, 26, 26];
pub const DARK_DANGER: [u8; 3] = [251, 113, 133];
pub const DARK_DANGER_FOREGROUND: [u8; 3] = [26, 26, 26];
pub const DARK_DANGER_TEXT: [u8; 3] = [251, 113, 133];
pub const DARK_FOCUS_RING: [u8; 3] = [238, 238, 238];

pub const SPACE_2: f32 = 2.0;
pub const SPACE_4: f32 = 4.0;
pub const SPACE_8: f32 = 8.0;
pub const SPACE_12: f32 = 12.0;
pub const SPACE_16: f32 = 16.0;
pub const SPACE_24: f32 = 24.0;
pub const SPACE_32: f32 = 32.0;

pub const RADIUS_ROW: f32 = 4.0;
pub const RADIUS_CONTROL: f32 = 6.0;
pub const RADIUS_CARD: f32 = 8.0;

pub const CONTROL_TOOLBAR: f32 = 24.0;
pub const CONTROL_DEFAULT: f32 = 32.0;
pub const CONTROL_MAIN: f32 = 40.0;
pub const CONTROL_PRIMARY: f32 = 48.0;

pub const TYPE_HEADING_L: f32 = 26.0;
pub const TYPE_HEADING_M: f32 = 18.0;
pub const TYPE_HEADING_S: f32 = 16.0;
pub const TYPE_BODY: f32 = 15.0;
pub const TYPE_SMALL: f32 = 14.0;
pub const TYPE_LABEL: f32 = 13.0;
pub const TYPE_CAPTION: f32 = 12.0;

pub const LEADING_BODY: f32 = 1.45;
pub const LEADING_HEADING: f32 = 1.25;

pub const FOCUS_RING_WIDTH: f32 = 2.0;
pub const FOCUS_RING_OFFSET: f32 = 2.0;
