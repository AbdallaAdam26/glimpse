pub mod appearance;
mod context_limit;
mod display;
mod evidence_rows;
mod explanation_size;
mod portable;
mod preview_lines;
pub mod profiles;
mod reading_keys;
mod storage;
mod typography;

use context_limit::ContextLimit;
use display::ReaderDisplay;
use evidence_rows::EvidenceRows;
use explanation_size::ExplanationSize;
use preview_lines::PreviewLines;
use reading_keys::ReadingKeys;
use serde::{Deserialize, Serialize};
use std::path::Path;
use typography::{FontFamily, LineSpacing};

const FILE: &str = "reader-settings.json";
const INVALID: &str = concat!(
    "Expected integer reading level 1–4 and integer font size 12–24. ",
    "Optional settings include integer explanationSize (12–20), fontFamily (system, menlo, monaco or courier), ",
    "lineSpacing (compact, standard or relaxed), boolean ligatures, display preferences, ",
    "readingKeys (seven distinct lowercase ASCII letters or digits), ",
    "boolean smartPairs, localCompletions (true only), integer previewLines (1–5), ",
    "integer evidenceRows (0, 3, 5 or 10), boolean blockSummaries, summaryPlacement (inline or file), contextSide (left), ",
    "explainStyle (editorial, visual or interactive), ",
    "symbolBreadcrumbs (true only), peekInsights (false only), tradeoffHints (false only), ",
    "blockTreatment (minimal, document, bordered or guides), focusDimming (off, subtle or medium) ",
    "and integer contextLimitKiB (0, 8, 32 or 128)."
);

#[derive(Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase", try_from = "String")]
enum FocusDimming {
    #[default]
    Off,
    Subtle,
    Medium,
}

impl FocusDimming {
    fn is_off(&self) -> bool {
        matches!(self, Self::Off)
    }
}

impl TryFrom<String> for FocusDimming {
    type Error = &'static str;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        match value.as_str() {
            "off" => Ok(Self::Off),
            "subtle" => Ok(Self::Subtle),
            "medium" => Ok(Self::Medium),
            _ => Err(INVALID),
        }
    }
}

#[derive(Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum BlockTreatment {
    #[default]
    Minimal,
    Document,
    Bordered,
    Guides,
}

#[derive(Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum SummaryPlacement {
    #[default]
    #[serde(skip)]
    Bottom,
    Inline,
    File,
}

#[derive(Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum ExplainStyle {
    #[default]
    Editorial,
    Visual,
    Interactive,
}

#[derive(Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum ContextSide {
    #[default]
    #[serde(skip)]
    Right,
    Left,
}

fn enabled_by_default() -> bool {
    true
}

fn require_literal<'de, const EXPECTED: bool, D: serde::Deserializer<'de>>(
    input: D,
) -> Result<bool, D::Error> {
    if bool::deserialize(input)? == EXPECTED {
        Ok(EXPECTED)
    } else {
        Err(serde::de::Error::custom(format_args!(
            "Expected {EXPECTED} or omission"
        )))
    }
}

fn is_default<T: Default + PartialEq>(value: &T) -> bool {
    *value == T::default()
}

fn is_true(value: &bool) -> bool {
    *value
}

