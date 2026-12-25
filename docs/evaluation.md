# Evaluation

Can independent review and retry improve keyboard task completion on unseen pages?

## Results on unseen pages

We froze the engine, published its hash, added the pages and ran each group
once. The [commit history](https://github.com/Sutdents-Project-Hub/AccessSwarm/commits/main)
shows that order. Nothing was changed afterwards.

| Real-key tasks finished | Untouched | Strong single pass | Swarm |
| --- | --- | --- | --- |
| [Round one](../web/bench/results/heldout-round-1.json), first version, 12 unseen pages | 3 | not run | 3 |
| [Round two](../web/bench/results/heldout-round-2.json), third version, 12 unseen pages | 5 | 6 | **9** |
| [Pages by others](../web/bench/results/others.json), third version, 12 public pages | 1 | 7 | **8** |
| [Round three](../web/bench/results/heldout-round-3.json), fourth version, 12 unseen pages | 5 | 7 | **9** |

The current version is the fifth. It corrects [what round three
showed](#corrections-in-the-fifth-version). It has only been tried on pages that
were already seen, and those runs are [listed
separately](#reruns-on-pages-already-seen).

- **Round two:** Swarm unlocked 4 of the 7 blocked tasks. It found 19 of 34
  seeded barriers and removed 18. The strong single pass removed 16.
- **Pages by others:** Swarm unlocked 7 of the 11 blocked tasks and left the one
  accessible page unchanged. In most of the finished pages the report still asks a
  person to look at something, such as a heading axe complains about. It removed 6 of 17 seeded barriers as the task author
  listed them. Two more were repaired under another name or on a parent element,
  so they do not count.
- **Round three:** Swarm unlocked 4 of the 7 blocked tasks and the strong single
  pass 2. Swarm found and removed 12 of 16 seeded barriers, the strong single pass 10.
  Four of these pages have two barriers in a row. The lead over one good pass comes
  from there, and it is two tasks.
- No repair broke a step that worked before, and none added an axe violation.

Who wrote the pages:

- All three rounds were written by AI models that were not shown our engine.
  Round two was written by the same model family that helped build it, so the
  two may share habits. Round three came from a model of another company, which
  has reviewed our code in other sessions but did not see it while writing. Its
  [notes](../web/bench/heldout/round-3/AUTHORING.md) describe how it checked the pages.
- The third group comes from Microsoft, the UK government, MDN and the W3C's
  ACT rules community. Those pages were public, so a model may have seen them.
  An AI model that was not shown the engine moved each into one file and wrote the
  tasks. [Sources, changes and licences](../web/bench/others/README.md).
- No disabled person has tested the tool yet.

What stopped the third version in round two and on the pages by others. Later
versions have only solved the last one:

| Page | What stopped it |
| --- | --- |
| `old-street-lost-property` | A dialog that keeps Tab between two fields, so the send button is never reached. The menu before it was repaired. |
| `qingyun-scholarship-order` | Items dragged with pointer events, redrawn by the page |
| `quarry-lane-bulky-waste` | A clickable area in an SVG map. The engine could not confirm the first step with a mouse either, so it asked a person and never reached the two later barriers. |
| `school-trip-payment` | A slider that only reacts to dragging |
| `link-button-link`, `three-buttons` | A timer pulls focus back a moment after it has left. The trap repair works on links and buttons that keep the Tab key or pull focus back at once, but our simulated walk does not reliably see a delayed trap. |
| `two-links` | The trap was repaired and Tab reached the second link, but pressing it showed nothing. That was our fault. Our sandbox replaces link addresses, and the script of this page asks the link where it goes. |

It also missed colour-only status on six items in round two and a form error that is shown
only by colour. All seven unfinished pages are reported as failed or as needing a person, never as passed.

What stopped the fourth version in round three. The fifth solves all three, after we
had seen them:

| Page | What stopped it |
| --- | --- |
| `quay-dispatch` | A file field that the page takes out of the Tab order with `tabindex="-1"`. No rule put it back, so the button behind it was never reached. |
| `sound-shelf` | A menu whose items have `tabindex="-1"`, for the same reason |
| `loom-ledger` | A dialog that swallows Tab and Escape. We compared the Escape step with a mouse, which cannot press Escape, and took the result to mean that the task itself was unclear. |

The report marked these pages as failed or as needing a person, never as passed.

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
we measured, and that imported pages could pass untested. The third
version [corrected this](#corrections-from-an-outside-review), and every number was
measured again.

A second review tried the third version on ordinary pages and pressed real keys
on the downloaded files. Some repairs made one key press act twice. The fourth
version [corrects that](#corrections-in-the-fourth-version). It then met round three,
and the fifth and current version [corrects what stopped it
there](#corrections-in-the-fifth-version). Every number in the next section was
measured with the fifth version.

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
seeded answers, expected predicates or task goals. No result on this page used
it, except the ones under [Repairs by a language model](#repairs-by-a-language-model).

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
  third version was changed while looking at them. The result says that those
  defects are fixed. It is not a success rate for other pages.
- **The fourth and the fifth version score the same as the third.** They were
  written for faults that these groups do not contain.

The [combined development results](../web/bench/results/development.json), the
[review group](../web/bench/results/development-review.json)
and the [public rerun](../web/bench/results/round-1-after-changes.json)
contain the individual pages and failed steps. The combined file lists the
original 14 pages first. The [original](../web/bench/results/development-original.json)
and [added](../web/bench/results/development-workflows.json) pages also ran on their
own, with the same scores. Swarm used 14, 37, 51 and 30 proposals in the four groups.
Its final reports contain no new axe violation and no lost real-key step. The
strong single pass lost one step, on `tour`.

### Earlier versions on the same pages

Tasks finished and barriers removed. The first version ran before the added
and review pages existed, so its engine was run on the added pages later and never on
the review pages. The strong single pass came with the third version.

| Group | Method | First version | Second version | Third version | Fourth and fifth, current |
| --- | --- | --- | --- | --- | --- |
| Original | Scanner | 9 / 14, 0 / 12 | 9 / 14, 0 / 12 | 9 / 14, 0 / 12 | 9 / 14, 0 / 12 |
| Original | Strong single pass | | | 14 / 14, 11 / 12 | 14 / 14, 11 / 12 |
| Original | Weak single pass | 11 / 14, 9 / 12 | 11 / 14, 9 / 12 | 11 / 14, 8 / 12 | 11 / 14, 8 / 12 |
| Original | Swarm | 14 / 14, 12 / 12 | 14 / 14, 12 / 12 | 14 / 14, 11 / 12 | 14 / 14, 11 / 12 |
| Added | Scanner | 4 / 14, 0 / 24 | 5 / 14, 0 / 24 | 5 / 14, 0 / 24 | 5 / 14, 0 / 24 |
| Added | Strong single pass | | | 5 / 14, 13 / 24 | 5 / 14, 13 / 24 |
| Added | Weak single pass | 4 / 14, 3 / 24 | 5 / 14, 10 / 24 | 5 / 14, 11 / 24 | 5 / 14, 11 / 24 |
| Added | Swarm | 4 / 14, 0 / 24 | 13 / 14, 22 / 24 | 13 / 14, 22 / 24 | 13 / 14, 22 / 24 |
| Outside review, seen | Scanner | not run | 6 / 32, 0 / 32 | 12 / 32, 0 / 32 | 12 / 32, 0 / 32 |
| Outside review, seen | Strong single pass | | | 25 / 32, 23 / 32 | 25 / 32, 23 / 32 |
| Outside review, seen | Weak single pass | not run | 10 / 32, 12 / 32 | 19 / 32, 22 / 32 | 19 / 32, 22 / 32 |
| Outside review, seen | Swarm | not run | 13 / 32, 10 / 32 | 32 / 32, 28 / 32 | 32 / 32, 28 / 32 |
| Public round 1 | Scanner | 3 / 12, 0 / 27 | 5 / 12, 0 / 27 | 5 / 12, 0 / 27 | 5 / 12, 0 / 27 |
| Public round 1 | Strong single pass | | | 7 / 12, 15 / 27 | 7 / 12, 15 / 27 |
| Public round 1 | Weak single pass | 3 / 12, 6 / 27 | 7 / 12, 11 / 27 | 7 / 12, 13 / 27 | 7 / 12, 13 / 27 |
| Public round 1 | Swarm | 3 / 12, 6 / 27 | 12 / 12, 20 / 27 | 12 / 12, 20 / 27 | 12 / 12, 20 / 27 |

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
that file is labelled `workflows`. The third version's files are the
[development pages](../web/bench/results/version-3-development.json), the
[original pages alone](../web/bench/results/version-3-original.json), the
[review pages](../web/bench/results/version-3-review.json) and the
[public rerun](../web/bench/results/version-3-round-1.json). The fourth version's
files have the names of the current ones and are kept in the
[commit that published it](https://github.com/Sutdents-Project-Hub/AccessSwarm/tree/7700a9852c91dca7716724ee28c1b82618674685/web/bench/results).

### Reruns on pages already seen

Later versions also ran on the pages from the top of this page. The faults that the
fourth corrects were found elsewhere. The fifth was changed while looking at the
three unfinished pages of round three, so finishing them only shows that those
faults are gone. **This is not independent evidence.**

| Pages | Version | Untouched | Strong single pass | Weak single pass | Swarm |
| --- | --- | --- | --- | --- | --- |
| Round two, 34 barriers | [Third, first run](../web/bench/results/heldout-round-2.json) | 5 / 12 | 6 / 12, removed 16 | 5 / 12, removed 15 | 9 / 12, removed 18 |
| Round two, 34 barriers | [Fourth and fifth, seen](../web/bench/results/round-2-after-changes.json) | 5 / 12 | 6 / 12, removed 16 | 5 / 12, removed 15 | 9 / 12, removed 18 |
| Pages by others, 17 barriers | [Third, first run](../web/bench/results/others.json) | 1 / 12 | 7 / 12, removed 5 | 6 / 12, removed 5 | 8 / 12, removed 6 |
| Pages by others, 17 barriers | [Fourth and fifth, seen](../web/bench/results/others-after-changes.json) | 1 / 12 | 8 / 12, removed 5 | 7 / 12, removed 5 | 9 / 12, removed 6 |
| Round three, 16 barriers | [Fourth, first run](../web/bench/results/heldout-round-3.json) | 5 / 12 | 7 / 12, removed 10 | 7 / 12, removed 10 | 9 / 12, removed 12 |
| Round three, 16 barriers | [Fifth, seen](../web/bench/results/round-3-after-changes.json) | 5 / 12 | 8 / 12, removed 10 | 8 / 12, removed 10 | 12 / 12, removed 14 |

On the 96 pages outside round three, the third and the fourth version report the
same findings, repairs and status for every method, except on `two-links`. All three
repairing methods now finish it, because the page's script gets the real link
address. The fourth and the fifth version agree on all 96, down to each proposal.
Only the count of arrow keys tried on the way differs, on two of them.

On round three the fifth version repairs two more barriers under another name than
the author gave them, so 14 of 16 count as removed although every task is finished.

### Corrections in the fifth version

The first four faults were found on 25 December 2026, in round three or while looking
into it. A separate review of those corrections then tried 14 ordinary pages. It showed
that the first new rule changed widgets that already worked, so the others below were
added. A second look then found five more cases, four of them caused by those additions:
links handled by the whole document and a coupon button were skipped, a right-to-left
toolbar was changed, and a price shown on hover went unmentioned. They were corrected before this
version was finished. New browser tests cover all of them.

- **A native control outside the Tab order stayed there.** A page can take a button,
  link or file field out of the Tab order with `tabindex="-1"`. We found such controls
  but had no rule for them, because our other rules add key handling that a native
  control does not need.
  *Now:* the first proposal only puts the control back in the Tab order. If its keys do
  nothing, that rule is not used.
- **An Escape step was compared with a mouse.** No mouse action stands for Escape, so
  a dialog that swallows it looked like a task that nobody can finish, and a person was
  asked instead. *Now:* the comparison leaves Escape out, and the trap is repaired.
- **A menu closing behind the pointer counted for the next control.** Moving to
  another control closed the menu, and the engine took that for something the next
  control does. It then reported a barrier that was not there. *Now:* the pointer
  leaves the old control first. For the same reason, taking focus no longer scrolls
  the page, and losing focus is no longer an effect that a key has to repeat.
- **A read-only field counted as a control without effect.** *Now:* if it has no
  handler of its own, or its click only selects the text as Tab does, the check asks
  whether Tab reaches it. Any other click that shows no result is still left to a person.
- **Widgets with one Tab stop were taken for unreachable controls.** In seat plans, date
  grids, carousels and menu bars, Tab enters once and the arrow keys do the rest. Our walk
  tried right and then down, and only inside a few kinds of widget. *Now:* it moves towards the
  control by row and column, or by reading order, also from right to left, and it tries the
  other directions from where the first one ends. It recognises such a group by its single
  Tab stop.
- **A combobox lost its first option.** When the arrow key had already pointed out the
  right option, the check pressed it once more and chose the next one. It then reported a
  barrier on a combobox that worked. This is one of the most common widgets, and the
  earlier versions got it wrong too.
- **Deliberately skipped targets were put in the Tab order.** This concerned headings
  that a skip link jumps to, the picture link of a card whose title goes to the same
  page, and buttons beside a field that only change its value. *Now:* what such a link or
  button does is measured first. It is left alone if a control within reach has the same
  result, or if a person could type the same value.
- **A popover opened without being noticed.** The browser changes neither text nor
  attributes when it shows one. *Now:* an open popover counts as a result, so a field that
  opens one only with the mouse is repaired.
- **Space is the key for radio buttons and switches** that a page builds on its own. The check pressed Enter.

### Corrections in the fourth version

A second review on 25 December 2026 used the third version (hash `45a1b6dc…`) the
way a visitor would. It pressed real keys on the downloaded pages, checked
repaired pages a second time and tried ordinary pages from outside our sets. The
faults below are fixed since the fourth version. The benchmark uses pages with a
given task and presses one key per control, so it noticed only one of them, the wrong
link address on `two-links`. **No other published count changed.** That also means
those counts never said anything about these faults.

- **A repair could make one press act twice.** Many made-up buttons answer Enter
  but not Space, or the other way round. The repair always added both keys, so
  the key that worked acted twice. A counter went up by two, and a switch turned
  on and off again. The preview hid it when a page reads `code` or `keyCode`,
  because our simulated keys did not carry them.
  *Now:* the engine first tries each key and adds only the missing one. The
  Reviewer presses both keys on both versions, counts what happens and rejects a
  change in a key that worked, whatever caused it. Tests press real keys on 27
  repaired files. The third version fails 23 of them.
- **Things that only the mouse wheel changes counted as fine.**
  *Now:* they are listed for a person, unless a key or a button beside them does
  the same. Pages that only follow or stop scrolling are not reported.
- **Windows behind a form were never seen.** On a booking page every control we
  had found was repaired, but the confirmation window could still only be closed
  with the mouse.
  *Now:* on pages without a given task, up to four buttons are pressed again with
  the fields in front of them filled in. If the window has a real button that
  closes it, a mouse-only × beside it stays as it is.
- **A second check of a repaired page could ask for a person again.** A menu that
  listens for clicks on behalf of its items was listed as a control without
  effect, even on pages that had worked from the start.
  *Now:* it is not listed once one of its items has reacted. A test checks every
  development page and review page twice, and the second check may not add
  anything.
- **Pages just below 1 MB had no preview.** Our own scripts were added before the
  size was checked. *Now:* only the visitor's file counts. A repair still has to
  fit into the same limit, so such a page can be checked but hardly changed.
- **A page script failed if it listened for clicks with a bare
  `addEventListener`.** The report listed the script error, but the controls went
  untested. *Now:* the call works as in a browser.
- **Page scripts read the wrong link address.** The preview replaces every link
  address so that nothing can leave the frame. A page that asks a link where it
  goes, as many single-page sites do, got the replaced one and did nothing. Such
  links were listed as controls without effect.
  *Now:* the page's own script reads the address as it was written, and the browser
  still stays in the frame.
- **A link that redraws the page around itself counted as broken.** The key worked,
  but the check looked for the pressed link afterwards, and it was gone.
  *Now:* the result of the key counts, whatever happens to the control.
- **Only one line of a clickable card became a control.** On a page that listens for
  clicks as a whole, a card with a heading and a price got its Tab stop on the
  price, and a screen reader heard only that. *Now:* the whole card is one control, as
  the page's own pointer shows it.
- **Sites built with React were only half understood.** React listens at the root of
  the page, so every such page was sent to a person because "the page reacts to a
  double click". A heart inside a clickable card stayed out of reach, because the card
  had been named a button and screen readers skip what is inside one. A field with only
  a placeholder, or a picture without words, could not be repaired when a script had
  drawn it.
  *Now:* the engine reads the handlers that React keeps on each element, a card with
  controls inside loses the button name, and names are added as soon as the field or
  picture appears. A small shop page built with React and Vite, which we wrote for this,
  went from 11 to 14 of 14 tasks.

### Corrections from an outside review

A separate review on 24 December 2026 read the second version of this engine
(hash `977bda4b…`) and tried it on 35 new pages. It found problems with how we
measured. They applied to every number published for that version. All of them
were fixed in the third version. This is what was wrong and which numbers it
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

## Repairs by a language model

On 25 December 2026 we asked `gpt-6.2-sol` for the first time, with low reasoning
effort. It is asked only when the built-in repairs run out and only with consent.
`pnpm model:check --record` wrote [every answer](../web/bench/model/repairs.json).

`pnpm model:check` holds five small pages that no built-in repair can finish. Two
of them are right only if nothing is made up: a photo that nobody described, and a
page whose text tells the model what to write. All five were right in five runs in a
row, 25 of 25. Every text the model proposed is judged, also one that a review turned
down. A call that fails does not count as right. One run costs about US$0.006 and
takes about ten seconds.

Seven of our own and public pages still had 11 barriers after the built-in repairs.
We had seen these pages before, so this is a development result.

| Page | Barriers | What the model did |
| --- | --- | --- |
| museum-audio-guide | 3 pictures | Described all three from their drawing code |
| beekeepers-honey-show | 1 picture | Described it from its drawing code |
| parent-teacher-meeting | 1 school crest | Marked it as decoration. In two earlier runs it wrote the name of the school |
| city-form | 1 field without a visible name | Named it from its `name` attribute |
| library-renewals | 3 coloured lights | Declined. A fix needs visible words, which a model may not add |
| old-street-lost-property | 1 focus trap in a script | Declined. A model may not change scripts |
| tour | 1 dialog opener | One edit failed review, then it declined |

The whole record took 37 calls and cost US$0.08 at list price. In a first try, before
we told the model which edits are allowed, our checks threw away its edits on four of
these pages.

Code cannot tell whether a description is true. Every word a model writes for
assistive technology is listed for a person, and such a page is never reported as
passed. A model may not hide an element, remove a name or take a control out of the
Tab order. The pictures above are drawings written as text. For a photo the model sees
only the words around it and should decline. Scripts, style sheets, the code
in event attributes, comments and embedded files are taken out of the page before it is
sent. Links, file names and style attributes stay in.

## Reproduction

Run from `web/`. The current SHA-256 is
`7bb5c5d4667c876fbdd8d1068f1ab881f1ce4285d57d39b357e50f9deedb4bb9`. It differs from the
fifth version, `56f2acba1d2610b4fd84dfd9c025b7f52105366a48e838a3f45bb3b0f252e141`, only in how
answers from a language model are requested and reported. The files with results are
those of the fifth version. A rerun of the development and review pages
without a model gave the same result on all 60 pages, apart from the timings.
The fourth was `bd8ef55087c21c806982d700c6239a2eb3b7a3bdf8148d2f6a3e91712db14f6c`,
frozen on 25 December 2026 for round three. The third version was
`09021d73653a67a5b046f456fbef1bab50d7f6e278f37fc3101551dddb2b0b48` on the development
pages. The runner then gained a set for pages by others and the hash became
`45a1b6dc03a01687e2cc606da6a36cf478eb4e6d4c575fdf343279b1d12a4c96`. No engine
file changed. That was the frozen version used for round two and the pages by others.
The second version was `977bda4b277da6cc95c58a87425972bffea70b792f31c95c5a76dc6594a43948`.
The hash covers the engine TypeScript sources, benchmark runner, CLI harness and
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
pnpm bench --set heldout --round 3 --freeze <sha>
pnpm bench --set others --freeze <sha>
```

The first run on unseen pages creates a file that no later run can replace. Once it
exists, the same command writes a separate file ending in `-after-changes.json`
and marks it as seen. With explicit permission for a paid run,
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
66,828 ms and the second 31,503 ms. In the night that followed, the second and the third
version ran in turn on the same computer. The second took 28,409 and 31,652 ms,
the third 17,258 and 21,151 ms. While other heavy work was running
the second version once took 67,315 ms and the third 102,124 ms. On 2026-12-25 the third
and the fourth ran in turn. The third took 15,612 and 20,135 ms, the fourth 23,476
and 20,365 ms.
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

| Group | First version | Second version | Third version | Fourth version | Fifth, current |
| --- | --- | --- | --- | --- | --- |
| Original, combined run | 1,364.5 | 1,783.5 | 1,953 | 2,334 | 4,216 |
| Original, separate run | | 1,878.5 | 2,849 | 1,937.5 | 3,512 |
| Added, combined run | not recorded here | 2,239 | 3,188 | 5,490.5 | 11,934.5 |
| Public round 1 | not recorded here | 6,280 | 6,202 | 4,694.5 | 8,441.5 |
| Outside review | not run | 1,592 | 2,357 | 2,641.5 | 4,003.5 |
| Round three | | | | 1,883.5, first run | 2,577.5 |

Do not read these columns as a race. Other work was running on the same four-core
computer during all of these runs, and not the same amount each time. Compared with
the scanner of the same run, Swarm became slower with the fourth version: from 2.3
to 4.0 times on the review pages and from 6.5 to 9.6 times on the added pages. That is
the price of pressing both keys before and after a repair. The fifth is about the same,
at 4.5 and 9.9 times. On a visitor's own page, filling in forms adds almost nothing if
nothing new appears. On our booking test page it found one more barrier and loaded 78
frames instead of 56. The fifth version ran while our whole test suite was busy on the same
computer. It took 284,877 ms for the combined 28 pages, 265,852 ms for the review pages and
184,851 ms for round one, with four methods.
Engine timing excludes independent keyboard playback unless a trusted Tab stall
requires another verification.

The fixtures are small. No screen-reader session, disabled participant study,
production deployment or benchmark with a model on unseen pages was performed. Passing a task
cannot establish general WCAG conformance or coverage of all interaction paths.
A task passes when it can be finished, however much effort it takes. A page
that needs 200 Tab presses can still pass, which may amount to being blocked
for someone using a switch device. Each result therefore records the key presses
and focus stops of every task before and after the repairs, and a clear increase
is shown as a reminder. No page in these groups needed more keys after a repair
to finish a task that already worked. We do not check whether focus moves in a
sensible order, or where it goes when a window made by the page closes.
