'use client';
import { useParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ErrorAlert, Field, Loading } from '@/components/ui';
import { SprintEditModal } from '@/components/SprintEditModal';
import { useProject } from '@/context/ProjectContext';
import { useLoad } from '@/hooks/useLoad';
import { getApi } from '@/lib/api';
import { plainErrorMessage } from '@/lib/errors';
import type { Sprint } from '@/lib/types';

function SprintCard({ sprint, index, canEdit, onSaved }: { sprint: Sprint; index: number; canEdit: boolean; onSaved(): void }) {
  const [editOpen, setEditOpen] = useState(false);

  // The bar shows the capacity compared with a 60-point reference sprint (at most 100%).
  const pct = Math.min(100, Math.round((sprint.capacity / 60) * 100));

  // Red when the sprint is almost the size of the reference, orange when it is big, blue otherwise.
  let barColor = 'var(--brand)';
  let percentTextColor = 'var(--brand-text)'; // the number is text, so it uses the readable version of the colour
  if (pct >= 90) {
    barColor = 'var(--bad)';
    percentTextColor = 'var(--bad)';
  } else if (pct >= 70) {
    barColor = 'var(--warn)';
    percentTextColor = 'var(--warn)';
  }

  return (
    <>
      {editOpen && (
        <SprintEditModal
          sprint={sprint}
          onDone={onSaved}
          onClose={() => setEditOpen(false)}
        />
      )}

      <li className="sprint-card" data-testid="sprint-row">
        {/* top gradient band */}
        <div className="sprint-card-band">
          <div className="sprint-num-badge">S{index + 1}</div>
          <div className="sprint-band-icon" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
            </svg>
          </div>
          {canEdit && (
            <button type="button" className="sprint-edit-btn" onClick={() => setEditOpen(true)} data-testid="sprint-edit" title="Edit sprint">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
            </button>
          )}
        </div>

        {/* body */}
        <div className="sprint-card-body">
          <h3 className="sprint-name" data-testid="sprint-name-text">{sprint.name}</h3>

          <div className="sprint-cap-row">
            <span className="sprint-cap-num" data-testid="sprint-capacity-text">{sprint.capacity}</span>
            <span className="sprint-cap-unit">story points</span>
          </div>

          <div className="sprint-bar-wrap">
            <div className="sprint-bar-track">
              <div className="sprint-bar-fill" style={{ width: `${pct}%`, background: barColor }} />
            </div>
            <span className="sprint-bar-pct" style={{ color: percentTextColor }}>{pct}%</span>
          </div>
          <p className="sprint-cap-hint">of a 60-point reference sprint</p>
        </div>
      </li>
    </>
  );
}

export default function SprintsPage() {
  const { id } = useParams<{ id: string }>();
  const { isPm } = useProject();
  const sprints = useLoad(() => getApi().listSprints(id), [id]);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState('20');
  const [error, setError] = useState<string | null>(null);

  // The Project Manager adds a sprint.
  async function create(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await getApi().createSprint(id, { name: name.trim(), capacity: Number(capacity) });
      setName('');
      setShowForm(false);
      await sprints.reload();
    } catch (err) {
      setError(plainErrorMessage(err));
    }
  }

  // The sprints (an empty list while loading).
  let list: Sprint[] = [];
  if (sprints.data) {
    list = sprints.data;
  }

  let totalCapacity = 0;
  for (const sprint of list) {
    totalCapacity += sprint.capacity;
  }

  // The line under the title: a summary, or a hint when there are no sprints yet.
  let subtitle = 'Plan your sprints and set story-point capacity.';
  if (list.length > 0) {
    let sprintWord = 'sprints';
    if (list.length === 1) {
      sprintWord = 'sprint';
    }
    subtitle = `${list.length} ${sprintWord} · ${totalCapacity} pts total capacity`;
  }

  return (
    <>
      {/* Header */}
      <div className="backlog-header">
        <div>
          <h2 className="page-section-title">Sprints</h2>
          <p className="page-section-sub">{subtitle}</p>
        </div>
        {isPm && (
          <button
            className={`backlog-add-btn${showForm ? ' backlog-add-btn-active' : ''}`}
            onClick={() => setShowForm((v) => !v)}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {showForm
                ? <path d="M18 6L6 18M6 6l12 12"/>
                : <><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></>
              }
            </svg>
            {showForm ? 'Cancel' : 'Add sprint'}
          </button>
        )}
      </div>

      {/* Add form */}
      {isPm && showForm && (
        <div className="backlog-form-panel" aria-labelledby="add-sprint-title">
          <div className="backlog-form-header">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
            </svg>
            <h2 id="add-sprint-title" className="backlog-form-title">New sprint</h2>
          </div>
          <div style={{ padding: '0 1.1rem 1.1rem' }}>
            <ErrorAlert message={error} testId="sprint-form-error" />
            <form onSubmit={create}>
              <div className="grid two">
                <Field id="new-sprint-name" label="Sprint name">
                  <input id="new-sprint-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} data-testid="new-sprint-name" placeholder="e.g. Sprint 1" />
                </Field>
                <Field id="new-sprint-capacity" label="Capacity (story points)">
                  <input id="new-sprint-capacity" type="number" min={1} required value={capacity} onChange={(e) => setCapacity(e.target.value)} data-testid="new-sprint-capacity" />
                </Field>
              </div>
              <button type="submit" className="btn" data-testid="sprint-create">Add sprint</button>
            </form>
          </div>
        </div>
      )}

      {sprints.loading && <Loading />}
      <ErrorAlert message={sprints.error} />

      {sprints.data?.length === 0 && (
        <div className="inner-empty">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
          </svg>
          <p>No sprints yet.</p>
          <p className="muted small">Use the "Add sprint" button above to get started.</p>
        </div>
      )}

      <ul className="sprint-grid" data-testid="sprint-list">
        {list.map((s, i) => (
          <SprintCard key={s.id} sprint={s} index={i} canEdit={isPm} onSaved={() => void sprints.reload()} />
        ))}
      </ul>
    </>
  );
}
