// Builds the three committed example workflows in workflows/ with placeholder credential ids,
// so the audit, evals and demo always run against the code the builders produce today.
// Your real, importable files still come from build_workflow.py / build_agent_workflow.py with your ids
// (those land as lead-engine*.workflow.json, which git ignores).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lead-engine-'));
const py = (args) => execFileSync('python3', args, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();

console.log(py(['build_workflow.py', 'REPLACE_SHEETS_CRED', 'REPLACE_GEMINI_CRED', 'your-ntfy-topic', 'REPLACE_ERROR_WF', '15',
  '--runlog', '--agent', 'REPLACE_AGENT_WF', '--sheet-id', 'YOUR_SHEET_ID', '--out-dir', tmp]));
console.log(py(['build_agent_workflow.py', 'REPLACE_GEMINI_CRED', '--sheets-cred', 'REPLACE_SHEETS_CRED',
  '--hubspot-cred', 'REPLACE_HUBSPOT_CRED', '--slack-cred', 'REPLACE_SLACK_CRED', '--sheet-id', 'YOUR_SHEET_ID', '--out-dir', tmp]));

fs.mkdirSync(path.join(root, 'workflows'), { recursive: true });
for (const [from, to] of [['lead-engine.workflow.json', 'lead-engine.n8n.json'],
  ['lead-engine-error.workflow.json', 'lead-engine-error.n8n.json'],
  ['lead-engine-agent.workflow.json', 'lead-engine-agent.n8n.json']]) {
  fs.copyFileSync(path.join(tmp, from), path.join(root, 'workflows', to));
  console.log('workflows/' + to);
}
fs.rmSync(tmp, { recursive: true, force: true });
