//! UI token const'ları: templates/ui-kit/tokens.css ile ayni degerler (esleme: ui-kit/README.md).
//! Bagimliliksizdir: renkler [u8; 3] RGB uclu, olculer f32. egui'ye cevirme ui katmaninindir
//! (orn. egui::Color32::from_rgb(c[0], c[1], c[2]) ile Visuals alanlarina baglama).
//! Proje kullanana kadar olu kod uyarisi vermez; kullanim zorlanmaz.
#![allow(dead_code)]

pub const LIGHT_CANVAS: [u8; 3] = [244, 241, 234];
pub const LIGHT_CARD: [u8; 3] = [255, 255, 255];
pub const LIGHT_FIELD: [u8; 3] = [238, 238, 238];
pub const LIGHT_TEXT: [u8; 3] = [26, 26, 26];
pub const LIGHT_TEXT_MUTED: [u8; 3] = [89, 89, 89];
pub const LIGHT_BORDER: [u8; 3] = [119, 119, 119];
pub const LIGHT_LINE: [u8; 3] = [221, 221, 221];
pub const LIGHT_PRIMARY: [u8; 3] = [109, 94, 248];
pub const LIGHT_PRIMARY_FOREGROUND: [u8; 3] = [255, 255, 255];
pub const LIGHT_DANGER: [u8; 3] = [251, 113, 133];
pub const LIGHT_DANGER_FOREGROUND: [u8; 3] = [26, 26, 26];
pub const LIGHT_DANGER_TEXT: [u8; 3] = [190, 18, 60];
pub const LIGHT_FOCUS_RING: [u8; 3] = [109, 94, 248];

pub const DARK_CANVAS: [u8; 3] = [22, 22, 22];
pub const DARK_CARD: [u8; 3] = [26, 26, 26];
pub const DARK_FIELD: [u8; 3] = [51, 51, 51];
pub const DARK_TEXT: [u8; 3] = [238, 238, 238];
pub const DARK_TEXT_MUTED: [u8; 3] = [170, 170, 170];
pub const DARK_BORDER: [u8; 3] = [170, 170, 170];
pub const DARK_LINE: [u8; 3] = [51, 51, 51];
pub const DARK_PRIMARY: [u8; 3] = [139, 124, 255];
pub const DARK_PRIMARY_FOREGROUND: [u8; 3] = [26, 26, 26];
pub const DARK_DANGER: [u8; 3] = [251, 113, 133];
pub const DARK_DANGER_FOREGROUND: [u8; 3] = [26, 26, 26];
pub const DARK_DANGER_TEXT: [u8; 3] = [251, 113, 133];
pub const DARK_FOCUS_RING: [u8; 3] = [139, 124, 255];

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
