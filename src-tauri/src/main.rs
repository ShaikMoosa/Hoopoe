#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;

use commands::{AppState, Command, Snapshot};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

#[tauri::command]
fn snapshot(state: tauri::State<AppState>) -> Snapshot {
    state.snapshot()
}

#[tauri::command]
fn mutate(state: tauri::State<AppState>, command: Command) -> Result<Snapshot, String> {
    state.mutate(command)
}

/// The window's own title bar, which the web view cannot set by itself.
#[tauri::command]
fn set_title(window: tauri::WebviewWindow, title: String) {
    let _ = window.set_title(&title);
}

/// True when the window is opened to be photographed. A picture run shows the
/// sample workspace and writes nothing, so taking a picture cannot change the
/// person's own issues.
fn picture_run() -> bool {
    let flag = std::env::args().any(|a| a == "--screenshot" || a == "--picture");
    let env = std::env::var("HOOPOE_PICTURE").is_ok_and(|v| !v.is_empty() && v != "0");
    flag || env
}

/// The size the window opens at, so a picture run can ask for the size of the
/// screen it is being compared with.
fn window_size() -> (f64, f64) {
    let raw = std::env::var("HOOPOE_SIZE").unwrap_or_default();
    let mut parts = raw.split('x');
    let w = parts.next().and_then(|v| v.trim().parse::<f64>().ok());
    let h = parts.next().and_then(|v| v.trim().parse::<f64>().ok());
    match (w, h) {
        (Some(w), Some(h)) if w > 0.0 && h > 0.0 => (w, h),
        _ => (1920.0, 1009.0),
    }
}

fn main() {
    // The app is also the MCP server: a client starts `hoopoe.exe --mcp` and
    // talks to the workspace over stdin and stdout. No window is opened and
    // nothing else starts, so the two modes never share a process.
    if std::env::args().any(|a| a == "--mcp") {
        if let Err(e) = hoopoe_mcp::run_stdio() {
            eprintln!("hoopoe --mcp: {e}");
            std::process::exit(1);
        }
        return;
    }

    let (width, height) = window_size();

    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![snapshot, mutate, set_title])
        .setup(move |app| {
            // The launcher may start us without the user's environment, so
            // take the local-data folder from the platform instead.
            if let Some(base) = app
                .path()
                .app_local_data_dir()
                .ok()
                .and_then(|p| p.parent().map(|p| p.to_path_buf()))
            {
                hoopoe_core::model::set_workspace_base(base);
            }
            app.manage(if picture_run() {
                AppState::picture()
            } else {
                AppState::open()
            });
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Hoopoe")
                .inner_size(width, height)
                .min_inner_size(900.0, 560.0)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Hoopoe could not start");
}

/// Kept so the window can be found by the app handle in future commands.
#[allow(dead_code)]
fn window(app: &tauri::AppHandle) -> Option<tauri::WebviewWindow> {
    app.get_webview_window("main")
}
