use super::*;
use crate::reviewed_selection::fixtures::{fixture, selection};
use serde_json::{Value, json};
use std::{fs, os::unix::fs::PermissionsExt, process::Command};

fn events() -> [Value; 3] {
    let mut events = ["step_start","text","step_finish"].map(|kind|json!({
        "type":kind,"timestamp":10,"sessionID":"session",
        "part":{"id":kind,"messageID":"message","sessionID":"session","type":kind.replace('_',"-")}
    }));
    events[1]["part"]["text"] = json!(fixture()["answer"].to_string());
    events[1]["part"]["time"] = json!({"start":1,"end":2});
    events[2]["part"]["cost"] = json!(0.1);
    events[2]["part"]["reason"] = json!("stop");
    events[2]["part"]["tokens"] = json!({"input":10,"output":20});
    events
}

fn stream(events: &[Value]) -> String {
    events
        .iter()
        .map(Value::to_string)
        .collect::<Vec<_>>()
        .join("\n")
}

fn parse(s: &str, success: bool) -> Result<String, Error> {
    response::candidate(s.as_bytes(), success, &selection(&fixture()))
}

#[test]
fn only_one_complete_correlated_answer_passes() {
    let wire = stream(&events());
    assert_eq!(parse(&wire, true).unwrap(), fixture()["answer"].to_string());
    assert_eq!(parse(&wire, false), Err(Error::Failed));
    for bad in [
        stream(&events()[..2]),
        format!("{wire}\n{wire}"),
        wire.replace("\"type\":", "\"type\":\"tool_use\",\"type\":"),
        wire.replace("\"stop\"", "\"length\""),
        wire.replacen("\"message\"", "\"foreign\"", 1),
        wire.replacen("\"session\"", "\"foreign\"", 1),
        wire.replace("\"step_start\"", "\"tool_use\""),
    ] {
        assert_eq!(parse(&bad, true), Err(Error::Failed));
    }
    for bad in [
        fixture()["answer"]
            .to_string()
            .replace("7-2-4-9", "7-2-4-8"),
        fixture()["answer"]
            .to_string()
            .replace("\"revision\":12", "\"revision\":13"),
        fixture()["answer"]
            .to_string()
            .replace("\"revision\":12", "\"revision\":12,\"revision\":12"),
        "{}".into(),
        "fixture".into(),
    ] {
        let mut transcript = events();
        transcript[1]["part"]["text"] = json!(bad);
        assert_eq!(parse(&stream(&transcript), true), Err(Error::Failed));
    }
}

#[test]
fn errors_expose_only_status() {
    for (status, expected) in [
        (401, Error::Auth),
        (403, Error::Auth),
        (429, Error::Limit),
        (503, Error::Failed),
    ] {
        let wire=json!({"type":"error","error":{"status":status,"message":"fixture","response":"fixture"}}).to_string();
        assert_eq!(parse(&wire, false), Err(expected));
    }
}

#[test]
fn isolated_agent_is_tool_free_and_input_only_goes_to_stdin() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("opencode");
    fs::write(&path, "fixture").unwrap();
    fs::set_permissions(&path, fs::Permissions::from_mode(0o700)).unwrap();
    let executable = executable::Executable::inspect(&path).unwrap();
    let f = fixture();
    let selected = selection(&f);
    let run = command::Run::prepare(&executable, &selected).unwrap();
    let cwd = run.command.get_current_dir().unwrap();
    assert_eq!(fs::read_dir(cwd).unwrap().count(), 0);
    let root = cwd.parent().unwrap();
    assert_eq!(
        fs::metadata(root).unwrap().permissions().mode() & 0o777,
        0o700
    );
    let data = fs::read_to_string(root.join(".config/opencode/opencode.json")).unwrap();
    assert!(!data.contains(selected.request_id));
    let config: Value = serde_json::from_str(&data).unwrap();
    let agent = &config["agents"]["glimpse"];
    assert_eq!(agent["steps"], 1);
    assert_eq!(agent["model"], "opencode-go/qwen3.8-flash");
    assert_eq!(
        agent["permissions"],
        json!([{"action":"*","resource":"*","effect":"deny"}])
    );
    for action in [
        "tool.use",
        "plugin.use",
        "mcp.use",
        "skill.use",
        "websearch.use",
    ] {
        assert!(
            config["policies"]
                .as_array()
                .unwrap()
                .contains(&json!({"action":action,"resource":"*","effect":"deny"}))
        );
    }
    assert_eq!(
        run.command.get_args().collect::<Vec<_>>(),
        [
            "run",
            "--standalone",
            "--archived",
            "-m",
            "opencode-go/qwen3.8-flash",
            "--format",
            "json",
            "--agent",
            "glimpse"
        ]
    );
    assert_eq!(
        serde_json::from_str::<Value>(&run.input).unwrap()["source"],
        selected.source
    );
    assert!(run.command.get_envs().all(|(k, _)| matches!(
        k.to_str().unwrap(),
        "HOME"
            | "PATH"
            | "TMPDIR"
            | "XDG_CONFIG_HOME"
            | "XDG_DATA_HOME"
            | "OPENCODE_CONFIG_CONTENT"
    )));
    fs::rename(&path, temp.path().join("old")).unwrap();
    fs::write(&path, "fixture").unwrap();
    fs::set_permissions(&path, fs::Permissions::from_mode(0o700)).unwrap();
    assert_eq!(executable.verify(), Err(Error::Unavailable));
}

#[test]
fn subprocess_is_bounded_and_cancellable_without_a_provider() {
    let echo = || {
        let mut cmd = Command::new("/bin/cat");
        cmd.env_clear();
        cmd
    };
    let wire = stream(&events());
    let (ok, bytes) = process::execute(echo(), wire.as_bytes(), &|| Ok(())).unwrap();
    assert_eq!(
        parse(std::str::from_utf8(&bytes).unwrap(), ok).unwrap(),
        fixture()["answer"].to_string()
    );
    assert_eq!(
        process::execute(echo(), &vec![1; 128 * 1024 + 1], &|| Ok(())),
        Err(Error::Failed)
    );
    let mut sleeper = Command::new("/bin/sleep");
    sleeper.env_clear().arg("5");
    let count = std::cell::Cell::new(0);
    assert_eq!(
        process::execute(sleeper, b"fixture", &|| {
            count.set(count.get() + 1);
            if count.get() > 2 {
                Err(Error::Cancelled)
            } else {
                Ok(())
            }
        }),
        Err(Error::Cancelled)
    );
}

#[cfg(target_os = "macos")]
#[test]
#[ignore = "requires the local OpenCode.app installation; discovery only"]
fn discover_app_symlink_without_running_cli() {
    let adapter = Adapter::discover().unwrap();
    assert_eq!(
        adapter.executable.location(),
        executable::home().unwrap().join(".local/bin/opencode")
    );
    let metadata = fs::metadata("/Applications").unwrap();
    assert!(!executable::app_parent(
        std::path::Path::new("/Applications/Other.app/opencode-cli"),
        std::path::Path::new("/Applications"),
        &metadata
    ));
    assert_eq!(
        adapter.executable.verify().unwrap(),
        std::path::Path::new(executable::APP)
    );
}
