use serde::{
    Deserialize, Deserializer,
    de::{Error, IgnoredAny, MapAccess, Visitor},
};
use std::{collections::HashSet, fmt};

#[derive(Default)]
pub(super) struct Hints {
    pub main: Option<String>,
    pub module: Option<String>,
    pub export: Option<String>,
}

#[derive(Deserialize)]
struct Main {
    main: String,
}

#[derive(Deserialize)]
struct Module {
    module: String,
}

#[derive(Deserialize)]
struct Exports {
    #[serde(deserialize_with = "root_export")]
    exports: String,
}

fn root_export<'de, D: Deserializer<'de>>(input: D) -> Result<String, D::Error> {
    struct RootExport;

    impl<'de> Visitor<'de> for RootExport {
        type Value = String;

        fn expecting(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
            formatter.write_str("a literal root export or subpath map")
        }

        fn visit_str<E: Error>(self, value: &str) -> Result<String, E> {
            Ok(value.to_owned())
        }

        fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<String, M::Error> {
            let mut seen = HashSet::new();
            let mut root = None;
            while let Some(key) = map.next_key::<String>()? {
                if key == "." {
                    root = Some(map.next_value::<String>()?);
                } else if key.starts_with("./") {
                    map.next_value::<IgnoredAny>()?;
                } else {
                    return Err(M::Error::custom("Unexpected export condition"));
                }
                if !seen.insert(key) {
                    return Err(M::Error::custom("Duplicate export key"));
                }
            }
            root.ok_or_else(|| M::Error::missing_field("."))
        }
    }

    input.deserialize_any(RootExport)
}

pub(super) fn hints(text: &str, eligible: impl Fn(&str) -> bool) -> Hints {
    if !text.trim_start().starts_with('{') {
        return Hints::default();
    }
    let path = |value: String| {
        let relative = value.strip_prefix("./").unwrap_or(&value);
        eligible(relative).then(|| relative.to_owned())
    };
    Hints {
        main: serde_json::from_str::<Main>(text)
            .ok()
            .and_then(|m| path(m.main)),
        module: serde_json::from_str::<Module>(text)
            .ok()
            .and_then(|m| path(m.module)),
        export: serde_json::from_str::<Exports>(text)
            .ok()
            .filter(|m| m.exports.starts_with("./"))
            .and_then(|m| path(m.exports)),
    }
}
