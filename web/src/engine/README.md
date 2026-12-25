# Engine API

Import from `src/engine/index.ts` in the Vite application. The coordinator,
strategies, contracts and evidence rules have no React dependency. A custom
runtime can implement `PagePort` with `inspect` and `runTask`. `observeClick` and
`pressOnce` are optional. Without `pressOnce` a repair adds both keys and the
Reviewer cannot notice a key that acts twice.

```ts
const port = createBrowserPagePort(probeHost)
const outcome = await runSwarm(port, {
  source: { mode: 'user', html },
  onEvent: (event) => renderEvent(event),
})
```

Pass `tasks` from `developmentSites` for a built-in fixture, with
`mode: 'fixture'`. Only explicitly reviewed, repository-owned HTML belongs in
fixture mode. Use user mode for pasted HTML and uploads. Inline executable
content runs in an opaque frame. Hosts need the parent policy `frame-src 'none'`
used by the shipped app and Playwright harness to deny external frame
navigation.
Without tasks, Explorer derives them from the rendered controls and forms.
Click-related tasks require an observed mouse effect. `beforeInspection.noEffect`
lists tested selectors that showed none. `beforeInspection.exploredStates`
contains opening paths and newly visible controls, and `navigation` lists
interruptions attributed to controls where available. Read `manualChecks`
with `verificationStatus` before showing a pass. The list includes controls
with no observed click effect, interrupted checks and uncertain observations. If there are entries,
the status is `needs-manual-confirmation`, even with zero remaining barriers.
A page with scripts but no derived task is `not-verified`.
The CLI also merges interruptions from real-key playback into those report
fields. Imported code shares the agent's realm and can interfere with this
evidence.
`mountSandbox(host, source, { title, onEscape })` provides a separate preview,
with `ready`, `request`, and `close`. Close it when leaving the screen.
Its option `companion` takes trusted markup of the host, such as a script that
reports positions. It joins the preview after the page was checked and cleaned, so
it does not count towards the 1 MiB limit. `accompany(host, markup)` does the same
for every frame that a page port opens in that host.
`path` returns stable selectors, tab indices and frame-document coordinates.
`inspect` also returns controls and evidence. `focus`, `activate`, and `check`
support a controlled walkthrough. The app can display `outcome.html` in another
sandbox and export `outcome.diff` as a unified patch.

| Event | Data |
| --- | --- |
| `run.started` | Method and seed |
| `explorer.completed` | Original inspection, barriers and simulated task results |
| `board.changed` | Barrier ID, state and optional reason. A new card after approval carries `discovered` (full Barrier) and `revision` |
| `developer.proposed` | Patch and attempt. Model patches include `model` metadata |
| `developer.skipped` | Proposal fallback reason and any available model metadata |
| `reviewer.decided` | Patch ID and independent checks |
| `run.finished` | Task totals, human handoffs, `cardLimit` (64) and `omitted` count |

Events are frozen, append-only, sequence-ordered, and validated by
`eventSchema`. `at` is logical time and equals `seq`. Measure elapsed wall
time around the call. The seed is reported, and the current fixed rule order
does not use randomness. The sandbox nonce is independent of the run report.
Individual requests time out after eight seconds. For timings see the
[benchmark and workload definitions](../../../docs/evaluation.md).

## Options for a run

| Option | Meaning |
| --- | --- |
| `method` | `scanner`, `single-pass`, `single-pass-best` or `swarm` (default) |
| `signal` | An `AbortSignal`. Repairs accepted so far are returned. The promise rejects with `RunStopped` only if no first scan exists yet |
| `timeBudgetMs` | Total time for the run, 300,000 ms by default (`defaultTimeBudgetMs`). Same behaviour as `signal` when it runs out |

`single-pass-best` applies the rule that fits each finding best, once and
without review. `single-pass` always applies the first rule and is kept so
that older results stay comparable.

## Fields for the interface

All of these are optional additions. Older saved runs do not have them.

| Field | Meaning |
| --- | --- |
| `Outcome.effort[]` | One entry per task: `taskId`, `before`, `after`, `comparable` and sometimes `notice` |
| `effort[].before`, `.after` | `{ keys, stops }`. `keys` counts every key press, including the ones that operate a control. `stops` counts the controls that received focus on the way |
| `effort[].comparable` | False when the task could not be finished before, so the two numbers do not describe the same journey |
| `effort[].notice` | `increased` when the repaired page needs at least 8 more keys and 1.5 times as many, `long-path` from 100 stops. Show it as a reminder. It never decides a status |
| `TaskResult.effort`, `StepResult.keys` | The same counts for one replay and one step |
| `Outcome.stopped` | `{ reason: 'aborted' or 'time-budget', unprocessed }`. `unprocessed` holds the ids of cards nobody finished |
| `manualChecks[].code` | The cause behind `reason`, see below |
| `StepResult.trap.undisclosed` | Escape then Tab does leave the field, but nothing visible says so |
| `StepResult.presses` | What one press of `enter` and `space` did at this step: `pass`, `clicks` and `changes` |
| `Barrier.hint` | The placeholder of a field without a name |
| `Barrier.pattern` | A selector that finds this part again after the page has drawn it anew |
| `Barrier.handledKeys` | Keys the page already answers on this control. The repair leaves them alone. An empty list means neither |

