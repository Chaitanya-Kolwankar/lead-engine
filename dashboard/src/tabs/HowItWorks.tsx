import * as React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bot, ChevronLeft, ChevronRight, Database, Filter, Globe, ListChecks, MapPin, MousePointerClick, Pause, Play, Send, ShieldCheck, Sparkles, Timer } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { Bundle } from '@/lib/data';
import { cn } from '@/lib/utils';

type Step = {
  id: string; icon: React.ElementType; title: string; short: string; what: string; rule: string; fails: string;
  nodes: string[]; tag: 'trigger' | 'code' | 'ai' | 'data' | 'you'; count: (d: Bundle) => number | null; unit: string; show: (d: Bundle) => React.ReactNode;
};
const n = (d: Bundle, id: string) => d.pipeline.find(p => p.id === id)?.count ?? null;
const TAG = {
  trigger: { label: 'Trigger', cls: 'text-sky-300 border-sky-400/30 bg-sky-400/10' },
  code: { label: 'Plain code, no AI', cls: 'text-emerald-300 border-emerald-400/30 bg-emerald-400/10' },
  ai: { label: 'AI step', cls: 'text-violet-300 border-violet-400/30 bg-violet-400/10' },
  data: { label: 'Writes data', cls: 'text-amber-300 border-amber-400/30 bg-amber-400/10' },
  you: { label: 'You', cls: 'text-rose-300 border-rose-400/30 bg-rose-400/10' },
};
const Mono = ({ children }: { children: React.ReactNode }) => <pre className="overflow-auto whitespace-pre-wrap rounded-xl border bg-black/40 p-4 font-mono text-[11px] leading-relaxed text-sky-100/80">{children}</pre>;

