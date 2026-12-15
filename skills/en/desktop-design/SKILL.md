---
name: desktop-design
description: How a desktop app looks and feels - one scale (type, spacing, corners, colour), two themes, measured contrast, component rules; loaded only in a desktop-app project (eframe/egui/tauri in Cargo.toml, or the owner asks for a desktop program).
---

Source: Craft Anything `docs/design-system.md` + `pitfalls.md` "Design" (MIT OR Apache-2.0), distilled.

**Feeling first:** `docs/INTENT.md` > the wanted feeling (calm/focused, fast/practical, professional, playful) drives every design decision. Missing? `cv intent "<request>" --apply`.

## Be reuse-first (for quality, not laziness — K42)
- Inventing from scratch is not the way (this is the direction): find the best ready component for the job on the web and, if its licence allows (MIT/Apache/BSD), install it; search when needed and pick the most mature one. Ready and battle-tested always beats hand-made — speed and quality come together from here.
- Forking a permissibly licensed project wholesale and transforming it is allowed too (licence notice/credit goes into `THIRD_PARTY_NOTICES`); scale to the job — a component or a whole ready app is your call.
- Do not embed blindly: take only the part that serves the job, adapt it to your data/rules, and test it. The product's core logic (data, rules) is yours; ready wins in the UI/infrastructure layer.
- If the licence does not allow it, do not use it: find another ready one or build it yourself. Never copy a source without its `LICENSE` attribution.
- **Modern-stack bar (K43):** Owner-facing product UI is built on a current stack (web/Electron/Tauri, egui, or an equivalent current component ecosystem). Legacy toolkits (Tkinter and the like) are forbidden for product UI — "it produces an exe fast" does not pass the quality bar; being preinstalled is not a selection reason. (Internal diagnostic scripts are a different thing; a product is not a script.)

## One scale (screens never write a number)
- Type: headings 26/18/16, body 15, small 14, label 13, caption 12; below 12 only in dense lists. Paragraph line height 1.45×.
- Spacing: 2, 4, 8, 12, 16, 24, 32 (4/8 grid). Corners: 4 (list rows), 6 (controls), 8 (cards, windows).
- Control height: 24 (toolbars), 32 (default), 40 (main fields), 48 (the one thing a screen is for).
- Colours from theme tokens (`canvas` < `card` < `field`); a new number is a change to the scale, not to a screen. No literal `#hex`/pixel sizes left in screen code.

## Two themes, measured contrast
- Dark and light together; look at both (`cv check` picture + light theme).
- Text/background ≥ 4.5:1, control edges and scroll bars ≥ 3:1 (WCAG). Computed, not eyeballed: a theme change re-measures in the test.
- A visible focus ring on every control for keyboard users.

## Component rules
- The screen's one main action = primary button; the rest secondary/quiet. Cannot-undo = danger colour + confirmation.
- An empty screen is never blank: one sentence like "Pick an item on the left or add a new one".
- Messages: confirmations fade by themselves, errors stay until dismissed; shown where the owner is looking.
- A dropdown list is as wide as its widest row and scrolls after ~9 rows.

## A UI that never freezes
- No disk reads or folder scans while drawing (they repeat every frame). Heavy work in the background, results through a channel.
- egui's own `Spinner`/`ProgressBar::animate` redraw every frame: a paced animation of your own or a still "working" label.
- Something measured after drawing is a frame late: take its size from the previous frame.

## When "like X" is asked: extract the reference first
Before writing code, write the reference's (Obsidian, VS Code, Notion, Figma...) layout as 8-10 items and build the screen to it. Example (an Obsidian-style notes app):
- A thin **icon strip** on the left (files, search, tags), next to it a fixed-width tree; a tree row is arrow + name, no box or frame.
- **Flat tabs** on top (the selected tab merges into the background), the close × only on hover.
- A centred, narrow reading column (~700 px); scaled headings, body 15-16 px, line height 1.5.
- Buttons are **icons without frames** (a light background on hover); a text button only for the primary job.
- A collapsible right panel (outline, backlinks); a thin, quiet status bar.
- Colour: one accent (selection, links); the rest shades of grey.

## How these rules are applied in egui
- In a Tauri/frontend project this section is invalid; apply `templates/ui-kit/tokens.css` instead.
- Side panel: `SidePanel::left(..).resizable(true).default_width(250.0).width_range(180.0..=420.0)`; its rows are drawn with `ui.set_max_width(..)` or a fixed width. Otherwise the content grows the panel every frame ("the sidebar widens forever").
- Frameless button: `Button::new(..).frame(false)` or your own `ghost` button; icons are drawn as vectors (`Painter` lines/circles) or from an embedded icon font; never emoji or ASCII arrows ("v", "<", ">").
- Font: on Windows load the system font (Segoe UI for text, Consolas for code); try Turkish letters.
- Long text is wrapped with `LayoutJob`; a label inside `ui.horizontal` does not wrap, it overflows.
- Built-in design skills (in the package, read when needed; open only the one whose label fits):
  - `accessibility-wcag22-tr` — when: designing/building UI and running a first-pass accessibility check (WCAG 2.2).
  - `beautiful-ui-builder-tr` — when: producing a new screen/product UI that needs a visual direction and brief.
  - `design-foundations-tr` — when: designing new UI or improving an existing one (hierarchy, typography, spacing, colour basics).
  - `frontend-design-anthropic` — when: a distinctive, non-templated visual identity is wanted for new/reshaped UI.
  - `turkish-ui-copy-tr` — when: writing Turkish UI copy (buttons, errors, empty states).
  - `ui-design-review-tr` — when: reviewing existing UI for quality, usability, responsive and accessibility findings.
  - `ux-psychology-tr` — when: making a perception, attention or cognitive-load decision.

## Visual review and correction
Open both wide and narrow captures from `cv check --self`. Compare real content against a mature reference **item by item, yes/no**. Leave unseen states open. Try the primary action, navigation, settings, empty and error states and keyboard focus where applicable. Record the failed step, user impact, correction and retest result. Never turn checklist counts into an efficiency percentage.

After `cv check`, prepare the current output for review with `cv check review --template`. Record the independent reviewer's observation separately from the owner's actual decision. Never accept your own work. Report a pending review when evidence is missing.

When the owner reports a visual bug, first **reproduce it** (resize the window, wait a few seconds, click); never tell the owner "I don't see it".

## Mock-up (only for a vague request)
For a concrete job there is no mock-up; the first delivery is a working slice (`cv-init` §0b). If the request is vague and the owner will choose a look: skeleton + made-up sample data, the picture and "what I understood" shown together; a mock-up is never offered as a delivery.
