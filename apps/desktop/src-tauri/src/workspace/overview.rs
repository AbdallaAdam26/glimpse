use super::{Peek, Root, denied, scan};
use std::io;

#[derive(serde::Serialize)]
pub struct Overview {
    paths: Vec<String>,
    readme: Option<Peek>,
    truncated: bool,
    skipped: usize,
}

pub(super) fn run(root: &Root, current: impl Fn() -> io::Result<()>) -> io::Result<Overview> {
    let mut scan = scan::candidates(root, &current)?;
    let name = ["README.md", "README.txt", "README"]
        .into_iter()
        .find(|name| scan.files.iter().any(|path| path == name));
    let readme = match name {
        Some(name) => {
            current()?;
            read_readme(root, name)
                .inspect_err(|_| scan.skipped += 1)
                .ok()
        }
        None => None,
    };
    root.verified_root()?;
    current()?;
    Ok(Overview {
        paths: scan.files,
        readme,
        truncated: scan.truncated,
        skipped: scan.skipped,
    })
}

fn read_readme(root: &Root, name: &str) -> io::Result<Peek> {
    let (_, identity) = root.verified_file(name)?;
    let text = glimpse_core::read_text(identity.as_file(), 64 * 1024)?;
    if root.verified_file(name)?.1 != identity {
        return Err(denied());
    }
    Ok(Peek {
        relative_path: name.into(),
        text,
    })
}
