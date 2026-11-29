'use client';
// The voting form for a team member. Each ticked item gets one vote, up to the allowed number.
import { useState, type FormEvent } from 'react';
import type { Proposal } from '@/lib/types';

export function VoteForm({ proposal, busy, onVote }: { proposal: Proposal; busy: boolean; onVote(selections: number[]): void }) {
  // The positions of the items the person has ticked.
  const [picked, setPicked] = useState<number[]>([]);

  // Once the limit is reached, the other items can no longer be ticked.
  const limitReached = picked.length >= proposal.maxSelections;

  // Ticks an item, or unticks it when it was already ticked.
  function togglePick(position: number) {
    if (picked.includes(position)) {
      setPicked(picked.filter((pickedPosition) => pickedPosition !== position));
    } else {
      setPicked([...picked, position]);
    }
  }

  // The person presses "Sign and submit my vote".
  function submitVote(event: FormEvent) {
    event.preventDefault();
    const sortedPositions = [...picked].sort((a, b) => a - b);
    onVote(sortedPositions);
  }

  // "item" or "items", for the sentence at the top.
  let itemWord = 'item';
  if (proposal.maxSelections > 1) {
    itemWord = 'items';
  }

  return (
    <form onSubmit={submitVote} data-testid="vote-form">
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="pd-vote-legend">
          Choose up to {proposal.maxSelections} {itemWord}. Each one you tick gets one vote.
        </legend>

        <ul className="pd-vote-list">
          {proposal.candidates.map((candidate) => {
            const isTicked = picked.includes(candidate.position);
            const isDisabled = !isTicked && limitReached;

            // The CSS classes of the choice: highlighted when ticked, greyed out when disabled.
            let choiceClass = 'pd-vote-choice';
            if (isTicked) {
              choiceClass += ' pd-vote-choice--on';
            }
            if (isDisabled) {
              choiceClass += ' pd-vote-choice--disabled';
            }

            return (
              <li key={candidate.itemId}>
                <label className={choiceClass}>
                  <input
                    type="checkbox"
                    checked={isTicked}
                    disabled={isDisabled}
                    onChange={() => togglePick(candidate.position)}
                    data-testid="vote-option"
                    data-position={candidate.position}
                    data-title={candidate.title}
                  />
                  <span className="pd-vote-choice-title">{candidate.title}</span>
                  <span className="pd-vote-choice-pts">{candidate.storyPoints} pts</span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <p className="pd-vote-hint" data-testid="vote-count-hint" aria-live="polite">
        {picked.length} of {proposal.maxSelections} chosen.
      </p>

      <button
        type="submit"
        className="item-edit-save-btn"
        disabled={busy || picked.length === 0}
        data-testid="vote-submit"
        style={{ width: '100%', justifyContent: 'center' }}
      >
        Sign and submit my vote
      </button>

      <p className="small muted" style={{ marginTop: '0.5rem' }}>
        Your vote is sent from your wallet to the blockchain. It cannot be changed afterwards.
      </p>
    </form>
  );
}