const STEPS: Step[] = [
  { id: 'trigger', icon: MousePointerClick, title: 'One click starts the day', short: 'Start', tag: 'trigger',
    what: 'Clicking the Lead Engine icon starts Docker, n8n and the Maps scraper, then calls the workflow\'s webhook. No schedule: the PC is not always on.',
    rule: 'The webhook runs once a day. If Settings!B1 already holds today\'s date, it stops quietly. The manual trigger in n8n always runs.',
    fails: 'If n8n is not up yet, the launcher waits and retries; nothing is half-written.',
    nodes: ['Webhook', 'Manual Trigger', 'Read Settings', 'Run Guard'], count: () => 1, unit: 'run',
    show: d => <Mono>{`POST /webhook/lead-engine\nlastRunDate: 2026-12-15  →  today: ${d.meta.runDate}\n→ continue`}</Mono> },
  { id: 'pick', icon: ListChecks, title: 'Pick today\'s searches', short: 'Pick', tag: 'code',
    what: 'Reads the Queries tab and picks the searches that waited longest, so every market gets its turn.',
    rule: 'At least one local search (Chiplun, Ratnagiri and nearby), the rest abroad, oldest first. Blank lastRun goes first.',
    fails: 'Blank rows are skipped. A short list is back-filled from the other group.',
    nodes: ['Read Queries', 'Pick Queries'], count: d => n(d, 'pick'), unit: 'searches',
    show: () => <Mono>{`resorts in Ganpatipule        lastRun: (never)\ndental clinics in Dubai       lastRun: (never)\nphysiotherapy in Manchester   lastRun: (never)\ncoaching classes in Ratnagiri lastRun: 12-09`}</Mono> },
  { id: 'scrape', icon: MapPin, title: 'Scrape Google Maps', short: 'Scrape', tag: 'code',
    what: 'Each search becomes a job on the self-hosted Google Maps scraper (Docker). n8n polls every 30 seconds and downloads the CSV.',
    rule: 'First 20 results per search. Phones normalised to +country format; emails come from the business\'s own site.',
    fails: 'A job that fails or takes over 15 minutes is skipped and logged; the other searches carry on.',
    nodes: ['Create Scrape Job', 'Wait 30s', 'Get Job Status', 'Check Job', 'Download CSV', 'Parse CSV'], count: d => n(d, 'scrape'), unit: 'businesses',
    show: d => <Mono>{d.leads.slice(0, 4).map(l => `${l.name.padEnd(30).slice(0, 30)} ${String(l.reviews).padStart(4)} reviews  ${l.phone}`).join('\n')}</Mono> },
  { id: 'filter', icon: Filter, title: 'Dedupe and filter', short: 'Filter', tag: 'code',
    what: 'Drops anyone already in the sheet or seen twice today, then keeps businesses with real traction.',
    rule: '30+ Google reviews AND a phone number. Done before any website call or AI, so nothing is wasted on weak leads.',
    fails: 'Nothing to fail: pure code on the scraped rows.',
    nodes: ['Read Leads from Sheet', 'Aggregate Existing Leads', 'Filter Leads'], count: d => n(d, 'filter'), unit: 'businesses',
    show: () => <Mono>{`✕ Blue Lagoon Homestay   already in the sheet\n✕ Coconut Grove Villas   22 reviews\n✕ Al Noor Dental         no phone\n✓ Konkan Tide Beach Resort  412 reviews, phone`}</Mono> },
  { id: 'website', icon: Globe, title: 'Check every website', short: 'Websites', tag: 'code',
    what: 'Opens each listed site over https and grades it. This decides the pitch: a new website, or the enquiry automation.',
    rule: 'none · down · weak (bad certificate, not mobile-friendly, copyright before 2023) · ok. Good sites are dropped unless the business fits the automation (clinics, schools, trades, real estate).',
    fails: 'A site that blocks bots (401/403/429) counts as working. Timeouts count as down. 10 s limit per site.',
    nodes: ['Website Check', 'Classify Website'], count: d => n(d, 'classify'), unit: 'worth a pitch',
    show: () => <Mono>{`konkantide.example     200, no viewport, © 2019  → weak → pitch: website\npearlbright.example    certificate has expired   → weak → pitch: website\nmarinasmile.example    200, booking form         → ok   → pitch: automation`}</Mono> },
  { id: 'score', icon: Sparkles, title: 'Gemini scores and writes an opener', short: 'Score', tag: 'ai',
    what: 'One Gemini call scores every lead 1 to 10 with a one-line reason and a first message written for the right channel.',
    rule: 'Batches of 40, so 100 leads cost 3 calls. No prices, no links, never invents contact details. The portfolio link and opt-out line are added by code.',
    fails: 'Retries 3 times. If a batch still fails, its leads are written unscored with "review by hand" and the RunLog counts it. The run never stops.',
    nodes: ['Batch Leads', 'Score and Rank Leads', 'Prepare Scored Leads'], count: d => n(d, 'score'), unit: 'scored',
    show: d => { const l = d.leads.find(x => x.score !== '') ; return <Mono>{JSON.stringify({ placeId: l?.placeId, score: l?.score, reason: l?.reason, opener: l?.opener?.split(' My work')[0] }, null, 2)}</Mono>; } },
  { id: 'write', icon: Database, title: 'Write to the Google Sheet', short: 'Sheet', tag: 'data',
    what: 'Appends the leads, best first, with one-tap Call, WhatsApp, Email and Check-ads links built as sheet formulas.',
    rule: 'At most 3 India leads a day (the rest come back later). Text is written safely so phone numbers and openers are never read as formulas.',
    fails: 'The error workflow catches a Sheets failure, pushes it to your phone and logs it to the Errors tab.',
    nodes: ['Update Sheet with Leads', 'Update Queries lastRun', 'Update Settings lastRunDate'], count: d => n(d, 'write'), unit: 'new rows',
    show: () => <Mono>{`score  name                       reachBy   Call  WhatsApp  Email\n  9    Konkan Tide Beach Resort   WhatsApp   ☎      💬\n  9    Northern Quarter Physio    Email      ☎             ✉`}</Mono> },
  { id: 'agent', icon: Bot, title: 'The review agent', short: 'Agent', tag: 'ai',
    what: 'For the top 8 leads (score 6+), an n8n AI Agent reads the website, picks a route, writes the first message and two follow-ups, and checks its own drafts.',
    rule: 'Routes: WhatsApp today, email today, call first, nurture, disqualify. Tools: inspect_website and check_draft. Answers in a fixed schema with evidence and a confidence.',
    fails: 'Retries twice per lead. A failed lead keeps the code-built opener and goes to "needs a look". The agent can never fail the daily run.',
    nodes: ['Run Lead Agent', 'Pick Leads to Review', 'Loop Over Leads', 'Lead Agent', 'Gemini Chat Model', 'inspect_website', 'check_draft', 'Structured Output'],
    count: d => n(d, 'agent'), unit: 'reviewed',
    show: d => { const l = d.leads.find(x => x.agent && x.agent.trace.length > 1); return <Mono>{(l?.agent?.trace || []).map(t => `→ ${t.tool}(${t.input.slice(0, 40)})\n   ${t.observation.slice(0, 70)}`).join('\n') + `\n= route: ${l?.agent?.route}, confidence ${l?.agent?.confidence}`}</Mono>; } },
  { id: 'guard', icon: ShieldCheck, title: 'Guardrails, then hand-off', short: 'Guardrails', tag: 'code',
    what: 'Plain code re-checks everything the agent said, then hands the result to HubSpot and Slack (both off until you connect them) and the AgentReview tab.',
    rule: 'Blocks prices, links, unknown numbers or emails, guarantees, missing intro, over-length. Unknown route, email without an email, or confidence under 60% → needs a look.',
    fails: 'HubSpot and Slack retry and fail soft; a CRM outage never loses the review rows.',
    nodes: ['Guardrails', 'Build Hand-off', 'HubSpot Upsert', 'Slack Summary', 'Write AgentReview'], count: d => n(d, 'ready'), unit: 'ready to send',
    show: d => { const bad = d.leads.find(x => x.agent && x.agent.failedChecks.length); return <Mono>{bad ? `${bad.name}\nfirst_message: BLOCKED (${bad.agent!.guardrails.first_message?.issues.map(i => i.check).join(', ')})\n→ ${bad.agent!.reviewNote}` : 'All drafts passed.'}</Mono>; } },
  { id: 'log', icon: Timer, title: 'Log, measure, notify', short: 'Log', tag: 'data',
    what: 'Writes one RunLog row (counts, tokens, failures, minutes saved) and pushes a summary to your phone.',
    rule: 'Time saved = 1 min per listing checked + 4 min per lead researched and written. Errors anywhere go to the error workflow: phone push + Errors tab.',
    fails: 'Logging and the phone push fail soft: a notification outage never fails a finished run.',
    nodes: ['Build Run Log', 'Append Run Log', 'Build Message', 'Notify Phone', 'Lead Engine – Error'], count: () => 1, unit: 'RunLog row',
    show: d => <Mono>{`ntfy → "${d.phoneMessage}"\nRunLog → scraped ${d.latestRun.scraped}, written ${d.latestRun.written}, tokens ${d.latestRun.tokensIn + d.latestRun.tokensOut}, saved ${d.latestRun.timeSavedMin} min`}</Mono> },
  { id: 'you', icon: Send, title: 'You send, by hand', short: 'You send', tag: 'you',
    what: 'Open the sheet or this dashboard, copy the draft, tap WhatsApp or Email. Nothing is ever sent automatically.',
    rule: '15 to 20 cold WhatsApp messages a day at most. Follow-ups on day 3 and day 7, already drafted.',
    fails: 'You are the last guardrail.',
    nodes: ['Leads tab (Sheet)', 'This dashboard'], count: d => n(d, 'ready'), unit: 'to send today',
    show: d => { const l = d.leads.find(x => x.agent && !x.agent.needsReview && x.reachBy === 'WhatsApp'); return (
      <div className="mx-auto max-w-xs rounded-3xl border bg-[#0b141a] p-3">
        <div className="mb-2 text-center text-[10px] text-white/40">WhatsApp · {l?.name}</div>
        <div className="ml-auto w-[88%] rounded-xl rounded-tr-sm bg-[#005c4b] px-3 py-2 text-[12px] leading-relaxed text-white/90">{l?.agent?.firstMessage}<div className="mt-1 text-right text-[9px] text-white/50">you send this ✓✓</div></div>
      </div>); } },
];

