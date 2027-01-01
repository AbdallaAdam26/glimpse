use super::{Session, Workspace, run};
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
