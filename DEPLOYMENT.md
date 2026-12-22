# Deploy Kelvin Support

## Vercel

1. Import the reviewed Git revision as a Next.js project. This repository starts at the app directory, so the Vercel root is `./`. Use Node.js 22.x and the default install, build and output settings. Leave migrations out of the build.
2. In **Settings → Environment Variables**, set these values for **Production**. Keep database secrets off untrusted preview builds.

| Name | Value |
|---|---|
| `DATABASE_URL` | The same full Turso URL as in your local `.env.local` |
| `DATABASE_AUTH_TOKEN` | The matching database token, stored as a secret |
| `CRON_SECRET` | A new random secret of at least 32 characters for daily cleanup |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1` to use the pnpm version in `package.json` |

3. Deploy or redeploy. Verify 24 messages and 14 drafts. Review m17, reload, then reset your demo. Before sharing publicly, configure a [firewall rate limit](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) for POST requests to `/api/review`. A starting point is 120 requests per IP per minute.

Hosted AI and sending stay disabled. Leave OpenAI credentials off Vercel. Sessions expire after 24 hours by default. [Daily cleanup](https://vercel.com/docs/cron-jobs/manage-cron-jobs) runs at 03:00 UTC. If you add a preview environment later, use its own database.

## Before sharing the demo

Use the [local verification record](docs/VERIFICATION.md) as the baseline. Run the following checks on the [hosted demo](https://kelvin-support-v1.vercel.app).

- [ ] Confirm the synthetic inbox loads with 24 messages, 14 drafts and no delivery controls. Open m11 and confirm a reply cannot be approved.
- [ ] Approve m17 in one browser and reject it in a separate private session. Reload both, compare histories, then reset the first session. The second rejection must remain.
- [ ] Save a stricter policy preview in Operations and reload. Reset the preview and verify existing reviews remain.
- [ ] Confirm the edge limit is enabled and review the scheduled cleanup status. An unauthenticated request to `/api/cron/cleanup` should return 401.
- [ ] Open the repository and the demo links in the README and client note while signed out. Confirm an external reviewer can access both.

## Database setup for a new database or schema change

The existing database only needs this step again when the schema or sample changes. Before updating an existing database, take a recoverable snapshot. Set `DATABASE_URL` and `DATABASE_AUTH_TOKEN` in the Git-ignored `.env.local`. Check the selected database, then run from the repository root on a trusted computer.

```sh
pnpm db:prepare
```

The command applies Drizzle migrations, seeds only the synthetic inbox and checks the stored results. It preserves existing reviews on repeat runs. Expect 24 messages, 14 drafts, 7 appointment candidates and zero eligible replies. Keep env files, databases, generated reports and tokens out of Git.
