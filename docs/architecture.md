# Architecture

One Vite, React and TypeScript app under `web/`. The public demo is static files. There is no database and no account.

```
web/
  src/engine/      pure logic, no React
    page/          sandbox bridge and injected page agent
    walker.ts      one walking rule for simulated and real keys
    explorer.ts    mouse and keyboard comparison, axe scan, extra checks
    presses.ts     what one press of Enter or Space does, before and after a repair
    developer.ts   repair strategies and their order, with helpers in repair/
    model.ts       checks on optional model edits
    reviewer.ts    task replay, regression checks, verdict
    coordinator.ts board, events, time budget
    verification.ts when a run may be called passed
  src/sites/       built-in sites: HTML, task definition, seeded barriers
  src/ui/          screens, page preview, playback, drawings
  src/i18n/        en and zh-Hant
  api/             optional model proxy, model status
  cli/             Playwright runner that presses real keys
  bench/           benchmark runner and committed results
  e2e/interface/   Playwright tests of the built app
```

## Page sandbox

Imported pages run in an opaque-origin `srcdoc` iframe with
`sandbox="allow-scripts"`. Inline scripts and event handlers run after the
page agent, which saves its native browser functions and observes click,
pointer and mouse listener registration. The agent removes its setup script
from the DOM and validates message source, origin, nonce and payload shape.
The page and agent share a JavaScript realm, so hostile code can still
interfere with measurements. Treat imported evidence as a local diagnostic.
The size limit of 1 MiB counts the visitor's file only. The agent and the small
scripts of our own screens join the copy after that check.

Only scan-capable frames receive the bundled axe source. Each observation
and task still starts in a fresh realm. `localStorage`, `sessionStorage` and
`document.cookie` are empty in-memory stand-ins, because the sandbox refuses
the real ones and the page script would stop. `confirm` answers yes and is
recorded. `<template>` content is kept and cleaned like the rest of the page.
Links that only change the `#` part work normally. The host reuses evidence on identical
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

Explorer compares what a mouse-style interaction does with what the keyboard
attempt does. DOM and attribute changes, file chooser intent, focus, value,
form submission intent, scroll and link navigation intent can serve as
evidence. Mere receipt of a click is insufficient. Writing back the same
attribute value is not an effect, and neither are changes to `tabindex`,
`role` and `aria-*` inside redrawn content. Text that differs on every
attempt, such as a clock, is compared by the element it appears in.

**Waiting.** The mouse replay, the simulated keys and the real keys use the
same rule. They look for the expected result again and again and return as soon
as it appears, for at most 1.8 seconds. The page's own timers are followed, so
an attempt can end early only when nothing it started is still pending.

**Walking.** `walker.ts` is the only description of how to reach a control. The
page agent drives it with events and the CLI drives it with a real keyboard.
It presses Tab, uses arrow keys inside radio groups and widgets, and allows
the several inner stops of a native date field. In a grid the arrows follow rows
and columns, elsewhere the reading order. A group of like controls with a single
Tab stop counts as a widget even without a role. When Tab goes in a circle it
presses Escape and then Tab at each stop. This happens on every page and for
every method. Getting out counts only if visible text near the field says how
(WCAG 2.1.2). If that text tells people to press Escape and then Tab, the walk
does so before typing a Tab into the field. The walk and the Reviewer never
look for anything a repair writes. A unit test collects every attribute, id
and comment that the repairs can produce and checks this.

**One press, one action.** A simulated key sends the events a browser would send,
with `key`, `code` and `keyCode`. When a step fails, Explorer presses Enter and
Space on that control and notes which of them the page already answers. The
repair adds only the missing one, so a key that worked keeps its own behaviour.
On a visitor's own page, something announced as a button that ignores Space
counts as a barrier too. The Reviewer then presses both keys once on both
versions and counts clicks and changes on the page. It rejects a repair if a key
that worked now does more or nothing, or if a new key does more than one click
would. Controls near the repair that hear new key handlers are compared as well,
up to eight per review.

**Finding controls.** Directly registered listeners and inline handlers
identify candidate controls. Roles follow ARIA in HTML, and a label counts
as the control of its hidden native field. For delegated listeners, Explorer
probes plausible descendants. A click on an empty part of the page is tried
first, so a handler that closes a menu from anywhere does not turn every
paragraph into a control. At most 40 candidates are probed. Up to eight
distinct revealed-control sets are explored per page, with at most twelve
candidate controls per set and two opening actions. Everything skipped is
listed for a person. Repair review and real-key verification replay the same
opening steps before operating a revealed control.
A container that listens for clicks on behalf of the controls inside it is not
listed as a control without effect once one of them has reacted.

**Windows behind a form.** Some windows open only when a form is complete. After
the first round, Explorer goes back to at most four buttons with empty fields in
front of them, in the same form or else in the closest block that has fields. It
fills in valid answers by type, limits and simple patterns, picks one option of a
custom list if that is still not enough, and presses the button again. What
appears is then explored like any other opened part. The recorded steps are used
again for the check, the playback and the review. Built-in pages with a task of
their own skip this. A mouse-only × in an opened window is left alone when a real
button there does the same.

