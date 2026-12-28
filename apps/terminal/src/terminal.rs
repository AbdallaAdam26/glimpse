use crate::{
    browser::{Action, Browser},
    input::{self, Key},
    viewer::Viewer,
};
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
        let _ = termios::tcsetattr(io::stdin(), OptionalActions::Now, &self.0);
        let _ = termios::tcflush(io::stdin(), termios::QueueSelector::IFlush);
        let _ = output("\x1b[0m\x1b[?25h\x1b[?1049l");
    }
}

fn output(frame: &str) -> io::Result<()> {
    let mut stdout = io::stdout().lock();
    stdout.write_all(frame.as_bytes())?;
    stdout.flush()
}

fn start() -> io::Result<(Screen, Arc<AtomicBool>)> {
    let stop = Arc::new(AtomicBool::new(false));
    for signal in [SIGHUP, SIGINT, SIGTERM, SIGQUIT] {
        flag::register(signal, stop.clone())?;
    }
    Ok((Screen::enter()?, stop))
}

fn next(
    stop: &AtomicBool,
    mut frame: impl FnMut(usize, usize) -> String,
) -> io::Result<(Key, usize)> {
    let mut last = None;
    while !stop.load(Ordering::Relaxed) {
        let size = termios::tcgetwinsize(io::stdout())?;
        let width = usize::from(size.ws_col).max(1);
        let height = usize::from(size.ws_row).max(1);
        if last != Some((width, height)) {
            output(&frame(width, height))?;
            last = Some((width, height));
        }
        if let Some(key) = input::read()? {
            return Ok((key, height.saturating_sub(2).max(1)));
        }
    }
    Ok((Key::Quit, 1))
}

fn view(
    stop: &AtomicBool,
    path: &str,
    mut text: String,
    nested: bool,
    hit: Option<(usize, usize, String)>,
    reload: impl Fn() -> io::Result<String>,
) -> io::Result<bool> {
    let color = crate::display::color_enabled();
    let mut viewer = Viewer::new(path, &text, color);
    viewer.from_folder = nested;
    if let Some(hit) = hit {
        viewer.focus_match(hit);
    }
    loop {
        let (key, rows) = next(stop, |w, h| viewer.frame(path, w, h))?;
        if viewer.wants_reload(&key) {
            if let Some((fresh, position)) = viewer.reload(reload()) {
                drop(viewer);
                text = fresh;
                viewer = Viewer::new(path, &text, color);
                viewer.from_folder = nested;
                viewer.restore(position);
            }
            continue;
        }
        let back = key == Key::Char('q');
        if !viewer.handle(key, rows) {
            return Ok(nested && back);
        }
    }
}

pub fn run(path: &std::path::Path, file: std::fs::File, text: String) -> io::Result<()> {
    let (_screen, stop) = start()?;
    view(&stop, &path.to_string_lossy(), text, false, None, || {
        crate::browser::reload_direct(path, &file)
    })
    .map(|_| ())
}

pub fn browse(mut browser: Browser) -> io::Result<()> {
    let (_screen, stop) = start()?;
    loop {
        let (key, rows) = next(&stop, |w, h| browser.frame(w, h))?;
        match browser.handle(key, rows) {
            Action::Quit => return Ok(()),
            Action::Stay => {}
            Action::View(mut source, text) => {
                if !view(&stop, &source.label, text, true, source.hit.take(), || {
                    source.reload(&browser)
                })? {
                    return Ok(());
                }
            }
        }
    }
}
