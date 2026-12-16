import { motion } from 'framer-motion';
import { Bot, Building2, Globe, Hash, ShieldCheck, Sparkles } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { chartTheme } from '@/components/bits';
import { ROUTES, type Bundle } from '@/lib/data';

const TOOLS = [
  { icon: Globe, name: 'inspect_website', what: 'Opens the lead\'s site and reads it: enquiry form, WhatsApp button, booking, signs of demand.' },
  { icon: ShieldCheck, name: 'check_draft', what: 'Runs every draft through the guardrails before the agent answers. Blocked drafts get rewritten.' },
  { icon: Sparkles, name: 'Structured output', what: 'Route, priority, confidence, evidence, 3 drafts and a CRM note, in a fixed schema.' },
];

export default function Agent({ d }: { d: Bundle }) {
  const routes = Object.entries(d.agent.routes).map(([k, v]) => ({ name: ROUTES[k]?.label || k, value: v, color: ROUTES[k]?.hex || '#94a3b8' }));
  const reviewed = d.leads.filter(l => l.agent);
  const avgConf = reviewed.length ? reviewed.reduce((a, l) => a + (l.agent!.confidence || 0), 0) / reviewed.length : 0;
  const toolCalls = reviewed.reduce((a, l) => a + l.agent!.trace.length, 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Where the agent sent each lead</CardTitle>
            <CardDescription>{d.agent.reviewed} reviewed · average confidence {Math.round(avgConf * 100)}% · {toolCalls} tool calls</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="relative h-52">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={routes} dataKey="value" nameKey="name" innerRadius={58} outerRadius={84} paddingAngle={3} stroke="none">
                    {routes.map(r => <Cell key={r.name} fill={r.color} />)}
                  </Pie>
                  <Tooltip contentStyle={chartTheme.tooltip} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div><div className="text-3xl font-semibold">{d.agent.reviewed}</div><div className="text-[11px] text-muted-foreground">reviewed</div></div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {routes.map(r => (
                <div key={r.name} className="flex items-center gap-2 text-xs"><span className="size-2 rounded-full" style={{ background: r.color }} />{r.name}<span className="ml-auto tabular-nums text-muted-foreground">{r.value}</span></div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Bot className="size-4 text-violet-300" />How the agent works</CardTitle>
            <CardDescription>An n8n AI Agent node on Gemini, run once per top lead (score 6+, at most 8 a day). A failing agent never fails the daily run.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            {TOOLS.map((t, i) => (
              <motion.div key={t.name} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }}
                className="rounded-xl border bg-gradient-to-b from-violet-400/[0.06] to-transparent p-4">
                <t.icon className="size-5 text-violet-300" />
                <div className="mt-3 font-mono text-xs text-violet-200">{t.name}</div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t.what}</p>
              </motion.div>
            ))}
            <div className="sm:col-span-3 rounded-xl border border-amber-400/15 bg-amber-400/[0.04] p-4 text-xs leading-relaxed text-amber-100/80">
              After the agent answers, a plain-code <b>Guardrails</b> step checks everything again: an unknown route, email_now without an email, any blocked draft
              or confidence under 60% sends the lead to "needs a look". The model never gets the last word.
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Hash className="size-4 text-sky-300" />Slack summary</CardTitle>
            <CardDescription>Posted to your channel after each run, when you connect Slack. Off by default.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-xl border bg-[#1a1d21] p-4 font-[system-ui] text-[13px] leading-relaxed">
              <div className="mb-1 flex items-center gap-2"><span className="grid size-6 place-items-center rounded bg-sky-500/80 text-[10px] font-bold">LE</span><b>Lead Engine</b><Badge>APP</Badge></div>
              <div className="whitespace-pre-wrap text-white/85">{(d.agent.slackPreview || 'Connect Slack to see the summary.').replace(/\*/g, '')}</div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Building2 className="size-4 text-orange-300" />HubSpot hand-off</CardTitle>
            <CardDescription>One batch upsert of companies, keyed on lead_engine_place_id, so re-runs update instead of duplicating. Off by default.</CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="max-h-64 overflow-auto rounded-xl border bg-black/40 p-4 font-mono text-[11px] leading-relaxed text-sky-100/80">
              {JSON.stringify({ inputs: d.agent.hubspotPreview }, null, 2)}
            </pre>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
