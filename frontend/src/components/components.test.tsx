import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PmActions } from './PmActions';
import { ResultsPanel } from './ResultsPanel';
import { TxStatus } from './TxStatus';
import { VoteForm } from './VoteForm';
import type { Decision, Proposal, ProposalStatus } from '@/lib/types';

const candidates = ['A', 'B', 'C', 'D'].map((t, i) => ({ itemId: `id-${t}`, position: i, itemRef: '0x' + String(i).repeat(64), title: `Item ${t}`, storyPoints: i + 1, dependsOn: [] }));

function proposal(status: ProposalStatus, extra: Partial<Proposal> = {}): Proposal {
  return {
    id: 'p1', projectId: 'pr1', title: 'Test', sprintId: 's1', status, maxSelections: 2, quorum: 2,
    startTime: '2026-01-01T00:00:00.000Z', endTime: '2026-01-02T00:00:00.000Z', onchainId: status === 'DRAFT_DB' ? null : 1,
    ballots: 0, candidates, voters: [{ userId: 'u1', name: 'Alice', walletAddress: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' }], ...extra,
  };
}

describe('VoteForm', () => {
  it('stops at the maximum number of choices and sends sorted positions', async () => {
    const onVote = vi.fn();
    render(<VoteForm proposal={proposal('OPEN')} busy={false} onVote={onVote} />);
    const boxes = screen.getAllByTestId('vote-option') as HTMLInputElement[];
    expect(screen.getByTestId('vote-submit')).toBeDisabled();
    await userEvent.click(boxes[3]);
    await userEvent.click(boxes[1]);
    expect(boxes[0]).toBeDisabled();
    expect(boxes[2]).toBeDisabled();
    expect(screen.getByTestId('vote-count-hint')).toHaveTextContent('2 of 2 chosen');
    await userEvent.click(screen.getByTestId('vote-submit'));
    expect(onVote).toHaveBeenCalledWith([1, 3]);
  });

  it('lets a ticked item be unticked again', async () => {
    render(<VoteForm proposal={proposal('OPEN')} busy={false} onVote={() => {}} />);
    const boxes = screen.getAllByTestId('vote-option') as HTMLInputElement[];
    await userEvent.click(boxes[0]);
    await userEvent.click(boxes[0]);
    expect(boxes[0]).not.toBeChecked();
    expect(screen.getByTestId('vote-submit')).toBeDisabled();
  });

  it('labels every checkbox for screen readers', () => {
    render(<VoteForm proposal={proposal('OPEN')} busy={false} onVote={() => {}} />);
    expect(screen.getByRole('checkbox', { name: /Item A/ })).toBeInTheDocument();
  });
});

describe('TxStatus', () => {
  it('shows nothing when idle', () => {
    const { container } = render(<TxStatus state={{ phase: 'idle' }} />);
    expect(container).toBeEmptyDOMElement();
  });
  it.each([
    ['wallet', 'Waiting for wallet'],
    ['confirming', 'Waiting for confirmation'],
    ['confirmed', 'Confirmed'],
    ['failed', 'Failed'],
  ] as const)('shows %s as "%s"', (phase, words) => {
    render(<TxStatus state={{ phase, hash: phase === 'confirmed' ? '0xabc' : undefined, error: phase === 'failed' ? 'You have already voted on this proposal.' : undefined }} />);
    expect(screen.getByTestId('tx-phase')).toHaveTextContent(words);
    expect(screen.getByTestId('tx-status')).toHaveAttribute('data-phase', phase);
  });
  it('shows the hash and the error text', () => {
    render(<TxStatus state={{ phase: 'failed', error: 'Nope.', hash: '0xabc' }} />);
    expect(screen.getByTestId('tx-error')).toHaveTextContent('Nope.');
    expect(screen.getByTestId('tx-hash')).toHaveTextContent('0xabc');
  });
});

describe('PmActions', () => {
  const buttons = (status: ProposalStatus, extra: Partial<Proposal> = {}) => {
    const { unmount } = render(<PmActions proposal={proposal(status, extra)} busy={false} onRun={() => {}} />);
    const ids = ['pm-create-onchain', 'pm-open', 'pm-close', 'pm-finalise', 'pm-mark-failed'].filter((id) => screen.queryByTestId(id));
    unmount();
    return ids;
  };
  it('shows only the action that fits the stage', () => {
    expect(buttons('DRAFT_DB')).toEqual(['pm-create-onchain']);
    expect(buttons('DRAFT')).toEqual(['pm-open']);
    expect(buttons('OPEN')).toEqual(['pm-close']);
    expect(buttons('CLOSED')).toEqual(['pm-finalise', 'pm-mark-failed']);
    expect(buttons('FINALISED')).toEqual([]);
    expect(buttons('FAILED')).toEqual([]);
  });
  it('explains the quorum when voting is closed', () => {
    render(<PmActions proposal={proposal('CLOSED', { ballots: 1, quorum: 2 })} busy={false} onRun={() => {}} />);
    expect(screen.getByTestId('quorum-info')).toHaveTextContent(/not met/i);
  });
  it('builds the right contract call', async () => {
    const onRun = vi.fn();
    render(<PmActions proposal={proposal('DRAFT_DB')} busy={false} onRun={onRun} />);
    await userEvent.click(screen.getByTestId('pm-create-onchain'));
    const [call] = onRun.mock.calls[0];
    expect(call.method).toBe('createProposal');
    expect(call.args[0]).toHaveLength(4);
    expect(call.args.slice(2)).toEqual([2, 1767225600, 1767312000, 2]);
  });
  it('disables the buttons while a transaction is running', () => {
    render(<PmActions proposal={proposal('OPEN')} busy={true} onRun={() => {}} />);
    expect(screen.getByTestId('pm-close')).toBeDisabled();
  });
});

describe('ResultsPanel', () => {
  const decision: Decision = {
    proposalId: 'p1', onchainId: 7, finalTxHash: '0xfinal', resultHash: '0xresult', counts: [1, 3, 0, 2],
    ranking: [
      { itemId: 'id-B', title: 'Item B', storyPoints: 2, votes: 3, rank: 1 },
      { itemId: 'id-D', title: 'Item D', storyPoints: 4, votes: 2, rank: 2 },
      { itemId: 'id-A', title: 'Item A', storyPoints: 1, votes: 1, rank: 3 },
      { itemId: 'id-C', title: 'Item C', storyPoints: 3, votes: 0, rank: 4 },
    ],
    selected: [
      { itemId: 'id-A', title: 'Item A', storyPoints: 1, reason: 'REQUIRED_BY_OTHER', requiredBy: ['id-B'], order: 1, detail: 'Item A is needed first.' },
      { itemId: 'id-B', title: 'Item B', storyPoints: 2, reason: 'VOTED', requiredBy: [], order: 2, detail: 'Item B has 3 votes.' },
    ],
    skipped: [{ itemId: 'id-D', title: 'Item D', storyPoints: 4, reason: 'DOES_NOT_FIT', detail: 'Item D does not fit.' }, { itemId: 'id-C', title: 'Item C', storyPoints: 3, reason: 'NO_VOTES', detail: 'No votes.' }],
    totalPoints: 3, capacity: 5, createdAt: '2026-01-02T01:00:00.000Z',
  };

  it('shows counts, ranking, sprint backlog with reasons and the chain references', () => {
    render(<ResultsPanel proposal={proposal('FINALISED', { createTxHash: '0xcreate' })} decision={decision} />);
    expect(screen.getAllByTestId('count-row').map((r) => within(r).getByTestId('count-votes').textContent)).toEqual(['1', '3', '0', '2']);
    expect(screen.getAllByTestId('ranking-row').map((r) => r.getAttribute('data-title'))).toEqual(['Item B', 'Item D', 'Item A', 'Item C']);
    expect(screen.getAllByTestId('sprint-item').map((r) => r.getAttribute('data-title'))).toEqual(['Item A', 'Item B']);
    expect(screen.getAllByTestId('sprint-reason').map((r) => r.textContent)).toEqual(['Needed by another item', 'Chosen by votes']);
    expect(screen.getAllByTestId('skip-reason').map((r) => r.textContent)).toEqual(['Does not fit', 'No votes']);
    expect(screen.getByTestId('total-points')).toHaveTextContent('3');
    expect(screen.getByTestId('capacity')).toHaveTextContent('5');
    expect(screen.getByTestId('onchain-id')).toHaveTextContent('7');
    expect(screen.getByTestId('result-hash')).toHaveTextContent('0xresult');
    expect(screen.getByTestId('create-tx-hash')).toHaveTextContent('0xcreate');
    expect(screen.getByTestId('final-tx-hash')).toHaveTextContent('0xfinal');
  });

  it('says so when a transaction hash was not recorded', () => {
    render(<ResultsPanel proposal={proposal('FINALISED')} decision={{ ...decision, finalTxHash: null }} />);
    expect(screen.getByTestId('final-tx-hash')).toHaveTextContent('Not recorded');
  });

  it('accepts counts as an object keyed by item id', () => {
    render(<ResultsPanel proposal={proposal('FINALISED')} decision={{ ...decision, counts: { 'id-A': 1, 'id-B': 3, 'id-C': 0, 'id-D': 2 } }} />);
    expect(screen.getAllByTestId('count-votes').map((c) => c.textContent)).toEqual(['1', '3', '0', '2']);
  });
});
