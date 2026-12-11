//! Vertical slice (V3): an Obsidian-like graph canvas you can run as-is and then adapt.
//! Run it with `cargo run --example graph_canvas`; the default build is untouched.
//! What it gives you out of the box: folder-less demo data (replace `Demo::data` with your
//! scanner's output), circle layout + a few force steps, pan by dragging the background,
//! wheel zoom at the pointer, double-click to centre, node drag, click to select and
//! highlight neighbours, degree-sized nodes, and opaque labels (never alpha-dimmed text:
//! effective contrast is what WCAG measures). Colours are plain greys + one accent, in the
//! spirit of templates/ui-kit/tokens.css; swap in your theme.rs tokens when you adopt it.

use eframe::egui;
use std::collections::HashMap;

#[derive(Clone, Debug, PartialEq)]
pub struct GNode {
    pub id: String,
    pub pos: egui::Vec2,
    pub vel: egui::Vec2,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Graph {
    pub nodes: Vec<GNode>,
    pub edges: Vec<(usize, usize)>,
}

impl Graph {
    pub fn from_links(labels: &[&str], links: &[(&str, &str)]) -> Self {
        let index: HashMap<&str, usize> = labels.iter().enumerate().map(|(i, l)| (*l, i)).collect();
        let n = labels.len().max(1) as f32;
        let nodes = labels
            .iter()
            .enumerate()
            .map(|(i, l)| {
                let a = std::f32::consts::TAU * i as f32 / n;
                GNode { id: l.to_string(), pos: egui::vec2(a.cos() * 220.0, a.sin() * 220.0), vel: egui::Vec2::ZERO }
            })
            .collect();
        let edges = links
            .iter()
            .filter_map(|(a, b)| Some((*index.get(a)?, *index.get(b)?)))
            .collect();
        Self { nodes, edges }
    }

    pub fn degree(&self, i: usize) -> usize {
        self.edges.iter().filter(|&&(a, b)| a == i || b == i).count()
    }

    pub fn neighbours(&self, i: usize) -> Vec<usize> {
        let mut out: Vec<usize> = self.edges.iter().filter_map(|&(a, b)| if a == i { Some(b) } else if b == i { Some(a) } else { None }).collect();
        out.sort_unstable();
        out.dedup();
        out
    }

    /// One force step: short-range repulsion + spring on edges + mild centring. Keep the
    /// whole step O(n^2) only for small graphs; for thousands of nodes use a grid/neighbour
    /// structure (the benchmark lesson: never settle() on the UI thread for large vaults).
    pub fn step(&mut self, dt: f32) {
        let n = self.nodes.len();
        let mut force = vec![egui::Vec2::ZERO; n];
        for i in 0..n {
            for j in (i + 1)..n {
                let d = self.nodes[i].pos - self.nodes[j].pos;
                let dist_sq = d.length_sq().max(1.0);
                let f = d.normalized() * (1400.0 / dist_sq).min(0.6);
                force[i] += f;
                force[j] -= f;
            }
        }
        for &(a, b) in &self.edges {
            let d = self.nodes[b].pos - self.nodes[a].pos;
            let len = d.length().max(1.0);
            let f = d / len * (len - 120.0) * 0.02;
            force[a] += f;
            force[b] -= f;
        }
        for (node, f) in self.nodes.iter_mut().zip(force) {
            node.vel = (node.vel + f * dt) * 0.85;
            node.pos += node.vel * dt;
            node.pos += -node.pos * 0.002; // gentle centring keeps the cloud together
        }
    }
}

struct Demo {
    graph: Graph,
    pan: egui::Vec2,
    zoom: f32,
    selected: Option<usize>,
    dragging: Option<usize>,
    steps_left: u32,
}

impl Demo {
    fn new() -> Self {
        // Replace with your own scan: one label per note, one link per [[wikilink]].
        let labels = ["Home", "Projects", "Ideas", "Reading", "Journal", "Archive", "People", "Code"];
        let links = [
            ("Home", "Projects"), ("Home", "Reading"), ("Home", "Journal"),
            ("Projects", "Ideas"), ("Projects", "Code"), ("Ideas", "Journal"),
            ("Reading", "Archive"), ("Journal", "People"), ("Code", "Archive"),
        ];
        Self { graph: Graph::from_links(&labels, &links), pan: egui::Vec2::ZERO, zoom: 1.0, selected: None, dragging: None, steps_left: 90 }
    }

