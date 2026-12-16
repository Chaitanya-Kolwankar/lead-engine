# Lead Engine — CLAUDE.md

## Goal
Click the **Lead Engine – Run** icon → Docker + n8n start → the workflow runs once per day → a Google Sheet of businesses worth contacting today (reason, opener, one-tap Call / WhatsApp / Email / Check-ads links) → a push notification on the phone when it's done. The n8n **Manual Trigger** stays as a backup that always runs. Owner: Chaitanya (website + AI automation freelancer, Chiplun/Ratnagiri, also targets foreign clients — UAE/UK/US). Targets come from his Notion "AI Implementation Plan" and "Client Tracker".

Keep it small. This is a working tool, not a product. Do not add features that are not listed here.

## Stack (all free, all local on Fedora)
- **n8n** (self-hosted, Docker, v2.x) — orchestration. Triggers: **Webhook** (called by the Run icon) + **Manual** (backup). No Schedule Trigger — the PC is not always on.
- **ntfy.sh** (free, no account) — push notification to the phone when a run finishes. Topic is set when building the workflow (see Files).
- **gosom/google-maps-scraper** (Docker, web/REST mode) — the data source. Replaces Apify in the template.
  - Repo: https://github.com/gosom/google-maps-scraper · spec: `http://localhost:8080/static/spec/spec.yaml`
  - `POST /api/v1/jobs` body: `{name, keywords: [query], lang: "en", zoom: 15, depth: 1, email: true, max_time: 900}` (max_time in seconds). No max-results field — the workflow keeps the first 20 rows.
  - `GET /api/v1/jobs/{id}` → `Status`: `pending` | `working` | `ok` | `failed`. `GET /api/v1/jobs/{id}/download` → CSV.
- **Gemini API** (Google AI Studio free tier), model `gemini-3.6-flash` (`gemini-2.5-flash` is closed to new users). Scoring + openers only — normally one call per run; more than 40 leads → batches of 40. Never use it to invent phone numbers, emails or websites.
- **Google Sheets** via a **service account** (JSON key in `secrets/`). Not OAuth.

## Files
- `build_workflow.py` — **source of truth** for both n8n workflows. Edit this, never hand-edit in n8n. Usage:
  `python3 build_workflow.py <sheets_cred_id> <gemini_cred_id> <ntfy_topic> <error_workflow_id> 5 [--runlog] [--agent <agent_wf_id>]`
  → writes `lead-engine.workflow.json` + `lead-engine-error.workflow.json`, then push with the n8n public API (`PUT /api/v1/workflows/{id}`, then `POST .../activate`). The sheet id comes from `LEAD_ENGINE_SHEET_ID` in `.env` (or `--sheet-id`).
- `build_agent_workflow.py` — source of truth for the optional "Lead Engine – Agent" sub-workflow. `lib/guardrails.js` is pasted into it at build time: rebuild after changing it.
- `npm run check` — builds `workflows/*.n8n.json` with placeholder ids, audits them, runs the demo and the evals. Run it before every commit.
- n8n IDs: workflow "Lead Engine" `thMJbojkoNC9Bozv`, "Lead Engine – Error" `tmT2hOBx6RE9FBej`, credentials "Lead Engine Service Account" (googleApi) `iRYd9lGmLapj8bqx`, "Lead Engine Gemini" (googlePalmApi) `AClEZN1F62TYhWIE`. The n8n API key lives in `secrets/n8n-api-key` (git-ignored; create it in n8n → Settings → n8n API). Never copy it into this file or workflow JSON.
- `run-lead-engine.sh` / `stop-lead-engine.sh` — behind the GNOME launchers `~/.local/share/applications/lead-engine.desktop` and `lead-engine-stop.desktop`.

## Workflow (template 17051, adapted)
Base: n8n workflow 17051 — https://n8n.io/workflows/17051 (Gemini scoring, dedupe by placeId, write to Sheets).
1. **Triggers + once-a-day guard + query rotation:**
   - Webhook (POST, path `lead-engine`) and Manual Trigger feed the same flow.
   - Read `Settings!B1` (lastRunDate). If it equals today (Asia/Kolkata) AND the run came from the Webhook, stop silently. Manual runs always continue.
   - Read tab `Queries` (`query | lastRun`). Pick **5 queries: 1 local + 4 abroad**, each group by blank-then-oldest `lastRun` (blanks top-to-bottom first); if a group runs short, fill from the other. A query is local if it names a local place (`\b(Chiplun|Ratnagiri|Dapoli|Guhagar|Khed|Ganpatipule|Lote)\b`) — a custom row with any other Indian place counts as abroad. Skip blank queries.
   - After all 5 are processed: write today's date (`yyyy-MM-dd`, RAW) to each picked row's `lastRun` and to `Settings!B1`.
