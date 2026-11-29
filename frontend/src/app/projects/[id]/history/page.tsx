'use client';
import { useParams } from 'next/navigation';
import { ChainReferences, ResultsPanel } from '@/components/ResultsPanel';
import { ErrorAlert, Loading } from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { getApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { HistoryEntry } from '@/lib/types';

// Governance history: every finalised proposal with its decision and the blockchain references.
export default function HistoryPage() {
  const { id } = useParams<{ id: string }>();
  const history = useLoad(() => getApi().getHistory(id), [id]);

  // The finalised proposals (an empty list while loading).
  let entries: HistoryEntry[] = [];
  if (history.data) {
    entries = history.data;
  }

  // The totals over all decisions: story points and number of items planned.
  let totalPoints = 0;
  let totalItems = 0;
  for (const entry of entries) {
    totalPoints += entry.decision.totalPoints;
    totalItems += entry.decision.selected.length;
  }

  // "1 decision" or "3 decisions", "1 item" or "3 items"
  let decisionWord = 'decisions';
  if (entries.length === 1) {
    decisionWord = 'decision';
  }
  let itemWord = 'items';
  if (totalItems === 1) {
    itemWord = 'item';
  }

  return (
    <>
      <div className="backlog-header">
        <div>
          <h2 className="page-section-title">Governance history</h2>
          <p className="page-section-sub">
            {entries.length > 0
              ? 'Decisions finalised on the blockchain, newest first.'
              : 'Decisions that were finalised on the blockchain, newest first.'}
          </p>
        </div>
      </div>

      {entries.length > 0 && (
        <div className="backlog-stats">
          <span className="backlog-stat-chip" style={{ color: 'var(--brand-text)', background: 'var(--brand-soft)' }}>
            ● {entries.length} {decisionWord}
          </span>
          <span className="backlog-stat-chip" style={{ color: 'var(--ok-text)', background: 'var(--ok-soft)' }}>
            ● {totalItems} {itemWord} planned
          </span>
          <span className="backlog-stat-chip" style={{ color: 'var(--muted)', background: 'var(--surface-2)' }}>
            ● {totalPoints} story points
          </span>
        </div>
      )}

      {history.loading && <Loading />}
      <ErrorAlert message={history.error} />

      {history.data?.length === 0 && (
        <div className="inner-empty" data-testid="empty-state">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
          <p>No proposal has been finalised yet.</p>
          <p className="muted small">Finalised decisions will appear here with their blockchain references.</p>
        </div>
      )}

      <ul className="hist-list" data-testid="history-list">
        {entries.map((entry, index) => {
          const d = entry.decision; // the decision of this proposal
          const chosen = [...d.selected].sort((a, b) => a.order - b.order); // the sprint items in build order

          // How full the sprint is, as a percentage (never more than 100).
          let percent = 0;
          if (d.capacity > 0) {
            percent = Math.min(100, (d.totalPoints / d.capacity) * 100);
          }

          let chosenTitles = 'nothing selected';
          if (chosen.length > 0) {
            chosenTitles = chosen.map((item) => item.title).join(', ');
          }
          return (
            <li
              key={d.proposalId ?? entry.id}
              className="proposal-card hist-card"
              data-testid="history-entry"
              style={{ '--proposal-accent': 'var(--brand)' } as React.CSSProperties}
            >
              <div className="proposal-card-band">
                <div className="proposal-num-badge">#{entries.length - index}</div>
                <div className="proposal-band-icon" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                </div>
                <span className="hist-date">{formatDateTime(d.createdAt)}</span>
                <span className="badge ok">Finalised</span>
              </div>

              <div className="proposal-card-body">
                <h3 className="proposal-card-title" data-testid="history-title">{entry.title}</h3>

                <div className="hist-plan">
                  <div className="hist-plan-head">
                    <span className="hist-plan-label">Sprint plan</span>
                    <span className="hist-plan-points"><strong>{d.totalPoints}</strong> of {d.capacity} points</span>
                  </div>
                  <div className="meter hist-meter" role="img" aria-label={`${d.totalPoints} of ${d.capacity} story points used`}>
                    <span style={{ width: `${percent}%` }} />
                  </div>
                  <p className="hist-plan-items" data-testid="history-summary">
                    Sprint plan: {chosenTitles} ({d.totalPoints} of {d.capacity} points).
                  </p>
                  {chosen.length > 0 && (
                    <ol className="hist-chips" aria-hidden="true">
                      {chosen.map((s) => (
                        <li key={s.itemId} className="hist-chip">
                          <span className="hist-chip-num">{s.order}</span>
                          {s.title}
                          <span className="hist-chip-pts">{s.storyPoints}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                <div className="hist-section-label">Blockchain record</div>
                <ChainReferences decision={d} createTxHash={entry.createTxHash} />

                <details className="hist-details">
                  <summary data-testid="history-toggle">
                    <svg className="hist-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                    Show votes, ranking and reasons
                  </summary>
                  <div className="hist-details-body">
                    <ResultsPanel proposal={entry} decision={d} hideReferences />
                  </div>
                </details>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
