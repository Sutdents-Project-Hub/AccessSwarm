# AccessSwarm

**AccessSwarm finds where a keyboard user gets stuck on a web page, repairs the code, and checks the repair by finishing the same task again.**

![A sign-up form split into before and after. Before, the line of Tab stops jumps over the upload box. After, it passes through it.](docs/images/result.png)

Many people rely on a keyboard because a mouse is hard for them to use. They move through a page with Tab and Enter. If Tab skips the upload box, they cannot send the form, even when an automated scan reports nothing wrong.

A GenHacks 2026 project. The [project overview](docs/project-overview.md) says what it does and for whom.

## Try it

| | |
| --- | --- |
| ![The start screen. Tab went past the upload box, and the page says that you are stuck.](docs/images/try-it.png) | **1. Submit a form without a mouse.** Press Tab, type a name, and try to add the file. |
| ![Three agents next to the page. Reviewer sends the first repair back because Enter opens no file window.](docs/images/run.png) | **2. Send in the swarm.** Explorer finds the barrier, Developer changes the code, and Reviewer repeats the task. Work that fails goes back. |
| ![The result screen. A divider separates the page before and after, next to the download buttons.](docs/images/result.png) | **3. Compare.** Drag the divider, use the repaired page yourself, read the code change and download it. |
| ![A pasted page with two things left for a person to check.](docs/images/your-page.png) | **4. Bring your own page.** Drop an HTML file or the whole folder of a site. Styles, scripts and pictures are checked with it. It all stays in the browser unless you agree to ask GPT. Anything the swarm cannot judge is listed for a person. |

The interface is in English and Traditional Chinese. It works by mouse, by keyboard and on a phone.

## Run it

Node.js 22.23 or newer and pnpm 10.

```sh
cd web
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://127.0.0.1:5181>. No account or key is needed. The [web README](web/README.md) covers the tests, the command line and the benchmark.

## What is different here

Other tools also [repeat a keyboard task after a repair](docs/market.md#existing-approaches). This one is small and open to inspection:

- **No account, no key, no browser extension.** The whole check runs in the web page.
- **Fixed rules, not a language model.** Asking GPT is optional and off by default.
- **A visible source diff.** You see each changed line before you download it.
- **Published failures.** On its [first unseen pages](docs/evaluation.md#results-on-unseen-pages) the swarm repaired none of the nine it needed to. Later versions finished 9 of 12 tasks on each of two further unseen sets, where 5 already worked and one strong repair pass reaches 6 and 7.

## Limits

- The app simulates key presses inside the page. Real key presses are used only by the command line and the benchmark.
- Finishing a task by keyboard is not the same as meeting WCAG. Please ask people with disabilities to test your site too.
- Disabled people have not tested this project yet.
- Pages that need another website, a sign-in or a server cannot be checked fully. A site built with a tool such as Vite works when its code ends up in one script. Scripts that import further scripts are not loaded, and neither are sites above 1 MB. The result names what was not loaded.
- A short page takes about a minute. A long one is checked for up to five, and you can ask for the result early. What was not tried is listed.
- The built-in pages are made up, and nothing you type in them is sent.

## Results

![The Results screen. The first version finished 3 of 12 unseen tasks. Later ones finished 9 of 12 on two new sets and 8 of 12 on pages by others.](docs/images/results.png)

On the 14 pages we started with, the swarm does no better than applying the best repair once. It pulls ahead where several barriers follow each other.

The Results screen reads its numbers from [the committed result files](web/bench/results). [Evaluation](docs/evaluation.md) explains how they were measured and what they do not show.

## Read more

[Architecture](docs/architecture.md) · [Design](docs/design.md) · [Evaluation](docs/evaluation.md) · [Page data and privacy](docs/data-and-storage.md) · [Services and credits](docs/integrations.md) · [Deployment](docs/deployment.md) · [Why this matters](docs/market.md) · [Competition notes](docs/competition.md)

## License

[MIT](LICENSE). Data, fonts and packages keep their own licenses, listed in [credits](docs/integrations.md).
