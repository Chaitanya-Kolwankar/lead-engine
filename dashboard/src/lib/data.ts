// Shape of dashboard/public/data/*-bundle.json, written by demo/simulate.mjs (demo) or tools/export-sheet.mjs (your Sheet).
export type Check = { pass: boolean; issues: { check: string; severity: 'block' | 'warn'; detail: string }[] };
export type AgentReview = {
  route: string; priority: string; confidence: number; routeReason: string; evidence: string[];
  firstMessage: string; followUp3: string; followUp7: string; crmNote: string;
  guardrails: Record<string, Check>; failedChecks: string[]; needsReview: boolean; reviewNote: string;
  trace: { tool: string; input: string; observation: string }[];
};
export type Lead = {
  placeId: string; name: string; category: string; city: string; phone: string; website: string; websiteStatus: string;
  email: string; reviews: number; rating: number; score: number | ''; reason: string; opener: string; status: string;
  addedOn: string; mapsLink: string; reachBy: string; pitch: string; market: string; agent: AgentReview | null;
};
export type Run = {
  runId: string; date: string; trigger: string; queries: number; failedQueries: number; scraped: number; filtered: number;
  kept: number; scored: number; written: number; india: number; scoreErrors: number; llmCalls: number; tokensIn: number;
  tokensOut: number; agentReviewed: number; agentNeedsReview: number; agentError: string; topLead: string; durationSec: number; timeSavedMin: number;
};
export type AuditResult = { file: string; check: string; status: 'pass' | 'fail' | 'warn' | 'info'; detail: string };
export type EvalResult = { category: string; id: string; name: string; ok: boolean; detail: string };
export type Bundle = {
  meta: { mode: 'demo' | 'live'; generatedAt: string; runDate: string; note: string };
  pipeline: { id: string; label: string; count: number; detail: string }[];
  latestRun: Run; runs: Run[]; leads: Lead[];
  agent: { reviewed: number; needsReview: number; routes: Record<string, number>; slackPreview: string; hubspotPreview: unknown[] };
  errors: { time: string; workflow: string; executionId: string; node: string; message: string }[];
  phoneMessage: string;
  audit: { ranAt: string; passed: number; warnings: number; failed: number; results: AuditResult[] } | null;
  evals: { ranAt: string; summary: Record<string, { passed: number; total: number }>; results: EvalResult[];
    live: null | { model: string; leads: number; draftPassRate: number; validRouteRate: number; avgMs: number; avgTokens: number;
      rows: { lead: string; route: string; validRoute: boolean; draftsPass: boolean; issues: string[]; ms: number; tokens: number }[] } } | null;
  workflows: { name: string; nodes: number; types: string[] }[];
};

export async function loadBundle(): Promise<Bundle> {
  // Your real data (git-ignored) wins over the committed demo.
  for (const f of ['live-bundle.json', 'run-bundle.json']) {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}data/${f}`, { cache: 'no-store' });
      if (r.ok && (r.headers.get('content-type') || '').includes('json')) return (await r.json()) as Bundle;
    } catch { /* try the next one */ }
  }
  throw new Error('No data. Run `npm run demo` (or `node tools/export-sheet.mjs`) in the repo root first.');
}

export const ROUTES: Record<string, { label: string; tone: 'green' | 'sky' | 'violet' | 'amber' | 'red' | 'neutral'; hex: string }> = {
  whatsapp_now: { label: 'WhatsApp today', tone: 'green', hex: '#34d399' },
  email_now: { label: 'Email today', tone: 'sky', hex: '#38bdf8' },
  call_first: { label: 'Call first', tone: 'violet', hex: '#a78bfa' },
  nurture: { label: 'Nurture', tone: 'neutral', hex: '#94a3b8' },
  disqualify: { label: 'Disqualify', tone: 'red', hex: '#fb7185' },
  review_by_hand: { label: 'Review by hand', tone: 'amber', hex: '#fbbf24' },
};

export const WEBSITE: Record<string, { label: string; tone: 'green' | 'amber' | 'red' | 'neutral' }> = {
  none: { label: 'No website', tone: 'red' },
  down: { label: 'Site down', tone: 'red' },
  weak: { label: 'Weak site', tone: 'amber' },
  ok: { label: 'Good site', tone: 'green' },
};
