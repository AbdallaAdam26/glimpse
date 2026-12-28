use super::{ResponsesRequirements, Selection, schema};
use serde_json::json;

const MODEL: &str = "gpt-6.1-sol";

pub struct CatalogModel<'a> {
    pub slug: &'a str,
    pub visibility: &'a str,
}

#[derive(Debug, Eq, PartialEq)]
pub enum PreparationError {
    UnsupportedModel,
    InvalidSelection,
}

pub struct PreparedRequest {
    body: String,
}

impl PreparedRequest {
    pub fn method(&self) -> &'static str {
        "POST"
    }

    pub fn url(&self) -> &'static str {
        "https://api.openai.com/v1/responses"
    }

    pub fn body(&self) -> &str {
        &self.body
    }
}

impl ResponsesRequirements {
    pub fn prepare(
        self,
        model: &str,
        catalog: &[CatalogModel<'_>],
        selection: Selection<'_>,
    ) -> Result<PreparedRequest, PreparationError> {
        let mut entries = catalog.iter().filter(|entry| entry.slug == model);
        if model != MODEL
            || entries
                .next()
                .is_none_or(|entry| entry.visibility != "list")
            || entries.next().is_some()
        {
            return Err(PreparationError::UnsupportedModel);
        }
        if !selection.valid() {
            return Err(PreparationError::InvalidSelection);
        }
        let body = json!({
            "model": model,
            "store": false,
            "stream": true,
            "instructions": schema::INSTRUCTIONS,
            "input": [{"role": "user", "content": selection.source}],
            "text": {"format": {
                "type": "json_schema",
                "name": "selection_explanation",
                "strict": true,
                "schema": schema::explanation(&selection)
            }}
        });
        Ok(PreparedRequest {
            body: body.to_string(),
        })
    }
}
