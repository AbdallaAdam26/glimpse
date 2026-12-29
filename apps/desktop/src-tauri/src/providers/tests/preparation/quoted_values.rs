use super::{blocked_by_both, prepared_bodies};

#[test]
fn both_providers_block_invisible_padding_on_exempt_values() {
    for padding in ['\u{0085}', '\u{feff}', '\u{00a0}', '\u{000b}', '\u{000c}'] {
        for quote in ['\'', '"', '`'] {
            for value in ["$NAME", "${settings.token}", ""] {
                blocked_by_both(&format!("password = {quote}{value}{padding}{quote}"));
                blocked_by_both(&format!("'X-API-Key':\n{quote}{padding}{value}{quote}"));
            }
        }
    }
}

#[test]
fn both_providers_block_triple_quote_openings() {
    for delimiter in ["'''", "\"\"\"", "```"] {
        for assignment in ["password = ", "apiKey: string =\n  ", "'Authorization': "] {
            let start = format!("{assignment}{delimiter}");
            blocked_by_both(&start);
            for value in ["fixture", "\nfixture\n", "$NAME", ""] {
                blocked_by_both(&format!("{start}{value}{delimiter}"));
            }
        }
        prepared_bodies(&format!("passwordHint = {delimiter}fixture{delimiter}"));
    }
}

#[test]
fn both_providers_keep_ascii_padding_and_ordinary_empty_values() {
    for quote in ['\'', '"', '`'] {
        for value in ["", " \t", " \t$NAME\t ", "\t${settings.token} "] {
            prepared_bodies(&format!("password =\n  {quote}{value}{quote}"));
        }
    }
}
