//! Terminals need a different system interface on Windows, which isn't built yet.

use tauri::{
    AppHandle, State,
    ipc::{Channel, InvokeResponseBody},
};

const MISSING: &str = "The terminal works on Mac and Linux for now.";

#[derive(Default)]
pub struct Terminals;

impl Terminals {
    pub fn stop_all(&self) {}
}

#[tauri::command]
pub async fn open_terminal(
    _app: AppHandle,
    id: String,
    columns: u16,
    rows: u16,
    output: Channel<InvokeResponseBody>,
    done: Channel<()>,
) -> Result<u32, String> {
    let _ = (id, columns, rows, output, done);
    Err(MISSING.into())
}

#[tauri::command]
pub async fn write_terminal(terminal: u32, text: String) -> Result<(), String> {
    let _ = (terminal, text);
    Err(MISSING.into())
}

#[tauri::command]
pub fn drawn_terminal(_terminals: State<'_, Terminals>, terminal: u32, count: usize) {
    let _ = (terminal, count);
}

#[tauri::command]
pub fn resize_terminal(terminal: u32, columns: u16, rows: u16) -> Result<(), String> {
    let _ = (terminal, columns, rows);
    Err(MISSING.into())
}

#[tauri::command]
pub async fn close_terminal(terminal: u32) -> Result<(), String> {
    let _ = terminal;
    Ok(())
}
