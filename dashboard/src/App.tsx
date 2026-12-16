import * as React from 'react';
import { motion } from 'framer-motion';
import { Activity, Bot, FlaskConical, LayoutDashboard, Users, Workflow } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TooltipProvider, Tip } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import { loadBundle, type Bundle } from '@/lib/data';
import Overview from '@/tabs/Overview';
import Leads from '@/tabs/Leads';
import Agent from '@/tabs/Agent';
import Runs from '@/tabs/Runs';
import Evals from '@/tabs/Evals';
import HowItWorks from '@/tabs/HowItWorks';

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'leads', label: 'Leads', icon: Users },
  { id: 'agent', label: 'Agent', icon: Bot },
  { id: 'runs', label: 'Runs & health', icon: Activity },
  { id: 'evals', label: 'Evals', icon: FlaskConical },
  { id: 'how', label: 'How it works', icon: Workflow },
];

export default function App() {
  const [data, setData] = React.useState<Bundle | null>(null);
  const [err, setErr] = React.useState('');
  const [tab, setTab] = React.useState(() => (location.hash.slice(1) || 'overview'));
  React.useEffect(() => { loadBundle().then(setData).catch(e => setErr(String(e.message || e))); }, []);
  React.useEffect(() => { history.replaceState(null, '', '#' + tab); }, [tab]);

  return (
    <TooltipProvider>
      <div className="relative min-h-screen">
        <div className="grid-bg pointer-events-none absolute inset-x-0 top-0 h-[420px]" />
        <div className="relative mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <motion.div initial={{ rotate: -20, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }}
                className="grid size-10 place-items-center rounded-xl border bg-gradient-to-br from-sky-400/20 to-violet-400/20 shadow-[0_0_30px_-6px] shadow-sky-400/40">
                <svg viewBox="0 0 32 32" className="size-6"><path d="M6 23 L13 10 L18 19 L26 7" stroke="url(#g)" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  <defs><linearGradient id="g" x1="0" x2="1"><stop stopColor="#38bdf8" /><stop offset="1" stopColor="#a78bfa" /></linearGradient></defs></svg>
              </motion.div>
              <div>
                <h1 className="text-xl font-semibold tracking-tight"><span className="text-gradient">Lead Engine</span></h1>
                <p className="text-xs text-muted-foreground">Google Maps → website check → Gemini score → AI review agent → drafts you send by hand</p>
              </div>
            </div>
            {data && (
              <div className="flex items-center gap-2">
                {data.meta.mode === 'demo'
                  ? <Tip content={data.meta.note}><span><Badge tone="amber">Demo data</Badge></span></Tip>
                  : <Badge tone="green">Live from your Sheet</Badge>}
                <Badge>Run {data.meta.runDate}</Badge>
              </div>
            )}
          </header>

          {err && <div className="mt-10 rounded-xl border border-rose-400/30 bg-rose-400/10 p-6 text-sm text-rose-200">{err}</div>}
          {!data && !err && <div className="mt-24 text-center text-sm text-muted-foreground">Loading the latest run…</div>}

          {data && (
            <Tabs value={tab} onValueChange={setTab} className="mt-8">
              <div className="-mx-4 overflow-x-auto px-4">
                <TabsList>
                  {TABS.map(t => <TabsTrigger key={t.id} value={t.id}><t.icon />{t.label}</TabsTrigger>)}
                </TabsList>
              </div>
              <TabsContent value="overview"><Overview d={data} go={setTab} /></TabsContent>
              <TabsContent value="leads"><Leads d={data} /></TabsContent>
              <TabsContent value="agent"><Agent d={data} /></TabsContent>
              <TabsContent value="runs"><Runs d={data} /></TabsContent>
              <TabsContent value="evals"><Evals d={data} /></TabsContent>
              <TabsContent value="how"><HowItWorks d={data} /></TabsContent>
            </Tabs>
          )}
          <footer className="mt-16 text-center text-[11px] text-muted-foreground">
            Nothing here sends a message. Every draft is copied and sent by hand. Built on n8n, Gemini and Google Sheets.
          </footer>
        </div>
      </div>
    </TooltipProvider>
  );
}
