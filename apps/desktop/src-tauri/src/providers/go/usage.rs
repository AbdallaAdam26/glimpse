use super::{Block, timestamp::utc_millis};
use serde::Deserialize;

const MAX_AGE_MS: u64 = 60_000;
pub(super) const MAX_BODY_BYTES: usize = 4096;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Envelope {
    usage: Meters,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Meters {
    rolling: Meter,
    weekly: Meter,
    monthly: Meter,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Meter {
    status: String,
    percent: u8,
    resets_at: String,
}

#[derive(Debug)]
pub struct Usage {
    observed_at_ms: u64,
    first_reset_ms: u64,
    exhausted: bool,
}

impl Usage {
    pub fn parse(http_status: u16, body: &[u8], observed_at_ms: u64) -> Result<Self, Block> {
        match http_status {
            200 => {}
            401 => return Err(Block::PermissionRequired),
            403 => return Err(Block::CoverageUnverified),
            _ => return Err(Block::UsageUnknown),
        }
        if observed_at_ms == 0 || body.len() > MAX_BODY_BYTES || body.contains(&b'[') {
            return Err(Block::UsageUnknown);
        }
        let Envelope { usage } = serde_json::from_slice(body).map_err(|_| Block::UsageUnknown)?;
        let mut exhausted = false;
        let mut first_reset_ms = u64::MAX;
        for meter in [usage.rolling, usage.weekly, usage.monthly] {
            match (meter.status.as_str(), meter.percent) {
                ("ok", 0..=99) => {}
                ("rate-limited", 0..=100) | ("ok", 100) => exhausted = true,
                _ => return Err(Block::UsageUnknown),
            }
            let reset = utc_millis(&meter.resets_at).ok_or(Block::UsageUnknown)?;
            if reset <= observed_at_ms {
                return Err(Block::UsageStale);
            }
            first_reset_ms = first_reset_ms.min(reset);
        }
        Ok(Self {
            observed_at_ms,
            first_reset_ms,
            exhausted,
        })
    }

    pub(super) fn check(&self, now_ms: u64, managed: bool) -> Result<(), Block> {
        if now_ms < self.observed_at_ms
            || now_ms - self.observed_at_ms >= MAX_AGE_MS
            || now_ms >= self.first_reset_ms
        {
            return Err(Block::UsageStale);
        }
        if self.exhausted && !managed {
            return Err(Block::LimitReached);
        }
        Ok(())
    }
}
