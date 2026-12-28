use super::{PEEK_LIMIT, Peek, Workspace, denied};
use crate::files::Session;
use std::io;

const ATTACHMENT_LIMIT: u64 = 128 * 1024;

impl Workspace {
    pub(super) fn attachment(
        &self,
        id: &str,
        path: &str,
        relative: &str,
        session: &Session,
    ) -> io::Result<Peek> {
        self.read_sibling(id, path, relative, session, ATTACHMENT_LIMIT)
    }

    pub(super) fn reference(
        &self,
        id: &str,
        path: &str,
        relative: &str,
        session: &Session,
    ) -> io::Result<Peek> {
        self.read_sibling(id, path, relative, session, PEEK_LIMIT)
    }

    fn read_sibling(
        &self,
        id: &str,
        path: &str,
        relative: &str,
        session: &Session,
        limit: u64,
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
        Peek::read(relative, target, limit)
    }
}
