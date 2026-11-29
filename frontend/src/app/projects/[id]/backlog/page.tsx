'use client';
import React from 'react';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ItemForm } from '@/components/ItemForm';
import { ItemEditModal } from '@/components/ItemEditModal';
import { ErrorAlert, Loading } from '@/components/ui';
import { useProject } from '@/context/ProjectContext';
import { useLoad } from '@/hooks/useLoad';
import { getApi } from '@/lib/api';
import { plainErrorMessage } from '@/lib/errors';
import type { Item } from '@/lib/types';

function DeleteConfirmDialog({ title, busy, onConfirm, onCancel }: {
  title: string; busy: boolean; onConfirm(): void; onCancel(): void;
}) {
  return (
    <div className="delete-confirm-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="delete-confirm-dialog" role="alertdialog" aria-modal="true">
        <div className="delete-confirm-icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/>
            <path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>
          </svg>
        </div>
        <h3 className="delete-confirm-title">Delete item?</h3>
        <p className="delete-confirm-body">
          <strong>"{title}"</strong> will be permanently removed from the backlog. This cannot be undone.
        </p>
        <div className="delete-confirm-actions">
          <button type="button" className="delete-confirm-cancel" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="delete-confirm-ok" onClick={onConfirm} disabled={busy} data-testid="delete-confirm">
            {busy ? 'Deleting…' : 'Yes, delete'}
          </button>
        </div>
      </div>
    </div>
  );
}

// How big an item is, by its story points: 1-3 easy, 4-8 medium, more than 8 hard.
type Difficulty = 'easy' | 'medium' | 'hard';

function difficultyOf(storyPoints: number): Difficulty {
  if (storyPoints <= 3) {
    return 'easy';
  }
  if (storyPoints <= 8) {
    return 'medium';
  }
  return 'hard';
}

// The colour of an item: green for easy, orange for medium, red for hard.
function pointsColor(storyPoints: number): string {
  const difficulty = difficultyOf(storyPoints);
  if (difficulty === 'easy') {
    return 'var(--ok-text)';
  }
  if (difficulty === 'medium') {
    return 'var(--warn)';
  }
  return 'var(--bad)';
}

// "Easy", "Medium" or "Hard"
function pointsLabel(storyPoints: number): string {
  const difficulty = difficultyOf(storyPoints);
  if (difficulty === 'easy') {
    return 'Easy';
  }
  if (difficulty === 'medium') {
    return 'Medium';
  }
  return 'Hard';
}

