import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useWorkspaces } from '../features/workspaces/WorkspaceContext.jsx';
import Button from '../components/ui/Button.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';

export default function InviteAcceptPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { refresh, setCurrent } = useWorkspaces();
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    api.get(`/invitations/${token}`)
      .then((d) => setInvite(d.invitation))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  const accept = async () => {
    setAccepting(true);
    try {
      const d = await api.post(`/invitations/${token}/accept`);
      await refresh();
      setCurrent(d.workspace.id);
      navigate('/');
    } catch (e) {
      setError(e.message);
      setAccepting(false);
    }
  };

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl border border-ink-200 bg-white p-6 text-center dark:border-ink-800 dark:bg-ink-900">
        {loading && <Spinner className="mx-auto h-8 w-8" />}
        {error && <ErrorState title="Invitation error" description={error} />}
        {invite && (
          <>
            <h1 className="text-lg font-semibold">Join {invite.workspace.name}</h1>
            <p className="mt-2 text-sm text-ink-500">You were invited as <strong>{invite.role}</strong> to {invite.email}.</p>
            <Button className="mt-4" onClick={accept} disabled={accepting}>{accepting ? 'Joining…' : 'Accept invitation'}</Button>
          </>
        )}
      </div>
    </div>
  );
}
