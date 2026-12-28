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
