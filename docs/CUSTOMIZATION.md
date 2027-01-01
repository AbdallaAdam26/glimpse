# Personalization and access

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

[Specification](PRODUCT.md) · Start with a polished default. Make every advanced preference searchable. A user can open Appearance, change a color against real code, undo it and close settings without reading a manual.

## Settings model

Visual controls and an editable file share one schema. Choose file syntax for maintainability during architecture validation. **Proposed precedence**, lowest first, is bundled default, global, active profile, workspace, language within workspace. Show the effective value, its source and a reset action. Permission restrictions cannot be weakened by an imported profile or repository. Validate edits before applying them. A malformed file preserves the last working configuration and points to the affected field.

Save named layouts, including hidden controls, sizes, placement, split axes and desktop windows. Restore by activity and adapt off-screen panes when a monitor disappears. Support portable reading and intelligence profiles. Export a previewable bundle and optionally synchronize via a private Git repository controlled by the user. Exclude credentials, histories, machine paths and private context. Review conflicts and changes before applying or publishing. Never activate imported executable commands automatically.

## Theme studio

Select system, light or dark and choose independent day and night themes. Start from Midnight, an established compatible theme, a copy, a blank theme, a few chosen colors or a local reference image. Preview unsaved changes on the current file, representative syntax, an explanation and a diff. Offer undo, redo, reset per field, cancel, save as, copy and paste, import, export and community sharing. Report unsupported imported fields and retain the original. Sharing is deliberate.

| Group | Editable properties |
| --- | --- |
| Surface | Foreground, background, accent, selection, contrast, border strength, supported transparency, density, motion |
| Code | Functions, variables, classes, parameters, properties, keywords, operators, strings, numbers, comments, types, constants, punctuation, imports and diagnostics |
| Intelligence | Explanations, suggestions, edits, strengths, concerns, activity, diagrams and highlights |
| Git | Added, removed, modified, conflict, branch, blame and review states |
| Type | Separate editor, interface, terminal, Markdown and response fonts and sizes, weight, line height, spacing, ligatures, category italics, fallback fonts, reading width and tab width by language |

Warn on poor contrast and show non-color cues. A terminal can inherit its host font, palette and cursor capabilities. Mark unsupported properties and preserve desktop values.

## Interaction, intelligence and accessibility

Remap shortcuts by context, record multi-key sequences, detect collisions, search by key or command, import and export presets. Include conventional, VS Code-style and optional Vim bindings. Add command chaining and recordable macros in the later editing increment.

Save reusable preferences for technical level, depth, tone, length, visuals, delay, automatic explanations, background scope, context, instructions, provider per capability, permissions, budgets and retention. Display what is effective before dispatch.

Support keyboard navigation, screen readers, reduced motion, high contrast, color-vision alternatives, adjustable dimming, cursor, text scaling, line highlighting, distraction-free mode, whitespace, wrapping, width and relative numbers. Test enlarged text and keyboard-only settings recovery. Flag shortcut conflicts, simulate a corrupt import and verify a secret can never appear in a portable export.
