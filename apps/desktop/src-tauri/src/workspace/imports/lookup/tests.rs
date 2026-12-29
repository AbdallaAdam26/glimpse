use super::*;
use std::{fs, path::Path};
use tempfile::tempdir;

fn during_read(extension: &str, specifier: &str, change: impl Fn(&Path)) -> io::Result<Peek> {
    let preview = simulate_read(extension, specifier, Purpose::Preview, &change);
    let attachment = simulate_read(extension, specifier, Purpose::Attachment, &change);
    assert_eq!(preview.is_ok(), attachment.is_ok());
    preview
}

fn simulate_read(
    extension: &str,
    specifier: &str,
    purpose: Purpose,
    change: impl FnOnce(&Path),
) -> io::Result<Peek> {
    let temp = tempdir().unwrap();
    let dir = temp.path().canonicalize().unwrap().join("project");
    fs::create_dir(&dir).unwrap();
    let source = dir.join(format!("main.{extension}"));
    fs::write(&source, "importer").unwrap();
    fs::write(dir.join(format!("helper.{extension}")), "target\r\n").unwrap();
    let (root, _) = Root::new(dir.clone()).unwrap();
    let mut session = Session::default();
    session.open(Some(source.clone())).unwrap();
    let importer = Importer::new(&root, source.to_str().unwrap(), &session).unwrap();
    let mut read = false;
    let expected = match purpose {
        Purpose::Preview => 512 * 1024,
        Purpose::Attachment => 128 * 1024,
    };
    let result = importer.read_with(specifier, purpose, |file, limit| {
        assert_eq!(limit, expected);
        let text = read_text(file, limit).unwrap();
        assert_eq!(text, "target\r\n");
        change(&dir);
        read = true;
        Ok(text)
    });
    assert!(read);
    result
}

#[test]
fn replacing_either_file_with_identical_bytes_invalidates_the_preview() {
    for name in ["main.ts", "helper.ts"] {
        let result = during_read("ts", "./helper.ts", |dir| {
            let path = dir.join(name);
            let old = dir.join("original");
            fs::rename(&path, &old).unwrap();
            fs::copy(old, path).unwrap();
        });
        assert!(result.is_err(), "{name}");
    }
}

#[test]
fn same_identity_under_a_new_resolution_is_rejected() {
    let result = during_read("ts", "./helper", |dir| {
        fs::rename(dir.join("helper.ts"), dir.join("helper.js")).unwrap();
    });
    assert!(result.is_err());
}

#[test]
fn newly_competing_targets_invalidate_each_language_lookup() {
    for (extension, specifier, alternative) in [
        ("ts", "./helper", "helper.js"),
        ("tsx", "./helper", "helper/index.ts"),
        ("py", ".helper", "helper/__init__.py"),
        ("rs", "self::helper", "helper/mod.rs"),
    ] {
        let result = during_read(extension, specifier, |dir| {
            let path = dir.join(alternative);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, "alternative").unwrap();
        });
        assert!(result.is_err(), "{alternative}");
    }
    let explicit = during_read("ts", "./helper.ts", |dir| {
        fs::write(dir.join("helper.js"), "alternative").unwrap();
    })
    .unwrap();
    assert_eq!(explicit.relative_path, "helper.ts");
    assert_eq!(explicit.text, "target\r\n");
}

#[test]
fn exclusions_added_during_the_read_apply_to_both_paths() {
    for (rules, name) in [(".glimpseignore", "main.ts"), (".gitignore", "helper.ts")] {
        let result = during_read("ts", "./helper.ts", |dir| {
            fs::write(dir.join(rules), name).unwrap();
        });
        assert!(result.is_err(), "{name}");
    }
}

#[cfg(unix)]
#[test]
fn link_to_the_original_target_is_still_rejected() {
    let result = during_read("py", ".helper", |dir| {
        let path = dir.join("helper.py");
        let original = dir.join("original.py");
        fs::rename(&path, &original).unwrap();
        std::os::unix::fs::symlink(original, path).unwrap();
    });
    assert!(result.is_err());
}

#[test]
fn reexport_rechecks_both_resolutions_and_forwarding_text_after_read() {
    let temp = tempdir().unwrap();
    let dir = temp.path().canonicalize().unwrap().join("project");
    fs::create_dir(&dir).unwrap();
    let main = dir.join("main.js");
    let barrel = dir.join("index.js");
    fs::write(&main, "import { run } from './index'").unwrap();
    fs::write(&barrel, "export { run } from './run'").unwrap();
    fs::write(dir.join("run.ts"), "export const run = () => 1").unwrap();
    let (root, _) = Root::new(dir.clone()).unwrap();
    let mut session = Session::default();
    session.open(Some(main.clone())).unwrap();
    let importer = Importer::new(&root, main.to_str().unwrap(), &session).unwrap();
    assert!(importer.reexport("./index", "run", read_text).is_ok());
    for changed in ["index.js", "index.ts", "run.js", ".gitignore"] {
        let mut read = false;
        let result = importer.reexport("./index", "run", |file, limit| {
            let text = read_text(file, limit)?;
            read = true;
            fs::write(dir.join(changed), "run.ts")?;
            Ok(text)
        });
        assert!(read && result.is_err(), "{changed}");
        if changed == "index.js" {
            fs::write(&barrel, "export { run } from './run'").unwrap();
        } else {
            fs::rename(dir.join(changed), dir.join(format!("old-{changed}"))).unwrap();
        }
    }
}

mod reexport;
