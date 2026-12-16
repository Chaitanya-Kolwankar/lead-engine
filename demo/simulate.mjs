// Demo run: pushes made-up fixtures (demo/fixtures) through the REAL Code-node JavaScript of the committed
// workflows, step by step, with recorded scraper, website, Gemini and agent responses standing in for the network.
// Writes dashboard/public/data/run-bundle.json, which the dashboard reads.
//
//   node demo/simulate.mjs            # demo bundle (badge says "Demo data")
//
// For your real numbers instead, use tools/export-sheet.mjs (reads your Sheet's tabs into the same bundle).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadWorkflow, runNode } from '../tools/n8n-harness.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const fx = f => path.join(root, 'demo/fixtures', f);
const read = f => JSON.parse(fs.readFileSync(fx(f), 'utf8'));
const main = loadWorkflow(path.join(root, 'workflows/lead-engine.n8n.json'));
const agentWf = loadWorkflow(path.join(root, 'workflows/lead-engine-agent.n8n.json'));
const NOW = '2026-12-16T03:30:00+05:30';
const today = '2026-12-16';
const run = (wf, name, opts = {}) => runNode(wf, name, { now: NOW, executionId: '1013', ...opts });

const queries = read('queries.json');
const websites = read('websites.json');
const scores = read('scores.json');
const agentRec = read('agent.json');
const steps = [];
const step = (id, label, count, detail) => steps.push({ id, label, count, detail });

// 1. Pick today's queries.
const picked = await run(main, 'Pick Queries', { input: queries.map(({ query, lastRun }) => ({ query, lastRun })) });
step('pick', 'Queries picked', picked.length, 'Oldest first, at least one local query');

// 2. Scrape each query (recorded gosom CSV), parse it, skip the ones that failed.
const loop = [];
for (const q of picked) {
  const f = queries.find(x => x.query === q.query);
  if (f.failed) {
    loop.push(...await run(main, 'Skip Query', { input: [{ query: q.query, status: 'failed', state: 'failed' }] }));
    continue;
  }
  const csv = fs.readFileSync(fx(f.csv), 'utf8');
  loop.push(...await run(main, 'Parse CSV', { input: [{ csv }], nodes: { 'Job Info': [{ query: q.query }] } }));
}
const scraped = loop.filter(l => !l._skip);
step('scrape', 'Businesses scraped', scraped.length, `${loop.filter(l => l._skip).length} query failed and was skipped`);

// 3. Dedupe against the sheet + filter (30+ reviews and a phone).
const filtered = (await run(main, 'Filter Leads', { input: [{ leads: read('existing-leads.json') }], nodes: { 'Loop Over Queries': loop } })).filter(l => !l._empty);
step('filter', 'Passed the filter', filtered.length, '30+ reviews, has a phone, not already in the sheet');

// 4. Website check (recorded responses) + classify.
const responses = filtered.map(l => websites[(l.website || '').replace(/\/$/, '')] || {});
const classified = (await run(main, 'Classify Website', { input: responses, nodes: { 'Filter Leads': filtered } }))[0];
step('classify', 'Worth a pitch', classified.leads.length, 'Website missing, down or weak, or a business that fits the automation');

// 5. Score with Gemini (recorded answers, in the API's response shape).
const batches = await run(main, 'Batch Leads', { input: [classified] });
const gemini = batches.map(b => {
  const arr = b.leads.filter(l => scores[l.placeId]).map(l => ({ placeId: l.placeId, ...scores[l.placeId] }));
  return { candidates: [{ content: { parts: [{ text: JSON.stringify(arr) }] } }],
    usageMetadata: { promptTokenCount: 900 + b.leads.length * 190, candidatesTokenCount: arr.length * 72, thoughtsTokenCount: 0 } };
});
const rows = await run(main, 'Prepare Scored Leads', { input: gemini, nodes: { 'Run Guard': [{ today }], 'Classify Website': [classified] } });
const written = rows.filter(r => r.status !== 'Dead');
step('score', 'Scored by Gemini', rows.filter(r => r.score !== '').length, `${batches.length} Gemini call, score 1-10, reason and opener`);
step('write', 'Written to the sheet', written.length, 'At most 3 India leads a run, best first');

