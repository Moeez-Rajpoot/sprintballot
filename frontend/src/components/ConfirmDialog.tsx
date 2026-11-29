'use client';
// A pop-up that asks "are you sure?" before something that cannot be undone. It replaces the browser's own confirm box,
// which cannot be styled. Escape or a click outside cancels. The focus starts on the safe button (Cancel), stays inside
// the dialog while it is open and goes back to where it was when it closes.
import { useEffect, useId, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';

interface Props {
  open: boolean;
  title: ReactNode;
  children: ReactNode;          // the explanation
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;             // red confirm button, for deleting things
  busy?: boolean;               // while the action runs: buttons are disabled
  onConfirm: () => void;
  onCancel: () => void;
  testId?: string;
}

export function ConfirmDialog({ open, title, children, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false, busy = false, onConfirm, onCancel, testId = 'confirm-dialog' }: Props) {
  const titleId = useId();
  const bodyId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  // When the dialog opens, put the cursor on the safe button ("Cancel").
  // When it closes, give the cursor back to what the person was using before.
  useEffect(() => {
    if (!open) {
      return;
    }
    const before = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => {
      before?.focus?.();
    };
  }, [open]);

  if (!open) {
    return null;
  }

  // Keyboard: Escape closes the dialog, and Tab only moves between the two buttons.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (!busy) {
        onCancel();
      }
      return;
    }

    if (event.key !== 'Tab') {
      return;
    }

    const first = cancelRef.current;
    const last = confirmRef.current;
    if (!first || !last) {
      return;
    }

    // Tab on the last button goes back to the first one, and the other way round with Shift+Tab.
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // Clicking the dark area around the dialog closes it (unless it is busy).
  function onBackdropClick(event: MouseEvent<HTMLDivElement>) {
    const clickedTheBackdrop = event.target === event.currentTarget;
    if (clickedTheBackdrop && !busy) {
      onCancel();
    }
  }

  return (
    <div className="confirm-backdrop" data-testid={`${testId}-backdrop`} onMouseDown={onBackdropClick} onKeyDown={onKeyDown}>
      <div className={`confirm-dialog${danger ? ' confirm-danger' : ''}`} role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={bodyId} data-testid={testId}>
        <div className="confirm-head">
          <span className="confirm-icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {danger
                ? <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m4 5v6m6-6v6" />
                : <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8.5h.01" /></>}
            </svg>
          </span>
          <h2 className="confirm-title" id={titleId}>{title}</h2>
        </div>
        <div className="confirm-body" id={bodyId}>{children}</div>
        <div className="confirm-actions">
          <button type="button" className="btn secondary" ref={cancelRef} onClick={onCancel} disabled={busy} data-testid={`${testId}-cancel`}>{cancelLabel}</button>
          <button type="button" className={`btn${danger ? ' danger' : ''}`} ref={confirmRef} onClick={onConfirm} disabled={busy} data-testid={`${testId}-confirm`}>
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
