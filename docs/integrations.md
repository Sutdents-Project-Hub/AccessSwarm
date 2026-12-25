# Services, data and credits

## Optional services

| Service | When it is used | What is sent | If it is missing |
| --- | --- | --- | --- |
| Language model through `web/api/propose.ts` | A key is set on the server and the user chooses it | One barrier and up to 12 KB of source: a short page whole, otherwise the part around the barrier, without scripts, style sheets, event code, comments and embedded photos | Rule-based repairs |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent) (MIT) | A developer runs `pnpm hermes:sync` | A saved run, to a local installation only | The in-app board works alone |

Keys stay on the server. The app never sends anything without saying so on the page. Record the model name, date and settings whenever a model result is shown to judges.

## Credits to keep

- axe-core (MPL-2.0), Playwright (Apache-2.0), React and Vite (MIT)
- Interface icons: Lucide through `lucide-react` 1.96.0 (ISC)
- Fonts: Atkinson Hyperlegible Next and Mono through `@fontsource-variable` 5.3.1 (SIL OFL 1.1), served from the app itself
- All built-in pages and their pictures, the three agents, the barrier pictograms, the logo and the share image are made for this project

Add every new dependency, font, image and data source here with its licence before it is merged.
