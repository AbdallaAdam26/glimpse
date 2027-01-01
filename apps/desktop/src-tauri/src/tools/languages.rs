//! Which programs understand which files. Every entry speaks the Language Server Protocol.

use super::process;
use std::{
    path::{Path, PathBuf},
    time::Duration,
};

pub struct Language {
    pub name: &'static str,
    /// Endings, and whole names for files without one.
    files: &'static [&'static str],
    /// Files that mark where a project starts. Without one, the open folder is the project.
    markers: &'static [&'static str],
    servers: &'static [(&'static str, &'static [&'static str])],
    /// What the reader can run to get the first one.
    pub install: &'static str,
}

const fn language(
    name: &'static str,
    files: &'static [&'static str],
    markers: &'static [&'static str],
    servers: &'static [(&'static str, &'static [&'static str])],
    install: &'static str,
) -> Language {
    Language {
        name,
        files,
        markers,
        servers,
        install,
    }
}

const STDIO: &[&str] = &["--stdio"];
const NONE: &[&str] = &[];

#[rustfmt::skip]
const LANGUAGES: &[Language] = &[
    language("TypeScript and JavaScript", &["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs"], &["tsconfig.json", "jsconfig.json", "package.json"],
        &[("tsc", &["--lsp", "--stdio"]), ("tsgo", &["--lsp", "--stdio"]), ("typescript-language-server", STDIO)], "npm install --global typescript"),
    language("Python", &["py", "pyi"], &["pyrightconfig.json", "pyproject.toml", "setup.py", "requirements.txt"],
        &[("pyright-langserver", STDIO), ("basedpyright-langserver", STDIO), ("ty", &["server"]), ("pylsp", NONE), ("jedi-language-server", NONE)], "npm install --global pyright"),
    language("Rust", &["rs"], &["Cargo.toml"], &[("rust-analyzer", NONE)], "rustup component add rust-analyzer"),
    language("Go", &["go", "go.mod"], &["go.work", "go.mod"], &[("gopls", NONE)], "go install golang.org/x/tools/gopls@latest"),
    language("C and C++", &["c", "h", "cc", "cpp", "cxx", "hh", "hpp", "hxx", "m", "mm"], &["compile_commands.json", "compile_flags.txt"], &[("clangd", NONE)], "xcode-select --install"),
    language("Swift", &["swift"], &["Package.swift"], &[("sourcekit-lsp", NONE)], "xcode-select --install"),
    language("Java", &["java"], &["pom.xml", "build.gradle", "build.gradle.kts"], &[("jdtls", NONE)], "brew install jdtls"),
    language("Kotlin", &["kt", "kts"], &["build.gradle.kts", "build.gradle", "pom.xml"], &[("kotlin-lsp", STDIO), ("kotlin-language-server", NONE)], "brew install JetBrains/utils/kotlin-lsp"),
    language("C#", &["cs"], NONE, &[("csharp-ls", NONE)], "dotnet tool install --global csharp-ls"),
    language("F#", &["fs", "fsi", "fsx"], NONE, &[("fsautocomplete", NONE)], "dotnet tool install --global fsautocomplete"),
    language("PHP", &["php", "phtml"], &["composer.json"], &[("intelephense", STDIO), ("phpactor", &["language-server"])], "npm install --global intelephense"),
    language("Ruby", &["rb", "rake", "Gemfile", "Rakefile"], &["Gemfile"], &[("ruby-lsp", NONE), ("solargraph", &["stdio"])], "gem install ruby-lsp"),
    language("Lua", &["lua"], &[".luarc.json"], &[("lua-language-server", NONE)], "brew install lua-language-server"),
    language("Zig", &["zig"], &["build.zig"], &[("zls", NONE)], "brew install zls"),
    language("Dart", &["dart"], &["pubspec.yaml"], &[("dart", &["language-server"])], "brew install dart-sdk"),
    language("Scala", &["scala", "sbt", "sc"], &["build.sbt"], &[("metals", NONE)], "brew install metals"),
    language("Haskell", &["hs", "lhs"], &["stack.yaml", "cabal.project"], &[("haskell-language-server-wrapper", &["--lsp"])], "brew install haskell-language-server"),
    language("OCaml", &["ml", "mli"], &["dune-project"], &[("ocamllsp", NONE)], "opam install ocaml-lsp-server"),
    language("Elixir", &["ex", "exs", "heex"], &["mix.exs"], &[("elixir-ls", NONE), ("language_server.sh", NONE)], "brew install elixir-ls"),
    language("Erlang", &["erl", "hrl"], &["rebar.config"], &[("elp", &["server"]), ("erlang_ls", NONE)], "brew install erlang_ls"),
    language("Clojure", &["clj", "cljs", "cljc", "edn"], &["deps.edn", "project.clj"], &[("clojure-lsp", NONE)], "brew install clojure-lsp"),
    language("R", &["r", "R", "rmd"], NONE, &[("R", &["--no-echo", "-e", "languageserver::run()"])], "R -e 'install.packages(\"languageserver\")'"),
    language("Gleam", &["gleam"], &["gleam.toml"], &[("gleam", &["lsp"])], "brew install gleam"),
    language("Nix", &["nix"], &["flake.nix"], &[("nil", NONE), ("nixd", NONE)], "nix profile install nixpkgs#nil"),
    language("Terraform", &["tf"], NONE, &[("terraform-ls", &["serve"])], "brew install hashicorp/tap/terraform-ls"),
    language("Shell", &["sh", "bash", "zsh"], NONE, &[("bash-language-server", &["start"])], "npm install --global bash-language-server"),
    language("HTML", &["html", "htm"], NONE, &[("vscode-html-language-server", STDIO)], "npm install --global vscode-langservers-extracted"),
    language("CSS", &["css", "scss", "less"], NONE, &[("vscode-css-language-server", STDIO)], "npm install --global vscode-langservers-extracted"),
    language("JSON", &["json", "jsonc"], NONE, &[("vscode-json-language-server", STDIO)], "npm install --global vscode-langservers-extracted"),
    language("Svelte", &["svelte"], &["package.json"], &[("svelteserver", STDIO)], "npm install --global svelte-language-server"),
    language("Astro", &["astro"], &["package.json"], &[("astro-ls", STDIO)], "npm install --global @astrojs/language-server"),
    language("YAML", &["yaml", "yml"], NONE, &[("yaml-language-server", STDIO)], "npm install --global yaml-language-server"),
    language("TOML", &["toml"], NONE, &[("taplo", &["lsp", "stdio"])], "brew install taplo"),
    language("Docker", &["dockerfile", "Dockerfile"], NONE, &[("docker-langserver", STDIO)], "npm install --global dockerfile-language-server-nodejs"),
    language("Markdown", &["md"], NONE, &[("marksman", &["server"])], "brew install marksman"),
];

