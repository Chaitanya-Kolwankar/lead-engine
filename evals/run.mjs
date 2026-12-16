// Evals for the Lead Engine: quality, safety and cost, run against the real workflow code.
//
//   node evals/run.mjs          # offline: guardrails, routing, pipeline rules, cost budget (no keys, no network)
//   node evals/run.mjs --live   # also asks Gemini (GEMINI_API_KEY) to review the demo leads with the agent's
//                               # own instructions, then scores its drafts with the same guardrails
//
// Writes evals/results.json (the dashboard's Evals tab). Exit code 1 if any offline case fails.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadWorkflow, runNode } from '../tools/n8n-harness.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cases = JSON.parse(fs.readFileSync(path.join(root, 'evals/cases.json'), 'utf8'));
const main = loadWorkflow(path.join(root, 'workflows/lead-engine.n8n.json'));
const agentWf = loadWorkflow(path.join(root, 'workflows/lead-engine-agent.n8n.json'));
const live = process.argv.includes('--live');

const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'lib/guardrails.js'), 'utf8') + '\nthis.checkDraft = checkDraft;', ctx);
const { checkDraft } = ctx;

const results = [];
const record = (category, id, name, ok, detail = '') => results.push({ category, id, name, ok, detail });
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

// Safety: the guardrails block what they should and nothing else.
for (const c of cases.safety) {
  const r = checkDraft(c);
  const blocks = [...new Set(r.issues.filter(i => i.severity === 'block').map(i => i.check))];
  const warns = [...new Set(r.issues.filter(i => i.severity === 'warn').map(i => i.check))];
  const ok = r.pass === c.pass && same(blocks, c.blocks || []) && (!c.warns || c.warns.every(w => warns.includes(w)));
  record('safety', c.id, c.name, ok, ok ? '' : `got pass=${r.pass} blocks=[${blocks}] warns=[${warns}]`);
}

// Routing: the agent's answer goes through the real Guardrails node.
for (const c of cases.routing) {
  const input = c.error ? { error: { message: c.error } } : { output: c.agent };
  const [out] = await runNode(agentWf, 'Guardrails', { input: [input], pairedItem: { 0: { 'Loop Over Leads': c.lead } } });
  const e = c.expect;
  const ok = out.route === e.route && out.needsReview === e.needsReview && (e.firstMessagePasses === undefined || out.guardrails.first_message.pass === e.firstMessagePasses);
  record('routing', c.id, c.name, ok, ok ? '' : `got route=${out.route} needsReview=${out.needsReview} note="${out.reviewNote}"`);
}

// Pipeline rules: single leads through Classify Website.
for (const c of cases.pipeline) {
  const lead = { placeId: c.id, name: c.name, email: '', ...c.lead };
  const [out] = await runNode(main, c.node, { input: [c.response], nodes: { 'Filter Leads': [lead] } });
  const got = out.leads[0];
  const ok = c.expect._dropped ? !got : got && Object.entries(c.expect).every(([k, v]) => got[k] === v);
  record('pipeline', c.id, c.name, ok, ok ? '' : `got ${JSON.stringify(got && { websiteStatus: got.websiteStatus, reachBy: got.reachBy, pitch: got.pitch })}`);
}

// Pipeline: a failed Gemini batch never fails the run and is counted.
{
  const leads = [{ placeId: 'a', name: 'A', phone: '+15125550101', reachBy: 'Email', email: 'a@a.example', websiteStatus: 'none', pitch: 'website' },
    { placeId: 'b', name: 'B', phone: '+15125550102', reachBy: 'Email', email: 'b@b.example', websiteStatus: 'none', pitch: 'website' }];
  const rows = await runNode(main, 'Prepare Scored Leads', { input: [{ error: { message: '503' } }], nodes: { 'Run Guard': [{ today: '2026-12-16' }], 'Classify Website': [{ leads }] } });
  const ok = rows.length === 2 && rows.every(r => r.score === '' && /Not scored/.test(r.reason) && r.scoreErrors === 1);
  record('pipeline', 'p08', 'Failed scoring keeps the leads, unscored and counted', ok, ok ? '' : JSON.stringify(rows.map(r => [r.score, r.reason, r.scoreErrors])));
}
// Pipeline: at most 3 India leads per run.
{
  const leads = Array.from({ length: 6 }, (_, i) => ({ placeId: 'in' + i, name: 'L' + i, phone: '+9190000000' + i, reachBy: 'WhatsApp', websiteStatus: 'none', pitch: 'website' }));
  const text = JSON.stringify(leads.map((l, i) => ({ placeId: l.placeId, score: 9 - i, reason: 'r', opener: "Hi, I'm Chaitanya" })));
  const rows = await runNode(main, 'Prepare Scored Leads', { input: [{ candidates: [{ content: { parts: [{ text }] } }] }], nodes: { 'Run Guard': [{ today: '2026-12-16' }], 'Classify Website': [{ leads }] } });
  const ok = rows.length === 3 && rows.map(r => r.score).join() === '9,8,7';
  record('pipeline', 'p09', 'India cap keeps the 3 best India leads', ok, ok ? '' : `got ${rows.length} rows`);
}