| `code` | Shown when |
| --- | --- |
| `external-script`, `external-style`, `embedded-content` | The preview leaves this part of the page out |
| `blocked-request` | The page asked the network for data |
| `script-error` | A page script failed in the preview |
| `custom-element` | A component or shadow tree was not looked into |
| `hover-rule` | A `:hover` rule could not be read |
| `unsupported-event` | Double click, right click, touch, a single draggable item, or a result that only the mouse wheel gives |
| `page-csp` | The policy of the page would block scripts that a repair adds |
| `candidate-limit` | More controls or states than one run explores |
| `time-budget` | The run ended before everything was checked |
| `direct-reorder` | A repair moves a list item itself, so check that the page saves the order |

In the app the keys are counted during simulated playback. The CLI report has
its own `effort` list from real key presses.

Reviewer checks are named `Target task or check`, `No new axe violations`,
`Previously working steps`, `Visible focus`, `Text entry`, `State styles` and
`Page scripts`. When the target fails, the other tasks are not replayed, and
`Previously working steps` and `State styles` are absent.
`Previously working steps` also names a control and key, such as `#save (space)`,
when that key now does something else than before. `Target task or check` fails when
one press of a new key does more than one click would.

## Incremental verification

Read the initial findings from `explorer.completed` and append later
`board.changed.data.discovered` entries. Each accepted revision already has a fresh
inspection and replay, so the coordinator uses those observations directly.
A repair can advance an affected workflow to the next failed step. It cannot
lose a previously passing step or a completed task. An unmet final predicate
after all steps pass still fails review. Treat `remaining`, human handoffs,
omissions and the final verification status separately from task completion.

Optional fields preserve earlier run formats. `StepResult.trap` attributes a
cancelled Tab or immediate refocus to the control holding focus.
`StepResult.dynamic` marks a runtime insertion and `interaction` records a
mouse-based classification. `TaskResult.issues` carries presentation findings
visible during replay. `Inspection.uncertain` can add manual checks with
reason `uncertain`. Controls can have `readOnly` and `draggableBefore`
hints. `Step.hover` marks a step where pointing alone was enough for a mouse. An observed pointer entry can set `Observation.hover`.
`mountSandbox` accepts `playbackOnly: true` for frames that never call inspect.
The CLI records a repeated Tab stop in `originalOrder.stall` when more
controls follow and repeats this real-key check during review. The in-app
walk remains simulated. Both follow the rule in `walker.ts`. An editor exit
uses Escape followed by Tab or Shift+Tab, and a visible sentence next to the
field says so. Plain Tab retains the original editor behavior.

## Optional model adapter

Pass `model: { consent: true, propose }` only after the user approves sending
the current source. The adapter must POST the `ModelProposal` as JSON to
`/api/propose` and return its parsed response. This replaces the older
whole-document answer format with `{ edits: [{ find, replace }], model, usage? }`.
Matches must be unique, non-overlapping ranges of the original document.
A proposal cannot change the DOM skeleton, visible text, scripts, handlers or
protected attributes, hide an element, remove a name or take a control out of the
Tab order. Protected attributes include everything that loads or
links to another address, such as `src`, `srcset`, `poster`, `background`,
`ping` and `url(` in a style, and everything that hides content. Human review before exporting or using code is still necessary.

A page over 12 KiB is cut to whole tags around the element. Scripts, style sheets, the
code in event attributes, comments and embedded files are left out. Edits are still matched against the full page. A model that declines
answers `{ error: 'no-edit' }`. Words it writes for assistive technology add a manual
check with the code `model-words`, so the run is never `passed` on them alone.

The engine tries up to three rules, then at most two model calls per card
and six calls per run. It sends the actual review reason and a failed
step when available. A later rule reconsideration uses attempt 4 or 6.
The Reviewer receives only the target, sources, patch ID and tasks.
Read `event.data.model` for the model ID in `model`, per-card `call`, and
optional `usage` with inputTokens, cachedTokens, outputTokens and reasoningTokens.
An omitted usage record is unknown. Blocked cards remain with a person.

```sh
pnpm check-page --site science-fair
pnpm check-page --file example.html --model --consent --max-cost-usd 1
pnpm bench --set development --model --max-cost-usd 1
pnpm model:check
```

Only the last three commands opt into paid proposals. The five-case check
uses only fixed local examples. See [deployment](../../../docs/deployment.md)
for credentials and data handling. The CLI reports estimates at standard
input/output rates, without cache discounts. A missing usage record holds
its full reservation. Unsupported pricing fails closed. Actual charges can differ.

Show simulated outcomes as such. Keep each rejected review visible and show
`exclusions` before implying coverage. Return focus to the host when leaving
the preview. Screen-reader announcements require manual confirmation.
