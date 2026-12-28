use super::Viewer;
use crate::input::Key;

#[derive(Default)]
pub(super) struct LinePrompt {
    digits: String,
    invalid: bool,
    out_of_range: bool,
}

impl LinePrompt {
    pub fn status(&self, count: usize, width: usize) -> String {
        let (marker, hint) = if self.invalid {
            ("!", "Digits only, max 8   Backspace edit")
        } else if self.out_of_range {
            ("!", "Out of range")
        } else {
            ("▏", "Enter go   Esc cancel")
        };
        if width == 1 && !self.invalid && !self.out_of_range {
            return self.digits.chars().next_back().unwrap_or(':').to_string();
        }
        if width < self.digits.len() + 2 {
            let tail = self.digits.len().saturating_sub(width.saturating_sub(1));
            return format!("{}{marker}", &self.digits[tail..]);
        }
        format!(":{}{marker}   {hint}   Line 1–{count}", self.digits)
    }
}

impl Viewer<'_> {
    pub(super) fn handle_line_prompt(&mut self, key: Key) {
        let Some(prompt) = self.line_prompt.as_mut() else {
            return;
        };
        match key {
            Key::Escape => self.line_prompt = None,
            Key::Backspace => {
                if !prompt.invalid {
                    prompt.digits.pop();
                }
                prompt.invalid = false;
                prompt.out_of_range = false;
            }
            Key::Char(c) if !prompt.invalid => {
                prompt.out_of_range = false;
                if c.is_ascii_digit() && prompt.digits.len() < 8 {
                    prompt.digits.push(c);
                } else {
                    prompt.invalid = true;
                }
            }
            Key::Enter if !prompt.invalid => {
                let line = prompt.digits.parse::<usize>().unwrap_or(0);
                if line == 0 || line > self.starts.len() {
                    prompt.out_of_range = true;
                    return;
                }
                self.line_prompt = None;
                self.jump(line - 1, 0, 0);
            }
            _ => {}
        }
    }
}
