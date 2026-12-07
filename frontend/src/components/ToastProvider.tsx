import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Button, Toast, ToastContainer } from 'react-bootstrap';

interface ToastOptions {
  message: string;
  variant?: 'dark' | 'danger' | 'success';
  action?: { label: string; onClick: () => void };
}

interface ToastItem extends ToastOptions {
  id: number;
}

const ToastContext = createContext<((options: ToastOptions) => void) | null>(null);
let nextId = 1;

/** Bottom-center toasts with an optional action (e.g. Undo). Announced politely to screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const notify = useCallback((options: ToastOptions) => {
    setToasts((list) => [...list.slice(-2), { ...options, id: nextId++ }]);
  }, []);

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <ToastContainer position="bottom-center" className="p-3 position-fixed" style={{ zIndex: 1090 }} aria-live="polite">
        {toasts.map((t) => (
          <Toast
            key={t.id}
            onClose={() => dismiss(t.id)}
            delay={t.action ? 8000 : 5000}
            autohide
            bg={t.variant ?? 'dark'}
            role="status"
            aria-live="polite"
            className="app-toast"
          >
            <Toast.Body className="d-flex align-items-center gap-3 text-white">
              <span className="flex-grow-1">{t.message}</span>
              {t.action && (
                <Button
                  variant="link"
                  className="p-0 text-white fw-semibold"
                  onClick={() => {
                    t.action!.onClick();
                    dismiss(t.id);
                  }}
                >
                  {t.action.label}
                </Button>
              )}
              <button type="button" className="btn-close btn-close-white" aria-label="Dismiss" onClick={() => dismiss(t.id)} />
            </Toast.Body>
          </Toast>
        ))}
      </ToastContainer>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
