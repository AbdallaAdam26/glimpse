use super::*;

#[test]
fn insights_reveal_hidden_calls_and_keep_context_paths_and_search_separate() {
    let text = "function run(x) {\n  if (!x) return;\n  lookup(x); // \x1b]52;bad\x07\n}\nfunction lookup(x) {}";
    let mut view = monochrome("demo.js", text);
    press(&mut view, "1");
    search(&mut view, "run");
    let before = view.frame("demo.js", 90, 6);
    press(&mut view, "sj");
    let frame = view.frame("demo.js", 120, 6);
    assert!(frame.contains("L2:11  Behavior") && frame.contains("L3:3  Strength"));
    assert!(frame.contains("\\x1b]52;bad\\x07") && !frame.contains("\x1b]52"));
    assert!(!view.wants_reload(&Key::Char('r')));
    press(&mut view, "?");
    assert!(view.frame("demo.js", 60, 6).contains("Insights help"));
    press(&mut view, "?");
    assert!(view.frame("demo.js", 14, 1).contains("L3:3  Strength"));
    view.handle(Key::Escape, 3);
    assert_eq!(view.frame("demo.js", 90, 6), before);
    press(&mut view, "sG");
    view.handle(Key::Enter, 4);
    assert_eq!((view.row, view.hit), (2, Some((2, 6))));
    press(&mut view, "u");
    assert_eq!(view.frame("demo.js", 90, 6), before);
    press(&mut view, "i");
    assert!(view.frame("demo.js", 90, 6).contains("out L3:3  lookup"));
    press(&mut view, "it");
    assert!(view.frame("demo.js", 90, 6).contains("Call paths · run"));
}

#[test]
fn no_insights_means_no_jump_and_prompt_keys_stay_literal() {
    let mut view = monochrome("a.py", "def step(): pass");
    press(&mut view, "s");
    assert!(
        view.frame("a.py", 60, 5)
            .contains("No supported source insights")
    );
    view.handle(Key::Enter, 2);
    assert!(view.back.is_empty());
    press(&mut view, "s/s");
    assert!(view.frame("a.py", 60, 5).contains("/s▏"));
}
