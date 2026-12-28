use super::denied;
use std::io;

pub fn validate(path: &str) -> io::Result<()> {
    if path.len() > 4096 || path.split('/').count() > 64 || !path.split('/').all(allowed) {
        return Err(denied());
    }
    Ok(())
}

pub fn allowed(name: &str) -> bool {
    if name.is_empty()
        || name.ends_with(['.', ' '])
        || name.contains(['/', '\\', ':'])
        || name.chars().any(char::is_control)
    {
        return false;
    }
    let lower = name.to_lowercase();
    let name = lower.as_str();
    #[cfg(windows)]
    if name.contains('~')
        || matches!(
            name.split('.').next(),
            Some("con" | "nul" | "aux" | "prn" | "conin$" | "conout$")
        )
        || name.starts_with("com") && name.as_bytes().get(3).is_some_and(u8::is_ascii_digit)
        || name.starts_with("lpt") && name.as_bytes().get(3).is_some_and(u8::is_ascii_digit)
    {
        return false;
    }
    if name.starts_with("env.")
        || name.starts_with('.')
            && !matches!(name, ".gitignore" | ".editorconfig" | ".gitattributes")
    {
        return false;
    }
    if matches!(
        name,
        "node_modules"
            | "bower_components"
            | "vendor"
            | "target"
            | "dist"
            | "build"
            | "out"
            | "coverage"
            | "__pycache__"
            | "venv"
            | "env"
            | "deriveddata"
            | "pods"
            | "tmp"
            | "cache"
            | "logs"
            | "private"
            | "keys"
            | "auth.json"
            | "kubeconfig"
            | "netrc"
            | "shadow"
            | "passwd"
            | "authorized_keys"
    ) {
        return false;
    }
    if [
        "secret",
        "credential",
        "password",
        "token",
        "private_key",
        "private-key",
        "privatekey",
        "service-account",
        "service_account",
        "serviceaccount",
        "firebase-adminsdk",
        "access_key",
        "access-key",
        "api_key",
        "api-key",
        "apikey",
        ".env.",
        ".key.",
        ".pem.",
        "id_rsa",
        "id_dsa",
        "id_ecdsa",
        "id_ed25519",
        "id_ed448",
    ]
    .iter()
    .any(|part| name.contains(part))
    {
        return false;
    }
    !matches!(
        name.rsplit('.').next(),
        Some(
            "env"
                | "pem"
                | "key"
                | "p8"
                | "p12"
                | "pfx"
                | "ppk"
                | "jks"
                | "keystore"
                | "kdbx"
                | "tfvars"
                | "tfstate"
                | "der"
                | "crt"
                | "cer"
                | "ovpn"
                | "asc"
                | "gpg"
        )
    )
}
