# probe-scheduler

A Cloudflare Worker with one cron trigger (`3 * * * *`). It sends a `workflow_dispatch` to
[`.github/workflows/ops-probes.yml`](../../.github/workflows/ops-probes.yml), and that workflow
runs `scripts/synthetic-play.sh` and `scripts/neon-watch.sh` as it always has. The Worker is only
the timer. It does not run the probe, so a laptop run and the scheduled run still test the same thing.

## Why

GitHub's own `schedule:` trigger on this repo stopped running hourly. In the week to 2026-12-05 the
hourly cron produced two or three runs a day, with five gaps between runs of 13 to 24 hours. Every
run that did start passed. The Better Stack heartbeats open an incident after 12 hours of silence,
so each gap paged as if production were down. A `workflow_dispatch` starts within seconds,
while a scheduled run can be delayed for hours or dropped.

`ops-probes.yml` keeps a 6-hourly `schedule:` as a fallback, so the probe still runs (less often) if
this Worker or its token dies. `CiWorkflowDriftTests` requires that schedule to stay.

## What it needs

- `GITHUB_DISPATCH_TOKEN` (Worker secret): a **fine-grained** personal access token.
  - Resource owner: `MichielGekiere`. Repository access: **only** `MichielGekiere/kirichess`.
  - Repository permissions: **Actions: Read and write**. Nothing else (Metadata: Read is added
    automatically).
  - Expiry: one year. Put the date in [MAINTENANCE-CALENDAR.md](../../docs/ops/MAINTENANCE-CALENDAR.md)
    item 7 when you mint it.

  A fine-grained token cannot be limited to one workflow. Actions write lets the holder start, cancel
  or re-run **any** workflow in this repository that accepts `workflow_dispatch`: today that is
  `ops-probes.yml`, `deploy.yml`, `restore-drill.yml`, `offsite-backup.yml` and
  `play-hour-reminder.yml`, always on code already on a branch. It cannot read secrets, push code or
  edit workflow files. The one that matters is `offsite-backup.yml`, which must not run before
  GitHub's DPA is accepted (see its own comment). A dispatched `deploy.yml` only re-ships `main`.
  If the token leaks, revoke it in GitHub settings and mint a new one.

- The repository, workflow file and ref are plain `vars` in [wrangler.jsonc](wrangler.jsonc).

## Deploy

From this directory, logged in to the Cloudflare account that owns `kirichess.com`:

```bash
npm ci
npx wrangler login            # once, if not already
npx wrangler secret put GITHUB_DISPATCH_TOKEN
npm run deploy
```

Secret first: `wrangler.jsonc` lists the token under `secrets.required`, so `wrangler deploy`
refuses to run until it exists. On a first deploy, `secret put` offers to create the Worker to hold
it; answer yes. It reads the value from a prompt, so the token never reaches shell history, a file,
or this repo. Rotating it later is the same `secret put` with no redeploy.

Then confirm one dispatch went through. Either wait for :03 past the hour, or trigger the cron by
hand from the dashboard (Workers & Pages → `kirichess-probe-scheduler` → Settings → Triggers).
Then check:

- GitHub Actions, "Ops probes (10c.5)": a new run with event `workflow_dispatch`.
- Cloudflare dashboard → the Worker → Logs: `workflow_dispatch sent`, status 204.

## When it fails

A non-2xx from GitHub throws, so the invocation shows as failed in the Worker's logs, with GitHub's
status and message logged as `workflow_dispatch failed`. Nothing alerts on that directly. If
dispatches stop, the heartbeats go quiet and Better Stack sends **one email** after 12 hours (the
`KiriChess probes` policy in [infra/betterstack/main.tf](../betterstack/main.tf)). The 6-hourly
fallback cron also keeps them alive in the meantime. So a dead Worker shows up as "fewer runs", not
as an outage page.

| GitHub status | Meaning |
| --- | --- |
| 401 | Token expired or revoked. Mint a new one (above), `wrangler secret put`, done. No redeploy needed. |
| 403 / 404 | Token lacks Actions write, or is not scoped to this repository. |
| 422 | `GITHUB_REF` names a branch that does not exist, or the workflow lost its `workflow_dispatch:` trigger. |

## Local check

```bash
npm run typecheck   # wrangler types --check, then tsc
npm run test-cron   # wrangler dev --test-scheduled, then curl "http://localhost:8787/__scheduled?cron=3+*+*+*+*"
```

`test-cron` sends a real dispatch to GitHub if a `.dev.vars` with `GITHUB_DISPATCH_TOKEN` is present.
`.dev.vars` is not committed.
