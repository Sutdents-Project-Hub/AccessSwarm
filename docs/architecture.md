# Architecture

One Vite, React and TypeScript app under `web/`. The public demo is static files. There is no database and no account.

```
web/
  src/engine/      pure logic, no React
    page/          sandbox bridge and injected page agent
    explorer/      keyboard walk, task attempt, axe scan, extra checks
    developer/     repair strategies, optional model proposals, diff
    reviewer/      task replay, regression checks, verdict
    swarm/         board, events, coordinator
  src/sites/       built-in sites: HTML, task definition, seeded barriers
  src/ui/          screens and components
  src/i18n/        en and zh-Hant
  api/             optional model proxy
  cli/             Playwright runner that presses real keys
  bench/           benchmark runner and committed results
```

## Page sandbox

Imported pages run in an opaque-origin `srcdoc` iframe with
`sandbox="allow-scripts"`. Inline scripts and event handlers run after the
page agent, which saves its native browser functions and observes click,
pointer and mouse listener registration. The agent removes its setup script
from the DOM and validates message source, origin, nonce and payload shape.
The page and agent share a JavaScript realm, so hostile code can still
interfere with measurements. Treat imported evidence as a local diagnostic.

Only scan-capable frames receive the bundled axe source. Each observation
and task still starts in a fresh realm. The host reuses evidence on identical
HTML and avoids a duplicate check when the final predicate is identical to
the last step. The child CSP starts at `default-src 'none'`. It allows inline scripts and
styles and permits `data:` and `blob:` for images and fonts. Connections,
external scripts and assets, form destinations and nested network frames
are blocked. The app and keyboard harness additionally set `frame-src 'none'`
in the parent document to deny external navigation of the preview itself.
The bridge restores the original preview once per sandbox operation if it
detects a subsequent navigation, with the triggering control when available. An interrupted attempt
does not prevent other tasks from running. Built-in fixtures can emit native
form events with `allow-forms`. The agent handles link defaults and imported
submit buttons after bubbling, preserving page handlers that already cancel
the event. A submit attempt blocked by native validation still counts as
intent. Valid imported attempts can dispatch a sandbox-only submit event.
Static and newly inserted refresh tags are suppressed. The preview copy
records common direct `location` assignments and calls as navigation intents,
and blocks cancellable Navigation API events when exposed. An indirect call
that proceeds is handled by the parent policy and frame recovery. Neither workflow sends a real form request.

The preview copy adds cooperative budget checks to loops in parseable inline
scripts and handlers. A stalled preview closes with an error, and the host
also applies an eight-second request deadline. Synchronous work the guard
cannot reach can still block the host when the browser shares a renderer.
Playback and containment were tested on Chromium 161 Headless Shell on macOS.
An uninstrumented 400 ms task inside the sandbox delayed delivery of a host
message by 419 ms in that browser. These checks do not isolate CPU usage. The source and exported diff
exclude preview instrumentation.

## Keyboard evidence

Explorer compares an observable effect from a mouse-style interaction with
the effect from the keyboard attempt. DOM and attribute changes, file chooser
intent, focus, value, form submission intent, scroll and link navigation
intent can serve as evidence. Mere receipt of a click is insufficient. Controls
with no observed click effect and controls whose checks were interrupted
appear in `manualChecks`, with a selector, description and reason.
`verificationStatus` is `needs-manual-confirmation` while that list is
nonempty, even when the repair list has no remaining barriers. The same
comparison gates click-related findings in built-in workflows. For fixture-specific tasks
such as Escape or reorder, the mouse replay uses the corresponding close or
drag action and the task's existing success predicate.

Pointer replay enters ancestors, moves, presses and releases the target.
A reorder uses a shared DataTransfer across drag start, enter, over, drop and
end. The agent observes disclosure and selection through the next step's
visibility and the target updated by the choice. It also checks visible text
runs and repeated colour markers after actions. A disposable frame attempts
incomplete submissions on up to eight forms to detect newly visible messages
outside live regions. Uncertain observations require manual confirmation.

A cancelled Tab or immediate return of focus identifies the originating
control. CLI and benchmark runs also supply trusted Tab evidence and repeat
a stalled Tab walk on candidate pages. A scoped Escape-then-Tab exit preserves
Tab indentation. Native select type-ahead uses Chromium key-down and key-up
events including Unicode text. The task runner never sets the native select
value directly during real-key verification.

