// Shared UI primitives: alerts, badges, form fields, page headers, and loading/empty states.
import type { ReactNode } from 'react';

export type Tone = 'neutral' | 'info' | 'ok' | 'warn' | 'bad';

type AlertKind = 'error' | 'success' | 'info' | 'warning';

export function Alert({ kind = 'info', children, testId }: { kind?: AlertKind; children: ReactNode; testId?: string }) {
  let role = 'status';
  if (kind === 'error') {
    role = 'alert';
  }

  return (
    <div className={`alert ${kind}`} role={role} data-testid={testId}>
      {children}
    </div>
  );
}

export function ErrorAlert({ message, testId = 'error-message' }: { message: string | null | undefined; testId?: string }) {
  if (!message) {
    return null;
  }
  return (
    <Alert kind="error" testId={testId}>
      {message}
    </Alert>
  );
}

export function Badge({ tone = 'neutral', children, testId }: { tone?: Tone; children: ReactNode; testId?: string }) {
  return (
    <span className={`badge ${tone}`} data-testid={testId}>
      {children}
    </span>
  );
}

// `id` must match the wrapped input element so the label is bound to it.
export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && (
        <div className="hint" id={`${id}-hint`}>
          {hint}
        </div>
      )}
    </div>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head row spread">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function Loading({ text = 'Loading…' }: { text?: string }) {
  return (
    <p role="status" className="muted" data-testid="loading" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
      <span className="loading-spinner" aria-hidden="true" />
      {text}
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="muted" data-testid="empty-state" style={{ padding: '1.5rem 0', textAlign: 'center' }}>
      {children}
    </p>
  );
}
