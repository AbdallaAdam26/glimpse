mod paths;
mod render;

use super::Viewer;
use crate::input::Key;
use std::borrow::Cow;

#[derive(PartialEq, Eq, Clone, Copy)]
pub(super) enum Kind {
    Incoming,
    Context,
    Paths,
    Insights,
}

struct Site<'a> {
    direction: Cow<'static, str>,
    name: Cow<'a, str>,
    line: usize,
    column: usize,
    bytes: usize,
}

pub(super) struct Callers<'a> {
    title: String,
    pub(super) kind: Kind,
    sites: Vec<Site<'a>>,
    selected: usize,
}

impl Viewer<'_> {
    pub(super) fn show_callers(&mut self, kind: Kind) {
        let Some(reading) = &self.reading else {
            self.notice = Some("No indexed functions".into());
            return;
        };
        let row = reading
            .rows
            .get(self.position())
            .map_or(self.row, |r| r.source);
        let symbols = &reading.index.symbols;
        let Some(symbol) = reading.symbol(row) else {
            self.notice = Some("No function on this line".into());
            return;
        };
        if kind == Kind::Insights {
            let sites = reading
                .index
                .insights(symbol, self.text)
                .into_iter()
                .map(|fact| Site {
                    direction: "".into(),
                    name: fact.label.into(),
                    line: fact.line,
                    column: fact.column,
                    bytes: fact.bytes,
                })
                .collect();
            self.callers = Some(Callers {
                title: format!(
                    "Source insights · {} L{}–{}",
                    symbol.name, symbol.line, symbol.end_line
                ),
                kind,
                sites,
                selected: 0,
            });
            return;
        }
        if kind == Kind::Paths {
            self.callers = Some(paths::tree(&reading.index, symbol));
            return;
        }
        let context = kind == Kind::Context;
        let title = if context {
            let prefix = if symbol.evidence.truncated {
                "[syntax limited] "
            } else {
                ""
            };
            format!(
                "{prefix}L{}–{}  {}",
                symbol.line, symbol.end_line, symbol.signature
            )
        } else {
            format!(" Callers of {}", symbol.name)
        };
        let mut sites = Vec::new();
        for &call in &reading.index.calls {
            let (Some(caller), Some(target)) = (call.caller, call.target) else {
                continue;
            };
            let (direction, name) = if target == symbol.line {
                let Ok(index) = symbols.binary_search_by_key(&caller, |s| s.line) else {
                    continue;
                };
                let direction = if !context {
                    " "
                } else if caller == target {
                    "self "
                } else {
                    "in  "
                };
                (direction, symbols[index].name)
            } else if context && caller == symbol.line {
                ("out ", call.name)
            } else {
                continue;
            };
            sites.push(Site {
                direction: direction.into(),
                name: name.into(),
                line: call.line,
                column: call.column,
                bytes: call.name.len(),
            });
        }
        if context {
            sites.extend(symbol.evidence.sites.iter().map(|site| Site {
                direction: if site.guard { "guard " } else { "" }.into(),
                name: site.keyword.into(),
                line: site.line,
                column: site.column,
                bytes: site.keyword.len(),
            }));
        }
        if sites.is_empty() && !context {
            self.notice = Some("No resolved local callers".into());
        } else {
            self.callers = Some(Callers {
                title,
                kind,
                sites,
                selected: 0,
            });
        }
    }

    pub(super) fn handle_callers(&mut self, key: Key, page: usize) -> bool {
        let Some(mut list) = self.callers.take() else {
            return true;
        };
        let last = list.sites.len().saturating_sub(1);
        let toggle = match list.kind {
            Kind::Incoming => 'c',
            Kind::Context => 'i',
            Kind::Paths => 't',
            Kind::Insights => 's',
        };
        let selected = &mut list.selected;
        match key {
            Key::Escape | Key::Char('q') => return true,
            Key::Char(c) if c == toggle => return true,
            Key::Char('Q') => return false,
            Key::Down | Key::Char('j') => *selected = (*selected + 1).min(last),
            Key::Up | Key::Char('k') => *selected = selected.saturating_sub(1),
            Key::PageDown | Key::Char(' ') => *selected = (*selected + page).min(last),
            Key::PageUp | Key::Char('b') => *selected = selected.saturating_sub(page),
            Key::Home | Key::Char('g') => *selected = 0,
            Key::End | Key::Char('G') => *selected = last,
            Key::Enter if !list.sites.is_empty() => {
                let site = &list.sites[*selected];
                self.notice = None;
                self.jump(site.line - 1, site.column, site.bytes);
                return true;
            }
            _ => {}
        }
        self.callers = Some(list);
        true
    }
}
