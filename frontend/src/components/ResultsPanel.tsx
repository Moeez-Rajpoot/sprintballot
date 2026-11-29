// The result of a proposal: vote counts, ranking, the sprint backlog and why each item was added or skipped.
import type { ReactNode } from 'react';
import type { Decision, Proposal } from '@/lib/types';
import { SELECT_LABELS, SKIP_LABELS, countsAsList, formatDateTime } from '@/lib/format';
import { Badge } from './ui';

// The settings shared by all the small icons in this file.
const svgProps = {
  width: 15,
  height: 15,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

// A heading for a part of the results, with an icon and an optional hint.
function SectionTitle({ icon, children, hint }: { icon: ReactNode; children: ReactNode; hint?: string }) {
  return (
    <div className="rs-section">
      <h3 className="rs-h3">
        <span className="rs-h3-icon">{icon}</span>
        {children}
      </h3>
      {hint && <p className="rs-hint">{hint}</p>}
    </div>
  );
}

// A table with the votes of every item, and a bar for each.
export function VoteCounts({ proposal }: { proposal: Proposal }) {
  const counts = countsAsList(proposal.counts, proposal.candidates);
  if (!counts) {
    return null;
  }

  const highestVotes = Math.max(...counts);
  const barScale = Math.max(1, ...counts); // the longest bar is the item with most votes (at least 1, to avoid dividing by zero)

  return (
    <div className="table-wrap">
      <table data-testid="vote-counts" className="rs-table">
        <caption className="sr-only">Votes per item</caption>
        <thead>
          <tr>
            <th>Item</th>
            <th className="num">Votes</th>
            <th aria-hidden="true"></th>
          </tr>
        </thead>
        <tbody>
          {proposal.candidates.map((candidate, index) => {
            let votes = counts[index];
            if (votes === undefined || votes === null) {
              votes = 0;
            }

            // The item (or items) with the most votes is highlighted, but only when it has at least one vote.
            let rowClass: string | undefined = undefined;
            if (votes > 0 && votes === highestVotes) {
              rowClass = 'rs-row--top';
            }

            return (
              <tr key={candidate.itemId} data-testid="count-row" data-title={candidate.title} className={rowClass}>
                <td className="rs-item-cell">{candidate.title}</td>
                <td className="num" data-testid="count-votes">
                  <strong>{votes}</strong>
                </td>
                <td className="rs-bar-cell" aria-hidden="true">
                  <div className="vote-bar rs-bar">
                    <span style={{ width: `${(votes / barScale) * 100}%` }} />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// One line of the blockchain record: a label and a value (or "Not recorded").
function Reference({ label, value, testId }: { label: string; value?: string | number | null; testId: string }) {
  const isMissing = value === null || value === undefined || value === '';

  let valueClass = 'rs-hash';
  let valueText = String(value);
  if (isMissing) {
    valueClass = 'rs-chain-missing';
    valueText = 'Not recorded';
  }

  return (
    <div className="rs-chain-row">
      <dt>{label}</dt>
      <dd className={valueClass} data-testid={testId}>
        {valueText}
      </dd>
    </div>
  );
}

// Links the decision to the blockchain record.
export function ChainReferences({ decision, createTxHash }: { decision: Decision; createTxHash?: string | null }) {
  return (
    <dl className="rs-chain" data-testid="chain-references">
      <Reference label="On-chain proposal id" value={decision.onchainId} testId="onchain-id" />
      <Reference label="Result hash" value={decision.resultHash} testId="result-hash" />
      <Reference label="Create transaction" value={createTxHash} testId="create-tx-hash" />
      <Reference label="Finalise transaction" value={decision.finalTxHash} testId="final-tx-hash" />
    </dl>
  );
}

export function ResultsPanel({
  proposal,
  decision,
  hideReferences = false,
}: {
  proposal: Proposal;
  decision: Decision;
  hideReferences?: boolean;
}) {
  const pointsUsed = decision.totalPoints;

  // How full the sprint is, as a percentage (never more than 100).
  let percentUsed = 0;
  if (decision.capacity > 0) {
    percentUsed = Math.min(100, (pointsUsed / decision.capacity) * 100);
  }

  // The title of an item, found by its id. Used to say which items "need" another item.
  function nameOf(itemId: string): string {
    const selectedItem = decision.selected.find((item) => item.itemId === itemId);
    if (selectedItem) {
      return selectedItem.title;
    }
    const candidate = proposal.candidates.find((other) => other.itemId === itemId);
    if (candidate) {
      return candidate.title;
    }
    return 'another item';
  }

  // The sprint items in build order.
  const sprintItemsInOrder = [...decision.selected].sort((a, b) => a.order - b.order);

  return (
    <div data-testid="results" className="rs">
      {/* Summary: how many story points are used */}
      <div className="rs-summary">
        <div className="rs-summary-main">
          <p className="rs-summary-label">Sprint plan</p>
          <p className="rs-summary-points">
            <strong data-testid="total-points">{pointsUsed}</strong>
            <span className="rs-summary-of">
              {' '}
              of <strong data-testid="capacity">{decision.capacity}</strong> story points used
            </span>
          </p>
          <p className="rs-summary-date">Decision saved {formatDateTime(decision.createdAt)}</p>
        </div>
        <div className="rs-summary-gauge">
          <div className="meter rs-meter" role="img" aria-label={`${pointsUsed} of ${decision.capacity} story points used`}>
            <span style={{ width: `${percentUsed}%` }} />
          </div>
          <div className="rs-summary-stats">
            <span>{decision.selected.length} in sprint</span>
            <span>{decision.skipped.length} skipped</span>
            <span>{Math.round(percentUsed)}% of capacity</span>
          </div>
        </div>
      </div>

      {/* Vote counts */}
      <SectionTitle
        icon={
          <svg {...svgProps}>
            <line x1="18" y1="20" x2="18" y2="10" />
            <line x1="12" y1="20" x2="12" y2="4" />
            <line x1="6" y1="20" x2="6" y2="14" />
          </svg>
        }
      >
        Vote counts
      </SectionTitle>
      <VoteCounts proposal={{ ...proposal, counts: decision.counts }} />

      {/* Ranking */}
      <SectionTitle
        icon={
          <svg {...svgProps}>
            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-1.04 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98 1.04 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2Z" />
          </svg>
        }
        hint="Most votes first. If two items have the same votes, the one higher in the candidate list comes first. Story points never change the ranking."
      >
        Ranking
      </SectionTitle>
      <div className="table-wrap">
        <table data-testid="ranking" className="rs-table">
          <thead>
            <tr>
              <th className="num">Rank</th>
              <th>Item</th>
              <th className="num">Votes</th>
              <th className="num">Points</th>
            </tr>
          </thead>
          <tbody>
            {decision.ranking.map((rankedItem) => {
              // Ranks 1, 2 and 3 get their own colour. All the others share one style ("n").
              let rankStyle: string | number = 'n';
              if (rankedItem.rank <= 3) {
                rankStyle = rankedItem.rank;
              }

              return (
                <tr key={rankedItem.itemId} data-testid="ranking-row" data-title={rankedItem.title}>
                  <td className="num">
                    <span className={`rs-rank rs-rank--${rankStyle}`}>{rankedItem.rank}</span>
                  </td>
                  <td className="rs-item-cell">{rankedItem.title}</td>
                  <td className="num">
                    <strong>{rankedItem.votes}</strong>
                  </td>
                  <td className="num">
                    <span className="rs-pts">{rankedItem.storyPoints}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* The sprint backlog */}
      <SectionTitle
        icon={
          <svg {...svgProps}>
            <path d="M9 11l3 3L22 4" />
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
          </svg>
        }
        hint="Items are listed in the order they should be built."
      >
        Sprint backlog
      </SectionTitle>
      <ol className="rs-plan" data-testid="sprint-backlog">
        {sprintItemsInOrder.map((sprintItem) => {
          // Green when people voted for it, blue when it was only added because another item needs it.
          let reasonTone: 'ok' | 'info' = 'info';
          if (sprintItem.reason === 'VOTED') {
            reasonTone = 'ok';
          }

          return (
            <li key={sprintItem.itemId} className="rs-plan-item" data-testid="sprint-item" data-title={sprintItem.title}>
              <span className="rs-plan-num">{sprintItem.order}</span>
              <div className="rs-plan-body">
                <div className="rs-plan-head">
                  <strong className="rs-plan-title">{sprintItem.title}</strong>
                  <span className="rs-plan-tags">
                    <Badge tone={reasonTone} testId="sprint-reason">
                      {SELECT_LABELS[sprintItem.reason]}
                    </Badge>
                    <span className="rs-pts">{sprintItem.storyPoints} pts</span>
                  </span>
                </div>
                <p className="rs-plan-detail" data-testid="reason-detail">
                  {sprintItem.detail}
                  {sprintItem.requiredBy.length > 0 && <> Needed by: {sprintItem.requiredBy.map(nameOf).join(', ')}.</>}
                </p>
              </div>
            </li>
          );
        })}
        {decision.selected.length === 0 && <li className="rs-empty">No item could be added to the sprint.</li>}
      </ol>

      {/* The items that did not make it */}
      <SectionTitle
        icon={
          <svg {...svgProps}>
            <circle cx="12" cy="12" r="10" />
            <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
          </svg>
        }
      >
        Not in the sprint
      </SectionTitle>
      <ul className="rs-plan" data-testid="skipped-list">
        {decision.skipped.map((skippedItem) => {
          // The plain label of the reason (or the raw code, if we have no label for it).
          let reasonLabel: string = skippedItem.reason;
          if (SKIP_LABELS[skippedItem.reason]) {
            reasonLabel = SKIP_LABELS[skippedItem.reason];
          }

          return (
            <li key={skippedItem.itemId} className="rs-plan-item rs-plan-item--skipped" data-testid="skipped-item" data-title={skippedItem.title}>
              <span className="rs-plan-num rs-plan-num--skipped" aria-hidden="true">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </span>
              <div className="rs-plan-body">
                <div className="rs-plan-head">
                  <strong className="rs-plan-title">{skippedItem.title}</strong>
                  <span className="rs-plan-tags">
                    <Badge tone="warn" testId="skip-reason">
                      {reasonLabel}
                    </Badge>
                    <span className="rs-pts">{skippedItem.storyPoints} pts</span>
                  </span>
                </div>
                <p className="rs-plan-detail" data-testid="skip-detail">
                  {skippedItem.detail}
                </p>
              </div>
            </li>
          );
        })}
        {decision.skipped.length === 0 && <li className="rs-empty">Every item fits in the sprint.</li>}
      </ul>

      {/* The link to the blockchain record */}
      {!hideReferences && (
        <>
          <SectionTitle
            icon={
              <svg {...svgProps}>
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              </svg>
            }
          >
            Blockchain record
          </SectionTitle>
          <ChainReferences decision={decision} createTxHash={proposal.createTxHash} />
        </>
      )}
    </div>
  );
}
