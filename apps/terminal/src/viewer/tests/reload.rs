use super::*;

#[test]
fn reload_preserves_unchanged_or_failed_view_and_rebuilds_changed_source() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "1f");
    view.jump(2, 0, 0);
    search(&mut view, "validateSession");
    let row = view.row;
    let previous = view.frame("session.ts", 100, 6);
    for result in [
        Ok(SESSION.into()),
        Err(std::io::Error::other("unavailable")),
    ] {
        assert!(view.reload(result).is_none());
        assert_eq!(view.row, row);
        assert_eq!(view.query, "validateSession");
        assert!(!view.back.is_empty());
        view.notice = None;
        assert_eq!(view.frame("session.ts", 100, 6), previous);
    }
    let (text, location) = view
        .reload(Ok(SESSION.replace("validateSession", "updated")))
        .unwrap();
    let mut next = monochrome("session.ts", &text);
    next.restore(location);
    assert_eq!(next.row, row);
    let reading = next.reading.as_ref().unwrap();
    assert_eq!(reading.level, 1);
    assert!(reading.folds.is_empty());
    assert_eq!(reading.rows[next.position()].source, row);
    assert!(reading.index.symbols.iter().any(|s| s.name == "updated"));
    assert!(next.query.is_empty() && next.back.is_empty() && next.hit.is_none());
    let (_, location) = next.reload(Ok(String::new())).unwrap();
    let mut empty = monochrome("session.ts", "");
    empty.restore(location);
    assert_eq!(empty.row, 0);
    assert!(empty.frame("session.ts", 60, 4).contains("1/1"));
}

#[test]
fn reload_key_stays_inside_prompts_and_context() {
    for key in ['/', ':', '@', 'i'] {
        let mut view = monochrome("session.ts", SESSION);
        assert!(view.wants_reload(&Key::Char('r')));
        view.handle(Key::Char(key), 4);
        assert!(!view.wants_reload(&Key::Char('r')));
    }
}
