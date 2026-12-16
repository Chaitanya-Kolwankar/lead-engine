#!/usr/bin/env python3
"""Builds the Lead Engine n8n workflows from template 17051's structure.

Usage:
  python3 build_workflow.py <sheets_cred_id> <gemini_cred_id> <ntfy_topic> <error_workflow_id|-> <pick_count>
                            [--runlog] [--agent <agent_workflow_id>] [--out-dir DIR] [--sheet-id ID]

Writes lead-engine.workflow.json and lead-engine-error.workflow.json (no secrets inside;
credentials are referenced by n8n credential id only).

  --runlog   after each run, append one metrics row to tab RunLog (counts, tokens, errors, time saved)
             and let the error workflow append to tab Errors. Create both tabs first (see README).
  --agent    hand the scored leads to the "Lead Engine – Agent" sub-workflow (build_agent_workflow.py):
             route, follow-up drafts, guardrails, CRM/Slack hand-off. A failing agent never fails the run.
  --sheet-id the Google Sheet id; defaults to LEAD_ENGINE_SHEET_ID from the environment or .env.

Without the flags the workflow is the same daily flow as before (plus the scoring fallback below).
"""
import argparse
import json
import os
import sys
from pathlib import Path

GMAPS = "http://gmaps:8080"
GEMINI_MODEL = "gemini-3.6-flash"


def load_env(path=Path(__file__).with_name(".env")):
    """Tiny .env reader (KEY=value lines), so the sheet id stays out of git."""
    if path.exists():
        for line in path.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_env()
ap = argparse.ArgumentParser(description="Build the Lead Engine n8n workflows")
ap.add_argument("sheets_cred"); ap.add_argument("gemini_cred"); ap.add_argument("topic")
ap.add_argument("error_wf"); ap.add_argument("pick")
ap.add_argument("--runlog", action="store_true")
ap.add_argument("--agent", default="")
ap.add_argument("--out-dir", default=".")
ap.add_argument("--sheet-id", default=os.environ.get("LEAD_ENGINE_SHEET_ID", ""))
args = ap.parse_args()
if not args.sheet_id:
    sys.exit("Set LEAD_ENGINE_SHEET_ID in .env (or pass --sheet-id)")
SHEET_ID = args.sheet_id
sheets_cred, gemini_cred, topic, error_wf, pick = args.sheets_cred, args.gemini_cred, args.topic, args.error_wf, args.pick
SHEETS_CRED = {"googleApi": {"id": sheets_cred, "name": "Lead Engine Service Account"}}
GEMINI_CRED = {"googlePalmApi": {"id": gemini_cred, "name": "Lead Engine Gemini"}}

nodes, connections = [], {}
x = 0


def node(name, type_, version, params, creds=None, **extra):
    global x
    x += 220
    n = {"parameters": params, "name": name, "type": type_, "typeVersion": version,
         "position": [x, extra.pop("y", 300)]}
    if creds:
        n["credentials"] = creds
    n.update(extra)
    nodes.append(n)
    return name


def link(a, b, out=0, inp=0):
    outs = connections.setdefault(a, {"main": []})["main"]
    while len(outs) <= out:
        outs.append([])
    outs[out].append({"node": b, "type": "main", "index": inp})


def doc():
    return {"__rl": True, "mode": "id", "value": SHEET_ID}


def tab(name):
    return {"__rl": True, "mode": "name", "value": name}


def schema(cols):
    return [{"id": c, "displayName": c, "required": False, "defaultMatch": False,
             "display": True, "type": "string", "canBeUsedToMatch": True} for c in cols]


# ---------- 1. Triggers + once-a-day guard ----------
node("Webhook", "n8n-nodes-base.webhook", 2,
     {"httpMethod": "POST", "path": "lead-engine", "responseMode": "onReceived", "options": {}},
     webhookId="lead-engine", y=200)
x -= 220
node("Manual Trigger", "n8n-nodes-base.manualTrigger", 1, {}, y=420)

node("Read Settings", "n8n-nodes-base.httpRequest", 4.2, {
    "url": f"https://sheets.googleapis.com/v4/spreadsheets/{SHEET_ID}/values/Settings!B1",
    "authentication": "predefinedCredentialType", "nodeCredentialType": "googleApi",
    "options": {}}, SHEETS_CRED, executeOnce=True)
link("Webhook", "Read Settings")
link("Manual Trigger", "Read Settings")

node("Run Guard", "n8n-nodes-base.code", 2, {"jsCode": r"""
// Webhook runs stop if Settings!B1 already equals today (Asia/Kolkata). Manual runs always continue.
const today = $now.setZone('Asia/Kolkata').toFormat('yyyy-MM-dd');
const last = String($input.first().json.values?.[0]?.[0] ?? '').trim();
const fromWebhook = $('Webhook').isExecuted;
if (fromWebhook && last === today) return [];
return [{ json: { today, fromWebhook, lastRunDate: last, startedAt: Date.now() } }];
"""})
link("Read Settings", "Run Guard")

