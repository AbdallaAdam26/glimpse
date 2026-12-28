use super::*;

#[test]
fn reference_and_attachment_enforce_distinct_byte_limits() {
    let c = Case::new();
    let target = c.root.join(OTHER);
    let mut text = "🦀".repeat(32768);
    text.push('x');
    fs::write(&target, &text).unwrap();
    assert!(c.attachment(OTHER).is_err());
    assert_eq!(c.reference(OTHER).unwrap().text, text);

    let mut full = "🦀".repeat(131072);
    fs::write(&target, &full).unwrap();
    assert_eq!(c.reference(OTHER).unwrap().text, full);
    assert!(c.attachment(OTHER).is_err());
    full.push('x');
    fs::write(&target, full).unwrap();
    c.reject_both(OTHER);
}

#[test]
fn reference_is_an_independent_disk_snapshot() {
    let c = Case::new();
    let first = c.reference(OTHER).unwrap();
    let text = "\u{feff}Café\r\n第二行\rfinal\n";
    fs::write(c.root.join(OTHER), text).unwrap();
    let next = c.reference(OTHER).unwrap();
    assert_eq!(json!(first), json!({"relativePath": OTHER, "text":"other"}));
    assert_eq!(json!(next), json!({"relativePath": OTHER, "text":text}));
    assert_eq!(fs::read_to_string(&c.path).unwrap(), "before");
}

#[test]
fn reference_does_not_refresh_the_active_conflict_baseline() {
    let mut c = Case::new();
    fs::write(&c.path, "external").unwrap();
    assert_eq!(c.reference(OTHER).unwrap().text, "other");
    for original in ["before", "external"] {
        assert!(c.session.save(&c.path, original, "edit".into()).is_err());
    }
    assert_eq!(fs::read_to_string(&c.path).unwrap(), "external");
    assert!(c.session.list_history(&c.path).unwrap().is_empty());
}
