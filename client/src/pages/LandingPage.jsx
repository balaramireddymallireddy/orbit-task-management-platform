import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';
import Icon from '../components/ui/Icon.jsx';
import Button from '../components/ui/Button.jsx';
import SiteHeader from '../components/marketing/SiteHeader.jsx';
import SiteFooter from '../components/marketing/SiteFooter.jsx';

const FEATURES = [
  { icon: 'board', title: 'Boards that flow', text: 'Drag tasks across stages with instant, optimistic updates — no waiting for the server.' },
  { icon: 'list', title: 'Every view you need', text: 'Board, list, calendar and overview, all over the same tasks. Switch without losing context.' },
  { icon: 'sparkles', title: 'Command palette', text: 'Hit ⌘K to search, create and jump anywhere in the workspace in a keystroke.' },
  { icon: 'chart', title: 'Live dashboards', text: 'Completion trends, workload and deadlines, computed from your real task data.' },
  { icon: 'users', title: 'Roles & permissions', text: 'Owners, admins, members and guests — enforced per workspace on every request.' },
  { icon: 'layers', title: 'Subtasks & dependencies', text: 'Break work down, block on what matters, and see progress roll up.' },
];

const STEPS = [
  { n: '01', title: 'Create a workspace', text: 'Spin up a space for your team in seconds and invite everyone by link.' },
  { n: '02', title: 'Plan in projects', text: 'Group work into projects with keys, labels and members.' },
  { n: '03', title: 'Ship, tracked', text: 'Move tasks across the board and watch the dashboard keep pace.' },
];

const CAPABILITIES = ['React + Vite', 'Express API', 'PostgreSQL', 'Socket.IO', 'Prisma', 'Secure sessions'];