2. **Data source:** gosom REST API, one query at a time (Loop Over Items). Poll every 30s, give up after 15 min per query (skip it, keep going). Parse the CSV. Map: `place_id → placeId`, `title → name`, `category`, `complete_address.city (fallback address) → city`, `phone` (normalised to `+<country><number>`, 10-digit Indian → `+91`), `website`, `emails → email`, `review_count → reviews`, `review_rating → rating`, `link → mapsLink`.
3. **Dedupe + filter (before any HTTP/Gemini):** drop placeIds already in `Leads` or repeated in this run; keep rows with `reviews >= 30` AND a phone.
4. **Website check (deterministic, no AI):** GET the **https://** version of the listed site (10s timeout, follow redirects, browser User-Agent). `websiteStatus`:
   - `none` — no website
   - `down` — timeout / connection error on an https-listed site, 404, 5xx
   - `weak` — certificate error, or only works over http, OR loads without `<meta name="viewport"`, OR copyright year < 2023
   - `ok` — loads fine, OR answers 401/403/429 (or Cloudflare 503) = up but blocking bots
   - `ok` rows are **dropped**, EXCEPT automation-fit businesses (clinics, physio, skin, schools, academies, coaching/tuition/tutoring, real estate/builders/property, accountants/bookkeepers, cleaning, plumbing, electricians, pest control) — kept with `pitch = automation`.
5. **Channel (`reachBy`):**
   - +91 → `WhatsApp`
   - foreign with an email → `Email`
   - foreign without an email: +971 (UAE) → `WhatsApp`; everything else (UK, US, …) → `Skip`
   - `Skip` rows are not sent to Gemini but are still written to `Leads` with `status = Dead` (blank score/opener) so dedupe keeps them out for good. They don't count in the phone notification.
6. **Gemini ("Batch Leads" → "Score and Rank Leads"):** normally one call for all non-Skip leads; if there are more than 40, send batches of 40 (one call each) and merge the results by placeId. Returns a JSON array of `{placeId, score: 1-10, reason: "<one line>", opener}`.
   - Offers: (a) websites, (b) lead-response automation — every enquiry from website/Google/WhatsApp gets an instant WhatsApp/email reply + automatic follow-ups.
   - Score high: reviews high AND customers enquire online before buying (resorts, hotels, homestays, clinics, schools, coaching, banquet halls, builders/real estate, accountants, home services) AND (website pitch with none/down/weak, OR automation pitch with many enquiries). Score low: government offices, ATMs, temples, chains/franchises, big brands.
   - Opener, no prices, names the specific problem/benefit:
     - India (WhatsApp): one line, max 40 words, includes "I'm Chaitanya from Chiplun, I build websites for local businesses" ("…websites and automations…" for automation pitch).
     - Abroad, Email: plain-text email body, max 70 words, "I'm Chaitanya, a website and automation developer from India", ends asking for a quick call. Then the code (not Gemini) appends, after a blank line: "My work: https://chaitanya-kolwankar.pages.dev/", then after another blank line: "If this isn't relevant, just reply 'no' and I won't follow up." — not counted in the 70 words.
     - Abroad, WhatsApp: one line, max 40 words, same "…from India" introduction.
     - Portfolio link: the code appends " My work: https://chaitanya-kolwankar.pages.dev/" to every WhatsApp opener (not counted in the 40 words). Gemini is told not to add links.
7. **Write:** append new rows to `Leads` with `cellFormat USER_ENTERED`; text values are prefixed with `'` so `+91…` phones stay text. `status = "New"` (`"Dead"` for Skip rows), `runsAds` blank, `addedOn = today`. **At most 3 India (+91) leads per run** (highest score); the others are not written, so they can come back when their query rotates around again. Each row carries its own link formulas (below).
8. **Notify:** HTTP POST to `https://ntfy.sh/<topic>`: `"<N> new leads — top: <name> (score <X>)"` or `"Lead run finished — 0 new leads"`. Failures: Error Trigger workflow sends `"Lead run failed at <node>"` (only for webhook runs, not editor runs).

