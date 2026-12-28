use super::*;
use std::{sync::Barrier, thread};

#[test]
fn concurrent_agents_cannot_overbook_or_settle_twice() {
    let ledger = ledger();
    let gate = Barrier::new(8);
    let holds = thread::scope(|scope| {
        let workers: Vec<_> = (0..8)
            .map(|task| {
                let agent = ledger.clone();
                let gate = &gate;
                scope.spawn(move || {
                    gate.wait();
                    agent.reserve(task, start(), Some(20))
                })
            })
            .collect();
        workers
            .into_iter()
            .filter_map(|worker| match worker.join().unwrap() {
                Ok(hold) => Some(hold),
                Err(Error::DayLimit) => None,
                Err(other) => panic!("{other:?}"),
            })
            .collect::<Vec<_>>()
    });
    assert_eq!(holds.len(), 4);
    assert_eq!(ledger.usage(0, start()).unwrap().day.reserved, 80);
    let outcomes = thread::scope(|scope| {
        let workers: Vec<_> = (0..8)
            .map(|_| {
                scope.spawn(|| {
                    gate.wait();
                    holds[0].settle(Cost::Reported(7))
                })
            })
            .collect();
        workers
            .into_iter()
            .map(|worker| worker.join().unwrap())
            .collect::<Vec<_>>()
    });
    assert_eq!(outcomes.iter().filter(|r| r.is_ok()).count(), 1);
    assert_eq!(
        outcomes
            .iter()
            .filter(|r| **r == Err(Error::AlreadySettled))
            .count(),
        7
    );
    let day = ledger.usage(0, start()).unwrap().day;
    assert_eq!(day.reported, 7);
    assert_eq!(day.reserved, 60);
}

#[test]
fn only_one_agent_can_reserve_the_last_unit_after_rollover() {
    let ledger = ledger();
    let next = Period::new(2028, 3, 1).unwrap();
    let old = ledger.reserve(1, start(), Some(60)).unwrap();
    ledger.advance(next).unwrap();
    drop(ledger.reserve(2, next, Some(19)).unwrap());
    let gate = Barrier::new(2);
    let reserve = || {
        gate.wait();
        ledger.reserve(2, next, Some(1))
    };
    let (a, b) = thread::scope(|scope| {
        let other = scope.spawn(reserve);
        (reserve(), other.join().unwrap())
    });
    let winner = match (a, b) {
        (Ok(hold), Err(Error::DayLimit)) | (Err(Error::DayLimit), Ok(hold)) => hold,
        _ => panic!("expected one reservation at the daily cap"),
    };
    old.settle(Cost::Unknown).unwrap();
    assert_eq!(old.settle(Cost::Reported(0)), Err(Error::AlreadySettled));
    winner.settle(Cost::Reported(1)).unwrap();
    assert_eq!(ledger.usage(1, start()).unwrap().month.estimated, 60);
    assert_eq!(
        ledger.reserve(1, next, Some(1)).err(),
        Some(Error::TaskLimit)
    );
    let remaining = ledger.reserve(3, next, Some(60)).unwrap();
    assert_eq!(
        ledger.reserve(4, next, Some(1)).err(),
        Some(Error::DayLimit)
    );
    remaining.settle(Cost::Reported(0)).unwrap();
}
