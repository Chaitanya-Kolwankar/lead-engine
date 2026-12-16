# Security

## Where secrets live

| Secret | Where | In git? |
|---|---|---|
| Gemini API key | n8n credential "Lead Engine Gemini" | No |
| Google service account key | `secrets/sa.json`, mounted read-only into n8n | No (`secrets/` is ignored) |
| n8n API key | `secrets/n8n-api-key` | No |
| Sheet id | `.env` as `LEAD_ENGINE_SHEET_ID` | No (`.env` is ignored) |
| HubSpot / Slack tokens | n8n credentials, only if you add them | No |
| Live leads for the dashboard | `dashboard/public/data/live-bundle.json` | No (ignored) |

The sheet id used to be hard-coded in `build_workflow.py` and is still in the first commit's history. A sheet id alone doesn't give access (the sheet is shared only with the service account and you), but if you want it gone, rewrite history or start a new sheet.

## What `npm run audit` catches

- Key patterns in any workflow JSON and in every git-tracked file: Google API keys, OpenAI and Anthropic keys, Slack tokens, HubSpot private app tokens, GitHub tokens, private keys, bearer tokens, keys in URLs
- Credentials embedded instead of referenced by id
- A missing error workflow or caller policy
- HTTP calls with no timeout, outside calls with no retry or soft-fail
- Any node that can send a message by itself
- Any call to the Meta Ad Library
- `.gitignore` not covering `secrets/` and `.env`

It exits with code 1 on a failure, so CI blocks the push.

## What the AI can and can't touch

- **Can:** read a web page through the `inspect_website` tool (plain GET, visible text only, first 4,000 characters), and call `check_draft`.
- **Can't:** send anything, write anywhere except through the nodes after it, or see any credential.
- **Known gap:** `inspect_website` takes whatever URL the agent gives it. The prompt tells it to use the lead's own site, but nothing in code enforces that yet. Because n8n runs on your own machine, a page that tricks the agent could make it read a local address. Next fix: a Code tool that only allows the lead's listed domain.
- Prompt injection from a lead's website can otherwise change the draft or the route. Both are re-checked by code, and low-confidence or failing results go to a person.

## n8n hardening (self-hosted)

- Runs on `localhost` only; nothing is exposed to the internet. The webhook is called by the local Run icon.
- `secrets/` is mounted read-only.
- `N8N_METRICS=true` exposes Prometheus metrics on `localhost:5678/metrics` for monitoring; keep port 5678 off the public network.
- Keep the n8n image updated; check the release notes before a major upgrade.

## If a key leaks

1. Revoke it at the provider (AI Studio, Google Cloud IAM, HubSpot, Slack).
2. Create a new one and update the n8n credential.
3. Run `npm run audit` and search the git history for the old value.
