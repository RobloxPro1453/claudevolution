//! Thin UI: draws the engine's state and turns clicks into engine calls. No rules and no disk here.
//! Design rules (desktop-design skill): one accent colour, spacing on a 4/8 grid, text contrast at
//! least 4.5:1, no reading files while drawing, no busy spinner that redraws forever.
//! Colours come from crate::theme (ui-kit tokens) via apply_theme: neutral grey accent, no blue.

use crate::engine::Engine;
use crate::storage;
use crate::theme;
use eframe::egui;
use std::path::PathBuf;
use std::sync::Arc;

fn rgb(c: [u8; 3]) -> egui::Color32 {
    egui::Color32::from_rgb(c[0], c[1], c[2])
}

fn widget_visuals(weak: egui::Color32, fill: egui::Color32, stroke: egui::Stroke, fg: egui::Stroke, radius: f32) -> egui::WidgetVisuals {
    egui::WidgetVisuals {
        bg_fill: fill,
        weak_bg_fill: weak,
        bg_stroke: stroke,
        fg_stroke: fg,
        corner_radius: egui::CornerRadius::same(radius as u8),
        expansion: 0.0,
    }
}

/// ui-kit tokens -> egui Visuals (D7): white/grey surfaces, neutral grey accent (no blue):
/// panel = canvas, window = card, text fields = field, borders = border token, separators =
/// line token (decorative), selection/cursor/hyperlink = primary/focus tokens. The focused
/// widget is drawn with the `active` widget visuals in egui, so its stroke uses the focus
/// ring token/width; every text pair here passes >= 4.5:1 and every focus/border pair
/// >= 3:1 on canvas/card/field (ratios in theme.rs).
fn themed_visuals(dark: bool) -> egui::Visuals {
    let (canvas, card, field, text, muted, border, line, primary, primary_fg, danger_text, focus) = if dark {
        (
            rgb(theme::DARK_CANVAS),
            rgb(theme::DARK_CARD),
            rgb(theme::DARK_FIELD),
            rgb(theme::DARK_TEXT),
            rgb(theme::DARK_TEXT_MUTED),
            rgb(theme::DARK_BORDER),
            rgb(theme::DARK_LINE),
            rgb(theme::DARK_PRIMARY),
            rgb(theme::DARK_PRIMARY_FOREGROUND),
            rgb(theme::DARK_DANGER_TEXT),
            rgb(theme::DARK_FOCUS_RING),
        )
    } else {
        (
            rgb(theme::LIGHT_CANVAS),
            rgb(theme::LIGHT_CARD),
            rgb(theme::LIGHT_FIELD),
            rgb(theme::LIGHT_TEXT),
            rgb(theme::LIGHT_TEXT_MUTED),
            rgb(theme::LIGHT_BORDER),
            rgb(theme::LIGHT_LINE),
            rgb(theme::LIGHT_PRIMARY),
            rgb(theme::LIGHT_PRIMARY_FOREGROUND),
            rgb(theme::LIGHT_DANGER_TEXT),
            rgb(theme::LIGHT_FOCUS_RING),
        )
    };
    let mut visuals = if dark { egui::Visuals::dark() } else { egui::Visuals::light() };
    visuals.override_text_color = Some(text);
    visuals.weak_text_color = Some(muted);
    visuals.hyperlink_color = focus;
    visuals.faint_bg_color = field;
    visuals.extreme_bg_color = field;
    visuals.text_edit_bg_color = Some(field);
    visuals.code_bg_color = field;
    visuals.warn_fg_color = muted;
    visuals.error_fg_color = danger_text;
    visuals.window_fill = card;
    visuals.window_stroke = egui::Stroke::new(1.0, border);
    visuals.window_corner_radius = egui::CornerRadius::same(theme::RADIUS_CARD as u8);
    visuals.menu_corner_radius = egui::CornerRadius::same(theme::RADIUS_CARD as u8);
    visuals.panel_fill = canvas;
    visuals.selection.bg_fill = primary;
    visuals.selection.stroke = egui::Stroke::new(1.0, primary_fg);
    visuals.text_cursor.stroke = egui::Stroke::new(theme::FOCUS_RING_WIDTH, focus);
    visuals.ime_composition.active_underline_stroke = egui::Stroke::new(theme::FOCUS_RING_WIDTH, focus);
    visuals.ime_composition.inactive_underline_stroke = egui::Stroke::new(1.0, border);
    visuals.widgets.noninteractive = widget_visuals(card, card, egui::Stroke::new(1.0, line), egui::Stroke::new(1.0, text), theme::RADIUS_ROW);
    visuals.widgets.inactive = widget_visuals(card, card, egui::Stroke::new(1.0, border), egui::Stroke::new(1.0, text), theme::RADIUS_CONTROL);
    visuals.widgets.hovered = widget_visuals(field, field, egui::Stroke::new(1.0, border), egui::Stroke::new(1.0, text), theme::RADIUS_CONTROL);
    visuals.widgets.active = widget_visuals(field, field, egui::Stroke::new(theme::FOCUS_RING_WIDTH, focus), egui::Stroke::new(1.0, text), theme::RADIUS_CONTROL);
    visuals.widgets.open = widget_visuals(field, card, egui::Stroke::new(1.0, border), egui::Stroke::new(1.0, text), theme::RADIUS_CONTROL);
    visuals
}

