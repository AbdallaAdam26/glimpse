use super::scope::{Entry, inspect};
use ignore::gitignore::{Gitignore, GitignoreBuilder};
use std::{fs::File, io, path::PathBuf};

#[derive(Default)]
pub(super) struct Rules {
    prefix: PathBuf,
    exclusions: Option<Gitignore>,
    layers: Vec<Gitignore>,
    bytes: usize,
    lines: usize,
}

fn invalid() -> io::Error {
    io::Error::other("Unsafe or invalid ignore rules")
}

fn read_rules(dir: &File, name: &str, limit: u64) -> io::Result<Option<String>> {
    let entry = match inspect(dir, name) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Ok(entry) if !entry.folder => entry,
        _ => return Err(invalid()),
    };
    glimpse_core::read_text(&entry.open(dir)?, limit).map(Some)
}

fn exclusions(dir: &File) -> io::Result<Option<Gitignore>> {
    let Some(text) = read_rules(dir, ".glimpseignore", 65536)? else {
        return Ok(None);
    };
    let mut builder = GitignoreBuilder::new(".");
    builder
        .allow_unclosed_class(false)
        .case_insensitive(cfg!(target_os = "macos"))
        .map_err(|_| invalid())?;
    for (i, line) in text.trim_start_matches('\u{feff}').lines().enumerate() {
        if i >= 1024 || line.len() > 4096 || line.starts_with('!') || line.contains('\r') {
            return Err(invalid());
        }
        builder.add_line(None, line).map_err(|_| invalid())?;
    }
    builder.build().map(Some).map_err(|_| invalid())
}

impl Rules {
    pub fn descend(&mut self, name: &str, dir: &File) -> io::Result<()> {
        self.prefix.push(name);
        self.load(dir)
    }

    pub fn load(&mut self, dir: &File) -> io::Result<()> {
        if self.prefix.as_os_str().is_empty() {
            self.exclusions = exclusions(dir).map_err(|_| {
                io::Error::other("Cannot safely apply root .glimpseignore exclusions.")
            })?;
        }
        let mut builder = GitignoreBuilder::new(&self.prefix);
        let mut found = false;
        for name in [".gitignore", ".ignore"] {
            let Some(text) = read_rules(dir, name, 65536 - self.bytes as u64)? else {
                continue;
            };
            self.bytes += text.len();
            for line in text.trim_start_matches('\u{feff}').lines() {
                self.lines += 1;
                if self.lines > 1024 || line.len() > 4096 {
                    return Err(invalid());
                }
                builder.add_line(None, line).map_err(|_| invalid())?;
            }
            found = true;
        }
        if found {
            self.layers.push(builder.build().map_err(|_| invalid())?);
        }
        Ok(())
    }

    pub fn allows(&self, entry: &Entry) -> bool {
        if entry.name.starts_with('.')
            || entry.folder
                && matches!(
                    entry.name.to_ascii_lowercase().as_str(),
                    "node_modules"
                        | "vendor"
                        | "target"
                        | "dist"
                        | "build"
                        | "out"
                        | "coverage"
                        | "__pycache__"
                        | "venv"
                        | "deriveddata"
                        | "pods"
                        | "bower_components"
                        | "cache"
                        | "tmp"
                )
        {
            return false;
        }
        let path = self.prefix.join(&entry.name);
        if self
            .exclusions
            .as_ref()
            .is_some_and(|rules| rules.matched(&path, entry.folder).is_ignore())
        {
            return false;
        }
        for layer in self.layers.iter().rev() {
            let result = layer.matched(&path, entry.folder);
            if !result.is_none() {
                return result.is_whitelist();
            }
        }
        true
    }
}
