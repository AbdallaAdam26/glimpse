use super::{STALE, current, read_snapshot};
use crate::{
    commands::with_session,
    files::{Document, Session},
    workspace::{Workspace, commands::WorkspaceState},
};
use glimpse_core::{SOURCE_LIMIT, check_text};
use std::io::{self, Error};
use tauri::{AppHandle, Manager};

impl Session {
    pub(crate) fn reload(
        &mut self,
        workspace: &Workspace,
        path: &str,
        original: &str,
        reviewed: &str,
        workspace_id: Option<&str>,
        relative_path: Option<&str>,
    ) -> io::Result<Document> {
        let scope = match (workspace_id, relative_path) {
            (None, None) => None,
            (Some(id), Some(relative)) => Some((id, relative)),
            _ => return Err(Error::other(STALE)),
        };
        let active = self.active.as_ref().ok_or_else(|| Error::other(STALE))?;
        let opened = active
            .workspace
            .as_ref()
            .map(|(id, relative)| (id.as_str(), relative.as_str()));
        if active.document.path != path || active.document.text != original || opened != scope {
            return Err(Error::other(STALE));
        }
        check_text(reviewed, SOURCE_LIMIT)?;
        let resolve = || {
            let Some((id, relative)) = scope else {
                return current(path.as_ref());
            };
            let (resolved, identity) = workspace.verified_file(id, relative)?;
            if resolved.to_str() != Some(path) {
                return Err(Error::other(STALE));
            }
            Ok(identity)
        };
        let (identity, text) = read_snapshot(resolve()?, SOURCE_LIMIT, resolve)?;
        if text != reviewed {
            return Err(Error::other(
                "File changed since review. Compare with disk again.",
            ));
        }
        Ok(self.activate(
            Document {
                path: path.into(),
                text,
            },
            identity,
            scope,
        ))
    }
}

#[tauri::command]
pub async fn reload_active_file(
    app: AppHandle,
    path: String,
    original: String,
    reviewed: String,
    workspace_id: Option<String>,
    relative_path: Option<String>,
) -> Result<Document, String> {
    with_session(app.clone(), move |session| {
        let state = app.state::<WorkspaceState>();
        let workspace = state.read()?;
        session.reload(
            &workspace,
            &path,
            &original,
            &reviewed,
            workspace_id.as_deref(),
            relative_path.as_deref(),
        )
    })
    .await
}
