#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod drafts;
mod explain;
mod files;
mod new_file;
mod storage;
mod tools;
mod workspace;

use files::Session;
use std::sync::Mutex;

fn main() {
    tauri::Builder::default()
        .manage(Mutex::new(Session::default()))
        .manage(workspace::commands::WorkspaceState::default())
        .manage(explain::Ai::default())
        .manage(tools::servers::Servers::default())
        .manage(tools::terminal::Terminals::default())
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
            workspace::commands::find_everywhere,
            workspace::commands::rewrite_files,
            drafts::keep_draft,
            drafts::drop_drafts,
            drafts::waiting_drafts,
            tools::tools_allowed,
            tools::allow_tools,
            tools::format::format_text,
            tools::servers::language_tools,
            tools::servers::start_language,
            tools::servers::send_language,
            tools::servers::stop_language,
            tools::terminal::open_terminal,
            tools::terminal::write_terminal,
            tools::terminal::drawn_terminal,
            tools::terminal::resize_terminal,
            tools::terminal::close_terminal,
            tools::git::git_status,
            tools::git::git_original,
            tools::git::git_commit,
            tools::git::git_restore,
            tools::git::git_branches,
            tools::git::git_switch,
            tools::git::git_authors,
            tools::git::git_sync,
            tools::git::git_start,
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
        .build(tauri::generate_context!())
        .expect("failed to run Glimpse")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                tools::stop_all(app);
            }
        });
}
