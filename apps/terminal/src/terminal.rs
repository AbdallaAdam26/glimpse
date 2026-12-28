use crate::{input, viewer::Viewer};
use rustix::termios::{self, OptionalActions, SpecialCodeIndex, Termios};
use signal_hook::{
    consts::{SIGHUP, SIGINT, SIGQUIT, SIGTERM},
    flag,
};
use std::{
    io::{self, Write},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

struct Screen(Termios);

impl Screen {
    fn enter() -> io::Result<Self> {
        let original = termios::tcgetattr(io::stdin())?;
        let mut raw = original.clone();
        raw.make_raw();
        raw.special_codes[SpecialCodeIndex::VMIN] = 0;
        raw.special_codes[SpecialCodeIndex::VTIME] = 1;
        let guard = Self(original);
        termios::tcsetattr(io::stdin(), OptionalActions::Now, &raw)?;
        output("\x1b[?1049h\x1b[?25l")?;
        Ok(guard)
    }
}

impl Drop for Screen {
    fn drop(&mut self) {
        let _ = termios::tcsetattr(io::stdin(), OptionalActions::Flush, &self.0);
        let _ = output("\x1b[0m\x1b[?25h\x1b[?1049l");
    }
}

fn output(frame: &str) -> io::Result<()> {
    let mut stdout = io::stdout().lock();
    stdout.write_all(frame.as_bytes())?;
    stdout.flush()
}

pub fn run(path: &str, text: &str) -> io::Result<()> {
    let stop = Arc::new(AtomicBool::new(false));
    for signal in [SIGHUP, SIGINT, SIGTERM, SIGQUIT] {
        flag::register(signal, stop.clone())?;
    }
    let mut viewer = Viewer::new(path, text);
    let _screen = Screen::enter()?;
    let mut last = None;
    while !stop.load(Ordering::Relaxed) {
        let size = termios::tcgetwinsize(io::stdout())?;
        let width = usize::from(size.ws_col).max(1);
        let height = usize::from(size.ws_row).max(1);
        if last != Some((width, height)) {
            output(&viewer.frame(path, width, height))?;
            last = Some((width, height));
        }
        if let Some(key) = input::read()? {
            if !viewer.handle(key, height.saturating_sub(2).max(1)) {
                break;
            }
            last = None;
        }
    }
    Ok(())
}
