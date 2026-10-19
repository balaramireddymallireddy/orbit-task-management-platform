import Icon from '../ui/Icon.jsx';

const highlights = [
  { icon: 'board', title: 'Plan visually', text: 'Drag-and-drop boards keep every project moving.' },
  { icon: 'sparkles', title: 'Stay in flow', text: 'Command palette, quick create and smart views.' },
  { icon: 'chart', title: 'See the whole picture', text: 'Live dashboards for workload and delivery.' },
];

export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="flex min-h-[100dvh] bg-white dark:bg-ink-950">
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-brand-700 p-10 text-white lg:flex xl:w-[55%]">
        <div className="absolute inset-0 opacity-60" style={{ background: 'radial-gradient(40rem 40rem at 110% -10%, rgba(255,255,255,0.10), transparent 60%)' }} />
        <div className="relative flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20 backdrop-blur">
            <Icon name="sparkles" className="h-5 w-5 text-accent-400" />
          </span>
          <span className="text-lg font-semibold tracking-tight">Orbit</span>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-bold leading-tight tracking-tight">Where teams turn plans into progress.</h2>
          <p className="mt-3 text-sm text-white/70">Projects, tasks and analytics in one calm, fast workspace.</p>
          <ul className="mt-8 space-y-4">
            {highlights.map((h) => (
              <li key={h.title} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                  <Icon name={h.icon} className="h-4 w-4 text-white" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{h.title}</span>
                  <span className="block text-sm text-white/60">{h.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/40">Built for teams who ship.</p>
      </div>

      <div className="flex flex-1 items-center justify-center p-5 sm:p-8">
        <div className="w-full max-w-sm animate-fade-in">
          <div className="mb-7 flex items-center gap-2.5 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-soft">
              <Icon name="sparkles" className="h-5 w-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight">Orbit</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink-900 dark:text-ink-100">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </div>
    </div>
  );
}