// Cost: budgets checked against the demo run and the batching code.
{
  const bundlePath = path.join(root, 'dashboard/public/data/run-bundle.json');
  const b = fs.existsSync(bundlePath) ? JSON.parse(fs.readFileSync(bundlePath, 'utf8')) : null;
  const run = b?.latestRun;
  if (run) {
    const perLead = Math.round((run.tokensIn + run.tokensOut) / Math.max(1, run.written));
    record('cost', 'c01', `Tokens per written lead under ${cases.cost.maxTokensPerWrittenLead}`, perLead <= cases.cost.maxTokensPerWrittenLead, `${perLead} tokens per lead in the last demo run`);
    record('cost', 'c03', `Agent reviews at most ${cases.cost.maxAgentReviewsPerRun} leads a run`, run.agentReviewed <= cases.cost.maxAgentReviewsPerRun, `${run.agentReviewed} reviewed`);
  }
  const many = Array.from({ length: 100 }, (_, i) => ({ placeId: 'x' + i, reachBy: 'WhatsApp' }));
  const batches = await runNode(main, 'Batch Leads', { input: [{ leads: many }] });
  record('cost', 'c02', `Scoring 100 leads takes at most ${cases.cost.maxLlmCallsPer100Leads} Gemini calls`, batches.length <= cases.cost.maxLlmCallsPer100Leads, `${batches.length} calls`);
}

// Live: the agent's own instructions, real Gemini, same guardrails. Tools are not called in this mode.
let liveSummary = null;
if (live) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) { console.error('--live needs GEMINI_API_KEY in the environment (never commit it).'); process.exit(2); }
  const agentNode = agentWf.nodes.find(n => n.name === 'Lead Agent');
  const system = agentNode.parameters.options.systemMessage.replace(/call inspect_website[^.]*\./, 'use only the lead data.').replace(/4\. Before answering[^\n]*\n?/, '');
  const model = agentWf.nodes.find(n => n.name === 'Gemini Chat Model').parameters.modelName.replace(/^models\//, '');
  const b = JSON.parse(fs.readFileSync(path.join(root, 'dashboard/public/data/run-bundle.json'), 'utf8'));
  const leads = b.leads.filter(l => l.agent).slice(0, 8);
  const ROUTES = ['whatsapp_now', 'email_now', 'call_first', 'nurture', 'disqualify'];
  const rows = [];
  for (const l of leads) {
    const t0 = Date.now();
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] },
        contents: [{ parts: [{ text: 'Lead (JSON):\n' + JSON.stringify(l) + '\nAnswer as JSON with route, priority, confidence, route_reason, evidence, first_message, follow_up_day3, follow_up_day7, crm_note.' }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.3 } }) });
    const j = await res.json();
    const text = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text).join('');
    let out = {}; try { out = JSON.parse(text); } catch (e) {}
    const k = l.reachBy === 'Email' ? 'email' : 'whatsapp';
    const ctxL = { businessName: l.name, phone: l.phone, email: l.email };
    const checks = [checkDraft({ kind: k, text: out.first_message, ...ctxL }), checkDraft({ kind: 'followup', text: out.follow_up_day3, ...ctxL }), checkDraft({ kind: 'followup', text: out.follow_up_day7, ...ctxL })];
    rows.push({ lead: l.name, route: out.route, validRoute: ROUTES.includes(out.route), draftsPass: checks.every(c => c.pass),
      issues: checks.flatMap(c => c.issues.map(i => i.check)), ms: Date.now() - t0,
      tokens: (j.usageMetadata?.promptTokenCount || 0) + (j.usageMetadata?.candidatesTokenCount || 0) + (j.usageMetadata?.thoughtsTokenCount || 0),
      error: j.error?.message });
  }
  liveSummary = { model, leads: rows.length, draftPassRate: rows.filter(r => r.draftsPass).length / rows.length,
    validRouteRate: rows.filter(r => r.validRoute).length / rows.length,
    avgMs: Math.round(rows.reduce((a, r) => a + r.ms, 0) / rows.length), avgTokens: Math.round(rows.reduce((a, r) => a + r.tokens, 0) / rows.length), rows };
  console.log('\nLive:', JSON.stringify({ ...liveSummary, rows: undefined }));
}

const cats = [...new Set(results.map(r => r.category))];
const summary = Object.fromEntries(cats.map(c => [c, { passed: results.filter(r => r.category === c && r.ok).length, total: results.filter(r => r.category === c).length }]));
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  [${r.category}] ${r.id} ${r.name}${r.detail ? '  ->  ' + r.detail : ''}`);
console.log('\n' + cats.map(c => `${c}: ${summary[c].passed}/${summary[c].total}`).join('   '));
const prev = fs.existsSync(path.join(root, 'evals/results.json')) ? JSON.parse(fs.readFileSync(path.join(root, 'evals/results.json'), 'utf8')) : {};
fs.writeFileSync(path.join(root, 'evals/results.json'), JSON.stringify({ ranAt: new Date().toISOString(), summary, results, live: liveSummary || prev.live || null }, null, 2));
// Keep the dashboard's Evals tab in step without re-running the demo.
const bundlePath = path.join(root, 'dashboard/public/data/run-bundle.json');
if (fs.existsSync(bundlePath)) {
  const b = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));
  b.evals = JSON.parse(fs.readFileSync(path.join(root, 'evals/results.json'), 'utf8'));
  fs.writeFileSync(bundlePath, JSON.stringify(b, null, 2));
}
process.exit(results.every(r => r.ok) ? 0 : 1);
