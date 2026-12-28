use std::{
    ops::ControlFlow,
    time::{Duration, Instant},
};

#[derive(Clone, Copy)]
pub(super) struct Deadline<'a> {
    now: &'a dyn Fn() -> Instant,
    end: Instant,
}

impl<'a> Deadline<'a> {
    pub fn new(now: &'a dyn Fn() -> Instant, duration: Duration) -> Self {
        Self {
            now,
            end: now() + duration,
        }
    }

    pub fn expired(self) -> bool {
        (self.now)() >= self.end
    }

    pub fn progress(self) -> ControlFlow<()> {
        if self.expired() {
            ControlFlow::Break(())
        } else {
            ControlFlow::Continue(())
        }
    }
}
