#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod checkpoint;
mod commands;
mod files;
mod git_review;
pub mod go_request;
mod history;
mod new_file;
mod notes;
mod settings;
mod storage;
mod workspace;

use files::Session;
use std::sync::Mutex;

fn main() {
    tauri::Builder::default()
        .manage(Mutex::new(Session::default()))
        .manage(workspace::commands::WorkspaceState::default())
        .manage(go_request::Connection::default())
        .invoke_handler(tauri::generate_handler![
            go_request::ipc::go_begin,
            go_request::ipc::go_status,
            go_request::ipc::go_connect,
            go_request::ipc::go_connect_cli,
            go_request::ipc::go_disconnect,
            go_request::ipc::go_cancel,
            go_request::ipc::go_explain,
            commands::open_file,
            files::create::create_file,
            commands::save_file,
            commands::get_source_read_only,
            commands::set_source_read_only,
            files::disk::status::check_active_disk,
            files::disk::read_active_disk,
            files::disk::reload::reload_active_file,
            files::disk::save_copy,
            git_review::compare_active_git,
            commands::list_history,
            commands::read_history,
            commands::clear_history,
            history::local::list_local_revisions,
            history::local::save_local_revision,
            history::local::read_local_revision,
            history::local::delete_local_revision,
            checkpoint::load_checkpoint,
            checkpoint::save_checkpoint,
            checkpoint::clear_checkpoint,
            checkpoint::recovery::load_recovery,
            checkpoint::recovery::save_recovery,
            checkpoint::recovery::clear_recovery,
            notes::load_notes,
            notes::save_notes,
            notes::export_notes,
            commands::load_reader_settings,
            commands::save_reader_settings,
            commands::load_reader_profiles,
            commands::save_reader_profiles,
            settings::profiles::portable::import_reader_profile,
            settings::profiles::portable::export_reader_profile,
            commands::load_appearance,
            commands::save_appearance,
            settings::appearance::portable::import_appearance,
            settings::appearance::vscode::import_vscode_theme,
            settings::appearance::portable::export_appearance,
            workspace::commands::open_workspace,
            workspace::commands::list_workspace,
            workspace::commands::workspace_overview,
            workspace::commands::load_workspace_level,
            workspace::commands::save_workspace_level,
            workspace::commands::load_workspace_pins,
            workspace::commands::save_workspace_pins,
            workspace::commands::workspace_files,
            workspace::commands::search_workspace,
            workspace::commands::workspace_symbol_candidates,
            workspace::commands::open_workspace_file,
            files::disk::caller::open_workspace_caller,
            workspace::commands::peek_workspace_file,
            workspace::commands::active::explanation_preflight,
            workspace::commands::active::read_context_attachment,
            workspace::commands::active::read_import_attachment,
            workspace::commands::active::read_workspace_reference,
            workspace::commands::active::peek_workspace_import,
            workspace::commands::active::resolve_workspace_imports,
            workspace::commands::active::verify_workspace_import
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Glimpse");
}
