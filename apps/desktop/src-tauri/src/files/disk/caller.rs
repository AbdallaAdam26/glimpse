use super::{Session, read_snapshot, with_session};
use crate::{
    files::Document,
    workspace::{PEEK_LIMIT, Workspace, commands::WorkspaceState},
};
use glimpse_core::check_text;
use std::io::{self, Error};
use tauri::{AppHandle, Manager};

impl Session {
    pub(crate) fn open_caller(
        &mut self,
        workspace: &Workspace,
        id: &str,
        path: &str,
        relative: &str,
        specifier: &str,
        reviewed: &str,
    ) -> io::Result<Document> {
        check_text(reviewed, PEEK_LIMIT)?;
        let resolve = || workspace.verified_caller(id, path, relative, specifier, self);
        let (caller, identity) = resolve()?;
        let (identity, text) =
            read_snapshot(identity, PEEK_LIMIT, || resolve().map(|(_, file)| file))?;
        if text != reviewed {
            return Err(Error::other(
                "Caller changed since review. Check Context again.",
            ));
        }
        let path = caller
            .into_os_string()
            .into_string()
            .map_err(|_| Error::other("Path is not UTF-8."))?;
        Ok(self.activate(Document { path, text }, identity, Some((id, relative))))
    }
}

#[tauri::command]
pub async fn open_workspace_caller(
    app: AppHandle,
    id: String,
    path: String,
    relative_path: String,
    specifier: String,
    reviewed: String,
) -> Result<Document, String> {
    with_session(app.clone(), move |session| {
        let state = app.state::<WorkspaceState>();
        let workspace = state.read()?;
        session.open_caller(
            &workspace,
            &id,
            &path,
            &relative_path,
            &specifier,
            &reviewed,
        )
    })
    .await
}
