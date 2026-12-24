# Competition notes

**One line.** AccessSwarm finds where a keyboard user gets stuck on a web page, repairs the code, and checks the repair by finishing the same task again.

**Track.** AI, Agentic Systems, Cybersecurity, and Dev Tools. Each project enters one track.

## Judging criteria

Each criterion counts for 25%. Technical Execution also asks how much the team built during the hackathon, so keep the commit history readable.

| Criterion | What we offer | Proof a judge can see |
| --- | --- | --- |
| Impact (25%) | People can finish an online form without a mouse. A maintainer gets a small, checked change. | Try the broken form yourself in the first ten seconds. Task completion before and after, from real key presses. |
| Technical Execution (25%) | A live run in the browser, a command line run with real keys, sandboxed pages, a retry loop. | Own-HTML mode works on a page the judge brings. Tests, held-out pages, commit history. |
| Creativity (25%) | Success means a finished task and not a clean scan. | The site where the scanner is satisfied and the student still cannot upload. |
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
| Where is the AI? | The three agents in our results are programs with separate roles. One finds barriers, one edits code, and one repeats the task and can reject the edit. They follow fixed rules, and no language model was used for any number we show. An optional OpenAI step suggests an edit when the rules run out, and it has to pass the same review. We have only tested that step with a fake provider. |
| Is testing by finishing a task your idea? | No. [Earlier work](market.md#existing-approaches) did it for detection. We use it to accept or reject each code repair. |
| Who wrote the test pages? | Other AI models that were not shown our engine. No person outside the project has written one yet. |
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
