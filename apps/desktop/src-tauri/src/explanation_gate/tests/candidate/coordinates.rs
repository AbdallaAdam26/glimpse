use super::*;

fn reviewed() -> Selection<'static> {
    Selection {
        source: "// 🦀\ne\u{301}()",
        to: 16,
        ..selection()
    }
}

#[test]
fn preparation_requires_normalized_utf16_coordinates() {
    for invalid in [
        Selection {
            source: "// 🦀\r\ne\u{301}()",
            to: 17,
            ..reviewed()
        },
        Selection {
            to: 17,
            ..reviewed()
        },
        Selection {
            to: reviewed().from + reviewed().source.len() as u64,
            ..reviewed()
        },
    ] {
        let (review, lease) = granted(scope(WORKSPACE).unwrap());
        assert_eq!(
            prepare(current(&review), lease, MODEL, invalid).err(),
            Some(Error::Preparation(PreparationError::InvalidSelection))
        );
    }
}

#[test]
fn multiline_approval_binds_exact_bytes_and_absolute_evidence() {
    let mut answer: serde_json::Value = serde_json::from_str(ANSWER).unwrap();
    answer["to"] = json!(16);
    answer["behavior"]["from"] = json!(12);
    answer["behavior"]["to"] = json!(16);
    let accept = |candidate: &str, live| {
        let (review, lease) = granted(scope(WORKSPACE).unwrap());
        let (request, mut pending) = prepare(current(&review), lease, MODEL, reviewed()).unwrap();
        let body: serde_json::Value = serde_json::from_str(request.body()).unwrap();
        assert_eq!(body["input"][0]["content"], reviewed().source);
        feed(&mut pending, candidate, MODEL).unwrap();
        pending.accept(current(&review), live)
    };
    let candidate = answer.to_string();
    assert_eq!(accept(&candidate, reviewed()), Ok(candidate.clone()));
    for source in [
        "// 🦀\r\ne\u{301}()",
        "// 🦀\ne\u{300}()",
        "//🦀\n e\u{301}()",
    ] {
        assert_eq!(
            accept(
                &candidate,
                Selection {
                    source,
                    ..reviewed()
                }
            ),
            Err(Error::StaleSelection)
        );
    }
    answer["behavior"]["from"] = json!(10);
    assert_eq!(
        accept(&answer.to_string(), reviewed()),
        Err(Error::WrongCandidate)
    );
}
