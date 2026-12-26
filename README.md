# AccessSwarm

**AccessSwarm finds where a keyboard user gets stuck on a web page, repairs the code, and checks the repair by finishing the same task again.**

[Watch the demo · 2:03](docs/genhacks/video/Demo.mp4) · [Read the story](docs/devpost.md) · [Technical report](docs/genhacks/Technical_Report.pdf) · [English captions](docs/genhacks/video/Demo.srt)

![A sign-up form split into before and after. Before, the line of Tab stops jumps over the upload box. After, it passes through it.](docs/images/result.png)

A GenHacks 2026 project in the track *AI, Agentic Systems, Cybersecurity, and Dev Tools*.

## Overview

Three agents work on one page. Explorer walks it by keyboard and finds the barrier. Developer changes the code. Reviewer repeats the task and sends the work back if a person would still be stuck. You read the code change and download the patch.

It runs in a browser tab with no account and no key. The [project overview](docs/project-overview.md) says what it does and for whom.

## Problem

Many people rely on a keyboard because a mouse is hard for them to use. They move through a page with Tab and Enter. If Tab skips the upload box, they cannot send the form, even when an automated scan reports nothing wrong.

- 63.6% of 1,151 UK public sector websites had a keyboard problem when government testers tabbed through them from 2022 to 2024.
- In one scanner maker's first-time audits, automated tests found 234 of 9,412 keyboard issues, or 2.5%.

Sources and their limits are in [Why this matters](docs/market.md).

## Solution

Success is a finished task, not a clean scan. A click-only box given `tabindex` and `role="button"` satisfies a scanner, yet Enter still does nothing. Reviewer catches this because it has to deliver a file.

```mermaid
flowchart LR
  P[Page and task] --> E["Explorer<br/>walks by keyboard,<br/>finds the barrier"]
  E --> D["Developer<br/>edits the code<br/>with fixed rules"]
  D --> R["Reviewer<br/>repeats the task<br/>on the patched page"]
  R -- "fails: sent back with the reason" --> D
  R -- passes --> A["You approve<br/>diff and patch"]
  R -. "cannot be judged" .-> H[Needs a person]
```

## Key features

