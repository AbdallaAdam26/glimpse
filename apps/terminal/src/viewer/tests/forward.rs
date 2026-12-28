use super::*;

fn line(view: &mut Viewer, n: usize) {
    press(view, &format!(":{n}"));
    view.handle(Key::Enter, 4);
}

#[test]
fn definitions_round_trip_through_call_sites_and_palette() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "1ddu");
    let site = view.frame("session.ts", 26, 4);
    assert_eq!((view.row, view.hit), (6, Some((18, 9))));
    view.handle(Key::Backspace, 2);
    assert_eq!(view.row, 2);
    view.handle(Key::Palette, 2);
    press(&mut view, "forward");
    assert!(
        view.frame("session.ts", 50, 4)
            .contains("Go forward after jump  U")
    );
    view.handle(Key::Enter, 2);
    assert_eq!(view.frame("session.ts", 26, 4), site);
    press(&mut view, "U");
    assert_eq!(view.row, 14);
    assert!(
        view.frame("session.ts", 90, 8)
            .contains("readCache  L15–19")
    );
    view.handle(Key::Palette, 4);
    assert!(!view.frame("session.ts", 80, 50).contains("Go forward"));
    view.handle(Key::Escape, 4);
    press(&mut view, "u");
    assert_eq!((view.row, view.hit), (6, Some((18, 9))));
}

#[test]
fn forward_reveals_only_the_selected_call_and_preserves_search() {
    let source = "function first() {\n  '中'; useIt(); useIt()\n}\nfunction second() {\n  return useIt()\n}\nfunction useIt() {\n  return 7\n}";
    let mut view = monochrome("demo.js", source);
    press(&mut view, "4f]f]");
    search(&mut view, "return 7");
    let origin = view.frame("demo.js", 16, 4);
    press(&mut view, "cj");
    view.handle(Key::Enter, 2);
    let hit = view.hit;
    assert_eq!(hit, Some((17, 5)));
    let site = view.frame("demo.js", 16, 4);
    press(&mut view, "u");
    assert_eq!(view.frame("demo.js", 16, 4), origin);
    press(&mut view, "gfU");
    assert_eq!(
        (view.row, view.hit, view.query.as_str()),
        (1, hit, "return 7")
    );
    assert_eq!(view.frame("demo.js", 16, 4), site);
    let frame = view.frame("demo.js", 90, 12);
    assert!(frame.contains("▸ L4–6") && !frame.contains("▸ L1–3"));
}

#[test]
fn isolation_and_prompts_leave_forward_intact_until_a_new_jump() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "1duz");
    search(&mut view, "cookie");
    let before = view.frame("session.ts", 60, 6);
    press(&mut view, "Uu");
    view.handle(Key::Backspace, 4);
    assert_eq!(view.frame("session.ts", 60, 6), before);
    view.handle(Key::Palette, 4);
    assert!(!view.frame("session.ts", 80, 40).contains("Go forward"));
    view.handle(Key::Escape, 4);
    press(&mut view, "z/U");
    assert_eq!(view.draft.as_deref(), Some("U"));
    view.handle(Key::Escape, 4);
    press(&mut view, "@U");
    view.handle(Key::Escape, 4);
    line(&mut view, 999);
    view.handle(Key::Escape, 4);
    assert_eq!(view.forward.len(), 1);
    line(&mut view, 10);
    assert!(view.forward.is_empty());
    press(&mut view, "U");
    assert_eq!(view.row, 9);
    assert!(view.frame("session.ts", 80, 5).contains("No later jump"));
    press(&mut view, "ud");
    assert!(view.forward.is_empty());
}

#[test]
fn both_directions_share_one_bound_and_preserve_pan_in_plain_source() {
    let mut view = monochrome("notes.txt", "first\n0123456789abcdef");
    for n in 0..80 {
        line(&mut view, 1 + n % 2);
    }
    press(&mut view, "l");
    for i in 1..=64 {
        press(&mut view, "u");
        assert_eq!((view.back.len(), view.forward.len()), (64 - i, i));
    }
    press(&mut view, "u");
    assert_eq!(view.forward.len(), 64);
    press(&mut view, &"U".repeat(64));
    assert_eq!((view.row, view.left), (1, 8));
    assert_eq!((view.back.len(), view.forward.len()), (64, 0));
}
