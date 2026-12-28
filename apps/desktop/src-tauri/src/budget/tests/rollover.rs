use super::*;

fn capped(day: MicroUsd, month: MicroUsd) -> Ledger {
    Ledger::new(
        Limits {
            task: 100,
            day,
            month,
        },
        start(),
    )
}

#[test]
fn midnight_keeps_outstanding_bounds_but_not_yesterdays_reported_cost() {
    let ledger = capped(80, 200);
    let next = Period::new(2028, 2, 29).unwrap();
    ledger
        .reserve(1, start(), Some(30))
        .unwrap()
        .settle(Cost::Reported(30))
        .unwrap();
    let prior = ledger.reserve(2, start(), Some(50)).unwrap();
    ledger.advance(next).unwrap();
    let today = ledger.reserve(3, next, Some(30)).unwrap();
    assert_eq!(
        ledger.reserve(4, next, Some(1)).err(),
        Some(Error::DayLimit)
    );
    prior.settle(Cost::Reported(25)).unwrap();
    assert_eq!(prior.settle(Cost::Reported(0)), Err(Error::AlreadySettled));
    assert_eq!(ledger.usage(2, start()).unwrap().day.reported, 55);
    assert_eq!(ledger.usage(3, next).unwrap().day.reserved, 30);
    let rest = ledger.reserve(4, next, Some(50)).unwrap();
    assert_eq!(
        ledger.reserve(5, next, Some(1)).err(),
        Some(Error::DayLimit)
    );
    today.settle(Cost::Unknown).unwrap();
    rest.settle(Cost::Reported(50)).unwrap();
    let totals = ledger.usage(3, next).unwrap();
    assert_eq!(totals.day.estimated, 30);
    assert_eq!(totals.day.reported, 50);
    assert_eq!(totals.month.reported, 105);
}

#[test]
fn open_bounds_survive_multiple_period_changes_without_double_counting() {
    let ledger = capped(100, 70);
    let march = Period::new(2028, 3, 1).unwrap();
    let april = Period::new(2028, 4, 1).unwrap();
    let first = ledger.reserve(1, start(), Some(40)).unwrap();
    ledger.advance(march).unwrap();
    let second = ledger.reserve(2, march, Some(30)).unwrap();
    ledger.advance(april).unwrap();
    ledger.advance(april).unwrap();
    assert_eq!(
        ledger.reserve(3, april, Some(1)).err(),
        Some(Error::MonthLimit)
    );
    second.settle(Cost::Unknown).unwrap();
    assert_eq!(second.settle(Cost::Reported(0)), Err(Error::AlreadySettled));
    assert_eq!(ledger.usage(2, march).unwrap().month.estimated, 30);
    let third = ledger.reserve(3, april, Some(30)).unwrap();
    assert_eq!(
        ledger.reserve(4, april, Some(1)).err(),
        Some(Error::MonthLimit)
    );
    first.settle(Cost::Reported(40)).unwrap();
    assert_eq!(ledger.usage(1, start()).unwrap().month.reported, 40);
    assert_eq!(ledger.usage(3, april).unwrap().month.reserved, 30);
    drop(third);
    assert_eq!(ledger.usage(3, april).unwrap().month.estimated, 30);
}
