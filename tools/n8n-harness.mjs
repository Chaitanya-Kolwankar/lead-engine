// Runs the real Code-node JavaScript from an n8n workflow JSON outside n8n.
// Evals and the demo simulator use it, so they test the same code n8n runs, not a copy.
//
//   const wf = loadWorkflow('workflows/lead-engine.n8n.json');
//   const out = await runNode(wf, 'Filter Leads', { input: [...], nodes: { 'Loop Over Queries': [...] } });
//
// Only what the Lead Engine's Code nodes use is mocked: $input, $json, $(name), $now, $execution.
import fs from 'node:fs';
import vm from 'node:vm';
import { DateTime } from 'luxon';

export function loadWorkflow(path) {
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

export function codeOf(wf, name) {
  const n = wf.nodes.find(x => x.name === name);
  if (!n) throw new Error(`No node "${name}" in ${wf.name}`);
  const code = n.parameters.jsCode ?? n.parameters.code?.jsCode ?? n.parameters.jsCode;
  if (typeof code !== 'string') throw new Error(`Node "${name}" has no Code-node JavaScript`);
  return { code, mode: n.parameters.mode || 'runOnceForAllItems' };
}

const asItems = arr => (arr || []).map(x => (x && x.json !== undefined ? x : { json: x }));

function accessor(items, executed = true) {
  return {
    all: () => items,
    first: () => items[0],
    last: () => items[items.length - 1],
    item: items[0],
    isExecuted: executed,
  };
}

/**
 * @param wf       workflow JSON
 * @param name     Code node name
 * @param opts.input  items (or plain objects) that reach this node
 * @param opts.nodes  { 'Other Node': items } for $('Other Node')
 * @param opts.pairedItem  for runOnceForEachItem: per-input-item overrides, e.g. { 'Loop Over Leads': item }
 * @param opts.now    ISO time for $now (default: real now)
 * @returns array of plain json objects
 */
export async function runNode(wf, name, opts = {}) {
  const { code, mode } = codeOf(wf, name);
  return runCode(code, { ...opts, mode });
}

export async function runCode(code, { input = [], nodes = {}, now, mode = 'runOnceForAllItems', pairedItem = {}, executionId = 'sim-1' } = {}) {
  const inItems = asItems(input);
  const nodeItems = Object.fromEntries(Object.entries(nodes).map(([k, v]) => [k, asItems(v)]));
  const $now = now ? DateTime.fromISO(now) : DateTime.now();
  const run = async (scopeInput, $json, paired) => {
    const $ = n => {
      if (paired && paired[n]) { const it = asItems([paired[n]]); return { ...accessor(it), item: it[0] }; }
      if (!(n in nodeItems)) return accessor([], false);
      return accessor(nodeItems[n]);
    };
    const sandbox = { $input: accessor(scopeInput), $json, $, $now, $today: $now.startOf('day'), $execution: { id: executionId },
      DateTime, console, JSON, Math, Date, Number, String, Array, Object, Set, Map, RegExp, Boolean, Error, encodeURIComponent };
    vm.createContext(sandbox);
    const wrapped = `(async () => {\n${code}\n})()`;
    return await vm.runInContext(wrapped, sandbox, { timeout: 5000 });
  };
  const norm = r => (r == null ? [] : (Array.isArray(r) ? r : [r]).map(x => (x && x.json !== undefined ? x.json : x)));
  if (mode === 'runOnceForEachItem') {
    const out = [];
    for (let i = 0; i < inItems.length; i++) {
      const it = inItems[i];
      const scoped = { ...accessor([it]), item: it };
      out.push(...norm(await run([it], it.json, pairedItem[i] || {}, scoped)));
    }
    return out;
  }
  return norm(await run(inItems, inItems[0]?.json ?? {}, null));
}
