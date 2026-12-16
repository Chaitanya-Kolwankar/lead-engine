import { AlertOctagon, CheckCircle2, Info, ShieldCheck, TriangleAlert, XCircle } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { chartTheme } from '@/components/bits';
import type { Bundle } from '@/lib/data';
import { fmt } from '@/lib/utils';

export default function Runs({ d }: { d: Bundle }) {
  const series = d.runs.map(r => ({ date: r.date.slice(5), Scraped: r.scraped, Filtered: r.filtered, Written: r.written, tokens: r.tokensIn + r.tokensOut, failed: r.failedQueries + r.scoreErrors }));
  const okRuns = d.runs.filter(r => !r.scoreErrors && !r.failedQueries).length;
  const audit = d.audit;
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ['Runs logged', d.runs.length, ''],
          ['Clean runs', `${Math.round((okRuns / Math.max(1, d.runs.length)) * 100)}%`, 'no failed search or scoring batch'],
          ['Average run time', `${Math.round(d.runs.reduce((a, r) => a + r.durationSec, 0) / Math.max(1, d.runs.length) / 60)} min`, 'mostly waiting on the scraper'],
          ['Errors caught', d.errors.length, 'by the error workflow'],
        ].map(([k, v, h]) => (
          <Card key={String(k)} className="p-4"><div className="text-xs text-muted-foreground">{k}</div><div className="mt-1 text-2xl font-semibold">{v}</div>{h && <div className="text-[11px] text-muted-foreground">{h}</div>}</Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Throughput per run</CardTitle><CardDescription>From tab RunLog, one row per run.</CardDescription></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer>
              <BarChart data={series} margin={{ left: -20 }}>
                <CartesianGrid stroke={chartTheme.grid} vertical={false} />
                <XAxis dataKey="date" stroke={chartTheme.axis} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke={chartTheme.axis} fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={chartTheme.tooltip} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Scraped" fill="#334155" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Filtered" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Written" fill="#a78bfa" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Gemini tokens per run</CardTitle><CardDescription>Scoring only; the agent's usage shows in n8n's execution log.</CardDescription></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer>
              <LineChart data={series} margin={{ left: -10 }}>
                <CartesianGrid stroke={chartTheme.grid} vertical={false} />
                <XAxis dataKey="date" stroke={chartTheme.axis} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke={chartTheme.axis} fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={chartTheme.tooltip} />
                <Line type="monotone" dataKey="tokens" stroke="#fbbf24" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-4 text-emerald-300" />Workflow standards audit</CardTitle>
            <CardDescription>{audit ? `${audit.passed} passed · ${audit.warnings} warnings · ${audit.failed} failed` : 'Run npm run audit'} · secrets, credentials, timeouts, no auto-send</CardDescription>
          </CardHeader>
          <CardContent className="max-h-80 space-y-1 overflow-y-auto">
            {audit?.results.map((r, i) => (
              <div key={i} className="flex items-start gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-white/[0.03]">
                {r.status === 'pass' ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-400" /> : r.status === 'fail' ? <XCircle className="mt-0.5 size-3.5 shrink-0 text-rose-400" />
                  : r.status === 'warn' ? <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-amber-400" /> : <Info className="mt-0.5 size-3.5 shrink-0 text-sky-400" />}
                <span className="w-40 shrink-0 truncate text-muted-foreground">{r.file.replace('workflows/', '')}</span>
                <span>{r.check}{r.detail && <span className="text-muted-foreground"> · {r.detail}</span>}</span>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><AlertOctagon className="size-4 text-rose-300" />Errors</CardTitle>
            <CardDescription>The error workflow pushes these to your phone and logs them to tab Errors. A run is never left half-done silently.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {d.errors.length === 0 && <div className="text-sm text-muted-foreground">No errors logged.</div>}
            {d.errors.map((e, i) => (
              <div key={i} className="rounded-lg border border-rose-400/15 bg-rose-400/[0.04] p-3">
                <div className="flex items-center justify-between text-xs"><Badge tone="red">{e.node}</Badge><span className="text-muted-foreground">{e.time.slice(0, 16).replace('T', ' ')} · run {e.executionId}</span></div>
                <div className="mt-2 text-sm">{e.message}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader><CardTitle>RunLog</CardTitle><CardDescription>Latest first.</CardDescription></CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-muted-foreground"><tr className="border-y">
              {['Date', 'Trigger', 'Searches', 'Scraped', 'Filtered', 'Written', 'Agent', 'Needs look', 'Tokens', 'Failures', 'Time'].map(h => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {[...d.runs].reverse().map(r => (
                <tr key={r.runId} className="border-b border-white/[0.04] tabular-nums hover:bg-white/[0.02]">
                  <td className="px-4 py-2">{r.date}</td><td className="px-4 py-2">{r.trigger}</td><td className="px-4 py-2">{r.queries}</td>
                  <td className="px-4 py-2">{r.scraped}</td><td className="px-4 py-2">{r.filtered}</td><td className="px-4 py-2 font-medium">{r.written}</td>
                  <td className="px-4 py-2">{r.agentReviewed || '–'}</td><td className="px-4 py-2">{r.agentNeedsReview || '–'}</td>
                  <td className="px-4 py-2">{fmt(r.tokensIn + r.tokensOut)}</td>
                  <td className="px-4 py-2">{r.failedQueries + r.scoreErrors ? <Badge tone="amber">{r.failedQueries + r.scoreErrors}</Badge> : <span className="text-muted-foreground">0</span>}</td>
                  <td className="px-4 py-2">{Math.round(r.durationSec / 60)} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
