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

#[test]
fn resume_reveals_physical_line_without_restoring_search_history_or_folds() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "1fd");
    search(&mut view, "const expiry");
    let mut next = monochrome("session.ts", SESSION);
    next.resume(view.place());
    let frame = next.frame("session.ts", 90, 7);
    assert!(
        frame.contains("1 Outline") && frame.contains("10/19 ") && frame.contains("const expiry")
    );
    assert!(next.query.is_empty() && next.back.is_empty() && next.hit.is_none());
    assert!(next.reading.as_ref().unwrap().folds.is_empty());
    press(&mut next, "zj");
    let mut again = monochrome("session.ts", SESSION);
    again.resume(next.place());
    assert_eq!(again.row, 10);
    assert_eq!(again.reading.as_ref().unwrap().level, 1);
    assert!(again.isolation.is_none());
}

#[test]
fn resume_keeps_unstructured_line_only() {
    let mut view = monochrome("notes.txt", "one\ntwo\nthree");
    search(&mut view, "three");
    let mut next = monochrome("notes.txt", "one\ntwo\nthree");
    next.resume(view.place());
    assert_eq!(next.row, 2);
    assert!(next.query.is_empty() && next.hit.is_none() && next.reading.is_none());
}
