import * as React from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, ExternalLink, Globe, Mail, MapPin, MessageCircle, Search, ShieldAlert, Star, Wrench, XCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { CopyButton, RouteBadge, ScorePill, SiteBadge } from '@/components/bits';
import type { Bundle, Check, Lead } from '@/lib/data';
import { cn } from '@/lib/utils';

const FILTERS = [
  { id: 'all', label: 'All' }, { id: 'ready', label: 'Ready to send' }, { id: 'review', label: 'Needs a look' },
  { id: 'india', label: 'India' }, { id: 'abroad', label: 'Abroad' }, { id: 'dead', label: 'Skipped' },
];

export default function Leads({ d }: { d: Bundle }) {
  const [q, setQ] = React.useState('');
  const [f, setF] = React.useState('all');
  const [open, setOpen] = React.useState<Lead | null>(null);
  const rows = d.leads.filter(l => {
    const a = l.agent;
    const okF = f === 'all' || (f === 'ready' && a && !a.needsReview && a.route !== 'disqualify' && a.route !== 'nurture')
      || (f === 'review' && a?.needsReview) || (f === 'india' && l.market === 'India') || (f === 'abroad' && l.market === 'abroad' && l.status !== 'Dead') || (f === 'dead' && l.status === 'Dead');
    return okF && `${l.name} ${l.city} ${l.category}`.toLowerCase().includes(q.toLowerCase());
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, city or category"
            className="h-9 w-72 rounded-lg border bg-card/60 pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring/50" />
        </div>
        <div className="flex flex-wrap gap-1">
          {FILTERS.map(x => (
            <button key={x.id} onClick={() => setF(x.id)}
              className={cn('rounded-full border px-3 py-1 text-xs transition-colors cursor-pointer', f === x.id ? 'border-sky-400/40 bg-sky-400/10 text-sky-200' : 'text-muted-foreground hover:text-foreground')}>{x.label}</button>
          ))}
        </div>
        <span className="ml-auto text-xs text-muted-foreground">{rows.length} of {d.leads.length}</span>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                {['Score', 'Business', 'Website', 'Reach by', 'Agent route', 'Drafts'].map(h => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((l, i) => (
                <motion.tr key={l.placeId} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.02 }}
                  onClick={() => setOpen(l)} className="cursor-pointer border-b border-white/[0.04] transition-colors hover:bg-white/[0.03]">
                  <td className="px-4 py-3"><ScorePill score={l.score} /></td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{l.name}</div>
                    <div className="text-xs text-muted-foreground">{l.category} · {l.city} · <Star className="inline size-3 -translate-y-px text-amber-300" /> {l.rating} ({l.reviews})</div>
                  </td>
                  <td className="px-4 py-3"><SiteBadge status={l.websiteStatus} /></td>
                  <td className="px-4 py-3">{l.status === 'Dead' ? <Badge tone="red">Skipped</Badge> : <Badge>{l.reachBy}</Badge>}</td>
                  <td className="px-4 py-3">{l.agent ? <RouteBadge route={l.agent.route} /> : <span className="text-xs text-muted-foreground">{l.status === 'Dead' ? '–' : 'Below top 8'}</span>}</td>
                  <td className="px-4 py-3">
                    {l.agent ? (l.agent.failedChecks.length
                      ? <Badge tone="red"><XCircle />Blocked</Badge>
                      : l.agent.needsReview ? <Badge tone="amber"><ShieldAlert />Look first</Badge> : <Badge tone="green"><CheckCircle2 />Passed</Badge>)
                      : l.opener ? <Badge>Opener only</Badge> : null}
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Sheet open={!!open} onOpenChange={o => !o && setOpen(null)}>
        <SheetContent>{open && <LeadDetail l={open} />}</SheetContent>
      </Sheet>
    </div>
  );
}

function DraftBlock({ title, text, check }: { title: string; text: string; check?: Check }) {
  if (!text) return null;
  return (
    <div className="rounded-xl border bg-white/[0.02] p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{title}</span>
        <div className="flex items-center gap-2">
          {check && (check.pass ? <Badge tone="green"><CheckCircle2 />Guardrails passed</Badge> : <Badge tone="red"><XCircle />Blocked</Badge>)}
          <CopyButton text={text} />
        </div>
      </div>
      <p className="whitespace-pre-wrap text-sm leading-relaxed">{text}</p>
      {check && check.issues.length > 0 && (
        <ul className="mt-3 space-y-1">
          {check.issues.map((x, i) => (
            <li key={i} className={cn('text-xs', x.severity === 'block' ? 'text-rose-300' : 'text-amber-300')}>
              {x.severity === 'block' ? 'Blocked' : 'Warning'}: {x.detail}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LeadDetail({ l }: { l: Lead }) {
  const a = l.agent;
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="border-b p-6 pr-12">
        <div className="flex items-center gap-3">
          <ScorePill score={l.score} />
          <div>
            <SheetTitle>{l.name}</SheetTitle>
            <SheetDescription>{l.category} · {l.city} · {l.reviews} reviews, {l.rating}★</SheetDescription>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <SiteBadge status={l.websiteStatus} />
          <Badge>{l.pitch === 'automation' ? 'Pitch: automation' : 'Pitch: website'}</Badge>
          <Badge>{l.reachBy === 'Email' ? <Mail /> : <MessageCircle />}{l.reachBy}</Badge>
          {a && <RouteBadge route={a.route} />}
          {a && <Badge tone={a.confidence >= 0.75 ? 'green' : a.confidence >= 0.6 ? 'sky' : 'amber'}>{Math.round(a.confidence * 100)}% sure</Badge>}
        </div>
        <div className="mt-4 grid gap-1 text-xs text-muted-foreground">
          {l.website && <span className="flex items-center gap-2"><Globe className="size-3.5" />{l.website}</span>}
          <span className="flex items-center gap-2"><MapPin className="size-3.5" />{l.mapsLink ? <a className="inline-flex items-center gap-1 hover:text-foreground" href={l.mapsLink} target="_blank" rel="noreferrer">Google Maps listing <ExternalLink className="size-3" /></a> : 'No Maps link'}</span>
        </div>
      </div>

      <div className="space-y-6 p-6">
        <section>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Why this score (Gemini)</h4>
          <p className="text-sm">{l.reason}</p>
        </section>

        {a ? (
          <>
            <section>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Agent's decision</h4>
              <p className="text-sm">{a.routeReason}</p>
              {a.needsReview && <p className="mt-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-200">Needs a look: {a.reviewNote}</p>}
              <ul className="mt-3 space-y-1.5">
                {a.evidence.map((e, i) => <li key={i} className="flex gap-2 text-sm text-muted-foreground"><span className="mt-2 size-1 shrink-0 rounded-full bg-sky-300" />{e}</li>)}
              </ul>
            </section>
            <section className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Drafts (you send these yourself)</h4>
              <DraftBlock title="First message" text={a.firstMessage} check={a.guardrails.first_message} />
              <DraftBlock title="Follow-up, day 3" text={a.followUp3} check={a.guardrails.follow_up_day3} />
              <DraftBlock title="Follow-up, day 7" text={a.followUp7} check={a.guardrails.follow_up_day7} />
            </section>
            {a.trace.length > 0 && (
              <section>
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">What the agent did</h4>
                <ol className="relative space-y-3 border-l border-white/10 pl-5">
                  {a.trace.map((t, i) => (
                    <li key={i} className="relative">
                      <span className="absolute -left-[27px] top-0.5 grid size-4 place-items-center rounded-full border bg-background"><Wrench className="size-2.5 text-violet-300" /></span>
                      <div className="font-mono text-xs text-violet-200">{t.tool}<span className="text-muted-foreground">({t.input.slice(0, 60)})</span></div>
                      {t.observation && <div className="mt-0.5 line-clamp-2 font-mono text-[11px] text-muted-foreground">→ {t.observation}</div>}
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {a.crmNote && (
              <section>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">CRM note (HubSpot)</h4>
                <p className="rounded-lg border bg-white/[0.02] p-3 text-sm">{a.crmNote}</p>
              </section>
            )}
          </>
        ) : (
          l.opener && <DraftBlock title="Opener written by the scoring step" text={l.opener} />
        )}
      </div>
    </div>
  );
}
