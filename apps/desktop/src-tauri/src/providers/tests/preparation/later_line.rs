use super::{blocked_by_both, prepared_bodies};
use crate::providers::source_guard::flagged;

#[test]
fn both_providers_block_literals_after_whitespace_only_lines() {
    for assignment in [
        "password =",
        "apiKey: string =",
        "ACCESS_TOKEN: &str =",
        "'refresh-token':",
        "settings.clientSecret =",
        "Authorization:",
        "\"Proxy-Authorization\":",
        "x-api-key:",
    ] {
        for value in ["'fixture'", "\"fixture\"", "`Bearer ${settings.value}`"] {
            blocked_by_both(&format!("{assignment}\n{value}"));
            blocked_by_both(&format!("{assignment} \t\n \t\n\n  {value}"));
        }
    }
}

#[test]
fn guard_recognizes_each_line_ending_without_relaxing_selection_bounds() {
    for newline in ["\n", "\r\n", "\r"] {
        let prefix = format!("password =\t{newline}  {newline}\t");
        assert!(flagged(&format!("{prefix}'fixture'")));
        assert!(!flagged(&format!("{prefix}'$NAME'")));
        for quote in ['\'', '"', '`'] {
            for value in ["", "$NAME", "\\"] {
                let draft = format!("{prefix}{quote}{value}{newline}{quote}");
                assert!(flagged(&draft));
                blocked_by_both(&draft);
            }
        }
        if newline != "\n" {
            blocked_by_both(&format!("{prefix}''"));
        }
    }
}

#[test]
fn both_providers_preserve_exemptions_and_stop_at_comments_or_code() {
    for value in ["''", "\" \t\"", "'$NAME'", "`${settings.value}`"] {
        prepared_bodies(&format!("api_key = \n\t\n {value}"));
        blocked_by_both(&format!("api_key =\n{value}; password =\n'fixture'"));
    }
    for gap in ["// fixture", "/* fixture */", "# fixture", "read(", "other"] {
        prepared_bodies(&format!("password =\n {gap}\n 'fixture'"));
    }
    prepared_bodies("password\n= 'fixture'; token =\n'fixture'");
    blocked_by_both("password =\n// fixture\nclient_secret =\n'fixture'");
}
