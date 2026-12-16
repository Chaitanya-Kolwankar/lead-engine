import { CheckCircle2, FlaskConical, XCircle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Ring } from '@/components/bits';
import type { Bundle } from '@/lib/data';

const META: Record<string, { title: string; what: string; color: string }> = {
  safety: { title: 'Safety', what: 'Drafts never carry prices, links, invented contact details or promises.', color: '#34d399' },
  routing: { title: 'Routing', what: 'Bad or unsure agent answers always land with a person.', color: '#a78bfa' },
  pipeline: { title: 'Pipeline rules', what: 'Website checks, channels, scoring fallback, India cap.', color: '#38bdf8' },
  cost: { title: 'Cost', what: 'Token and call budgets per run.', color: '#fbbf24' },
};

export default function Evals({ d }: { d: Bundle }) {
  const e = d.evals;
  if (!e) return <Card className="p-8 text-sm text-muted-foreground">No eval results yet. Run <code>npm run evals</code> in the repo root.</Card>;
  const cats = Object.keys(e.summary);
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cats.map(c => (
          <Card key={c} className="flex items-center gap-4 p-4">
            <div className="relative"><Ring value={e.summary[c].passed} total={e.summary[c].total} color={META[c]?.color} />
              <div className="absolute inset-0 grid place-items-center text-sm font-semibold">{e.summary[c].passed}/{e.summary[c].total}</div></div>
            <div><div className="text-sm font-semibold">{META[c]?.title || c}</div><div className="text-xs text-muted-foreground">{META[c]?.what}</div></div>
          </Card>
        ))}
      </div>

      {e.live && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><FlaskConical className="size-4 text-sky-300" />Live run against {e.live.model}</CardTitle>
            <CardDescription>{e.live.leads} leads · drafts passing guardrails {Math.round(e.live.draftPassRate * 100)}% · valid routes {Math.round(e.live.validRouteRate * 100)}% · {e.live.avgMs} ms and {e.live.avgTokens} tokens per lead</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            {e.live.rows.map((r, i) => (
              <div key={i} className="flex items-center gap-3 text-xs">
                {r.draftsPass ? <CheckCircle2 className="size-3.5 text-emerald-400" /> : <XCircle className="size-3.5 text-rose-400" />}
                <span className="w-56 truncate">{r.lead}</span><Badge>{r.route}</Badge><span className="text-muted-foreground">{r.issues.join(', ')}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Every case</CardTitle>
          <CardDescription>Offline, against the same JavaScript n8n runs (evals/cases.json). Last run {e.ranAt.slice(0, 16).replace('T', ' ')} UTC.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-x-8 gap-y-1 md:grid-cols-2">
          {e.results.map(r => (
            <div key={r.id} className="flex items-start gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-white/[0.03]">
              {r.ok ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-400" /> : <XCircle className="mt-0.5 size-3.5 shrink-0 text-rose-400" />}
              <span className="w-16 shrink-0 font-mono text-muted-foreground">{r.category.slice(0, 4)}·{r.id}</span>
              <span>{r.name}{r.detail && <span className="text-muted-foreground"> · {r.detail}</span>}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
