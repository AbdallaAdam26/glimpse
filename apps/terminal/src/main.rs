#[cfg(unix)]
mod browser;
mod display;
#[cfg(unix)]
mod help;
#[cfg(unix)]
mod input;
#[cfg(unix)]
mod language;
#[cfg(unix)]
mod menu;
#[cfg(unix)]
mod palette;
#[cfg(unix)]
mod terminal;
#[cfg(unix)]
mod viewer;

use glimpse_core::{SOURCE_LIMIT, read_text};
use std::{
    env,
    fs::File,
    io::{self, Write},
    path::Path,
    process::ExitCode,
};

const USAGE: &str = "Usage: glimpse-terminal [--plain] [--] <path>";

fn open(path: &Path) -> io::Result<String> {
    read_text(&open_file(path)?, SOURCE_LIMIT)
}

fn open_file(path: &Path) -> io::Result<File> {
    let path = path.canonicalize()?;
    if path.is_dir() {
        return Err(io::Error::other(
            "Folders require an interactive Unix terminal.",
        ));
    }
    if !path.is_file() {
        return Err(io::Error::other("Expected a regular file."));
    }
    #[cfg(unix)]
    let file = {
        use rustix::fs::{Mode, OFlags, open};
        File::from(open(
            path,
            OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK,
            Mode::empty(),
        )?)
    };
    #[cfg(not(unix))]
    let file = File::open(path)?;
    Ok(file)
}

fn run() -> io::Result<()> {
    let mut args = env::args_os().skip(1).peekable();
    if args.next_if(|s| s == "--help" || s == "-h").is_some() {
        return writeln!(
            io::stdout(),
            "{USAGE}\nPress Ctrl+K for commands or ? for keyboard help. Arrows or hjkl to scroll, / to search, n/N to repeat, r to reload, q to quit.\nGo to line with :42 and Enter. Backspace edits, Esc cancels, u or Backspace goes back, U goes forward.\nFolders: i Reading guide, Ctrl+P Quick Open, Ctrl+F Find in Files, Ctrl+T Workspace Symbols, Enter open, h parent, p pin/unpin, P pins, r refresh, q back from file or quit folder.\nJS/TS/Python/Rust: f fold/unfold, z isolate, 1–4 density, -/+ Preview lines (1–5), @ symbols, [/] previous/next, u back.\nJS/TS/Python/Rust: i context, s insights, c callers, t call paths, d local definition."
        );
    }
    let plain = args.next_if(|s| s == "--plain").is_some();
    args.next_if(|s| s == "--");
    let Some(arg) = args.next().filter(|_| args.next().is_none()) else {
        return Err(io::Error::other(USAGE));
    };
    let path = Path::new(&arg);
    let contextual = |err| io::Error::other(format!("{}: {err}", path.display()));
    #[cfg(unix)]
    {
        use std::io::IsTerminal;
        if !plain
            && io::stdin().is_terminal()
            && io::stdout().is_terminal()
            && env::var_os("TERM").is_none_or(|term| term != "dumb")
        {
            if path.is_dir() {
                return terminal::browse(browser::Browser::new(path).map_err(contextual)?);
            }
            let file = open_file(path).map_err(contextual)?;
            let text = read_text(&file, SOURCE_LIMIT).map_err(contextual)?;
            return terminal::run(path, file, text);
        }
    }
    #[cfg(not(unix))]
    let _ = plain;
    let text = open(path).map_err(contextual)?;
    let mut out = io::BufWriter::new(io::stdout().lock());
    for (index, line) in text.lines().enumerate() {
        writeln!(out, "{:>6}  {}", index + 1, display::escape(line))?;
    }
    out.flush()
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) if err.kind() == io::ErrorKind::BrokenPipe => ExitCode::SUCCESS,
        Err(err) => {
            let _ = writeln!(
                io::stderr(),
                "glimpse: {}",
                display::escape(&err.to_string())
            );
            ExitCode::FAILURE
        }
    }
}
