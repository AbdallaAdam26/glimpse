use super::*;

const VIA: &str = "  export { value } from './nested/final';\r\n";

fn chain() -> Project {
    let p = project();
    fs::create_dir(p.root.join("lib/nested")).unwrap();
    fs::write(p.root.join("lib/impl.js"), VIA).unwrap();
    fs::write(p.root.join("lib/nested/final.ts"), DIRECT).unwrap();
    p
}

#[test]
fn only_named_peek_follows_two_hops_and_returns_the_exact_second_statement() {
    let mut p = chain();
    let expected = json!({"relativePath":"src/helper.ts","text":EXPORT});
    assert_eq!(
        json!(ImportPeek::from(p.peek("./helper").unwrap())),
        expected
    );
    assert_eq!(
        json!(
            p.workspace
                .import_attachment(&p.id, &p.source, "./helper", &p.session)
                .unwrap()
        ),
        expected
    );
    assert_eq!(
        json!(named(&p, "value").unwrap()),
        json!({
            "relativePath":"lib/nested/final.ts", "text":DIRECT,
            "via":{"relativePath":"lib/impl.js","text":VIA}
        })
    );
    assert!(p.session.list_history(&p.source).unwrap().is_empty());
    assert!(
        p.session
            .list_history(p.root.join("lib/nested/final.ts").to_str().unwrap())
            .is_err()
    );
}

#[test]
fn via_limit_includes_all_whitespace_and_final_target_keeps_the_peek_limit() {
    let p = chain();
    let via = p.root.join("lib/impl.js");
    let exact = format!("{VIA}{}", " ".repeat(4096 - VIA.len()));
    fs::write(&via, &exact).unwrap();
    let target = p.root.join("lib/nested/final.ts");
    let full = format!("{DIRECT}{}", " ".repeat(PEEK_LIMIT as usize - DIRECT.len()));
    fs::write(&target, &full).unwrap();
    assert_eq!(json!(named(&p, "value").unwrap())["via"]["text"], exact);
    fs::write(&via, format!("{exact} ")).unwrap();
    assert!(named(&p, "value").is_err());
    fs::write(via, VIA).unwrap();
    fs::write(target, format!("{full} ")).unwrap();
    assert!(named(&p, "value").is_err());
}

#[test]
fn rejects_cycles_unsupported_second_statements_and_a_real_third_hop() {
    let p = chain();
    let via = p.root.join("lib/impl.js");
    for statement in [
        "export { value } from './impl'",
        "export { value } from '../src/helper'",
        "export { value } from '../src/main'",
        "export { value } from 'package'",
        "export { value } from '../../escape'",
        "export { other } from './nested/final'",
        "export { other as value } from './nested/final'",
        "export * from './nested/final'",
        "export { value } from './nested/final'; void 0",
    ] {
        fs::write(&via, statement).unwrap();
        assert!(named(&p, "value").is_err(), "{statement}");
    }
    fs::write(via, VIA).unwrap();
    fs::write(p.root.join("lib/nested/third.js"), DIRECT).unwrap();
    fs::write(
        p.root.join("lib/nested/final.ts"),
        "export { value } from './third'",
    )
    .unwrap();
    assert!(named(&p, "value").is_err());
}

#[test]
fn excluded_ambiguous_and_linked_modules_are_ineligible_at_every_step() {
    for (file, alternative) in [
        ("src/helper.ts", "src/helper.js"),
        ("lib/impl.js", "lib/impl.ts"),
        ("lib/nested/final.ts", "lib/nested/final.js"),
    ] {
        let p = chain();
        let ignore = p.root.join(".glimpseignore");
        fs::write(&ignore, file).unwrap();
        assert!(named(&p, "value").is_err(), "{file}");
        fs::write(&ignore, "").unwrap();
        let other = p.root.join(alternative);
        fs::write(&other, DIRECT).unwrap();
        assert!(named(&p, "value").is_err(), "{alternative}");
        #[cfg(unix)]
        {
            fs::rename(other, p.root.join("unused.js")).unwrap();
            let original = p.root.join("original.ts");
            let path = p.root.join(file);
            fs::rename(&path, &original).unwrap();
            std::os::unix::fs::symlink(original, path).unwrap();
            assert!(named(&p, "value").is_err(), "{file}");
        }
    }
}
