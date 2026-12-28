pub enum Topic {
    Reader { indexed: bool, nested: bool },
    Isolation { nested: bool },
    Folder,
    Guide,
    Pins,
    Calls { context: bool },
    Paths,
    Insights,
}

pub(super) type Line = (&'static str, &'static str);

const MOVE: &[Line] = &[
    ("", "Movement"),
    ("↑ ↓ or k j", "Previous or next row"),
    ("PgUp / PgDn", "Page up or down (b / Space)"),
    ("g / G", "First or last row (Home / End)"),
];

impl Topic {
    pub(super) fn lines(self) -> (&'static str, Vec<Line>) {
        let mut lines = Vec::new();
        let title = match self {
            Self::Reader { indexed, nested } => {
                lines.extend([
                    ("", "Find and jump"),
                    ("/", "Search text, Enter to find"),
                    ("n / N", "Next or previous match"),
                    ("Esc", "Clear search and pan"),
                    (":", "Type a line, then Enter"),
                    ("u / Backspace", "Return from a jump"),
                    ("U", "Go forward after going back"),
                ]);
                if indexed {
                    lines.extend([
                        ("", "Functions"),
                        ("@", "Filter symbols and jump"),
                        ("[ / ]", "Previous or next symbol"),
                        ("f", "Fold or unfold function"),
                        ("z", "Isolate function source"),
                        ("i", "Function context and syntax"),
                        ("c", "Incoming callers"),
                        ("t", "Outgoing call paths, two hops"),
                        ("s", "Local source insights"),
                        ("d", "Follow local definition"),
                        ("", "Reading levels"),
                        ("1 / 2", "Outline / Signatures"),
                        ("3 / 4", "Preview / Source"),
                        ("- / + or =", "Preview body lines (1–5)"),
                    ]);
                }
                lines.extend_from_slice(MOVE);
                lines.extend([
                    ("← → or h l", "Pan left or right"),
                    ("0", "Reset pan"),
                    ("", "File"),
                    ("r", "Reload from disk"),
                    ("q", if nested { "Back to folder" } else { "Quit" }),
                ]);
                "Reader help"
            }
            Self::Isolation { nested } => {
                lines.extend([
                    ("", "Isolated source"),
                    ("z / Esc", "Return to previous view"),
                    ("/", "Search this function only"),
                    ("n / N", "Next or previous match"),
                ]);
                lines.extend_from_slice(MOVE);
                lines.extend([
                    ("← → or h l", "Pan left or right"),
                    ("0", "Reset pan"),
                    ("q", if nested { "Back to folder" } else { "Quit" }),
                ]);
                "Isolation help"
            }
            Self::Folder => {
                lines.extend([
                    ("", "Browse"),
                    ("Enter / → / l", "Open file or folder"),
                    ("← / h / Esc", "Parent folder (Backspace)"),
                    ("/", "Filter current names"),
                    ("i", "Reading guide for the root"),
                    ("Ctrl+P", "Quick Open across root"),
                    ("Ctrl+F", "Find in Files, Enter searches"),
                    ("Ctrl+T", "Workspace Symbols, Enter searches"),
                    ("r", "Refresh listing"),
                    ("", "Pins"),
                    ("p", "Pin or unpin file"),
                    ("P", "Show pinned files"),
                ]);
                lines.extend_from_slice(MOVE);
                "Folder help"
            }
            Self::Guide => {
                lines.extend([
                    ("", "Reading guide"),
                    ("↑ ↓ or k j", "Select a suggested file"),
                    ("Enter", "Open the selected file"),
                    ("i / Esc / q", "Back to folder"),
                    ("Partial", "Scan or README limited"),
                ]);
                "Reading guide help"
            }
            Self::Pins => {
                lines.extend([
                    ("", "Pinned files"),
                    ("Enter / → / l", "Open selected file"),
                    ("/", "Filter pinned paths"),
                    ("p", "Unpin selected file"),
                    ("P / Esc / q", "Back to folder"),
                    ("← / h", "Back to folder (Backspace)"),
                ]);
                lines.extend_from_slice(MOVE);
                "Pins help"
            }
            Self::Insights => {
                lines.extend([
                    ("", "Source insights"),
                    ("Enter", "Reveal the selected source site"),
                    ("u", "Return after a jump"),
                    ("s / Esc / q", "Close insights"),
                ]);
                lines.extend_from_slice(MOVE);
                "Insights help"
            }
            Self::Paths => {
                lines.extend([
                    ("", "Outgoing calls, two hops"),
                    ("Enter", "Jump to the selected call site"),
                    ("u", "Return after a jump"),
                    ("t / Esc / q", "Close paths"),
                    ("cycle", "Link closes a cycle"),
                    ("shared", "Declaration already listed"),
                    ("Partial", "Some calls unresolved or unavailable"),
                    ("Truncated", "Limit of 8 declarations or 12 links"),
                ]);
                lines.extend_from_slice(MOVE);
                "Call paths help"
            }
            Self::Calls { context } => {
                lines.extend([
                    (
                        "",
                        if context {
                            "Calls and syntax sites"
                        } else {
                            "Call sites"
                        },
                    ),
                    ("Enter", "Jump to selected site"),
                    if context {
                        ("i / Esc / q", "Close context")
                    } else {
                        ("c / Esc / q", "Close callers")
                    },
                ]);
                lines.extend_from_slice(MOVE);
                if context {
                    "Context help"
                } else {
                    "Callers help"
                }
            }
        };
        if matches!(
            self,
            Self::Reader { .. } | Self::Folder | Self::Pins | Self::Isolation { .. }
        ) {
            lines.push(("Ctrl+K", "Command palette"));
        }
        lines.push(("", "Exit"));
        if matches!(self, Self::Folder) {
            lines.push(("q", "Quit"));
        }
        lines.extend([("Q", "Quit"), ("Ctrl-C / Ctrl-D", "Quit even in a prompt")]);
        (title, lines)
    }
}
