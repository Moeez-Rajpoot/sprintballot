'use client';
// Form for the Project Manager to create a proposal (saved in the database first, then put on the chain).
import { useEffect, useState, type FormEvent } from 'react';
import { useChainNow } from '@/hooks/useChainNow';
import { getApi } from '@/lib/api';
import { plainErrorMessage } from '@/lib/errors';
import { localInputToIso, unixToLocalInput } from '@/lib/format';
import type { Item, Member, Proposal, Sprint } from '@/lib/types';
import { capacityHint, type CapacityHint } from '@/lib/capacityHint';
import { Alert, ErrorAlert, Field } from './ui';

const ONE_DAY_IN_SECONDS = 24 * 60 * 60;

// The start time is prefilled with "now", so a start time that is a few minutes old is still fine.
// (The back end allows the same.)
const START_GRACE_IN_SECONDS = 5 * 60;

// "Now" for the dates: the later of the blockchain clock and the computer clock.
// The chain clock is the time of its last block, so an idle chain can be hours behind,
// and a fast-forwarded chain can be days ahead.
function effectiveNow(chainNow: number | null): number {
  const computerNow = Math.floor(Date.now() / 1000);
  if (chainNow === null) {
    return computerNow;
  }
  return Math.max(chainNow, computerNow);
}

