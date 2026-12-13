use crate::model::{Priority, Status};
use crate::theme::*;
use egui::{pos2, vec2, Align2, Color32, FontId, Rect, Response, Sense, Stroke, Ui};

/// The whole file is appended below; see paint_* helpers.
pub fn paint_status(p: &egui::Painter, c: egui::Pos2, size: f32, status: Status) {
    let r = size * 0.40;
    let color = status.color();
    match status {
        Status::Backlog => {
            // A dashed ring: not started, and not yet shaped into work.
            let n = 8;
            for i in 0..n {
                let a0 = i as f32 * std::f32::consts::TAU / n as f32;
                let a1 = a0 + std::f32::consts::TAU / (n as f32 * 2.0);
                p.line_segment(
                    [
                        pos2(c.x + r * a0.cos(), c.y + r * a0.sin()),
                        pos2(c.x + r * a1.cos(), c.y + r * a1.sin()),
                    ],
                    Stroke::new(1.3_f32, color),
                );
            }
            p.circle_filled(c, r * 0.30, color.gamma_multiply(0.55));
        }
        Status::Todo => {
            p.circle_stroke(c, r, Stroke::new(1.4_f32, color));
        }
        Status::InProgress => {
            p.circle_stroke(c, r, Stroke::new(1.3_f32, color));
            let n = 22;
            let start = -std::f32::consts::FRAC_PI_2;
            let sweep = std::f32::consts::TAU * 0.7;
            let mut prev = c + vec2(r * start.cos(), r * start.sin());
            for i in 1..=n {
                let a = start + sweep * (i as f32 / n as f32);
                let pt = c + vec2(r * a.cos(), r * a.sin());
                p.line_segment([prev, pt], Stroke::new(2.0_f32, color));
                prev = pt;
            }
        }
        Status::InReview => {
            p.circle_stroke(c, r, Stroke::new(1.4_f32, color));
            p.circle_filled(c, r * 0.44, color);
        }
        Status::Done => {
            p.circle_filled(c, r, color);
            let s = r * 0.5;
            let a = pos2(c.x - s * 0.8, c.y + s * 0.02);
            let b = pos2(c.x - s * 0.18, c.y + s * 0.62);
            let d = pos2(c.x + s * 0.82, c.y - s * 0.55);
            p.line_segment([a, b], Stroke::new(1.6_f32, Color32::from_rgb(12, 12, 14)));
            p.line_segment([b, d], Stroke::new(1.6_f32, Color32::from_rgb(12, 12, 14)));
        }
        Status::Canceled => {
            p.circle_filled(c, r, color.gamma_multiply(0.5));
            let s = r * 0.42;
            p.line_segment(
                [pos2(c.x - s, c.y - s), pos2(c.x + s, c.y + s)],
                Stroke::new(1.4_f32, Color32::from_rgb(12, 12, 14)),
            );
            p.line_segment(
                [pos2(c.x + s, c.y - s), pos2(c.x - s, c.y + s)],
                Stroke::new(1.4_f32, Color32::from_rgb(12, 12, 14)),
            );
        }
    }
}

pub fn paint_priority(p: &egui::Painter, center: egui::Pos2, size: f32, priority: Priority) {
    if priority == Priority::Urgent {
        p.rect_filled(
            Rect::from_center_size(center, vec2(size * 0.74, size * 0.74)),
            egui::CornerRadius::same(3),
            Color32::from_rgb(240, 108, 84),
        );
        p.text(
            center,
            Align2::CENTER_CENTER,
            "!",
            FontId::proportional(size * 0.6),
            Color32::from_rgb(18, 18, 20),
        );
        return;
    }
    let bar_w = size * 0.15;
    let gap = size * 0.09;
    let total = bar_w * 3.0 + gap * 2.0;
    let left = center.x - total / 2.0;
    let color = match priority {
        Priority::High => Color32::from_rgb(216, 218, 222),
        Priority::Medium => Color32::from_rgb(196, 198, 204),
        Priority::Low => Color32::from_rgb(156, 158, 164),
        _ => TEXT_FAINT,
    };
    let filled = match priority {
        Priority::Urgent | Priority::High => 3,
        Priority::Medium => 2,
        Priority::Low => 1,
        Priority::None => 0,
    };
    if filled == 0 {
        p.line_segment(
            [
                pos2(center.x - size * 0.2, center.y),
                pos2(center.x + size * 0.2, center.y),
            ],
            Stroke::new(1.3_f32, TEXT_FAINT),
        );
        return;
    }
    for i in 0..3 {
        let h = size * (0.28 + 0.21 * i as f32);
        let x = left + i as f32 * (bar_w + gap);
        let r = Rect::from_min_max(
            pos2(x, center.y + size * 0.26 - h),
            pos2(x + bar_w, center.y + size * 0.26),
        );
        let c = if i < filled as usize { color } else { color.gamma_multiply(0.28) };
        p.rect_filled(r, egui::CornerRadius::same(1), c);
    }
}

pub fn paint_avatar(p: &egui::Painter, center: egui::Pos2, size: f32, initials: &str, color: Color32) {
    p.circle_filled(center, size * 0.5, color.gamma_multiply(0.9));
    p.text(
        center + vec2(0.0, 0.6),
        Align2::CENTER_CENTER,
        initials,
        FontId::proportional(size * 0.4),
        Color32::from_rgb(252, 252, 253),
    );
}

