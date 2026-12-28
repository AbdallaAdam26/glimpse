use super::{Deadline, Structure, Symbol, calls};
use std::collections::{HashMap, HashSet};
use tree_sitter::Node;

fn javascript(statement: Node<'_>) -> Option<(Node<'_>, Node<'_>)> {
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
    (name.kind() == "identifier").then_some((name, function))
}

fn python(statement: Node<'_>) -> Option<(Node<'_>, Node<'_>)> {
    let function = match statement.kind() {
        "decorated_definition" => statement.child_by_field_name("definition")?,
        "function_definition" => statement,
        _ => return None,
    };
    if function.kind() != "function_definition" {
        return None;
    }
    let name = function.child_by_field_name("name")?;
    Some((name, function))
}

fn preview(body: Node<'_>, start: usize, end: usize) -> Vec<usize> {
    if !matches!(body.kind(), "statement_block" | "block") {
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

mod rust;

fn add_symbol<'a>(
    structure: &mut Structure<'a>,
    statement: Node<'_>,
    (name, name_position): (&'a str, tree_sitter::Point),
    body: Node<'_>,
    header: &str,
    preview_start: usize,
    evidence: super::evidence::Evidence,
) -> Option<()> {
    let line = statement.start_position().row + 1;
    let end_line = statement.end_position().row + 1;
    if structure.symbols.len() >= 1024
        || structure
            .symbols
            .last()
            .is_some_and(|prev| prev.end_line >= line)
    {
        return None;
    }
    structure.symbols.push(Symbol {
        body: body.byte_range(),
        name,
        name_position,
        line,
        end_line,
        bytes: statement.byte_range(),
        signature: header
            .trim()
            .lines()
            .map(str::trim)
            .collect::<Vec<_>>()
            .join(" "),
        evidence,
        preview: preview(body, preview_start, end_line),
    });
    Some(())
}

pub(super) fn build<'a>(
    root: Node<'_>,
    text: &'a str,
    deadline: Deadline<'_>,
    stub: bool,
) -> Option<Structure<'a>> {
    if root.kind() == "source_file" {
        return rust::build(root, text, deadline);
    }
    let is_python = root.kind() == "module";
    let declaration = if is_python { python } else { javascript };
    let mut structure = Structure::default();
    let mut names = HashMap::new();
    let mut owners = HashMap::new();
    let mut allowed = HashSet::new();
    let mut cursor = root.walk();
    for statement in root.named_children(&mut cursor) {
        let Some((id, function)) = declaration(statement) else {
            continue;
        };
        let body = function.child_by_field_name("body")?;
        let name = &text[id.byte_range()];
        let line = statement.start_position().row + 1;
        if is_python && (statement.start_position().column != 0 || body.named_child_count() == 0) {
            return None;
        }
        if deadline.expired() {
            return None;
        }
        let (scope, signature_end, preview_start) = if is_python {
            let colon = function
                .children(&mut function.walk())
                .find(|child| child.kind() == ":")?;
            (body, colon.end_byte(), colon.end_position().row + 1)
        } else {
            (function, body.start_byte(), line)
        };
        add_symbol(
            &mut structure,
            statement,
            (name, id.start_position()),
            body,
            &text[statement.start_byte()..signature_end],
            preview_start,
            if stub {
                Default::default()
            } else {
                super::evidence::Evidence::collect(body, deadline)?
            },
        )?;
        owners.insert(scope.id(), line);
        if !stub && statement.kind() != "decorated_definition" {
            allowed.insert(id.id());
            names
                .entry(name)
                .and_modify(|target| *target = None)
                .or_insert(Some(line));
        }
    }
    if structure.symbols.is_empty() {
        return Some(structure);
    }
    structure.calls = calls::collect(root, text, deadline, owners, allowed, names)?;
    Some(structure)
}
