use super::*;
use crate::settings::appearance::{Appearance, styles::CODE_KEYS};
use serde_json::json;
use std::fs;
use tempfile::tempdir;

#[test]
fn surfaces_prefer_first_valid_mapping_and_count_only_unsupported_entries() {
    let input = json!({
        "$schema":"ignored", "name":"Test", "type":"light", "semanticHighlighting":true,
        "colors":{
            "editor.background":"#aAbBcC","editor.foreground":"#222222","foreground":"#FFFF00",
            "sideBar.background":"#333333","panel.background":"#765432",
            "descriptionForeground":"#123","editorLineNumber.foreground":"#444444",
            "panel.border":"#555555","textLink.foreground":"#666666",
            "editor.selectionBackground":"#777777","diagramBg":"#123456",
            "focusBorder":"#123456ff", "button.background":null, "unknown":"#GGGGGG"
        },
        "semanticTokenColors":{"class":"#123456","function":{"bold":true}},
        "include":"./never.json"
    });
    let draft = parse(&input.to_string()).unwrap();
    assert_eq!(
        json!(draft),
        json!({
            "colors":{"bg":"#aAbBcC","ink":"#222222","panel":"#333333","dim":"#444444",
                      "line":"#555555","accent":"#666666","selection":"#777777"},
            "styles":{}, "skipped":8
        })
    );
}

#[test]
fn all_code_keys_round_trip_through_the_appearance_schema() {
    let scopes = [
        "keyword.control",
        "entity.name.function.js",
        "variable.other.readwrite",
        "variable.other.property, meta.object-literal.key.js, entity.other.attribute-name, support.type.property-name",
        "support.type",
        "string.quoted.double",
        "constant.numeric.float",
        "comment.line",
        "keyword.operator",
        "constant.language.boolean",
        "entity.name.type.class.ts",
        "variable.parameter",
        "punctuation.separator",
    ];
    let rules: Vec<_> = scopes
        .iter()
        .enumerate()
        .map(|(i, scope)| {
            json!({
                "name":"Ignored", "scope":scope,
                "settings":{"foreground":format!("#{i:06}"),"fontStyle":"italic bold"}
            })
        })
        .collect();
    let draft = parse(&json!({"tokenColors":rules}).to_string()).unwrap();
    assert_eq!(draft.skipped, 0);
    assert_eq!(draft.colors.0.len(), CODE_KEYS.len());
    for (i, &key) in CODE_KEYS.iter().enumerate() {
        assert_eq!(draft.colors.0[key], format!("#{i:06}"));
        assert!(draft.styles[key].bold && draft.styles[key].italic);
    }
    Appearance::from_input(
        json!({"mode":"dark","dark":draft.colors,"light":{},"darkStyles":draft.styles}),
    )
    .unwrap();
}

#[test]
fn mixed_rules_keep_usable_parts_count_once_and_override_independently() {
    let theme = json!({"tokenColors":[
        {"scope":["comment, string.quoted","keyword.operator"],"settings":{"foreground":"#112233","fontStyle":"italic"}},
        {"scope":"string","settings":{"fontStyle":""}},
        {"scope":"comment","settings":{"foreground":"#ABCDEF"}},
        {"scope":["keyword.operator","source.js string",false],"settings":{"fontStyle":"bold underline","background":"#222222"}},
        {"scope":"comment","settings":{"foreground":"#12345678","fontStyle":"strikethrough"}},
        {"scope":"variable","settings":{"foreground":true,"fontStyle":"bold"}},
        {"scope":"string.*","settings":{"foreground":"#ffffff"}},
        {"settings":{"foreground":"#ffffff"}},
        {"scope":"type","settings":{}},
        null
    ]});
    assert_eq!(
        json!(parse(&theme.to_string()).unwrap()),
        json!({
            "colors":{"comment":"#ABCDEF","string":"#112233","operator":"#112233"},
            "styles":{"comment":{"bold":false,"italic":true},"string":{"bold":false,"italic":false},
                      "operator":{"bold":true,"italic":false},"variable":{"bold":true,"italic":false}},
            "skipped":7
        })
    );
}

#[test]
fn styles_alone_are_valid_and_bad_sections_are_counted() {
    let theme = json!({"colors":[], "semanticTokenColors":false, "tokenColors":[
        {"scope":"comment","settings":{"fontStyle":""}}
    ]});
    assert_eq!(
        json!(parse(&theme.to_string()).unwrap()),
        json!({
            "colors":{},"styles":{"comment":{"bold":false,"italic":false}},"skipped":2
        })
    );
}

