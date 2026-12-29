use super::*;

#[test]
fn generated_directory_names_can_be_stems_only_for_eligible_files() {
    let p = Project::new();
    for stem in [
        "cache",
        "build",
        "dist",
        "coverage",
        "out",
        "target",
        "tmp",
        "logs",
        "DerivedData",
        "__pycache__",
    ] {
        let path = format!("src/{stem}.ts");
        fs::write(p.root.join(&path), "module").unwrap();
        for spec in [format!("./{stem}"), format!("./{stem}.ts")] {
            assert_eq!(p.peek(&spec).unwrap().relative_path, path);
        }
    }
    for stem in [
        "secret",
        "access_token",
        "passwd",
        "kubeconfig",
        "keys",
        "private",
        "pem",
    ] {
        fs::write(p.root.join(format!("src/{stem}.ts")), "blocked").unwrap();
        assert!(p.peek(&format!("./{stem}")).is_err(), "{stem}");
    }
}

#[test]
fn bare_conflicts_and_excluded_directories_never_become_routes() {
    for directory in [true, false] {
        let p = Project::new();
        fs::write(p.root.join("src/cache.ts"), "module").unwrap();
        let bare = p.root.join("src/cache");
        if directory {
            fs::create_dir(&bare).unwrap();
            fs::write(bare.join("index.ts"), "blocked").unwrap();
        } else {
            fs::write(bare, "blocked").unwrap();
        }
        for spec in [
            "./cache",
            "./cache/",
            "./cache/index.ts",
            "./cache/../cache.ts",
        ] {
            assert!(p.peek(spec).is_err(), "{spec}");
        }
        assert_eq!(p.peek("./cache.ts").unwrap().text, "module");
    }
    let p = Project::new();
    fs::write(p.root.join("src/helper.ts"), "module").unwrap();
    fs::write(p.root.join("src/helper"), "bare").unwrap();
    assert!(p.peek("./helper").is_err());
    fs::create_dir(p.root.join("src/other")).unwrap();
    fs::write(p.root.join("src/other.ts"), "module").unwrap();
    assert!(p.peek("./other").is_err());
    assert_eq!(p.peek("./other.ts").unwrap().text, "module");
}

#[test]
fn actual_candidate_rules_and_ambiguity_apply_to_cache_stem() {
    let p = Project::new();
    fs::write(p.root.join("src/cache.ts"), "module").unwrap();
    for rule in [".gitignore", ".glimpseignore"] {
        let rules = p.root.join(rule);
        fs::write(&rules, "src/cache.ts\n").unwrap();
        assert!(p.peek("./cache").is_err());
        assert!(p.peek("./cache.ts").is_err());
        fs::write(&rules, "cache/\n").unwrap();
        assert_eq!(p.peek("./cache").unwrap().text, "module");
    }
    fs::write(p.root.join("src/cache.js"), "other").unwrap();
    assert!(p.peek("./cache").is_err());
    assert_eq!(p.peek("./cache.ts").unwrap().text, "module");
    fs::write(p.root.join(".gitignore"), "cache.js").unwrap();
    assert!(p.peek("./cache").is_err());
}

#[cfg(unix)]
#[test]
fn bare_or_suffixed_links_block_implicit_resolution() {
    for name in ["cache", "cache.js", "cache.ts"] {
        let p = Project::new();
        if name != "cache.ts" {
            fs::write(p.root.join("src/cache.ts"), "module").unwrap();
        }
        std::os::unix::fs::symlink(&p.source, p.root.join("src").join(name)).unwrap();
        assert!(p.peek("./cache").is_err(), "{name}");
    }
}
