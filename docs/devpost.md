# AccessSwarm: Fix Keyboard Barriers, Then Prove the Fix

Some people can't use a mouse. If Tab skips the upload box, they can't submit. AccessSwarm's three agents find the barrier, repair the code, and redo the task by keyboard to prove the fix works.

**GenHacks 2026** · AI, Agentic Systems, Cybersecurity, and Dev Tools

[Demo film · 2:03](genhacks/video/Demo.mp4) · [English captions](genhacks/video/Demo.srt) · [Narration](genhacks/video/Narration.m4a) · [Technical report](genhacks/Technical_Report.pdf)

## Inspiration

A science fair entry can be ready for weeks and still miss the deadline in a second. Type your name, press Tab, and the cursor skips the upload box. How would you submit without a mouse?

UK government testers found keyboard problems on **63.6% of 1,151 public sector websites** in 2022 to 2024. In Deque's first-time audits, automated tests caught just 234 of 9,412 keyboard issues (2.5%). That gap shaped our goal. A developer should be able to watch the original task succeed after a repair.

## What it does

AccessSwarm finds where a keyboard user gets stuck on a web page, repairs the code, and calls it fixed only when the task can be finished by keyboard.

1. **Try the form.** Tab past the name field. Focus skips the upload box, and Enter cannot submit the entry.
2. **Send in the swarm.** Explorer compares mouse clicks with keyboard actions. Developer edits the code. Reviewer repeats the task.
3. **See the first repair rejected.** Tab reaches the box. Enter still fails to open the file picker.
4. **Compare.** The second repair passes and the form confirms the file. Inspect the diff and download the patch.
5. **Bring your own page.** On our sample page the swarm fixes three of four barriers. The fourth is a picture with no description, so it asks a person instead of guessing.

## How we built it

The Vite, React and TypeScript app runs in a browser tab without a database, account or key.

**Sandbox.** The page under test runs in an opaque-origin iframe with its network blocked.

**Three programs, one board.** Explorer compares what a mouse click does with what the keyboard can do, and runs axe-core. Developer applies repair rules in a fixed order. Reviewer replays the task without being told which repair was tried. A patch passes only if the blocked step now works. It fails if a working step breaks, a new axe violation appears, or a key now acts twice.

**Repair rules.** All benchmarks use fixed rules. An optional model can suggest a patch with consent. It defaults to off and faces the same review.

**Checking.** The benchmark presses real Chromium keys through Playwright. What the tool cannot test is listed under **Needs a person**, never as passed.

## Challenges we ran into

- **Progress was easy to lose.** Our first version fixed 6 of 27 barriers but unlocked none of 9 blocked tasks. Reviewer discarded useful repairs whenever the next step failed.
- **Our own measurement was flawed.** An outside review found the Reviewer reading a mark the Developer had left in the page. Two successes depended on it. A test forbids it now.
- **Our baseline was too weak.** One best-rule pass finished all 14 original pages, as many as the swarm. Review and retry pull ahead only when several barriers follow each other.
- **A repair could make one key press act twice.** Real key presses on downloaded pages exposed it. Repairs now add only the missing key, and tests cover 27 repaired files.

## Accomplishments that we're proud of

We froze the engine, added pages it had never met, and counted the first run of each group. Real key presses, 12 pages per group:

- **Round 1, first version:** 3 worked untouched, 3 with Swarm. **0 of 9** stuck tasks unlocked.
- **Round 2, third version:** 5 untouched, 6 with one best-rule pass, **9 with Swarm** (4 of 7 unlocked).
- **Public example pages by others, third version:** 1 untouched, 7 with one pass, **8 with Swarm** (7 of 11 unlocked).
- **Round 3, fourth version:** 5 untouched, 7 with one pass, **9 with Swarm** (4 of 7 unlocked).

No repair broke a step that worked before or added an axe violation.

**Limits.** The test pages are small. The fifth version has only run on familiar pages. Testing with disabled users is still ahead.

## What we learned

Our most useful test was a single press of Enter on each version of the form. In the first, the upload box had a focus ring and did nothing. In the second, the file picker opened. That single keystroke changed our definition of a successful repair.

We now keep the first run, publish the failures and ask a separate reviewer to replay the task without seeing the repair strategy.

## What's next

- **Test with people with disabilities.** Finishing a task by keyboard is not WCAG conformance.
- **Run the fifth version on a new frozen set** of unseen pages.
- **Repair what still stops it:** drag-only controls and focus traps on a timer.

## Tools and sources

Claude Code and OpenAI Codex produced much of the code, tests, interface and documentation.

| Tool or source | Used for |
| --- | --- |
| Claude Code | Development. Claude models not shown the engine wrote the round 1 and 2 pages. |
| OpenAI Codex | Development, reviews. A worker not shown the engine wrote the round 3 pages. |
| OpenAI API, `gpt-6.2-sol`, optional | In the product: suggests an edit when the rules run out. |
| axe-core, Playwright, React, Vite, TypeScript, Vitest, tabbable, parse5, Acorn, Zod, jsdiff | Scanning, real keys, interface, build, tests, parsing, diffs. |
| Lucide, Atkinson Hyperlegible, Hermes Agent (MIT) | Icons, fonts, board states. |
| Example pages by Microsoft, UK government, MDN, W3C ACT Rules | Test input, under their own licences. Claude put each into one file and wrote its task. |
| UK government monitoring 2022 to 2024, Deque report | Keyboard issue rates. |
| Templates | None. |

**Team contributions.** Product design mapped the broken upload flow. Engineering built the keyboard and click comparison, repair rules and downloadable patches. Evaluation replayed tasks with real key presses and compared first runs on unseen pages.

## Demo video

**AccessSwarm | Can you submit without a mouse?**

Watch a keyboard user get stuck at a file upload. Follow two repair attempts, inspect the code changes and see which fix lets the form go through.

https://github.com/Sutdents-Project-Hub/AccessSwarm

## Gallery

| Image | Caption |
| --- | --- |
| [Cover](genhacks/Thumbnail.png) | AccessSwarm: three agents repair a keyboard barrier, then prove it by finishing the task again. |
| [01 Problem](genhacks/gallery/01_Problem.png) | Tab jumps past the upload box. No file, no entry: a keyboard user is locked out of the form. |
| [02 Solution](genhacks/gallery/02_Solution.png) | Explorer finds the barrier, Developer edits the code, Reviewer repeats the task by keyboard. |
| [03 Workflow](genhacks/gallery/03_Workflow.png) | Feel the barrier, send in the swarm, compare before and after, then download the patch. |
| [04 Feature A](genhacks/gallery/04_Feature_A.png) | Independent review: the first repair looked fixed, but Enter opened no file window. Sent back. |
| [05 Feature B](genhacks/gallery/05_Feature_B.png) | Compare and inspect: the page before and after, side by side, with every changed line to read. |
| [06 Architecture](genhacks/gallery/06_Architecture.png) | One browser tab: a sandboxed page, a rule-based engine, and an optional GPT step. |
| [07 Results](genhacks/gallery/07_Results.png) | First runs on unseen pages: 0 of 9 stuck tasks unlocked, then 4 of 7, 7 of 11 and 4 of 7. |
| [08 Impact](genhacks/gallery/08_Impact.png) | A form is fixed when everyone can press Submit. Next: tests with people with disabilities. |
