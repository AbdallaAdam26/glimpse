# Sources and acknowledgments

The [MIT license](LICENSE) covers original Glimpse work. Dependencies and bundled libraries retain their own licenses.

## Editor study

The [offline editor](prototypes/editor/editor.js) uses [CodeMirror 6](https://codemirror.net/) and [Lezer](https://lezer.codemirror.net/) for the editing surface, syntax and folding. [esbuild](https://esbuild.github.io/) produces the browser bundle. The [package versions](prototypes/editor/package-lock.json) and [copyright and license notices](prototypes/editor/NOTICES.txt) accompany that bundle. [Playwright](https://playwright.dev/) drives the browser checks.

## Design references

[tuicr](https://github.com/agavra/tuicr) inspired the original reading workflow. The diagram studies explore the presentation of interactive chat responses. The [decision record](DECISIONS.md) distinguishes evaluated tools from adopted dependencies.

## Contributions

For any imported or adapted source, record the upstream URL, revision, destination, scope of changes and applicable license here. Preserve required notices with the material. List dependencies in the relevant manifest and lockfile.
