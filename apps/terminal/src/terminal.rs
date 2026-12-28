use crate::{
    browser::{Action, Browser, Destination, Resume},
    input::{self, Key},
    viewer::{Place, Viewer},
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

const DEFAULT_PREVIEW_LINES: usize = 3;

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
    destination: Option<Destination>,
    preview_lines: &mut usize,
    reload: impl Fn() -> io::Result<String>,
) -> io::Result<Option<(Place, String)>> {
    let color = crate::display::color_enabled();
    let mut viewer = Viewer::new(path, &text, color, *preview_lines);
    let nested = destination.is_some();
    viewer.from_folder = nested;
    match destination {
        Some(Destination::Match(hit)) => viewer.focus_match(hit),
        Some(Destination::Resume(place)) => viewer.resume(place),
        _ => {}
    }
    loop {
        let (key, rows) = next(stop, |w, h| viewer.frame(path, w, h))?;
        if viewer.wants_reload(&key) {
            if let Some((fresh, position)) = viewer.reload(reload()) {
                drop(viewer);
                text = fresh;
                viewer = Viewer::new(path, &text, color, *preview_lines);
                viewer.from_folder = nested;
                viewer.restore(position);
            }
            continue;
        }
        let back = key == Key::Char('q');
        let keep_reading = viewer.handle(key, rows);
        if let Some(lines) = viewer.preview_lines() {
            *preview_lines = lines;
        }
        if !keep_reading {
            if nested && back {
                let place = viewer.place();
                return Ok(Some((place, text)));
            }
            return Ok(None);
        }
    }
}

pub fn run(path: &std::path::Path, file: std::fs::File, text: String) -> io::Result<()> {
    let (_screen, stop) = start()?;
    let mut preview_lines = DEFAULT_PREVIEW_LINES;
    view(
        &stop,
        &path.to_string_lossy(),
        text,
        None,
        &mut preview_lines,
        || crate::browser::reload_direct(path, &file),
    )
    .map(|_| ())
}

pub fn browse(mut browser: Browser) -> io::Result<()> {
    let (_screen, stop) = start()?;
    let mut resume = Resume::default();
    let mut preview_lines = DEFAULT_PREVIEW_LINES;
    loop {
        let (key, rows) = next(&stop, |w, h| browser.frame(w, h))?;
        match browser.handle(key, rows) {
            Action::Quit => return Ok(()),
            Action::Stay => {}
            Action::View(mut source, text) => {
                let destination = resume.destination(&mut source, &text);
                let Some((place, displayed)) = view(
                    &stop,
                    &source.label,
                    text,
                    Some(destination),
                    &mut preview_lines,
                    || source.reload(&browser),
                )?
                else {
                    return Ok(());
                };
                resume.remember(source, &displayed, place);
            }
        }
    }
}
