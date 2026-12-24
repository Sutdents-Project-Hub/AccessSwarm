# Services, data and credits

## Optional services

| Service | When it is used | What is sent | If it is missing |
| --- | --- | --- | --- |
| Language model through `web/api/propose.ts` | A key is set on the server and the user chooses it | One barrier and its source, up to 12 KB | Rule-based repairs |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent) (MIT) | A developer runs `pnpm hermes:sync` | A saved run, to a local installation only | The in-app board works alone |

Keys stay on the server. The app never sends anything without saying so on the page. Record the model name, date and settings whenever a model result is shown to judges.

## Credits to keep

- axe-core (MPL-2.0), Playwright (Apache-2.0), React and Vite (MIT), Lucide (ISC)
- Atkinson Hyperlegible Next and Mono (SIL OFL 1.1)
- All built-in pages and their pictures are made for this project

Add every new dependency, font, image and data source here with its licence before it is merged.
