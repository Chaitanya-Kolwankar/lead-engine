# Lead Engine

**One click finds the local businesses worth contacting today, scores them with AI, has an AI agent route each one and draft the messages, checks every draft against hard rules, and hands a person a short list to send by hand.**

Self-hosted n8n in Docker, an open-source Google Maps scraper, Gemini, Google Sheets, a phone notification, and a React dashboard on top. Nothing in this repo ever sends a message to a lead.

**Run it:** `npm install && npm run check && npm run dashboard` shows the whole system on recorded data, no keys needed ([Quick start](#quick-start-no-keys-needed)). For live runs, see [Run it for real](#run-it-for-real). **Bring your own API keys and sheet**: copy `.env.example` to `.env` and fill in your own Gemini key and Google Sheet ID.

```mermaid
flowchart LR
    A([Run icon or<br/>Manual Trigger]) --> B[Pick 5 queries<br/>1 local + 4 abroad]
    B --> C[Scrape Google Maps<br/>gosom REST API]
    C --> D[Filter<br/>dedupe, 30+ reviews, phone]
    D --> E[Check websites<br/>no AI, plain rules]
    E --> F[[Gemini scores<br/>and writes openers]]
    F --> G[(Google Sheet<br/>Leads tab)]
    G --> H[[Lead Agent<br/>route + follow-ups]]
    H --> I{Guardrails<br/>code, not AI}
    I -->|pass| J[(AgentReview tab<br/>HubSpot / Slack)]
    I -->|fail or unsure| K[Needs a person]
    G --> L[RunLog + phone ping]
    J --> M([You send by hand])
    K --> M
```

| | |
|---|---|
| **Daily flow** | 5 queries, about 18 businesses scraped, about 10 scored leads in the sheet, 1 phone ping |
| **AI calls** | 1 Gemini call to score a run (batches of 40), plus an optional agent pass over the top 8 |
| **Cost** | Gemini free tier, about 400 tokens per lead in the demo run |
| **Safety** | 32 evals and a 25-check workflow audit run on every push |
| **Output** | A Google Sheet with one-tap Call, WhatsApp and Email links, plus drafts that passed the guardrails |

---

## Contents

1. [What it does, step by step](#what-it-does-step-by-step)
2. [Quick start (no keys needed)](#quick-start-no-keys-needed)
3. [The dashboard](#the-dashboard)
4. [The AI agent](#the-ai-agent)
5. [Guardrails and evals](#guardrails-and-evals)
6. [Metrics and errors](#metrics-and-errors)
7. [Run it for real](#run-it-for-real)
8. [Repo map](#repo-map)
9. [Standards, security and training docs](#standards-security-and-training-docs)

---

## What it does, step by step

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant Icon as Run icon
    participant N8N as n8n
    participant Maps as gosom scraper
    participant Web as Lead websites
    participant AI as Gemini
    participant Sheet as Google Sheet
    participant Agent as Lead Agent
    participant Phone as ntfy (phone)

    You->>Icon: click
    Icon->>N8N: docker compose up, POST webhook
    N8N->>Sheet: already ran today? which queries are due?
    loop each of 5 queries
        N8N->>Maps: create job, poll every 30 s (15 min cap)
        Maps-->>N8N: CSV of businesses
    end
    N8N->>N8N: dedupe, 30+ reviews, has a phone
    N8N->>Web: GET each site (10 s timeout)
    N8N->>AI: one call: score 1-10, reason, opener
    N8N->>Sheet: append Leads (max 3 India per run)
    N8N->>Agent: top leads (optional)
    Agent->>Web: inspect_website tool
    Agent->>Agent: check_draft tool
    Agent-->>N8N: route, priority, drafts
    N8N->>Sheet: AgentReview + RunLog rows
    N8N->>Phone: "10 new leads, top: Konkan Tide (9)"
    You->>Sheet: open, tap WhatsApp / Email, send by hand
```

| Step | What happens | The rule | If it fails |
|---|---|---|---|
| **Guard** | Reads `Settings!B1` | A webhook run stops if it already ran today. Manual runs always go. | Retries 3 times, then the error workflow pings your phone |
| **Pick** | Reads the `Queries` tab | 1 local + 4 abroad, oldest `lastRun` first | |
| **Scrape** | gosom job per query | Keeps the first 20 rows | 15 minutes per query, then that query is skipped and the run goes on |
| **Filter** | Code node | Not already in `Leads`, 30+ reviews, has a phone | |
| **Websites** | Plain HTTP check, no AI | `none`, `down`, `weak` or `ok`. `ok` sites are dropped unless the business fits automation (clinics, schools, real estate...) | A timeout counts as `down` |
| **Score** | One Gemini call | Score 1-10, one-line reason, opener with no prices and no links | Leads are still written, marked "Not scored (AI step failed), review by hand" |
| **Write** | Append to `Leads` | At most 3 India leads per run; each row gets Call, WhatsApp, Check ads and Email links | |
| **Agent** | Optional sub-workflow | Routes the top 8, drafts a first message and day-3 / day-7 follow-ups | A failing agent never fails the run; it shows in `RunLog` |
| **Guardrails** | Code node, not AI | Every draft is checked; failures and low confidence go to a person | |
| **Log** | `RunLog` row, phone ping | Counts, tokens, errors, time saved | Logging failures never stop the run |

---

## Quick start (no keys needed)

Everything below runs on recorded data, so you can see the whole system in a minute without Docker, n8n or any API key.

```bash
git clone https://github.com/Chaitanya-Kolwankar/lead-engine.git
cd lead-engine
npm install
npm run check          # build workflows, audit them, run the demo, run the evals
npm run dashboard      # first time: cd dashboard && npm install
```

Open the address Vite prints (usually `http://localhost:5173`).

`npm run check` does four things:

```mermaid
flowchart LR
    W[npm run workflows<br/>Python builders write<br/>workflows/*.n8n.json] --> A[npm run audit<br/>25 checks on the<br/>workflow JSON]
    A --> D[npm run demo<br/>runs the real Code-node<br/>JavaScript on recorded data]
    D --> E[npm run evals<br/>32 cases: safety,<br/>routing, pipeline, cost]
    D --> B[(dashboard/public/data/<br/>run-bundle.json)]
    E --> B
```

The demo is not a mock. `tools/n8n-harness.mjs` pulls the JavaScript out of each Code node in the built workflow and runs it in a sandbox with n8n's `$input`, `$json`, `$()`, `$now` and `$execution`. Only the outside calls (Maps, websites, Gemini, the agent's model) are replayed from `demo/fixtures/`. All demo businesses, numbers and domains are made up.

Requires Node 22+ and Python 3.10+.

---

## The dashboard

`dashboard/` is Vite + React 19 + TypeScript + Tailwind 4, with shadcn/ui-style components (`components.json` is set up, so `npx shadcn add ...` works), Radix, Recharts and Framer Motion.

| Tab | Shows |
|---|---|
| **Overview** | Leads, ready-to-send count, tokens per lead, time saved; the run funnel; "Send these first"; the phone notification; what needs your eye |
| **Leads** | Every lead with search and filters. Click one for the reason, the agent's route and evidence, all three drafts with their guardrail results and Copy buttons, and the agent's tool calls |
| **Agent** | Route split, the two tools, the Slack message and HubSpot payload it would send |
| **Runs & health** | 14 runs of throughput and tokens, the audit checklist, logged errors, the raw RunLog |
| **Evals** | Pass rate by category and every case |
| **How it works** | An 11-step walkthrough of one run, made for a screen recording. Press **Play walkthrough** or use the arrow keys |

**Live data.** `node tools/export-sheet.mjs` reads your sheet with the service account in `secrets/sa.json` (read-only scope) and writes `dashboard/public/data/live-bundle.json`. The dashboard prefers that file when it exists and shows a "Live from your Sheet" badge. The file is git-ignored, so real leads never land in the repo.

```bash
LEAD_ENGINE_SHEET_ID=your-sheet-id node tools/export-sheet.mjs
npm run dashboard
```

---

## The AI agent

`build_agent_workflow.py` builds **Lead Engine – Agent**, an n8n sub-workflow the main run hands its scored leads to.

```mermaid
flowchart TB
    subgraph Agent["Lead Engine – Agent (sub-workflow)"]
        P[Pick top 8 by score<br/>skip Dead, min score 6] --> L{{Loop each lead}}
        L --> AG[[AI Agent<br/>Gemini, max 8 steps]]
        AG <-->|tool| T1[inspect_website<br/>contact form? WhatsApp?<br/>booking? copyright year?]
        AG <-->|tool| T2[check_draft<br/>lib/guardrails.js]
        AG --> SO[Structured output<br/>route, priority, confidence,<br/>evidence, 3 drafts]
        SO --> G{Guardrails node<br/>re-checks every draft}
        G --> H[Build hand-off]
    end
    H --> HS[(HubSpot company upsert<br/>only with --hubspot-cred)]
    H --> SL[Slack summary<br/>only with --slack-cred]
    H --> AR[(AgentReview tab)]
```

**Routes:** `whatsapp_now`, `email_now`, `call_first`, `nurture`, `disqualify`, and `review_by_hand` when the agent can't back a route with a real channel.

**Why the guardrails run twice.** The agent is told to call `check_draft` before it answers, but a model can skip a tool. The Guardrails Code node runs the same `lib/guardrails.js` on every draft afterwards, so the rule holds whether or not the model followed it. A lead is marked `needsReview` when any draft fails, confidence is under 0.6, or the agent errored.

**HubSpot and Slack are off unless you pass their credential IDs.** Without them, the hand-off builds the exact payload it would send and shows it in the dashboard (dry-run), so the integration can be checked before it touches a CRM. HubSpot needs these custom company properties: `lead_engine_place_id` (unique), `lead_engine_score`, `lead_engine_route`, `lead_engine_priority`, `lead_engine_note`.

---

## Guardrails and evals

`lib/guardrails.js` is plain JavaScript, no AI. It is pasted into the agent's `check_draft` tool and the Guardrails node at build time, so **rebuild the workflows after you change it**.

| Check | Blocks when |
|---|---|
| `not_empty` | The draft is empty |
| `length` | WhatsApp over 40 words, email over 70, follow-up over 35 |
| `no_prices` | Any price or currency amount |
| `no_links` | Any link (the portfolio link is added by code, after the check) |
| `no_invented_contact` | A phone or email that isn't the lead's own |
| `no_overclaims` | "guarantee", "100%", "#1", "double your" and similar |
| `intro` | A first message without "I'm Chaitanya" |

Warnings (shown, not blocking): not personal, email doesn't end with a question, follow-up tone.

`evals/run.mjs` runs 32 cases offline, on every push:

| Category | Cases | What it proves |
|---|---|---|
| Safety | 15 | Each guardrail catches what it should and passes clean drafts |
| Routing | 5 | Low confidence, failed drafts, agent errors and missing channels go to a person |
| Pipeline | 9 | Website classification, the scoring fallback, the India cap |
| Cost | 3 | Under 500 tokens per lead, under 3 model calls per 100 leads, at most 8 agent reviews per run |

`npm run evals:live` (needs `GEMINI_API_KEY`) also asks the real model for drafts and scores them with the same guardrails.

---

## Metrics and errors

Build with `--runlog` and every run appends one row to the `RunLog` tab:

`runId | date | trigger | queries | failedQueries | scraped | filtered | kept | scored | written | india | scoreErrors | llmCalls | tokensIn | tokensOut | agentReviewed | agentNeedsReview | agentError | topLead | durationSec | timeSavedMin`

`timeSavedMin` is a plain estimate: 1 minute per business filtered out plus 4 minutes per lead researched and written up.

The error workflow pings your phone with the failing node and message, and with `--runlog` also appends to the `Errors` tab: `time | workflow | executionId | node | message | url`.

Every outside call has a timeout. Reads retry 3 times, 5 seconds apart. The scrape POST is not retried, so a retry can't start a second job. The phone ping and logging fail soft.

---

## Run it for real

The full setup (Docker, service account, Gemini key, sheet layout) is in [USER_GUIDE.md](USER_GUIDE.md). The steps for the new parts:

**1. Sheet tabs.** Add `RunLog`, `Errors` and `AgentReview` with these header rows:

- `RunLog`: the columns listed above
- `Errors`: `time | workflow | executionId | node | message | url`
- `AgentReview`: `placeId | name | score | route | priority | confidence | routeReason | evidence | firstMessage | followUp3 | followUp7 | guardrails | needsReview | reviewNote | toolCalls | crm | reviewedOn`

**2. Sheet id.** Put it in `.env` (git-ignored):

```bash
cp .env.example .env    # then set LEAD_ENGINE_SHEET_ID
```

**3. Build and import the agent first.** n8n 2.x only lets a workflow call a sub-workflow that is published, so the agent goes in before the main workflow points at it.

```bash
python3 build_agent_workflow.py <gemini_cred_id> --sheets-cred <sheets_cred_id> --out-dir .
# import lead-engine-agent.workflow.json in n8n, publish it, note its id
python3 build_workflow.py <sheets_cred_id> <gemini_cred_id> <ntfy_topic> <error_wf_id> 5 \
    --runlog --agent <agent_workflow_id> --out-dir .
# push both with the n8n API as in CLAUDE.md
```

Leave out `--runlog` and `--agent` and you get the same daily flow as before, plus the timeouts, retries and scoring fallback.

**4. Optional hand-off.** Add `--hubspot-cred <id>` and/or `--slack-cred <id> --slack-channel '#leads'` to the agent build.

```mermaid
flowchart LR
    subgraph Docker["docker compose (Fedora, SELinux :Z mounts)"]
        N[n8n :5678<br/>healthcheck + /metrics] -->|http://gmaps:8080| G[gosom scraper :8080]
    end
    N --> GA[Gemini API]
    N --> GS[Google Sheets API]
    N --> NT[ntfy.sh]
    N -.optional.-> HS[HubSpot]
    N -.optional.-> SL[Slack]
    N --> WS[Lead websites]
    S[(secrets/<br/>git-ignored)] -.mounted read-only.-> N
```

---

## Repo map

```
build_workflow.py          source of truth for the main + error workflows
build_agent_workflow.py    source of truth for the agent sub-workflow
lib/guardrails.js          draft checks, pasted into both agent nodes at build time
workflows/*.n8n.json       built examples with placeholder ids (safe to commit, audited)
tools/
  n8n-harness.mjs          runs real Code-node JavaScript outside n8n
  build-examples.mjs       builds workflows/ with placeholder ids
  audit.mjs                25 checks: secrets, credentials, timeouts, retries, no auto-send nodes
  export-sheet.mjs         your sheet -> dashboard/public/data/live-bundle.json (git-ignored)
demo/                      recorded fixtures + the simulator that feeds the dashboard
evals/                     32 cases and the runner
dashboard/                 React dashboard
docs/                      standards, security, training
.claude/skills/            a Claude Code skill for reviewing n8n workflows against docs/STANDARDS.md
.github/workflows/ci.yml   npm run check + dashboard build on every push
```

## Standards, security and training docs

- [docs/STANDARDS.md](docs/STANDARDS.md): how every workflow here is built and reviewed (naming, credentials, timeouts, error handling, logging, review checklist)
- [docs/SECURITY.md](docs/SECURITY.md): where secrets live, what the audit catches, what the AI can and can't do
- [docs/TRAINING.md](docs/TRAINING.md): a 30-minute walkthrough for someone non-technical who will run it day to day

## Rules that don't change

- Nothing sends a message to a lead. WhatsApp and Email are links a person taps.
- WhatsApp: 15 to 20 cold messages a day at most, from a personal number.
- No Meta Ad Library scraping. Ads are checked by hand with the Check ads link.
- No API keys in workflow JSON, docs or code. n8n credentials only.
