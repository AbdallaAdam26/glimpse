mod events;
mod framing;
mod lifecycle;
mod output;

use framing::Frame;
use lifecycle::Response;

const STREAM_LIMIT: usize = 2 * 1024 * 1024;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum StreamError {
    Cancelled,
    LimitExceeded,
    InvalidFrame,
    InvalidEvent,
    Interrupted,
    InvalidCandidate,
}

#[derive(Default)]
pub struct ResponseStream {
    frame: Frame,
    response: Response,
    received: usize,
    failure: Option<StreamError>,
}

impl ResponseStream {
    pub fn push(&mut self, bytes: &[u8]) -> Result<(), StreamError> {
        if let Some(error) = self.failure {
            return Err(error);
        }
        if bytes.len() > STREAM_LIMIT - self.received {
            return Err(self.stop(StreamError::LimitExceeded));
        }
        self.received += bytes.len();
        for &byte in bytes {
            if let Err(error) = self.frame.accept(byte, &mut self.response) {
                return Err(self.stop(error));
            }
        }
        Ok(())
    }

    pub fn cancel(&mut self) {
        self.stop(StreamError::Cancelled);
    }

    fn stop(&mut self, error: StreamError) -> StreamError {
        self.frame = Frame::default();
        self.response = Response::default();
        self.failure = Some(error);
        error
    }

    pub fn finish(self) -> Result<String, StreamError> {
        if let Some(error) = self.failure {
            return Err(error);
        }
        if self.frame.pending() {
            return Err(StreamError::Interrupted);
        }
        self.response.finish()
    }
}
