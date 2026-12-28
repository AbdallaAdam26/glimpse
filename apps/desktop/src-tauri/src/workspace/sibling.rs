use super::{PEEK_LIMIT, Peek, Workspace, denied};
use crate::files::Session;
use glimpse_core::read_text;
use std::{fs::File, io};

const ATTACHMENT_LIMIT: u64 = 128 * 1024;

impl Workspace {
    pub(super) fn attachment(
        &self,
        id: &str,
        path: &str,
        relative: &str,
        session: &Session,
    ) -> io::Result<Peek> {
        self.read_sibling(id, path, relative, session, ATTACHMENT_LIMIT, read_text)
    }

    pub(super) fn reference(
        &self,
        id: &str,
        path: &str,
        relative: &str,
        session: &Session,
    ) -> io::Result<Peek> {
        self.read_sibling(id, path, relative, session, PEEK_LIMIT, read_text)
    }

    pub(super) fn read_sibling(
        &self,
        id: &str,
        path: &str,
        relative: &str,
        session: &Session,
        limit: u64,
        read: impl FnOnce(&File, u64) -> io::Result<String>,
    ) -> io::Result<Peek> {
        let root = self.current(id)?;
        let (source, active) = root.verified_active(path, session)?;
        if relative == source {
            return Err(denied());
        }
        let (_, target) = root.verified_file(relative)?;
        if target == active {
            return Err(denied());
        }
        let text = read(target.as_file(), limit)?;
        let (_, current_active) = root.verified_active(path, session)?;
        let (_, current_target) = root.verified_file(relative)?;
        if current_active != active || current_target != target {
            return Err(denied());
        }
        Ok(Peek {
            relative_path: relative.to_owned(),
            text,
        })
    }
}
