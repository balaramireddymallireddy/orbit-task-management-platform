import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import Input from '../components/ui/Input.jsx';
import Button from '../components/ui/Button.jsx';
import AuthLayout from '../components/layout/AuthLayout.jsx';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try { await api.post('/auth/forgot-password', { email }); } finally {
      setSent(true);
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Reset your password" subtitle="We'll send a reset link if the account exists">
      {sent ? (
        <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
          If that account exists, a reset link has been sent. (Email delivery requires a configured provider.)
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Input label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" className="w-full" disabled={loading}>{loading ? 'Sending…' : 'Send reset link'}</Button>
        </form>
      )}
      <p className="mt-4 text-center text-sm text-ink-500">
        <Link to="/login" className="text-brand-600 hover:underline">Back to sign in</Link>
      </p>
    </AuthLayout>
  );
}
