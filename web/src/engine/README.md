# Engine API

Import from `src/engine/index.ts` in the Vite application. The coordinator,
strategies, contracts and evidence rules have no React dependency. A custom
runtime can implement `PagePort` with `inspect` and `runTask`.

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
The CLI also merges interruptions from real-key playback into those report
fields. Imported code shares the agent's realm and can interfere with this
evidence.
`mountSandbox(host, source, { title, onEscape })` provides a separate preview,
with `ready`, `request`, and `close`. Close it when leaving the screen.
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
reason `uncertain`. Controls can have `readOnly`, `hover` and `draggableBefore`
hints. An observed pointer entry can set `Observation.hover`.
`mountSandbox` accepts `playbackOnly: true` for frames that never call inspect.
The CLI records a repeated Tab stop in `originalOrder.stall` when more
controls follow and repeats this real-key check during review. The in-app
walk remains simulated. An editor exit uses Escape followed by Tab or
Shift+Tab. Plain Tab retains the original editor behavior.

## Optional model adapter

Pass `model: { consent: true, propose }` only after the user approves sending
the current source. The adapter must POST the `ModelProposal` as JSON to
`/api/propose` and return its parsed response. This replaces the older
whole-document answer format with `{ edits: [{ find, replace }], model, usage? }`.
Matches must be unique, non-overlapping ranges of the original document.
A proposal cannot change the DOM skeleton, scripts, handlers or protected
attributes. Human review before exporting or using code is still necessary.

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

Only the last three commands opt into paid proposals. The three-case check
uses only fixed local examples. See [deployment](../../../docs/deployment.md)
for credentials and data handling. The CLI reports estimates at standard
input/output rates, without cache discounts. A missing usage record holds
its full reservation. Unsupported pricing fails closed. Actual charges can differ.

Show simulated outcomes as such. Keep each rejected review visible and show
`exclusions` before implying coverage. Return focus to the host when leaving
the preview. Screen-reader announcements require manual confirmation.
