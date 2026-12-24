# Why this matters

Checked on 24 December 2026.

| Finding | Source | Limit |
| --- | --- | --- |
| 95.9% of one million home pages had an automatically detectable WCAG failure in February 2026, up from 94.8% in 2025, with 56.1 errors per page on average | [WebAIM Million](https://webaim.org/projects/million/) | Home pages only, automated checks only |
| Low contrast on 83.9% of pages, missing alternative text on 53.1%, missing form labels on 51% | [WebAIM Million, reported by Priority Pixels](https://prioritypixels.co.uk/insights/web-accessibility-is-getting-worse-according-to-the-2026-webaim-million-report/) | Secondary report |
| 80% of surveyed professionals use AI for accessibility. Building with AI runs about twice as far ahead of testing with it. 83% require proof and 89% call human involvement critical. | [Level Access, September 2026](https://www.levelaccess.com/news/press-releases-news/level-access-research-finds-broad-ai-adoption-isnt-closing-the-accessibility-gap/) | Vendor survey |
| In one study, model-written repairs improved compliance in 80.2% of cases and cut violations from 3.98 to 1.7 per file. The authors call them insufficient for complete and reliable repair. | [arXiv 2605.27716](https://arxiv.org/abs/2605.27716) | One model, static violations |

## Existing approaches

| Approach | Good at | Gap we address |
| --- | --- | --- |
| Scanners such as [axe-core](https://github.com/dequelabs/axe-core) | Finding rule violations quickly | Do not say whether a person can finish the task |
| Research on model repair, such as [AccessGuru](https://arxiv.org/abs/2507.19549) and [A11YRepair](https://arxiv.org/pdf/2606.21926) | Writing patches from reported violations | Judge patches mainly by violations |
| Overlay widgets | Quick to add | Leave the page's own code unchanged |

We do not claim to be the first to repair accessibility with AI. Our contribution is the acceptance test: another agent has to finish the user's task by keyboard.
