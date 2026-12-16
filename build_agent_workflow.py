#!/usr/bin/env python3
"""Builds "Lead Engine – Agent", the AI agent sub-workflow the daily Lead Engine run hands its leads to.

Usage:
  python3 build_agent_workflow.py <gemini_cred_id> [--sheets-cred ID] [--hubspot-cred ID]
                                  [--slack-cred ID --slack-channel '#leads'] [--top 8] [--min-score 6]
                                  [--out-dir DIR] [--sheet-id ID]

Writes lead-engine-agent.workflow.json. Import it into n8n, then rebuild the main workflow with
`--agent <this workflow's id>`.

What the agent does, per lead (top N by score, Dead rows skipped):
  1. Intake     the scored lead (name, category, city, website status, score, reason, opener)
  2. Review     calls the inspect_website tool to read the site itself (contact form? WhatsApp button?
                booking? enquiry volume signals) instead of trusting the Maps listing
  3. Route      whatsapp_now | email_now | call_first | nurture | disqualify, with a priority and a reason
  4. Draft      a tightened first message + day-3 and day-7 follow-ups, self-checked with the
                check_draft tool (lib/guardrails.js) before answering
  5. Guardrails a Code node re-runs lib/guardrails.js on every draft; anything that fails, or a low
                confidence answer, is marked needsReview instead of being trusted
Then, for the whole batch: HubSpot company upsert (only with --hubspot-cred, else dry-run payload),
a Slack summary (only with --slack-cred, else dry-run), one AgentReview row per lead in the sheet.

Nothing is ever sent to a lead. Drafts land in the sheet for a person to send.
"""
import argparse
import json
import os
import sys
from pathlib import Path

GEMINI_MODEL = "gemini-3.6-flash"
GUARDRAILS = Path(__file__).with_name("lib").joinpath("guardrails.js").read_text()


def load_env(path=Path(__file__).with_name(".env")):
    if path.exists():
        for line in path.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_env()
ap = argparse.ArgumentParser(description="Build the Lead Engine agent sub-workflow")
ap.add_argument("gemini_cred")
ap.add_argument("--sheets-cred", default="")
ap.add_argument("--hubspot-cred", default="")
ap.add_argument("--slack-cred", default="")
ap.add_argument("--slack-channel", default="#leads")
ap.add_argument("--top", type=int, default=8)
ap.add_argument("--min-score", type=int, default=6)
ap.add_argument("--out-dir", default=".")
ap.add_argument("--sheet-id", default=os.environ.get("LEAD_ENGINE_SHEET_ID", ""))
args = ap.parse_args()
if args.sheets_cred and not args.sheet_id:
    sys.exit("Set LEAD_ENGINE_SHEET_ID in .env (or pass --sheet-id) to write the AgentReview tab")

nodes, connections = [], {}


def node(name, type_, version, params, pos, creds=None, **extra):
    n = {"parameters": params, "name": name, "type": type_, "typeVersion": version, "position": pos}
    if creds:
        n["credentials"] = creds
    n.update(extra)
    nodes.append(n)
    return name


def link(a, b, out=0, kind="main"):
    outs = connections.setdefault(a, {}).setdefault(kind, [])
    while len(outs) <= out:
        outs.append([])
    outs[out].append({"node": b, "type": kind, "index": 0})


GEMINI_CRED = {"googlePalmApi": {"id": args.gemini_cred, "name": "Lead Engine Gemini"}}

# ---------- 1. Intake ----------
node("When called by Lead Engine", "n8n-nodes-base.executeWorkflowTrigger", 1.1,
     {"inputSource": "passthrough"}, [0, 300])

