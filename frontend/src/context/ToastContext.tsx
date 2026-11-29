'use client';
// Small pop-up notifications ("toasts"). They appear in the top right corner, fade away by themselves
// and can be closed with the button. Errors are announced to screen readers right away.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export type ToastKind = 'error' | 'success' | 'info' | 'warning';

export interface ToastInput {
  id?: string;          // a toast with the same id is replaced, so the same message never stacks up
  kind?: ToastKind;
  title?: ReactNode;
  message: ReactNode;
  testId?: string;
  duration?: number;    // milliseconds, 0 keeps it until it is closed
}

interface ToastItem extends ToastInput { id: string; kind: ToastKind }
interface ToastApi { show(input: ToastInput): string; dismiss(id: string): void }

const DEFAULT_DURATION: Record<ToastKind, number> = { error: 10000, warning: 8000, success: 5000, info: 6000 };
const AFTER_HOVER = 3000;

const NOOP: ToastApi = { show: () => '', dismiss: () => {} };
const ToastContext = createContext<ToastApi>(NOOP);

const ICONS: Record<ToastKind, ReactNode> = {
  error: <path d="M12 8v5m0 3.5h.01M10.3 3.9L2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />,
  warning: <path d="M12 8v5m0 3.5h.01M10.3 3.9L2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />,
  success: <path d="M20 6L9 17l-5-5" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8.5h.01" /></>,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const counter = useRef(0);

  // Stops the timer that would close a message by itself.
  function clearTimer(id: string) {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }

  // Closes one message.
  const dismiss = useCallback((id: string) => {
    clearTimer(id);
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  // Closes the message by itself after `ms` milliseconds (0 means: stay until the person closes it).
  const schedule = useCallback(
    (id: string, ms: number) => {
      clearTimer(id);
      if (ms > 0) {
        const timer = setTimeout(() => dismiss(id), ms);
        timers.current.set(id, timer);
      }
    },
    [dismiss],
  );

  // Shows a message. A message with the same id replaces the old one. Returns the id.
  const show = useCallback(
    (input: ToastInput) => {
      let id = input.id;
      if (!id) {
        counter.current = counter.current + 1;
        id = `toast-${counter.current}`;
      }
      const kind = input.kind ?? 'info';

      const newToast = { ...input, id: id, kind: kind };
      setToasts((list) => [...list.filter((toast) => toast.id !== id), newToast]);

      schedule(id, input.duration ?? DEFAULT_DURATION[kind]);
      return id;
    },
    [schedule],
  );

  // When the page closes, stop all the timers.
  useEffect(() => {
    const allTimers = timers.current;
    return () => {
      allTimers.forEach((timer) => clearTimeout(timer));
      allTimers.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(() => ({ show: show, dismiss: dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-viewport" role="region" aria-label="Notifications">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast toast-${t.kind}`}
            role={t.kind === 'error' ? 'alert' : 'status'}
            data-testid={t.testId ?? 'toast'}
            onMouseEnter={() => clearTimer(t.id)}
            onMouseLeave={() => schedule(t.id, t.duration === 0 ? 0 : AFTER_HOVER)}
          >
            <svg className="toast-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {ICONS[t.kind]}
            </svg>
            <div className="toast-body">
              {t.title && <div className="toast-title">{t.title}</div>}
              <div className="toast-message">{t.message}</div>
            </div>
            <button type="button" className="toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss notification" data-testid="toast-close">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// Outside a ToastProvider (a component shown on its own in a test) the calls do nothing.
export function useToast(): ToastApi {
  return useContext(ToastContext);
}