    fn to_screen(&self, p: egui::Vec2, origin: egui::Pos2) -> egui::Pos2 {
        origin + egui::vec2(p.x * self.zoom, p.y * self.zoom) + self.pan
    }
}

impl eframe::App for Demo {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        egui::Panel::top("bar").show(ui, |ui| {
            ui.horizontal(|ui| {
                ui.heading("Graph canvas (example)");
                ui.label("drag background = pan · wheel = zoom · double-click = centre · click node = select");
            });
        });
        egui::CentralPanel::default().show(ui, |ui| {
            // Settle briefly after load, then stop: a graph that moves forever burns battery/CPU.
            // While the pointer is pressed the world stands still (CodeRabbit #3): nodes must not
            // drift away between press and drag_started, or the press-origin hit test misses.
            let pressed = ui.input(|i| i.pointer.primary_down());
            if self.steps_left > 0 && !pressed {
                self.graph.step(0.5);
                self.steps_left -= 1;
                ui.ctx().request_repaint();
            }
            let rect = ui.available_rect_before_wrap();
            let origin = rect.center();
            let resp = ui.allocate_rect(rect, egui::Sense::click_and_drag());
            // Pan is gated by WHERE the drag started, not by selection (CodeRabbit #1): dragging a
            // node moves the node; dragging empty background pans even while a node stays selected.
            // Hit-test at the PRESS origin, not the current pointer (CodeRabbit #2): drag_started
            // fires after the pointer already moved, and a fast drag would miss a small node.
            let pointer0 = ui.input(|i| i.pointer.press_origin().or_else(|| i.pointer.interact_pos()));
            if resp.drag_started() {
                self.dragging = pointer0.and_then(|p| {
                    self.graph.nodes.iter().enumerate().find_map(|(i, node)| {
                        let c = self.to_screen(node.pos, origin);
                        let r = (6.0 + self.graph.degree(i) as f32 * 1.6).min(18.0) * self.zoom;
                        (p.distance(c) <= r.max(10.0)).then_some(i)
                    })
                });
            }
            if resp.dragged() {
                match self.dragging {
                    Some(i) => {
                        if let Some(node) = self.graph.nodes.get_mut(i) {
                            node.pos += resp.drag_delta() / self.zoom;
                            node.vel = egui::Vec2::ZERO;
                        }
                        self.steps_left = 0; // hold still while held; settle after release (below)
                    }
                    None => self.pan += resp.drag_delta(),
                }
            } else if self.dragging.take().is_some() {
                self.steps_left = self.steps_left.max(10);
            }
            if resp.double_clicked() {
                self.pan = egui::Vec2::ZERO;
                self.zoom = 1.0;
            }
            // Plain wheel arrives via smooth_scroll_delta; zoom_delta is only Ctrl/pinch (CodeRabbit #2).
            let (zoom_delta, wheel) = ui.input(|i| (i.zoom_delta(), i.smooth_scroll_delta.y));
            let wheel_factor = if wheel != 0.0 { (wheel * 0.002).exp().clamp(0.85, 1.18) } else { 1.0 };
            let factor = zoom_delta * wheel_factor;
            if factor != 1.0 && factor > 0.0 {
                let pointer = ui.input(|i| i.pointer.interact_pos()).unwrap_or(origin);
                let before = (pointer - origin - self.pan) / self.zoom;
                self.zoom = (self.zoom * factor).clamp(0.2, 4.0);
                let after = (pointer - origin - self.pan) / self.zoom;
                self.pan += (after - before) * self.zoom; // same graph point stays under the pointer
            }
            let painter = ui.painter_at(rect);
            painter.rect_filled(rect, 0.0, egui::Color32::from_gray(24));
            let accent = egui::Color32::from_rgb(150, 150, 158);
            let neighbour = egui::Color32::from_rgb(210, 210, 218);
            let fg = egui::Color32::from_gray(235);
            let selected_neighbours: Vec<usize> = self.selected.map(|s| self.graph.neighbours(s)).unwrap_or_default();
            for &(a, b) in &self.graph.edges {
                let hot = self.selected.is_some_and(|s| s == a || s == b);
                painter.line_segment(
                    [self.to_screen(self.graph.nodes[a].pos, origin), self.to_screen(self.graph.nodes[b].pos, origin)],
                    egui::Stroke::new(if hot { 1.6 } else { 1.0 }, if hot { neighbour } else { accent }),
                );
            }
            let pointer = ui.input(|i| i.pointer.interact_pos());
            let mut clicked: Option<usize> = None;
            for (i, node) in self.graph.nodes.iter().enumerate() {
                let centre = self.to_screen(node.pos, origin);
                let radius = (6.0 + self.graph.degree(i) as f32 * 1.6).min(18.0) * self.zoom;
                let is_sel = self.selected == Some(i);
                let is_nb = selected_neighbours.contains(&i);
                painter.circle_filled(centre, radius, if is_sel { egui::Color32::WHITE } else if is_nb { neighbour } else { accent });
                painter.circle_stroke(centre, radius, egui::Stroke::new(1.0, fg));
                // Opaque label text only — alpha-dimmed text fails contrast (OTOPSI §6: 2.55:1).
                painter.text(centre + egui::vec2(0.0, radius + 8.0), egui::Align2::CENTER_TOP, &node.id, egui::FontId::proportional(12.0), fg);
                if pointer.is_some_and(|p| p.distance(centre) <= radius.max(10.0)) && resp.clicked() {
                    clicked = Some(i);
                }
            }
            if let Some(i) = clicked {
                self.selected = if self.selected == Some(i) { None } else { Some(i) };
                self.steps_left = self.steps_left.max(12); // nudge neighbours, briefly
            } else if resp.clicked() && pointer.is_some_and(|p| rect.contains(p)) {
                self.selected = None;
            }
            if let Some(i) = self.selected {
                let label = format!("{} — {} links", self.graph.nodes[i].id, self.graph.degree(i));
                painter.text(rect.left_top() + egui::vec2(12.0, 12.0), egui::Align2::LEFT_TOP, label, egui::FontId::proportional(14.0), fg);
            }
        });
    }
}

fn main() -> eframe::Result {
    let viewport = egui::ViewportBuilder::default().with_title("Graph canvas example").with_inner_size([1000.0, 700.0]);
    eframe::run_native(
        "Graph canvas example",
        eframe::NativeOptions { viewport, ..Default::default() },
        Box::new(|_| Ok(Box::<Demo>::new(Demo::new()))),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links_degrees_and_neighbours() {
        let g = Graph::from_links(&["A", "B", "C"], &[("A", "B"), ("A", "C"), ("A", "Missing")]);
        assert_eq!(g.edges.len(), 2, "unresolved links are dropped here; count them in your scanner");
        assert_eq!(g.degree(0), 2);
        assert_eq!(g.neighbours(0), vec![1, 2]);
        assert_eq!(g.neighbours(1), vec![0]);
    }

    #[test]
    fn step_keeps_positions_finite() {
        let mut g = Graph::from_links(&["A", "B", "C", "D"], &[("A", "B"), ("B", "C")]);
        for _ in 0..30 { g.step(0.5); }
        assert!(g.nodes.iter().all(|n| n.pos.x.is_finite() && n.pos.y.is_finite()));
    }
}
