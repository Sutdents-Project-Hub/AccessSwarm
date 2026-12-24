# AccessSwarm web engine

Run from this directory with Node.js 22.23 or newer and pnpm 10.

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

Open [the local inspector](http://127.0.0.1:5181). Pick a built-in page or paste
or open an HTML file, then run the engine. The inspector shows original and
repaired frames, repair and review events, the HTML download, and the unified
diff. It uses simulated key activation. Playwright independently verifies the flow using Chromium keyboard input.
The browser project runs in parallel. Its successful completion starts the
one-worker native file chooser project. Both run from `pnpm test:e2e` without
test retries.

```sh
pnpm check-page --site science-fair --output run.json
pnpm check-page --file ./page.html --output run.json --write repaired.html
pnpm bench --set development
```

`check-page` verifies original and final Tab order and replays keyboard tasks.
It prints a human-readable summary to stderr and emits JSON to stdout unless
`--output` is supplied. Use `pnpm --silent check-page` for JSON-only stdout.
`--write repaired.html` creates the repaired HTML and `repaired.patch`.
Output paths must be distinct from the input. The default refuses existing
files. Use `--force` to replace the selected output files. The summary labels
findings by control text and dialog name, when available, with the selector
after the description.

- **0** means all evidenced keyboard tasks passed, the Tab sequences agreed,
  and the report has no remaining barriers or manual checks. Static pages
  can pass with zero tasks.
- **1** means an unresolved barrier, keyboard or Tab mismatch, or a control
  needing manual confirmation remains. Reports and requested repair files
  are still written.
- **2** means an invalid invocation or a runtime or output error.

`--method` accepts `scanner`, `single-pass`, or `swarm`. Reports can contain
imported source and should be handled accordingly. The CLI summary and JSON
include `verificationStatus` and a `manualChecks` list with control labels,
selectors and either `no-observed-effect` or `interrupted` as the reason.
A `needs-manual-confirmation` result does not count as a pass. For a local
HTML import, scanner mode still inventories observable click effects to
produce this list. It does not propose repairs.

Benchmarks write [development.json](bench/results/development.json). The
freeze SHA covers the engine, benchmark runner and CLI runtime. Actual
axe-core, tabbable, Playwright and Chromium versions are recorded separately.
See the [held-out fixture format](bench/heldout/README.md) and the
[engine API](src/engine/README.md).

[heldout.json](bench/results/heldout.json) is the first run on 12 pages written
by an author who had not seen the repair code. Only 3 of 12 keyboard tasks could
be finished, with any method. The swarm found 11 of 27 listed barriers and
repaired 6. This result is kept unchanged. It shows that the first engine was
fitted to its own development pages.

## Isolation and limits

Imported HTML up to 1 MiB runs in an opaque-origin `allow-scripts` iframe.
Inline scripts and handlers run under a restrictive CSP. The preview blocks
external resources and real submissions, and the parent policy blocks network
navigation of the frame. The agent records attempted navigation or submission
without leaving when possible. An interrupted preview is restored and the
remaining checks continue. Evidence is local and the imported page can interfere
with it because the page and agent share a JavaScript realm.

During Chromium 161 Headless Shell tests on macOS, an infinite source loop
produced a readable error, closed its frame and left the inspector usable.
Preview-only checkpoints do not cover all ways to monopolize a renderer.
In the same Chromium environment, an uninstrumented 400 ms child task delayed
host message delivery by 419 ms. The imported-page sandbox offers cooperative
execution limits. Other browsers were not tested.

Automatic tasks compare observable mouse effects with keyboard effects.
Controls without an observable mouse effect are reported separately.
Delegation detection and asynchronous observation are bounded by the rendered
candidates and the observation window. Imported runs explore at most eight new
control sets with up to two opening actions and twelve candidates per set.
The JSON records the explored paths and navigation interruptions. Hover
repairs cover simple inline descendant rules that reveal links or buttons
through display or visibility. Complex CSS menus need manual verification. Downloads retain original scripts
around the verified edits. Review executable HTML before distributing it.

## Optional integrations

The browser workflow needs no server credentials. `api/propose.ts` requires
server-side `LLM_API_KEY` and `LLM_MODEL` and explicit per-request consent.
`LLM_BASE_URL` can point to an OpenAI-compatible endpoint. The in-process limit
is eight proposals per minute and each upstream request times out after 6.5
seconds. Multi-instance installations need a shared provider or gateway budget.
The endpoint was tested with a fake HTTP server. Vite serves the rule workflow.
The optional endpoint is implemented for a serverless host.

`pnpm hermes:sync run.json` uses the local
[Hermes Kanban CLI](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/features/kanban.md)
to create an unassigned run board with event summaries. `HERMES_BIN` can point
to an alternate executable. Import failures report the board name for local
inspection. Only a fake Hermes executable was tested.

Built-in content and SVG illustrations are original. Runtime dependencies
include Acorn (MIT), axe-core (MPL-2.0), diff (BSD-3-Clause), parse5 (MIT), tabbable (MIT), Zod (MIT),
React and React DOM (MIT). The toolchain uses Vite, Vitest, Tailwind, tsx,
esbuild, ESLint and typescript-eslint (MIT), TypeScript and Playwright
(Apache-2.0), plus TypeScript declarations (MIT).