# ---------- Query rotation ----------
node("Read Queries", "n8n-nodes-base.googleSheets", 4.5, {
    "authentication": "serviceAccount", "operation": "read",
    "documentId": doc(), "sheetName": tab("Queries"), "options": {}}, SHEETS_CRED,
    executeOnce=True)
link("Run Guard", "Read Queries")

node("Pick Queries", "n8n-nodes-base.code", 2, {"jsCode": r"""
// Each run: LOCAL_PICK local queries + the rest abroad, each group by blank-then-oldest lastRun.
// A query is local if it names a local place; anything else counts as abroad. A short group is back-filled from the other.
const PICK = %s, LOCAL_PICK = 1;
const LOCAL = /\b(Chiplun|Ratnagiri|Dapoli|Guhagar|Khed|Ganpatipule|Lote)\b/i;
const rows = $input.all().map(i => i.json)
  .filter(r => String(r.query ?? '').trim() !== '')
  .map(r => ({ query: String(r.query).trim(), lastRun: String(r.lastRun ?? '').trim() }));
rows.sort((a, b) => (a.lastRun === '' ? -1 : 0) - (b.lastRun === '' ? -1 : 0) || a.lastRun.localeCompare(b.lastRun));
const local = rows.filter(r => LOCAL.test(r.query)), abroad = rows.filter(r => !LOCAL.test(r.query));
const picked = [...local.slice(0, LOCAL_PICK), ...abroad.slice(0, PICK - LOCAL_PICK)];
for (const r of rows) { if (picked.length >= PICK) break; if (!picked.includes(r)) picked.push(r); }
return picked.map(r => ({ json: r }));
""" % int(pick)})
link("Read Queries", "Pick Queries")

# ---------- 2. Data source: gosom (replaces Apify) ----------
node("Loop Over Queries", "n8n-nodes-base.splitInBatches", 3, {"batchSize": 1, "options": {}})
link("Pick Queries", "Loop Over Queries")

node("Create Scrape Job", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "POST", "url": f"{GMAPS}/api/v1/jobs", "sendBody": True, "specifyBody": "json",
    "jsonBody": "={{ JSON.stringify({ name: $json.query, keywords: [$json.query], lang: 'en', zoom: 15, depth: 1, email: true, max_time: 900 }) }}",
    "options": {}}, y=500)
link("Loop Over Queries", "Create Scrape Job", out=1)

node("Job Info", "n8n-nodes-base.set", 3.4, {"assignments": {"assignments": [
    {"id": "j1", "name": "jobId", "value": "={{ $json.id }}", "type": "string"},
    {"id": "j2", "name": "query", "value": "={{ $('Loop Over Queries').first().json.query }}", "type": "string"},
    {"id": "j3", "name": "startedAt", "value": "={{ $now.toMillis() }}", "type": "number"},
]}, "options": {}}, y=500)
link("Create Scrape Job", "Job Info")

node("Wait 30s", "n8n-nodes-base.wait", 1.1, {"amount": 30}, webhookId="lead-engine-wait", y=500)
link("Job Info", "Wait 30s")

node("Get Job Status", "n8n-nodes-base.httpRequest", 4.2, {
    "url": f"={GMAPS}/api/v1/jobs/{{{{ $('Job Info').last().json.jobId }}}}", "options": {}}, y=500)
link("Wait 30s", "Get Job Status")

node("Check Job", "n8n-nodes-base.code", 2, {"jsCode": r"""
// Poll every 30s; give up after 15 min per query.
const info = $('Job Info').last().json;
const j = $input.first().json;
const status = String(j.Status ?? j.status ?? '').toLowerCase();
let state = 'wait';
if (status === 'ok') state = 'done';
else if (status === 'failed') state = 'failed';
else if (Date.now() - info.startedAt > 15 * 60 * 1000) state = 'timeout';
return [{ json: { state, status, jobId: info.jobId, query: info.query } }];
"""}, y=500)
link("Get Job Status", "Check Job")


def rule(key):
    return {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "strict"},
                           "conditions": [{"id": key, "leftValue": "={{ $json.state }}", "rightValue": key,
                                           "operator": {"type": "string", "operation": "equals"}}],
                           "combinator": "and"},
            "renameOutput": True, "outputKey": key}


node("Job Done?", "n8n-nodes-base.switch", 3.2,
     {"rules": {"values": [rule("done"), rule("wait")]}, "options": {"fallbackOutput": "extra", "renameFallbackOutput": "give up"}},
     y=500)
