// Workflow standards + secrets audit. Run before importing or sharing a workflow, and in CI.
//
//   node tools/audit.mjs                     # audits workflows/*.n8n.json and every git-tracked file
//   node tools/audit.mjs my.workflow.json    # audits the files you name
//   node tools/audit.mjs --json              # machine-readable (the dashboard's Health tab reads this)
//
// Exit code 1 when any check fails (warnings don't fail).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const asJson = args.includes('--json');
const files = args.filter(a => !a.startsWith('--'));
const targets = files.length ? files : fs.readdirSync(path.join(root, 'workflows')).filter(f => f.endsWith('.n8n.json')).map(f => path.join(root, 'workflows', f));

// Patterns for things that must never sit in a workflow or a committed file.
const SECRET_PATTERNS = [
  ['Google API key', /AIza[0-9A-Za-z_\-]{35}/],
  ['OpenAI-style key', /\bsk-[A-Za-z0-9_\-]{20,}/],
  ['Anthropic key', /\bsk-ant-[A-Za-z0-9_\-]{20,}/],
  ['Slack token', /\bxox[abpr]-[A-Za-z0-9-]{10,}/],
  ['HubSpot private app token', /\bpat-(na|eu)\d-[0-9a-f-]{20,}/i],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ['Private key', /-----BEGIN (RSA |EC )?PRIVATE KEY-----/],
  ['Bearer token in text', /Bearer\s+[A-Za-z0-9._\-]{24,}/],
  ['Key in a URL', /[?&](key|api_key|apikey|token|access_token)=[A-Za-z0-9._\-]{16,}/i],
];
// Node types that would send to a lead on their own. Lead Engine drafts; Chaitanya sends by hand.
const AUTO_SEND_TYPES = /\.(gmail|emailSend|microsoftOutlook|whatsApp|twilio|sendGrid|mailgun|mailchimp|telegram)$/i;

const results = [];
const add = (file, check, status, detail = '') => results.push({ file: path.relative(root, file) || file, check, status, detail });

function secretsIn(text) {
  return SECRET_PATTERNS.filter(([, re]) => re.test(text)).map(([n]) => n);
}

for (const file of targets) {
  const text = fs.readFileSync(file, 'utf8');
  let wf;
  try { wf = JSON.parse(text); } catch (e) { add(file, 'valid JSON', 'fail', e.message); continue; }
  const nodes = wf.nodes || [];
  const isSub = nodes.some(n => n.type === 'n8n-nodes-base.executeWorkflowTrigger');
  const isErrorWf = nodes.some(n => n.type === 'n8n-nodes-base.errorTrigger');

  const found = secretsIn(text);
  add(file, 'no secrets in the workflow', found.length ? 'fail' : 'pass', found.join(', '));

  const credsOk = nodes.every(n => Object.values(n.credentials || {}).every(c => c && c.id && Object.keys(c).every(k => ['id', 'name'].includes(k))));
  add(file, 'credentials referenced by id only', credsOk ? 'pass' : 'fail');

  if (!isSub && !isErrorWf) add(file, 'error workflow set', wf.settings?.errorWorkflow ? 'pass' : 'fail', wf.settings?.errorWorkflow ? '' : 'settings.errorWorkflow is empty');
  if (isSub) add(file, 'sub-workflow callable only by the same owner', wf.settings?.callerPolicy === 'workflowsFromSameOwner' ? 'pass' : 'warn', wf.settings?.callerPolicy || 'callerPolicy not set');

  const http = nodes.filter(n => /httpRequest$|toolHttpRequest$/.test(n.type));
  const noTimeout = http.filter(n => n.type.endsWith('.httpRequest') && !n.parameters?.options?.timeout).map(n => n.name);
  add(file, 'every HTTP call has a timeout', noTimeout.length ? 'warn' : 'pass', noTimeout.join(', '));

  const external = http.filter(n => /^=?https?:\/\/(?!gmaps:)/.test(String(n.parameters?.url || '')));
  const fragile = external.filter(n => !n.retryOnFail && !n.onError).map(n => n.name);
  add(file, 'outside calls retry or fail soft', fragile.length ? 'warn' : 'pass', fragile.join(', '));

  const autoSend = nodes.filter(n => AUTO_SEND_TYPES.test(n.type)).map(n => n.name);
  add(file, 'nothing sends to leads automatically', autoSend.length ? 'fail' : 'pass', autoSend.join(', '));

  const adLib = http.filter(n => /facebook\.com\/ads|graph\.facebook\.com/i.test(String(n.parameters?.url || ''))).map(n => n.name);
  add(file, 'no Meta Ad Library scraping', adLib.length ? 'fail' : 'pass', adLib.join(', '));

  const hosts = [...new Set([
    ...http.map(n => String(n.parameters?.url || '').replace(/^=/, '').match(/^https?:\/\/([^/{]+)/)?.[1]),
    ...nodes.map(n => /lmChatGoogleGemini$/.test(n.type) ? 'Gemini API' : /googleSheets$/.test(n.type) ? 'Google Sheets'
      : /\.slack$/.test(n.type) ? 'Slack' : /toolHttpRequest$/.test(n.type) ? "the lead's own website" : null),
  ].filter(Boolean))];
  add(file, 'outside hosts (data-flow inventory)', 'info', hosts.join(', ') || 'none');

  const unnamed = nodes.filter(n => /^(Code|HTTP Request|Edit Fields|If)\d*$/.test(n.name)).map(n => n.name);
  add(file, 'nodes have descriptive names', unnamed.length ? 'warn' : 'pass', unnamed.join(', '));
}

// Repo-wide secrets scan (tracked files only; secrets/ and .env stay ignored).
if (!files.length) {
  let tracked = [];
  try { tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root }).toString().split('\n').filter(Boolean); } catch (e) {}
  const hits = [];
  for (const f of tracked) {
    if (/node_modules|package-lock|\.(png|jpg|svg|ico|woff2?)$/.test(f)) continue;
    const p = path.join(root, f);
    if (!fs.existsSync(p) || fs.statSync(p).size > 2_000_000) continue;
    const s = secretsIn(fs.readFileSync(p, 'utf8'));
    if (s.length) hits.push(`${f}: ${s.join(', ')}`);
  }
  add('repo', 'no secrets in tracked files', hits.length ? 'fail' : 'pass', hits.join('; '));
  const ignore = fs.existsSync(path.join(root, '.gitignore')) ? fs.readFileSync(path.join(root, '.gitignore'), 'utf8') : '';
  const missing = ['secrets/', '.env'].filter(x => !ignore.split('\n').some(l => l.trim() === x));
  add('repo', '.gitignore covers secrets/ and .env', missing.length ? 'fail' : 'pass', missing.join(', '));
}

const failed = results.filter(r => r.status === 'fail');
if (asJson) {
  console.log(JSON.stringify({ ranAt: new Date().toISOString(), passed: results.filter(r => r.status === 'pass').length, warnings: results.filter(r => r.status === 'warn').length, failed: failed.length, results }, null, 2));
} else {
  const icon = { pass: 'PASS', fail: 'FAIL', warn: 'WARN', info: 'INFO' };
  for (const r of results) console.log(`${icon[r.status].padEnd(5)} ${r.file.padEnd(34)} ${r.check}${r.detail ? '  ->  ' + r.detail : ''}`);
  console.log(`\n${failed.length ? failed.length + ' check(s) failed' : 'All checks passed'} (${results.filter(r => r.status === 'warn').length} warning(s))`);
}
process.exit(failed.length ? 1 : 0);