**Mouse wheel.** A listener alone says nothing, because many pages follow or stop
scrolling. The scan therefore turns the wheel and looks at the result. Something
is listed for a person only if the wheel changes content and neither a key nor a
button beside it does the same. Number fields, scrolling, decoration that follows
scrolling and page-wide listeners that let the page scroll are left out.

**Hover.** Style rules with `:hover` are tested by applying them for a moment
and checking for newly visible links and buttons. Display, visibility, size,
clipping and accumulated opacity all count. The repair repeats every
declaration of the rule for `:focus-within`. Rules that cannot be read this
way are listed for a person.

**Other checks.** A reorder repeats the page's own drag events with a shared
DataTransfer. A disposable frame attempts incomplete submissions on up to eight
forms to detect newly visible messages outside live regions. CLI and benchmark
runs also supply trusted Tab evidence and repeat a stalled Tab walk on
candidate pages. Native select type-ahead uses Chromium key events including
Unicode text. The runner never sets a value directly during real-key
verification.

## When a run counts as passed

`passed` needs positive evidence. `verification.ts` applies these rules.

| Status | Meaning |
| --- | --- |
| `passed` | No barrier is left, nothing is listed for a person, and at least one task was replayed or the page has no scripts |
| `needs-manual-confirmation` | Something could not be tested. This outranks `failed`, and `manualChecks` says what |
| `failed` | Everything could be tested and a barrier or a failed task remains |
| `not-verified` | The page has scripts, but no task could be derived from it |

These always go to a person: external scripts, styles and embedded pages that the
preview leaves out, blocked network requests, page scripts that throw, custom
elements and shadow trees, hover rules we cannot read, double click, right click,
touch, things that only the mouse wheel changes and single draggable items, a
content security policy of the page that would block added scripts, skipped
candidates, and work cut off by the time budget.

## Data contracts

```ts
type Barrier = { id; kind; selector; severity: 'blocks'|'hinders'|'minor'; wcag: string[]; who: Audience[]; evidence }
type Task    = { id; goal; steps: Step[]; success: Predicate }        // e.g. "the site receives project.pdf"
type Patch   = { id; barrierId; attempt; strategy; author: 'rules'|'model'; before; after; diff }
type Verdict = { patchId; pass; checks: { name; pass; detail }[]; reason? }
type Event   = { seq; at; agent; type; taskId; data }                 // append only
```

The UI renders only from the event list, so a saved run and a live run look the same. The app ships no recorded runs. The only saved run is the visitor's own result, kept for a reload in the same tab.

## Interface

A run has two sets of frames. The engine works in hidden frames. The visitor
watches a separate sandboxed copy of the page, scaled to fit.

```
engine in hidden frames
  events, page-port calls  ->  run/recorder.ts   log of events and checks
                           ->  run/director.ts   scenes: who acts, on which control, which steps passed
                           ->  run/RunStage.tsx  playback: pause, speed, scrub, skip to the end
```

The director is a pure function of the log. It adds no steps or results, and
sets only how long each scene is shown. Playback can be slower than the engine,
and **Skip to the end** follows the newest scene while a check is still running. Each step that
the engine confirmed is repeated in the visible copy with the same key, so the
page and its repair show their own response. The last scene and the result end
on the finished task.

`preview/observer.ts` is a small script added to visible copies only. It reports
the positions of controls, the focused control and the page height, and it
performs the on-screen keys. Escape leaves the page. Where the page needs
Escape itself, in an open window or a field that says "Escape, then Tab", it
gets the first press and the second one leaves. It never reaches the engine's evidence, the
repaired HTML or the diff. In copies that are only for looking, a page cannot
take keyboard focus from the visitor. `preview/FocusPath.tsx` draws the
numbered Tab stops from those positions.

While a check runs, the engine moves focus between its hidden frames.
`run/keys.ts` gives focus back to the visitor and lets Escape leave an imported
page. The key relay it adds to the hidden copies is not part of the result.
Going to another screen ends the check, so nothing takes the keyboard there.
What was approved until then is shown as **not finished**, with a button to
check again. An imported page never starts a check by itself, not even after a
reload.

**Needs a person** is separate from **Fixed** on every screen. A run is shown as
passed only if `verificationStatus` says so. `not-verified` has its own title,
and cards the check never reached are listed as **Not tried**. A reason the
interface does not know yet still appears, with a general sentence.

Small sites keep styles and scripts in files of their own, and a checked page may
not load any. When someone drops a folder or several files, `src/ui/gather.ts`
writes the local styles, scripts, fonts and pictures the page asks for into one
copy. Deferred scripts move to the end of the body, where a browser would run them.
Scripts that import others, files that do not fit and files nobody handed over are
named before the check starts. The engine only ever sees the one copy. Before
anything is shown or downloaded, `separate` puts the visitor's own tags back, so the
code change and the page fit into the original folder. If a repair changed
one of those files, that file stays inside the page.

