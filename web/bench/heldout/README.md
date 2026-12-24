# Held-out fixtures

An author who has never seen the repair code should write these pages after the
development strategies freeze. Use 12 original, independent pages. Do not reuse
development HTML, labels, or tasks. Use synthetic data and self-contained assets.

Put one JSON object in each `round-2/<id>.json` file. The schema is
[siteSchema](../../src/engine/contracts.ts).

- `id` is a unique lowercase, hyphen-separated slug.
- `title` describes the site. `html` is a complete standalone HTML document.
  Use local inline scripts and styles only. An independent maintainer should
  inspect the code before running these fixtures in trusted mode.
- `tasks` contains one or more goal-driven keyboard workflows. Each task has an
  `id`, `goal`, ordered `steps`, and a final `success` predicate. Give tested
  controls stable element IDs and use selectors such as `#submit`. Each step
  declares the key or input action, its target, and an observable success
  predicate. The final predicate should represent a completed task.
- `seeded` is an independent ground-truth list of objects with a supported
  barrier `kind` and `selector`. Confirm that the expected workflow succeeds
  in the browser after a manual repair, and record how to reproduce the barrier.
  The benchmark uses this list to score detection. The engine never receives it.

Record the development run’s `engineSha256` and `versions` at freeze. The
hash covers the engine TypeScript, benchmark runner and CLI runtime files.
Vite configuration and the lockfile are outside it. Run from `web/`:

```sh
pnpm bench --set heldout --round 2 --freeze <recorded-sha256>
```

The runner refuses a missing or different freeze hash, fewer or more than 12
pages, and duplicate IDs. The first independent result is written exclusively
to `bench/results/heldout-round-2.json`. Retain the first run if any change
is necessary after freeze. Model runs use a separate `-model.json` suffix.

The archived first round is public. Replaying it with `--round 1` writes only
`round-1-after-changes.json`. It cannot replace `heldout-round-1.json`.
These pages are regression material and cannot provide independent evidence.