link("Check Job", "Job Done?")
link("Job Done?", "Wait 30s", out=1)

node("Download CSV", "n8n-nodes-base.httpRequest", 4.2, {
    "url": f"={GMAPS}/api/v1/jobs/{{{{ $json.jobId }}}}/download",
    "options": {"response": {"response": {"responseFormat": "text", "outputPropertyName": "csv"}}}}, y=420)
link("Job Done?", "Download CSV", out=0)

node("Parse CSV", "n8n-nodes-base.code", 2, {"jsCode": r"""
// Parse gosom CSV and map to lead fields. Max 20 results per query.
const MAX_RESULTS = 20;
function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(v => v !== ''));
}
function normPhone(p) {
  let d = String(p || '').replace(/[^\d+]/g, '');
  if (!d) return '';
  if (d.startsWith('+')) return d;
  if (d.startsWith('00')) return '+' + d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) return '+91' + d;
  if (d.length === 12 && d.startsWith('91')) return '+' + d;
  return d;
}
function city(r) {
  try { const a = JSON.parse(r.complete_address || '{}'); if (a.city) return a.city; if (a.borough) return a.borough; } catch (e) {}
  return r.address || '';
}
function emails(v) {
  if (!v) return '';
  try { const a = JSON.parse(v); if (Array.isArray(a)) return a.join(', '); } catch (e) {}
  return String(v);
}
const rows = parseCsv(String($input.first().json.csv || ''));
const header = rows.shift() || [];
const query = $('Job Info').last().json.query;
const leads = rows.slice(0, MAX_RESULTS).map(cols => {
  const r = Object.fromEntries(header.map((h, i) => [h.trim(), cols[i] ?? '']));
  return { json: {
    placeId: r.place_id, name: r.title, category: r.category, city: city(r),
    phone: normPhone(r.phone), website: (r.website || '').trim(), email: emails(r.emails),
    reviews: Number(r.review_count) || 0, rating: Number(r.review_rating) || 0,
    mapsLink: r.link, query,
  } };
}).filter(l => l.json.placeId);
return leads.length ? leads : [{ json: { _skip: true, query } }];
"""}, y=420)
link("Download CSV", "Parse CSV")
link("Parse CSV", "Loop Over Queries")

node("Skip Query", "n8n-nodes-base.code", 2, {"jsCode":
    "// Job failed or took longer than 15 min: skip this query, keep going.\nreturn [{ json: { _skip: true, query: $input.first().json.query, status: $input.first().json.status, state: $input.first().json.state } }];"},
    y=620)
link("Job Done?", "Skip Query", out=2)
link("Skip Query", "Loop Over Queries")

# ---------- 6 (template): read existing Leads for dedupe ----------
node("Read Leads from Sheet", "n8n-nodes-base.googleSheets", 4.5, {
    "authentication": "serviceAccount", "operation": "read",
    "documentId": doc(), "sheetName": tab("Leads"), "options": {}}, SHEETS_CRED,
    executeOnce=True, alwaysOutputData=True, y=200)
link("Loop Over Queries", "Read Leads from Sheet", out=0)

node("Aggregate Existing Leads", "n8n-nodes-base.aggregate", 1,
     {"aggregate": "aggregateAllItemData", "destinationFieldName": "leads", "options": {}},
     alwaysOutputData=True, y=200)
link("Read Leads from Sheet", "Aggregate Existing Leads")

# ---------- 3. Filter (+ template dedupe by placeId) ----------
node("Filter Leads", "n8n-nodes-base.code", 2, {"jsCode": r"""
// Template dedupe (by placeId, within this run and against tab Leads) + filter: reviews >= 30 AND a phone number.
const existing = new Set(($input.first().json.leads || []).map(l => String(l.placeId || '')).filter(Boolean));
const seen = new Set();
const out = [];
for (const item of $('Loop Over Queries').all(0)) {
  const l = item.json;
  if (l._skip || !l.placeId || seen.has(l.placeId) || existing.has(l.placeId)) continue;
  seen.add(l.placeId);
  if (l.reviews >= 30 && l.phone) out.push({ json: l });
}
return out.length ? out : [{ json: { _empty: true } }];
"""}, y=200)
link("Aggregate Existing Leads", "Filter Leads")

