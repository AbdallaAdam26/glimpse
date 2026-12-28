use crate::language::{Call, Deadline, MAX_DEPTH};
use std::collections::{HashMap, HashSet};
use tree_sitter::Node;

fn ordinary_parameters(item: Node<'_>) -> Option<()> {
    let parameters = item.child_by_field_name("parameters")?;
    for child in parameters.children(&mut parameters.walk()) {
        if child.is_extra() || matches!(child.kind(), "(" | ")" | ",") {
            continue;
        }
        if child.kind() != "parameter" || child.child_by_field_name("pattern")?.kind() == "self" {
            return None;
        }
    }
    Some(())
}

pub(super) fn collect<'a>(
    root: Node<'_>,
    text: &'a str,
    deadline: Deadline<'_>,
) -> Option<Vec<Call<'a>>> {
    let mut links = Links {
        text,
        deadline,
        names: HashMap::new(),
        bodies: HashMap::new(),
        allowed: HashSet::new(),
        blocked: HashSet::new(),
        calls: Vec::new(),
    };
    for item in root.named_children(&mut root.walk()) {
        if deadline.expired() {
            return None;
        }
        if item.is_extra() {
            continue;
        }
        match item.kind() {
            "function_item" => {
                ordinary_parameters(item)?;
                let name = item.child_by_field_name("name")?;
                let body = item.child_by_field_name("body")?;
                let line = item.start_position().row + 1;
                if name.kind() != "identifier"
                    || links.names.insert(&text[name.byte_range()], line).is_some()
                {
                    return None;
                }
                links.allowed.insert(name.id());
                links.bodies.insert(body.id(), line);
            }
            "struct_item" | "enum_item" | "union_item" | "type_item" | "const_item"
            | "static_item" | "trait_item" | "impl_item" | "mod_item" | "empty_statement" => {}
            _ => return None,
        }
    }
    if links.names.is_empty() {
        return None;
    }
    links.visit(root, None, 0)?;
    for call in &mut links.calls {
        if call.target.is_some() && links.blocked.contains(call.name) {
            call.target = None;
        }
    }
    (!deadline.expired()).then_some(links.calls)
}

struct Links<'a, 'clock> {
    text: &'a str,
    deadline: Deadline<'clock>,
    names: HashMap<&'a str, usize>,
    bodies: HashMap<usize, usize>,
    allowed: HashSet<usize>,
    blocked: HashSet<&'a str>,
    calls: Vec<Call<'a>>,
}

impl Links<'_, '_> {
    fn visit(&mut self, node: Node<'_>, mut owner: Option<usize>, depth: usize) -> Option<()> {
        if depth > MAX_DEPTH || self.deadline.expired() {
            return None;
        }
        match node.kind() {
            "attribute_item"
            | "inner_attribute_item"
            | "macro_definition"
            | "macro_invocation"
            | "use_declaration"
            | "extern_crate_declaration"
            | "foreign_mod_item"
            | "metavariable" => return None,
            "block" => owner = self.bodies.get(&node.id()).copied().or(owner),
            "function_item" | "closure_expression" | "async_block" | "gen_block"
            | "const_block" | "const_item" | "static_item" | "mod_item" | "impl_item"
            | "trait_item" | "struct_item" | "enum_item" | "type_item" | "union_item" => {
                owner = None
            }
            "identifier" | "type_identifier" | "shorthand_field_identifier" => {
                let name = &self.text[node.byte_range()];
                if !name.is_ascii() || name.starts_with("r#") || name == "_" {
                    return None;
                }
                if !self.allowed.contains(&node.id()) && self.names.contains_key(name) {
                    self.blocked.insert(name);
                }
            }
            "call_expression" => {
                let callee = node.child_by_field_name("function")?;
                let direct = callee.kind() == "identifier";
                if direct {
                    self.allowed.insert(callee.id());
                }
                if let Some(caller) = owner {
                    if self.calls.len() >= 4096 {
                        return None;
                    }
                    let name = &self.text[callee.byte_range()];
                    let position = callee.start_position();
                    self.calls.push(Call {
                        name,
                        caller: Some(caller),
                        line: position.row + 1,
                        column: position.column,
                        target: if direct {
                            self.names.get(name).copied()
                        } else {
                            None
                        },
                    });
                }
            }
            _ => {}
        }
        for child in node.named_children(&mut node.walk()) {
            self.visit(child, owner, depth + 1)?;
        }
        Some(())
    }
}
