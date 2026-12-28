use super::{Draft, color};
use crate::settings::appearance::styles::TokenStyle;
use serde_json::Value;
use std::collections::BTreeSet;

fn key(scope: &str) -> Option<&'static str> {
    let scope = scope.trim();
    if scope.split('.').any(|part| {
        part.is_empty()
            || !part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
    }) {
        return None;
    }
    let mut parts = scope.split('.');
    let key = match (parts.next()?, parts.next(), parts.next()) {
        ("keyword", Some("operator"), _) => "operator",
        ("keyword", _, _) | ("storage", Some("modifier"), _) => "keyword",
        ("entity", Some("name"), Some("function" | "method"))
        | ("support" | "variable", Some("function"), _) => "function",
        ("variable", Some("other"), Some("property" | "object-property"))
        | ("support", Some("type"), Some("property-name"))
        | ("support", Some("variable"), Some("property"))
        | ("meta", Some("object-literal"), Some("key"))
        | ("entity", Some("other"), Some("attribute-name"))
        | ("entity", Some("name"), Some("property")) => "property",
        ("variable", Some("other"), Some("constant"))
        | ("entity", Some("name"), Some("constant")) => "constant",
        ("variable", Some("parameter"), _) => "parameter",
        ("variable", _, _) => "variable",
        ("punctuation", _, _) => "punctuation",
        ("entity", Some("name"), Some("type")) if parts.next() == Some("class") => "class",
        ("entity", Some("name"), Some("class"))
        | ("entity", Some("other"), Some("inherited-class"))
        | ("support", Some("class"), _)
        | ("support", Some("type"), Some("class")) => "class",
        ("entity", Some("name"), Some("type" | "struct" | "enum" | "interface"))
        | ("support", Some("type"), _)
        | ("storage", Some("type"), _) => "type",
        ("string", _, _) => "string",
        ("constant", Some("numeric"), _) => "number",
        ("constant", _, _) | ("support", Some("constant"), _) => "constant",
        ("comment", _, _) => "comment",
        _ => return None,
    };
    Some(key)
}

fn style(value: &str) -> (Option<TokenStyle>, bool) {
    let mut style = TokenStyle {
        bold: false,
        italic: false,
    };
    let mut complete = true;
    for word in value.split_whitespace() {
        match word {
            "bold" => style.bold = true,
            "italic" => style.italic = true,
            _ => complete = false,
        }
    }
    (
        (complete || style.bold || style.italic).then_some(style),
        complete,
    )
}

impl Draft {
    pub(super) fn token_rule(&mut self, rule: &Value) -> bool {
        let Some(settings) = rule["settings"].as_object() else {
            return false;
        };
        let mut complete = true;
        let mut keys = BTreeSet::new();
        let scopes = &rule["scope"];
        for value in scopes
            .as_array()
            .map_or(std::slice::from_ref(scopes), Vec::as_slice)
        {
            let Some(list) = value.as_str() else {
                complete = false;
                continue;
            };
            for scope in list.split(',') {
                if let Some(key) = key(scope) {
                    keys.insert(key);
                } else {
                    complete = false;
                }
            }
        }
        if keys.is_empty() || settings.is_empty() {
            return false;
        }
        for (name, value) in settings {
            match name.as_str() {
                "foreground" if let Some(hex) = color(value) => {
                    for key in &keys {
                        self.colors.0.insert((*key).into(), hex.into());
                    }
                }
                "fontStyle" if let Some(words) = value.as_str() => {
                    let (style, supported) = style(words);
                    complete &= supported;
                    if let Some(style) = style {
                        for key in &keys {
                            self.styles.insert((*key).into(), style);
                        }
                    }
                }
                _ => complete = false,
            }
        }
        complete
    }
}
