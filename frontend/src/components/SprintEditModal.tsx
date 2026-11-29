'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ErrorAlert, Field } from '@/components/ui';
import { getApi } from '@/lib/api';
import { plainErrorMessage } from '@/lib/errors';
import type { Sprint } from '@/lib/types';

export function SprintEditModal({ sprint, onDone, onClose }: {
  sprint: Sprint;
  onDone(): void;
  onClose(): void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(sprint.name);
  const [capacity, setCapacity] = useState(String(sprint.capacity));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Open the dialog when it appears, and close it when it disappears.
  useEffect(() => {
    dialogRef.current?.showModal();
    return () => dialogRef.current?.close();
  }, []);

  // A click on the dark area around the dialog closes it (a click inside the dialog does not).
  function closeWhenBackdropClicked(event: React.MouseEvent<HTMLDialogElement>) {
    if (event.target === dialogRef.current) {
      onClose();
    }
  }

  // Saves the new name and capacity. On success the dialog closes and the page reloads.
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await getApi().updateSprint(sprint.id, { name: name.trim(), capacity: Number(capacity) });
      onClose();
      onDone();
    } catch (err) {
      setError(plainErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="item-edit-dialog"
      onMouseDown={closeWhenBackdropClicked}
      onCancel={onClose}
      data-testid="sprint-edit-dialog"
    >
      <div className="item-edit-dialog-inner">
        {/* Header */}
        <div className="item-edit-dialog-header">
          <div className="item-edit-dialog-header-left">
            <div className="item-edit-dialog-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
            </div>
            <div>
              <h2 className="item-edit-dialog-title">Edit sprint</h2>
              <p className="item-edit-dialog-sub">
                <span
                  className="item-edit-dialog-pts-badge"
                  style={{ color: 'var(--brand-text)', background: 'var(--brand-soft)', borderColor: 'color-mix(in srgb, var(--brand) 30%, transparent)' }}
                >
                  {sprint.capacity} pts capacity
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            className="item-edit-dialog-close"
            onClick={onClose}
            aria-label="Close"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="item-edit-dialog-body">
          <ErrorAlert message={error} testId="sprint-error" />
          <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <Field id="edit-sprint-name" label="Sprint name">
              <input
                id="edit-sprint-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                data-testid="sprint-name"
                autoFocus
              />
            </Field>
            <Field id="edit-sprint-cap" label="Capacity (story points)">
              <input
                id="edit-sprint-cap"
                type="number"
                min={1}
                required
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                data-testid="sprint-capacity"
              />
            </Field>
            <div style={{ display: 'flex', gap: '0.6rem', paddingTop: '0.25rem' }}>
              <button type="button" className="item-edit-cancel-btn" onClick={onClose} disabled={busy}>Cancel</button>
              <button type="submit" className="item-edit-save-btn" disabled={busy} data-testid="sprint-save">
                {busy ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </dialog>
  );
}
