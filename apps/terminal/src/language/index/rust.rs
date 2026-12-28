mod links;

use super::{Deadline, Node, Structure, add_symbol};

pub(super) fn build<'a>(
    root: Node<'_>,
    text: &'a str,
    deadline: Deadline<'_>,
) -> Option<Structure<'a>> {
    let mut structure = Structure::default();
    visit(root, text, deadline, 0, true, &mut structure)?;
    if let Some(calls) = links::collect(root, text, deadline) {
        structure.calls = calls;
    } else {
        structure.links_unavailable = true;
    }
    Some(structure)
}

fn visit<'a>(
    node: Node<'_>,
    text: &'a str,
    deadline: Deadline<'_>,
    depth: usize,
    eligible: bool,
    structure: &mut Structure<'a>,
) -> Option<()> {
    if depth > super::super::MAX_DEPTH || deadline.expired() {
        return None;
    }
    if eligible && node.kind() == "function_item" {
        let name = node.child_by_field_name("name")?;
        let body = node.child_by_field_name("body")?;
        add_symbol(
            structure,
            node,
            (&text[name.byte_range()], name.start_position()),
            body,
            &text[node.start_byte()..body.start_byte()],
            body.start_position().row + 1,
            super::super::evidence::Evidence::collect(body, deadline)?,
        )?;
    }
    let items = eligible
        && matches!(
            node.kind(),
            "source_file" | "mod_item" | "impl_item" | "declaration_list"
        );
    let mut cursor = node.walk();
    for child in node.named_children(&mut cursor) {
        visit(child, text, deadline, depth + 1, items, structure)?;
    }
    Some(())
}
