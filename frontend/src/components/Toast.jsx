import { createContext, useCallback, useContext, useState } from 'react';
import { CircleCheck, CircleX, TriangleAlert } from 'lucide-react';

const TOAST_ICONS = { success: CircleCheck, warn: TriangleAlert, error: CircleX };

const ToastContext = createContext(() => {});

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  // toast('Saved')  |  toast('Stock is low', 'warn')  |  toast('Failed', 'error')
  const toast = useCallback((message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list, { id, message, type }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4500);
  }, []);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => {
          const Icon = TOAST_ICONS[t.type] || CircleCheck;
          return (
            <div key={t.id} className={`toast toast-${t.type}`}>
              <Icon size={19} aria-hidden="true" />
              <span>{t.message}</span>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
