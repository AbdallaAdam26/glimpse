use super::{Deadline, MAX_DEPTH};
use tree_sitter::Node;

const LIMIT: usize = 32;

#[derive(Debug)]
pub struct Site {
    pub keyword: &'static str,
    pub guard: bool,
    pub line: usize,
    pub column: usize,
}

#[derive(Debug, Default)]
pub struct Evidence {
    pub sites: Vec<Site>,
    pub truncated: bool,
}

fn skip(kind: &str) -> bool {
    matches!(
        kind,
        "function_declaration"
            | "generator_function_declaration"
            | "function_expression"
            | "generator_function"
            | "arrow_function"
            | "method_definition"
            | "class"
            | "class_declaration"
            | "abstract_class_declaration"
            | "function_definition"
            | "decorated_definition"
            | "class_definition"
            | "lambda"
            | "generator_expression"
            | "list_comprehension"
            | "dictionary_comprehension"
            | "set_comprehension"
            | "function_item"
            | "closure_expression"
            | "async_block"
            | "gen_block"
            | "const_block"
            | "const_item"
            | "static_item"
            | "impl_item"
            | "trait_item"
            | "mod_item"
            | "macro_definition"
            | "macro_invocation"
            | "token_tree"
            | "string"
            | "template_string"
            | "string_literal"
            | "raw_string_literal"
            | "regex"
    )
}

impl Evidence {
    pub(super) fn collect(body: Node<'_>, deadline: Deadline<'_>) -> Option<Self> {
        let mut result = Self::default();
        result.visit(body, deadline, 0, false)?;
        Some(result)
    }

    fn visit(
        &mut self,
        node: Node<'_>,
        deadline: Deadline<'_>,
        depth: usize,
        guard: bool,
    ) -> Option<()> {
        if depth > MAX_DEPTH || deadline.expired() {
            return None;
        }
        let kind = node.kind();
        if node.is_extra() || skip(kind) {
            return Some(());
        }
        let consequence = if matches!(kind, "if_statement" | "if_expression")
            && node.child_by_field_name("alternative").is_none()
        {
            node.child_by_field_name("consequence")
        } else {
            None
        };
        let single = guard
            && matches!(kind, "block" | "statement_block" | "expression_statement")
            && node
                .named_children(&mut node.walk())
                .take_while(|_| !deadline.expired())
                .filter(|child| !child.is_extra())
                .take(2)
                .count()
                == 1;
        let mut cursor = node.walk();
        for child in node.children(&mut cursor) {
            if self.truncated {
                break;
            }
            if child.is_named() {
                self.visit(
                    child,
                    deadline,
                    depth + 1,
                    single || Some(child) == consequence,
                )?;
                continue;
            }
            let keyword = match (kind, child.kind()) {
                ("return_statement" | "return_expression", "return") => "return",
                ("throw_statement", "throw") => "throw",
                ("raise_statement", "raise") => "raise",
                ("await" | "await_expression", "await") => "await",
                _ => continue,
            };
            if self.sites.len() == LIMIT {
                self.truncated = true;
                break;
            }
            let position = child.start_position();
            self.sites.push(Site {
                keyword,
                guard: guard && keyword == "return",
                line: position.row + 1,
                column: position.column,
            });
        }
        Some(())
    }
}

#[cfg(test)]
mod tests;