export default function BacklogPage() {
  const { id } = useParams<{ id: string }>();
  const { isPm } = useProject();
  const items = useLoad(() => getApi().listItems(id), [id]);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletePending, setDeletePending] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // The person confirmed the deletion in the dialog.
  async function confirmDelete() {
    if (!deletePending) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await getApi().deleteItem(deletePending.id);
      await items.reload();
      setDeletePending(null);
    } catch (err) {
      setError(plainErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  // The items (an empty list while loading).
  let list: Item[] = [];
  if (items.data) {
    list = items.data;
  }

  // The title of an item, found by its id (used to show what an item needs first).
  function titleOf(itemId: string): string {
    const found = list.find((candidate) => candidate.id === itemId);
    if (found) {
      return found.title;
    }
    return 'Unknown';
  }

  // Total story points and how many items are easy, medium and hard.
  let total = 0;
  let easy = 0;
  let medium = 0;
  let hard = 0;
  for (const item of list) {
    total += item.storyPoints;
    const difficulty = difficultyOf(item.storyPoints);
    if (difficulty === 'easy') {
      easy += 1;
    } else if (difficulty === 'medium') {
      medium += 1;
    } else {
      hard += 1;
    }
  }

  let itemCountText = `${list.length} items`;
  if (list.length === 1) {
    itemCountText = `${list.length} item`;
  }

  return (
    <>
      {/* Delete confirm dialog */}
      {deletePending && (
        <DeleteConfirmDialog
          title={deletePending.title}
          busy={deleting}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeletePending(null)}
        />
      )}

      {/* Edit modal */}
      {editingItem && (
        <ItemEditModal
          projectId={id}
          item={editingItem}
          allItems={list}
          onDone={async () => { setEditingItem(null); await items.reload(); }}
          onClose={() => setEditingItem(null)}
        />
      )}

      {/* Header + stats */}
      <div className="backlog-header">
        <div>
          <h2 className="page-section-title">Backlog</h2>
          <p className="page-section-sub">{itemCountText} · {total} story points</p>
        </div>
        {isPm && (
          <button
            className={`backlog-add-btn${showForm ? ' backlog-add-btn-active' : ''}`}
            onClick={() => setShowForm((v) => !v)}
            data-testid="item-add-toggle"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {showForm
                ? <path d="M18 6L6 18M6 6l12 12"/>
                : <><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></>
              }
            </svg>
            {showForm ? 'Cancel' : 'Add item'}
          </button>
        )}
      </div>

      {/* Quick stats strip */}
      {list.length > 0 && (
        <div className="backlog-stats">
          <span className="backlog-stat-chip backlog-stat-total">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2"/></svg>
            {total} pts total
          </span>
          {easy > 0   && <span className="backlog-stat-chip" style={{ color: 'var(--ok-text)',  background: 'var(--ok-soft)'   }}>● {easy} easy</span>}
          {medium > 0 && <span className="backlog-stat-chip" style={{ color: 'var(--warn)', background: 'var(--warn-soft)' }}>● {medium} medium</span>}
          {hard > 0   && <span className="backlog-stat-chip" style={{ color: 'var(--bad)',  background: 'var(--bad-soft)'  }}>● {hard} hard</span>}
        </div>
      )}

      {/* Add form (collapsible) */}
      {isPm && showForm && (
        <div className="backlog-form-panel" aria-labelledby="add-item">
          <div className="backlog-form-header">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>
            <h2 id="add-item" className="backlog-form-title">New backlog item</h2>
          </div>
          <ItemForm projectId={id} allItems={list} onDone={async () => { await items.reload(); setShowForm(false); }} />
        </div>
      )}

      {items.loading && <Loading />}
      <ErrorAlert message={items.error} />
      <ErrorAlert message={error} testId="backlog-error" />

      {items.data && list.length === 0 && (
        <div className="inner-empty" data-testid="empty-state">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2"/>
          </svg>
          <p>The backlog is empty.</p>
          <p className="muted small">Use the "Add item" button above to get started.</p>
        </div>
      )}

      <ul className="backlog-list" data-testid="item-list">
        {list.map((item, idx) => {
          const color = pointsColor(item.storyPoints);
          const difficulty = difficultyOf(item.storyPoints);
          const diffLabel = pointsLabel(item.storyPoints);
          return (
            <li key={item.id} data-testid="item-row" className="backlog-item" data-difficulty={difficulty}>
              {/* story points circle */}
              <div
                className="backlog-pts-circle"
                style={{ '--pts-color': color } as React.CSSProperties}
                data-testid="item-story-points"
              >
                <span className="backlog-pts-circle-num">{item.storyPoints}</span>
                <span className="backlog-pts-circle-label">pts</span>
              </div>

              {/* main content */}
              <div className="backlog-item-content">
                <h3 className="backlog-item-title" data-testid="item-name">{item.title}</h3>
                {item.description && <p className="backlog-item-desc">{item.description}</p>}
                <div className="backlog-item-footer">
                  <span className="backlog-item-idx">#{idx + 1}</span>
                  <span
                    className="backlog-diff-badge"
                    style={{ color, background: `color-mix(in srgb, ${color} 12%, transparent)`, borderColor: `color-mix(in srgb, ${color} 28%, transparent)` }}
                  >
                    {diffLabel}
                  </span>
                  {item.dependsOn.length > 0 && (
                    <div className="backlog-item-deps" data-testid="item-dependencies">
                      <span className="backlog-deps-label">Needs first:</span>{' '}
                      {item.dependsOn.map((depId) => (
                        <span key={depId} className="backlog-dep-chip">{titleOf(depId)}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* actions */}
              {isPm && (
                <div className="backlog-item-actions">
                  <button type="button" className="backlog-action-btn" onClick={() => setEditingItem(item)} data-testid="item-edit" title="Edit">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                  </button>
                  <button type="button" className="backlog-action-btn backlog-action-btn-danger" onClick={() => setDeletePending({ id: item.id, title: item.title })} data-testid="item-delete" title="Delete">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
