use super::{Call, Deadline};
use std::collections::{HashMap, HashSet};
use tree_sitter::Node;

pub(super) fn collect<'a>(
    root: Node<'_>,
    text: &'a str,
    deadline: Deadline<'_>,
    owners: HashMap<usize, usize>,
    allowed: HashSet<usize>,
    names: HashMap<&'a str, Option<usize>>,
) -> Option<Vec<Call<'a>>> {
    let mut calls = Calls {
        text,
        deadline,
        owners,
        allowed,
        blocked: HashSet::new(),
        items: Vec::new(),
        dynamic: false,
        python: root.kind() == "module",
    };
    calls.visit(root, None, 0)?;
    if calls.python {
        calls.items.retain(|call| call.caller.is_some());
    }
    for call in &mut calls.items {
        if !calls.dynamic && !calls.blocked.contains(call.name) {
            call.target = names.get(call.name).copied().flatten();
        }
    }
    Some(calls.items)
}

struct Calls<'a, 'clock> {
    text: &'a str,
    deadline: Deadline<'clock>,
    owners: HashMap<usize, usize>,
    allowed: HashSet<usize>,
    blocked: HashSet<&'a str>,
    items: Vec<Call<'a>>,
    dynamic: bool,
    python: bool,
}

impl Calls<'_, '_> {
    fn visit(&mut self, node: Node<'_>, mut owner: Option<usize>, depth: usize) -> Option<()> {
        if depth > super::MAX_DEPTH || self.deadline.expired() {
            return None;
        }
        match node.kind() {
            "function_declaration"
            | "generator_function_declaration"
            | "arrow_function"
            | "function_expression"
            | "generator_function"
            | "method_definition" => owner = self.owners.get(&node.id()).copied(),
            "function_definition" | "class_definition" | "lambda" | "decorator" if self.python => {
                owner = None
            }
            "block" => owner = self.owners.get(&node.id()).copied().or(owner),
            "wildcard_import" | "exec_statement" => self.dynamic = true,
            "with_statement" if !self.python => self.dynamic = true,
            "identifier" | "type_identifier" | "shorthand_property_identifier_pattern" => {
                let name = &self.text[node.byte_range()];
                self.dynamic |= name.contains('\\') || name == "eval";
                self.dynamic |= self.python
                    && (!name.is_ascii() || matches!(name, "exec" | "globals" | "locals" | "vars"));
                if !self.allowed.contains(&node.id()) {
                    self.blocked.insert(name);
                }
            }
            "call_expression" | "call" => {
                if self.items.len() >= 4096 {
                    return None;
                }
                let callee = node.child_by_field_name("function")?;
                let name = &self.text[callee.byte_range()];
                if callee.kind() == "identifier" {
                    self.allowed.insert(callee.id());
                }
                let position = callee.start_position();
                self.items.push(Call {
                    name,
                    caller: owner,
                    line: position.row + 1,
                    column: position.column,
                    target: None,
                });
            }
            _ => {}
        }
        let mut cursor = node.walk();
        for child in node.named_children(&mut cursor) {
            self.visit(child, owner, depth + 1)?;
        }
        Some(())
    }
}
