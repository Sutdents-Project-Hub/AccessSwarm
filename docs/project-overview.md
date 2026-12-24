# Project overview

**AccessSwarm finds where a keyboard user gets stuck on a web page, repairs the code, and checks the repair by finishing the same task again.**

## Problem

A student finishes a science project but cannot enter the competition. The upload box only reacts to a mouse, and Tab jumps straight past it. Checkers can list rule violations. They do not tell you whether a person can now finish the task. [market.md](market.md) has the numbers and sources.

## People

| Who | What they need |
| --- | --- |
| Student who relies on a keyboard | Finish the form without asking anyone for help |
| Site maintainer with little time | See the barrier, a small code change and evidence that the task now works |
| Teacher, school or nonprofit | Check a page without reading WCAG |

## What the product does

1. **Feel it.** The visitor tries to submit a form with the keyboard and hits the barrier.
2. **Send in the swarm.** Explorer walks the page by keyboard. Developer edits the code. Reviewer repeats the task without being told which repair was tried. A failed review goes back with the reason.
3. **Compare.** The page before and after, side by side, with the focus path drawn on both.
4. **Approve.** The maintainer reads the diff and the test log, then downloads the patch. Nothing is deployed automatically.
5. **Use your own page.** Drop an HTML file or a site's folder and run the same process on it.

## How we judge success

Success is **a finished task**, not a clean scan. A click-only box given `tabindex` and `role="button"` satisfies a scanner, yet Enter still does nothing. Reviewer catches this because it has to deliver a file.

Others also repeat a task after a repair, and [market.md](market.md#existing-approaches) names them. What we offer is a version anyone can open and inspect: no install, account or key, repairs from fixed rules, every changed line visible, and the failures published.

## Scope

| Must work for the submission | Only if time remains | Out of scope |
| --- | --- | --- |
| Live run in the browser on 8 or more built-in sites, own-HTML mode, retry loop, before and after, diff download, benchmark, command line run with real key presses, English and Traditional Chinese | Language model repairs with a key, Hermes board sync, GitHub Action example | Crawling other people's sites, automatic deployment, legal compliance claims, accounts |

## Acceptance

- A first-time visitor understands the problem and sees a verified repair within 60 seconds, without reading a paragraph.
- Every agent message comes from an actual check or edit in that run. No scripted messages, no fake delays presented as work.
- At least one built-in site needs a second attempt because the first real repair fails review.
- The app itself passes axe with no violations and can be used entirely by keyboard, at 390, 768 and 1440 px, in both languages.
- `lint`, `typecheck`, `test` and `build` pass. Playwright confirms the main flow using real Tab and Enter presses.
