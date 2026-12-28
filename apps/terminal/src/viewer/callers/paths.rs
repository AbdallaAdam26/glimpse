use super::{Callers, Kind, Site};
use crate::language::{Call, Structure, Symbol};

const DECLARATIONS: usize = 8;
const LINKS: usize = 12;

struct Edge<'a> {
    call: Call<'a>,
    parent: Option<usize>,
    marker: &'static str,
}

#[derive(Default)]
struct Tree<'a> {
    edges: Vec<Edge<'a>>,
    partial: bool,
    truncated: bool,
}

impl<'a> Tree<'a> {
    fn collect(index: &Structure<'a>, root: usize) -> Self {
        let mut tree = Tree {
            partial: index.links_unavailable,
            ..Self::default()
        };
        let mut seen = vec![root];
        let mut frontier = vec![(root, None)];
        for _ in 0..2 {
            let mut next = Vec::new();
            for (from, parent) in frontier {
                for &call in index.calls.iter().filter(|c| c.caller == Some(from)) {
                    let Some(to) = call.target else {
                        tree.partial = true;
                        continue;
                    };
                    let known = seen.contains(&to);
                    if tree.edges.len() == LINKS || (!known && seen.len() == DECLARATIONS) {
                        tree.truncated = true;
                        continue;
                    }
                    let marker = if !known {
                        seen.push(to);
                        next.push((to, Some(tree.edges.len())));
                        ""
                    } else if tree.reaches(to, from) {
                        "cycle "
                    } else {
                        "shared "
                    };
                    tree.edges.push(Edge {
                        call,
                        parent,
                        marker,
                    });
                }
            }
            frontier = next;
        }
        tree
    }

    fn reaches(&self, start: usize, goal: usize) -> bool {
        let mut reached = vec![start];
        let mut next = 0;
        while let Some(&line) = reached.get(next) {
            if line == goal {
                return true;
            }
            for edge in &self.edges {
                if edge.call.caller == Some(line)
                    && let Some(target) = edge.call.target
                    && !reached.contains(&target)
                {
                    reached.push(target);
                }
            }
            next += 1;
        }
        false
    }

    fn rows(&self, parent: Option<usize>, indent: &str, sites: &mut Vec<Site<'a>>) {
        let mut children = self
            .edges
            .iter()
            .enumerate()
            .filter(|(_, edge)| edge.parent == parent)
            .peekable();
        while let Some((id, edge)) = children.next() {
            let last = children.peek().is_none();
            let branch = if last { "└─" } else { "├─" };
            let call = edge.call;
            sites.push(Site {
                direction: format!("{indent}{branch} {}", edge.marker).into(),
                name: call.name.into(),
                line: call.line,
                column: call.column,
                bytes: call.name.len(),
            });
            if parent.is_none() {
                self.rows(Some(id), if last { "   " } else { "│  " }, sites);
            }
        }
    }
}

pub(super) fn tree<'a>(index: &Structure<'a>, root: &Symbol<'a>) -> Callers<'a> {
    let tree = Tree::collect(index, root.line);
    let mut sites = Vec::with_capacity(tree.edges.len());
    tree.rows(None, "", &mut sites);
    let partial = if tree.partial { "Partial · " } else { "" };
    let truncated = if tree.truncated { "Truncated · " } else { "" };
    Callers {
        title: format!(
            "{truncated}{partial}Call paths · {} L{} · 2 hops",
            root.name, root.line
        ),
        kind: Kind::Paths,
        sites,
        selected: 0,
    }
}
