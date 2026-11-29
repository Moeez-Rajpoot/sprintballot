'use client';
// The Project Manager's buttons. Which ones show depends on the stage (status) of the proposal.
import { isoToUnix } from '@/lib/format';
import type { Proposal } from '@/lib/types';
import type { GovernanceCall } from '@/lib/wallet/types';

// The contract call that creates the proposal on the blockchain.
export function createCall(proposal: Proposal): GovernanceCall {
  // The items must be in the order the Project Manager chose.
  const candidatesInOrder = [...proposal.candidates].sort((a, b) => a.position - b.position);
  const itemRefs = candidatesInOrder.map((candidate) => candidate.itemRef);
  const voterWallets = proposal.voters.map((voter) => voter.walletAddress);

  return {
    method: 'createProposal',
    args: [
      itemRefs,
      voterWallets,
      proposal.maxSelections,
      isoToUnix(proposal.startTime),
      isoToUnix(proposal.endTime),
      proposal.quorum,
    ],
  };
}

export function PmActions({
  proposal,
  busy,
  onRun,
}: {
  proposal: Proposal;
  busy: boolean;
  onRun(call: GovernanceCall, label: string): void;
}) {
  const onchainId = proposal.onchainId;
  const quorumIsMet = proposal.ballots >= proposal.quorum;

  let requiredBallotsText: string | number = proposal.quorum;
  if (proposal.quorum === 0) {
    requiredBallotsText = 'no minimum';
  }
  let quorumSentence = 'The quorum is not met, so the result cannot be finalised. Mark the proposal as failed.';
  if (quorumIsMet) {
    quorumSentence = 'The quorum is met, so you can finalise the result.';
  }

  let doneWord = 'marked as failed';
  if (proposal.status === 'FINALISED') {
    doneWord = 'finalised';
  }

  return (
    <section className="card pd-actions-card" aria-labelledby="pm-actions" data-testid="pm-actions">
      <h2 id="pm-actions" className="pd-card-h2">
        Project Manager actions
      </h2>

      {proposal.status === 'DRAFT_DB' && (
        <>
          <p>
            This proposal is saved, but it is not on the blockchain yet. Creating it on the chain fixes the items, voters and
            rules, so they can no longer be changed.
          </p>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => onRun(createCall(proposal), 'Create on chain')}
            data-testid="pm-create-onchain"
          >
            Create on chain
          </button>
        </>
      )}

      {/* On the chain, but voting is not open yet. */}
      {proposal.status === 'DRAFT' && onchainId !== null && (
        <>
          <p>The proposal is on the chain but voting is not open yet.</p>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => onRun({ method: 'openProposal', args: [onchainId] }, 'Open voting')}
            data-testid="pm-open"
          >
            Open voting
          </button>
        </>
      )}

      {/* Voting is open. It can be closed only after the end time. */}
      {proposal.status === 'OPEN' && onchainId !== null && (
        <>
          <p>Voting is open. You can close it only after the end time has passed on the chain clock.</p>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => onRun({ method: 'closeProposal', args: [onchainId] }, 'Close voting')}
            data-testid="pm-close"
          >
            Close voting
          </button>
        </>
      )}

      {/* Voting is closed: finalise the result, or mark it as failed when the quorum was not met. */}
      {proposal.status === 'CLOSED' && onchainId !== null && (
        <>
          <p data-testid="quorum-info">
            {proposal.ballots} of {requiredBallotsText} required ballots were cast. {quorumSentence}
          </p>
          <div className="row">
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => onRun({ method: 'finalise', args: [onchainId] }, 'Finalise')}
              data-testid="pm-finalise"
            >
              Finalise result
            </button>
            <button
              type="button"
              className="btn danger"
              disabled={busy}
              onClick={() => onRun({ method: 'markFailed', args: [onchainId] }, 'Mark failed')}
              data-testid="pm-mark-failed"
            >
              Mark as failed
            </button>
          </div>
        </>
      )}

      {/* Terminal states */}
      {(proposal.status === 'FINALISED' || proposal.status === 'FAILED') && (
        <p className="muted" data-testid="pm-done">
          No more actions are needed. This proposal is {doneWord}.
        </p>
      )}
    </section>
  );
}
