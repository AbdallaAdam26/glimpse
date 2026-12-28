pub type MicroUsd = u64;

#[derive(Clone, Copy, Debug, Default)]
pub struct Limits {
    pub task: MicroUsd,
    pub day: MicroUsd,
    pub month: MicroUsd,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Totals {
    pub reserved: u128,
    pub reported: u128,
    pub estimated: u128,
}

impl Totals {
    pub(super) fn fits(self, bound: MicroUsd, limit: MicroUsd) -> bool {
        self.reserved + self.reported + self.estimated + u128::from(bound) <= u128::from(limit)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Usage {
    pub task: Totals,
    pub day: Totals,
    pub month: Totals,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Error {
    Unavailable,
    WrongPeriod,
    NoHardBound,
    TaskLimit,
    DayLimit,
    MonthLimit,
    AlreadySettled,
    BoundExceeded,
}

#[derive(Clone, Copy, Debug)]
pub enum Cost {
    Reported(MicroUsd),
    Unknown,
}