# ---------- 4. Website check (deterministic) ----------
node("Website Check", "n8n-nodes-base.httpRequest", 4.2, {
    "url": "={{ $json.website ? 'https://' + $json.website.replace(/^https?:\\/\\//i, '') : '' }}",
    "sendHeaders": True, "headerParameters": {"parameters": [
        {"name": "User-Agent", "value": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"}]},
    "options": {"timeout": 10000,
                "redirect": {"redirect": {"followRedirects": True, "maxRedirects": 10}},
                "response": {"response": {"fullResponse": True, "neverError": True, "responseFormat": "text"}}}},
    onError="continueRegularOutput", y=200)
link("Filter Leads", "Website Check")

node("Classify Website", "n8n-nodes-base.code", 2, {"jsCode": r"""
// websiteStatus: none | down | weak | ok. Drop ok rows unless the business fits the automation offer.
// Output one item {leads: [...]}.
const AUTOMATION_FIT = /dental|clinic|hospital|physio|skin|derma|real estate|estate agent|property|builder|school|academy|coaching|classes|tuition|tutor|accountant|accounting|bookkeep|cleaning|plumb|electric|pest control/i;
const leads = $('Filter Leads').all();
const resp = $input.all();
const out = [];
leads.forEach((item, i) => {
  const l = item.json;
  if (l._empty) return;
  const r = resp[i]?.json || {};
  // Website Check always fetches the https:// version of the listed site.
  let status;
  const code = Number(r.statusCode);
  const server = String(r.headers?.server || '');
  if (!l.website) status = 'none';
  else if (r.error) {
    // Bad/mismatched certificate, or site only works over plain http -> not HTTPS (weak). Otherwise it doesn't load (down).
    const sslProblem = /ssl|certificate|cert_|self.signed/i.test(JSON.stringify(r.error));
    status = (sslProblem || !/^https:\/\//i.test(l.website)) ? 'weak' : 'down';
  }
  else if ([401, 403, 429].includes(code) || (code === 503 && /cloudflare/i.test(server))) {
    status = 'ok'; // site is up but blocks automated checks -> can't judge it, treat as fine
  }
  else if (!(code >= 200 && code < 300)) status = 'down';
  else {
    const html = String(r.body ?? r.data ?? '');
    const years = [...html.matchAll(/(?:©|&copy;|&#169;|copyright)\s*(?:\d{4}\s*[-–]\s*)?((?:19|20)\d{2})/gi)].map(m => Number(m[1]));
    const oldYear = years.length > 0 && Math.max(...years) < 2023;
    const noViewport = !/<meta[^>]+name\s*=\s*["']?viewport/i.test(html);
    status = (noViewport || oldYear) ? 'weak' : 'ok';
  }
  // Good website: still keep businesses that fit the lead-response automation offer (pitch automation instead).
  const automationFit = AUTOMATION_FIT.test(`${l.category} ${l.query}`);
  if (status === 'ok' && !automationFit) return;
  // reachBy: +91 -> WhatsApp; foreign with email -> Email; foreign without email: +971 (UAE) -> WhatsApp, else Skip.
  const phone = String(l.phone);
  const reachBy = phone.startsWith('+91') ? 'WhatsApp' : l.email ? 'Email' : phone.startsWith('+971') ? 'WhatsApp' : 'Skip';
  out.push({ ...l, websiteStatus: status,
    pitch: status === 'ok' ? 'automation' : 'website',
    reachBy });
});
return [{ json: { leads: out } }];
"""}, y=200)
link("Website Check", "Classify Website")

node("Any New Leads?", "n8n-nodes-base.if", 2.2, {"conditions": {
    "options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose"},
    "conditions": [{"id": "n1", "leftValue": "={{ $json.leads.length }}", "rightValue": 0,
                    "operator": {"type": "number", "operation": "gt"}}],
    "combinator": "and"}, "options": {}}, y=200)
link("Classify Website", "Any New Leads?")

# ---------- 5. Gemini scoring (template node, new prompt) ----------
node("Batch Leads", "n8n-nodes-base.code", 2, {"jsCode": r"""
// Normally one Gemini call per run. More than 40 leads -> batches of 40 (one call each), merged in Prepare Scored Leads.
// Skip leads (no way to reach them) are not sent to Gemini.
const BATCH = 40;
const leads = $input.first().json.leads.filter(l => l.reachBy !== 'Skip');
const out = [];
for (let i = 0; i < leads.length; i += BATCH) out.push({ json: { leads: leads.slice(i, i + BATCH) } });
return out.length ? out : [{ json: { leads: [] } }];
"""}, y=120)

PROMPT = r"""'You score Google Maps businesses as sales leads for Chaitanya, a freelancer from Chiplun (Ratnagiri, Maharashtra, India) who sells (a) websites and (b) a lead-response automation: every enquiry from the website, Google or WhatsApp gets an instant reply on WhatsApp/email plus automatic follow-ups, so no customer is missed.\n\nLeads (JSON array):\n' + JSON.stringify($json.leads.map(l => ({ placeId: l.placeId, name: l.name, category: l.category, city: l.city, website: l.website, websiteStatus: l.websiteStatus, pitch: l.pitch, reachBy: l.reachBy, market: String(l.phone).startsWith('+91') ? 'India' : 'abroad', reviews: l.reviews, rating: l.rating }))) + '\n\nwebsiteStatus meaning: none = no website, down = website not loading, weak = website loads but is not HTTPS, not mobile-friendly, or looks outdated (old copyright year), ok = good website.\npitch: website = sell a new website (mention the Leads automation as an add-on at most); automation = they already have a good website, sell only the lead-response automation.\n\nFor EACH lead return an object {placeId, score, reason, opener}:\n- placeId: copied exactly from the input.\n- score: integer 1-10. Score HIGH when reviews are high AND customers search or enquire online before buying (resorts, hotels, homestays, clinics, schools, coaching classes, banquet halls, builders and real estate with active projects, accountants, home services) AND (pitch is website with websiteStatus none/down/weak, OR pitch is automation and they clearly get many enquiries). Score LOW for businesses that rarely buy websites or automation (government offices, ATMs, temples, chains/franchises, big brands).\n- reason: one line explaining the score.\n- opener: written for reachBy and market, naming this business and its specific problem or the specific benefit. No prices. No links (the portfolio link is appended automatically).\n  * market India (WhatsApp): one friendly line, max 40 words, that includes the words \"I\'m Chaitanya from Chiplun, I build websites for local businesses\" (for pitch automation say \"I build websites and automations for local businesses\").\n  * market abroad, reachBy Email: a short plain-text email body, max 70 words, polite and professional, introducing \"I\'m Chaitanya, a website and automation developer from India\", ending with a simple question asking if they are open to a quick call. Do NOT add any opt-out or unsubscribe line or any link (both are appended automatically). No subject line.\n  * market abroad, reachBy WhatsApp: one friendly line, max 40 words, with the same \"I\'m Chaitanya, a website and automation developer from India\" introduction.\n\nUse only the data given. Never invent phone numbers, emails or websites.\nReturn ONLY a raw JSON array of these objects, one per input lead. No markdown, no explanation.'"""

node("Score and Rank Leads", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "POST",
    "url": f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent",
    "authentication": "predefinedCredentialType", "nodeCredentialType": "googlePalmApi",
    "sendBody": True, "specifyBody": "json",
    "jsonBody": "={{ JSON.stringify({ contents: [{ parts: [{ text: " + PROMPT + " }] }], generationConfig: { responseMimeType: 'application/json' } }) }}",
    "options": {"timeout": 120000}}, GEMINI_CRED,
    retryOnFail=True, maxTries=3, waitBetweenTries=5000, onError="continueRegularOutput", y=120)
link("Any New Leads?", "Batch Leads", out=0)
link("Batch Leads", "Score and Rank Leads")

node("Prepare Scored Leads", "n8n-nodes-base.code", 2, {"jsCode": r"""
// Merge Gemini {score, reason, opener} from every batch into the leads by placeId and build Leads rows.
// A failed or unparseable batch never fails the run: its leads are still written, unscored,
// with a reason that says so, and the RunLog counts the failure.
const scored = [];
let scoreErrors = 0;
for (const item of $input.all()) {
  if (item.json.error) { scoreErrors++; continue; }
  const parts = item.json.candidates?.[0]?.content?.parts || [];
  const text = parts.filter(p => !p.thought).map(p => p.text || '').join('').replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  if (!text) { scoreErrors++; continue; }
  try {
    let arr = JSON.parse(text);
    if (!Array.isArray(arr)) arr = arr.leads || [arr];
    scored.push(...arr.filter(x => x && x.placeId));
  } catch (e) { scoreErrors++; }
}
const OPT_OUT = "If this isn't relevant, just reply 'no' and I won't follow up.";
const PORTFOLIO = 'https://chaitanya-kolwankar.pages.dev/';
const INDIA_CAP = 3;
const byId = new Map(scored.map(s => [String(s.placeId), s]));
const today = $('Run Guard').first().json.today;
// Per-row link formulas (ROW()-based, so they work wherever the row lands and follow edits to phone/opener).
const cell = c => `INDIRECT("${c}"&ROW())`;
const adsCountry = p => p.startsWith('+91') ? 'IN' : p.startsWith('+971') ? 'AE' : p.startsWith('+44') ? 'GB' : p.startsWith('+1') ? 'US' : 'ALL';
return $('Classify Website').first().json.leads.map(l => {
  const skip = l.reachBy === 'Skip';
  const s = skip ? { reason: 'Skipped: foreign lead with no email and not UAE (no channel)' }
    : (byId.get(String(l.placeId)) || { reason: 'Not scored (AI step failed), review by hand' });
  const score = Math.max(1, Math.min(10, Math.round(Number(s.score)))) || '';
  let opener = String(s.opener || '').trim();
  if (opener && !opener.includes(PORTFOLIO)) opener = l.reachBy === 'Email' ? opener + '\n\nMy work: ' + PORTFOLIO : opener + ' My work: ' + PORTFOLIO;
  if (l.reachBy === 'Email' && opener && !opener.includes(OPT_OUT)) opener = opener + '\n\n' + OPT_OUT;
  // Rows are written USER_ENTERED (for the formulas): a leading ' keeps text as text (+91 phones, values starting with = + - @).
  const txt = v => (v === undefined || v === null || v === '') ? '' : "'" + String(v);
  return { json: {
    placeId: txt(l.placeId), name: txt(l.name), category: txt(l.category), city: txt(l.city), phone: txt(l.phone),
    website: txt(l.website), websiteStatus: l.websiteStatus, email: txt(l.email), reviews: l.reviews,
    rating: l.rating, score, reason: txt(s.reason), opener: txt(opener), runsAds: '',
    status: skip ? 'Dead' : 'New', lastContact: '', nextFollowUp: '', addedOn: today, mapsLink: l.mapsLink,
    Call: `=HYPERLINK("tel:"&REGEXREPLACE(${cell('E')},"[^0-9+]",""),"Call")`,
    WhatsApp: `=HYPERLINK("https://wa.me/"&REGEXREPLACE(${cell('E')},"[^0-9]","")&"?text="&ENCODEURL(${cell('M')}),"WhatsApp")`,
    CheckAds: `=HYPERLINK("https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${adsCountry(String(l.phone))}&q="&ENCODEURL(${cell('B')}),"Check ads")`,
    Email: l.email ? `=HYPERLINK("mailto:"&REGEXEXTRACT(${cell('H')},"[^,\\s]+")&"?subject="&ENCODEURL("Quick idea for "&${cell('B')})&"&body="&ENCODEURL(${cell('M')}),"Email")` : '',
    reachBy: l.reachBy, scoreErrors, pitch: l.pitch, market: String(l.phone).startsWith('+91') ? 'India' : 'abroad',
  } };
}).sort((a, b) => (Number(b.json.score) || 0) - (Number(a.json.score) || 0))
  // At most INDIA_CAP India (+91) leads per run, best score first. The rest are not written, so they can come back on a later run.
  .filter((r, i, all) => !r.json.phone.startsWith("'+91") || all.slice(0, i + 1).filter(x => x.json.phone.startsWith("'+91")).length <= INDIA_CAP);
"""}, y=120)
link("Score and Rank Leads", "Prepare Scored Leads")

LEAD_COLS = ["placeId", "name", "category", "city", "phone", "website", "websiteStatus", "email",
             "reviews", "rating", "score", "reason", "opener", "runsAds", "status", "lastContact",
             "nextFollowUp", "addedOn", "mapsLink", "Call", "WhatsApp", "CheckAds", "Email", "reachBy"]
node("Update Sheet with Leads", "n8n-nodes-base.googleSheets", 4.5, {
    "authentication": "serviceAccount", "operation": "append",
    "documentId": doc(), "sheetName": tab("Leads"),
    "columns": {"mappingMode": "defineBelow",
                "value": {c: "={{ $json.%s }}" % c for c in LEAD_COLS},
                "matchingColumns": [], "schema": schema(LEAD_COLS),
                "attemptToConvertTypes": False, "convertFieldsToString": False},
    # USER_ENTERED so the link formulas become live; phone column E is formatted as plain text, so +91 stays.
    "options": {"cellFormat": "USER_ENTERED"}}, SHEETS_CRED, y=120)
link("Prepare Scored Leads", "Update Sheet with Leads")

# ---------- After all queries: mark lastRun + Settings!B1 ----------
node("Picked Queries", "n8n-nodes-base.code", 2, {"jsCode":
    "const today = $('Run Guard').first().json.today;\nreturn $('Pick Queries').all().map(i => ({ json: { query: i.json.query, lastRun: today } }));"},
    y=300)
link("Update Sheet with Leads", "Picked Queries")
link("Any New Leads?", "Picked Queries", out=1)

node("Update Queries lastRun", "n8n-nodes-base.googleSheets", 4.5, {
    "authentication": "serviceAccount", "operation": "update",
    "documentId": doc(), "sheetName": tab("Queries"),
    "columns": {"mappingMode": "defineBelow",
                "value": {"query": "={{ $json.query }}", "lastRun": "={{ $json.lastRun }}"},
                "matchingColumns": ["query"], "schema": schema(["query", "lastRun"]),
                "attemptToConvertTypes": False, "convertFieldsToString": False},
    "options": {"cellFormat": "RAW"}}, SHEETS_CRED, y=300)
link("Picked Queries", "Update Queries lastRun")

node("Update Settings lastRunDate", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "PUT",
    "url": f"https://sheets.googleapis.com/v4/spreadsheets/{SHEET_ID}/values/Settings!B1?valueInputOption=RAW",
    "authentication": "predefinedCredentialType", "nodeCredentialType": "googleApi",
    "sendBody": True, "specifyBody": "json",
    "jsonBody": "={{ JSON.stringify({ values: [[ $('Run Guard').first().json.today ]] }) }}",
    "options": {}}, SHEETS_CRED, executeOnce=True, y=300)