/// Draws a chip at `left`, returns its width.
pub fn paint_chip(p: &egui::Painter, left: egui::Pos2, name: &str, color: Color32) -> f32 {
    let galley = p.layout_no_wrap(name.to_owned(), FontId::proportional(11.0), color);
    let pad = vec2(6.0, 2.0);
    let rect = Rect::from_min_size(left, galley.size() + pad * 2.0);
    p.rect_filled(rect, egui::CornerRadius::same(4), color.gamma_multiply(0.15));
    p.rect_stroke(
        rect,
        egui::CornerRadius::same(4),
        Stroke::new(1.0_f32, color.gamma_multiply(0.28)),
        egui::StrokeKind::Inside,
    );
    p.galley(rect.min + pad, galley, color);
    rect.width()
}

pub fn paint_chevron(p: &egui::Painter, c: egui::Pos2, size: f32, open: bool) {
    let s = size * 0.24;
    let stroke = Stroke::new(1.3_f32, TEXT_FAINT);
    if open {
        p.line_segment([pos2(c.x - s, c.y - s * 0.45), pos2(c.x, c.y + s * 0.55)], stroke);
        p.line_segment([pos2(c.x, c.y + s * 0.55), pos2(c.x + s, c.y - s * 0.45)], stroke);
    } else {
        p.line_segment([pos2(c.x - s * 0.45, c.y - s), pos2(c.x + s * 0.55, c.y)], stroke);
        p.line_segment([pos2(c.x + s * 0.55, c.y), pos2(c.x - s * 0.45, c.y + s)], stroke);
    }
}

pub fn status_ring(ui: &mut Ui, status: Status, size: f32) -> Response {
    let (rect, resp) = ui.allocate_exact_size(vec2(size, size), Sense::hover());
    paint_status(ui.painter(), rect.center(), size, status);
    resp
}

pub fn priority_icon(ui: &mut Ui, priority: Priority, size: f32) -> Response {
    let (rect, resp) = ui.allocate_exact_size(vec2(size, size), Sense::hover());
    paint_priority(ui.painter(), rect.center(), size, priority);
    resp
}

pub fn avatar(ui: &mut Ui, name: &str, initials: &str, color: Color32, size: f32) -> Response {
    let (rect, resp) = ui.allocate_exact_size(vec2(size, size), Sense::hover());
    paint_avatar(ui.painter(), rect.center(), size, initials, color);
    resp.on_hover_text(name)
}

pub fn project_glyph(ui: &mut Ui, color: Color32, size: f32) -> Response {
    let (rect, resp) = ui.allocate_exact_size(vec2(size, size), Sense::hover());
    let p = ui.painter();
    let r = Rect::from_center_size(rect.center(), vec2(size * 0.78, size * 0.78));
    p.rect_filled(r, egui::CornerRadius::same((size * 0.24) as u8), color);
    resp
}

pub fn dot(ui: &mut Ui, color: Color32, size: f32) -> Response {
    let (rect, resp) = ui.allocate_exact_size(vec2(size, size), Sense::hover());
    ui.painter().circle_filled(rect.center(), size * 0.32, color);
    resp
}

pub fn chevron(ui: &mut Ui, open: bool, size: f32) -> Response {
    let (rect, resp) = ui.allocate_exact_size(vec2(size, size), Sense::hover());
    paint_chevron(ui.painter(), rect.center(), size, open);
    resp
}

/// Small rounded label chip, e.g. "Bug".
pub fn label_chip(ui: &mut Ui, name: &str, color: Color32) {
    let font = FontId::proportional(11.0);
    let galley = ui.painter().layout_no_wrap(name.to_owned(), font, color);
    let pad = vec2(6.0, 2.0);
    let (rect, _) = ui.allocate_exact_size(galley.size() + pad * 2.0, Sense::hover());
    let p = ui.painter();
    p.rect_filled(rect, egui::CornerRadius::same(4), color.gamma_multiply(0.16));
    p.rect_stroke(
        rect,
        egui::CornerRadius::same(4),
        Stroke::new(1.0_f32, color.gamma_multiply(0.30)),
        egui::StrokeKind::Inside,
    );
    p.galley(rect.min + pad, galley, color);
}

/// A pill with a border, used for counts and filter chips.
pub fn pill(ui: &mut Ui, text: &str, fg: Color32, bg: Color32) -> Response {
    let font = FontId::proportional(11.5);
    let galley = ui.painter().layout_no_wrap(text.to_owned(), font, fg);
    let pad = vec2(7.0, 2.0);
    let (rect, resp) = ui.allocate_exact_size(galley.size() + pad * 2.0, Sense::click());
    let p = ui.painter();
    p.rect_filled(rect, egui::CornerRadius::same(10), bg);
    p.galley(rect.min + pad, galley, fg);
    resp
}

/// Paint text truncated with an ellipsis so it always fits `max_w`.
pub fn fit_text(
    p: &egui::Painter,
    text: &str,
    font: FontId,
    color: Color32,
    max_w: f32,
) -> std::sync::Arc<egui::Galley> {
    let full = p.layout_no_wrap(text.to_owned(), font.clone(), color);
    if full.size().x <= max_w {
        return full;
    }
    let mut lo = 0usize;
    let mut hi = text.chars().count();
    while lo < hi {
        let mid = (lo + hi + 1) / 2;
        let candidate: String = text.chars().take(mid).collect::<String>() + "\u{2026}";
        let w = p.layout_no_wrap(candidate, font.clone(), color).size().x;
        if w <= max_w {
            lo = mid;
        } else {
            hi = mid - 1;
        }
    }
    let clipped: String = text.chars().take(lo).collect::<String>() + "\u{2026}";
    p.layout_no_wrap(clipped, font, color)
}

/// Shortens a long line to `max` characters, ending in an ellipsis.
pub fn elide(text: &str, max: usize) -> String {
    let count = text.chars().count();
    if count <= max {
        return text.to_string();
    }
    let cut: String = text.chars().take(max.saturating_sub(1)).collect();
    format!("{cut}\u{2026}")
}
