import { Link } from 'react-router-dom';
import MarketingLayout from '../../components/marketing/MarketingLayout.jsx';
import Icon from '../../components/ui/Icon.jsx';

const FAQS = [
  {
    q: 'Is Orbit free to use?',
    a: 'Yes — this version is free. Create a workspace, invite your team and start planning at no cost. If paid plans are added later, the pricing and terms will be shown before you buy anything.',
  },
  {
    q: 'How do I get started?',
    a: 'Create an account, then create a workspace for your team. Add your first project, and start adding tasks on the board. You can invite teammates from the workspace members page.',
  },
  {
    q: 'Can I invite teammates and control what they can do?',
    a: 'Yes. Workspaces support owner, admin and member roles, with permissions enforced on the server — not just hidden in the interface. Invite people by link and manage them from Settings → Members.',
  },
  {
    q: 'What views are available for my tasks?',
    a: 'The same tasks can be viewed as a board (Kanban), a list, a calendar, and an overview dashboard, plus a personal My Tasks view and full-text search.',
  },
  {
    q: 'Does Orbit update in real time?',
    a: 'Yes. Once you are signed in, Orbit opens an authenticated Socket.IO connection scoped to your current workspace. Task changes from teammates invalidate the relevant views automatically; if your session ends or your workspace access is revoked, the connection closes and asks you to sign in again.',
  },
  {
    q: 'Can I export or delete my data?',
    a: 'You can request a copy of your personal data or ask us to delete your account and content at any time by emailing privacy@orbit.app. Deletion follows the retention schedule in our Privacy Policy.',
  },
  {
    q: 'Is my data secure?',
    a: 'Passwords are hashed with Argon2id, sessions use HTTP-only cookies, traffic is encrypted in transit, and access is checked per workspace. See the Security page for details and how to report a vulnerability.',
  },
  {
    q: 'Do you use cookies to track me?',
    a: 'No. We only use a strictly necessary session cookie to keep you signed in, plus a local theme preference. There is no advertising or third-party tracking. See the Cookie Policy.',
  },
  {
    q: 'How do I reset my password?',
    a: 'This build does not yet send email, so the self-service reset link cannot be delivered. Contact support@orbit.app and we will help you restore access. If you are already signed in, you can change your password from Settings → Profile.',
  },
  {
    q: 'How do I contact support?',
    a: 'Email support@orbit.app and we will get back to you. For security issues, please use security@orbit.app.',
  },
];

function Item({ q, a }) {
  return (
    <details className="faq-item group rounded-2xl border border-ink-200/80 bg-white px-5 py-4 transition-colors hover:border-brand-300 dark:border-ink-800 dark:bg-ink-900 dark:hover:border-brand-800">
      <summary className="flex items-center justify-between gap-4 text-left text-base font-semibold text-ink-900 dark:text-ink-100">
        {q}
        <Icon name="chevron-down" className="h-4 w-4 shrink-0 text-ink-400 transition-transform duration-200 group-open:rotate-180" />
      </summary>
      <p className="mt-3 text-sm leading-relaxed text-ink-600 dark:text-ink-300">{a}</p>
    </details>
  );
}

export default function FAQPage() {
  return (
    <MarketingLayout>
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">Support</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink-900 sm:text-4xl dark:text-ink-50">Frequently asked questions</h1>
        <p className="mt-4 text-lg leading-relaxed text-ink-600 dark:text-ink-300">
          Everything you need to know about Orbit. Can&apos;t find your answer? Email{' '}
          <a href="mailto:support@orbit.app" className="font-medium text-brand-700 underline decoration-brand-300 underline-offset-2 hover:text-brand-800 dark:text-brand-300">support@orbit.app</a>.
        </p>

        <div className="mt-8 space-y-3">
          {FAQS.map((f) => <Item key={f.q} {...f} />)}
        </div>

        <div className="mt-10 rounded-2xl border border-ink-200/80 bg-white p-6 text-center dark:border-ink-800 dark:bg-ink-900">
          <h2 className="text-lg font-semibold text-ink-900 dark:text-ink-100">Still have questions?</h2>
          <p className="mt-2 text-sm text-ink-600 dark:text-ink-300">
            Review our <Link to="/privacy" className="font-medium text-brand-700 underline decoration-brand-300 underline-offset-2 dark:text-brand-300">Privacy Policy</Link>,{' '}
            <Link to="/terms" className="font-medium text-brand-700 underline decoration-brand-300 underline-offset-2 dark:text-brand-300">Terms &amp; Conditions</Link> or{' '}
            <Link to="/security" className="font-medium text-brand-700 underline decoration-brand-300 underline-offset-2 dark:text-brand-300">Security</Link> pages.
          </p>
        </div>
      </div>
    </MarketingLayout>
  );
}