link("Update Queries lastRun", "Update Settings lastRunDate")
after_settings = "Update Settings lastRunDate"

# ---------- Agent hand-off (opt-in, --agent) ----------
# The scored rows go to the "Lead Engine – Agent" sub-workflow: it reviews the top leads, routes them,
# drafts day-3 / day-7 follow-ups, checks every draft against lib/guardrails.js and hands off to CRM/Slack.
# onError=continue: a broken agent never costs the day's leads, it shows up in RunLog instead.
if args.agent:
    node("Run Lead Agent", "n8n-nodes-base.executeWorkflow", 1.2, {
        "source": "database",
        "workflowId": {"__rl": True, "mode": "id", "value": args.agent},
        "mode": "once",
        "options": {"waitForSubWorkflow": True}},
        onError="continueRegularOutput", alwaysOutputData=True, y=60)
    link("Prepare Scored Leads", "Run Lead Agent")

# ---------- Run metrics (opt-in, --runlog) ----------
if args.runlog:
    node("Build Run Log", "n8n-nodes-base.code", 2, {"jsCode": r"""
// One row per run in tab RunLog: what came in, what got through each step, what it cost, what failed.
const g = $('Run Guard').first().json;
const ran = n => { try { return $(n).isExecuted; } catch (e) { return false; } };
const all = n => ran(n) ? $(n).all().map(i => i.json) : [];
const loop = ran('Loop Over Queries') ? $('Loop Over Queries').all(0).map(i => i.json) : [];
const scraped = loop.filter(l => !l._skip).length;
const failedQueries = loop.filter(l => l._skip && l.state).length;
const filtered = all('Filter Leads').filter(l => !l._empty).length;
const kept = ran('Classify Website') ? $('Classify Website').first().json.leads.length : 0;
const rows = all('Prepare Scored Leads');
const written = rows.filter(r => r.status !== 'Dead').length;
const scored = rows.filter(r => r.score !== '').length;
const usage = all('Score and Rank Leads').map(r => r.usageMetadata || {});
const tokensIn = usage.reduce((a, u) => a + (u.promptTokenCount || 0), 0);
const tokensOut = usage.reduce((a, u) => a + (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0), 0);
const agent = all('Run Lead Agent')[0] || {};
// Time saved: ~1 min per listing a person would open by hand + ~4 min per lead researched and written.
const timeSavedMin = filtered * 1 + written * 4;
const top = rows.find(r => r.status !== 'Dead');
return [{ json: {
  runId: String($execution.id), date: g.today, trigger: g.fromWebhook ? 'webhook' : 'manual',
  queries: $('Pick Queries').all().length, failedQueries, scraped, filtered, kept, scored, written,
  india: rows.filter(r => String(r.phone).startsWith("'+91")).length,
  scoreErrors: rows[0]?.scoreErrors || 0, llmCalls: usage.length, tokensIn, tokensOut,
  agentReviewed: agent.reviewed || 0, agentNeedsReview: agent.needsReview || 0, agentError: agent.error ? String(agent.error.message || agent.error).slice(0, 200) : '',
  topLead: top ? String(top.name).replace(/^'/, '') + ' (' + top.score + ')' : '',
  durationSec: Math.round((Date.now() - g.startedAt) / 1000), timeSavedMin,
} }];
"""}, y=300)
    link(after_settings, "Build Run Log")
    RUNLOG_COLS = ["runId", "date", "trigger", "queries", "failedQueries", "scraped", "filtered", "kept", "scored",
                   "written", "india", "scoreErrors", "llmCalls", "tokensIn", "tokensOut", "agentReviewed",
                   "agentNeedsReview", "agentError", "topLead", "durationSec", "timeSavedMin"]
    node("Append Run Log", "n8n-nodes-base.googleSheets", 4.5, {
        "authentication": "serviceAccount", "operation": "append",
        "documentId": doc(), "sheetName": tab("RunLog"),
        "columns": {"mappingMode": "defineBelow",
                    "value": {c: "={{ $json.%s }}" % c for c in RUNLOG_COLS},
                    "matchingColumns": [], "schema": schema(RUNLOG_COLS),
                    "attemptToConvertTypes": False, "convertFieldsToString": False},
        "options": {"cellFormat": "RAW"}}, SHEETS_CRED, onError="continueRegularOutput", y=300)
    link("Build Run Log", "Append Run Log")
    after_settings = "Append Run Log"