Other tools also [repeat a keyboard task after a repair](docs/market.md#existing-approaches). This one is small and open to inspection:

- **No account, no key, no browser extension.** The whole check runs in the web page.
- **Fixed rules, not a language model.** Asking GPT is optional and off by default.
- **A review that can say no.** Reviewer is not told which repair was tried. It rejects a patch that breaks a step that worked before.
- **A visible source diff.** You see each changed line before you download it.
- **Needs a person.** What the swarm cannot judge, such as what a photo shows, is listed for a person and never counted as passed.
- **Published failures.** On its [first unseen pages](docs/evaluation.md#results-on-unseen-pages) the swarm repaired none of the nine it needed to.
- **English and Traditional Chinese.** It works by mouse, by keyboard and on a phone.

## System architecture

One Vite, React and TypeScript app under `web/`. The public demo is static files. There is no database.

| Part | Where | What it does |
| --- | --- | --- |
| Engine | `web/src/engine` | Explorer, Developer, Reviewer and the Coordinator's board. Pure logic, no React. |
| Page sandbox | `web/src/engine/page` | The page under test runs in an opaque-origin `srcdoc` iframe whose policy blocks every network connection. |
| Interface | `web/src/ui` | Screens, page preview, playback. It draws only from the engine's event list. |
| Command line and benchmark | `web/cli`, `web/bench` | Press real Chromium keys through Playwright and write the result files. |
| Optional model step | `web/api/propose.ts` | Asks an OpenAI model for one edit when the built-in rules run out. The edit goes through the same review. |

[Architecture](docs/architecture.md) has the details, and [Design](docs/design.md) the look and the screens.

## Tech stack

| Layer | Tools |
| --- | --- |
| Language and build | TypeScript, Vite, pnpm |
| Interface | React, Lucide icons, Atkinson Hyperlegible Next and Mono fonts |
| Engine | axe-core, tabbable, parse5, Acorn, Zod, `diff` |
| Tests and benchmark | Vitest, Playwright with Chromium |
| Optional | OpenAI Responses API, model `gpt-6.2-sol` by default |

## Installation

Node.js 22.23 or newer and pnpm 10.

```sh
cd web
pnpm install --frozen-lockfile
```

## Environment variables

None are needed. The app and the rule engine work without credentials.

| Name | Meaning |
| --- | --- |
| `OPENAI_API_KEY` | Optional. Enables server-side requests to OpenAI. Leave unset for rules only. |
| `OPENAI_MODEL` | Optional. Defaults to `gpt-6.2-sol`. |

Set them in the server environment or in a private, untracked `web/.env.local`. Never prefix them with `VITE_`. Read [Deployment](docs/deployment.md) about costs, limits and what is sent before you turn this on.

## How to run

```sh
cd web
pnpm dev
```

Open <http://127.0.0.1:5181>. The [web README](web/README.md) covers the built preview, the command line and the benchmark.

## Usage

| | |
| --- | --- |
| ![The start screen. Tab went past the upload box, and the page says that you are stuck.](docs/images/try-it.png) | **1. Submit a form without a mouse.** Press Tab, type a name, and try to add the file. |
| ![Three agents next to the page. Reviewer sends the first repair back because Enter opens no file window.](docs/images/run.png) | **2. Send in the swarm.** Explorer finds the barrier, Developer changes the code, and Reviewer repeats the task. Work that fails goes back. |
| ![The result screen. A divider separates the page before and after, next to the download buttons.](docs/images/result.png) | **3. Compare.** Drag the divider, use the repaired page yourself, read the code change and download it. |
| ![A pasted page with two things left for a person to check.](docs/images/your-page.png) | **4. Bring your own page.** Drop an HTML file or the whole folder of a site. Styles, scripts and pictures are checked with it. It all stays in the browser unless you agree to ask GPT. Anything the swarm cannot judge is listed for a person. |

From the command line, with real key presses:

```sh
pnpm check-page --site science-fair --output run.json
pnpm check-page --file ./page.html --output run.json --write repaired.html
```

## Testing and results

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

The tests never call a paid service.

![The Results screen. The first version finished 3 of 12 unseen tasks. Later ones finished 9 of 12 on two new sets and 8 of 12 on pages by others.](docs/images/results.png)

We froze the engine, published its hash, added pages it had never met and counted the first run of each group. Tasks finished with real key presses, out of 12 pages per group:

| First run on unseen pages | Worked untouched | Best repair, one try | Swarm | Stuck tasks unlocked |
| --- | --- | --- | --- | --- |
| Round one, first version | 3 | not run | 3 | 0 of 9 |
| Round two, third version | 5 | 6 | **9** | 4 of 7 |
| Pages by others, third version | 1 | 7 | **8** | 7 of 11 |
| Round three, fourth version | 5 | 7 | **9** | 4 of 7 |

On the 14 pages we started with, the swarm does no better than applying the best repair once. It pulls ahead where several barriers follow each other.

The Results screen reads its numbers from [the committed result files](web/bench/results). [Evaluation](docs/evaluation.md) explains how they were measured and what they do not show.

## AI and third-party tools

- **Development.** AI coding assistants (Claude Code and OpenAI Codex) wrote most of the code, tests, interface and documentation, under the team's direction and review.
- **Test pages.** AI models that were not shown the engine wrote the three unseen rounds. People at Microsoft, the UK government, MDN and the W3C ACT Rules community wrote the public example pages. Claude put each into one file and wrote its task. [Who wrote what](docs/evaluation.md#results-on-unseen-pages).
- **In the product.** The three agents follow fixed rules. No language model was used for any benchmark number above. The optional OpenAI step is off by default and needs consent. Words it writes for assistive technology always wait for a person.
- **Libraries, icons and fonts** keep their own licences, listed in [Services and credits](docs/integrations.md). No template was used.

## Limitations

- The app simulates key presses inside the page. Real key presses are used only by the command line and the benchmark.
- Finishing a task by keyboard is not the same as meeting WCAG. Please ask people with disabilities to test your site too.
- Disabled people have not tested this project yet.
- Pages that need another website, a sign-in or a server cannot be checked fully. A site built with a tool such as Vite works when its code ends up in one script. Scripts that import further scripts are not loaded, and neither are sites above 1 MB. The result names what was not loaded.
- A short page takes about a minute. A long one is checked for up to five, and you can ask for the result early. What was not tried is listed.
- The built-in pages are made up, and nothing you type in them is sent.
- No deployment has been made yet. [Deployment](docs/deployment.md) describes the plan.

## Future development

- Test with people with disabilities.
- Run the current, fifth version on a new frozen set of unseen pages. So far it has only run on pages already seen.
- Repair what still stops it: items and sliders that react only to dragging, a clickable area in an SVG map, and a focus trap that fires on a timer. [The list](docs/evaluation.md#results-on-unseen-pages).
- Benchmark the optional model step on unseen pages. That has not been done.
- Publish the demo and test the hosted model endpoint.

## Team

AccessSwarm team — GenHacks 2026

## References

- [UK government accessibility monitoring, 2022 to 2024](https://www.gov.uk/government/publications/accessibility-monitoring-of-public-sector-websites-and-mobile-apps-from-2022-to-2024/accessibility-monitoring-of-public-sector-websites-and-mobile-apps-from-2022-to-2024)
- [Deque automated accessibility coverage report](https://www.deque.com/automated-accessibility-coverage-report/)
- [Sources and licences of the public test pages](web/bench/others/README.md)
- All other sources, with their limits: [Why this matters](docs/market.md)

Read more: [Architecture](docs/architecture.md) · [Design](docs/design.md) · [Evaluation](docs/evaluation.md) · [Page data and privacy](docs/data-and-storage.md) · [Services and credits](docs/integrations.md) · [Deployment](docs/deployment.md) · [Why this matters](docs/market.md) · [Competition notes](docs/competition.md)

## License

[MIT](LICENSE). Data, fonts and packages keep their own licenses, listed in [credits](docs/integrations.md).