function Dots({ total, kept, tone }: { total: number; kept: number; tone: string }) {
  const N = Math.min(total, 96), K = Math.round(total ? (kept / total) * N : 0);
  return (
    <div className="flex flex-wrap gap-1.5">
      {Array.from({ length: N }).map((_, i) => (
        <motion.span key={i} layout initial={false} animate={{ opacity: i < K ? 1 : 0.15, scale: i < K ? 1 : 0.7 }} transition={{ delay: i * 0.008, duration: 0.35 }}
          className={cn('size-2.5 rounded-full', i < K ? tone : 'bg-white/30')} />
      ))}
    </div>
  );
}

export default function HowItWorks({ d }: { d: Bundle }) {
  const [i, setI] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const s = STEPS[i];
  React.useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => (i < STEPS.length - 1 ? setI(i + 1) : setPlaying(false)), 6500);
    return () => clearTimeout(t);
  }, [playing, i]);
  React.useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') setI(x => Math.min(STEPS.length - 1, x + 1)); if (e.key === 'ArrowLeft') setI(x => Math.max(0, x - 1)); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  const scraped = n(d, 'scrape') || 0;
  const count = s.count(d);
  const tone = s.tag === 'ai' ? 'bg-violet-400' : s.tag === 'you' ? 'bg-rose-300' : s.tag === 'data' ? 'bg-amber-300' : s.tag === 'trigger' ? 'bg-sky-300' : 'bg-emerald-400';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">How the <span className="text-gradient">Lead Engine</span> works</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">One click in the morning turns Google Maps into a short list of businesses worth contacting, with the reason, the pitch and the drafts. AI is used in two places only, and plain code checks both.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => setI(Math.max(0, i - 1))} aria-label="Previous step"><ChevronLeft /></Button>
          <Button onClick={() => { if (i === STEPS.length - 1) setI(0); setPlaying(p => !p); }}>{playing ? <Pause /> : <Play />}{playing ? 'Pause' : 'Play walkthrough'}</Button>
          <Button variant="outline" size="icon" onClick={() => setI(Math.min(STEPS.length - 1, i + 1))} aria-label="Next step"><ChevronRight /></Button>
        </div>
      </div>

      {/* The flow strip */}
      <Card className="overflow-x-auto p-5">
        <div className="relative flex min-w-[880px] items-start justify-between">
          <div className="absolute left-5 right-5 top-5 h-px bg-white/10" />
          <motion.div className="absolute left-5 top-5 h-px bg-gradient-to-r from-sky-400 via-violet-400 to-rose-300"
            animate={{ width: `calc(${(i / (STEPS.length - 1)) * 100}% - ${(i / (STEPS.length - 1)) * 40}px)` }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }} />
          {STEPS.map((st, k) => {
            const active = k === i, done = k < i;
            return (
              <button key={st.id} onClick={() => { setI(k); setPlaying(false); }} className="group relative z-10 flex w-20 flex-col items-center gap-2 cursor-pointer">
                <span className={cn('relative grid size-10 place-items-center rounded-xl border transition-all',
                  active ? 'border-sky-300/60 bg-sky-400/15 text-sky-100 shadow-[0_0_24px_-4px] shadow-sky-400/60' : done ? 'border-white/15 bg-white/[0.06] text-foreground' : 'bg-card text-muted-foreground group-hover:text-foreground')}>
                  <st.icon className="size-4.5" />
                  {active && <motion.span layoutId="ring" className="absolute -inset-1 rounded-[14px] border border-sky-300/40" />}
                </span>
                <span className={cn('text-center text-[11px] leading-tight', active ? 'text-foreground' : 'text-muted-foreground')}>{st.short}</span>
                {(st.tag === 'ai') && <span className="absolute -top-2 right-3 rounded-full bg-violet-500 px-1.5 text-[9px] font-bold text-white">AI</span>}
              </button>
            );
          })}
        </div>
      </Card>

      <AnimatePresence mode="wait">
        <motion.div key={s.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35 }}
          className="grid gap-6 lg:grid-cols-5">
          <Card className="relative overflow-hidden p-6 lg:col-span-3">
            <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-gradient-to-br from-sky-400/15 to-violet-400/10 blur-3xl" />
            <div className="flex items-center gap-3">
              <span className="text-xs tabular-nums text-muted-foreground">Step {i + 1} of {STEPS.length}</span>
              <span className={cn('rounded-full border px-2 py-0.5 text-[11px]', TAG[s.tag].cls)}>{TAG[s.tag].label}</span>
            </div>
            <h3 className="mt-3 text-2xl font-semibold tracking-tight">{s.title}</h3>
            <p className="mt-3 text-[15px] leading-relaxed text-foreground/85">{s.what}</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border bg-white/[0.02] p-4"><div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">The rule</div><p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.rule}</p></div>
              <div className="rounded-xl border bg-white/[0.02] p-4"><div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">If it fails</div><p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.fails}</p></div>
            </div>
            <div className="mt-5">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">n8n nodes</div>
              <div className="flex flex-wrap gap-1.5">{s.nodes.map(x => <Badge key={x} className="font-mono">{x}</Badge>)}</div>
            </div>
          </Card>

          <div className="space-y-6 lg:col-span-2">
            <Card className="p-6">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-muted-foreground">In the latest run</span>
                <span className="text-3xl font-semibold tabular-nums">{count ?? '–'} <span className="text-sm font-normal text-muted-foreground">{s.unit}</span></span>
              </div>
              {['scrape', 'filter', 'website', 'score', 'write', 'agent', 'guard'].includes(s.id) && (
                <div className="mt-4"><Dots total={scraped} kept={count || 0} tone={tone} />
                  <div className="mt-2 text-[11px] text-muted-foreground">Each dot is one scraped business; lit dots are still in at this step.</div></div>
              )}
            </Card>
            <Card className="p-4">{s.show(d)}</Card>
          </div>
        </motion.div>
      </AnimatePresence>

      <Card className="p-6">
        <div className="grid gap-6 md:grid-cols-3">
          {[
            ['Where AI is used', 'Scoring and openers (one Gemini call per 40 leads) and the review agent (top 8 a day). Everything else is plain, testable code.'],
            ['What AI never does', 'Send anything, invent a phone number or email, quote a price, or have the final say. Guardrails and you sit after every AI step.'],
            ['How it is kept honest', 'An audit checks every workflow for secrets, timeouts and auto-send nodes. Evals run the real node code against safety, routing and cost cases.'],
          ].map(([t, b]) => (
            <div key={t}><div className="text-sm font-semibold">{t}</div><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{b}</p></div>
          ))}
        </div>
      </Card>
    </div>
  );
}
