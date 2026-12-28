use super::{Call, Structure, Symbol};
use std::{
    collections::{HashMap, HashSet},
    time::Instant,
};
use tree_sitter::Node;

fn declaration(statement: Node<'_>) -> Option<(Node<'_>, Node<'_>, Node<'_>)> {
    let decl = if statement.kind() == "export_statement" {
        statement.child_by_field_name("declaration")?
    } else {
        statement
    };
    let (name, function) = match decl.kind() {
        "function_declaration" | "generator_function_declaration" => {
            (decl.child_by_field_name("name")?, decl)
        }
        "lexical_declaration"
            if decl.child(0)?.kind() == "const" && decl.named_child_count() == 1 =>
        {
            let binding = decl.named_child(0)?;
            let value = binding.child_by_field_name("value")?;
            if !matches!(value.kind(), "arrow_function" | "function_expression") {
                return None;
            }
            (binding.child_by_field_name("name")?, value)
        }
        _ => return None,
    };
    (name.kind() == "identifier").then_some((name, function, function.child_by_field_name("body")?))
}

fn preview(body: Node<'_>, start: usize, end: usize) -> Vec<usize> {
    if body.kind() != "statement_block" {
        let line = body.start_position().row + 1;
        return (line > start).then_some(line).into_iter().collect();
    }
    let mut cursor = body.walk();
    let lines: Vec<_> = body
        .named_children(&mut cursor)
        .filter(|node| !node.is_extra())
        .map(|node| node.start_position().row + 1)
        .filter(|&line| line > start && line <= end)
        .collect();
    let mut selected: Vec<_> = lines.iter().take(2).copied().collect();
    if let Some(&last) = lines.last() {
        selected.push(last)
    }
    selected.dedup();
    selected
}

pub(super) fn build<'a>(root: Node<'_>, text: &'a str, deadline: Instant) -> Option<Structure<'a>> {
    let mut structure = Structure::default();
    let mut names = HashMap::new();
    let mut owners = HashMap::new();
    let mut allowed = HashSet::new();
    let mut cursor = root.walk();
    for statement in root.named_children(&mut cursor) {
        let Some((id, function, body)) = declaration(statement) else {
            continue;
        };
        let name = &text[id.byte_range()];
        let line = statement.start_position().row + 1;
        let end_line = statement.end_position().row + 1;
        if structure.symbols.len() >= 1024
            || structure
                .symbols
                .last()
                .is_some_and(|prev| prev.end_line >= line)
            || Instant::now() >= deadline
        {
            return None;
        }
        let signature = text[statement.start_byte()..body.start_byte()]
            .trim()
            .lines()
            .map(str::trim)
            .collect::<Vec<_>>()
            .join(" ");
        structure.symbols.push(Symbol {
            name,
            line,
            end_line,
            signature,
            preview: preview(body, line, end_line),
        });
        owners.insert(function.id(), line);
        allowed.insert(id.id());
        names
            .entry(name)
            .and_modify(|target| *target = None)
            .or_insert(Some(line));
    }
    if structure.symbols.is_empty() {
        return None;
    }
    let mut calls = Calls {
        text,
        deadline,
        owners,
        allowed,
        blocked: HashSet::new(),
        items: Vec::new(),
        dynamic: false,
    };
    calls.visit(root, None, 0)?;
    for call in &mut calls.items {
        if !calls.dynamic && !calls.blocked.contains(call.name) {
            call.target = names.get(call.name).copied().flatten();
        }
    }
    structure.calls = calls.items;
    Some(structure)
}

struct Calls<'a> {
    text: &'a str,
    deadline: Instant,
    owners: HashMap<usize, usize>,
    allowed: HashSet<usize>,
    blocked: HashSet<&'a str>,
    items: Vec<Call<'a>>,
    dynamic: bool,
}

impl Calls<'_> {
    fn visit(&mut self, node: Node<'_>, mut owner: Option<usize>, depth: usize) -> Option<()> {
        if depth > 96 || Instant::now() >= self.deadline {
            return None;
        }
        match node.kind() {
            "function_declaration"
            | "generator_function_declaration"
            | "arrow_function"
            | "function_expression"
            | "generator_function"
            | "method_definition" => owner = self.owners.get(&node.id()).copied(),
            "with_statement" => self.dynamic = true,
            "identifier" | "type_identifier" | "shorthand_property_identifier_pattern" => {
                let name = &self.text[node.byte_range()];
                self.dynamic |= name.contains('\\') || name == "eval";
                if !self.allowed.contains(&node.id()) {
                    self.blocked.insert(name);
                }
            }
            "call_expression" => {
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
