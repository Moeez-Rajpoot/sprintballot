'use client';
// Dev tools box: moves the clock of the test chain forward so voting can end during a demo.
import { useCallback, useEffect, useState } from 'react';
import { useConfig } from '@/context/ConfigContext';
import { plainErrorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';

// Sent to the whole page after the clock was moved, so other parts (like the proposal form) can read the new time.
export const CHAIN_TIME_EVENT = 'sprintballot:chain-time';

export function DevTools() {
  const { config, chainTools } = useConfig();
  const [seconds, setSeconds] = useState('3600'); // what is typed in the input
  // The last time read from the chain (unix seconds) and the moment it was read (milliseconds on this computer).
  const [reading, setReading] = useState<{ chainSeconds: number; readAt: number } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now()); // changes every second, so the clock keeps moving
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Reads the time of the chain.
  const refresh = useCallback(async () => {
    if (!chainTools) {
      return;
    }
    try {
      const time = await chainTools.latestTimestamp();
      setReading({ chainSeconds: time, readAt: Date.now() });
      setError(null);
    } catch (err) {
      setError(plainErrorMessage(err));
    }
  }, [chainTools]);

  // Read the chain time when the box appears, and again every 30 seconds to stay exact.
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  // Move the clock every second between the readings.
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // The chain time now: the last reading plus the seconds that passed since.
  let chainTime: number | null = null;
  if (reading) {
    chainTime = reading.chainSeconds + Math.max(0, Math.floor((nowMs - reading.readAt) / 1000));
  }

  // The box is only for the development chain.
  if (!config?.devWalletEnabled || !chainTools) {
    return null;
  }

  // Moves the clock of the chain forward by the given number of seconds.
  async function fastForward(secondsToMove: number) {
    if (!chainTools) {
      return;
    }
    if (!Number.isFinite(secondsToMove) || secondsToMove < 1) {
      setError('Enter a number of seconds of 1 or more.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const newTime = await chainTools.increaseTime(secondsToMove);
      setReading({ chainSeconds: newTime, readAt: Date.now() });
      setMessage(`Chain time moved forward by ${secondsToMove} seconds.`);
      window.dispatchEvent(new CustomEvent(CHAIN_TIME_EVENT, { detail: newTime }));
    } catch (err) {
      setError(plainErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // What the time pill shows: "…" until the time is known.
  let chainTimeText = '…';
  if (chainTime !== null) {
    chainTimeText = formatDateTime(chainTime);
  }

  // The same time as plain seconds, for tests and screen readers.
  let chainSecondsText = '';
  if (chainTime !== null) {
    chainSecondsText = String(chainTime);
  }

  return (
    <div className="dev-tools" role="region" aria-label="Dev tools">
      <div className="dev-tools-inner">
        <details>
          <summary data-testid="devtools-toggle">
            <span className="dev-tools-label">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="16 18 22 12 16 6" />
                <polyline points="8 6 2 12 8 18" />
              </svg>
              Dev tools
            </span>
            <span className="dev-tools-chain-pill" data-testid="devtools-chain-time">
              {chainTimeText}
            </span>
            <span className="sr-only" data-testid="devtools-chain-seconds">
              {chainSecondsText}
            </span>
          </summary>

          <div className="dev-tools-body">
            <div className="dev-tools-row">
              <label htmlFor="devtools-seconds" className="dev-tools-field-label">
                Fast-forward by
              </label>
              <div className="dev-tools-controls">
                <input
                  id="devtools-seconds"
                  type="number"
                  min={1}
                  value={seconds}
                  onChange={(event) => setSeconds(event.target.value)}
                  data-testid="devtools-seconds"
                  className="dev-tools-input"
                />
                <button
                  type="button"
                  className="dev-tools-btn dev-tools-btn-primary"
                  disabled={busy}
                  onClick={() => void fastForward(Number(seconds))}
                  data-testid="devtools-ffwd"
                >
                  Fast-forward
                </button>
                <button
                  type="button"
                  className="dev-tools-btn"
                  disabled={busy}
                  onClick={() => void fastForward(3600)}
                  data-testid="devtools-ffwd-hour"
                >
                  +1 hr
                </button>
                <button
                  type="button"
                  className="dev-tools-btn"
                  disabled={busy}
                  onClick={() => void fastForward(86400)}
                  data-testid="devtools-ffwd-day"
                >
                  +1 day
                </button>
              </div>
            </div>

            {message && (
              <p className="dev-tools-message" role="status" data-testid="devtools-message">
                {message}
              </p>
            )}
            {error && (
              <p className="dev-tools-message dev-tools-error" role="alert" data-testid="devtools-error">
                {error}
              </p>
            )}
          </div>
        </details>
      </div>
    </div>
  );
}
