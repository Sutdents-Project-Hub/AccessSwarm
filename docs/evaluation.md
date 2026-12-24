# Evaluation

**Question.** Does an independent reviewer that repeats the task produce more pages people can actually use?

## Pages

- **Development set**, 12 or more built-in pages, each with a task and one or more seeded barriers.
- **Held-out set**, 12 pages written by someone who has not seen the repair code, after that code is frozen. Record the freeze commit or file hash. Fix nothing between the freeze and the held-out run. If a bug forces a change, report both runs.

Barrier kinds: click-only upload, custom select, focus trap in a dialog, unreachable menu, missing alternative text, missing label, low contrast, colour-only status, very small text, silent error, drag-only ordering, removed focus ring.

## Methods

| Method | What runs |
| --- | --- |
| Scanner | axe-core only. Finds, does not repair. |
| Single pass | Explorer and Developer. First patch per barrier, no review. |
| Swarm | Explorer, Developer and Reviewer with up to three initial attempts and one reconsideration if a later repair changes the accepted page |
| Swarm with a model | Same, with model proposals. Only if a key is available. Otherwise shown as not run. |

The freeze SHA-256 covers the engine TypeScript sources, the benchmark runner
and the CLI runtime files. Vite configuration and the dependency lockfile
are outside this hash. Each result records the installed axe-core, tabbable
and Playwright versions alongside the running Chromium version. Retain that
version record with the freeze when comparing results.

All use the same repair strategies, so the difference comes from review and retry.

## Measures

Seeded barriers found, tasks finished by keyboard (confirmed by Playwright with real keys), barriers repaired, new violations or broken steps, attempts, handoffs to a person, time. Tokens and cost only for runs that use a model.

Report counts with denominators, both sets separately, and every page that failed. Never tune on the held-out set. Results are written to `web/bench/results/*.json` by the runner, and the Results screen reads those files. No number is typed by hand.

## What this cannot show

The pages are small and written for this project. Success does not transfer to large production sites, and no disabled user has tested the repairs.