node("Pick Leads to Review", "n8n-nodes-base.code", 2, {"jsCode": r"""
// The main run sends its Leads rows (text values carry a leading ' for Sheets). Clean them,
// drop Dead rows and low scores, keep the top N by score.
const TOP = %d, MIN_SCORE = %d;
const clean = v => typeof v === 'string' ? v.replace(/^'/, '') : v;
const leads = $input.all().map(i => Object.fromEntries(Object.entries(i.json).map(([k, v]) => [k, clean(v)])))
  .filter(l => l.placeId && l.status !== 'Dead' && Number(l.score) >= MIN_SCORE)
  .sort((a, b) => Number(b.score) - Number(a.score))
  .slice(0, TOP)
  .map(l => ({ placeId: l.placeId, name: l.name, category: l.category, city: l.city, phone: l.phone,
    email: l.email, website: l.website, websiteStatus: l.websiteStatus, reviews: l.reviews, rating: l.rating,
    score: Number(l.score), reason: l.reason, opener: l.opener, reachBy: l.reachBy,
    market: String(l.phone).startsWith('+91') ? 'India' : 'abroad', pitch: l.pitch || '' }));
return leads.length ? leads.map(json => ({ json })) : [{ json: { _none: true } }];
""" % (args.top, args.min_score)}, [220, 300])
link("When called by Lead Engine", "Pick Leads to Review")

node("Any to Review?", "n8n-nodes-base.if", 2.2, {"conditions": {
    "options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose"},
    "conditions": [{"id": "r1", "leftValue": "={{ $json._none }}", "rightValue": True,
                    "operator": {"type": "boolean", "operation": "notEquals"}}],
    "combinator": "and"}, "options": {}}, [440, 300])
link("Pick Leads to Review", "Any to Review?")

node("Loop Over Leads", "n8n-nodes-base.splitInBatches", 3, {"batchSize": 1, "options": {}}, [660, 300])
link("Any to Review?", "Loop Over Leads", out=0)

# ---------- 2-4. The agent: review, route, draft ----------
SYSTEM = """You are the lead-review agent for Chaitanya, a website and AI automation developer from Chiplun, India.
He sells (a) websites and (b) a lead-response automation: every enquiry from the website, Google or WhatsApp
gets an instant reply plus automatic follow-ups, so no customer is missed.

For the ONE lead you are given:
1. If it has a website, call inspect_website once with the full https URL and look for: a contact or enquiry
   form, a WhatsApp/chat button, online booking, a visible phone, signs of many enquiries (bookings, admissions,
   appointments, listings). If the tool fails, say so in evidence and continue from the lead data.
2. Decide the route:
   whatsapp_now = Indian or UAE lead worth messaging today; email_now = abroad lead with an email worth emailing today;
   call_first = high-value lead where a call beats a cold message; nurture = decent fit, not now;
   disqualify = chain, franchise, government, big brand, or no real need.
3. Write first_message (improve the given opener if you can), follow_up_day3 and follow_up_day7.
   Rules: first_message keeps "I'm Chaitanya" and names the business; WhatsApp max 40 words, email max 70 words
   ending with a question; follow-ups max 35 words, each adds something new (a specific idea for this business),
   never "just checking in". No prices, no discounts, no links, no guarantees. Never write a phone number or
   email that is not the lead's own. Use only facts from the lead data and the website.
4. Before answering, call check_draft for each of the three drafts and fix anything it blocks.
Answer with the structured output only. confidence is 0-1: how sure you are about the route."""

PROMPT = ("={{ 'Lead to review (JSON):\\n' + JSON.stringify($json) + "
          "'\\n\\nkind for first_message: ' + ($json.reachBy === 'Email' ? 'email' : 'whatsapp') }}")

node("Lead Agent", "@n8n/n8n-nodes-langchain.agent", 2.2, {
    "promptType": "define", "text": PROMPT, "hasOutputParser": True,
    "options": {"systemMessage": SYSTEM, "maxIterations": 8, "returnIntermediateSteps": True}},
    [900, 300], retryOnFail=True, maxTries=2, waitBetweenTries=5000, onError="continueRegularOutput")
link("Loop Over Leads", "Lead Agent", out=1)

node("Gemini Chat Model", "@n8n/n8n-nodes-langchain.lmChatGoogleGemini", 1, {
    "modelName": f"models/{GEMINI_MODEL}", "options": {"temperature": 0.3, "maxOutputTokens": 2048}},
    [780, 540], GEMINI_CRED)
link("Gemini Chat Model", "Lead Agent", kind="ai_languageModel")

