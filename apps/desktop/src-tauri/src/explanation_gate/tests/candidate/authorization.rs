use super::*;

#[test]
fn revocation_blocks_fresh_requests_and_completed_responses() {
    let (mut review, pending) = completed(ANSWER);
    review.authorization.revoke();
    let lease = review.consent.lease(&scope(WORKSPACE).unwrap()).unwrap();
    assert_eq!(
        start(current(&review), lease).err(),
        Some(Error::AuthorizationChanged)
    );
    assert_eq!(
        pending.accept(current(&review), selection()),
        Err(Error::AuthorizationChanged)
    );
}

#[test]
fn equally_eligible_replacement_cannot_inherit_an_answer() {
    for revoke_first in [false, true] {
        let (mut review, pending) = completed(ANSWER);
        if revoke_first {
            review.authorization.revoke();
        }
        review.authorization.begin();
        let lease = review.consent.lease(&scope(WORKSPACE).unwrap()).unwrap();
        assert!(start(current(&review), lease).is_ok());
        assert_eq!(
            pending.accept(current(&review), selection()),
            Err(Error::AuthorizationChanged)
        );
    }
    let (review, pending) = completed(ANSWER);
    let mut other = Authorization::default();
    other.begin();
    let mut now = current(&review);
    now.authorization = &other;
    assert_eq!(
        pending.accept(now, selection()),
        Err(Error::AuthorizationChanged)
    );
}

#[test]
fn refreshed_catalog_must_still_list_the_original_model_once() {
    let listed = || CatalogModel {
        slug: MODEL,
        visibility: "list",
    };
    let hidden = || CatalogModel {
        slug: MODEL,
        visibility: "hidden",
    };
    let other = || CatalogModel {
        slug: "other",
        visibility: "list",
    };
    for catalog in [
        vec![],
        vec![other()],
        vec![hidden()],
        vec![listed(), hidden()],
        vec![listed(), listed()],
    ] {
        let (review, pending) = completed(ANSWER);
        let mut now = current(&review);
        now.catalog = &catalog;
        assert_eq!(
            pending.accept(now, selection()),
            Err(Error::CatalogUnavailable)
        );
    }
    let (review, pending) = completed(ANSWER);
    let catalog = [other(), listed()];
    let mut now = current(&review);
    now.catalog = &catalog;
    assert_eq!(pending.accept(now, selection()).unwrap(), ANSWER);
}
