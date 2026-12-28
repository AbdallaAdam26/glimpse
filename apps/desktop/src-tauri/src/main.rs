#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod files;
mod history;

use files::Session;
use std::sync::Mutex;

fn main() {
    tauri::Builder::default()
        .manage(Mutex::new(Session::default()))
        .invoke_handler(tauri::generate_handler![
            commands::open_file,
            commands::save_file,
            commands::list_history,
            commands::read_history,
            commands::clear_history
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Glimpse");
}