Real pages are long, so three things keep them readable. On a visitor's own page,
**Show the result now** ends the check and keeps every repair approved so far.
Three or more findings of the same kind share one entry that opens to list the
places. With more than 24 findings, the page drawing shows only those that stop a
keyboard, while the lists still name everything. Words for several pictures are
saved together and the page is checked again once, for up to a minute. That second
look continues the same log. Every card of the first run stays, and a described
picture shows that the words are the visitor's. The words are stored before the
check starts. If it ends early, or its result is too large to keep, the next
check uses them.

`results.ts` arranges the Results screen from the JSON files in
`bench/results`. It holds no scores or page counts:

- Files that cover the same pages form one group. Versions are numbered by first use of an `engineSha256`. One pair of hashes counts as one version, because only the benchmark runner changed between them.
- The top of the screen shows only first runs on pages from outside the development set, oldest first. A file with `"independent": false` never appears there.
- Pages that were already known follow below, with the scores of earlier versions.
- Pages that worked before the repair are drawn in grey, so they cannot be read as a success.
- The chart compares the swarm with the strong single pass. The weak one appears only in the numbers, or where a file has no strong one.
- Any other JSON file in the folder is offered as a download.

Routes are real addresses, and `vercel.json` sends them to `index.html`. The
engine, the built-in pages and the result files load when a screen needs them.
The content security policy allows inline scripts because `srcdoc` frames
inherit it from the app. It blocks every connection outside the site itself and
all nested frames with an address.

## Agents

| Agent | Input | Tools | Output | Never |
| --- | --- | --- | --- | --- |
| Explorer | Page and task | Keyboard walk, task attempt, axe, contrast, text size, colour-only and alt checks | Barriers with evidence | Edits code |
| Developer | One barrier, the relevant source, earlier review reasons | Repair strategies in order, optional model proposal | One small patch | Marks its own work as passed |
| Reviewer | Task, original page, patched page | Task replay, full rescan, checks on parts that worked before | Verdict with reason | Sees the strategy name or Developer's notes |
| Coordinator | Events | Board rules | Next assignment | Invents results |

Reviewer replays the affected tasks first. Only if the target step now succeeds
does it replay all other tasks. It passes a patch only if each affected workflow
advances or finishes, no new axe violation appears, every previously working step
and key still works as before, no focus indicator is lost, text fields still
accept a space, a chosen option still looks different, and the page scripts raise
no new error. When an axe report disappears, a report for the same rule can take
its place up or down the same existing branch. A different rule, an unrelated
branch, a new node, or an additional report while the original remains is treated
as a new violation.

The coordinator queues newly exposed findings from the approved inspection
and replay, with at most 64 cards in total. Excess findings remain visible.
A card can try up to three rule proposals and two optional model proposals. After a later repair advances
the accepted page, the Coordinator may reconsider a blocked card once and
sends the new proposal through independent review. The board event records
the reconsideration, and any remaining blocker stays in **Needs a person**.

A run can be cancelled and has a total time budget of five minutes unless the
caller sets another one. A run that ends early keeps the repairs already
approved, lists the cards nobody finished and is never reported as passed.

Developer orders strategies from least to most intrusive. The order is fixed before the benchmark and is never set per site to stage a failure.
Repairs use the page's own behaviour first: they add only the keys the page does
not answer yet, press its close button, repeat its drag events, and change only the text colour as far as needed. One script
serves all repaired controls and binds again when the page redraws them. A
repair that cannot be confirmed automatically, such as moving a list item
directly, is listed for a person. Names come from visible text next to a field.
Without such text the field stays with a person.

Every run also counts key presses and focus stops per task, before and after.
A clear increase is shown as a reminder and never decides whether a task passed.

## Coordinator and Hermes

The in-app board uses five of the states in the [Hermes Agent](https://github.com/NousResearch/hermes-agent) Kanban (MIT): ready, running, review, blocked, done. `pnpm hermes:sync <run.json>` creates a board and copies a run onto a local Hermes installation through its command line, so the history sits in Hermes' own SQLite database. The app never claims to run Hermes in the browser.

## Optional language model

The optional Developer adapter uses the Responses API with strict JSON,
a 12 KiB source limit and at most six calls per run. It requires explicit
consent, tries built-in rules first and sends only the source around one
finding and any review feedback. Unique exact edits undergo schema and
structural checks followed by the same independent review. Provider errors,
limits, invalid edits and a model that declines hand the card to a person. Words
that a model writes for assistive technology always wait for a person as well. See [deployment](deployment.md)
for server-only settings, costs and retention, and the
[engine API](../web/src/engine/README.md) for event and CLI contracts.

## Limits

Passing a keyboard task is not the same as WCAG conformance or a test with a disabled user.
A page can interfere with its own evidence, because it shares a JavaScript realm with the page agent, so `passed` on an imported page is a local diagnostic and not a certificate. Screen reader output is inferred from names and roles. State these limits in the results screen.
