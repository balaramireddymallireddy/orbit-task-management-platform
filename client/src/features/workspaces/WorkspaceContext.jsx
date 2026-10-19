import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from '../../lib/api.js';
import { useAuth } from '../auth/AuthContext.jsx';

const WorkspaceContext = createContext(null);

export function WorkspaceProvider({ children }) {
  const { user } = useAuth();
  const [workspaces, setWorkspaces] = useState([]);
  const [currentId, setCurrentId] = useState(() => localStorage.getItem('currentWorkspaceId'));
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!user) { setWorkspaces([]); setLoading(false); return; }
    setLoading(true);
    try {
      const d = await api.get('/workspaces');
      setWorkspaces(d.workspaces);
      setCurrentId((prev) => {
        if (prev && d.workspaces.some((w) => w.id === prev)) return prev;
        const next = d.workspaces[0]?.id || null;
        if (next) localStorage.setItem('currentWorkspaceId', next);
        return next;
      });
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { refresh(); }, [refresh]);

  const setCurrent = useCallback((id) => {
    setCurrentId(id);
    if (id) localStorage.setItem('currentWorkspaceId', id);
  }, []);

  const current = workspaces.find((w) => w.id === currentId) || null;

  return (
    <WorkspaceContext.Provider value={{ workspaces, current, currentId, setCurrent, refresh, loading }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspaces() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspaces must be used within WorkspaceProvider');
  return ctx;
}
