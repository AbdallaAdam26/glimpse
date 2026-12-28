use super::Note;

fn literal(out: &mut String, label: &str, text: &str) {
    let longest = text.split(|ch| ch != '`').map(str::len).max().unwrap_or(0);
    let fence = "`".repeat(3.max(longest + 1));
    out.push_str(&format!("**{label}**\n\n{fence}\n"));
    out.push_str(text);
    out.push('\n');
    out.push_str(&fence);
    out.push_str("\n\n");
}

pub fn render(notes: &[Note]) -> String {
    let mut out = String::from("# Notes\n\n");
    for note in notes {
        let kind = match note.kind.as_str() {
            "question" => "Question",
            "bookmark" => "Bookmark",
            _ => "Note",
        };
        let anchor = &note.anchor;
        out.push_str(&format!("## {kind} · Original line {}\n\n", anchor.line));
        literal(&mut out, "Symbol", &anchor.symbol);
        literal(&mut out, "Excerpt", &anchor.excerpt);
        literal(&mut out, "Body", &note.body);
    }
    out
}
