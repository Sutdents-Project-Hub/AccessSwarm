# Competition notes

**One line.** AccessSwarm finds where a keyboard user gets stuck on a web page, repairs the code, and checks the repair by finishing the same task again.

**Track.** AI, Agentic Systems, Cybersecurity, and Dev Tools. Each project enters one track.

## Judging criteria

Each criterion counts for 25%. Technical Execution also asks how much the team built during the hackathon, so keep the commit history readable.

| Criterion | What we offer | Proof a judge can see |
| --- | --- | --- |
| Impact (25%) | People can finish an online form without a mouse. A maintainer gets a small, checked change. | Try the broken form yourself in the first ten seconds. Task completion before and after, from real key presses. |
| Technical Execution (25%) | A live run in the browser, a command line run with real keys, sandboxed pages, a retry loop. Tested once on each of 36 pages it had not met: 4 of 7 stuck tasks unlocked in both of our later unseen rounds and 7 of 11 on public pages by others. | Own-HTML mode works on a page the judge brings. The Results screen, tests, commit history. |
| Creativity (25%) | You feel the barrier first, then watch three agents argue over the repair. The whole loop runs in a browser tab without an account or a key. | The first repair that a scanner accepts and Reviewer sends back. |
| Presentation (25%) | One picture explains it: the focus path jumping over the upload box, then passing through it. | Before and after side by side. Video under three minutes. |

## Path for a judge opening the app

1. Press Tab in the sign-up form. The upload box is skipped.
2. Press **Send in the swarm**. Watch the first repair come back because Enter still does nothing.
3. See the second repair pass and the file arrive.
4. Drag the divider between before and after, then open the diff.
5. Paste your own HTML.

The same five steps are the video. Record at normal speed, start on the problem and keep it under three minutes.

## Questions people ask

| Question | Answer |
| --- | --- |
| Is this just axe with a chatbot? | No. axe is one of Explorer's tools. The verdict comes from repeating the user's task. |
| Where is the AI? | The three agents in our results are programs with separate roles. One finds barriers, one edits code, and one repeats the task and can reject the edit. They follow fixed rules, and no language model was used for any benchmark number we show. An optional OpenAI step suggests an edit when the rules run out, and it has to pass the same review. On seven of our test pages it [described five pictures and named one field](evaluation.md#repairs-by-a-language-model), and a person still confirms its words. |
| Is testing by finishing a task your idea? | No, and repeating the task after a repair is not either. [Curbcut and others](market.md#existing-approaches) do that too. Ours needs no install, account or key, repairs with fixed rules, shows every changed line and publishes its failures. |
| Who wrote the test pages? | AI models that were not shown our engine wrote the three unseen rounds. People at Microsoft, the UK government, MDN and the W3C community wrote the third group, which was already public. [Details](evaluation.md#results-on-unseen-pages). |
| Do you need three agents for this? | Not for a page with one barrier. There a single pass does just as well. With several barriers in a row, one try never sees the next one, and that is where the swarm finishes more. |
| Does it make a site compliant? | No. It fixes the barriers it can test. People with disabilities still need to test a site. |
| Did disabled users test it? | Not yet. |

## Event facts

Check the current rules on [Devpost](https://genhacks-open.devpost.com/rules) before submitting.

| Point | Detail |
| --- | --- |
| Deadline | 26 December 2026, 17:00 Eastern, which is 27 December, 06:00 in Taipei |
| Who can enter | Students aged 13 or older, any team size. Companies are excluded. |
| What to submit | Devpost page, one track, public code link, video of up to three minutes on YouTube or Vimeo with embedding on, every teammate added |
| AI coding tools | Allowed, confirmed by the team mentor on 24 December 2026. Say on the submission page how they were used. |

## Before submitting

- [ ] Say that AI coding tools wrote much of the code, interface and documentation, and describe what each student decided, built or tested
- [ ] Credit data, fonts, libraries and models
- [ ] Every number in the page and video matches `web/bench/results`
- [ ] Simulated content is called simulated
- [ ] The live link works in a private window and on a phone
- [ ] The text is in the students' own words
