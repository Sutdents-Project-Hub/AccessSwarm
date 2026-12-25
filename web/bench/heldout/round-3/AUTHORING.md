# AccessSwarm held-out pages · Round 3

I wrote these pages as the independent Codex worker for round 3, using the supplied task description and site schema. I did not inspect the repair code, development sites, prior fixtures or other worktrees. All organisations, services and records here are fictional.

## Method

Each document has one service goal with observable intermediate results and a visible final receipt. Six use English and six use Traditional Chinese. I varied the controls, layout, event handling and state model across the set. The first seven rows below require keyboard repairs. In the first four, fixing just the first barrier exposes another on the same path. The next three are operable with a perceptual or labelling issue. The last two are operable controls with deliberately small secondary print so each page has a genuine seed.

## Page notes

| Page | Service and observed barrier | Manual repair summary |
| --- | --- | --- |
| quay-dispatch | A freight manifest picker is skipped by Tab at `#manifest` (click-only-upload), followed by a pointer-only release control at `#release` (unreachable-control). | Restore the file input to the tab order and use a native send button. |
| ink-run | A print reorder combobox ignores Enter at `#stock` (custom-select), and the focusable quote control at `#quote` ignores Enter (failed-activation). | Support keyboard opening, option movement, selection and dismissal, then use a native quote button. |
| loom-ledger | The weaving licence menu at `#tools` opens on hover (hover-menu), and the preview captures Tab and Escape at `#terms` (focus-trap). | Allow keyboard activation of the disclosure and let the native dialog handle traversal and dismissal. |
| petal-route | The florist cannot move `#books` above the hotel with Arrow Up (drag-only-ordering) or tab to `#assign` (unreachable-control). | Add keyboard reordering with focus retention and a position update, then use a native dispatch button. |
| sound-shelf | The audio export menu opens, but its dialogue item `#dialogue` is outside the tab order with no menu focus management (unreachable-menu). | Move focus into the menu on opening and support arrow navigation, dismissal and focus return. |
| kilowatt-log | The meter form accepts the submission mode only on pointer contact with `#post` (failed-submit). | Read the submitter from the form submission event. |
| tide-parcel | Space leaves the refill pouch checkbox `#pouch` unchanged (failed-activation). | Route Space through the existing checkbox toggle. |
| wardrobe-tag | The garment ticket field `#ticket` has adjacent text without a programmatic label (missing-label). | Associate the visible label with the input. |
| proof-cycle | The editorial reminder deadline `#cutoff` is pale grey on white (low-contrast). | Darken the deadline text against its white background. |
| parcel-stamp | The postmark artwork `#stamp` has no text equivalent for its composition (missing-alt). | Describe the windmill, birds and shore inside the circular mark. |
| rain-barrel | The balcony checklist has a 9 px edition code at `#edition` (very-small-text). | Set the edition code to one root em. |
| spindle-kit | The bindery tray reference `#batch` uses 8 px text (very-small-text). | Set the batch reference to one root em. |

## Verification

A verification directory outside this repository contains the dependency lock, schema, harness and transient edits. No repair scripts are embedded in the fixtures.

The harness validates the 12 JSON files against the supplied Zod schema, checks UTF-8 HTML sizes and indentation, and verifies unique identifiers and selector resolution in Chromium. One worker opens a fresh document for each path and checks each step and the final receipt. It rejects page exceptions and unexpected network requests.

The pointer pass uses clicks, hover, dragging and the dialog close button. Text entry uses real keystrokes. The native meter selector uses its initial letter, including after a pointer click in the pointer pass. The keyboard driver uses Tab and key events, with Arrow Down inside the repaired combobox. It never sets focus directly. The file picker must emit a chooser event before Playwright supplies an in-memory file named manifest.pdf. The delivery page checks its name and size only.

I ran axe-core on initial, relevant expanded and completed states of the original and repaired documents. The expected automatic violations are label on `#ticket`, color-contrast on `#cutoff` and image-alt on `#stamp`. Computed font sizes and keyboard behaviour are separate checks. These runs cover headless Chromium and the specified paths only. They do not establish screen reader compatibility or cross-browser conformance.

The final run used Playwright 1.58.2, Chromium 145.0.7632.6, Zod 4.6.7 and axe-core 4.14.1. All 12 pointer runs passed. Five original keyboard runs passed and seven stopped at their first seeded control. All four single-repair reruns reached the second seeded stop. All 12 fully repaired keyboard runs passed. The original documents yielded only the three expected axe violations, and the repaired documents yielded none.