# ---------- 7. Notify ----------
node("Build Message", "n8n-nodes-base.code", 2, {"jsCode": r"""
const rows = $('Prepare Scored Leads').isExecuted ? $('Prepare Scored Leads').all().map(i => i.json).filter(r => r.status !== 'Dead') : [];
if (!rows.length) return [{ json: { message: 'Lead run finished — 0 new leads' } }];
const top = rows[0];
return [{ json: { message: `${rows.length} new leads — top: ${String(top.name).replace(/^'/, '')} (score ${top.score})` } }];
"""}, y=300)
link(after_settings, "Build Message")

node("Notify Phone", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "POST", "url": f"https://ntfy.sh/{topic}",
    "sendBody": True, "contentType": "raw", "rawContentType": "text/plain",
    "body": "={{ $json.message }}", "options": {}}, y=300)
link("Build Message", "Notify Phone")

settings = {"executionOrder": "v1", "timezone": "Asia/Kolkata"}
if error_wf != "-":
    settings["errorWorkflow"] = error_wf

# Hardening: every outside call gets a timeout; safe-to-repeat calls get retries.
# (Create Scrape Job is a POST that starts a job, so it is not retried: a retry could start it twice.)
RETRY_SAFE = {"Read Settings", "Get Job Status", "Download CSV", "Update Settings lastRunDate"}
for n in nodes:
    if n["type"] != "n8n-nodes-base.httpRequest":
        continue
    opts = n["parameters"].setdefault("options", {})
    opts.setdefault("timeout", 30000)
    if n["name"] in RETRY_SAFE:
        n.update({"retryOnFail": True, "maxTries": 3, "waitBetweenTries": 5000})
    if n["name"] == "Notify Phone":
        opts["timeout"] = 10000
        n["onError"] = "continueRegularOutput"  # a phone-notification outage never fails a finished run