pub fn for_file(relative: &str) -> Option<&'static Language> {
    let name = relative.rsplit('/').next()?;
    let ending = name.rsplit_once('.').map(|(_, ending)| ending);
    LANGUAGES
        .iter()
        .find(|language| language.files.contains(&name))
        .or_else(|| {
            let ending = ending?;
            LANGUAGES.iter().find(|language| {
                language.files.contains(&ending)
                    || language.files.contains(&ending.to_lowercase().as_str())
            })
        })
}

/// The name the protocol uses for a file's language.
pub fn identifier(relative: &str) -> String {
    let name = relative.rsplit('/').next().unwrap_or(relative);
    let ending = name.rsplit_once('.').map_or(name, |(_, ending)| ending);
    match ending.to_lowercase().as_str() {
        "ts" | "mts" | "cts" => "typescript",
        "tsx" => "typescriptreact",
        "js" | "mjs" | "cjs" => "javascript",
        "jsx" => "javascriptreact",
        "py" | "pyi" => "python",
        "rs" => "rust",
        "mod" => "go.mod",
        "h" | "c" => "c",
        "cc" | "cpp" | "cxx" | "hh" | "hpp" | "hxx" => "cpp",
        "m" => "objective-c",
        "mm" => "objective-cpp",
        "kt" | "kts" => "kotlin",
        "cs" => "csharp",
        "fs" | "fsi" | "fsx" => "fsharp",
        "phtml" => "php",
        "rb" | "rake" | "gemfile" | "rakefile" => "ruby",
        "sbt" | "sc" => "scala",
        "hs" | "lhs" => "haskell",
        "ml" | "mli" => "ocaml",
        "ex" | "exs" => "elixir",
        "erl" | "hrl" => "erlang",
        "clj" | "cljs" | "cljc" | "edn" => "clojure",
        "tf" => "terraform",
        "sh" | "bash" | "zsh" => "shellscript",
        "htm" => "html",
        "yml" => "yaml",
        "md" => "markdown",
        other => other,
    }
    .to_owned()
}

