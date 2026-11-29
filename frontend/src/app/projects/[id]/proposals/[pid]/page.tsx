'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CHAIN_TIME_EVENT } from '@/components/DevTools';
import { PmActions } from '@/components/PmActions';
import { CandidateList, StageLine, Timeline, VoterList } from '@/components/ProposalParts';
import { ResultsPanel, VoteCounts } from '@/components/ResultsPanel';
import { StatusBadge } from '@/components/StatusBadge';
import { TxStatus } from '@/components/TxStatus';
import { Alert, ErrorAlert, Loading } from '@/components/ui';
import { VoteForm } from '@/components/VoteForm';
import { useAuth } from '@/context/AuthContext';
import { useConfig } from '@/context/ConfigContext';
import { useProject } from '@/context/ProjectContext';
import { useToast } from '@/context/ToastContext';
import { useWallet } from '@/context/WalletContext';
import { useChainNow } from '@/hooks/useChainNow';
import { useLoad } from '@/hooks/useLoad';
import { useTx } from '@/hooks/useTx';
import { getApi } from '@/lib/api';
import { plainErrorMessage } from '@/lib/errors';
import { isoToUnix } from '@/lib/format';
import type { GovernanceCall } from '@/lib/wallet/types';

// The colour of the page header, chosen by the status of the proposal.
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

