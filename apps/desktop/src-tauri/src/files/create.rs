use super::{Document, Session, disk};
use crate::new_file;
use same_file::Handle;
use std::{
    fs::File,
    io::{self, Error},
    path::PathBuf,
    sync::Mutex,
};
use tauri::{AppHandle, Manager};

fn activate(session: &mut Session, path: String, file: File) -> io::Result<Document> {
    let identity = Handle::from_file(file)?;
    if !disk::current(path.as_ref()).is_ok_and(|current| current == identity)
        || identity.as_file().metadata()?.len() != 0
    {
        return Err(Error::other(
            "The new file changed before it could be opened.",
        ));
    }
    let document = Document {
        path,
        text: String::new(),
    };
    Ok(session.activate(document, identity, None))
}

fn create(
    state: &Mutex<Session>,
    choose: impl FnOnce() -> Option<PathBuf>,
) -> io::Result<Option<Document>> {
    let generation = Session::writable_session(state)?.generation;
    let Some(destination) = choose() else {
        return Ok(None);
    };
    let mut session = Session::writable_session(state)?;
    if generation != session.generation {
        return Err(Error::other("The active document changed. Try again."));
    }
    let (path, file) = new_file::empty(&destination)?;
    activate(&mut session, path, file).map(Some)
}

#[tauri::command]
pub async fn create_file(app: AppHandle) -> Result<Option<Document>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        create(&app.state::<Mutex<Session>>(), || {
            rfd::FileDialog::new().set_title("New File").save_file()
        })
        .map_err(|err| err.to_string())
    })
    .await
    .map_err(|_| "Could not create a file.")?
}

#[cfg(test)]
mod tests;
