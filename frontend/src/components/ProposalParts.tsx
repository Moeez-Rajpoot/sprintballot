// Pieces of the proposal page that only display information.
import type { Proposal, ProposalStatus } from '@/lib/types';
import { STATUS_LABELS, STATUS_STEPS, countsAsList, formatDateTime, formatDuration, shortHex } from '@/lib/format';

type StepState = 'done' | 'current' | 'failed' | 'pending';

// The row of stages at the top of a proposal: Draft > Created on chain > Voting open > Voting closed > Finalised.
// For a failed proposal the last step is "Failed" instead of "Finalised".
export function StageLine({ status }: { status: ProposalStatus }) {
  const hasFailed = status === 'FAILED';

  let steps: ProposalStatus[] = STATUS_STEPS;
  if (hasFailed) {
    steps = [...STATUS_STEPS.slice(0, 4), 'FAILED'];
  }
  const currentIndex = steps.indexOf(status);

  // Where is this step: already done, the current one, or still to come?
  function stateOfStep(index: number): StepState {
    if (index < currentIndex) {
      return 'done';
    }
    if (index === currentIndex) {
      if (hasFailed) {
        return 'failed';
      }
      return 'current';
    }
    return 'pending';
  }

  return (
    <div className="pd-stepper" aria-label="Proposal stages" data-testid="stage-line">
      {steps.map((step, index) => {
        const state = stateOfStep(index);

        let ariaCurrent: 'step' | undefined = undefined;
        if (index === currentIndex) {
          ariaCurrent = 'step';
        }

        return (
          <div key={step} className={`pd-step pd-step--${state}`} aria-current={ariaCurrent}>
            <div className="pd-step-node">
              {/* A tick for a finished step. */}
              {state === 'done' && (
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
              {/* A cross for the failed step. */}
              {state === 'failed' && (
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              )}
              {/* A dot for the current step and the steps still to come. */}
              {(state === 'current' || state === 'pending') && <div className="pd-step-dot" />}
            </div>
            <span className="pd-step-label">{STATUS_LABELS[step]}</span>
          </div>
        );
      })}
    </div>
  );
}

// The dates, the chain clock and the voting rules of a proposal.
// `now` is the time of the chain in unix seconds (null when it is not known).
export function Timeline({ proposal, now }: { proposal: Proposal; now: number | null }) {
  const startSeconds = Math.floor(new Date(proposal.startTime).getTime() / 1000);
  const endSeconds = Math.floor(new Date(proposal.endTime).getTime() / 1000);

  // A sentence that says where we are in time: before voting, during voting or after voting.
  let timeNote = '';
  if (now !== null) {
    if (now < startSeconds) {
      timeNote = `Voting starts in ${formatDuration(startSeconds - now)} (chain time).`;
    } else if (now < endSeconds) {
      timeNote = `Voting ends in ${formatDuration(endSeconds - now)} (chain time).`;
    } else {
      timeNote = 'The voting time is over (chain time).';
    }
  }

  let chainClockText = 'Not available';
  if (now !== null) {
    chainClockText = formatDateTime(now);
  }

  let quorumText = `${proposal.quorum} voters`;
  if (proposal.quorum === 0) {
    quorumText = 'None';
  }

  let onchainIdText: string | number = 'Not on the chain yet';
  if (proposal.onchainId !== null && proposal.onchainId !== undefined) {
    onchainIdText = proposal.onchainId;
  }

  return (
    <dl className="pd-kv" data-testid="timeline">
      <div className="pd-kv-row">
        <dt>Voting starts</dt>
        <dd data-testid="start-time">{formatDateTime(proposal.startTime)}</dd>
      </div>
      <div className="pd-kv-row">
        <dt>Voting ends</dt>
        <dd data-testid="end-time">{formatDateTime(proposal.endTime)}</dd>
      </div>
      <div className="pd-kv-row">
        <dt>Chain clock</dt>
        <dd data-testid="chain-now">
          {chainClockText}
          {timeNote && <span className="muted small"> {timeNote}</span>}
        </dd>
      </div>
      <div className="pd-kv-row">
        <dt>Ballots</dt>
        <dd data-testid="ballots">
          {proposal.ballots} of {proposal.voters.length} voters
        </dd>
      </div>
      <div className="pd-kv-row">
        <dt>Quorum</dt>
        <dd data-testid="quorum">{quorumText}</dd>
      </div>
      <div className="pd-kv-row">
        <dt>Choices per voter</dt>
        <dd data-testid="max-selections">Up to {proposal.maxSelections}</dd>
      </div>
      <div className="pd-kv-row">
        <dt>On-chain id</dt>
        <dd data-testid="proposal-onchain-id" className="mono small">
          {onchainIdText}
        </dd>
      </div>
    </dl>
  );
}

// The items people can vote for, in order. After voting has ended the votes of each item are shown too.
export function CandidateList({ proposal }: { proposal: Proposal }) {
  const counts = countsAsList(proposal.counts, proposal.candidates);

  // The title of an item, found by its id (used to list what an item depends on).
  function titleOf(itemId: string): string {
    const candidate = proposal.candidates.find((other) => other.itemId === itemId);
    if (candidate) {
      return candidate.title;
    }
    return 'an item outside this proposal';
  }

  return (
    <ol className="pd-candidates" data-testid="candidate-list">
      {proposal.candidates.map((candidate) => {
        let dependencyText = 'No dependencies';
        if (candidate.dependsOn.length > 0) {
          dependencyText = `Needs first: ${candidate.dependsOn.map(titleOf).join(', ')}`;
        }

        // The votes of this item (only known after voting has ended).
        let votes = 0;
        if (counts && counts[candidate.position] !== undefined && counts[candidate.position] !== null) {
          votes = counts[candidate.position];
        }

        return (
          <li key={candidate.itemId} className="pd-candidate" data-testid="candidate" data-position={candidate.position} data-title={candidate.title}>
            <div className="pd-candidate-num">{candidate.position + 1}</div>
            <div className="pd-candidate-info">
              <span className="pd-candidate-title">{candidate.title}</span>
              <span className="pd-candidate-dep">{dependencyText}</span>
            </div>
            <div className="pd-candidate-right">
              <span className="pd-candidate-pts">{candidate.storyPoints} pts</span>
              {counts && (
                <span className="pd-candidate-votes" data-testid="candidate-votes">
                  {votes} votes
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// The people who can vote, with a turnout bar and a "Voted" or "Not voted yet" label for each.
export function VoterList({ proposal }: { proposal: Proposal }) {
  const totalVoters = proposal.voters.length;
  const votedCount = proposal.voters.filter((voter) => voter.hasVoted).length;

  let turnoutPercent = 0;
  if (totalVoters > 0) {
    turnoutPercent = Math.round((votedCount / totalVoters) * 100);
  }

  // The marker for the quorum on the turnout bar: how far along the bar the quorum is (at most 100%).
  let quorumPosition = 0;
  if (totalVoters > 0) {
    quorumPosition = Math.min(100, (proposal.quorum / totalVoters) * 100);
  }

  return (
    <>
      <div className="pd-turnout" aria-label={`${votedCount} of ${totalVoters} voters have voted`}>
        <div className="pd-turnout-head">
          <span className="pd-turnout-label">Turnout</span>
          <span className="pd-turnout-count">
            <strong>{votedCount}</strong> of {totalVoters} voted{proposal.quorum > 0 && <> · quorum {proposal.quorum}</>}
          </span>
        </div>
        <div className="pd-turnout-track">
          <div className="pd-turnout-fill" style={{ width: `${turnoutPercent}%` }} />
          {proposal.quorum > 0 && totalVoters > 0 && (
            <div className="pd-turnout-quorum" style={{ left: `${quorumPosition}%` }} title={`Quorum: ${proposal.quorum}`} />
          )}
        </div>
      </div>

      <ul className="pd-voters" data-testid="voter-list">
        {proposal.voters.map((voter, index) => {
          let rowClass = 'pd-voter-row';
          if (voter.hasVoted) {
            rowClass += ' pd-voter-row--voted';
          }

          let badgeClass = 'badge neutral';
          let badgeText = 'Not voted yet';
          if (voter.hasVoted) {
            badgeClass = 'badge ok';
            badgeText = 'Voted';
          }

          return (
            <li key={voter.userId} className={rowClass} data-testid="voter-row" data-hue={index % 5}>
              <div className="pd-voter-avatar" aria-hidden="true">
                {voter.name.charAt(0).toUpperCase()}
                {voter.hasVoted && (
                  <span className="pd-voter-check">
                    <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </span>
                )}
              </div>
              <div className="pd-voter-info">
                <span className="pd-voter-name">{voter.name}</span>
                <span className="pd-voter-addr" title={voter.walletAddress}>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 12V7a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7" />
                  </svg>
                  {shortHex(voter.walletAddress, 6, 4)}
                </span>
              </div>
              <span className={badgeClass} data-testid="voter-state">
                {badgeText}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
