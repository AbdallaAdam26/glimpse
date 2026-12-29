use super::{Peek, Session, Workspace, run};
use crate::workspace::{imports::ImportPeek, preflight::Preflight};
use std::{io, sync::Mutex};
use tauri::{AppHandle, Manager};

async fn with_workspace_session<T: Send + 'static>(
    app: AppHandle,
    action: impl FnOnce(&Workspace, &Session) -> io::Result<T> + Send + 'static,
) -> Result<T, String> {
    run(app, move |workspace, app| {
        let state = app.state::<Mutex<Session>>();
        let session = state
            .try_lock()
            .map_err(|_| io::Error::other("File operation in progress."))?;
        let workspace = workspace.read()?;
        action(&workspace, &session)
    })
    .await
}

#[tauri::command]
pub async fn explanation_preflight(
    app: AppHandle,
    id: String,
    path: String,
    relative_path: String,
) -> Result<Preflight, String> {
    with_workspace_session(app, move |workspace, session| {
        workspace.explanation_preflight(&id, &path, &relative_path, session)
    })
    .await
}

#[tauri::command]
pub async fn read_context_attachment(
    app: AppHandle,
    id: String,
    path: String,
    relative_path: String,
) -> Result<Peek, String> {
    with_workspace_session(app, move |workspace, session| {
        workspace.attachment(&id, &path, &relative_path, session)
    })
    .await
}

#[tauri::command]
pub async fn read_import_attachment(
    app: AppHandle,
    id: String,
    path: String,
    specifier: String,
) -> Result<Peek, String> {
    with_workspace_session(app, move |workspace, session| {
        workspace.import_attachment(&id, &path, &specifier, session)
    })
    .await
}

#[tauri::command]
pub async fn read_workspace_reference(
    app: AppHandle,
    id: String,
    path: String,
    relative_path: String,
) -> Result<Peek, String> {
    with_workspace_session(app, move |workspace, session| {
        workspace.reference(&id, &path, &relative_path, session)
    })
    .await
}

#[tauri::command]
pub async fn peek_workspace_import(
    app: AppHandle,
    id: String,
    from_path: String,
    specifier: String,
    reexport: Option<String>,
) -> Result<ImportPeek, String> {
    with_workspace_session(app, move |workspace, session| match reexport {
        Some(name) => workspace.peek_import_target(&id, &from_path, &specifier, &name, session),
        None => workspace
            .peek_import(&id, &from_path, &specifier, session)
            .map(ImportPeek::from),
    })
    .await
}

#[tauri::command]
pub async fn resolve_workspace_imports(
    app: AppHandle,
    id: String,
    from_path: String,
    specifiers: Vec<String>,
) -> Result<Vec<Option<String>>, String> {
    with_workspace_session(app, move |workspace, session| {
        workspace.resolve_imports(&id, &from_path, &specifiers, session)
    })
    .await
}

#[tauri::command]
pub async fn verify_workspace_import(
    app: AppHandle,
    id: String,
    path: String,
    relative_path: String,
    specifier: String,
) -> Result<bool, String> {
    with_workspace_session(app, move |workspace, session| {
        Ok(workspace.verify_import(&id, &path, &relative_path, &specifier, session))
    })
    .await
}
