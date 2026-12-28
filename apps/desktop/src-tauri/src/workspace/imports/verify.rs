use super::{PEEK_LIMIT, Session, Workspace, denied, python, resolve, rust, supported};
use same_file::Handle;
use std::{io, path::PathBuf};

impl Workspace {
    pub(in crate::workspace) fn verify_import(
        &self,
        id: &str,
        path: &str,
        importer: &str,
        specifier: &str,
        session: &Session,
    ) -> bool {
        self.verified_caller(id, path, importer, specifier, session)
            .is_ok()
    }

    pub(crate) fn verified_caller(
        &self,
        id: &str,
        path: &str,
        importer: &str,
        specifier: &str,
        session: &Session,
    ) -> io::Result<(PathBuf, Handle)> {
        let root = self.current(id)?;
        let (target, active) = root.verified_active(path, session)?;
        let (caller_path, caller) = root.verified_file(importer)?;
        if caller == active || caller.as_file().metadata()?.len() > PEEK_LIMIT {
            return Err(denied());
        }
        if supported(&target) && supported(importer) {
            if resolve(root, importer, specifier)? != target {
                return Err(denied());
            }
        } else {
            if importer.rsplit_once('/').map(|(dir, _)| dir)
                != target.rsplit_once('/').map(|(dir, _)| dir)
            {
                return Err(denied());
            }
            let sibling = if target.ends_with(".rs") && rust::importer(importer) {
                if active.as_file().metadata()?.len() > PEEK_LIMIT {
                    return Err(denied());
                }
                rust::sibling
            } else if target.ends_with(".py") && importer.ends_with(".py") {
                python::sibling
            } else {
                return Err(denied());
            };
            let (relative, resolved) = sibling(root, importer, &caller, specifier)?;
            if relative != target || resolved != active {
                return Err(denied());
            }
        }
        Ok((caller_path, caller))
    }
}
