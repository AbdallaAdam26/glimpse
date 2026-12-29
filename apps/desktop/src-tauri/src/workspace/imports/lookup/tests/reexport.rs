use super::*;

fn reject_change(change: impl FnOnce(&Path)) {
    let temp = tempdir().unwrap();
    let dir = temp.path().canonicalize().unwrap().join("project");
    fs::create_dir(&dir).unwrap();
    let main = dir.join("main.js");
    let definition = "export function run() {}";
    fs::write(&main, "import { run } from './first'").unwrap();
    fs::write(dir.join("first.js"), "export { run } from './second'").unwrap();
    fs::write(dir.join("second.ts"), "export { run } from './final'").unwrap();
    fs::write(dir.join("final.js"), definition).unwrap();
    let (root, _) = Root::new(dir.clone()).unwrap();
    let mut session = Session::default();
    session.open(Some(main.clone())).unwrap();
    let importer = Importer::new(&root, main.to_str().unwrap(), &session).unwrap();
    let mut change = Some(change);
    let result = importer.reexport("./first", "run", |file, limit| {
        let text = read_text(file, limit)?;
        if text == definition {
            change.take().unwrap()(&dir);
        }
        Ok(text)
    });
    assert!(change.is_none());
    assert!(result.is_err());
}

#[test]
fn final_read_rechecks_all_identities_and_live_exclusions() {
    for file in ["main.js", "first.js", "second.ts", "final.js"] {
        reject_change(|dir| {
            let path = dir.join(file);
            let old = dir.join("original.js");
            fs::rename(&path, &old).unwrap();
            fs::copy(old, path).unwrap();
        });
        reject_change(|dir| fs::write(dir.join(".gitignore"), file).unwrap());
    }
}

#[test]
fn final_read_rechecks_both_statements_and_all_three_resolutions() {
    for file in ["first.js", "second.ts"] {
        reject_change(|dir| {
            let path = dir.join(file);
            let text = fs::read_to_string(&path).unwrap();
            fs::write(path, text.replace('\'', "\"")).unwrap();
        });
    }
    for alternative in ["first.ts", "second.js", "final.ts"] {
        reject_change(|dir| fs::write(dir.join(alternative), "alternative").unwrap());
    }
}