// 6. Agent: pick top leads, (recorded) agent answer per lead, then the real Guardrails node.
const toReview = await run(agentWf, 'Pick Leads to Review', { input: rows });
const reviewed = [];
for (const lead of toReview.filter(l => !l._none)) {
  const rec = agentRec[lead.placeId];
  const agentOut = rec
    ? { output: rec, intermediateSteps: (rec.trace || []).map(t => ({ action: { tool: t.tool, toolInput: t.input }, observation: t.observation })) }
    : { error: { message: 'No recorded agent answer for this lead' } };
  reviewed.push(...await runNode(agentWf, 'Guardrails', { input: [agentOut], pairedItem: { 0: { 'Loop Over Leads': lead } }, mode: 'runOnceForEachItem', now: NOW }));
}
const handoff = (await run(agentWf, 'Build Hand-off', { input: reviewed }))[0];
step('agent', 'Reviewed by the agent', reviewed.length, 'Top 8 with score 6+: inspect site, route, draft, check drafts');
step('ready', 'Ready to send today', reviewed.filter(l => !l.needsReview && ['whatsapp_now', 'email_now', 'call_first'].includes(l.route)).length, 'Passed guardrails, confident route');
step('review', 'Need a look', reviewed.filter(l => l.needsReview).length, 'Failed a guardrail, low confidence or no usable channel');

// 7. RunLog row + phone message, from the real nodes.
const summary = { reviewed: handoff.reviewed, needsReview: handoff.needsReview, routes: handoff.routes, handoff: { hubspot: 'dry-run', slack: 'dry-run' } };
const runRow = (await run(main, 'Build Run Log', { nodes: {
  'Run Guard': [{ today, fromWebhook: true, startedAt: Date.now() - 742_000 }],
  'Pick Queries': picked, 'Loop Over Queries': loop, 'Filter Leads': filtered, 'Classify Website': [classified],
  'Prepare Scored Leads': rows, 'Score and Rank Leads': gemini, 'Run Lead Agent': [summary] } }))[0];
runRow.durationSec = 742;
const message = (await run(main, 'Build Message', { nodes: { 'Prepare Scored Leads': rows } }))[0].message;

// 8. Bundle for the dashboard.
const clean = o => Object.fromEntries(Object.entries(o).filter(([k]) => !['Call', 'WhatsApp', 'CheckAds', 'Email', 'scoreErrors'].includes(k))
  .map(([k, v]) => [k, typeof v === 'string' ? v.replace(/^'/, '') : v]));
const byId = new Map(reviewed.map(r => [r.placeId, r]));
const leads = rows.map(clean).map(l => {
  const r = byId.get(l.placeId);
  return { ...l, agent: r ? { route: r.route, priority: r.priority, confidence: r.confidence, routeReason: r.routeReason, evidence: r.evidence,
    firstMessage: r.firstMessage, followUp3: r.followUp3, followUp7: r.followUp7, crmNote: r.crmNote, guardrails: r.guardrails,
    failedChecks: r.failedChecks, needsReview: r.needsReview, reviewNote: r.reviewNote, trace: r.trace } : null };
});
let audit = null, evals = null;
try { audit = JSON.parse(execFileSync('node', [path.join(root, 'tools/audit.mjs'), '--json'], { cwd: root }).toString()); } catch (e) { audit = e.stdout ? JSON.parse(e.stdout.toString()) : null; }
const evalFile = path.join(root, 'evals/results.json');
if (fs.existsSync(evalFile)) evals = JSON.parse(fs.readFileSync(evalFile, 'utf8'));
const nodesOf = wf => ({ name: wf.name, nodes: wf.nodes.length, types: [...new Set(wf.nodes.map(n => n.type.split('.').pop()))] });

const bundle = {
  meta: { mode: 'demo', generatedAt: new Date().toISOString(), runDate: today, note: 'Made-up businesses run through the real workflow code with recorded responses.' },
  pipeline: steps,
  latestRun: runRow,
  runs: [...read('runlog-history.json'), { ...runRow, topLead: runRow.topLead }],
  leads,
  agent: { reviewed: handoff.reviewed, needsReview: handoff.needsReview, routes: handoff.routes, slackPreview: handoff.slack.text, hubspotPreview: handoff.hubspot.inputs.slice(0, 3) },
  errors: read('errors.json'),
  phoneMessage: message,
  audit, evals,
  workflows: [nodesOf(main), nodesOf(agentWf), nodesOf(loadWorkflow(path.join(root, 'workflows/lead-engine-error.n8n.json')))],
};
const out = path.join(root, 'dashboard/public/data/run-bundle.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(bundle, null, 2));
console.log(steps.map(s => `${s.label.padEnd(24)} ${s.count}`).join('\n'));
console.log(`\nPhone: ${message}\nWrote ${path.relative(root, out)}`);