node("inspect_website", "@n8n/n8n-nodes-langchain.toolHttpRequest", 1.1, {
    "toolDescription": "Reads a business website and returns its visible text (first 4000 characters). "
                       "Input: url, the full https address of the business's own website.",
    "url": "{url}",
    "sendHeaders": True, "specifyHeaders": "keypair",
    "parametersHeaders": {"values": [{"name": "User-Agent", "valueProvider": "fieldValue",
                                      "value": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"}]},
    "placeholderDefinitions": {"values": [{"name": "url", "description": "Full https URL of the business website", "type": "string"}]},
    "optimizeResponse": True, "responseType": "text", "cssSelector": "body", "onlyContent": True,
    "elementsToOmit": "script, style, svg, noscript, iframe", "truncateResponse": True, "maxLength": 4000},
    [900, 540])
link("inspect_website", "Lead Agent", kind="ai_tool")

node("check_draft", "@n8n/n8n-nodes-langchain.toolCode", 1.1, {
    "name": "check_draft",
    "description": "Checks one outreach draft against the safety rules. Input: a JSON string "
                   '{"kind": "whatsapp"|"email"|"followup", "text": "...", "businessName": "...", "phone": "...", "email": "..."}. '
                   "Returns {pass, issues}. Fix every issue with severity block.",
    "language": "javaScript",
    "jsCode": GUARDRAILS + "\n\nlet input;\ntry { input = typeof query === 'string' ? JSON.parse(query) : query; }\n"
              "catch (e) { return JSON.stringify({ pass: false, issues: [{ check: 'input', severity: 'block', detail: 'Send a JSON string' }] }); }\n"
              "return JSON.stringify(checkDraft(input));"},
    [1020, 540])
link("check_draft", "Lead Agent", kind="ai_tool")

SCHEMA = {
    "type": "object",
    "properties": {
        "route": {"type": "string", "enum": ["whatsapp_now", "email_now", "call_first", "nurture", "disqualify"]},
        "priority": {"type": "string", "enum": ["high", "medium", "low"]},
        "confidence": {"type": "number"},
        "route_reason": {"type": "string"},
        "evidence": {"type": "array", "items": {"type": "string"}},
        "first_message": {"type": "string"},
        "follow_up_day3": {"type": "string"},
        "follow_up_day7": {"type": "string"},
        "crm_note": {"type": "string"},
    },
    "required": ["route", "priority", "confidence", "route_reason", "evidence", "first_message",
                 "follow_up_day3", "follow_up_day7", "crm_note"],
}
node("Structured Output", "@n8n/n8n-nodes-langchain.outputParserStructured", 1.2, {
    "schemaType": "manual", "inputSchema": json.dumps(SCHEMA, indent=2)}, [1140, 540])
link("Structured Output", "Lead Agent", kind="ai_outputParser")

# ---------- 5. Guardrails (deterministic, after the agent) ----------
node("Guardrails", "n8n-nodes-base.code", 2, {"mode": "runOnceForEachItem", "jsCode": GUARDRAILS + r"""

// The agent's answer is never trusted as-is: every draft is re-checked here with the same rules,
// and a failed check, a low-confidence answer or an agent error sends the lead to a person.
const lead = $('Loop Over Leads').item.json;
const out = $json.output || {};
const agentError = $json.error ? String($json.error.message || $json.error) : '';
const firstKind = lead.reachBy === 'Email' ? 'email' : 'whatsapp';
const ctx = { businessName: lead.name, phone: lead.phone, email: lead.email };
const checks = { first_message: checkDraft({ kind: firstKind, text: out.first_message || lead.opener, ...ctx }) };
// If the agent failed there are no follow-ups to check; the code-built opener still is.
if (!agentError) {
  checks.follow_up_day3 = checkDraft({ kind: 'followup', text: out.follow_up_day3, ...ctx });
  checks.follow_up_day7 = checkDraft({ kind: 'followup', text: out.follow_up_day7, ...ctx });
}
const ROUTES = ['whatsapp_now', 'email_now', 'call_first', 'nurture', 'disqualify'];
let route = ROUTES.includes(out.route) ? out.route : 'review_by_hand';
// A route must match a channel we actually have.
if (route === 'email_now' && !lead.email) route = 'review_by_hand';
const confidence = Number(out.confidence) || 0;
const failed = Object.entries(checks).filter(([, c]) => !c.pass).map(([k]) => k);
// What the agent actually did: each tool call with a short look at what came back.
const trace = ($json.intermediateSteps || []).map(s => ({ tool: s.action?.tool || '', input: JSON.stringify(s.action?.toolInput ?? '').slice(0, 160),
  observation: String(s.observation ?? '').slice(0, 240) }));
const needsReview = Boolean(agentError) || failed.length > 0 || confidence < 0.6 || route === 'review_by_hand';
return { json: {
  ...lead, route, priority: out.priority || 'low', confidence, routeReason: out.route_reason || '',
  evidence: out.evidence || [], firstMessage: out.first_message || lead.opener,
  followUp3: out.follow_up_day3 || '', followUp7: out.follow_up_day7 || '', crmNote: out.crm_note || '',
  guardrails: checks, failedChecks: failed, needsReview, trace,
  reviewNote: agentError ? 'Agent failed: ' + agentError.slice(0, 160)
    : failed.length ? 'Draft failed: ' + failed.join(', ') : confidence < 0.6 ? 'Low confidence'
    : route === 'review_by_hand' ? 'No route the agent could back up with a channel' : '',
} };
"""}, [1140, 300])
link("Lead Agent", "Guardrails")
link("Guardrails", "Loop Over Leads")

# ---------- 6. Hand-off: CRM, Slack, sheet ----------
HUBSPOT_LIVE = bool(args.hubspot_cred)
SLACK_LIVE = bool(args.slack_cred)
node("Build Hand-off", "n8n-nodes-base.code", 2, {"jsCode": r"""
// One HubSpot batch upsert (keyed on the unique company property lead_engine_place_id),
// one Slack summary, one AgentReview row per lead.
const HUBSPOT_LIVE = %s, SLACK_LIVE = %s;
const leads = $input.all().map(i => i.json);
const today = $now.setZone('Asia/Kolkata').toFormat('yyyy-MM-dd');
const hubspot = { inputs: leads.filter(l => l.route !== 'disqualify').map(l => ({
  idProperty: 'lead_engine_place_id', id: l.placeId,
  properties: { name: l.name, phone: l.phone, website: l.website, city: l.city,
    lead_engine_place_id: l.placeId, lead_engine_score: l.score, lead_engine_route: l.route,
    lead_engine_priority: l.priority, lead_engine_note: (l.crmNote || l.routeReason).slice(0, 500) } })) };
const now = leads.filter(l => !l.needsReview && ['whatsapp_now', 'email_now', 'call_first'].includes(l.route));
const slack = { text: `Lead Engine reviewed ${leads.length} leads: ${now.length} ready today, `
  + `${leads.filter(l => l.needsReview).length} need a look.\n`
  + now.slice(0, 5).map((l, i) => `${i + 1}. *${l.name}* (${l.city}) ${l.route.replace('_', ' ')}, score ${l.score}: ${l.routeReason}`).join('\n') };
const rows = leads.map(l => ({
  placeId: "'" + l.placeId, name: "'" + l.name, score: l.score, route: l.route, priority: l.priority,
  confidence: l.confidence, routeReason: "'" + l.routeReason, evidence: "'" + l.evidence.join(' | '),
  firstMessage: "'" + l.firstMessage, followUp3: "'" + l.followUp3, followUp7: "'" + l.followUp7,
  guardrails: l.failedChecks.length ? 'FAIL: ' + l.failedChecks.join(', ') : 'pass',
  needsReview: l.needsReview ? 'yes' : 'no', reviewNote: "'" + l.reviewNote,
  toolCalls: (l.trace || []).map(t => t.tool).join(', '),
  crm: l.route === 'disqualify' ? 'skipped' : HUBSPOT_LIVE ? 'upserted' : 'dry-run', reviewedOn: today }));
return [{ json: { hubspot, slack, rows, reviewed: leads.length, needsReview: leads.filter(l => l.needsReview).length,
  routes: leads.reduce((a, l) => (a[l.route] = (a[l.route] || 0) + 1, a), {}),
  handoff: { hubspot: HUBSPOT_LIVE ? 'live' : 'dry-run', slack: SLACK_LIVE ? 'live' : 'dry-run' } } }];
""" % (str(HUBSPOT_LIVE).lower(), str(SLACK_LIVE).lower())}, [900, 80])
link("Loop Over Leads", "Build Hand-off", out=0)
prev = "Build Hand-off"
x = 900

if HUBSPOT_LIVE:
    x += 220
    node("HubSpot Upsert", "n8n-nodes-base.httpRequest", 4.2, {
        "method": "POST", "url": "https://api.hubapi.com/crm/v3/objects/companies/batch/upsert",
        "authentication": "predefinedCredentialType", "nodeCredentialType": "hubspotAppToken",
        "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.hubspot) }}",
        "options": {"timeout": 30000}},
        [x, 80], {"hubspotAppToken": {"id": args.hubspot_cred, "name": "HubSpot (Lead Engine)"}},
        retryOnFail=True, maxTries=3, waitBetweenTries=5000, onError="continueRegularOutput")
    link(prev, "HubSpot Upsert"); prev = "HubSpot Upsert"

if SLACK_LIVE:
    x += 220
    node("Slack Summary", "n8n-nodes-base.slack", 2.3, {
        "resource": "message", "operation": "post", "select": "channel",
        "channelId": {"__rl": True, "mode": "name", "value": args.slack_channel},
        "text": "={{ $('Build Hand-off').first().json.slack.text }}", "otherOptions": {}},
        [x, 80], {"slackApi": {"id": args.slack_cred, "name": "Slack (Lead Engine)"}},
        retryOnFail=True, maxTries=2, onError="continueRegularOutput")
    link(prev, "Slack Summary"); prev = "Slack Summary"

if args.sheets_cred:
    x += 220
    node("Split Review Rows", "n8n-nodes-base.code", 2, {"jsCode":
         "return $('Build Hand-off').first().json.rows.map(json => ({ json }));"}, [x, 80])
    link(prev, "Split Review Rows"); prev = "Split Review Rows"
    x += 220
    COLS = ["placeId", "name", "score", "route", "priority", "confidence", "routeReason", "evidence",
            "firstMessage", "followUp3", "followUp7", "guardrails", "needsReview", "reviewNote", "toolCalls", "crm", "reviewedOn"]
    node("Write AgentReview", "n8n-nodes-base.googleSheets", 4.5, {
        "authentication": "serviceAccount", "operation": "append",
        "documentId": {"__rl": True, "mode": "id", "value": args.sheet_id},
        "sheetName": {"__rl": True, "mode": "name", "value": "AgentReview"},
        "columns": {"mappingMode": "defineBelow", "value": {c: "={{ $json.%s }}" % c for c in COLS},
                    "matchingColumns": [], "schema": [
                        {"id": c, "displayName": c, "required": False, "defaultMatch": False, "display": True,
                         "type": "string", "canBeUsedToMatch": True} for c in COLS],
                    "attemptToConvertTypes": False, "convertFieldsToString": False},
        "options": {"cellFormat": "USER_ENTERED"}},
        [x, 80], {"googleApi": {"id": args.sheets_cred, "name": "Lead Engine Service Account"}},
        onError="continueRegularOutput", executeOnce=False)
    link(prev, "Write AgentReview"); prev = "Write AgentReview"

x += 220
node("Summary", "n8n-nodes-base.code", 2, {"jsCode": r"""
// Returned to the main run (RunLog columns agentReviewed / agentNeedsReview).
const h = $('Build Hand-off').first().json;
return [{ json: { reviewed: h.reviewed, needsReview: h.needsReview, routes: h.routes, handoff: h.handoff } }];
"""}, [x, 80], executeOnce=True)
link(prev, "Summary")

node("Nothing to Review", "n8n-nodes-base.code", 2, {"jsCode":
     "return [{ json: { reviewed: 0, needsReview: 0, routes: {}, handoff: {} } }];"}, [660, 520])
link("Any to Review?", "Nothing to Review", out=1)

wf = {"name": "Lead Engine – Agent", "nodes": nodes, "connections": connections,
      "settings": {"executionOrder": "v1", "timezone": "Asia/Kolkata", "callerPolicy": "workflowsFromSameOwner"}}
out = Path(args.out_dir)
out.mkdir(parents=True, exist_ok=True)
json.dump(wf, open(out / "lead-engine-agent.workflow.json", "w"), indent=2, ensure_ascii=False)
print(f"wrote {len(nodes)} nodes (hubspot {'live' if HUBSPOT_LIVE else 'dry-run'}, slack {'live' if SLACK_LIVE else 'dry-run'})")