export default function ProposalPage() {
  const { pid } = useParams<{ id: string; pid: string }>();
  const { isPm } = useProject();
  const { user } = useAuth();
  const { session } = useWallet();
  const { config, chainTools } = useConfig();
  const proposalLoad = useLoad(() => getApi().getProposal(pid), [pid]);
  const chain = useChainNow();
  const tx = useTx();
  const toast = useToast();
  const [syncing, setSyncing] = useState(false);

  // A failed transaction pops up as a toast notification. The next transaction clears it.
  useEffect(() => {
    const txState = tx.state;

    if (txState.phase === 'wallet') {
      toast.dismiss('tx-failed');
    }

    if (txState.phase === 'failed' && txState.error) {
      toast.show({
        id: 'tx-failed',
        kind: 'error',
        testId: 'tx-failed',
        title: (
          <>
            {txState.label && <span className="toast-label">{txState.label}: </span>}
            <span data-testid="tx-phase">Failed</span>
          </>
        ),
        message: <span data-testid="tx-error">{txState.error}</span>,
      });
    }
  }, [tx.state, toast]);

  const proposal = proposalLoad.data;
  if (proposalLoad.loading && !proposal) {
    return <Loading />;
  }
  if (!proposal) {
    return <ErrorAlert message={proposalLoad.error || 'Proposal not found.'} testId="proposal-load-error" />;
  }

  // Reads the proposal from the chain (through the back end) and shows the new state.
  // `txHash` is the hash of the transaction that was just sent, if there is one.
  async function sync(txHash?: string) {
    setSyncing(true);
    toast.dismiss('sync-error');
    try {
      const updatedProposal = await getApi().syncProposal(pid, txHash);
      proposalLoad.setData(updatedProposal);
    } catch (err) {
      toast.show({
        id: 'sync-error',
        kind: 'error',
        testId: 'sync-error',
        title: 'Could not read the chain',
        message: plainErrorMessage(err),
      });
    } finally {
      setSyncing(false);
      await chain.refresh();
    }
  }

  // Sends one transaction with the wallet. When it is confirmed, the proposal is read from the chain again.
  async function runStep(call: GovernanceCall, label: string) {
    toast.dismiss('vote-notice');

    const hash = await tx.run(call, label);
    if (!hash) {
      return; // the transaction failed (the toast above shows why)
    }

    await sync(hash);

    if (label === 'Vote') {
      toast.show({
        id: 'vote-notice',
        kind: 'success',
        testId: 'vote-notice',
        message: 'Your vote was recorded on the blockchain.',
      });
    }
  }

  // Development only: moves the chain clock to one second after the end time of the voting.
  async function fastForwardToEnd() {
    if (!chainTools || !proposal) {
      return;
    }

    const chainNow = await chainTools.latestTimestamp();
    const secondsNeeded = isoToUnix(proposal.endTime) - chainNow + 1;
    if (secondsNeeded > 0) {
      const newTime = await chainTools.increaseTime(secondsNeeded);
      window.dispatchEvent(new CustomEvent(CHAIN_TIME_EVENT, { detail: newTime }));
    }
    await chain.refresh();
  }

  // ---- Facts about this proposal and the logged-in person ----

  // Am I on the voter list? (undefined when not)
  const me = proposal.voters.find((voter) => voter.userId === user?.id);

  const isOnChain = proposal.onchainId !== null;

  // The vote counts are shown only after voting has ended.
  const votingHasEnded = ['CLOSED', 'FINALISED', 'FAILED'].includes(proposal.status);
  const showCounts = !!proposal.counts && votingHasEnded;

  // Is the chain clock outside the voting time? Then the chain would refuse a vote.
  const startSeconds = isoToUnix(proposal.startTime);
  const endSeconds = isoToUnix(proposal.endTime);
  let isOutsideVotingTime = false;
  if (chain.now !== null) {
    isOutsideVotingTime = chain.now < startSeconds || chain.now >= endSeconds;
  }

  // Is the connected wallet a different wallet than the one linked to my account?
  let walletIsWrong = false;
  if (session && me) {
    walletIsWrong = me.walletAddress.toLowerCase() !== session.address.toLowerCase();
  }

  // The status box under the title. A failed transaction is shown as a toast notification instead, so it is hidden then.
  let txStateToShow = tx.state;
  if (tx.state.phase === 'failed') {
    txStateToShow = { phase: 'idle' };
  }

  // The sentence shown while the proposal is not open for voting yet.
  let notOpenText = 'This proposal is not on the blockchain yet, so voting has not started.';
  if (isOnChain) {
    notOpenText = 'Voting is not open for this proposal at the moment.';
  }

  // The Project Manager gets one more sentence: are they a voter too?
  let managerNote = '';
  if (isPm) {
    if (me) {
      managerNote = ' You are a voter too: once voting is open, your vote form appears here, below the manager buttons.';
    } else {
      managerNote = ' You are not on the voter list of this proposal. Link your wallet on the Team page before you create the next one, so you can vote too.';
    }
  }

  // Called when the person submits their vote.
  function submitVote(selections: number[]) {
    if (!proposal) {
      return;
    }
    void runStep({ method: 'vote', args: [proposal.onchainId, selections] }, 'Vote');
  }

  return (
    <>
      {/* Page hero */}
      <div className="pd-hero" style={{ '--pd-accent': accentColourOf(proposal.status) } as React.CSSProperties}>
        <div className="pd-hero-inner">
          <div className="pd-hero-info">
            <h1 className="pd-hero-title" data-testid="proposal-title-text">{proposal.title}</h1>
            <p className="pd-hero-sub">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/>
                <polyline points="13 2 13 9 20 9"/>
              </svg>
              Sprint: {proposal.sprintName ?? 'selected sprint'}
              {proposal.capacity !== undefined && <> · capacity {proposal.capacity} pts</>}
            </p>
          </div>
          <StatusBadge status={proposal.status} />
        </div>
      </div>

      <StageLine status={proposal.status} />

      <ErrorAlert message={proposalLoad.error} />
      {/* A failed transaction is shown as a toast notification, so the status box is hidden then. */}
      <TxStatus state={txStateToShow} />

      <div className="grid two">
        <section className="card" aria-labelledby="timeline-title">
          <h2 id="timeline-title" className="pd-card-h2">Timeline and rules</h2>
          <Timeline proposal={proposal} now={chain.now} />
          <div className="row" style={{ marginTop: '0.85rem' }}>
            <button type="button" className="btn secondary small" onClick={() => void sync()} disabled={syncing} data-testid="proposal-refresh">
              {syncing ? 'Reading the chain…' : 'Refresh from chain'}
            </button>
            {config?.devWalletEnabled && proposal.status === 'OPEN' && isPm && (
              <button type="button" className="btn secondary small" onClick={() => void fastForwardToEnd()} data-testid="devtools-ffwd-to-end">
                Dev: jump to just after the end time
              </button>
            )}
          </div>
        </section>

        <section className="card" aria-labelledby="candidates-title">
          <h2 id="candidates-title" className="pd-card-h2">Items to vote on</h2>
          <CandidateList proposal={proposal} />
        </section>
      </div>

      {/* The Project Manager's buttons (create on chain, open, close, finalise) */}
      {isPm && <PmActions proposal={proposal} busy={tx.busy} onRun={(call, label) => void runStep(call, label)} />}

      {proposal.status === 'OPEN' && (
        <section className="card" aria-labelledby="vote-title" data-testid="vote-section">
          <h2 id="vote-title" className="pd-card-h2">Your vote</h2>
          {!me && <Alert kind="warning" testId="not-a-voter">You are not on the voter list for this proposal. Link your wallet before the next proposal is created, because the voter list is fixed when a proposal is created.</Alert>}
          {me?.hasVoted && <Alert kind="success" testId="already-voted">You have already voted on this proposal. Thank you.</Alert>}
          {me && !me.hasVoted && (
            <>
              {isOutsideVotingTime && <Alert kind="warning" testId="vote-window-warning">According to the chain clock, voting is not open at this moment. The chain will reject your vote outside the voting time.</Alert>}
              {!session && <Alert kind="info" testId="vote-needs-wallet">Connect your wallet with the bar at the top of the page before you vote.</Alert>}
              {walletIsWrong && <Alert kind="warning" testId="vote-wallet-mismatch">The connected wallet is not the wallet linked to your account. The chain only accepts votes from your linked wallet.</Alert>}
              <VoteForm proposal={proposal} busy={tx.busy} onVote={submitVote} />
            </>
          )}
        </section>
      )}

      {proposal.status !== 'OPEN' && proposal.status !== 'FINALISED' && proposal.status !== 'FAILED' && (
        <Alert kind="info" testId="vote-not-open">
          {notOpenText}
          {managerNote}
        </Alert>
      )}

      <section className="card" aria-labelledby="voters-title">
        <h2 id="voters-title" className="pd-card-h2">Voters</h2>
        <p className="muted small" style={{ marginBottom: '0.75rem' }}>Only people on this list can vote. You can see who has voted, but not what they chose.</p>
        <VoterList proposal={proposal} />
      </section>

      {!showCounts && proposal.status === 'OPEN' && (
        <Alert kind="info" testId="counts-hidden">Vote counts stay hidden until voting is closed.</Alert>
      )}
      {showCounts && !proposal.decision && (
        <section className="card" aria-labelledby="counts-title">
          <h2 id="counts-title" className="pd-card-h2">Vote counts</h2>
          <VoteCounts proposal={proposal} />
        </section>
      )}

      {proposal.status === 'FAILED' && (
        <Alert kind="error" testId="failed-notice">
          This proposal failed: only {proposal.ballots} voters took part, but at least {proposal.quorum} were needed (quorum not met). No sprint plan was made.
        </Alert>
      )}

      {proposal.status === 'FINALISED' && (
        <section className="card" aria-labelledby="results-title">
          <h2 id="results-title" className="pd-card-h2">Results</h2>
          {proposal.decision
            ? <ResultsPanel proposal={proposal} decision={proposal.decision} />
            : <Alert kind="info" testId="decision-pending">The proposal is finalised. The sprint decision is being prepared. Use Refresh from chain in a moment.</Alert>}
        </section>
      )}
    </>
  );
}
