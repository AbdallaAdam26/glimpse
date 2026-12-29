use super::{Session, Workspace, denied};
use glimpse::providers::{Access, Block, Capability, Policy, Provider};
use same_file::Handle;
use serde::Serialize;
use std::io;

#[derive(Serialize)]
pub struct Preflight {
    providers: [ProviderStatus; 4],
}

#[derive(Serialize)]
struct ProviderStatus {
    id: &'static str,
    status: Status,
}

#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
enum Status {
    Disabled,
    Unsupported,
}

fn review(provider: Provider) -> io::Result<ProviderStatus> {
    let id = match provider {
        Provider::ChatGpt => "chatgpt",
        Provider::Claude => "claude",
        Provider::OpenCode => "opencode",
        Provider::OpenCodeGo => "opencode-go",
    };
    let status = match provider.capability() {
        Capability::ApiOrCloud | Capability::ConfiguredAcp => Status::Unsupported,
        Capability::DirectPlanPreview | Capability::GoPlanPreview => {
            match Policy::default().preflight_selection(provider, Access::default()) {
                Err(Block::Disabled) => Status::Disabled,
                _ => return Err(io::Error::other("Provider review unavailable.")),
            }
        }
    };
    Ok(ProviderStatus { id, status })
}

impl Workspace {
    pub(crate) fn verify_explanation(
        &self,
        id: &str,
        path: &str,
        relative: &str,
        session: &Session,
    ) -> io::Result<Handle> {
        let root = self.current(id)?;
        if session.active_workspace() != Some((id, relative)) {
            return Err(denied());
        }
        let (resolved, identity) = root.verified_active(path, session)?;
        if resolved != relative {
            return Err(denied());
        }
        Ok(identity)
    }

    pub(super) fn explanation_preflight(
        &self,
        id: &str,
        path: &str,
        relative: &str,
        session: &Session,
    ) -> io::Result<Preflight> {
        self.verify_explanation(id, path, relative, session)?;
        Ok(Preflight {
            providers: [
                review(Provider::ChatGpt)?,
                review(Provider::Claude)?,
                review(Provider::OpenCode)?,
                review(Provider::OpenCodeGo)?,
            ],
        })
    }
}
