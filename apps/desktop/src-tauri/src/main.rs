#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod explain;
mod files;
mod new_file;
mod storage;
mod workspace;

use files::Session;
use std::sync::Mutex;

fn main() {
    tauri::Builder::default()
        .manage(Mutex::new(Session::default()))
        .manage(workspace::commands::WorkspaceState::default())
        .manage(explain::Ai::default())
        .invoke_handler(tauri::generate_handler![
            commands::open_file,
            commands::save_file,
            commands::switch_file,
            commands::close_file,
            files::disk::status::check_active_disk,
            files::disk::read_active_disk,
            files::disk::reload::reload_active_file,
            files::disk::save_copy,
            workspace::commands::open_workspace,
            workspace::commands::recent_workspaces,
            workspace::commands::open_recent_workspace,
            workspace::commands::list_workspace,
            workspace::commands::workspace_files,
            workspace::commands::search_workspace,
            workspace::commands::create_entry,
            workspace::commands::rename_entry,
            workspace::commands::trash_entry,
            workspace::commands::open_workspace_file,
            workspace::commands::peek_workspace_file,
            workspace::commands::active::resolve_workspace_imports,
            workspace::commands::active::verify_workspace_import,
            explain::ai_status,
            explain::ai_connect,
            explain::ai_disconnect,
            explain::ai_allow,
            explain::ai_cancel,
            explain::ai_explain
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Glimpse");
}
