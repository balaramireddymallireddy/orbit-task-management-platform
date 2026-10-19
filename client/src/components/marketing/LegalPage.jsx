import { Link } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext.jsx';
import Icon from '../ui/Icon.jsx';
import MarketingLayout from './MarketingLayout.jsx';

const TEMPLATE_NOTE =
  'This document is a general template provided for convenience and is not legal advice. Replace the bracketed placeholders with your company details and have a qualified lawyer review it before relying on it.';

export default function LegalPage({ eyebrow = 'Legal', title, updated, intro, children }) {
  const { user } = useAuth();
  const home = user ? '/welcome' : '/';

  return (
    <MarketingLayout>
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <nav aria-label="Breadcrumb" className="mb-6 text-sm text-ink-500 dark:text-ink-400">
          <Link to={home} className="transition-colors hover:text-brand-700 dark:hover:text-brand-300">Home</Link>
          <span className="mx-2" aria-hidden="true">/</span>
          <span className="text-ink-700 dark:text-ink-200">{title}</span>
        </nav>

        <p className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">{eyebrow}</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink-900 sm:text-4xl dark:text-ink-50">{title}</h1>
        {updated && <p className="mt-3 text-sm text-ink-500 dark:text-ink-400">Last updated: {updated}</p>}
        {intro && <p className="mt-6 text-lg leading-relaxed text-ink-600 dark:text-ink-300">{intro}</p>}

        <div className="legal mt-8">{children}</div>

        <div className="mt-12 flex items-start gap-3 rounded-2xl border border-ink-200/80 bg-white p-4 text-sm text-ink-600 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300">
          <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" />
          <p>{TEMPLATE_NOTE}</p>
        </div>
      </div>
    </MarketingLayout>
  );
}