## Starting a run (Docker on demand)
- Docker does **not** start at boot (`docker.service` disabled, `docker.socket` enabled → daemon starts on first `docker` call). Containers use `restart: unless-stopped`.
- **Lead Engine – Run** icon → `run-lead-engine.sh`: `docker compose up -d`, wait for `/healthz`, POST the webhook (retries while n8n registers it), desktop popup. Same-day clicks stop at the guard.
- **Lead Engine – Stop** icon → `docker compose stop` (don't click mid-run).
- Progress: phone notification; `http://localhost:8080` (scraper jobs); n8n → Lead Engine → Executions.

## Google Sheet layout
Tab `Settings`: A1 = "lastRunDate", B1 = date (written by the workflow).

Tab `Queries`: `query | lastRun`. Local rows are interleaved so picks mix places AND types:
- local places: Chiplun, Ratnagiri, Dapoli, Guhagar, Khed, Ganpatipule, Lote
- local types: dental clinic, school, resorts, coaching classes, hotels, skin clinic, banquet hall, builders, homestays, physiotherapy, real estate agent, chartered accountant (format "<type> in <place>", each place's list staggered)
- abroad (~93 rows, cities interleaved): the original 16 (dental clinic / private school / real estate agency / home cleaning service / chemical manufacturer / accounting firm Dubai, dental clinic / chemical manufacturer / nursery school Sharjah, dental clinic / plumber / accounting firm / real estate agency London, dental clinic / plumber / real estate agency Houston) + appended rows: dental clinic, physiotherapy clinic, real estate agency, accounting firm, plumber, home cleaning service, private school, skin clinic, pest control, tutoring centre × Dubai, Abu Dhabi, Sharjah, London, Manchester, Birmingham, Houston, Dallas, Austin. Abroad queries should be automation-fit types (most foreign sites are `ok` and are dropped otherwise).
- When regenerating, keep existing `lastRun` values and any custom rows. Chaitanya may add/remove/reorder rows anytime.

Tab `Leads` columns (in this order):
`placeId | name | category | city | phone | website | websiteStatus | email | reviews | rating | score | reason | opener | runsAds | status | lastContact | nextFollowUp | addedOn | mapsLink | Call | WhatsApp | CheckAds | Email | reachBy`

Link formulas are **per row**, written by n8n (ARRAYFORMULA breaks because n8n's append writes empty text into T:X):
- Call: `=HYPERLINK("tel:"&REGEXREPLACE(INDIRECT("E"&ROW()),"[^0-9+]",""),"Call")`
- WhatsApp: `=HYPERLINK("https://wa.me/"&REGEXREPLACE(INDIRECT("E"&ROW()),"[^0-9]","")&"?text="&ENCODEURL(INDIRECT("M"&ROW())),"WhatsApp")`
- CheckAds: `=HYPERLINK("https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=<IN|AE|GB|US|ALL by phone prefix>&q="&ENCODEURL(INDIRECT("B"&ROW())),"Check ads")`
- Email (only if email): `=HYPERLINK("mailto:"&REGEXEXTRACT(INDIRECT("H"&ROW()),"[^,\s]+")&"?subject="&ENCODEURL("Quick idea for "&INDIRECT("B"&ROW()))&"&body="&ENCODEURL(INDIRECT("M"&ROW())),"Email")`
Column E is formatted as plain text. Data validation on `status`: New, Messaged, Called, Interested, Visit booked, Won, Dead. Filter views: "By score" (score desc), "WhatsApp leads", "Email leads" (by `reachBy`), "Follow up today" (custom formula `=AND(OR($O2="Messaged",$O2="Called"),ISNUMBER($Q2),$Q2<=TODAY())`, sorted by `nextFollowUp` ascending — `nextFollowUp` must be a real date). Sheet-only, no workflow change.
Conditional format on `Leads!A2:X`: rows from the latest run (`addedOn` = `Settings!B1`) are light green + bold; older rows stay plain. Sheet-only.
To remove a lead for good, set `status = Dead` — deleting the row lets it come back when its query rotates around again.

## Docker
`docker-compose.yml` in this folder. n8n reaches gosom at `http://gmaps:8080` (same Docker network) — NOT localhost. Bind mounts need `:Z` (SELinux on Fedora) or gosom crashes with "unable to open database file".

## Rules
- Test changes on a temporary workflow / temporary tab (e.g. `LeadsTest`) and delete it after — don't pollute `Leads`.
- If a credential step fails, stop and tell Chaitanya exactly what to click. Don't work around it.
- Don't add schedules or automatic email/WhatsApp sending. The Email column is a `mailto:` link only — Chaitanya sends by hand.
- The agent, RunLog, HubSpot/Slack hand-off and the dashboard are **opt-in** (build flags / separate folder). Without `--runlog` and `--agent` the daily flow stays as described above. Don't add other nodes or features beyond what's listed in README.md.
- Every workflow change must keep `npm run audit` and `npm run evals` green; a new rule gets an eval case.
- WhatsApp cap: 15–20 new cold messages per day from the personal number (ban risk). This is a usage rule, not a workflow feature.
- Don't scrape the Meta Ad Library (fragile, against Meta's terms). Ads are checked by hand via the CheckAds link.
- Never put API keys in workflow JSON or this file; use n8n credentials. `secrets/`, `gmapsdata/` and `lead-engine*.workflow.json` are git-ignored.
