use super::super::evidence::Evidence;
use tree_sitter::Node;

pub(super) fn single(node: Node<'_>) -> Option<Node<'_>> {
    if node.named_child_count() != 1 {
        return None;
    }
    node.named_child(0).filter(|n| !n.is_extra())
}

pub(super) fn statement(node: Node<'_>) -> Node<'_> {
    if node.kind() == "expression_statement" {
        single(node).unwrap_or(node)
    } else {
        node
    }
}

pub(super) fn simple(node: Node<'_>) -> bool {
    matches!(
        node.kind(),
        "identifier"
            | "undefined"
            | "null"
            | "none"
            | "true"
            | "false"
            | "boolean_literal"
            | "number"
            | "integer"
            | "integer_literal"
            | "float"
            | "float_literal"
    )
}

pub(super) fn short<'a>(node: Node<'_>, text: &'a str) -> Option<&'a str> {
    let value = text.get(node.byte_range())?;
    (value.len() <= 48 && !value.contains(['\n', '\r', '\\'])).then_some(value)
}

pub(super) fn keyword<'a>(node: Node<'a>, evidence: &Evidence) -> Option<Node<'a>> {
    node.children(&mut node.walk()).find(|child| {
        let p = child.start_position();
        !child.is_named()
            && evidence
                .sites
                .iter()
                .any(|s| s.line == p.row + 1 && s.column == p.column && s.keyword == child.kind())
    })
}

pub(super) fn guard<'a>(branch: Node<'a>, evidence: &Evidence) -> Option<(Node<'a>, Node<'a>)> {
    if !matches!(branch.kind(), "if_statement" | "if_expression")
        || branch.child_by_field_name("alternative").is_some()
    {
        return None;
    }
    let mut test = branch.child_by_field_name("condition")?;
    if test.kind() == "parenthesized_expression" {
        test = single(test)?;
    }
    match test.kind() {
        "identifier" => {}
        "call_expression" if branch.kind() == "if_expression" => {
            let field = test.child_by_field_name("function")?;
            if field.kind() != "field_expression"
                || field.child_by_field_name("value")?.kind() != "identifier"
                || field.child_by_field_name("field")?.kind() != "field_identifier"
                || test.child_by_field_name("arguments")?.child_count() != 2
            {
                return None;
            }
        }
        "unary_expression" | "not_operator"
            if matches!(test.child(0)?.kind(), "!" | "not")
                && single(test)?.kind() == "identifier" => {}
        "binary_expression" | "comparison_operator"
            if test.child_count() == 3
                && matches!(
                    test.child(1)?.kind(),
                    "==" | "===" | "!=" | "!==" | ">" | "<" | ">=" | "<=" | "is" | "is not"
                )
                && (test.child(0)?.kind() == "identifier"
                    || test.child(2)?.kind() == "identifier")
                && simple(test.child(0)?)
                && simple(test.child(2)?) => {}
        _ => return None,
    }
    let mut exit = branch.child_by_field_name("consequence")?;
    if matches!(exit.kind(), "block" | "statement_block") {
        exit = statement(single(exit)?);
    }
    if !matches!(
        exit.kind(),
        "return_statement" | "return_expression" | "throw_statement" | "raise_statement"
    ) {
        return None;
    }
    let token = keyword(exit, evidence)?;
    if token.kind() == "return" && exit.named_child_count() != 0 && !simple(single(exit)?) {
        return None;
    }
    Some((test, token))
}

pub(super) fn asynchronous(body: Node<'_>) -> bool {
    let Some(function) = body.parent() else {
        return false;
    };
    function.children(&mut function.walk()).any(|child| {
        child.kind() == "async"
            || (child.kind() == "function_modifiers"
                && child
                    .children(&mut child.walk())
                    .any(|n| n.kind() == "async"))
    })
}

pub(super) fn direct<'a>(
    node: Node<'a>,
    evidence: &Evidence,
) -> Option<(Node<'a>, Option<Node<'a>>)> {
    let mut value = match node.kind() {
        "lexical_declaration" | "variable_declaration" => {
            let binding = single(node)?;
            if binding.child_by_field_name("name")?.kind() != "identifier" {
                return None;
            }
            binding.child_by_field_name("value")?
        }
        "let_declaration"
            if node.child_by_field_name("pattern")?.kind() == "identifier"
                && node.child_by_field_name("alternative").is_none() =>
        {
            node.child_by_field_name("value")?
        }
        "assignment" if node.child_by_field_name("left")?.kind() == "identifier" => {
            node.child_by_field_name("right")?
        }
        "return_statement" | "return_expression" => single(node)?,
        _ => node,
    };
    if value.kind() == "try_expression" {
        value = single(value)?;
    }
    let mut awaited = None;
    if matches!(value.kind(), "await" | "await_expression") {
        awaited = Some(keyword(value, evidence)?);
        value = single(value)?;
    }
    if !matches!(value.kind(), "call" | "call_expression") || value.child_count() != 2 {
        return None;
    }
    let callee = value.child_by_field_name("function")?;
    let args = value.child_by_field_name("arguments")?;
    if callee.kind() != "identifier"
        || !matches!(args.kind(), "arguments" | "argument_list")
        || !args.named_children(&mut args.walk()).all(simple)
    {
        return None;
    }
    Some((callee, awaited))
}
