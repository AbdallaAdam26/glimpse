use super::{
    prompt::{self, Request},
    reply::{self, Explanation},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::time::Duration;

const GO_URL: &str = "https://opencode.ai/inference/go/anthropic/v1/messages";
const GO_MODEL: &str = "qwen3.8-flash";
const AGENT: &str = concat!("Glimpse/", env!("CARGO_PKG_VERSION"));
const MAX_REPLY: usize = 256 * 1024;
const MAX_TOKENS: u32 = 4096;
const UNREADABLE: &str = "The AI service sent a reply Glimpse couldn’t read. Try again.";

#[derive(Clone, Copy, Default, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    #[default]
    Go,
    Custom,
}

#[derive(Clone, Default, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Service {
    pub provider: Provider,
    pub base_url: String,
    pub model: String,
}

impl Service {
    pub fn new(provider: Provider, base_url: &str, model: &str) -> Result<Self, &'static str> {
        if provider == Provider::Go {
            return Ok(Self {
                provider,
                base_url: GO_URL.into(),
                model: GO_MODEL.into(),
            });
        }
        let url = reqwest::Url::parse(base_url.trim()).map_err(|_| "Enter a full web address.")?;
        let local = matches!(
            url.host_str(),
            Some("localhost" | "127.0.0.1" | "[::1]" | "::1")
        );
        if url.scheme() != "https" && !(url.scheme() == "http" && local) {
            return Err("Use an https address. Plain http works only for this computer.");
        }
        if !url.username().is_empty() || url.password().is_some() {
            return Err("Put the key in the API key field, not in the address.");
        }
        if url.query().is_some() || url.fragment().is_some() {
            return Err("Use the address without anything after a ? or #.");
        }
        let model = model.trim();
        if model.is_empty() || model.len() > 200 || model.chars().any(char::is_control) {
            return Err("Enter the model’s name.");
        }
        Ok(Self {
            provider,
            base_url: url.as_str().trim_end_matches('/').into(),
            model: model.into(),
        })
    }

    pub fn name(&self) -> String {
        match self.provider {
            Provider::Go => "OpenCode Go".into(),
            Provider::Custom => reqwest::Url::parse(&self.base_url)
                .ok()
                .and_then(|url| url.host_str().map(str::to_owned))
                .unwrap_or_else(|| "AI".into()),
        }
    }

    fn url(&self) -> String {
        match self.provider {
            Provider::Go => self.base_url.clone(),
            Provider::Custom => format!("{}/chat/completions", self.base_url),
        }
    }

    fn body(&self, request: &Request) -> Value {
        let system = prompt::system(request);
        let user = prompt::user(request);
        match self.provider {
            Provider::Go => json!({
                "model": self.model,
                "max_tokens": MAX_TOKENS,
                "stream": false,
                "system": system,
                "messages": [{"role": "user", "content": user}],
            }),
            Provider::Custom => json!({
                "model": self.model,
                "stream": false,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
            }),
        }
    }

    fn text(&self, reply: &Value) -> Option<String> {
        let text = match self.provider {
            Provider::Go => reply["content"]
                .as_array()?
                .iter()
                .filter(|block| block["type"] == "text")
                .filter_map(|block| block["text"].as_str())
                .collect::<String>(),
            Provider::Custom => reply["choices"][0]["message"]["content"]
                .as_str()?
                .to_owned(),
        };
        (!text.trim().is_empty()).then_some(text)
    }

    pub async fn explain(
        &self,
        key: &str,
        session: &str,
        request: &Request,
    ) -> Result<Explanation, String> {
        let client = reqwest::Client::builder()
            .user_agent(AGENT)
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(120))
            .build()
            .map_err(|_| "Couldn’t start a secure connection.")?;
        let mut post = client
            .post(self.url())
            .header("content-type", "application/json")
            .body(self.body(request).to_string());
        if !key.is_empty() {
            post = post.bearer_auth(key);
        }
        if self.provider == Provider::Go {
            post = post.header("x-opencode-session", session);
        }
        let mut response = post.send().await.map_err(|error| {
            if error.is_timeout() {
                "The AI service took too long to answer. Try again."
            } else {
                "Couldn’t reach the AI service. Check your connection."
            }
        })?;
        let status = response.status().as_u16();
        if status != 200 {
            return Err(failure(status));
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| "The AI service stopped before it finished. Try again.")?
        {
            if bytes.len() + chunk.len() > MAX_REPLY {
                return Err(UNREADABLE.into());
            }
            bytes.extend_from_slice(&chunk);
        }
        serde_json::from_slice(&bytes)
            .ok()
            .and_then(|reply| self.text(&reply))
            .and_then(|text| reply::parse(&text, request))
            .ok_or_else(|| UNREADABLE.into())
    }
}

fn failure(status: u16) -> String {
    match status {
        401 | 403 => "The AI service didn’t accept your key. Reconnect it in Settings.".into(),
        402 | 429 => "You’ve reached a limit with your AI service. Try again later.".into(),
        404 => "The AI service doesn’t have that address or model. Check them in Settings.".into(),
        _ => format!("The AI service had a problem (error {status}). Try again."),
    }
}

#[cfg(test)]
mod tests;
