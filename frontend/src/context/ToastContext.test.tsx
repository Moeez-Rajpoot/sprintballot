import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast, type ToastInput } from './ToastContext';

function Trigger({ input }: { input: ToastInput }) {
  const toast = useToast();
  return (
    <>
      <button onClick={() => toast.show(input)}>show</button>
      <button onClick={() => toast.dismiss('same')}>dismiss</button>
    </>
  );
}

const renderWith = (input: ToastInput) => render(<ToastProvider><Trigger input={input} /></ToastProvider>);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('toast notifications', () => {
  it('shows a toast with a title and a message, and announces an error as an alert', () => {
    renderWith({ kind: 'error', title: 'Close voting: Failed', message: 'Voting is still open.' });
    fireEvent.click(screen.getByText('show'));
    const toast = screen.getByTestId('toast');
    expect(toast).toHaveAttribute('role', 'alert');
    expect(toast).toHaveTextContent('Close voting: Failed');
    expect(toast).toHaveTextContent('Voting is still open.');
  });

  it('announces other kinds politely, as a status', () => {
    renderWith({ kind: 'success', message: 'Saved.' });
    fireEvent.click(screen.getByText('show'));
    expect(screen.getByTestId('toast')).toHaveAttribute('role', 'status');
  });

  it('goes away by itself after its time', () => {
    renderWith({ kind: 'success', message: 'Saved.' });
    fireEvent.click(screen.getByText('show'));
    act(() => { vi.advanceTimersByTime(4900); });
    expect(screen.getByTestId('toast')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });

  it('keeps an error longer than a success message', () => {
    renderWith({ kind: 'error', message: 'Nope.' });
    fireEvent.click(screen.getByText('show'));
    act(() => { vi.advanceTimersByTime(9000); });
    expect(screen.getByTestId('toast')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1500); });
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });

  it('stays while the mouse is over it and leaves a little later', () => {
    renderWith({ kind: 'success', message: 'Saved.' });
    fireEvent.click(screen.getByText('show'));
    const toast = screen.getByTestId('toast');
    fireEvent.mouseEnter(toast);
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByTestId('toast')).toBeInTheDocument();
    fireEvent.mouseLeave(toast);
    act(() => { vi.advanceTimersByTime(3100); });
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });

  it('can be closed with the button', () => {
    renderWith({ kind: 'info', message: 'Hello.' });
    fireEvent.click(screen.getByText('show'));
    fireEvent.click(screen.getByTestId('toast-close'));
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });

  it('replaces a toast with the same id instead of stacking copies', () => {
    renderWith({ id: 'same', kind: 'error', message: 'Again.' });
    fireEvent.click(screen.getByText('show'));
    fireEvent.click(screen.getByText('show'));
    expect(screen.getAllByTestId('toast')).toHaveLength(1);
    fireEvent.click(screen.getByText('dismiss'));
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });

  it('stays until closed when the duration is 0', () => {
    renderWith({ kind: 'warning', message: 'Read me.', duration: 0 });
    fireEvent.click(screen.getByText('show'));
    act(() => { vi.advanceTimersByTime(120_000); });
    expect(screen.getByTestId('toast')).toBeInTheDocument();
  });

  it('does nothing, and does not crash, outside a provider', () => {
    render(<Trigger input={{ message: 'x' }} />);
    fireEvent.click(screen.getByText('show'));
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });
});
