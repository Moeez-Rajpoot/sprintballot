'use client';
// The list of proposal cards of a project.
import Link from 'next/link';
import type { Proposal } from '@/lib/types';
import { formatDateTime } from '@/lib/format';
import { StatusBadge } from './StatusBadge';

// The colour of a card, chosen by the status of its proposal.
function accentColourOf(status: string): string {
  if (status === 'OPEN') {
    return 'var(--ok)';
  }
  if (status === 'FINALISED') {
    return 'var(--brand)';
  }
  if (status === 'FAILED') {
    return 'var(--bad)';
  }
  if (status === 'CLOSED') {
    return 'var(--muted)';
  }
  return 'var(--border)';
}

// "1 item" or "3 items"
function countText(count: number, singularWord: string): string {
  if (count === 1) {
    return `${count} ${singularWord}`;
  }
  return `${count} ${singularWord}s`;
}

export function ProposalList({
  proposals,
  projectId,
  myUserId,
}: {
  proposals: Proposal[];
  projectId: string;
  myUserId?: string;
}) {
  if (proposals.length === 0) {
    return null;
  }

  return (
    <ul className="proposal-list" data-testid="proposal-list">
      {proposals.map((proposal, index) => {
        // Am I one of the voters of this proposal?
        let myVoterEntry: Proposal['voters'][number] | undefined = undefined;
        if (myUserId) {
          myVoterEntry = proposal.voters.find((voter) => voter.userId === myUserId);
        }

        // "Your vote is needed": I can vote, voting is open and I have not voted yet.
        const myVoteIsNeeded = !!(myVoterEntry && proposal.status === 'OPEN' && !myVoterEntry.hasVoted);

        // How many voters have voted so far, as a count and as a percentage.
        const votedCount = proposal.voters.filter((voter) => voter.hasVoted).length;
        let votedPercent = 0;
        if (proposal.voters.length > 0) {
          votedPercent = Math.round((votedCount / proposal.voters.length) * 100);
        }

        const accentColour = accentColourOf(proposal.status);

        return (
          <li
            key={proposal.id}
            className="proposal-card"
            data-testid="proposal-card"
            style={{ '--proposal-accent': accentColour } as React.CSSProperties}
          >
            {/* Top band: the number, an icon and the status */}
            <div className="proposal-card-band">
              <div className="proposal-num-badge">P{index + 1}</div>
              <div className="proposal-band-icon" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2" />
                  <line x1="9" y1="12" x2="15" y2="12" />
                  <line x1="9" y1="16" x2="13" y2="16" />
                </svg>
              </div>
              <StatusBadge status={proposal.status} />
            </div>

            {/* Body */}
            <div className="proposal-card-body">
              <h3 className="proposal-card-title">
                <Link href={`/projects/${projectId}/proposals/${proposal.id}`} data-testid="proposal-link">
                  {proposal.title}
                </Link>
              </h3>

              {/* How many have voted */}
              {proposal.voters.length > 0 && (
                <div className="proposal-vote-row">
                  <div className="proposal-vote-bar-track">
                    <div className="proposal-vote-bar-fill" style={{ width: `${votedPercent}%`, background: accentColour }} />
                  </div>
                  <span className="proposal-vote-label" style={{ color: accentColour }}>
                    {votedCount}/{proposal.voters.length} voted
                  </span>
                </div>
              )}

              {/* Dates, number of items and number of voters */}
              <div className="proposal-card-meta">
                <span className="proposal-meta-chip">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                  {formatDateTime(proposal.startTime)} → {formatDateTime(proposal.endTime)}
                </span>
                <span className="proposal-meta-chip">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2" />
                  </svg>
                  {countText(proposal.candidates.length, 'item')}
                </span>
                <span className="proposal-meta-chip">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                  {countText(proposal.voters.length, 'voter')}
                </span>
              </div>

              {/* A reminder when my vote is needed, or a note when I have voted */}
              {myVoteIsNeeded && (
                <div className="proposal-vote-nudge" data-testid="vote-needed">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  Your vote is needed
                </div>
              )}
              {myVoterEntry && myVoterEntry.hasVoted && (
                <div className="proposal-voted-chip" data-testid="vote-done">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                  You voted
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
