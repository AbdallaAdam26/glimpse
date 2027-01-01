//! Formatters that read a file and print a tidier one. The file on disk is never touched.

use super::{blocking, languages, process, trusted};
use std::{io::Error, path::Path, time::Duration};
use tauri::AppHandle;

const LIMIT: u64 = 4 * 1024 * 1024;

/// Which program tidies a file, with `{}` standing for its path.
#[rustfmt::skip]
const FORMATTERS: &[(&[&str], &str, &[&str])] = &[
    (&["js", "jsx", "mjs", "cjs", "ts", "tsx", "mts", "cts", "css", "scss", "less", "html", "json", "jsonc", "md", "mdx", "yaml", "yml", "vue", "svelte", "graphql"],
        "prettier", &["--stdin-filepath", "{}"]),
    (&["py", "pyi"], "ruff", &["format", "--stdin-filename", "{}", "-"]),
    (&["py", "pyi"], "black", &["--quiet", "--stdin-filename", "{}", "-"]),
    (&["rs"], "rustfmt", &["--edition", "2024", "--emit", "stdout"]),
    (&["go"], "gofmt", &[]),
    (&["c", "h", "cc", "cpp", "cxx", "hh", "hpp", "hxx", "m", "mm"], "clang-format", &["--assume-filename", "{}"]),
    (&["sh", "bash"], "shfmt", &["-filename", "{}"]),
    (&["zig"], "zig", &["fmt", "--stdin"]),
    (&["lua"], "stylua", &["--stdin-filepath", "{}", "-"]),
    (&["tf"], "terraform", &["fmt", "-"]),
    (&["ex", "exs"], "mix", &["format", "-"]),
    (&["nix"], "nixfmt", &[]),
    (&["toml"], "taplo", &["format", "-"]),
];

fn format(root: &Path, relative: &str, text: &str) -> std::io::Result<Option<String>> {
    let file = root.join(relative);
    let folder = file.parent().unwrap_or(root);
    let own = languages::own_programs(root, folder);
    let ending = relative
        .rsplit('.')
        .next()
        .unwrap_or_default()
        .to_lowercase();
    for (endings, name, args) in FORMATTERS {
        if !endings.contains(&ending.as_str()) {
            continue;
        }
        let Some(program) = process::find(name, &own) else {
            continue;
        };
        let mut command = process::command(&program, folder);
        for arg in *args {
            if *arg == "{}" {
                command.arg(&file);
            } else {
                command.arg(arg);
            }
        }
        let output = process::run(
            &mut command,
            text.as_bytes(),
            Duration::from_secs(20),
            LIMIT,
        )?;
        if !output.ok {
            let line = output.problem.lines().next().unwrap_or_default();
            return Err(Error::other(format!(
                "{name} couldn’t read this file. {line}"
            )));
        }
        let tidy = String::from_utf8(output.out).map_err(Error::other)?;
        // An empty answer for real text would mean losing the file.
        if tidy.trim().is_empty() && !text.trim().is_empty() {
            return Err(Error::other(format!("{name} gave nothing back.")));
        }
        return Ok(Some(tidy));
    }
    Ok(None)
}

/// A tidier version of a file's text, or nothing when no formatter for it was found.
#[tauri::command]
pub async fn format_text(
    app: AppHandle,
    id: String,
    relative_path: String,
    text: String,
) -> Result<Option<String>, String> {
    blocking(app, move |app| {
        let root = trusted(app, &id)?;
        if !crate::workspace::listed(&relative_path) {
            return Err(Error::other("Glimpse leaves that file out of its list."));
        }
        format(&root, &relative_path, &text)
    })
    .await
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::{fs, os::unix::fs::PermissionsExt};

    #[test]
    fn the_projects_formatter_runs_on_the_text_alone() {
        let temp = tempfile::tempdir().unwrap();
        let bin = temp.path().join("node_modules/.bin");
        fs::create_dir_all(&bin).unwrap();
        fs::create_dir(temp.path().join("src")).unwrap();
        let tool = bin.join("prettier");
        let write = |script: &str| {
            fs::write(&tool, format!("#!/bin/sh\n{script}\n")).unwrap();
            fs::set_permissions(&tool, fs::Permissions::from_mode(0o755)).unwrap();
        };
        write("echo \"${2##*/src}\"; tr a-z A-Z");
        let run = |text: &str| format(temp.path(), "src/a.ts", text);
        assert_eq!(run("x").unwrap().unwrap(), "/a.ts\nX");
        write("echo 'line 3 is broken' >&2; exit 2");
        assert!(
            run("x")
                .unwrap_err()
                .to_string()
                .contains("line 3 is broken")
        );
        write("cat > /dev/null");
        assert!(run("x").is_err());
        assert_eq!(format(temp.path(), "src/a.unknown", "x").unwrap(), None);
    }
}
