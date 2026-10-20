import { Link } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext.jsx';
import Logo from './Logo.jsx';

const colTitle = 'text-xs font-semibold uppercase tracking-wider text-ink-500 dark:text-ink-400';
const colLink = 'text-sm text-ink-600 transition-colors hover:text-brand-700 dark:text-ink-300 dark:hover:text-brand-300';

export default function SiteFooter() {
  const { user } = useAuth();
  const home = user ? '/welcome' : '/';
  const start = user ? '/' : '/register';

  return (
    <footer className="border-t border-ink-200/70 bg-white dark:border-ink-800 dark:bg-ink-950">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Logo to={home} />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-600 dark:text-ink-300">
              Where teams turn plans into progress — boards, lists, calendars and analytics over one shared set of tasks.
            </p>
          </div>

          <nav aria-label="Product">
            <h2 className={colTitle}>Product</h2>
            <ul className="mt-4 space-y-3">
              <li><Link to={`${home}#features`} className={colLink}>Features</Link></li>
              <li><Link to={`${home}#how`} className={colLink}>How it works</Link></li>
              <li><Link to="/faq" className={colLink}>FAQ</Link></li>
              <li><Link to="/security" className={colLink}>Security</Link></li>
            </ul>
          </nav>

          <nav aria-label="Legal">
            <h2 className={colTitle}>Legal</h2>
            <ul className="mt-4 space-y-3">
              <li><Link to="/privacy" className={colLink}>Privacy Policy</Link></li>
              <li><Link to="/terms" className={colLink}>Terms &amp; Conditions</Link></li>
              <li><Link to="/acceptable-use" className={colLink}>Acceptable Use</Link></li>
              <li><Link to="/dpa" className={colLink}>Data Processing (DPA)</Link></li>
              <li><Link to="/cookies" className={colLink}>Cookie Policy</Link></li>
              <li><Link to="/accessibility" className={colLink}>Accessibility</Link></li>
            </ul>
          </nav>

          <nav aria-label="Account">
            <h2 className={colTitle}>Get started</h2>
            <ul className="mt-4 space-y-3">
              <li><Link to={start} className={colLink}>Create a workspace</Link></li>
              <li><Link to="/login" className={colLink}>Sign in</Link></li>
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-ink-200/70 pt-6 sm:flex-row sm:items-center sm:justify-between dark:border-ink-800">
          <p className="text-xs text-ink-500 dark:text-ink-400">© {new Date().getFullYear()} Orbit. All rights reserved.</p>
          <p className="max-w-xl text-xs text-ink-500 dark:text-ink-400">
            Orbit is a demonstration product. The Privacy, Terms and Cookie pages are general templates, not legal advice.
          </p>
        </div>
      </div>
    </footer>
  );
}
