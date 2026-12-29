mod package;

use super::{Peek, Root, denied, scan};
use std::io;

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    paths: Vec<String>,
    readme: Option<Peek>,
    #[serde(skip_serializing_if = "Option::is_none")]
    package_main: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    package_module: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    package_export: Option<String>,
    truncated: bool,
    skipped: usize,
}

pub(super) fn run(root: &Root, current: impl Fn() -> io::Result<()>) -> io::Result<Overview> {
    let scan = scan::candidates(root, &current)?;
    from_scan(root, scan, current)
}

pub(super) fn from_scan(
    root: &Root,
    mut scan: scan::Files,
    current: impl Fn() -> io::Result<()>,
) -> io::Result<Overview> {
    let scanned = |name: &str| scan.files.iter().any(|path| path == name);
    let mut read = |name: &str| -> io::Result<Option<String>> {
        current()?;
        Ok(read_verified(root, name)
            .inspect_err(|_| scan.skipped += 1)
            .ok())
    };
    let readme = match ["README.md", "README.txt", "README"]
        .into_iter()
        .find(|name| scanned(name))
    {
        Some(name) => read(name)?.map(|text| Peek {
            relative_path: name.into(),
            text,
        }),
        None => None,
    };
    let package = if scanned("package.json") {
        read("package.json")?
            .map(|text| {
                package::hints(&text, |path| {
                    scanned(path) && root.verified_file(path).is_ok()
                })
            })
            .unwrap_or_default()
    } else {
        package::Hints::default()
    };
    root.verified_root()?;
    current()?;
    Ok(Overview {
        paths: scan.files,
        readme,
        package_main: package.main,
        package_module: package.module,
        package_export: package.export,
        truncated: scan.truncated,
        skipped: scan.skipped,
    })
}

fn read_verified(root: &Root, name: &str) -> io::Result<String> {
    let (_, identity) = root.verified_file(name)?;
    let text = glimpse_core::read_text(identity.as_file(), 64 * 1024)?;
    if root.verified_file(name)?.1 != identity {
        return Err(denied());
    }
    Ok(text)
}