function Mockup() {
  const cols = [
    { name: 'Backlog', dot: 'bg-ink-300', cards: [{ t: 'Audit onboarding copy', p: 'bg-sky-500' }, { t: 'Research SSO options', p: 'bg-amber-400' }] },
    { name: 'In progress', dot: 'bg-brand-500', cards: [{ t: 'Redesign task drawer', p: 'bg-orange-500' }, { t: 'Realtime presence', p: 'bg-sky-500' }, { t: 'Fix date parsing', p: 'bg-red-500' }] },
    { name: 'Done', dot: 'bg-emerald-500', cards: [{ t: 'Workspace invitations', p: 'bg-ink-200 dark:bg-ink-700' }] },
  ];
  return (
    <div className="overflow-hidden rounded-2xl border border-ink-200/80 bg-white shadow-lift dark:border-ink-800 dark:bg-ink-900">
      <div className="flex items-center gap-1.5 border-b border-ink-200/70 px-3 py-2.5 dark:border-ink-800">
        <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
        <span className="ml-3 hidden h-5 w-48 items-center rounded-md bg-ink-100 px-2 text-[10px] text-ink-500 sm:flex dark:bg-ink-800 dark:text-ink-400">orbit.app/projects/web-app</span>
      </div>
      <div className="flex gap-3 overflow-hidden p-3">
        {cols.map((c) => (
          <div key={c.name} className="min-w-0 flex-1 rounded-xl bg-ink-100/60 p-1.5 sm:p-2 dark:bg-ink-950/40">
            <div className="mb-2 flex items-center gap-1.5 px-0.5">
              <span className={`h-2 w-2 rounded-full ${c.dot}`} />
              <span className="truncate text-[11px] font-semibold text-ink-600 dark:text-ink-300">{c.name}</span>
            </div>
            <div className="space-y-2">
              {c.cards.map((card) => (
                <div key={card.t} className="relative rounded-lg border border-ink-200/80 bg-white p-2 pl-3 dark:border-ink-800 dark:bg-ink-900">
                  <span className={`absolute left-0 top-1.5 bottom-1.5 w-1 rounded-full ${card.p}`} />
                  <p className="text-[11px] font-medium leading-snug text-ink-700 dark:text-ink-200">{card.t}</p>
                  <div className="mt-1.5 flex items-center gap-1">
                    <span className="h-4 w-4 rounded-full bg-brand-200 dark:bg-brand-900" />
                    <span className="h-1.5 w-10 rounded bg-ink-200 dark:bg-ink-700" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function LandingPage() {
  const { user } = useAuth();
  const location = useLocation();
  const primaryTo = user ? '/' : '/register';

  useEffect(() => {
    if (!location.hash) return;
    const el = document.getElementById(location.hash.slice(1));
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, [location.hash]);

  return (
    <div className="min-h-[100dvh] bg-brand-50/50 dark:bg-ink-950">
      <SiteHeader />

      <main>
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 opacity-[0.5]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(13,148,136,0.18) 1px, transparent 0)', backgroundSize: '22px 22px', maskImage: 'radial-gradient(60% 60% at 50% 0%, black, transparent)', WebkitMaskImage: 'radial-gradient(60% 60% at 50% 0%, black, transparent)' }} />
          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-2 lg:gap-14">
            <div className="animate-fade-in">
              <span className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-white px-3 py-1 text-xs font-semibold text-brand-700 dark:border-brand-800 dark:bg-ink-900 dark:text-brand-300">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-500" /> Plan, track and ship in one place
              </span>
              <h1 className="mt-5 text-4xl font-extrabold leading-[1.05] tracking-tight text-ink-900 sm:text-5xl lg:text-6xl dark:text-ink-50">
                Where teams turn <span className="text-brand-600 dark:text-brand-400">plans into progress</span>.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-600 sm:text-lg dark:text-ink-300">
                Orbit keeps boards, lists, calendars and analytics over one shared set of tasks — so your team always knows what is next.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button as={Link} to={primaryTo} size="lg">Start free <Icon name="arrow-right" className="h-4 w-4" /></Button>
                <Button as="a" href="#features" size="lg" variant="secondary">See features</Button>
              </div>
              <p className="mt-4 flex items-center gap-2 text-sm text-ink-500 dark:text-ink-400">
                <Icon name="check" className="h-4 w-4 text-brand-600" /> No credit card required · Set up in under a minute
              </p>
            </div>
            <div className="lg:pl-4">
              <Mockup />
            </div>
          </div>
          <div className="mx-auto max-w-6xl px-4 pb-10 sm:px-6">
            <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3 border-t border-ink-200/70 pt-8 dark:border-ink-800">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-500 dark:text-ink-400">Built with</span>
              {CAPABILITIES.map((c) => (
                <span key={c} className="text-sm font-semibold text-ink-500 dark:text-ink-400">{c}</span>
              ))}
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-20 border-y border-ink-200/70 bg-white py-16 sm:py-20 dark:border-ink-800 dark:bg-ink-900/40">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight text-ink-900 sm:text-4xl dark:text-ink-50">Everything a team needs to move</h2>
              <p className="mt-3 text-ink-600 dark:text-ink-300">Powerful where it counts, quiet everywhere else.</p>
            </div>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f) => (
                <div key={f.title} className="group rounded-2xl border border-ink-200/80 bg-white p-6 transition-colors hover:border-brand-300 dark:border-ink-800 dark:bg-ink-900 dark:hover:border-brand-800">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-600 group-hover:text-white dark:bg-brand-950 dark:text-brand-300">
                    <Icon name={f.icon} className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-ink-900 dark:text-ink-100">{f.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-600 dark:text-ink-300">{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="scroll-mt-20 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight text-ink-900 sm:text-4xl dark:text-ink-50">From empty board to shipped in three steps</h2>
            </div>
            <ol className="mt-12 grid gap-6 md:grid-cols-3">
              {STEPS.map((s) => (
                <li key={s.n} className="rounded-2xl border border-ink-200/80 bg-white p-6 dark:border-ink-800 dark:bg-ink-900">
                  <span className="font-mono text-sm font-bold text-brand-600 dark:text-brand-400">{s.n}</span>
                  <h3 className="mt-3 text-lg font-semibold text-ink-900 dark:text-ink-100">{s.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-600 dark:text-ink-300">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="stack" className="scroll-mt-20 border-y border-ink-200/70 bg-white py-16 sm:py-20 dark:border-ink-800 dark:bg-ink-900/40">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:gap-14">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">Under the hood</span>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-ink-900 sm:text-4xl dark:text-ink-50">Authorisation enforced, from the database up</h2>
              <p className="mt-4 text-ink-600 dark:text-ink-300">
                Sessions, roles and permissions are checked on every request — not just hidden in the UI. Workspace-scoped Socket.IO rooms are available in the API for realtime push.
              </p>
              <ul className="mt-6 space-y-3">
                {[
                  'Role-aware access across workspaces and projects',
                  'Workspace-scoped Socket.IO rooms in the API',
                  'Analytics computed from PostgreSQL, not cached guesses',
                ].map((t) => (
                  <li key={t} className="flex items-start gap-3 text-sm text-ink-700 dark:text-ink-200">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600 dark:bg-brand-950 dark:text-brand-300">
                      <Icon name="check" className="h-3 w-3" strokeWidth={3} />
                    </span>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {[
                { icon: 'zap', k: 'Realtime', v: 'Socket.IO rooms' },
                { icon: 'shield', k: 'Secure', v: 'Session auth' },
                { icon: 'chart', k: 'Insightful', v: 'Live reports' },
                { icon: 'layers', k: 'Flexible', v: '5 views' },
              ].map((b) => (
                <div key={b.k} className="rounded-2xl border border-ink-200/80 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300"><Icon name={b.icon} className="h-5 w-5" /></span>
                  <p className="mt-3 text-lg font-bold text-ink-900 dark:text-ink-50">{b.k}</p>
                  <p className="text-sm text-ink-500 dark:text-ink-400">{b.v}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="py-16 sm:py-24">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="overflow-hidden rounded-3xl bg-brand-700 px-6 py-12 text-center sm:px-12 sm:py-16">
              <h2 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Ready to get your team in orbit?</h2>
              <p className="mx-auto mt-4 max-w-xl text-brand-50/90">Create a workspace, add a project, and invite everyone. It takes less than a minute.</p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Button as={Link} to={primaryTo} size="lg" variant="inverse">Start free <Icon name="arrow-right" className="h-4 w-4" /></Button>
                <Button as={Link} to="/login" size="lg" variant="ghost-light">Sign in</Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
