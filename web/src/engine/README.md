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
with no observed click effect and interrupted checks. If there are entries,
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
| `board.changed` | Barrier ID, state and optional reason, including reconsideration after a later repair |
| `developer.proposed` | Patch and attempt |
| `developer.skipped` | Proposal fallback reason |
| `reviewer.decided` | Patch ID and independent checks |
| `run.finished` | Task totals and human handoffs |

Events are frozen, append-only, sequence-ordered, and validated by
`eventSchema`. `at` is logical time and equals `seq`. Measure elapsed wall
time around the call. The seed is reported, and the current fixed rule order
does not use randomness. The sandbox nonce is independent of the run report.
The 14-page development run on Chromium 161 measured a 1.36-second median
Swarm engine run (0.49–2.65 seconds across the set). The science fair engine
run took 2.30 seconds. The full benchmark took 68.70 seconds. The [development report](../../bench/results/development.json)
also records wall time for independent keyboard replay and the full benchmark.
Individual page requests time out after eight seconds.

Show simulated outcomes as such. The CLI separately verifies with real keys.
Surface blocked cards as **Needs a person**, keep each rejected review visible,
and show `exclusions` before implying coverage of imported pages. Keep focus in
the host UI on user actions and return it from a preview when handling Escape.
The model callback is optional, requires explicit consent, and is omitted in
the inspection page.
