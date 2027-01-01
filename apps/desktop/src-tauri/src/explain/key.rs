//! Keeps the API key in the macOS Keychain. Elsewhere it lasts until the app closes.
use zeroize::Zeroizing;

#[cfg(target_os = "macos")]
mod place {
    use super::Zeroizing;
    use security_framework::passwords::{
        delete_generic_password, get_generic_password, set_generic_password,
    };

    /// The key is still there after a restart.
    pub const LASTS: bool = true;
    const SERVICE: &str = "app.glimpse.desktop.explain";
    const ACCOUNT: &str = "api-key";
    const NOT_FOUND: i32 = -25300;

    pub fn store(key: &str) -> Result<(), String> {
        set_generic_password(SERVICE, ACCOUNT, key.as_bytes())
            .map_err(|_| "Couldn’t save the key in your Keychain.".into())
    }

    pub fn read() -> Result<Zeroizing<String>, String> {
        let bytes = get_generic_password(SERVICE, ACCOUNT)
            .map_err(|_| "Couldn’t read the key from your Keychain. Reconnect in Settings.")?;
        String::from_utf8(bytes)
            .map(Zeroizing::new)
            .map_err(|_| "The saved key is damaged. Reconnect in Settings.".into())
    }

    pub fn forget() -> Result<(), String> {
        match delete_generic_password(SERVICE, ACCOUNT) {
            Err(error) if error.code() != NOT_FOUND => {
                Err("Couldn’t remove the key from your Keychain.".into())
            }
            _ => Ok(()),
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod place {
    use super::Zeroizing;

    pub const LASTS: bool = false;

    pub fn store(_: &str) -> Result<(), String> {
        Ok(())
    }

    pub fn read() -> Result<Zeroizing<String>, String> {
        Err("Enter your API key again in Settings.".into())
    }

    pub fn forget() -> Result<(), String> {
        Ok(())
    }
}

pub use place::{LASTS, forget, read, store};
