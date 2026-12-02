use serde::{Deserialize, Serialize};
use std::fs;
use tauri::{AppHandle, Manager};

#[derive(Serialize, Deserialize)]
struct WindowState {
  width: u32,
  height: u32,
  x: i32,
  y: i32,
  maximized: bool,
}

fn state_path(app: &AppHandle) -> Option<std::path::PathBuf> {
  app
    .path()
    .app_data_dir()
    .ok()
    .map(|dir| dir.join("window-state.json"))
}

fn save_window_state(app: &AppHandle) {
  let Some(path) = state_path(app) else { return };
  let Some(win) = app.get_webview_window("main") else { return };
  let (Ok(size), Ok(pos), Ok(maximized)) = (
    win.outer_size(),
    win.outer_position(),
    win.is_maximized(),
  ) else {
    return;
  };

  let state = WindowState {
    width: size.width,
    height: size.height,
    x: pos.x,
    y: pos.y,
    maximized,
  };

  let Ok(json) = serde_json::to_string_pretty(&state) else {
    return;
  };
  if let Some(parent) = path.parent() {
    let _ = fs::create_dir_all(parent);
  }
  let _ = fs::write(&path, json);
}

fn restore_window_state(app: &AppHandle) {
  let Some(path) = state_path(app) else { return };
  let Ok(json) = fs::read_to_string(&path) else {
    return;
  };
  let Ok(state) = serde_json::from_str::<WindowState>(&json) else {
    return;
  };
  let Some(win) = app.get_webview_window("main") else {
    return;
  };

  // تجاهل قيم غير معقولة (ملف تالف/قديم) بدل كسر الإقلاع أو فتح نافذة خارجة الشاشة
  let width = state.width.max(400);
  let height = state.height.max(300);
  let _ = win.set_size(tauri::PhysicalSize::new(width, height));

  // إبقاء النافذة جزئياً على الشاشة حتى لو تغيّر ترتيب الشاشات بين الجلسات
  if let Ok(Some(monitor)) = win.current_monitor() {
    let size = monitor.size();
    let max_x = (size.width as i64) - 100;
    let max_y = (size.height as i64) - 100;
    let x = (state.x as i64).clamp(0, max_x.max(0));
    let y = (state.y as i64).clamp(0, max_y.max(0));
    let _ = win.set_position(tauri::PhysicalPosition::new(x as i32, y as i32));
  }
  if state.maximized {
    let _ = win.maximize();
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_sql::Builder::default().build())
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      restore_window_state(app.handle());
      Ok(())
    })
    .on_window_event(|window, event| {
      if let tauri::WindowEvent::CloseRequested { .. } = event {
        save_window_state(window.app_handle());
      }
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
