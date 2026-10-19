import { createContext, useContext, useMemo, useState } from 'react';

const TaskUIContext = createContext(null);

export function TaskUIProvider({ children }) {
  const [openTaskId, setOpenTaskId] = useState(null);
  const [quickCreate, setQuickCreate] = useState(null);

  const value = useMemo(() => ({
    openTaskId,
    openTask: (id) => setOpenTaskId(id),
    closeTask: () => setOpenTaskId(null),
    quickCreate,
    openQuickCreate: (projectId, opts = {}) => setQuickCreate({ projectId, ...opts }),
    closeQuickCreate: () => setQuickCreate(null),
    registerOpeners: null,
  }), [openTaskId, quickCreate]);

  return <TaskUIContext.Provider value={value}>{children}</TaskUIContext.Provider>;
}

export function useTaskUI() {
  const ctx = useContext(TaskUIContext);
  if (!ctx) throw new Error('useTaskUI must be used within TaskUIProvider');
  return ctx;
}