/// The closest folder above a file that starts a project, without leaving the open folder.
pub fn project(root: &Path, relative: &str, language: &Language) -> PathBuf {
    let file = root.join(relative);
    file.ancestors()
        .skip(1)
        .take_while(|folder| folder.starts_with(root))
        .find(|folder| {
            language
                .markers
                .iter()
                .any(|marker| folder.join(marker).is_file())
        })
        .unwrap_or(root)
        .to_owned()
}

/// Where a project keeps its own programs, from the closest folder up to the open one.
pub fn own_programs(root: &Path, from: &Path) -> Vec<PathBuf> {
    from.ancestors()
        .take_while(|folder| folder.starts_with(root))
        .flat_map(|folder| {
            ["node_modules/.bin", ".venv/bin", "venv/bin", "vendor/bin"]
                .map(|part| folder.join(part))
        })
        .filter(|folder| folder.is_dir())
        .collect()
}

/// Some programs exist but can't do this job: older TypeScript, or a Rust shortcut with nothing behind it.
fn works(program: &Path, name: &str, folder: &Path) -> bool {
    if !matches!(name, "tsc" | "rust-analyzer") {
        return true;
    }
    let mut command = process::command(program, folder);
    let output = process::run(
        command.arg("--version"),
        b"",
        Duration::from_secs(10),
        16 * 1024,
    );
    let Ok(output) = output else { return false };
    output.ok && (name != "tsc" || native_typescript(&String::from_utf8_lossy(&output.out)))
}

fn native_typescript(version: &str) -> bool {
    version
        .trim()
        .trim_start_matches("Version ")
        .split('.')
        .next()
        .and_then(|major| major.parse::<u32>().ok())
        .is_some_and(|major| major >= 7)
}

pub fn server(
    language: &Language,
    root: &Path,
    project: &Path,
) -> Option<(PathBuf, &'static [&'static str])> {
    let own = own_programs(root, project);
    language.servers.iter().find_map(|(name, args)| {
        let program = process::find(name, &own)?;
        works(&program, name, project).then_some((program, *args))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn files_find_their_language() {
        let name = |path| for_file(path).map(|language| language.name);
        assert_eq!(name("src/a.test.tsx"), Some("TypeScript and JavaScript"));
        assert_eq!(name("deep/Dockerfile"), Some("Docker"));
        assert_eq!(name("Gemfile"), Some("Ruby"));
        assert_eq!(name("A.PY"), Some("Python"));
        assert_eq!(name("notes.txt"), None);
        assert_eq!(name("LICENSE"), None);
        assert_eq!(identifier("a.tsx"), "typescriptreact");
        assert_eq!(identifier("src/main.go"), "go");
        assert_eq!(identifier("Dockerfile"), "dockerfile");
    }

    #[test]
    fn a_project_starts_at_the_closest_marker_inside_the_folder() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().join("open");
        fs::create_dir_all(root.join("apps/web/src")).unwrap();
        fs::write(temp.path().join("package.json"), "{}").unwrap();
        let language = for_file("a.ts").unwrap();
        let find = || project(&root, "apps/web/src/a.ts", language);
        assert_eq!(find(), root);
        fs::write(root.join("apps/web/package.json"), "{}").unwrap();
        assert_eq!(find(), root.join("apps/web"));
    }

    #[test]
    fn only_newer_typescript_has_its_own_server() {
        assert!(native_typescript("Version 7.1.2\n"));
        assert!(!native_typescript("Version 5.9.3\n"));
        assert!(!native_typescript("nonsense"));
    }
}
