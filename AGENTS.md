# Working on AccessSwarm

AccessSwarm finds where a keyboard user gets stuck on a web page, repairs the code, and checks the repair by finishing the same task again.

These notes are for anyone changing this repository, person or coding agent.

## Read first

`README.md`, then [project overview](docs/project-overview.md), [architecture](docs/architecture.md), [design](docs/design.md) and [evaluation](docs/evaluation.md). [Competition notes](docs/competition.md) hold the judging criteria and the demo path. If two of them disagree, ask before changing code.

## Facts to keep true

- `web/` holds the Vite, React and TypeScript app, the command line tool in `web/cli` and the benchmark in `web/bench`. `web/api/propose.ts` is an optional server function that asks an OpenAI model for a repair.
- `web/src/engine` explores, repairs and reviews pages. The page under test runs in a sandboxed frame.
- `web/bench/results` holds recorded runs. Results and the documents quote those files. Never type a number by hand.
- `web/bench/heldout` and its recorded first runs are sealed. Do not edit them, tune against them or replace a first result.

## Product rules

- Pictures first, then pictures with words, then words.
- Every number and every agent message on screen comes from a real calculation or a recorded run.
- The public demo works without an account or an API key. A model is optional, and code checks everything it returns.
- English is the default. Traditional Chinese is a complete option in the interface, so change both together.
- Keep axe at zero violations at 390, 768 and 1440 pixels in both languages. Every flow works by keyboard and with reduced motion.
- A pass needs positive evidence that the task was finished by keyboard. "Nothing failed" is not a pass.
- The runner and the Reviewer must not read any marker written by a repair.

## Working rules

- Use Node.js 24 (22.18 or later works) and pnpm. Commands live in `web/package.json`. Keep the lockfile in `web/`.
- Make the smallest change that finishes the task. Do not mix in unrelated refactoring, renaming or upgrades. Report other problems instead of fixing them on the side.
- Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` before you call something done, and `pnpm test:e2e` after interface changes. Say what you did not run.
- Update the documents a change affects in the same task. Write documents, code comments and Git messages in English. Label what is simulated, planned or not verified.
- Before you add a dataset, image, font, package or model, check its license and record it in [integrations](docs/integrations.md).

## Secrets and personal data

- Real keys live in `web/.env.local`, which Git ignores. `.env.example` holds names only. Never prefix a secret with `VITE_`.
- Tests never call a paid service. `pnpm model:check` does, and it needs a key.
- Do not commit personal data, contracts or private documents. If a secret may have leaked, stop and tell the maintainer so it can be replaced.

## Git

- Use Conventional Commits, one purpose per commit, and stage explicit paths.
- Check `git status`, the diff and the remote before you commit or push.
- Commit, push, open pull requests, release or deploy only when the maintainer has approved that action. Approval for one does not cover the others.
- Never rewrite published history.