main = {"name": "Lead Engine", "nodes": nodes, "connections": connections, "settings": settings}

err_nodes = [
    {"parameters": {}, "name": "Error Trigger", "type": "n8n-nodes-base.errorTrigger",
     "typeVersion": 1, "position": [0, 0]},
    {"parameters": {"method": "POST", "url": f"https://ntfy.sh/{topic}", "sendBody": True,
                    "contentType": "raw", "rawContentType": "text/plain",
                    "body": "=Lead run failed at {{ $json.execution.lastNodeExecuted }}: {{ ($json.execution.error?.message || '').slice(0, 120) }}",
                    "options": {"timeout": 10000}},
     "name": "Notify Failure", "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2,
     "position": [220, 0], "onError": "continueRegularOutput"}]
err_conn = {"Error Trigger": {"main": [[{"node": "Notify Failure", "type": "main", "index": 0}]]}}
if args.runlog:
    ERR_COLS = ["time", "workflow", "executionId", "node", "message", "url"]
    err_nodes.append({"parameters": {
        "authentication": "serviceAccount", "operation": "append",
        "documentId": doc(), "sheetName": tab("Errors"),
        "columns": {"mappingMode": "defineBelow", "value": {
            "time": "={{ $now.setZone('Asia/Kolkata').toFormat('yyyy-MM-dd HH:mm') }}",
            "workflow": "={{ $json.workflow.name }}", "executionId": "={{ $json.execution.id }}",
            "node": "={{ $json.execution.lastNodeExecuted }}",
            "message": "={{ ($json.execution.error?.message || '').slice(0, 300) }}",
            "url": "={{ $json.execution.url }}"},
            "matchingColumns": [], "schema": schema(ERR_COLS),
            "attemptToConvertTypes": False, "convertFieldsToString": False},
        "options": {"cellFormat": "RAW"}},
        "name": "Log Error", "type": "n8n-nodes-base.googleSheets", "typeVersion": 4.5,
        "position": [220, 200], "credentials": SHEETS_CRED, "onError": "continueRegularOutput"})
    err_conn["Error Trigger"]["main"][0].append({"node": "Log Error", "type": "main", "index": 0})
error = {"name": "Lead Engine – Error", "settings": {"executionOrder": "v1", "timezone": "Asia/Kolkata"},
         "nodes": err_nodes, "connections": err_conn}

out = Path(args.out_dir)
out.mkdir(parents=True, exist_ok=True)
json.dump(main, open(out / "lead-engine.workflow.json", "w"), indent=2, ensure_ascii=False)
json.dump(error, open(out / "lead-engine-error.workflow.json", "w"), indent=2, ensure_ascii=False)
print(f"wrote {len(nodes)} nodes")
