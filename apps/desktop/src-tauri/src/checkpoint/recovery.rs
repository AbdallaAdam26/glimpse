use super::{AppHandle, Kind, Request, Snapshot, run};

#[tauri::command]
pub async fn load_recovery(app: AppHandle, path: String) -> Result<Snapshot, String> {
    run(Kind::Recovery, app, path, Request::Load).await
}

#[tauri::command]
pub async fn save_recovery(
    app: AppHandle,
    path: String,
    revision: String,
    text: String,
) -> Result<Snapshot, String> {
    run(Kind::Recovery, app, path, Request::Save { revision, text }).await
}

#[tauri::command]
pub async fn clear_recovery(
    app: AppHandle,
    path: String,
    revision: String,
) -> Result<Snapshot, String> {
    run(Kind::Recovery, app, path, Request::Clear { revision }).await
}
