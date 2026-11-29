'use client';
import { useEffect, useRef } from 'react';
import { ItemForm } from './ItemForm';
import type { Item } from '@/lib/types';

export function ItemEditModal({
  projectId,
  item,
  allItems,
  onDone,
  onClose,
}: {
  projectId: string;
  item: Item;
  allItems: Item[];
  onDone(): void;
  onClose(): void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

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

  // How big the item is: 1-3 points easy (green), 4-8 medium (orange), more than 8 hard (red).
  let pointsColor = 'var(--bad)';
  let difficultyLabel = 'Hard';
  if (item.storyPoints <= 3) {
    pointsColor = 'var(--ok)';
    difficultyLabel = 'Easy';
  } else if (item.storyPoints <= 8) {
    pointsColor = 'var(--warn)';
    difficultyLabel = 'Medium';
  }

  // When the form is saved, close the dialog and tell the page to reload.
  function finishAndClose() {
    onClose();
    onDone();
  }

  return (
    <dialog
      ref={dialogRef}
      className="item-edit-dialog"
      onMouseDown={closeWhenBackdropClicked}
      onCancel={onClose}
      data-testid="item-edit-dialog"
    >
      <div className="item-edit-dialog-inner">
        {/* Header */}
        <div className="item-edit-dialog-header">
          <div className="item-edit-dialog-header-left">
            <div className="item-edit-dialog-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
            </div>
            <div>
              <h2 className="item-edit-dialog-title">Edit backlog item</h2>
              <p className="item-edit-dialog-sub">
                <span
                  className="item-edit-dialog-pts-badge"
                  style={{ color: pointsColor, background: `color-mix(in srgb, ${pointsColor} 12%, transparent)`, borderColor: `color-mix(in srgb, ${pointsColor} 30%, transparent)` }}
                >
                  {item.storyPoints} pts · {difficultyLabel}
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

        {/* Body: ItemForm */}
        <div className="item-edit-dialog-body">
          <ItemForm
            projectId={projectId}
            item={item}
            allItems={allItems}
            onDone={finishAndClose}
            onCancel={onClose}
          />
        </div>
      </div>
    </dialog>
  );
}
