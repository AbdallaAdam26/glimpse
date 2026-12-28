use crate::{input::Key, menu::Menu};

pub type Palette = Menu<'static, Key>;
pub type Commands = Vec<(Key, &'static str)>;

impl Palette {
    pub fn commands(mut items: Commands, position: usize, count: usize) -> Self {
        if position > 0 {
            items.extend([(Key::Home, "First row"), (Key::PageUp, "Page up")]);
        }
        if position + 1 < count {
            items.extend([(Key::End, "Last row"), (Key::PageDown, "Page down")]);
        }
        items.push((Key::Char('?'), "Keyboard help"));
        Self::new(items)
    }

    pub fn render(&self, width: usize, height: usize, color: bool) -> String {
        self.frame(width, height, color, "Commands > ", "run", |key, name| {
            let shortcut = match key {
                Key::Char(c) => return format!("{name}  {c}"),
                Key::Home => "Home",
                Key::End => "End",
                Key::PageUp => "PgUp",
                Key::PageDown => "PgDn",
                Key::Enter => "Enter",
                Key::QuickOpen => "Ctrl+P",
                Key::FindFiles => "Ctrl+F",
                Key::FindSymbols => "Ctrl+T",
                _ => return name.to_owned(),
            };
            format!("{name}  {shortcut}")
        })
    }
}
