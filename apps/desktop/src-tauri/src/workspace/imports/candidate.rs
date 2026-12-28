use super::{denied, policy, rust, supported};
use std::io;

fn split(path: &str) -> (&str, &str) {
    path.rsplit_once('/').unwrap_or(("", path))
}

pub(super) fn script(path: &str) -> bool {
    if !supported(path) {
        return false;
    }
    let name = split(path).1.to_ascii_lowercase();
    ![".d.ts", ".d.cts", ".d.mts"]
        .iter()
        .any(|suffix| name.ends_with(suffix))
}

enum Candidates<'a> {
    All,
    Script,
    Python(&'a str),
    Rust(&'a str),
    None,
}

pub(in crate::workspace) fn caller_filter(
    target: Option<&str>,
) -> io::Result<impl Fn(&str) -> bool + '_> {
    let candidates = if let Some(path) = target {
        policy::validate(path)?;
        let (dir, name) = split(path);
        if supported(name) {
            Candidates::Script
        } else if name.ends_with(".py") {
            Candidates::Python(dir)
        } else if let Some(module) = name.strip_suffix(".rs") {
            if module.len() <= 100 && rust::module_name(module) {
                Candidates::Rust(dir)
            } else {
                Candidates::None
            }
        } else {
            return Err(denied());
        }
    } else {
        Candidates::All
    };
    Ok(move |path: &str| {
        if Some(path) == target {
            return false;
        }
        match candidates {
            Candidates::All => true,
            Candidates::Script => script(path),
            Candidates::Python(dir) => path.ends_with(".py") && split(path).0 == dir,
            Candidates::Rust(dir) => rust::importer(path) && split(path).0 == dir,
            Candidates::None => false,
        }
    })
}
