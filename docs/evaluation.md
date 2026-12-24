# Evaluation

Can independent review and retry improve keyboard task completion on unseen pages?

## What happened

The original 14 development pages had one task each. Nine already worked
untouched, and Swarm completed the other five. On the
[first unseen round](../web/bench/results/heldout-round-1.json)
**3 of 12** tasks already worked and **Swarm unlocked none of the other 9**.
It found **11 of 27** seeded barriers and removed **6 of 27**. The scanner
makes no changes, so its task count is also the count for untouched pages.

The pages of round one were written by another AI model that was not shown
our engine. No person outside the project has written a test page yet.
The original result file has SHA-256
`874a8f26e00f479493bf8138ff58e34deb8d913dfc05fd1c136a50c52ea35337`.
Its [authoring notes](../web/bench/heldout/round-1/AUTHORING.md) and fixtures
are archived unchanged. The previous engine hash was
`f379b0bf2bc8ca05eb6e38cfc0441d8cc266aa841f7dba0c870a36d8742d5d15`.

The old Reviewer discarded a working first step if the next step was still
blocked. The board never saw the next obstacle. The mouse baseline missed
entry events and drag-over handlers that require DataTransfer. Classification
relied on ARIA and class names. Tab interception was attributed to the control
after the trap. Two accessible native selects also failed the macOS headless
Chromium runner because typed Unicode text did not trigger type-ahead.

Before changing the engine, we added [14 development workflows](../web/src/sites/workflows.ts).
Nine have two or three blockers on one path. Three are accessible controls,
including a native select with two Chinese choices sharing their first character.
The [old engine run](../web/bench/results/workflows-before-changes.json)
finished 4 of 14 and modified a working page just because a static example
had an error-related class name. A diagnostic runner restricted the fixture list
and logged raw finding keys. The first round was also
rerun before changes to [recover selector-only counts](../web/bench/results/round-1-baseline-locations.json).
Its strict matches agreed with the archive.

