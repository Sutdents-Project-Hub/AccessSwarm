# Why this matters

Checked on 24 December 2026.

| Finding | Source | Limit |
| --- | --- | --- |
| 95.9% of one million home pages had an automatically detectable WCAG failure in February 2026, up from 94.8% in 2025, with 56.1 errors per page on average | [WebAIM Million](https://webaim.org/projects/million/) | Home pages only, automated checks only |
| Low contrast on 83.9% of pages, missing alternative text on 53.1%, missing form labels on 51% | [WebAIM Million](https://webaim.org/projects/million/) | Same limits |
| In first-time audits, automated tests found 234 of 9,412 keyboard issues, or 2.5% | [Deque coverage report](https://www.deque.com/automated-accessibility-coverage-report/) | The scanner maker's own customers, undated page, WCAG 2.0 and 2.1 |
| In a December 2026 study, a scanner reported none of ten keyboard barriers planted by hand in a benefits application. All ten stopped a keyboard user. | [arXiv 2612.02028](https://arxiv.org/abs/2612.02028) | One application, barriers chosen by the author |
| 80% of surveyed professionals use AI for accessibility. Among them, 51% say it sped up development and 30% say it sped up testing. 89% say people must stay closely involved. | [Level Access, September 2026](https://www.levelaccess.com/news/press-releases-news/level-access-research-finds-broad-ai-adoption-isnt-closing-the-accessibility-gap/) | Vendor survey, almost all from large organizations |
| In one study, model-written repairs improved compliance in 80.2% of cases and cut violations from 3.98 to 1.7 per file, but fully fixed fewer than 26%. Asking the model to try again cost 52% more without better results. | [arXiv 2605.27716](https://arxiv.org/abs/2605.27716) | One model, violations counted by a scanner |

The last row matters to us because we also retry. Our retry moves on to a different fixed rule after a failed review. We have not measured retries by a model.

## Existing approaches

| Approach | Good at | Gap we address |
| --- | --- | --- |
| Scanners such as [axe-core](https://github.com/dequelabs/axe-core) | Finding rule violations quickly | Do not say whether a person can finish the task |
| Research on model repair, such as [AccessGuru](https://arxiv.org/abs/2507.19549) and [A11YRepair](https://arxiv.org/abs/2606.21926) | Writing patches from reported violations | Judge patches mainly by scanner violations. A11YRepair also audits patches by hand. |
| Agent tools such as [Axe MCP Server](https://www.deque.com/blog/new-in-axe-mcp-server-more-automated-coverage-and-streamlined-developer-workflows/) and [a11y-agent-skills](https://github.com/smukh/a11y-agent-skills) | Checking a fix after it is made | Their public pages describe checking the reported issue, not finishing the user's task |
| Overlay widgets | Quick to add | Patch the page in the visitor's browser and leave the source unchanged |

Testing by finishing a task is not our idea. [Latte](https://ics.uci.edu/~seal/projects/latte/index.html) did it for Android apps in 2021, to detect problems. A [December 2026 study](https://arxiv.org/abs/2612.02028) completed whole forms by keyboard before and after code changes by AI agents.

What we add is one small pipeline that puts these together. A repair is accepted only if the same task moves forward by keyboard and nothing that worked before breaks. The app simulates the keys. The command line and the benchmark press real ones in Chromium. We also publish the runs that failed.
