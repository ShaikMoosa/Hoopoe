use hoopoe::{app, theme};

use eframe::egui;

fn main() -> eframe::Result<()> {
    let mut shot_path: Option<std::path::PathBuf> = None;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--screenshot" => {
                shot_path = args.next().map(std::path::PathBuf::from);
            }
            other if other.starts_with("--screenshot=") => {
                shot_path = Some(std::path::PathBuf::from(
                    other.trim_start_matches("--screenshot="),
                ));
            }
            _ => {}
        }
    }

    let shooting = shot_path.is_some();

    let size = std::env::var("HOOPOE_SIZE")
        .ok()
        .and_then(|s| {
            let mut it = s.split('x');
            let w = it.next()?.trim().parse::<f32>().ok()?;
            let h = it.next()?.trim().parse::<f32>().ok()?;
            Some([w, h])
        })
        .unwrap_or([1920.0, 1009.0]);

    let mut viewport = egui::ViewportBuilder::default()
        .with_title("Hoopoe · Glyphs Handbook parity › Issues")
        .with_inner_size(size)
        .with_min_inner_size([900.0, 560.0])
        .with_app_id("hoopoe");

    if shooting {
        // Never take focus from the person, and on Windows sit behind whatever
        // is already on screen. A covered window still paints.
        viewport = viewport.with_active(false);
        #[cfg(target_os = "windows")]
        {
            viewport = viewport.with_window_level(egui::WindowLevel::AlwaysOnBottom);
        }
    }

    let options = eframe::NativeOptions {
        viewport,
        ..Default::default()
    };

    eframe::run_native(
        "Hoopoe",
        options,
        Box::new(move |cc| {
            theme::install(&cc.egui_ctx);
            Ok(Box::new(app::Hoopoe::new(shot_path, shooting)))
        }),
    )
}