export function ProposalForm({
  projectId,
  items,
  sprints,
  members,
  onCreated,
}: {
  projectId: string;
  items: Item[];
  sprints: Sprint[];
  members: Member[];
  onCreated(proposal: Proposal): void;
}) {
  const { now } = useChainNow();

  // Only members with a linked wallet can vote.
  const voterCount = members.filter((member) => member.walletAddress).length;

  // The first sprint is chosen by default.
  let firstSprintId = '';
  if (sprints.length > 0) {
    firstSprintId = sprints[0].id;
  }

  // The quorum starts at half of the voters (rounded up, and at least 1).
  const startQuorum = Math.max(1, Math.ceil(voterCount / 2));

  const [title, setTitle] = useState('');
  const [sprintId, setSprintId] = useState(firstSprintId);
  const [chosenItemIds, setChosenItemIds] = useState<string[]>([]); // in the order the Project Manager wants them
  const [maxSelections, setMaxSelections] = useState('3');
  const [quorum, setQuorum] = useState(String(startQuorum));
  const [startTime, setStartTime] = useState(''); // the value of a datetime-local input
  const [endTime, setEndTime] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // When the chain time is known, prefill the dates: start now, end after 24 hours.
  useEffect(() => {
    if (now !== null && !startTime && !endTime) {
      const base = effectiveNow(now);
      setStartTime(unixToLocalInput(base));
      setEndTime(unixToLocalInput(base + ONE_DAY_IN_SECONDS));
    }
  }, [now, startTime, endTime]);

  // If the sprints load after the form appeared, choose the first one.
  useEffect(() => {
    if (!sprintId && sprints.length > 0) {
      setSprintId(sprints[0].id);
    }
  }, [sprints, sprintId]);

  // The earliest date the date pickers offer (now). Past days are greyed out.
  let earliestDate = '';
  if (now !== null) {
    earliestDate = unixToLocalInput(effectiveNow(now));
  }

  // The end picker starts at the chosen start time when that is later than now.
  let earliestEndDate = earliestDate;
  if (startTime && startTime > earliestDate) {
    earliestEndDate = startTime;
  }

  function titleOfItem(itemId: string): string {
    const item = items.find((candidate) => candidate.id === itemId);
    if (item) {
      return item.title;
    }
    return '';
  }

  // A hint about the sprint capacity, based on the chosen items and the number of picks.
  const chosenSprint = sprints.find((sprint) => sprint.id === sprintId);
  let hint: CapacityHint | null = null;
  if (chosenSprint && chosenSprint.capacity) {
    const pointsOfChosenItems = chosenItemIds.map((itemId) => {
      const item = items.find((candidate) => candidate.id === itemId);
      if (item) {
        return item.storyPoints;
      }
      return 0;
    });
    hint = capacityHint(chosenSprint.capacity, pointsOfChosenItems, Number(maxSelections));
  }

  // Ticks an item (it is added to the end of the list) or unticks it.
  function toggleItem(itemId: string) {
    if (chosenItemIds.includes(itemId)) {
      setChosenItemIds(chosenItemIds.filter((id) => id !== itemId));
    } else {
      setChosenItemIds([...chosenItemIds, itemId]);
    }
  }

  // Moves an item one place up (direction -1) or down (direction 1) in the list.
  function moveItem(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= chosenItemIds.length) {
      return; // already at the top or the bottom
    }

    const newOrder = [...chosenItemIds];
    const movedItem = newOrder[index];
    newOrder[index] = newOrder[targetIndex];
    newOrder[targetIndex] = movedItem;
    setChosenItemIds(newOrder);
  }

  // Shows an error message above the form.
  function showError(message: string) {
    setError(message);
  }

  async function save(event: FormEvent) {
    event.preventDefault();

    const picksPerVoter = Number(maxSelections);
    const quorumNumber = Number(quorum);

    // ---- Check everything first, and show a plain message for the first problem ----

    if (!title.trim()) {
      return showError('Give the proposal a title.');
    }
    if (!sprintId) {
      return showError('Choose a sprint. Create one on the Sprints page first if there is none.');
    }
    if (chosenItemIds.length < 2 || chosenItemIds.length > 32) {
      return showError('Choose between 2 and 32 backlog items.');
    }
    if (!Number.isInteger(picksPerVoter) || picksPerVoter < 1 || picksPerVoter > chosenItemIds.length) {
      return showError(`The number of choices per voter must be between 1 and ${chosenItemIds.length}.`);
    }
    if (!Number.isInteger(quorumNumber) || quorumNumber < 0 || quorumNumber > voterCount) {
      return showError(`The quorum must be between 0 and ${voterCount} (the number of voters with a linked wallet).`);
    }
    if (!startTime || !endTime) {
      return showError('Choose a start and an end time.');
    }

    // No dates that have already gone.
    const nowSeconds = effectiveNow(now);
    const startSeconds = Date.parse(startTime) / 1000;
    const endSeconds = Date.parse(endTime) / 1000;
    if (startSeconds < nowSeconds - START_GRACE_IN_SECONDS) {
      return showError('The start time is in the past. Choose now or a later time.');
    }
    if (endSeconds <= nowSeconds) {
      return showError('The end time is in the past. Choose a time in the future.');
    }
    if (new Date(endTime) <= new Date(startTime)) {
      return showError('The end time must be later than the start time.');
    }

    // ---- Save ----

    setBusy(true);
    setError(null);
    try {
      const createdProposal = await getApi().createProposal(projectId, {
        title: title.trim(),
        sprintId: sprintId,
        itemIds: chosenItemIds,
        maxSelections: picksPerVoter,
        quorum: quorumNumber,
        startTime: localInputToIso(startTime),
        endTime: localInputToIso(endTime),
      });

      // Empty the title and the chosen items, then tell the page.
      setTitle('');
      setChosenItemIds([]);
      onCreated(createdProposal);
    } catch (err) {
      setError(plainErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // "s" for the word "voter" when there is not exactly one.
  let voterWord = 'voters';
  if (voterCount === 1) {
    voterWord = 'voter';
  }

  return (
    // noValidate: the browser's own date message is replaced by the plain one above.
    // The min of the date fields still greys out past days.
    <form onSubmit={save} noValidate data-testid="proposal-form" className="proposal-form-body">
      <ErrorAlert message={error} testId="proposal-form-error" />

      <div className="grid two">
        <Field id="proposal-title" label="Title">
          <input
            id="proposal-title"
            type="text"
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            data-testid="proposal-title"
            placeholder="e.g. Sprint 1 backlog vote"
          />
        </Field>
        <Field id="proposal-sprint" label="Sprint">
          <select
            id="proposal-sprint"
            value={sprintId}
            onChange={(event) => setSprintId(event.target.value)}
            data-testid="proposal-sprint"
          >
            {sprints.length === 0 && <option value="">No sprint yet</option>}
            {sprints.map((sprint) => (
              <option key={sprint.id} value={sprint.id}>
                {sprint.name} (capacity {sprint.capacity})
              </option>
            ))}
          </select>
        </Field>
      </div>

      {/* Item picker: tick the items people can vote for */}
      <fieldset className="proposal-items-fieldset">
        <legend className="proposal-items-legend">
          Backlog items to vote on
          <span className="proposal-items-count">choose 2–32 · {chosenItemIds.length} selected</span>
        </legend>
        <div className="proposal-items-list">
          {items.length === 0 && <p className="proposal-items-empty">No backlog items yet.</p>}
          {items.map((item) => {
            const isChosen = chosenItemIds.includes(item.id);

            let labelClass = 'proposal-item-check';
            if (isChosen) {
              labelClass += ' proposal-item-check--on';
            }

            return (
              <label key={item.id} className={labelClass}>
                <input
                  type="checkbox"
                  checked={isChosen}
                  onChange={() => toggleItem(item.id)}
                  data-testid="proposal-item-option"
                  data-title={item.title}
                />
                <span className="proposal-item-check-title">{item.title}</span>
                <span className="proposal-item-check-pts">{item.storyPoints} pts</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* Order of the chosen items. The order breaks ties: the higher item wins when votes are equal. */}
      {chosenItemIds.length > 0 && (
        <div className="proposal-order-section">
          <h3 className="proposal-order-title" id="order-label">
            Order of candidates
          </h3>
          <p className="proposal-order-hint">Tie-breaker: an item higher in this list wins when votes are equal.</p>
          <ol className="proposal-order-list" aria-labelledby="order-label" data-testid="proposal-order">
            {chosenItemIds.map((itemId, index) => (
              <li key={itemId} className="proposal-order-row" data-testid="proposal-order-row">
                <span className="proposal-order-num">{index + 1}.</span>
                <span className="proposal-order-name">{titleOfItem(itemId)}</span>
                <button
                  type="button"
                  className="proposal-order-btn"
                  onClick={() => moveItem(index, -1)}
                  disabled={index === 0}
                  aria-label={`Move ${titleOfItem(itemId)} up`}
                  data-testid="proposal-move-up"
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="18 15 12 9 6 15" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="proposal-order-btn"
                  onClick={() => moveItem(index, 1)}
                  disabled={index === chosenItemIds.length - 1}
                  aria-label={`Move ${titleOfItem(itemId)} down`}
                  data-testid="proposal-move-down"
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Voting rules and dates */}
      <div className="grid two">
        <Field
          id="proposal-max"
          label="Items each voter may pick"
          hint="Capped approval voting: each voter gives one vote to every item they pick, up to this number."
        >
          <input
            id="proposal-max"
            type="number"
            min={1}
            max={32}
            value={maxSelections}
            onChange={(event) => setMaxSelections(event.target.value)}
            aria-describedby="proposal-max-hint"
            data-testid="proposal-max"
          />
        </Field>
        <Field
          id="proposal-quorum"
          label="Quorum (minimum voters)"
          hint={`0 means no quorum. ${voterCount} ${voterWord} have a linked wallet.`}
        >
          <input
            id="proposal-quorum"
            type="number"
            min={0}
            max={200}
            value={quorum}
            onChange={(event) => setQuorum(event.target.value)}
            aria-describedby="proposal-quorum-hint"
            data-testid="proposal-quorum"
          />
        </Field>
        <Field id="proposal-start" label="Voting starts" hint="Prefilled with the current time. Dates in the past cannot be chosen.">
          <input
            id="proposal-start"
            type="datetime-local"
            value={startTime}
            min={earliestDate}
            onChange={(event) => setStartTime(event.target.value)}
            aria-describedby="proposal-start-hint"
            data-testid="proposal-start"
          />
        </Field>
        <Field id="proposal-end" label="Voting ends" hint="Prefilled as 24 hours after the start. It must be in the future.">
          <input
            id="proposal-end"
            type="datetime-local"
            value={endTime}
            min={earliestEndDate}
            onChange={(event) => setEndTime(event.target.value)}
            aria-describedby="proposal-end-hint"
            data-testid="proposal-end"
          />
        </Field>
      </div>

      {/* A hint about how well the votes can fill the sprint */}
      {hint && (
        <Alert kind={hint.kind} testId="capacity-hint">
          {hint.text}
        </Alert>
      )}

      <button
        type="submit"
        className="item-edit-save-btn"
        disabled={busy}
        data-testid="proposal-create"
        style={{ width: '100%', justifyContent: 'center', marginTop: '0.25rem' }}
      >
        {busy ? 'Saving…' : 'Save proposal'}
      </button>
    </form>
  );
}
