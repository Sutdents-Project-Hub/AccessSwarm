# Deployment

No deployment has been made. The planned Vercel project is `accessswarm`
with root directory `web`, install command `pnpm install --frozen-lockfile`,
build command `pnpm build` and output `dist`. The static demo and rule engine
work without credentials. Use Node 24 for deployment.

## Optional proposals

Only enable this feature with approval for the costs and source disclosure.
Configure the server environment or a private, untracked `web/.env.local`.
Never prefix these variables with `VITE_`. Restart the server after changes.

| Name | Meaning |
| --- | --- |
| `OPENAI_API_KEY` | Enables server-side requests to OpenAI. Leave unset for rules only. |
| `OPENAI_MODEL` | Defaults to `gpt-6.2-sol`. The CLI also has local pricing for `gpt-6-luna`. |

Before exposing the endpoint, configure **Project settings → Limits → Edit spend limit → Enforce a hard limit**.
[OpenAI spend limits](https://developers.openai.com/api/docs/guides/spend-limits)
apply across instances. The local estimate and in-memory counters cannot enforce
a project-wide budget. An Origin check is not authentication. A public endpoint
can be called by anyone, including clients that omit Origin.

`pnpm dev` and `pnpm exec vite preview` route POST `/api/propose` to the same
Web Request handler as Vercel. The function has a 75-second execution allowance.
It accepts 12 KiB of source within a 32 KiB JSON body. A longer page is cut to the
whole tags around the barrier. Scripts, style sheets, the code in event attributes,
comments and embedded files are left out. Links, file names and style attributes stay in. Drawings written as SVG text stay in. It requires explicit consent, rejects other origins when supplied and permits eight valid requests per instance
per minute. The upstream deadline is 60 seconds. Requests use low reasoning effort,
a 4,096-token output budget and [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).
It sends that source, one finding and optional review feedback.
Obtain explicit approval for each imported page. Never submit sensitive material.
`store: false` disables response storage. [Abuse monitoring logs](https://developers.openai.com/api/docs/guides/your-data)
can still retain content for up to 30 days, or longer where the law requires it. Local run reports and patches can
contain source. Review edits and behavior before using or distributing the result.

`pnpm model:check` asks the live API about five fixed pages when a key is present.
It reports each answer, elapsed time, token counts and estimated USD, about
US$0.006 per run. `--record` repeats it, adds seven pages, costs about US$0.08 and
saves the answers. Without a key it reports not run. See the
[results](evaluation.md#repairs-by-a-language-model). The hosted function has not
been tested.

Remove the key to disable the endpoint. To roll back, promote the previous
deployment in Vercel. There is no application database to migrate.

## Site settings

`web/vercel.json` holds the settings that go with the interface.

- Every address except `/api/` and `/assets/` answers with `index.html`, so a shared link to `/results` or `/run/science-fair` works.
- Security headers, including the content security policy. `pnpm preview` sends the same ones, and the `interface` tests run against them.
- Files in `/assets/` have a content hash in their name and are cached for a year.

`GET /api/model` tells the interface whether the server has `OPENAI_API_KEY` and which model it uses. It never returns the key. Without a key the interface shows no GPT option.

The share image is `web/public/share.png`. The build writes its full address from `VERCEL_PROJECT_PRODUCTION_URL`.

These settings were tested with the local preview only, not on a live host.