/// Apply the token visuals for both themes once (the system preference picks between them).
fn apply_theme(ctx: &egui::Context) {
    ctx.set_visuals_of(egui::Theme::Light, themed_visuals(false));
    ctx.set_visuals_of(egui::Theme::Dark, themed_visuals(true));
    ctx.all_styles_mut(|style| {
        style.spacing.item_spacing = egui::vec2(theme::SPACE_8, theme::SPACE_8);
        style.spacing.button_padding = egui::vec2(theme::SPACE_8, theme::SPACE_4);
    });
}

pub struct App {
    pub engine: Engine,
    pub file: PathBuf,
    pub status: String,
    query: String,
    new_title: String,
    theme_applied: bool,
    /// --screenshot: save the window's picture here after `frames` frames, then close.
    pub shot: Option<PathBuf>,
    /// How many frames to draw before saving (env CV_SHOT_FRAMES, 120 by default).
    shot_frames: u32,
    frames: u32,
    asked: bool,
}

impl App {
    pub fn new(engine: Engine, file: PathBuf, status: String, shot: Option<PathBuf>) -> Self {
        // A check may ask for another frame count: the layout must look the same at frame 360 as at 120.
        let shot_frames = std::env::var("CV_SHOT_FRAMES").ok().and_then(|v| v.trim().parse().ok()).unwrap_or(120);
        Self { engine, file, status, query: String::new(), new_title: String::new(), theme_applied: false, shot, shot_frames, frames: 0, asked: false }
    }

    fn save(&mut self) {
        // Disk first, memory after: a failed save keeps "unsaved" and says why where the person looks.
        match storage::save(&self.file, &self.engine.doc) {
            Ok(()) => {
                self.engine.dirty = false;
                self.status = "Kaydedildi".into();
            }
            Err(e) => self.status = format!("Kaydedilemedi: {e}"),
        }
    }

    fn screenshot_step(&mut self, ctx: &egui::Context) {
        let Some(path) = self.shot.clone() else { return };
        self.frames += 1;
        ctx.request_repaint(); // keep drawing while unfocused, or the picture never comes
        if self.frames >= self.shot_frames && !self.asked {
            self.asked = true;
            let closer = ctx.clone();
            ctx.request_screenshot(move |image: Arc<egui::ColorImage>| {
                let _ = storage::write_png(&path, image.size, &image.pixels.iter().flat_map(|c| c.to_array()).collect::<Vec<u8>>());
                closer.send_viewport_cmd(egui::ViewportCommand::Close);
            });
        }
    }
}

impl eframe::App for App {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        let ctx = ui.ctx().clone();
        if !self.theme_applied {
            apply_theme(&ctx);
            self.theme_applied = true;
        }
        self.screenshot_step(&ctx);
        if ctx.input(|i| i.modifiers.command && i.key_pressed(egui::Key::S)) {
            self.save();
        }
        egui::Panel::top("bar").show(ui, |ui| {
            ui.horizontal(|ui| {
                ui.heading("{{title}}");
                ui.separator();
                if ui.button("Kaydet (Ctrl+S)").clicked() {
                    self.save();
                }
                ui.label(if self.engine.dirty { "• kaydedilmemiş" } else { "" });
                ui.separator();
                ui.label(&self.status);
            });
        });
        egui::Panel::left("list").resizable(true).default_size(240.0).show(ui, |ui| {
            ui.add(egui::TextEdit::singleline(&mut self.query).hint_text("Ara…"));
            ui.horizontal(|ui| {
                ui.add(egui::TextEdit::singleline(&mut self.new_title).hint_text("Yeni başlık").desired_width(140.0));
                if ui.button("Ekle").clicked() && !self.new_title.trim().is_empty() {
                    self.engine.create(&self.new_title);
                    self.new_title.clear();
                }
            });
            ui.separator();
            let shown: Vec<usize> = if self.query.is_empty() { (0..self.engine.doc.items.len()).collect() } else { self.engine.search(&self.query) };
            for i in shown {
                let selected = self.engine.selected == Some(i);
                if ui.selectable_label(selected, &self.engine.doc.items[i].title).clicked() {
                    self.engine.selected = Some(i);
                }
            }
        });
        egui::CentralPanel::default().show(ui, |ui| match self.engine.selected {
            Some(i) if i < self.engine.doc.items.len() => {
                let mut body = self.engine.doc.items[i].body.clone();
                ui.heading(&self.engine.doc.items[i].title);
                if ui.add_sized(ui.available_size(), egui::TextEdit::multiline(&mut body)).changed() {
                    self.engine.edit(i, &body);
                }
            }
            _ => {
                ui.centered_and_justified(|ui| ui.label("Soldan bir öğe seçin ya da yenisini ekleyin."));
            }
        });
    }
}
