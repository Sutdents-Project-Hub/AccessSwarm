# Evaluation

Can independent review and retry improve keyboard task completion on unseen pages?

## Results on unseen pages

We froze the engine, published its hash, added the pages and ran each group
once. The [commit history](https://github.com/Sutdents-Project-Hub/AccessSwarm/commits/main)
shows that order. Nothing was changed afterwards.

| Real-key tasks finished | Untouched | Strong single pass | Swarm |
| --- | --- | --- | --- |
| [Round one](../web/bench/results/heldout-round-1.json), first version, 12 unseen pages | 3 | not run | 3 |
| [Round two](../web/bench/results/heldout-round-2.json), current version, 12 unseen pages | 5 | 6 | **9** |
| [Pages by others](../web/bench/results/others.json), current version, 12 public pages | 1 | 7 | **8** |

- **Round two:** Swarm unlocked 4 of the 7 blocked tasks. It found 19 of 34
  seeded barriers and removed 18. The strong single pass removed 16.
- **Pages by others:** Swarm unlocked 7 of the 11 blocked tasks and left the one
  accessible page unchanged. In most of the finished pages the report still asks a
  person to look at something, such as a heading axe complains about. It removed 6 of 17 seeded barriers as the task author
  listed them. Two more were repaired under another name or on a parent element,
  so they do not count.
- No repair broke a step that worked before, and none added an axe violation.

Who wrote the pages:

- Both rounds were written by AI models that were not shown our engine.
  Round two was written by the same model family that helped build it, so the
  two may share habits.
- The third group comes from Microsoft, the UK government, MDN and the W3C's
  ACT rules community. Those pages were public, so a model may have seen them.
  An AI model that was not shown the engine moved each into one file and wrote the
  tasks. [Sources, changes and licences](../web/bench/others/README.md).
- No disabled person has tested the tool yet.

What it still cannot do:

| Page | What stopped it |
| --- | --- |
| `old-street-lost-property` | A dialog that keeps Tab between two fields, so the send button is never reached. The menu before it was repaired. |
| `qingyun-scholarship-order` | Items dragged with pointer events, redrawn by the page |
| `quarry-lane-bulky-waste` | A clickable area in an SVG map. The engine could not confirm the first step with a mouse either, so it asked a person and never reached the two later barriers. |
| `school-trip-payment` | A slider that only reacts to dragging |
| `two-links`, `link-button-link`, `three-buttons` | Links and buttons that grab focus back. Our trap repair only fits text fields and dialogs. |

It also missed colour-only status on six items in round two and a form error that is shown
only by colour. All seven unfinished pages are reported as failed or as needing a person, never as passed.

## How we got here

The original 14 development pages had one task each. Nine already worked
untouched, and Swarm completed the other five. On the
[first unseen round](../web/bench/results/heldout-round-1.json)
**3 of 12** tasks already worked and **Swarm unlocked none of the other 9**.
It found **11 of 27** seeded barriers and removed **6 of 27**. The scanner
makes no changes, so its task count is also the count for untouched pages.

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

The second version reviewed the affected step and progress while preserving all
previously working steps and task outcomes. Every accepted revision could expose
another card. The engine observed hover, pointer and drag behavior, submission messages,
rendered text, repeated coloured indicators, dynamic controls and focus stalls.
Chromium type-ahead used key events including Unicode text. That runner
correction raised the untouched count in round one from 3 to 5, so the later
12 of 12 means Swarm finished seven more tasks, on pages we had already seen.

An outside review then found that some of our numbers rested on a flaw in how
we measured, and that imported pages could pass untested. The third and current
version [corrects this](#corrections-from-an-outside-review). Every number in the
next section was measured again with it.

**Round one is now public regression material. These pages have been seen and
are not independent evidence.** 這些頁已看過，不是獨立證據。
The development pages, the review pages and the public rerun do not measure
transfer to unseen pages. Only the groups at the top of this page do.

## Methods and scoring

| Method | What it does |
| --- | --- |
| Scanner | Runs axe only and changes nothing |
| Strong single pass | Same repair rules as Swarm. Applies the rule that fits each finding best, once, without review or retry |
| Weak single pass | Applies the first rule for each finding, usually the weakest, without review. Kept because earlier results used it |
| Swarm | Tries up to three rules per finding, reviews each change, looks for further findings after every approval and can reconsider a rule once |

The strong single pass is the fair comparison. The board is limited to 64 cards.
Disclosed findings beyond the limit stay visible.
The optional model arm runs separately after rule exhaustion. It has no access to
seeded answers, expected predicates or task goals. Only mock-provider tests
were run. Live OpenAI effectiveness and costs are unverified.

Each page has one task. The task column counts tasks finished with real
Chromium keys. Positions count seeded entries with a matching selector. Found
requires both kind and selector. Removed counts found entries that are gone from
the final findings. Confirmed adds a real-key check for task-linked findings and
keeps the rescan result for presentation findings. A finding with an unknown
label or description stays for a person.

| Group | Method | Tasks | Positions | Found | Removed | Confirmed |
| --- | --- | --- | --- | --- | --- | --- |
| Original | Scanner | 9 / 14 | 4 / 12 | 3 / 12 | 0 / 12 | 0 / 12 |
| Original | Strong single pass | 14 / 14 | 12 / 12 | 12 / 12 | 11 / 12 | 11 / 12 |
| Original | Weak single pass | 11 / 14 | 12 / 12 | 12 / 12 | 8 / 12 | 8 / 12 |
| Original | Swarm | 14 / 14 | 12 / 12 | 12 / 12 | 11 / 12 | 11 / 12 |
| Added | Scanner | 5 / 14 | 0 / 24 | 0 / 24 | 0 / 24 | 0 / 24 |
| Added | Strong single pass | 5 / 14 | 13 / 24 | 13 / 24 | 13 / 24 | 13 / 24 |
| Added | Weak single pass | 5 / 14 | 13 / 24 | 13 / 24 | 11 / 24 | 7 / 24 |
| Added | Swarm | 13 / 14 | 23 / 24 | 23 / 24 | 22 / 24 | 22 / 24 |
| Outside review, seen | Scanner | 12 / 32 | 3 / 32 | 3 / 32 | 0 / 32 | 0 / 32 |
| Outside review, seen | Strong single pass | 25 / 32 | 24 / 32 | 23 / 32 | 23 / 32 | 23 / 32 |
| Outside review, seen | Weak single pass | 19 / 32 | 24 / 32 | 23 / 32 | 22 / 32 | 14 / 32 |
| Outside review, seen | Swarm | 32 / 32 | 32 / 32 | 28 / 32 | 28 / 32 | 28 / 32 |
| Public round 1, seen | Scanner | 5 / 12 | 8 / 27 | 8 / 27 | 0 / 27 | 0 / 27 |
| Public round 1, seen | Strong single pass | 7 / 12 | 22 / 27 | 22 / 27 | 15 / 27 | 15 / 27 |
| Public round 1, seen | Weak single pass | 7 / 12 | 22 / 27 | 22 / 27 | 13 / 27 | 12 / 27 |
| Public round 1, seen | Swarm | 12 / 12 | 27 / 27 | 27 / 27 | 20 / 27 | 20 / 27 |

What this shows:

- **On the original pages Swarm has no advantage.** A single pass with the same
  rules finishes the same 14 tasks and removes the same 11 barriers.
- **Swarm helps when one page has several barriers in a row.** Each repair can
  uncover the next barrier, and a single pass never looks again. That is where
  the difference in the other three groups comes from.
- **Review stopped one bad change.** On `tour` the strong single pass makes the
  Join button unreachable, which worked before. Swarm rejects that change. It does
  not finish the page either.
- The review pages were mostly written to break the second version, and the
  current version was changed while looking at them. The result says that those
  defects are fixed. It is not a success rate for other pages.

The [combined development results](../web/bench/results/development.json), the
[review group](../web/bench/results/development-review.json)
and the [public rerun](../web/bench/results/round-1-after-changes.json)
contain the individual pages and failed steps. The combined file lists the
original 14 pages first. Swarm used 14, 37, 51 and 30 proposals in the four groups.
Its final reports contain no new axe violation and no lost real-key step. The
strong single pass lost one step, on `tour`.

### Earlier versions on the same pages

Tasks finished and barriers removed. The first version ran before the added
and review pages existed, so its engine was run on the added pages later and never on
the review pages. The strong single pass is new.

| Group | Method | First version | Second version | Current |
| --- | --- | --- | --- | --- |
| Original | Scanner | 9 / 14, 0 / 12 | 9 / 14, 0 / 12 | 9 / 14, 0 / 12 |
| Original | Weak single pass | 11 / 14, 9 / 12 | 11 / 14, 9 / 12 | 11 / 14, 8 / 12 |
| Original | Swarm | 14 / 14, 12 / 12 | 14 / 14, 12 / 12 | 14 / 14, 11 / 12 |
| Added | Scanner | 4 / 14, 0 / 24 | 5 / 14, 0 / 24 | 5 / 14, 0 / 24 |
| Added | Weak single pass | 4 / 14, 3 / 24 | 5 / 14, 10 / 24 | 5 / 14, 11 / 24 |
| Added | Swarm | 4 / 14, 0 / 24 | 13 / 14, 22 / 24 | 13 / 14, 22 / 24 |
| Outside review, seen | Scanner | not run | 6 / 32, 0 / 32 | 12 / 32, 0 / 32 |
| Outside review, seen | Weak single pass | not run | 10 / 32, 12 / 32 | 19 / 32, 22 / 32 |
| Outside review, seen | Swarm | not run | 13 / 32, 10 / 32 | 32 / 32, 28 / 32 |
| Public round 1 | Scanner | 3 / 12, 0 / 27 | 5 / 12, 0 / 27 | 5 / 12, 0 / 27 |
| Public round 1 | Weak single pass | 3 / 12, 6 / 27 | 7 / 12, 11 / 27 | 7 / 12, 13 / 27 |
| Public round 1 | Swarm | 3 / 12, 6 / 27 | 12 / 12, 20 / 27 | 12 / 12, 20 / 27 |

Three things to know when reading that table:

- The second version's Swarm results include one task in the added group and one
  in round one that [should not have counted](#corrections-from-an-outside-review).
- The scanner changes nothing, so its task count is the number of pages that
  work untouched. It rose on the review pages because the runner used to fail
  pages that were fine, for example with a native date field, a delayed answer,
  radio buttons or a Chinese id.
- One barrier on the original pages (`city-form`) is no longer removed. The field
  has no visible name anywhere. The older versions turned its internal `name`
  attribute into a label. That is a guess, so the field now goes to a person.

The first version's files are the
[original baseline](../web/bench/results/original-before-changes.json), the
[added pages](../web/bench/results/workflows-before-changes.json) and the
[first round](../web/bench/results/heldout-round-1.json), which is the independent
result and stays unchanged. The second version's files are the
[development pages](../web/bench/results/version-2-development.json), the
[public rerun](../web/bench/results/version-2-round-1.json) and the
[review pages](../web/bench/results/version-2-review.json). The second version had no
review group, so its runner read these pages in place of the added ones, and
that file is labelled `workflows`.

### Corrections from an outside review

A separate review on 24 December 2026 read the second version of this engine
(hash `977bda4b…`) and tried it on 35 new pages. It found problems with how we
measured. They applied to every number published for that version. All of them
are fixed in the current version. This is what was wrong and which numbers it
touched.

- **The Reviewer read a mark left by the Developer.** For an editor that traps
  Tab, the repair added `data-tab-exit`, and the runner pressed Escape when it
  saw that mark. Someone using the page would not know to do so. One success
  in round one (`vaccine-booking`) and one in the added group (`invoice`)
  depended on it. Without the mark they failed, so the second version's Swarm
  results should be read as 11 of 12 and 12 of 14 instead of 12 and 13.
  *Now:* the runner tries Escape and then Tab whenever Tab is stuck, on every
  page and for every method. It counts only if visible text on the page explains
  it, and the repair adds that sentence. A test checks that the walk and the
  Reviewer look for nothing that a repair writes. Both pages now pass this way.
- **Single pass was a weak baseline.** It always applied our weakest rule. With
  a stronger rule from the same set, and still no review, it completed all 14
  original pages, the same as Swarm. The published comparison of 11 against 14
  overstated what review adds.
  *Now:* the strong single pass is a method of its own in the results, and
  the weak one is labelled as such.
- **Imported pages could pass without being tested.** On 8 of the 35 pages the
  tool reported a pass while something still needed a mouse. Causes included
  external scripts, page scripts that failed in the sandbox, double clicks and
  shadow DOM. This touched `check-page` on imported files, not the benchmark.
  *Now:* a pass needs something that was tested and nothing left open. What the
  preview cannot see is listed for a person, and the command does not exit with 0.
  Of these 8 pages, five are now repaired and can be finished with the keyboard. The
  other three (external script, double click, shadow DOM) are listed for a person.
- **Pages without barriers could fail or be rewritten.** The runner did not
  understand native date fields, delayed results, arrow keys in radio groups or
  non-Latin ids. This lowered the scores of all methods alike.
  *Now:* the ten accessible review pages in the browser tests come back unchanged
  and pass.
- **Some repairs broke something that no check looked at.** A sorted list saved
  the old order, a combobox lost its space key, a chosen button lost its colour,
  and a menu opened on focus but stayed transparent.
  *Now:* these repairs use the page's own events and styles, and the Reviewer
  checks spaces in text fields and the look of chosen options.

The reviewer's pages with tasks are the `review` group. The
[notes beside them](../web/bench/review/README.md) say who wrote what.

### Remaining failures

- On the original pages Scanner misses the keyboard tasks on science-fair,
  library, clinic, club-store and schedule. The weak single pass still misses science-fair,
  library and club-store because focus alone cannot activate those controls.
  `city-form` works with the keyboard, but one field has no visible name and
  stays with a person.
- On the added pages Scanner and both single passes fail press-room, roster, gear,
  queue, invoice, tour, proofs, catalogue and archives. Each requires several
  repairs. Swarm still fails **tour**. The first working opener exposes a modal
  whose Escape handler blocks closing it. The previously reachable Join button
  then becomes inaccessible. Reviewer rejects that candidate to protect an
  existing step. Both opening and dismissal need coordinated human attention.
  The three clean pages stayed byte-for-byte unchanged under Swarm.
- On the review pages the strong single pass fails combo-space, label-upload,
  outline-reset, raf-menu, step-form, storage-draft and widgets-mix. In each
  case it never sees the second barrier. The weak single pass fails six more.
  Swarm finishes all tasks. Four seeded entries on combo-space, raf-menu and
  step-form were found and repaired under another kind of barrier, so they do
  not count as found. `own-csp` works after its repair, but its own content policy
  restricts scripts, so its status asks a person to try the exported file.
- On the public pages Scanner misses bus-monthly-pass, city-pool-lanes,
  council-ballot, parking-permit, tenant-repair, textbook-exchange and
  vaccine-booking. Both single passes complete the drag and trapped-editor tasks
  but still fail the other five multi-step paths. Swarm finishes all tasks
  and leaves **seven findings for people**. The three library-renewals lights
  have no reliable state labels. The three museum-audio-guide images and the
  parent-teacher-meeting crest have no verified image descriptions or evidence
  that they are decorative. The engine does not invent alt text or infer
  semantic state from paint.

## Reproduction

Run from `web/`. The current SHA-256 is
`09021d73653a67a5b046f456fbef1bab50d7f6e278f37fc3101551dddb2b0b48`.
All results above were made with it. The runner then gained a set for pages by
others and the hash became
`45a1b6dc03a01687e2cc606da6a36cf478eb4e6d4c575fdf343279b1d12a4c96`. No engine
file changed. This is the frozen version used for round two and the pages by others.
The second version was `977bda4b277da6cc95c58a87425972bffea70b792f31c95c5a76dc6594a43948`.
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
pnpm bench --set development --group review
pnpm bench --set heldout --round 1 --freeze <sha>
pnpm bench --set heldout --round 2 --freeze <sha>
pnpm bench --set others --freeze <sha>
```

Round two and the pages by others have been run once. Their files are created
exclusively, so a second run stops instead of replacing them. Any later engine
can be tried on them, but they have now been seen. With explicit permission for a paid run,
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

On macOS Chromium 161.0.8219.4, `pnpm check-page --file tests/six-controls.html`
was run with the same [six delegated controls](../web/tests/six-controls.html).
Every run passed 6/6 real-key tasks. On 2026-12-24 the first version took
66,828 ms and the second 31,503 ms. In the night that followed, the second and the current
version ran in turn on the same computer. The second took 28,409 and 31,652 ms,
the current one 17,258 and 21,151 ms. While other heavy work was running
the second version once took 67,315 ms and the current one 102,124 ms.
These [measurements](../web/bench/results/six-controls.json) use CLI elapsedMs
from the start of inspection and verification, excluding server startup.
The initial 83-second estimate used a different input and is excluded.

Playback frames omit axe. Every scan still loads it. Each task starts from a
fresh document. The runner avoids waiting for effects after unreachable
steps, avoids duplicate final-predicate waits and reuses real-key evidence
when HTML is unchanged. A failed Tab search stops when it cycles. A result may
take up to 1.8 seconds to appear. Pages that answer at once do not wait for
that, but a step that fails while its page still has timers running does.

Median engine time per page for Swarm, in milliseconds:

| Group | First version | Second version | Current |
| --- | --- | --- | --- |
| Original, combined run | 1,364.5 | 1,783.5 | 1,953 |
| Original, separate run | | 1,878.5 | 2,849 |
| Added | not recorded here | 2,239 | 3,188 |
| Public round 1 | not recorded here | 6,280 | 6,202 |
| Outside review | not run | 1,592 | 2,357 |

Built-in page timing regressed twice. Later versions check more, and the current
one waits for slow results. Other work was running on the same four-core
computer, so differences of this size are not reliable. The current runs took
138,687 ms for the combined 28 pages, 200,516 ms for the review pages and
132,884 ms for round one, with four methods instead of three. Engine timing
excludes independent keyboard playback unless a trusted Tab stall requires
another verification.

The fixtures are small. No screen-reader session, disabled participant study,
production deployment or live model benchmark was performed. Passing a task
cannot establish general WCAG conformance or coverage of all interaction paths.
A task passes when it can be finished, however much effort it takes. A page
that needs 200 Tab presses can still pass, which may amount to being blocked
for someone using a switch device. Each result therefore records the key presses
and focus stops of every task before and after the repairs, and a clear increase
is shown as a reminder. No page in these groups needed more keys after a repair
to finish a task that already worked. We do not check whether focus moves in a
sensible order.