#[test]
fn malformed_duplicate_and_empty_mappings_fail() {
    for input in [
        "[]",
        "{}",
        "null",
        r#"{"include":"other.json"}"#,
        r##"{"colors":{"editor.background":"#123456",}}"##,
        "{// comment\n\"colors\":{\"editor.background\":\"#123456\"}}",
        r##"{"colors":{"editor.background":"#123456"},"colors":{}}"##,
        r##"{"colors":{"editor.background":"#123456","editor.background":"#234567"}}"##,
        r##"{"tokenColors":[{"scope":"string","settings":{"foreground":"#123456","foreground":"#654321"}}]}"##,
        r##"{"colors":{"editor.background":"#00000Z"},"tokenColors":[{"scope":"comment","settings":{"fontStyle":"underline"}}]}"##,
    ] {
        assert!(parse(input).is_err(), "{input}");
    }
}

#[test]
fn picker_cancel_exact_limit_and_no_indirection_or_writes() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let path = root.join("theme.JSON");
    assert!(import(|| None).unwrap().is_none());
    let other = r##"{"colors":{"editor.foreground":"#ffffff"}}"##;
    fs::write(root.join("other.json"), other).unwrap();
    let theme = r##"{"include":"other.json","tokenColors":"other.json","colors":{"editor.background":"#000000"}}"##;
    let exact = format!("{theme}{}", " ".repeat(LIMIT as usize - theme.len()));
    fs::write(&path, &exact).unwrap();
    assert_eq!(
        json!(import(|| Some(path.clone())).unwrap()),
        json!({"colors":{"bg":"#000000"},"styles":{},"skipped":2})
    );
    assert_eq!(fs::read_to_string(&path).unwrap(), exact);
    assert_eq!(fs::read_dir(root).unwrap().count(), 2);
    for bad in [format!("{exact} ").into_bytes(), vec![0xff], vec![0]] {
        fs::write(&path, &bad).unwrap();
        assert!(import(|| Some(path.clone())).is_err());
        assert_eq!(fs::read(&path).unwrap(), bad);
    }
    let wrong = root.join("theme.jsonc");
    fs::write(&wrong, theme).unwrap();
    assert!(import(|| Some(wrong)).is_err());
}

#[cfg(unix)]
#[test]
fn picker_rejects_redirection_links_and_nonregular_files() {
    use std::os::unix::fs::symlink;
    let dir = tempdir().unwrap();
    let root = dir.path();
    let path = root.join("theme.json");
    fs::write(&path, r##"{"colors":{"editor.foreground":"#ffffff"}}"##).unwrap();
    symlink(&path, root.join("alias.json")).unwrap();
    symlink(root, root.join("redirect")).unwrap();
    fs::create_dir(root.join("folder.json")).unwrap();
    for relative in ["alias.json", "redirect/theme.json", "folder.json"] {
        assert!(import(|| Some(root.join(relative))).is_err());
    }
    fs::hard_link(&path, root.join("linked.json")).unwrap();
    assert!(import(|| Some(path)).is_err());
}

#[test]
fn specific_scopes_keep_parent_colors_and_styles_independent() {
    for class in [
        "entity.name.class",
        "entity.name.type.class.python",
        "entity.other.inherited-class.js",
        "support.class",
        "support.type.class.java",
    ] {
        let input = json!({"tokenColors":[
            {"scope":class,"settings":{"foreground":"#abcdef","fontStyle":"bold"}},
            {"scope":"variable.parameter.function.ts","settings":{"foreground":"#123456","fontStyle":"italic"}},
            {"scope":"punctuation","settings":{"foreground":"#987654"}},
            {"scope":"punctuation.definition.string","settings":{"fontStyle":""}},
            {"scope":"entity.name.type, variable","settings":{"foreground":"#112233","fontStyle":"bold italic"}},
            {"scope":"punctuation.*","settings":{"foreground":"#ffffff"}}
        ]});
        let draft = parse(&input.to_string()).unwrap();
        assert_eq!(
            json!(draft),
            json!({
                "colors":{"type":"#112233","class":"#abcdef","variable":"#112233","parameter":"#123456","punctuation":"#987654"},
                "styles":{
                    "type":{"bold":true,"italic":true},"variable":{"bold":true,"italic":true},
                    "class":{"bold":true,"italic":false},"parameter":{"bold":false,"italic":true},
                    "punctuation":{"bold":false,"italic":false}
                },
                "skipped":1
            }),
            "{class}"
        );
    }
}

#[test]
fn generic_scopes_leave_inherited_overrides_absent() {
    let input = json!({"colors":{"editor.foreground":"#112233"},"tokenColors":[
        {"scope":"entity.name.type.classic, variable.parameterized","settings":{"foreground":"#445566","fontStyle":"bold"}},
        {"scope":"punctuationExtra","settings":{"foreground":"#778899"}}
    ]});
    assert_eq!(
        json!(parse(&input.to_string()).unwrap()),
        json!({
            "colors":{"ink":"#112233","type":"#445566","variable":"#445566"},
            "styles":{"type":{"bold":true,"italic":false},"variable":{"bold":true,"italic":false}},
            "skipped":1
        })
    );
}
