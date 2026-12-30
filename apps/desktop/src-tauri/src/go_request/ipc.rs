use super::{
    Connection, Session, WorkspaceState,
    account::{Account, Result},
    approval::Approval,
    connection::Status,
};
use serde::Deserialize;
use std::{
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{
    AppHandle, Manager, State,
    ipc::{InvokeBody, Request},
};
use zeroize::Zeroizing;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Connect {
    attempt_id: String,
    key: String,
    billing_acknowledged: bool,
}

impl Connect {
    pub(crate) fn begin(
        self,
        connection: &Connection,
    ) -> Result<(super::connection::Job, Zeroizing<String>)> {
        let key = Zeroizing::new(self.key);
        if !self.billing_acknowledged {
            return Err("approval_required");
        }
        Ok((connection.begin(&self.attempt_id, None)?, key))
    }
}

fn decode<T: serde::de::DeserializeOwned>(request: Request<'_>) -> Result<T> {
    let InvokeBody::Json(value) = request.body() else {
        return Err("invalid_selection");
    };
    T::deserialize(value).map_err(|_| "invalid_selection")
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

#[derive(Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
enum Begin {
    Connect {},
    Explain {
        session_id: String,
        request_id: String,
    },
}

#[tauri::command]
pub(crate) fn go_begin(connection: State<'_, Connection>, request: Request<'_>) -> Result<String> {
    match decode(request)? {
        Begin::Connect {} => connection.reserve(None),
        Begin::Explain {
            session_id,
            request_id,
        } => connection.reserve(Some((&session_id, &request_id))),
    }
}

#[tauri::command]
pub(crate) fn go_status(connection: State<'_, Connection>) -> Result<Status> {
    connection.status()
}

#[tauri::command]
pub(crate) fn go_disconnect(connection: State<'_, Connection>, attempt_id: Option<String>) {
    connection.disconnect(attempt_id.as_deref());
}

#[tauri::command]
pub(crate) fn go_cancel(connection: State<'_, Connection>, request_id: String) {
    connection.cancel(&request_id);
}

#[tauri::command]
pub(crate) async fn go_connect(
    connection: State<'_, Connection>,
    request: Request<'_>,
) -> Result<Status> {
    let input: Connect = decode(request).map_err(|_| "invalid_key")?;
    let (job, key) = input.begin(&connection)?;
    tauri::async_runtime::spawn_blocking(move || job.connect(key, Account::fetch))
        .await
        .map_err(|_| "unavailable")?
}

#[tauri::command]
pub(crate) async fn go_connect_cli(
    connection: State<'_, Connection>,
    request: Request<'_>,
) -> Result<Status> {
    let input: super::cli::ConnectCli = decode(request)?;
    let job = input.begin(&connection)?;
    tauri::async_runtime::spawn_blocking(move || super::cli::connect(job, super::cli::discover))
        .await
        .map_err(|_| "unavailable")?
}

#[tauri::command]
pub(crate) async fn go_explain(app: AppHandle, request: Request<'_>) -> Result<String> {
    let input: Approval = decode(request)?;
    let job = input.begin(&app.state::<Connection>())?;
    tauri::async_runtime::spawn_blocking(move || {
        input.run(
            &job,
            &app.state::<WorkspaceState>(),
            &app.state::<Mutex<Session>>(),
            now,
            Account::fetch,
            |dispatch, cancelled, client| dispatch.send(client, cancelled),
        )
    })
    .await
    .map_err(|_| "unavailable")?
}

#[test]
fn go_begin_accepts_only_local_reservation_fields() {
    use serde_json::{from_value, json};
    assert!(matches!(
        from_value::<Begin>(json!({"kind":"connect"})),
        Ok(Begin::Connect {})
    ));
    assert!(
        matches!(from_value::<Begin>(json!({"kind":"explain","sessionId":"session","requestId":"1-2-3-4"})),Ok(Begin::Explain {session_id, request_id}) if session_id == "session" && request_id == "1-2-3-4")
    );
    for invalid in [
        json!({"kind":"connect","key":"fixture"}),
        json!({"kind":"explain","sessionId":"session"}),
        json!({"kind":"explain","sessionId":"session","requestId":"1-2-3-4","source":"fixture"}),
    ] {
        assert!(from_value::<Begin>(invalid).is_err());
    }
}
