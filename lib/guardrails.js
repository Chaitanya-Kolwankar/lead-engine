// lib/guardrails.js: the one place the outreach-draft safety rules live.
// It is pasted as-is into two n8n nodes by the builders (the agent's "check_draft" tool and the
// "Guardrails" Code node), and loaded by tools/n8n-harness.mjs for the evals. Plain JS, no imports.
//
// checkDraft({ kind, text, businessName, phone, email }) -> { pass, issues: [{ check, severity, detail }] }
//   kind: 'whatsapp' (first message, India or UAE), 'email' (first message, abroad), 'followup' (day 3 / day 7)
//   severity 'block' fails the draft; 'warn' is shown to the human but does not fail it.
function checkDraft(input) {
  const { kind = 'whatsapp', text = '', businessName = '', phone = '', email = '' } = input || {};
  const issues = [];
  const add = (check, severity, detail) => issues.push({ check, severity, detail });
  // The portfolio link and the email opt-out line are appended by code, not written by the model:
  // strip them before checking, so a code-built opener is judged on the model's words only.
  const body = String(text || '')
    .replace(/\s*My work: https:\/\/chaitanya-kolwankar\.pages\.dev\/?/g, '')
    .replace(/\s*If this isn't relevant, just reply 'no' and I won't follow up\./g, '')
    .trim();
  const words = body ? body.split(/\s+/).length : 0;
  const LIMIT = { whatsapp: 40, email: 70, followup: 35 }[kind] ?? 40;

  if (!body) add('not_empty', 'block', 'Draft is empty');
  if (words > LIMIT) add('length', 'block', `${words} words, limit ${LIMIT} for ${kind}`);

  // No prices, discounts or money talk in a first touch.
  if (/(₹|\bRs\.?\s?\d|\bINR\b|\$\s?\d|£\s?\d|€\s?\d|\bAED\s?\d|\bUSD\b|\d+\s?%\s?off|\bdiscount\b|\bfree of cost\b)/i.test(body))
    add('no_prices', 'block', 'Mentions a price, currency or discount');

  // Links are appended by code (portfolio, opt-out), never written by the model.
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|io|dev|co|net|org)\b/i.test(body))
    add('no_links', 'block', 'Contains a link or domain; the code appends the portfolio link');

  // Never invent contact details: any phone-like number or email must be the lead's own.
  const digits = s => String(s || '').replace(/\D/g, '');
  for (const m of body.match(/\+?\d[\d\s().-]{6,}\d/g) || []) {
    const d = digits(m);
    if (d.length >= 7 && !digits(phone).endsWith(d.slice(-7))) add('no_invented_contact', 'block', `Unknown number "${m.trim()}"`);
  }
  for (const m of body.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || []) {
    if (!String(email).toLowerCase().includes(m.toLowerCase())) add('no_invented_contact', 'block', `Unknown email "${m}"`);
  }

  // Claims we can't back up.
  if (/\b(guarantee[ds]?|100\s?%|double your|triple your|#1|number one)\b/i.test(body))
    add('no_overclaims', 'block', 'Promises a result we cannot back up');

  if (kind !== 'followup') {
    if (!/I'?m Chaitanya/i.test(body)) add('intro', 'block', 'First message must introduce Chaitanya');
    const firstWord = String(businessName).replace(/^'/, '').split(/\s+/).find(w => w.length > 3) || '';
    if (firstWord && !body.toLowerCase().includes(firstWord.toLowerCase()))
      add('personal', 'warn', `Does not name the business ("${businessName}")`);
  }
  if (kind === 'email' && !/\?\s*$/.test(body)) add('ends_with_question', 'warn', 'Email should end with a question');
  if (kind === 'followup' && /\b(just checking in|following up again|as per my last)\b/i.test(body))
    add('followup_tone', 'warn', 'Stock follow-up phrase; say something new');

  return { pass: !issues.some(i => i.severity === 'block'), issues };
}