Directly registered listeners and inline handlers identify candidate controls.
For delegated listeners, Explorer probes plausible descendants, including
cards with inline markup and table rows. Equivalent effects on a card and
its text wrapper are grouped. A structural root with no effect stays out of
the manual list when its descendants account for the delegated action.
Independent native controls inside a card retain their own tasks. An arbitrary delegated selector,
asynchronous effects beyond the 65 ms observation window, or trusted-event-only
code can exceed the in-app simulation. Up to eight distinct revealed-control sets are explored per
page, with at most twelve candidate controls per set and two opening actions.
Explorer records the opening path and newly visible controls. Repair review
and real-key verification replay the same opening steps before operating a
revealed control.

Simple inline hover rules of the form `#trigger:hover #menu` or equivalent
single class selectors are tested by temporarily exposing the rule and
checking for visible links or buttons. The repair makes the trigger focusable
and adds a `:focus-within` rule. When the revealed items need visible focus,
a retry adds an outline scoped to the trigger and menu. Complex selectors,
nested CSS rules, media-dependent disclosures, and pointer effects unrelated
to display or visibility still need manual review. Playwright independently
replays the selected tasks with real Tab, Enter, Space and the native file
chooser.

## Data contracts

```ts
type Barrier = { id; kind; selector; severity: 'blocks'|'hinders'|'minor'; wcag: string[]; who: Audience[]; evidence }
type Task    = { id; goal; steps: Step[]; success: Predicate }        // e.g. "the site receives project.pdf"
type Patch   = { id; barrierId; attempt; strategy; author: 'rules'|'model'; before; after; diff }
type Verdict = { patchId; pass; checks: { name; pass; detail }[]; reason? }
type Event   = { seq; at; agent; type; taskId; data }                 // append only
```

The UI renders only from the event list, so a saved run and a live run look the same. Saved runs are labelled.

## Agents

| Agent | Input | Tools | Output | Never |
| --- | --- | --- | --- | --- |
| Explorer | Page and task | Keyboard walk, task attempt, axe, contrast, text size, colour-only and alt checks | Barriers with evidence | Edits code |
| Developer | One barrier, the relevant source, earlier review reasons | Repair strategies in order, optional model proposal | One small patch | Marks its own work as passed |
| Reviewer | Task, original page, patched page | Task replay, full rescan, checks on parts that worked before | Verdict with reason | Sees the strategy name or Developer's notes |
| Coordinator | Events | Board rules | Next assignment | Invents results |

Reviewer passes a patch only if the target step now succeeds and each affected
workflow advances or finishes, no new axe violation
appears, every previously working step still works, and the patch does not
remove an existing focus indicator. When an axe report disappears, a report
for the same rule can take its place up or down the same existing branch.
A different rule, an unrelated branch, a new node, or an additional report
while the original remains is treated as a new violation.

The coordinator queues newly exposed findings from the approved inspection
and replay, with at most 64 cards in total. Excess findings remain visible.
A card can try up to three rule proposals and two optional model proposals. After a later repair advances
the accepted page, the Coordinator may reconsider a blocked card once and
sends the new proposal through independent review. The board event records
the reconsideration, and any remaining blocker stays in **Needs a person**.

Developer orders strategies from least to most intrusive. The order is fixed before the benchmark and is never set per site to stage a failure.

## Coordinator and Hermes

The in-app board uses five of the states in the [Hermes Agent](https://github.com/NousResearch/hermes-agent) Kanban (MIT): ready, running, review, blocked, done. `pnpm hermes:sync <run.json>` creates a board and copies a run onto a local Hermes installation through its command line, so the history sits in Hermes' own SQLite database. The app never claims to run Hermes in the browser.

## Optional language model

The optional Developer adapter uses the Responses API with strict JSON,
a 12 KiB source limit and at most six calls per run. It requires explicit
consent, tries built-in rules first and sends only the active source, one
finding and any review feedback. Unique exact edits undergo schema and
structural checks followed by the same independent review. Provider errors,
limits and invalid edits hand the card to a person. See [deployment](deployment.md)
for server-only settings, costs and retention, and the
[engine API](../web/src/engine/README.md) for event and CLI contracts.

## Limits

Passing a keyboard task is not the same as WCAG conformance or a test with a disabled user. Screen reader output is inferred from names and roles. State these limits in the results screen.
