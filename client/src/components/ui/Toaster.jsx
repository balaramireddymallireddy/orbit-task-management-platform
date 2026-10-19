import { createContext, useCallback, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';

const ToastContext = createContext(() => {});
const tones = {
  success: 'bg-emerald-600',
  error: 'bg-red-600',
  info: 'bg-ink-800',
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const toast = useCallback((message, tone = 'info', duration = 3500) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), duration);
  }, []);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      {createPortal(
        <div aria-live="polite" className="fixed bottom-20 right-3 z-[60] flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2 lg:bottom-4 lg:right-4">
          {toasts.map((t) => (
            <div key={t.id} role="status" className={clsx('rounded-xl px-4 py-2.5 text-sm font-medium text-white shadow-lift', tones[t.tone])}>
              {t.message}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