#[derive(Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReaderSettings {
    default_level: u8,
    font_size: u8,
    #[serde(default, skip_serializing_if = "is_default")]
    explanation_size: ExplanationSize,
    #[serde(
        default,
        deserialize_with = "typography::from_string",
        skip_serializing_if = "is_default"
    )]
    font_family: FontFamily,
    #[serde(
        default,
        deserialize_with = "typography::from_string",
        skip_serializing_if = "is_default"
    )]
    line_spacing: LineSpacing,
    #[serde(default, skip_serializing_if = "is_default")]
    ligatures: bool,
    #[serde(default, skip_serializing_if = "is_default")]
    smart_pairs: bool,
    #[serde(
        default,
        deserialize_with = "require_literal::<true, _>",
        skip_serializing_if = "is_default"
    )]
    local_completions: bool,
    #[serde(default, skip_serializing_if = "is_default")]
    preview_lines: PreviewLines,
    #[serde(default, skip_serializing_if = "is_default")]
    evidence_rows: EvidenceRows,
    #[serde(
        default,
        deserialize_with = "reading_keys::deserialize",
        skip_serializing_if = "is_default"
    )]
    reading_keys: ReadingKeys,
    #[serde(
        default,
        deserialize_with = "display::deserialize",
        skip_serializing_if = "ReaderDisplay::is_default"
    )]
    display: ReaderDisplay,
    #[serde(default = "enabled_by_default", skip_serializing_if = "is_true")]
    block_summaries: bool,
    #[serde(
        default,
        deserialize_with = "typography::from_string",
        skip_serializing_if = "is_default"
    )]
    summary_placement: SummaryPlacement,
    #[serde(
        default,
        deserialize_with = "typography::from_string",
        skip_serializing_if = "is_default"
    )]
    context_side: ContextSide,
    #[serde(
        default,
        deserialize_with = "typography::from_string",
        skip_serializing_if = "is_default"
    )]
    explain_style: ExplainStyle,
    #[serde(
        default,
        deserialize_with = "require_literal::<true, _>",
        skip_serializing_if = "is_default"
    )]
    symbol_breadcrumbs: bool,
    #[serde(
        default = "enabled_by_default",
        deserialize_with = "require_literal::<false, _>",
        skip_serializing_if = "is_true"
    )]
    peek_insights: bool,
    #[serde(
        default = "enabled_by_default",
        deserialize_with = "require_literal::<false, _>",
        skip_serializing_if = "is_true"
    )]
    tradeoff_hints: bool,
    #[serde(
        default,
        deserialize_with = "typography::from_string",
        skip_serializing_if = "is_default"
    )]
    block_treatment: BlockTreatment,
    #[serde(default, skip_serializing_if = "FocusDimming::is_off")]
    focus_dimming: FocusDimming,
    #[serde(
        default,
        rename = "contextLimitKiB",
        skip_serializing_if = "ContextLimit::is_off"
    )]
    context_limit_kib: ContextLimit,
}

impl Default for ReaderSettings {
    fn default() -> Self {
        Self {
            default_level: 3,
            font_size: 14,
            explanation_size: ExplanationSize::default(),
            font_family: FontFamily::default(),
            line_spacing: LineSpacing::default(),
            ligatures: false,
            smart_pairs: false,
            local_completions: false,
            preview_lines: PreviewLines::default(),
            evidence_rows: EvidenceRows::default(),
            reading_keys: ReadingKeys::default(),
            display: ReaderDisplay::default(),
            block_summaries: enabled_by_default(),
            summary_placement: SummaryPlacement::default(),
            context_side: ContextSide::default(),
            explain_style: ExplainStyle::default(),
            symbol_breadcrumbs: false,
            peek_insights: enabled_by_default(),
            tradeoff_hints: enabled_by_default(),
            block_treatment: BlockTreatment::default(),
            focus_dimming: FocusDimming::default(),
            context_limit_kib: ContextLimit::default(),
        }
    }
}

impl ReaderSettings {
    pub fn from_input(value: serde_json::Value) -> Result<Self, &'static str> {
        if !value.is_object() {
            return Err(INVALID);
        }
        serde_json::from_value(value).map_err(|_| INVALID)
    }

    fn validate(&self) -> Result<(), &'static str> {
        if !(1..=4).contains(&self.default_level) || !(12..=24).contains(&self.font_size) {
            return Err(INVALID);
        }
        Ok(())
    }
}

pub fn load(dir: &Path) -> Result<ReaderSettings, &'static str> {
    let settings: ReaderSettings = storage::load(dir, FILE, INVALID)?;
    settings.validate()?;
    Ok(settings)
}

pub fn save(dir: &Path, settings: ReaderSettings) -> Result<(), &'static str> {
    settings.validate()?;
    storage::save(dir, FILE, &settings)
}

#[cfg(test)]
mod tests;
