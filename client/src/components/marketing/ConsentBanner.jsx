import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../ui/Button.jsx';

const KEY = 'orbit.cookieNotice.dismissed';

export default function ConsentBanner() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY)) setShow(true);
    } catch {
      setShow(true);
    }
  }, []);

  if (!show) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* ignore */
    }
    setShow(false);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 p-3 sm:p-4" role="region" aria-label="Cookie notice">
      <div className="mx-auto flex max-w-3xl flex-col items-start gap-3 rounded-2xl border border-ink-200 bg-white/95 p-4 shadow-lift backdrop-blur sm:flex-row sm:items-center sm:justify-between dark:border-ink-800 dark:bg-ink-900/95">
        <p className="text-sm text-ink-600 dark:text-ink-300">
          Orbit uses only essential cookies to keep you signed in — no ads or tracking. See our{' '}
          <Link to="/cookies" className="font-medium text-brand-700 underline decoration-brand-300 underline-offset-2 hover:text-brand-800 dark:text-brand-300 dark:decoration-brand-700">
            Cookie Policy
          </Link>.
        </p>
        <Button size="sm" onClick={dismiss} className="shrink-0">Got it</Button>
      </div>
    </div>
  );
}
