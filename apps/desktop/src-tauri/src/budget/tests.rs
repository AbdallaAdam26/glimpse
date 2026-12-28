use super::*;
mod concurrency;
mod rollover;

fn start() -> Period {
    Period::new(2028, 2, 28).unwrap()
}

fn ledger() -> Ledger {
    Ledger::new(
        Limits {
            task: 60,
            day: 80,
            month: 100,
        },
        start(),
    )
}

#[test]
fn default_zero_limits_and_missing_bounds_deny_without_holds() {
    let day = start();
    assert!(Ledger::default().reserve(1, day, Some(1)).is_err());
    let disabled = Ledger::new(Limits::default(), day);
    assert_eq!(
        disabled.reserve(1, day, Some(1)).err(),
        Some(Error::TaskLimit)
    );
    let ledger = ledger();
    for bound in [None, Some(0)] {
        assert_eq!(
            ledger.reserve(1, day, bound).err(),
            Some(Error::NoHardBound)
        );
    }
    assert_eq!(ledger.usage(1, day).unwrap(), Usage::default());
}

#[test]
fn reported_releases_only_unused_capacity_and_unknown_keeps_the_bound() {
    let day = start();
    let ledger = ledger();
    let first = ledger.reserve(1, day, Some(60)).unwrap();
    assert_eq!(
        ledger.reserve(1, day, Some(1)).err(),
        Some(Error::TaskLimit)
    );
    first.settle(Cost::Reported(12)).unwrap();
    assert_eq!(first.settle(Cost::Reported(0)), Err(Error::AlreadySettled));
    ledger
        .reserve(1, day, Some(48))
        .unwrap()
        .settle(Cost::Unknown)
        .unwrap();
    let expected = Totals {
        reserved: 0,
        reported: 12,
        estimated: 48,
    };
    assert_eq!(
        ledger.usage(1, day).unwrap(),
        Usage {
            task: expected,
            day: expected,
            month: expected
        }
    );
    assert_eq!(
        ledger.reserve(1, day, Some(1)).err(),
        Some(Error::TaskLimit)
    );
    drop(ledger.reserve(2, day, Some(20)).unwrap());
    assert_eq!(ledger.usage(2, day).unwrap().task.estimated, 20);
    assert_eq!(ledger.reserve(3, day, Some(1)).err(), Some(Error::DayLimit));
}

#[test]
fn periods_are_explicit_and_late_reports_charge_the_original_buckets() {
    assert!(Period::new(2100, 2, 29).is_none());
    assert!(Period::new(2028, 4, 31).is_none());
    let ledger = Ledger::new(
        Limits {
            task: 60,
            day: 110,
            month: 100,
        },
        start(),
    );
    let next = Period::new(2028, 2, 29).unwrap();
    let march = Period::new(2028, 3, 1).unwrap();
    let pending = ledger.reserve(1, start(), Some(60)).unwrap();
    assert_eq!(
        ledger.reserve(2, next, Some(1)).err(),
        Some(Error::WrongPeriod)
    );
    ledger.advance(next).unwrap();
    assert_eq!(ledger.advance(start()), Err(Error::WrongPeriod));
    assert_eq!(
        ledger.reserve(2, start(), Some(1)).err(),
        Some(Error::WrongPeriod)
    );
    assert_eq!(
        ledger.reserve(1, next, Some(1)).err(),
        Some(Error::TaskLimit)
    );
    assert_eq!(
        ledger.reserve(2, next, Some(41)).err(),
        Some(Error::MonthLimit)
    );
    assert_eq!(ledger.usage(2, next).unwrap().day, Totals::default());
    drop(ledger.reserve(2, next, Some(40)).unwrap());
    ledger.advance(march).unwrap();
    drop(ledger.reserve(3, march, Some(40)).unwrap());
    assert_eq!(
        ledger.reserve(3, march, Some(1)).err(),
        Some(Error::MonthLimit)
    );
    pending.settle(Cost::Reported(5)).unwrap();
    drop(ledger.reserve(3, march, Some(20)).unwrap());
    assert_eq!(ledger.usage(1, start()).unwrap().day.reported, 5);
    let current = ledger.usage(1, march).unwrap();
    assert_eq!(current.task.reported, 5);
    assert_eq!(current.month.reported, 0);
    assert_eq!(current.month.estimated, 60);
    assert_eq!(ledger.usage(2, next).unwrap().month.estimated, 40);
    assert_eq!(ledger.usage(2, next).unwrap().month.reported, 5);
}

#[test]
fn breach_records_actual_cost_without_wrap_and_blocks_new_work() {
    let max = u64::MAX;
    let ledger = Ledger::new(
        Limits {
            task: max,
            day: max,
            month: max,
        },
        start(),
    );
    let first = ledger.reserve(1, start(), Some(max - 1)).unwrap();
    assert_eq!(
        ledger.reserve(1, start(), Some(2)).err(),
        Some(Error::TaskLimit)
    );
    let second = ledger.reserve(1, start(), Some(1)).unwrap();
    assert_eq!(
        second.settle(Cost::Reported(max)),
        Err(Error::BoundExceeded)
    );
    assert_eq!(second.settle(Cost::Unknown), Err(Error::AlreadySettled));
    first.settle(Cost::Reported(max - 1)).unwrap();
    assert_eq!(
        ledger.usage(1, start()).unwrap().task.reported,
        u128::from(max) * 2 - 1
    );
    let later = Period::new(2029, 1, 1).unwrap();
    ledger.advance(later).unwrap();
    assert_eq!(
        ledger.reserve(2, later, Some(1)).err(),
        Some(Error::BoundExceeded)
    );
}

#[test]
fn confirmed_zero_releases_capacity_without_reopening_an_old_reservation() {
    let ledger = ledger();
    let agent = ledger.clone();
    let first = ledger.reserve(1, start(), Some(60)).unwrap();
    first.settle(Cost::Reported(0)).unwrap();
    assert_eq!(agent.usage(1, start()).unwrap(), Usage::default());
    let second = agent.reserve(1, start(), Some(60)).unwrap();
    assert_eq!(first.settle(Cost::Unknown), Err(Error::AlreadySettled));
    drop(first);
    assert_eq!(ledger.usage(1, start()).unwrap().task.reserved, 60);
    second.settle(Cost::Reported(60)).unwrap();
    assert_eq!(ledger.usage(1, start()).unwrap().month.reported, 60);
}
