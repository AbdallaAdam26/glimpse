mod syntax;

use super::{Structure, Symbol};
use syntax::{asynchronous, direct, guard, keyword, short, simple, single, statement};
use tree_sitter::Node;

pub(crate) struct Finding {
    pub label: String,
    pub line: usize,
    pub column: usize,
    pub bytes: usize,
}

fn finding(at: Node<'_>, label: String) -> Finding {
    let position = at.start_position();
    Finding {
        label,
        line: position.row + 1,
        column: position.column,
        bytes: at.byte_range().len(),
    }
}

impl Structure<'_> {
    pub fn insights(&self, symbol: &Symbol<'_>, text: &str) -> Vec<Finding> {
        let mut findings = Vec::new();
        if symbol.body.len() > 8192 || symbol.evidence.truncated || symbol.evidence.sites.is_empty()
        {
            return findings;
        }
        let Some(mut body) = self.tree.as_ref().and_then(|tree| {
            tree.root_node()
                .named_descendant_for_byte_range(symbol.body.start, symbol.body.end)
        }) else {
            return findings;
        };
        while body.byte_range() == symbol.body
            && !matches!(body.kind(), "statement_block" | "block")
        {
            let Some(parent) = body.parent() else {
                return findings;
            };
            body = parent;
        }
        if body.byte_range() != symbol.body
            || !matches!(body.kind(), "statement_block" | "block")
            || body.descendant_count() > 2048
            || body.named_child_count() > 64
        {
            return findings;
        }
        let evidence = &symbol.evidence;
        let mut cursor = body.walk();
        let mut statements = body
            .named_children(&mut cursor)
            .filter(|n| !n.is_extra())
            .map(statement)
            .peekable();
        let is_async = asynchronous(body);
        let mut previous = None;
        let mut saw_guard = false;
        while let Some(node) = statements.next() {
            if let Some((condition, exit)) = guard(node, evidence) {
                if saw_guard {
                    break;
                }
                let Some(test) = short(condition, text) else {
                    break;
                };
                let action = match exit.kind() {
                    "return" => "Guard returns",
                    "throw" => "Throws",
                    "raise" => "Raises",
                    _ => break,
                };
                findings.push(finding(exit, format!("Behavior · {action} if {test}.")));
                if exit.kind() == "return"
                    && let Some(&next) = statements.peek()
                    && let Some((call, awaited)) = direct(next, evidence)
                    && (is_async || awaited.is_none())
                    && let Some(name) = short(call, text)
                {
                    findings.push(finding(
                        call,
                        format!("Strength · The early return skips this call to {name}."),
                    ));
                }
                previous = None;
                saw_guard = true;
                continue;
            }
            let returns = matches!(node.kind(), "return_statement" | "return_expression");
            let Some((call, awaited)) = direct(node, evidence) else {
                if findings.is_empty()
                    && returns
                    && let Some(value) = single(node)
                    && simple(value)
                    && let Some(value) = short(value, text)
                    && let Some(token) = keyword(node, evidence)
                {
                    findings.push(finding(token, format!("Behavior · Returns {value}.")));
                }
                break;
            };
            let Some(name) = short(call, text) else { break };
            if let Some(token) = awaited {
                if !is_async {
                    break;
                }
                if let Some((first, prior)) = previous {
                    let behavior = if prior == name {
                        format!("Behavior · Awaits two calls to {name} in sequence.")
                    } else {
                        format!("Behavior · Awaits {prior} before {name}.")
                    };
                    findings.push(finding(first, behavior));
                    findings.push(finding(
                        token,
                        "Tradeoff · Waiting for each call in turn can add latency.".into(),
                    ));
                    break;
                }
                previous = Some((token, name));
            } else {
                previous = None;
            }
            if returns {
                break;
            }
        }
        findings
    }
}

#[cfg(test)]
mod tests;
