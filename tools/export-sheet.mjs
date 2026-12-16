// Reads YOUR Sheet (tabs Leads, RunLog, AgentReview, Errors) into dashboard/public/data/live-bundle.json,
// so the dashboard shows real runs instead of the demo. That file is git-ignored: real leads never get committed.
//
//   LEAD_ENGINE_SHEET_ID=... node tools/export-sheet.mjs      # or put LEAD_ENGINE_SHEET_ID in .env
//
// Auth: the same service account n8n uses, from secrets/sa.json (read-only scope). No other keys needed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
}
const SHEET = process.env.LEAD_ENGINE_SHEET_ID;
if (!SHEET) { console.error('Set LEAD_ENGINE_SHEET_ID (in .env or the environment).'); process.exit(2); }
const saPath = path.join(root, 'secrets/sa.json');
if (!fs.existsSync(saPath)) { console.error('Missing secrets/sa.json (the service account key from USER_GUIDE step 2).'); process.exit(2); }
const sa = JSON.parse(fs.readFileSync(saPath, 'utf8'));

const b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
  aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 600 });
const jwt = unsigned + '.' + crypto.sign('RSA-SHA256', Buffer.from(unsigned), sa.private_key).toString('base64url');
const tok = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) })).json();
if (!tok.access_token) { console.error('Google sign-in failed:', tok.error_description || tok.error); process.exit(1); }

async function tab(name) {
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET}/values/${encodeURIComponent(name)}?valueRenderOption=UNFORMATTED_VALUE`,
    { headers: { authorization: 'Bearer ' + tok.access_token } });
  if (!r.ok) { console.warn(`Tab ${name}: ${r.status} (skipped; create it if you use that feature)`); return []; }
  const [head = [], ...rows] = (await r.json()).values || [];
  return rows.map(row => Object.fromEntries(head.map((h, i) => [h, row[i] ?? ''])));
}
const num = v => (v === '' || v == null ? v : Number(v));
const [leadsRaw, runsRaw, reviews, errors] = await Promise.all(['Leads', 'RunLog', 'AgentReview', 'Errors'].map(tab));
const runs = runsRaw.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, ['runId', 'date', 'trigger', 'agentError', 'topLead'].includes(k) ? String(v) : num(v)])));
const latest = runs[runs.length - 1] || {};
const revById = new Map(reviews.map(r => [String(r.placeId), r]));
const leads = leadsRaw.slice(-60).reverse().map(l => {
  const r = revById.get(String(l.placeId));
  return { ...l, score: num(l.score), reviews: num(l.reviews), rating: num(l.rating), agent: r ? {
    route: r.route, priority: r.priority, confidence: num(r.confidence), routeReason: r.routeReason, evidence: String(r.evidence || '').split(' | ').filter(Boolean),
    firstMessage: r.firstMessage, followUp3: r.followUp3, followUp7: r.followUp7, crmNote: '', guardrails: {}, failedChecks: String(r.guardrails).startsWith('FAIL') ? String(r.guardrails).slice(6).split(', ') : [],
    needsReview: r.needsReview === 'yes', reviewNote: r.reviewNote, trace: String(r.toolCalls || '').split(', ').filter(Boolean).map(tool => ({ tool, input: '', observation: '' })) } : null };
});
const pipeline = [
  ['pick', 'Queries picked', latest.queries], ['scrape', 'Businesses scraped', latest.scraped], ['filter', 'Passed the filter', latest.filtered],
  ['classify', 'Worth a pitch', latest.kept], ['score', 'Scored by Gemini', latest.scored], ['write', 'Written to the sheet', latest.written],
  ['agent', 'Reviewed by the agent', latest.agentReviewed], ['review', 'Need a look', latest.agentNeedsReview],
].map(([id, label, count]) => ({ id, label, count: count ?? 0, detail: '' }));
const routes = reviews.reduce((a, r) => (a[r.route] = (a[r.route] || 0) + 1, a), {});
let audit = null; try { audit = JSON.parse(execFileSync('node', [path.join(root, 'tools/audit.mjs'), '--json'], { cwd: root }).toString()); } catch (e) {}
const evalsFile = path.join(root, 'evals/results.json');
const bundle = { meta: { mode: 'live', generatedAt: new Date().toISOString(), runDate: latest.date || '', note: 'Read from your Google Sheet.' },
  pipeline, latestRun: latest, runs: runs.slice(-30), leads, agent: { reviewed: reviews.length, needsReview: reviews.filter(r => r.needsReview === 'yes').length, routes, slackPreview: '', hubspotPreview: [] },
  errors: errors.slice(-20).reverse(), phoneMessage: '', audit, evals: fs.existsSync(evalsFile) ? JSON.parse(fs.readFileSync(evalsFile, 'utf8')) : null, workflows: [] };
const out = path.join(root, 'dashboard/public/data/live-bundle.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(bundle, null, 2));
console.log(`Wrote ${path.relative(root, out)}: ${leads.length} leads, ${runs.length} runs, ${reviews.length} agent reviews, ${errors.length} errors.`);
