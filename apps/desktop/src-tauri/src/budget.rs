mod accounting;
mod period;
#[cfg(test)]
mod tests;

pub use accounting::{Cost, Error, Limits, MicroUsd, Totals, Usage};
pub use period::Period;
use std::{
    collections::HashMap,
    sync::{Arc, Mutex, MutexGuard},
};

#[derive(Clone, Default)]
pub struct Ledger(Arc<Mutex<State>>);

#[derive(Default)]
struct State {
    limits: Limits,
    period: Option<Period>,
    breached: bool,
    tasks: HashMap<u64, Totals>,
    days: HashMap<Period, Totals>,
    months: HashMap<(u16, u8), Totals>,
    next: u64,
    pending: HashMap<u64, Hold>,
    outstanding: u128,
}

struct Hold {
    task: u64,
    period: Period,
    bound: MicroUsd,
}

impl State {
    fn usage(&self, task: u64, period: Period) -> Usage {
        Usage {
            task: self.tasks.get(&task).copied().unwrap_or_default(),
            day: self.days.get(&period).copied().unwrap_or_default(),
            month: self
                .months
                .get(&period.month())
                .copied()
                .unwrap_or_default(),
        }
    }

    fn buckets(&mut self, hold: &Hold) -> [&mut Totals; 3] {
        [
            self.tasks.entry(hold.task).or_default(),
            self.days.entry(hold.period).or_default(),
            self.months.entry(hold.period.month()).or_default(),
        ]
    }
}

impl Ledger {
    pub fn new(limits: Limits, period: Period) -> Self {
        Self(Arc::new(Mutex::new(State {
            limits,
            period: Some(period),
            ..State::default()
        })))
    }

    fn lock(&self) -> Result<MutexGuard<'_, State>, Error> {
        self.0.lock().map_err(|_| Error::Unavailable)
    }

    pub fn advance(&self, period: Period) -> Result<(), Error> {
        let mut state = self.lock()?;
        if state.period.is_none_or(|current| current > period) {
            return Err(Error::WrongPeriod);
        }
        state.period = Some(period);
        Ok(())
    }

    pub fn usage(&self, task: u64, period: Period) -> Result<Usage, Error> {
        Ok(self.lock()?.usage(task, period))
    }

    pub fn reserve(
        &self,
        task: u64,
        period: Period,
        hard_bound: Option<MicroUsd>,
    ) -> Result<Reservation, Error> {
        let bound = hard_bound.filter(|n| *n > 0).ok_or(Error::NoHardBound)?;
        let mut state = self.lock()?;
        if state.breached {
            return Err(Error::BoundExceeded);
        }
        if state.period != Some(period) {
            return Err(Error::WrongPeriod);
        }
        let mut usage = state.usage(task, period);
        usage.day.reserved = state.outstanding;
        usage.month.reserved = state.outstanding;
        let limits = state.limits;
        for (bucket, limit, error) in [
            (usage.task, limits.task, Error::TaskLimit),
            (usage.day, limits.day, Error::DayLimit),
            (usage.month, limits.month, Error::MonthLimit),
        ] {
            if !bucket.fits(bound, limit) {
                return Err(error);
            }
        }
        let id = state.next.checked_add(1).ok_or(Error::Unavailable)?;
        state.next = id;
        let hold = Hold {
            task,
            period,
            bound,
        };
        for bucket in state.buckets(&hold) {
            bucket.reserved += u128::from(bound);
        }
        state.outstanding += u128::from(bound);
        state.pending.insert(id, hold);
        Ok(Reservation {
            ledger: self.clone(),
            id,
        })
    }
}

#[must_use]
pub struct Reservation {
    ledger: Ledger,
    id: u64,
}

impl Reservation {
    pub fn settle(&self, cost: Cost) -> Result<(), Error> {
        let mut state = self.ledger.lock()?;
        let hold = state
            .pending
            .remove(&self.id)
            .ok_or(Error::AlreadySettled)?;
        state.outstanding -= u128::from(hold.bound);
        for bucket in state.buckets(&hold) {
            bucket.reserved -= u128::from(hold.bound);
            match cost {
                Cost::Reported(amount) => bucket.reported += u128::from(amount),
                Cost::Unknown => bucket.estimated += u128::from(hold.bound),
            }
        }
        if matches!(cost, Cost::Reported(amount) if amount > hold.bound) {
            state.breached = true;
            return Err(Error::BoundExceeded);
        }
        Ok(())
    }
}

impl Drop for Reservation {
    fn drop(&mut self) {
        let _ = self.settle(Cost::Unknown);
    }
}
