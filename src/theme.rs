use eframe::egui::{self, Color32, FontFamily, FontId, TextStyle};

// Core surfaces. The original window is a very dark neutral: the content area
// sits at (9, 9, 10), with the sidebar a touch darker and the detail panel a
// touch lighter, so the three regions read as separate planes without the
// dividers shouting.
pub const BG: Color32 = Color32::from_rgb(9, 9, 10);
pub const BG_SIDEBAR: Color32 = Color32::from_rgb(11, 11, 13);
pub const BG_PANEL: Color32 = Color32::from_rgb(14, 14, 16);
pub const BG_HOVER: Color32 = Color32::from_rgb(21, 22, 26);
pub const BG_INPUT: Color32 = Color32::from_rgb(17, 18, 21);
pub const BG_SELECTED: Color32 = Color32::from_rgb(26, 27, 32);
pub const BORDER: Color32 = Color32::from_rgb(28, 29, 33);
pub const BORDER_SOFT: Color32 = Color32::from_rgb(22, 23, 26);

pub const TEXT: Color32 = Color32::from_rgb(247, 248, 248);
pub const TEXT_DIM: Color32 = Color32::from_rgb(138, 143, 152);
pub const TEXT_FAINT: Color32 = Color32::from_rgb(98, 102, 109);
pub const ACCENT: Color32 = Color32::from_rgb(94, 106, 210);
pub const ACCENT_HOVER: Color32 = Color32::from_rgb(110, 121, 220);

pub fn install(ctx: &egui::Context) {
    let mut fonts = egui::FontDefinitions::default();

    // Prefer a native Windows UI face when it is available, fall back to egui's
    // bundled fonts otherwise.
    for (name, path) in [
        ("ui", "C:/Windows/Fonts/segoeui.ttf"),
        ("ui-semibold", "C:/Windows/Fonts/seguisb.ttf"),
    ] {
        if let Ok(bytes) = std::fs::read(path) {
            fonts.font_data.insert(
                name.to_owned(),
                std::sync::Arc::new(egui::FontData::from_owned(bytes)),
            );
            fonts
                .families
                .entry(FontFamily::Proportional)
                .or_default()
                .insert(0, name.to_owned());
        }
    }

    ctx.set_fonts(fonts);

    // A compact scale: the list body is 13 px and metadata 12, and only the
    // page title and an issue's own title step above it. Nothing in the chrome
    // is large; that is what makes a dense tracker read as calm.
    let mut style = (*ctx.style()).clone();
    style.text_styles = [
        (TextStyle::Heading, FontId::new(15.0, FontFamily::Proportional)),
        (TextStyle::Body, FontId::new(13.0, FontFamily::Proportional)),
        (TextStyle::Button, FontId::new(12.5, FontFamily::Proportional)),
        (TextStyle::Small, FontId::new(11.5, FontFamily::Proportional)),
        (TextStyle::Monospace, FontId::new(11.5, FontFamily::Monospace)),
    ]
    .into();

    let v = &mut style.visuals;
    v.dark_mode = true;
    v.panel_fill = BG;
    v.window_fill = BG_PANEL;
    v.extreme_bg_color = BG_INPUT;
    v.faint_bg_color = BG_HOVER;
    v.override_text_color = Some(TEXT);
    v.window_stroke = egui::Stroke::new(1.0_f32, BORDER);
    v.window_corner_radius = egui::CornerRadius::same(10);
    v.selection.bg_fill = ACCENT.gamma_multiply(0.45);
    v.selection.stroke = egui::Stroke::new(1.0_f32, Color32::from_rgb(150, 160, 240));
    v.widgets.noninteractive.bg_stroke = egui::Stroke::new(1.0_f32, BORDER_SOFT);
    v.widgets.inactive.weak_bg_fill = BG_INPUT;
    v.widgets.inactive.bg_fill = BG_INPUT;
    v.widgets.inactive.bg_stroke = egui::Stroke::new(1.0_f32, BORDER);
    v.widgets.inactive.fg_stroke = egui::Stroke::new(1.0_f32, TEXT);
    v.widgets.hovered.weak_bg_fill = BG_HOVER;
    v.widgets.hovered.bg_fill = BG_HOVER;
    v.widgets.hovered.bg_stroke = egui::Stroke::new(1.0_f32, Color32::from_rgb(52, 54, 60));
    v.widgets.hovered.fg_stroke = egui::Stroke::new(1.0_f32, TEXT);
    v.widgets.active.weak_bg_fill = BG_HOVER;
    v.widgets.active.bg_fill = BG_HOVER;
    v.widgets.active.bg_stroke = egui::Stroke::new(1.0_f32, ACCENT);
    v.widgets.open.weak_bg_fill = BG_HOVER;
    v.widgets.open.bg_fill = BG_HOVER;

    style.spacing.item_spacing = egui::vec2(8.0, 6.0);
    style.spacing.button_padding = egui::vec2(8.0, 4.0);
    style.spacing.menu_margin = egui::Margin::same(6);
    style.spacing.scroll = egui::style::ScrollStyle::solid();

    ctx.set_style(style);
}
