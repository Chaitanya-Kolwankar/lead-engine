import * as React from 'react';
import { motion, useMotionValue, useTransform, animate } from 'framer-motion';
import { Check, Copy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ROUTES, WEBSITE } from '@/lib/data';
import { cn } from '@/lib/utils';

export function CountUp({ value, decimals = 0, suffix = '' }: { value: number; decimals?: number; suffix?: string }) {
  const mv = useMotionValue(0);
  const text = useTransform(mv, v => v.toLocaleString('en-IN', { maximumFractionDigits: decimals, minimumFractionDigits: decimals }) + suffix);
  React.useEffect(() => { const c = animate(mv, value, { duration: 1.1, ease: [0.16, 1, 0.3, 1] }); return () => c.stop(); }, [value, mv]);
  return <motion.span>{text}</motion.span>;
}

export function Kpi({ icon, label, value, hint, decimals, suffix, accent = 'from-sky-400/20' }:
  { icon: React.ReactNode; label: string; value: number; hint?: string; decimals?: number; suffix?: string; accent?: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
      className="group relative overflow-hidden rounded-xl border bg-card/70 p-4 backdrop-blur">
      <div className={cn('pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-gradient-to-br to-transparent blur-2xl opacity-70 transition-opacity group-hover:opacity-100', accent)} />
      <div className="flex items-center gap-2 text-xs text-muted-foreground [&_svg]:size-4">{icon}{label}</div>
      <div className="mt-2 text-3xl font-semibold tracking-tight tabular-nums"><CountUp value={value} decimals={decimals} suffix={suffix} /></div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </motion.div>
  );
}

export const RouteBadge = ({ route }: { route?: string }) => {
  const r = ROUTES[route || ''] || { label: route || 'Not reviewed', tone: 'neutral' as const };
  return <Badge tone={r.tone}>{r.label}</Badge>;
};
export const SiteBadge = ({ status }: { status: string }) => {
  const s = WEBSITE[status] || { label: status, tone: 'neutral' as const };
  return <Badge tone={s.tone}>{s.label}</Badge>;
};
export function ScorePill({ score }: { score: number | '' }) {
  if (score === '' || score == null) return <span className="text-xs text-muted-foreground">–</span>;
  const tone = score >= 8 ? 'from-emerald-400 to-teal-300' : score >= 6 ? 'from-sky-400 to-indigo-300' : 'from-zinc-500 to-zinc-400';
  return (
    <span className="inline-flex items-center gap-2">
      <span className={cn('grid size-7 place-items-center rounded-lg bg-gradient-to-br text-xs font-bold text-zinc-950', tone)}>{score}</span>
    </span>
  );
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = React.useState(false);
  return (
    <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); }}>
      {done ? <Check /> : <Copy />}{done ? 'Copied' : label}
    </Button>
  );
}

export const SectionTitle = ({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) => (
  <div className="mb-3 flex items-end justify-between gap-4">
    <div>
      <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
    {right}
  </div>
);

export function Ring({ value, total, size = 72, color = '#38bdf8' }: { value: number; total: number; size?: number; color?: string }) {
  const r = size / 2 - 6, c = 2 * Math.PI * r, pct = total ? value / total : 0;
  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.07)" strokeWidth="6" fill="none" />
      <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth="6" fill="none" strokeLinecap="round"
        strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - pct) }} transition={{ duration: 1.2, ease: 'easeOut' }} />
    </svg>
  );
}

export const chartTheme = {
  grid: 'rgba(255,255,255,0.06)', axis: 'rgba(255,255,255,0.45)',
  tooltip: { background: 'oklch(0.17 0.014 260)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, fontSize: 12 },
};
