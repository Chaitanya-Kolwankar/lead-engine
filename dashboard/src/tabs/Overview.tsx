import { motion } from 'framer-motion';
import { AlertTriangle, ArrowRight, BellRing, Clock, Coins, Send, Sparkles } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Kpi, RouteBadge, ScorePill, SiteBadge, chartTheme } from '@/components/bits';
import type { Bundle } from '@/lib/data';
import { fmt, hours } from '@/lib/utils';

export default function Overview({ d, go }: { d: Bundle; go: (t: string) => void }) {
  const r = d.latestRun;
  const reviewed = d.leads.filter(l => l.agent);
  const ready = reviewed.filter(l => !l.agent!.needsReview && ['whatsapp_now', 'email_now', 'call_first'].includes(l.agent!.route));
  const perLead = Math.round((r.tokensIn + r.tokensOut) / Math.max(1, r.written));
  const week = d.runs.slice(-7).reduce((a, x) => a + (x.timeSavedMin || 0), 0);
  const max = Math.max(...d.pipeline.map(p => p.count), 1);
  const series = d.runs.map(x => ({ date: x.date.slice(5), written: x.written, saved: x.timeSavedMin, filtered: x.filtered }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={<Sparkles />} label="New leads in the sheet" value={r.written} hint={`${r.scraped} scraped from ${r.queries} searches`} accent="from-sky-400/25" />
        <Kpi icon={<Send />} label="Ready to send today" value={ready.length} hint={`${r.agentNeedsReview} need a look first`} accent="from-emerald-400/25" />
        <Kpi icon={<Clock />} label="Time saved this week" value={Math.round(week / 6) / 10} decimals={1} suffix=" h" hint={`${hours(r.timeSavedMin)} on this run`} accent="from-violet-400/25" />
        <Kpi icon={<Coins />} label="Tokens per lead" value={perLead} hint={`${r.llmCalls} scoring call · ${fmt(r.tokensIn + r.tokensOut)} tokens`} accent="from-amber-400/20" />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Today's run, step by step</CardTitle>
            <CardDescription>How many businesses made it through each step. Hover a bar for the rule.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {d.pipeline.map((p, i) => (
              <div key={p.id} className="group grid grid-cols-[150px_1fr_40px] items-center gap-3 text-sm" title={p.detail}>
                <span className="truncate text-muted-foreground group-hover:text-foreground">{p.label}</span>
                <div className="relative h-7 overflow-hidden rounded-md bg-white/[0.04]">
                  <motion.div initial={{ width: 0 }} animate={{ width: `${(p.count / max) * 100}%` }} transition={{ delay: i * 0.08, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                    className={`h-full rounded-md bg-gradient-to-r ${p.id === 'review' ? 'from-amber-400/70 to-amber-300/40' : p.id === 'ready' ? 'from-emerald-400/80 to-teal-300/50' : 'from-sky-400/70 to-violet-400/50'}`} />
                  <span className="absolute inset-y-0 left-3 flex items-center text-[11px] text-white/70 opacity-0 transition-opacity group-hover:opacity-100">{p.detail}</span>
                </div>
                <span className="text-right font-semibold tabular-nums">{p.count}</span>
              </div>
            ))}
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => go('how')}>See how each step works <ArrowRight /></Button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Leads and time saved, by run</CardTitle>
            <CardDescription>Time saved assumes 1 min per listing checked and 4 min per lead researched and written.</CardDescription>
          </CardHeader>
          <CardContent className="h-[260px]">
            <ResponsiveContainer>
              <AreaChart data={series} margin={{ left: -20, right: 6, top: 6 }}>
                <defs>
                  <linearGradient id="gw" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#38bdf8" stopOpacity={0.5} /><stop offset="1" stopColor="#38bdf8" stopOpacity={0} /></linearGradient>
                  <linearGradient id="gs" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#a78bfa" stopOpacity={0.4} /><stop offset="1" stopColor="#a78bfa" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid stroke={chartTheme.grid} vertical={false} />
                <XAxis dataKey="date" stroke={chartTheme.axis} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke={chartTheme.axis} fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={chartTheme.tooltip} />
                <Area type="monotone" dataKey="saved" name="Minutes saved" stroke="#a78bfa" fill="url(#gs)" strokeWidth={2} />
                <Area type="monotone" dataKey="written" name="Leads written" stroke="#38bdf8" fill="url(#gw)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Send these first</CardTitle>
            <CardDescription>Reviewed by the agent, drafts passed every guardrail.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-white/5">
            {ready.slice(0, 5).map((l, i) => (
              <motion.div key={l.placeId} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.06 }}
                className="flex items-center gap-3 py-3">
                <ScorePill score={l.score} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{l.name}</div>
                  <div className="truncate text-xs text-muted-foreground">{l.city} · {l.agent?.routeReason}</div>
                </div>
                <SiteBadge status={l.websiteStatus} />
                <RouteBadge route={l.agent?.route} />
              </motion.div>
            ))}
            <div className="pt-3"><Button variant="ghost" size="sm" onClick={() => go('leads')}>Open all leads with drafts <ArrowRight /></Button></div>
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><BellRing className="size-4 text-sky-300" />Phone notification</CardTitle></CardHeader>
            <CardContent>
              <div className="rounded-2xl border bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-4">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground"><span>ntfy · Lead Engine</span><span>now</span></div>
                <div className="mt-1 text-sm">{d.phoneMessage || `${r.written} new leads — top: ${r.topLead}`}</div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="size-4 text-amber-300" />Needs your eye</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {reviewed.filter(l => l.agent!.needsReview).map(l => (
                <div key={l.placeId} className="flex items-start justify-between gap-3 rounded-lg border border-amber-400/15 bg-amber-400/[0.05] px-3 py-2">
                  <span className="font-medium">{l.name}</span><span className="text-right text-xs text-amber-200/80">{l.agent!.reviewNote}</span>
                </div>
              ))}
              {r.failedQueries > 0 && <div className="text-xs text-muted-foreground">{r.failedQueries} search failed and was skipped; it runs again next time.</div>}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
