fn safe_start(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    for line in lower.split(". ") {
        let first = line.split_whitespace().next().unwrap_or("");
        if matches!(
            first,
            "npm"
                | "npx"
                | "pnpm"
                | "yarn"
                | "bun"
                | "cargo"
                | "pip"
                | "python"
                | "python3"
                | "git"
                | "curl"
                | "sudo"
                | "docker"
                | "echo"
                | "bash"
                | "sh"
                | "rm"
                | "import"
                | "export"
                | "const"
                | "let"
                | "var"
                | "def"
                | "function"
                | "return"
        ) || line.starts_with("from ") && line.contains(" import ")
        {
            return false;
        }
    }
    true
}

fn prose(text: &str) -> bool {
    if !text.starts_with(char::is_alphanumeric)
        || !text
            .chars()
            .all(|c| c.is_alphanumeric() || " .,，。!！?？()'’\"“”–—-".contains(c))
    {
        return false;
    }
    let lower = text.to_ascii_lowercase();
    if lower.contains("www.")
        || lower.contains("api key")
        || lower
            .split_whitespace()
            .any(|w| matches!(w, "password" | "secret" | "token"))
    {
        return false;
    }
    let mut previous = false;
    let mut asian = 0;
    for c in text.chars() {
        if previous && c == '(' {
            return false;
        }
        previous = c.is_alphanumeric();
        if matches!(c,'\u{3040}'..='\u{309f}'|'\u{4e00}'..='\u{9fff}'|'\u{ac00}'..='\u{d7af}') {
            asian += 1;
        }
    }
    asian >= 5
        || text
            .split_whitespace()
            .filter(|w| w.contains(char::is_alphabetic))
            .count()
            >= 3
}

pub(super) fn extract(text: &str, partial: &mut bool) -> Option<String> {
    let end = text.floor_char_boundary(8192.min(text.len()));
    let prefix = text[..end]
        .trim_start_matches('\u{feff}')
        .replace("\r\n", "\n")
        .replace('\r', "\n");
    let mut lines = prefix.split('\n').enumerate().peekable();
    let mut paragraph = String::new();
    let mut title = false;
    let mut fence = "";
    while let Some((i, raw)) = lines.next() {
        if i >= 64 || lines.peek().is_none() && end < text.len() {
            *partial = true;
            return None;
        }
        let line = raw.trim();
        if !fence.is_empty() {
            if line == fence || fence == "-->" && line.ends_with("-->") {
                fence = "";
            }
            continue;
        }
        if !paragraph.is_empty()
            && (line.is_empty()
                || line.starts_with(['#', '!', '[', '<'])
                || line.starts_with("```")
                || line.starts_with("~~~"))
        {
            break;
        }
        if line.is_empty() || line.starts_with("![") || line.starts_with("[![") {
            continue;
        }
        if i == 0 && line == "---" {
            fence = "---";
        } else if line.starts_with("```") || line.starts_with("~~~") {
            let n = line
                .bytes()
                .take_while(|&b| b == line.as_bytes()[0])
                .count();
            fence = &line[..n];
        } else if line.starts_with("<!--") {
            if !line.ends_with("-->") {
                fence = "-->";
            }
        } else if line.starts_with('#') {
            let heading = line.trim_start_matches('#').trim().to_ascii_lowercase();
            if (title || !line.starts_with("# "))
                && !matches!(
                    heading.as_str(),
                    "about" | "overview" | "introduction" | "description"
                )
            {
                return None;
            }
            title = true;
        } else if !title
            && paragraph.is_empty()
            && lines.peek().is_some_and(|(_, next)| {
                let s = next.trim();
                s.len() >= 3 && (s.bytes().all(|b| b == b'=') || s.bytes().all(|b| b == b'-'))
            })
        {
            title = true;
            lines.next();
        } else {
            if raw.starts_with("    ")
                || raw.contains(char::is_control)
                || raw.contains(['\u{2028}', '\u{2029}'])
                || line.starts_with('-')
                || !safe_start(line)
            {
                return None;
            }
            if !paragraph.is_empty() {
                paragraph.push(' ');
            }
            paragraph.push_str(line);
            if paragraph.chars().count() > 180 {
                return None;
            }
        }
    }
    prose(&paragraph).then_some(paragraph)
}
