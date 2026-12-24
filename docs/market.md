# Why this matters

Checked on 24 December 2026.

| Finding | Source | Limit |
| --- | --- | --- |
| 63.6% of 1,151 UK public sector websites had a keyboard problem (WCAG 2.1.1), and 76.3% failed the visible focus rule. Testers tabbed through the pages. | [UK government monitoring, 2022 to 2024](https://www.gov.uk/government/publications/accessibility-monitoring-of-public-sector-websites-and-mobile-apps-from-2022-to-2024/accessibility-monitoring-of-public-sector-websites-and-mobile-apps-from-2022-to-2024) | One country, a few pages per site. A problem does not always block a task. |
| 5.8% of US adults, about 14.7 million, have a manual dexterity disability | [US Department of Justice, Table 13](https://www.ada.gov/assets/pdfs/web-fria.pdf), 2022 survey data | Not a count of keyboard users. We found no national count. |
| In first-time audits, automated tests found 234 of 9,412 keyboard issues, or 2.5% | [Deque coverage report](https://www.deque.com/automated-accessibility-coverage-report/) | The scanner maker's own customers, undated page |
| A scanner reported none of ten keyboard barriers planted in a benefits application. All ten stopped a keyboard user, but NVDA's browse mode got past the six it was tried on. | [arXiv 2612.02028](https://arxiv.org/abs/2612.02028) | One application, one author |
| 95.9% of one million home pages had an automatically detectable WCAG failure in February 2026 | [WebAIM Million](https://webaim.org/projects/million/) | Home pages only, does not measure keyboard use |
| 46.9% of 5,497 US web accessibility lawsuits filed in 2026 cite an issue scans miss, up from 34.1% in 2024 | [AudioEye, December 2026](https://finviz.com/news/433140/web-accessibility-lawsuits-on-pace-for-a-record-year-audioeye-report-finds) | Vendor report, to 10 December. Claims, not verified defects. |
| Audits commonly cost $100 to $250 per main page, repairs $100 to $450 per page | [Accessible.org prices](https://accessible.org/pricing/) | One provider |

## Rules in force

| Where | Status |
| --- | --- |
| United States | State and local governments must meet WCAG 2.1 AA by [26 April 2027, or 26 April 2028 for populations under 50,000](https://www.govinfo.gov/content/pkg/FR-2026-04-20/html/2026-07663.htm). Both dates moved back a year. |
| European Union | Enforcement of the European Accessibility Act has begun unevenly. A French court gave [Carrefour six months to comply](https://www.levelaccess.com/blog/eaa-compliance-in-2026-how-enforcement-has-evolved-and-what-to-expect-next/). Another court rejected a similar claim against Auchan. |
| Taiwan | [Government and school websites](https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=D0050046) must pass accessibility testing and carry a certification mark |

AccessSwarm does not certify compliance with any of these.

## Existing approaches

| Approach | What it does | How we differ |
| --- | --- | --- |
| [Curbcut](https://github.com/VasuBansal7576/curbcut), November 2026 | Runs a task by keyboard and mouse, repairs, then runs the same keyboard task again. Lists 128 fixes, by its own count. | Closest to our idea and larger. It mainly patches pages through a browser extension, and its gate has a coding agent fix the source. Our repairs come from fixed rules, without a model. |
| [a11y-agent-skills](https://github.com/smukh/a11y-agent-skills), September 2026 | Instructions for coding agents, including replaying a keyboard journey after a repair | The user or agent writes the journey. We found no published results. |
| [Axe MCP Server](https://www.deque.com/blog/new-in-axe-mcp-server-more-automated-coverage-and-streamlined-developer-workflows/) | Scans, suggests repairs in batches, and automates guided keyboard tests | Much broader rules. Checks focus order and traps, not a user's task. Automated repair is paid. |
| [Stark](https://www.getstark.co/pricing/) | Detection, repair and monitoring for design and code, from $2,500 a year for teams | Its pricing page does not mention replaying keyboard tasks |
| Research on model repair, such as [AccessGuru](https://arxiv.org/abs/2507.19549), [A11YRepair](https://arxiv.org/abs/2606.21926) and [verified repair](https://arxiv.org/abs/2608.24913) | Writes patches and checks them again | Judged mainly by scanner violations |
| Overlay widgets | Change the page in the visitor's browser | Leave the source unchanged. The [FTC ordered accessiBe to pay $1 million](https://www.ftc.gov/news-events/news/press-releases/2025/04/ftc-approves-final-order-requiring-accessibe-pay-1-million) over its compliance claims. |
| A manual keyboard check | Someone tabs through and takes notes, [30 to 45 minutes](https://www.deque.com/blog/intelligent-automation-and-the-new-era-of-guided-testing/) by one vendor's estimate | Still needed. We automate the repeat run. |

Testing by finishing a task is not our idea, and neither is repeating it after a repair. [Latte](https://ics.uci.edu/~seal/projects/latte/index.html) used tasks to detect problems in Android apps in 2021.

We offer a small, inspectable version of that loop. It runs in the browser without an account or a key. Repairs come from fixed rules and arrive as a source diff. The Reviewer is a program, not a second model, and rejects a repair that breaks a step that worked before. We publish the runs that failed.

## What the evidence does not support

- **AI code is not shown to be the cause.** None of 41 merged agent changes to form code broke keyboard completion in [the same December study](https://arxiv.org/abs/2612.02028) (95% interval 0 to 9%).
- **Retries are disputed.** [One study](https://arxiv.org/abs/2605.27716) paid 52% more for retries without better results. [Another](https://arxiv.org/abs/2606.21926) went from 75% to 87% repaired in three rounds. Our retry tries a different fixed rule. We have not measured retries by a model.
- **"Keyboard-only" may be too narrow.** [One specialist](https://davidmacd.com/blog/sighted-keyboard-only-user.html) who uses assistive technology describes most such users as relying mainly on a keyboard and sometimes a mouse.

## Who would use it first

Our assumption is someone who maintains a few pages for a school, club or nonprofit without an audit budget. They paste a page or run one command. Pages that load outside scripts must be combined into one file first.

A page with six broken controls took [17 and 21 seconds](../web/bench/results/six-controls.json) in two runs. At 21 seconds, checking 20 pages every week would take about 28 minutes in four weeks, or about $0.17 at [GitHub's rate of $0.006 a minute](https://docs.github.com/en/billing/reference/actions-runner-pricing), before setup time. It does not replace an audit.
