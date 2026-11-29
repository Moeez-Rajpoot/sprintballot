// Unit tests for two small components: StatusBadge and ConfirmDialog.
// "render" draws the component in a pretend browser. "screen" lets us look for text on it.
// "fireEvent" does what a person would do, like clicking a button.

import { render, screen, fireEvent } from '@testing-library/react';
import { StatusBadge } from '@/components/StatusBadge';
import { ConfirmDialog } from '@/components/ConfirmDialog';

describe('StatusBadge', () => {
  it('shows a friendly name for the status of a proposal', () => {
    render(<StatusBadge status="OPEN" />);

    expect(screen.getByText('Voting open')).toBeTruthy();
  });
});

describe('ConfirmDialog', () => {
  it('calls the right function for "Confirm" and for "Cancel"', () => {
    // The two "vi.fn()" are fake handlers: they remember whether they were called.
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog open={true} title="Delete this project?" onConfirm={onConfirm} onCancel={onCancel}>
        This cannot be undone.
      </ConfirmDialog>,
    );

    // The title and the explanation are shown.
    expect(screen.getByText('Delete this project?')).toBeTruthy();

    fireEvent.click(screen.getByText('Confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