We now review the affected step and progress while preserving all previously
working steps and task outcomes. Every accepted revision can expose another card.
The engine observes hover, pointer and drag behavior, submission messages,
rendered text, repeated coloured indicators, dynamic controls and focus stalls.
Chromium type-ahead uses key events including Unicode text. That runner
correction raised the untouched count in round one from 3 to 5, so the later
12 of 12 means Swarm finished seven more tasks, on pages we had already seen.
One of the seven is [withdrawn below](#corrections-from-an-outside-review).

**Round one is now public regression material. These pages have been seen and
are not independent evidence.** 這些頁已看過，不是獨立證據。
A second author must supply 12 unseen pages after the new freeze. Round two
has not been run. Neither the new development group nor the public rerun
measures transfer to unseen pages.

## Methods and scoring

Scanner runs axe only. Single pass applies one rule per initial card without
review. Swarm tries up to three rule proposals per card, reviews each candidate,
discovers further cards and can reconsider a rule once after a later approval.
The board is limited to 64 cards. Disclosed findings beyond the limit stay visible.
The optional model arm runs separately after rule exhaustion. It has no access to
seeded answers, expected predicates or task goals. Only mock-provider tests
were run. Live OpenAI effectiveness and costs are unverified.

Each group below reports before → after. Each page has one task. The task
column counts successful Chromium keyboard replays. Positions count seeded
entries with a matching selector. Found requires both kind and selector.
Removed retains the historical scoring rule of a detected exact key absent
from the final findings. A changed classification can remove that key while
leaving a keyboard failure. Confirmed adds a real-key check for task-linked
findings and keeps the rescan result for presentation findings. It is a new
measure, available only after changes. A finding with an unknown label or
description stays for a person. Original scanner positions come from
the archived axe violation selectors.

| Group | Method | Tasks | Positions | Found | Removed | Confirmed after |
| --- | --- | --- | --- | --- | --- | --- |
| Original | Scanner | 9 → 9 / 14 | 4 → 4 / 12 | 3 → 3 / 12 | 0 → 0 / 12 | 0 / 12 |
| Original | Single pass | 11 → 11 / 14 | 12 → 12 / 12 | 12 → 12 / 12 | 9 → 9 / 12 | 9 / 12 |
| Original | Swarm | 14 → 14 / 14 | 12 → 12 / 12 | 12 → 12 / 12 | 12 → 12 / 12 | 12 / 12 |
| Added | Scanner | 4 → 5 / 14 | 0 → 0 / 24 | 0 → 0 / 24 | 0 → 0 / 24 | 0 / 24 |
| Added | Single pass | 4 → 5 / 14 | 6 → 13 / 24 | 4 → 13 / 24 | 3 → 10 / 24 | 6 / 24 |
| Added | Swarm | 4 → 13 / 14 | 6 → 23 / 24 | 4 → 23 / 24 | 0 → 22 / 24 | 22 / 24 |
| Public round 1 | Scanner | 3 → 5 / 12 | 8 → 8 / 27 | 8 → 8 / 27 | 0 → 0 / 27 | 0 / 27 |
| Public round 1 | Single pass | 3 → 7 / 12 | 14 → 22 / 27 | 11 → 22 / 27 | 6 → 11 / 27 | 10 / 27 |
| Public round 1 | Swarm | 3 → 12 / 12 | 14 → 27 / 27 | 11 → 27 / 27 | 6 → 20 / 27 | 20 / 27 |

The [original baseline](../web/bench/results/original-before-changes.json),
[combined development results](../web/bench/results/development.json)
and [public rerun](../web/bench/results/round-1-after-changes.json)
contain the individual pages and failed steps. The combined file lists the
original 14 pages first. Swarm used 15, 39 and 33 proposals in the original,
added and public groups respectively. All three methods recorded zero new
axe violations and zero lost real-key steps in the final reports.

### Corrections from an outside review

A separate review on 24 December 2026 read this engine and tried it on 35 new
pages. It found problems with how we measured. They apply to every number in
the table above, and the next engine version has to fix them.

- **The Reviewer read a mark left by the Developer.** For an editor that traps
  Tab, the repair adds `data-tab-exit`, and the runner presses Escape when it
  sees that mark. Someone using the page would not know to do so. One success
  in round one (`vaccine-booking`) and one in the added group (`invoice`)
  depend on it. Without the mark they fail, which leaves 11 of 12 and 12 of 14.
- **Single pass was a weak baseline.** It always applies our weakest rule. With
  a stronger rule from the same set, and still no review, it completes all 14
  original pages, the same as Swarm. It stays at 5 of 14 and 7 of 12 on the
  other two groups. What Swarm adds is finding the next barrier on pages with
  several, and rejecting a repair that breaks a working step (`tour`).
- **Imported pages could pass without being tested.** On 8 of the 35 pages the
  tool reported a pass while something still needed a mouse. Causes include
  external scripts, page scripts that failed in the sandbox, double clicks and
  shadow DOM.

### Remaining failures

- On the original pages Scanner misses the keyboard tasks on science-fair,
  library, clinic, club-store and schedule. Single pass still misses science-fair,
  library and club-store because focus alone cannot activate those controls.
- On the added pages Scanner and Single pass fail press-room, roster, gear,
  queue, invoice, tour, proofs, catalogue and archives. Each requires several
  repairs. Swarm still fails **tour**. The first working opener exposes a modal
  whose Escape handler blocks closing it. The previously reachable Join button
  then becomes inaccessible. Reviewer rejects that candidate to protect an
  existing step. Both opening and dismissal need coordinated human attention.
  The three clean pages stayed byte-for-byte unchanged under Swarm.
- On the public pages Scanner misses bus-monthly-pass, city-pool-lanes,
  council-ballot, parking-permit, tenant-repair, textbook-exchange and
  vaccine-booking. Single pass completes the drag and trapped-editor tasks
  but still fails the other five multi-step paths. Swarm finishes all tasks
  and leaves **seven findings for people**. The three library-renewals lights
  have no reliable state labels. The three museum-audio-guide images and the
  parent-teacher-meeting crest have no verified image descriptions or evidence
  that they are decorative. The engine does not invent alt text or infer
  semantic state from paint.

## Reproduction

Run from `web/`. The new SHA-256 is
`977bda4b277da6cc95c58a87425972bffea70b792f31c95c5a76dc6594a43948`.
It covers the engine TypeScript sources, benchmark runner, CLI harness and
runtime files, model check and proposal handler. The original hash predates
the new model files. Vite configuration, fixtures, tests and the lockfile
are outside this hash. Keep the versions in the result alongside the hash.
Freeze before independent authorship and retain any earlier run if changes
become necessary.

```sh
pnpm --silent bench --hash
pnpm bench --set development
pnpm bench --set development --group original
pnpm bench --set development --group workflows
pnpm bench --set heldout --round 1 --freeze <sha>
pnpm bench --set heldout --round 2 --freeze <sha>
```

Only run round two after independent fixtures arrive and have been reviewed.
Its output uses exclusive creation. With explicit permission for a paid run,
append `--model --max-cost-usd 1` to select only the model-assisted Swarm arm.
It writes a separate `-model.json` file with calls, tokens and estimated USD.
The default limit is one US dollar. The local gate reserves a conservative
amount before each request and retains that amount when usage is missing.
It estimates standard input and output rates without discounts, in USD per
million tokens on 2026-12-24, at 2 and 10 for
[GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol)
and 0.10 and 0.50 for
[GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna).
See [deployment](deployment.md) for provider-side limits and retention.

## Timing and limits

On 2026-12-24, macOS Chromium 161.0.8219.4, the same [six delegated
controls](../web/tests/six-controls.html) took 66,828 ms before and 31,503 ms
after when run separately with `pnpm check-page --file tests/six-controls.html`.
Both runs passed 6/6 real-key tasks. These [single-run measurements](../web/bench/results/six-controls.json)
use CLI elapsedMs from the start of inspection and verification, excluding
server startup. The frozen CLI took 67,315 ms with a simultaneous benchmark.
The initial 83-second estimate used a different input and is excluded.

Playback frames omit axe. Every scan still loads it. Each task starts from a
fresh document. The runner avoids waiting for effects after unreachable
steps, avoids duplicate final-predicate waits and reuses real-key evidence
when HTML is unchanged. A failed Tab search stops when it cycles. The 65 ms
observation window for imported effects remains in place.

The archived Swarm engine median across the original 14 pages was 1,364.5 ms.
It was 1,783.5 ms in the new combined run and 1,878.5 ms in the
[separate original-group repeat](../web/bench/results/development-original.json).
Built-in page timing therefore regressed in these measurements. These runs
included additional validation and presentation checks. Machine load varied.
The three-page parallel runner finished the combined 28 pages in 101,927 ms
and the public rerun in 153,573 ms. Engine timing excludes independent
keyboard playback unless a trusted Tab stall requires another verification.

The fixtures are small. No screen-reader session, disabled participant study,
production deployment or live model benchmark was performed. Passing a task
cannot establish general WCAG conformance or coverage of all interaction paths.
We check whether a task can be finished, not how much effort it takes. A page
that needs 200 Tab presses can still pass, which may amount to being blocked
for someone using a switch device. We do not check whether focus moves in a
sensible order.
