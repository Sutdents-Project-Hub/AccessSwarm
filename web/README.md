# AccessSwarm web app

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

Open [the app](http://127.0.0.1:5181). Its screens are `/`, `/sites`,
`/run/:site`, `/run/:site/result`, `/your-page` and `/results`. A run in the app
uses simulated key activation. Playwright checks the engine separately with
Chromium keyboard input.

`pnpm build && pnpm preview` serves the built files on
[port 5191](http://127.0.0.1:5191) with the headers from `vercel.json`, so the
content security policy matches the public site.

`pnpm test:e2e` runs three Playwright projects without retries. It needs ports
5181 and 5191 free, or others set with `E2E_PORT` and `E2E_PREVIEW_PORT`. Both
test servers start with an empty `OPENAI_API_KEY`, which wins over `.env.local`,
so a test cannot reach the paid service.

| Project | What it covers |
| --- | --- |
| `browser` | Engine flows against `pnpm dev`, in parallel |
| `native-file-chooser` | The real file window, one worker, after `browser` passes |
| `interface` | The built app in `e2e/interface`: the judge's five steps by mouse, by keyboard and on a phone, pasted pages, a run of each built-in page up to its last answer, the problems an outside review found, axe on every screen in both languages at 390, 768 and 1440 px, 200% and 400% zoom, forced colours and reduced motion |

Run one project with `pnpm exec playwright test --project=interface`.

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
  can pass with zero tasks. Pages with scripts cannot.
- **1** means anything else: an unresolved barrier, a keyboard or Tab mismatch,
  something that a person has to confirm, or a page that offered nothing to
  test. Reports and requested repair files are still written.
- **2** means an invalid invocation or a runtime or output error.

`--method` accepts `scanner`, `single-pass`, `single-pass-best` or `swarm`.
`--time-budget-s 60` ends a run after that many seconds, 300 by default, and
lists the findings that were not processed. The summary also lists what the
preview left out, such as external scripts, and reminds you when a repair makes
a task need clearly more keys. Reports can contain
imported source and should be handled accordingly. The CLI summary and JSON
include `verificationStatus` and a `manualChecks` list with control labels,
selectors and a reason. The [engine API](src/engine/README.md#fields-for-the-interface)
lists the codes.
A `needs-manual-confirmation` result does not count as a pass. For a local
HTML import, scanner mode still inventories observable click effects to
produce this list. It does not propose repairs.

Benchmarks write [development.json](bench/results/development.json). The
freeze SHA covers the engine, benchmark runner and CLI runtime. Actual
axe-core, tabbable, Playwright and Chromium versions are recorded separately.
See the [held-out fixture format](bench/heldout/README.md) and the
[engine API](src/engine/README.md).

These groups of pages are reported separately. The full record is in
[evaluation.md](../docs/evaluation.md).

- **Development**: 28 built-in pages used while writing the repairs.
- **Held-out round 1**: 12 pages written by another AI model that was not shown the repair code.
  The [first run](bench/results/heldout-round-1.json) finished only 3 of 12
  keyboard tasks. It is kept unchanged and led to the later engines. These
  pages have now been seen, so later runs on them are regression checks.
- **Outside review**: 32 [pages from a reviewer](bench/review/README.md), most of
  them written to expose a weakness. They have been seen too.
- **Held-out round 2** and **pages by others**: 12 pages each, run once with the
  frozen third version. The Results screen shows these first runs at the top.
- **Held-out round 3**: 12 pages, run once with the frozen fourth version. The
  current, fifth version corrects what stopped it there.

```sh
pnpm --silent bench --hash
pnpm bench --set heldout --round 3 --freeze <sha>
```

The first run of a group writes `heldout-round-<n>.json` or `others.json` and can
never replace it. If that file exists, the run writes `round-<n>-after-changes.json`
or `others-after-changes.json` instead and marks it as seen.

## Isolation and limits

Imported HTML up to 1 MiB runs in an opaque-origin `allow-scripts` iframe.
Inline scripts and handlers run under a restrictive CSP. The preview blocks
external resources and real submissions, and the parent policy blocks network
navigation of the frame. The agent records attempted navigation or submission
without leaving when possible. An interrupted preview is restored and the
remaining checks continue. Evidence is local and the imported page can interfere
with it because the page and agent share a JavaScript realm.

During Chromium 161 Headless Shell tests on macOS, an infinite source loop
produced a readable error, closed its frame and left the host page usable.
Preview-only checkpoints do not cover all ways to monopolize a renderer.
In the same Chromium environment, an uninstrumented 400 ms child task delayed
host message delivery by 419 ms. The imported-page sandbox offers cooperative
execution limits. Other browsers were not tested.

Automatic tasks compare observable mouse effects with keyboard effects.
Controls without an observable mouse effect are reported separately.
Results may take up to 1.8 seconds to appear. Imported runs probe at most 40
candidates for delegated clicks and explore at most eight new
control sets with up to two opening actions and twelve candidates per set.
Up to four buttons are pressed again after the empty fields in front of them were
filled in with sample answers, because some windows open only then.
The JSON records the explored paths, navigation interruptions and everything
that was skipped. Shadow trees, double clicks, right clicks, things that only the
mouse wheel changes, external scripts and hover rules that cannot be read are
listed for a person. Downloads retain original scripts
around the verified edits. Review executable HTML before distributing it.

## Optional integrations

The app works without any key. With `OPENAI_API_KEY` on the server, Developer can
ask an OpenAI model for a small edit after the built-in repairs run out. Reviewer
tests that edit in the same way. The default model is `gpt-6.2-sol`, set with
`OPENAI_MODEL`. For local use, put the key in the untracked `web/.env.local`.
Read [deployment.md](../docs/deployment.md) about costs, limits and what is sent.

The CLI and benchmark use the model only with `--model`. A local file also needs
`--consent`. `--max-cost-usd` caps the estimated spend. `pnpm model:check` runs
five fixed pages against the live API and costs about US$0.007. See the
[results](../docs/evaluation.md#repairs-by-a-language-model).

`pnpm hermes:sync run.json` uses the local
[Hermes Kanban CLI](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/features/kanban.md)
to create an unassigned run board with event summaries. `HERMES_BIN` can point
to an alternate executable. Import failures report the board name for local
inspection. Only a fake Hermes executable was tested.

Built-in content and SVG illustrations are original. Runtime dependencies
include Acorn (MIT), axe-core (MPL-2.0), diff (BSD-3-Clause), parse5 (MIT), tabbable (MIT), Zod (MIT),
React and React DOM (MIT), Lucide icons (ISC) and the Atkinson Hyperlegible
fonts (OFL-1.1). The toolchain uses Vite, Vitest, Tailwind, tsx,
esbuild, ESLint and typescript-eslint (MIT), TypeScript and Playwright
(Apache-2.0), plus TypeScript declarations (MIT).
