'use client';
// Form to add a backlog item or edit an existing one, including what it depends on.
// If `item` is given the form edits that item, otherwise it adds a new one.
import { useState, type FormEvent } from 'react';
import { getApi } from '@/lib/api';
import { plainErrorMessage } from '@/lib/errors';
import type { Item } from '@/lib/types';
import { ErrorAlert, Field } from './ui';

export function ItemForm({
  projectId,
  item,
  allItems,
  onDone,
  onCancel,
}: {
  projectId: string;
  item?: Item;
  allItems: Item[];
  onDone(): void;
  onCancel?(): void;
}) {
  // The starting values: those of the item when editing, empty (3 points) when adding.
  let startTitle = '';
  let startDescription = '';
  let startPoints = '3';
  let startDependencies: string[] = [];
  if (item) {
    startTitle = item.title;
    startDescription = item.description;
    startPoints = String(item.storyPoints);
    startDependencies = item.dependsOn;
  }

  const [title, setTitle] = useState(startTitle);
  const [description, setDescription] = useState(startDescription);
  const [points, setPoints] = useState(startPoints);
  const [dependencies, setDependencies] = useState<string[]>(startDependencies);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The items this item can depend on: all the others (an item cannot depend on itself).
  const otherItems = allItems.filter((other) => !item || other.id !== item.id);

  // Ticks or unticks a dependency.
  function toggleDependency(itemId: string) {
    if (dependencies.includes(itemId)) {
      setDependencies(dependencies.filter((id) => id !== itemId));
    } else {
      setDependencies([...dependencies, itemId]);
    }
  }

  // True when the ticked dependencies are different from the saved ones.
  function dependenciesChanged(): boolean {
    let before: string[] = [];
    if (item) {
      before = item.dependsOn;
    }

    if (dependencies.length !== before.length) {
      return true;
    }
    for (const id of dependencies) {
      if (!before.includes(id)) {
        return true;
      }
    }
    return false;
  }

  async function save(event: FormEvent) {
    event.preventDefault();

    const storyPoints = Number(points);
    const pointsAreValid = Number.isInteger(storyPoints) && storyPoints >= 1 && storyPoints <= 100;
    if (!pointsAreValid) {
      setError('Story points must be a whole number from 1 to 100.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const api = getApi();
      const input = { title: title.trim(), description: description.trim(), storyPoints: storyPoints };

      // Save the item itself: change the existing one, or add a new one.
      let savedItem: Item;
      if (item) {
        savedItem = await api.updateItem(item.id, input);
      } else {
        savedItem = await api.createItem(projectId, input);
      }

      // Save the dependencies only when they changed.
      if (dependenciesChanged()) {
        await api.setDependencies(savedItem.id, dependencies);
      }

      // After adding a new item, empty the form so the next one can be added.
      if (!item) {
        setTitle('');
        setDescription('');
        setPoints('3');
        setDependencies([]);
      }
      onDone();
    } catch (err) {
      setError(plainErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // Ids of the fields must be different for every form on the page, so each one gets its own prefix.
  let idPrefix = 'new-item';
  let formTestId = 'item-form';
  let saveButtonText = 'Add item';
  if (item) {
    idPrefix = `edit-${item.id}`;
    formTestId = 'item-edit-form';
    saveButtonText = 'Save changes';
  }

  return (
    <form onSubmit={save} data-testid={formTestId}>
      <ErrorAlert message={error} testId="item-error" />

      <div className="grid two">
        <Field id={`${idPrefix}-title`} label="Title">
          <input
            id={`${idPrefix}-title`}
            type="text"
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            data-testid="item-title"
          />
        </Field>
        <Field id={`${idPrefix}-points`} label="Story points" hint="A whole number from 1 to 100.">
          <input
            id={`${idPrefix}-points`}
            type="number"
            min={1}
            max={100}
            required
            value={points}
            onChange={(event) => setPoints(event.target.value)}
            aria-describedby={`${idPrefix}-points-hint`}
            data-testid="item-points"
          />
        </Field>
      </div>

      <Field id={`${idPrefix}-description`} label="Description (optional)">
        <textarea
          id={`${idPrefix}-description`}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          data-testid="item-description"
        />
      </Field>

      {/* The list of items this item can depend on. Only shown when there are other items. */}
      {otherItems.length > 0 && (
        <fieldset style={{ border: '1px solid var(--border)', borderRadius: 8, marginBottom: '0.85rem' }} data-testid="item-deps">
          <legend style={{ fontWeight: 600 }}>Needs these items first (dependencies)</legend>
          {otherItems.map((other) => (
            <label key={other.id} className="choice" style={{ padding: '0.2rem 0' }}>
              <input
                type="checkbox"
                checked={dependencies.includes(other.id)}
                onChange={() => toggleDependency(other.id)}
                data-testid="dep-option"
                data-title={other.title}
              />
              <span>
                {other.title} <span className="muted small">({other.storyPoints} points)</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <div className="row">
        <button type="submit" className="btn" disabled={busy} data-testid="item-save">
          {saveButtonText}
        </button>
        {onCancel && (
          <button type="button" className="btn secondary" onClick={onCancel} data-testid="item-cancel">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
