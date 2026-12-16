# Lead Engine — User Guide

## Links
- n8n template (base workflow): https://n8n.io/workflows/17051
- Scraper (free, open source): https://github.com/gosom/google-maps-scraper
- Gemini API key: https://aistudio.google.com/apikey
- Meta Ad Library: https://www.facebook.com/ads/library/

---

## One-time setup (~60 min)

**1. Docker (Fedora)**
```
sudo dnf install docker docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker $USER   # then log out and back in
```

**2. Google service account (the slow part, ~15 min)**
1. console.cloud.google.com → create a project ("lead-engine").
2. APIs & Services → Library → enable **Google Sheets API** and **Google Drive API**.
3. IAM & Admin → Service Accounts → Create → no roles needed → Done.
4. Open it → Keys → Add key → JSON → download. Save as `lead-engine/secrets/sa.json`.
5. Open the JSON, copy `client_email`, and **Share** your Google Sheet with that email as Editor.

**3. Gemini key** — aistudio.google.com/apikey (you already have one from CareerPulse).

**4. Run Claude Code** in the `lead-engine` folder and paste `START_PROMPT.md`.

Stop rule: if it isn't producing rows within 60 minutes, use the manual route (gosom web UI → CSV → Gemini) for today and fix it later.

---

## Every morning (~5 min to get leads)

1. Start the services (if the PC was off): `cd lead-engine && docker compose up -d`
2. Edit the `Queries` tab — 3–6 searches for today. Mix places and types:
   - `resorts in Dapoli`, `homestay Guhagar`, `hotel Ganpatipule`
   - `dental clinic Chiplun`, `skin clinic Ratnagiri`, `physiotherapy Khed`
   - `coaching classes Chiplun`, `banquet hall Ratnagiri`
   - Foreign batch (email only): `dental clinic Sharjah`, `chemical manufacturer Dubai`
3. Open n8n (localhost:5678) → the Lead Engine workflow → **Execute workflow**.
4. Wait ~5–15 min (email extraction is slow). New rows appear in `Leads`, sorted by score.

## Working the sheet (~2 hrs)

For each lead, top score first:
1. Glance at `reason` and `websiteStatus` (10 sec). Open the website if there is one.
2. Click **Check ads** → if they're running active ads, set `runsAds = Y` and do these first (see Meta Ads guide).
3. **Indian lead:** tap **WhatsApp** (opener is pre-typed — tweak if needed, add the matching sample link) → send → **call within the hour**.
   **Foreign lead:** email instead, no cold call.
4. Update `status`, `lastContact`, `nextFollowUp` (+3 days).
5. Anyone who says "send me something": WhatsApp the matching sample within 5 minutes.

Open the sheet on your **phone** while calling — Call and WhatsApp links work with one tap.

## Matching sample to send
| Lead type | Send |
|---|---|
| Clinic / hospital | magic-pearls-preview.pages.dev |
| Construction / builder | chaitanya-kolwankar.github.io/PRASHANTLADCONSTRUCTION/ |
| Chemical / manufacturer | DCA_Website + LAQSH_Website |
| Anything else | chaitanya-kolwankar.pages.dev |

## Follow-ups (15 min/day)
Filter `nextFollowUp = today`. Day 3: short nudge ("did you get a chance to look?"). Day 7: last message. Most yeses come from follow-ups.

## Weekly targets
- ~50 local contacts, ~30 foreign emails.
- Judge at the end of week 2 by: replies, "send me something", visits booked. Not by leads collected.

## Troubleshooting
- **No rows:** check `docker compose ps`; open localhost:8080 and run the query by hand to see if gosom returns results.
- **Google blocks the scraper (empty results):** fewer queries per run, depth 1, wait an hour.
- **Sheets error:** the sheet isn't shared with the service account's `client_email`.
- **WhatsApp link opens the wrong number:** phone is missing the 91 country code.

---

# Meta Ads Guide — the best leads

**Why:** a business running Facebook/Instagram ads is already paying for customers. If the ad sends clicks to WhatsApp or an Instagram profile instead of a website, they're losing some of what they pay for. That's your easiest pitch.

**Note:** Meta's official Ad Library API doesn't return ordinary Indian business ads, and scraping the Ad Library breaks and goes against Meta's terms. So this part stays manual — 15 min a day, and it's worth it.

## Method A — check leads you already have (2 min)
1. In `Leads`, click **Check ads** on your top 10 rows.
2. Results show under "Active". If there are active ads from that business → `runsAds = Y`.
3. Click an ad → see where it sends people (WhatsApp, Instagram, a page). Note it in `reason`.

## Method B — find advertisers directly (15 min, highest quality)
1. Go to facebook.com/ads/library → Country: **India** → Ad category: **All ads** → Status: **Active**.
2. Search local phrases, one at a time:
   - `Dapoli resort`, `Guhagar homestay`, `Ganpatipule hotel`, `Konkan stay`
   - `Chiplun clinic`, `Ratnagiri dental`, `Chiplun hospital`
   - `Chiplun flats`, `Ratnagiri flats`, `Khed project`
   - `Chiplun classes`, `Ratnagiri coaching`, `Chiplun wedding`
3. For each advertiser: click the ad → where does it go?
   - WhatsApp / Instagram / Facebook page only → **hot lead** → add to `Leads` with `runsAds = Y`, `websiteStatus = none`.
   - A weak or slow website → good lead, `websiteStatus = weak`.
   - A good website → skip.
4. Get their phone from the ad, their Instagram bio, or Google Maps.

Keyword search misses some advertisers — that's fine; the ones it finds are your hottest leads.

## The pitch for ad spenders
> "Namaskar, I'm Chaitanya from Chiplun. I saw your Instagram ad for [business] — it sends people straight to WhatsApp. A simple page with your rooms/services, photos, prices and a booking button would turn more of those clicks into customers, so you get more from what you already spend. Can I WhatsApp you a sample?"

Call these first, every day.

---

## Optional: agent, run log and dashboard

These are off unless you turn them on. The daily flow above works without them.

1. Add tabs `RunLog`, `Errors` and `AgentReview` to the sheet (header rows are in README.md, "Run it for real").
2. `cp .env.example .env` and set `LEAD_ENGINE_SHEET_ID`.
3. Build and import the agent workflow, **publish it**, then rebuild the main workflow with `--runlog --agent <agent id>`.
4. Dashboard: `npm install && npm run check`, then `cd dashboard && npm install && npm run dev`. For your real data: `node tools/export-sheet.mjs` first.
5. Day-to-day use: see `docs/TRAINING.md`.
