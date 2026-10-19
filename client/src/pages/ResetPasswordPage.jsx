import { useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import Input from '../components/ui/Input.jsx';
import Button from '../components/ui/Button.jsx';
import AuthLayout from '../components/layout/AuthLayout.jsx';

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, password });
      navigate('/login');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Set a new password" subtitle="Choose a strong password">
      <form onSubmit={submit} className="space-y-4">
        {error && <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        {!token && <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">Missing reset token.</div>}
        <Input label="New password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" className="w-full" disabled={loading || !token}>{loading ? 'Updating…' : 'Update password'}</Button>
      </form>
      <p className="mt-4 text-center text-sm text-ink-500">
        <Link to="/login" className="text-brand-600 hover:underline">Back to sign in</Link>
      </p>
    </AuthLayout>
  );
}
