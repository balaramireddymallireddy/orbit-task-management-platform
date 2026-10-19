import { Link } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext.jsx';
import Icon from '../ui/Icon.jsx';
import Button from '../ui/Button.jsx';
import Logo from './Logo.jsx';

const linkClass = 'text-sm font-medium text-ink-600 transition-colors hover:text-brand-700 dark:text-ink-300 dark:hover:text-brand-300';

export default function SiteHeader() {
  const { user } = useAuth();
  const home = user ? '/welcome' : '/';
  const start = user ? '/' : '/register';

  return (
    <header className="sticky top-0 z-40 border-b border-ink-200/70 bg-white/85 backdrop-blur-md dark:border-ink-800 dark:bg-ink-950/85">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo to={home} />
        <nav className="hidden items-center gap-7 md:flex" aria-label="Primary">
          <Link to={`${home}#features`} className={linkClass}>Features</Link>
          <Link to={`${home}#how`} className={linkClass}>How it works</Link>
          <Link to="/faq" className={linkClass}>FAQ</Link>
          <Link to={`${home}#stack`} className={linkClass}>Under the hood</Link>
        </nav>
        <div className="flex items-center gap-2">
          <Link to="/login" className="rounded-xl px-3 py-2 text-sm font-medium text-ink-600 transition-colors hover:bg-ink-100 dark:text-ink-300 dark:hover:bg-ink-800">
            Sign in
          </Link>
          <Button as={Link} to={start} size="sm">
            Get started <Icon name="arrow-right" className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </header>
  );
}
