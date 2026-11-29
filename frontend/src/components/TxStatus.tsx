// Shows the state of a blockchain transaction in plain words.
import type { TxState } from '@/hooks/useTx';

// The title of each step.
const PHASE_TITLES: Record<string, string> = {
  wallet: 'Waiting for wallet',
  confirming: 'Waiting for confirmation',
  confirmed: 'Confirmed',
  failed: 'Failed',
};

// A short explanation of each step.
const PHASE_HELP: Record<string, string> = {
  wallet: 'Approve the request in your wallet.',
  confirming: 'The transaction was sent. Waiting for the chain to include it.',
  confirmed: 'The chain accepted the transaction.',
};

export function TxStatus({ state }: { state: TxState }) {
  // Nothing is happening: show nothing.
  if (state.phase === 'idle') {
    return null;
  }

  return (
    <div className={`tx ${state.phase}`} role="status" aria-live="polite" data-testid="tx-status" data-phase={state.phase}>
      <div>
        {state.label && <span className="muted">{state.label}: </span>}
        <span className="state" data-testid="tx-phase">
          {PHASE_TITLES[state.phase]}
        </span>
      </div>

      {state.phase !== 'failed' && <div className="small">{PHASE_HELP[state.phase]}</div>}

      {state.error && <div data-testid="tx-error">{state.error}</div>}

      {state.hash && (
        <div className="small">
          Transaction:{' '}
          <span className="mono" data-testid="tx-hash" title={state.hash}>
            {state.hash}
          </span>
        </div>
      )}
    </div>
  );
}
