use super::*;

fn screen(view: &mut Viewer) -> String {
    view.frame("session.ts", 130, 26)
}

#[test]
fn folds_from_body_skip_hidden_lines_and_preserve_other_ranges() {
    let mut view = Viewer::new("session.ts", SESSION);
    assert!(screen(&mut view).contains("f fold/unfold"));
    press(&mut view, "4jjf");
    assert_eq!(view.row, 0);
    assert_eq!(view.visible_count(), 16);
    assert!(!screen(&mut view).contains("return validateSession"));
    press(&mut view, "j");
    assert_eq!(view.row, 4);
    press(&mut view, "f");
    assert!(screen(&mut view).contains("No function"));
    press(&mut view, "jjf");
    assert_eq!(view.row, 5);
    assert_eq!(view.visible_count(), 9);
    let frame = screen(&mut view);
    assert!(frame.contains("▸ L1–4  requireAuth"));
    assert!(frame.contains("▸ L6–13  validateSession"));
    assert!(!frame.contains("const expiry"));
    press(&mut view, "f");
    assert_eq!(view.visible_count(), 16);
    let frame = screen(&mut view);
    assert!(frame.contains("▸ L1–4") && frame.contains("const expiry"));
    press(&mut view, "gf");
    assert_eq!(view.visible_count(), 19);
    assert!(!screen(&mut view).contains("▸"));
}

#[test]
fn search_and_level_changes_keep_destination_visible_without_opening_siblings() {
    let mut view = Viewer::new("session.ts", SESSION);
    press(&mut view, "f]f]f");
    search(&mut view, "const expiry");
    for level in ["1", "2", "3", "4"] {
        press(&mut view, level);
        let frame = screen(&mut view);
        assert_eq!(view.row, 9);
        assert!(frame.contains("const expiry = session.expiresAt"));
        assert!(frame.contains("▸ L1–4") && frame.contains("▸ L15–19"));
        assert!(!frame.contains("▸ L6–13"));
    }
    press(&mut view, "f");
    assert_eq!(view.row, 5);
    press(&mut view, "n");
    assert_eq!(view.row, 9);
    assert!(screen(&mut view).contains("const expiry ="));
    press(&mut view, "fN");
    assert_eq!(view.row, 9);
}

#[test]
fn jumps_follow_and_back_unfold_only_the_destination() {
    let mut view = Viewer::new("session.ts", SESSION);
    press(&mut view, "4f]f]fgd");
    assert_eq!(view.row, 5);
    let frame = screen(&mut view);
    assert!(frame.contains("▸ L1–4") && frame.contains("▸ L15–19"));
    assert!(frame.contains("const expiry ="));
    press(&mut view, "fu");
    assert_eq!(view.row, 2);
    let frame = screen(&mut view);
    assert!(frame.contains("return validateSession(cookie"));
    assert!(frame.contains("▸ L6–13") && frame.contains("▸ L15–19"));
    press(&mut view, "]");
    assert_eq!(view.row, 5);
    assert!(screen(&mut view).contains("const expiry ="));
    press(&mut view, "f]");
    assert_eq!(view.row, 14);
    assert!(screen(&mut view).contains("JSON.parse"));
    press(&mut view, "[");
    assert_eq!(view.row, 5);
    assert!(!screen(&mut view).contains("▸"));
}

#[test]
fn compact_levels_can_expand_and_one_line_hits_survive_density_changes() {
    let mut view = Viewer::new("session.ts", SESSION);
    for level in ["1", "2"] {
        press(&mut view, level);
        press(&mut view, "f");
        assert!(screen(&mut view).contains("return validateSession"));
        press(&mut view, "f");
        assert!(screen(&mut view).contains("▸ L1–4"));
    }
    let mut view = Viewer::new("demo.jsx", "const show = () => <h1>unique text</h1>;");
    press(&mut view, "f");
    assert!(!screen(&mut view).contains("unique text"));
    search(&mut view, "unique text");
    press(&mut view, "1");
    assert!(screen(&mut view).contains("<h1>unique text</h1>"));
}

#[test]
fn fallback_and_search_input_do_not_toggle_folds() {
    let mut view = Viewer::new("demo.txt", SESSION);
    press(&mut view, "f");
    assert_eq!(view.visible_count(), 19);
    assert!(!screen(&mut view).contains("f fold"));
    let mut view = Viewer::new("session.ts", SESSION);
    search(&mut view, "if");
    assert_eq!(view.row, 1);
    assert!(!screen(&mut view).contains("▸"));
}
