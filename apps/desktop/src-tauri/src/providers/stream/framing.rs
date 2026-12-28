use super::{Response, StreamError};

const FRAME_LIMIT: usize = 128 * 1024;

#[derive(Default)]
pub(super) struct Frame {
    line: Vec<u8>,
    data: String,
    name: Option<String>,
    after_cr: bool,
    started: bool,
    size: usize,
}

impl Frame {
    pub(super) fn pending(&self) -> bool {
        self.size != 0
    }

    pub(super) fn accept(&mut self, byte: u8, response: &mut Response) -> Result<(), StreamError> {
        let after_cr = std::mem::replace(&mut self.after_cr, byte == b'\r');
        if after_cr && byte == b'\n' {
            return Ok(());
        }
        self.size += 1;
        if self.size > FRAME_LIMIT {
            return Err(StreamError::LimitExceeded);
        }
        if !matches!(byte, b'\r' | b'\n') {
            self.line.push(byte);
            return Ok(());
        }

        let mut line = std::str::from_utf8(&self.line).map_err(|_| StreamError::InvalidFrame)?;
        if !self.started {
            self.started = true;
            line = line.strip_prefix('\u{feff}').unwrap_or(line);
        }
        if line.is_empty() {
            if !self.data.is_empty() {
                response.event(self.name.as_deref(), &self.data)?;
            } else if self.name.is_some() {
                return Err(StreamError::InvalidFrame);
            }
            self.name = None;
            self.data.clear();
            self.size = 0;
        } else if !line.starts_with(':') {
            let (key, value) = line.split_once(':').ok_or(StreamError::InvalidFrame)?;
            let value = value.strip_prefix(' ').unwrap_or(value);
            match key {
                "data" => {
                    self.data.push_str(value);
                    self.data.push('\n');
                }
                "event" if self.name.is_none() => self.name = Some(value.to_owned()),
                _ => return Err(StreamError::InvalidFrame),
            }
        }
        self.line.clear();
        Ok(())
    }
}
