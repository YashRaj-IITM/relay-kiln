import './index.css';
import './kiln/kiln.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { PulseResponse } from '../shared/api';

// Illustrative work-in-progress relay diagram only — never a completed daily solution.
const EXAMPLE_EDGE = [2, 1, 4, 3] as const;
const EXAMPLE_GRID: readonly (readonly { v: number; anchor?: boolean }[])[] = [
  [{ v: 2, anchor: true }, { v: 0 }, { v: 0 }, { v: 2, anchor: true }],
  [{ v: 0 }, { v: 3 }, { v: 0 }, { v: 0 }],
  [{ v: 4 }, { v: 0 }, { v: 1, anchor: true }, { v: 0 }],
  [{ v: 0 }, { v: 4, anchor: true }, { v: 0 }, { v: 0 }],
];

function SplashRelayPreview() {
  return (
    <figure className="rk-splash-preview" aria-label="Illustrative 4 by 4 ceramic relay example showing an inherited left edge and gold seam matches">
      <div className="rk-splash-diagram" aria-hidden="true">
        <span className="rk-splash-col-head">Edge</span>
        <span />
        <span className="rk-splash-col-head">Your 4×4 tile</span>
        <span />
        <span className="rk-splash-col-head">Next</span>

        <div className="rk-splash-edge-col">
          {EXAMPLE_EDGE.map((v, r) => (
            <span key={r} className={`rk-splash-cell rk-g${v}`}>
              {v}
            </span>
          ))}
        </div>

        <div className="rk-splash-seam-col">
          {EXAMPLE_EDGE.map((v, r) => {
            const first = EXAMPLE_GRID[r]?.[0]?.v ?? 0;
            const matched = first !== 0 && first === v;
            return (
              <div key={r} className={`rk-splash-seam-slot ${matched ? 'is-matched' : ''}`}>
                {matched && <span className="rk-seam-diamond" />}
              </div>
            );
          })}
        </div>

        <div className="rk-splash-grid">
          {EXAMPLE_GRID.map((row, r) =>
            row.map((cell, c) => (
              <span
                key={`${r}-${c}`}
                className={`rk-splash-cell ${cell.v ? `rk-g${cell.v}` : 'rk-empty'} ${cell.anchor ? 'is-anchor' : ''}`}
              >
                {cell.v || ''}
              </span>
            ))
          )}
        </div>

        <div className="rk-splash-out-arrow">→</div>

        <div className="rk-splash-edge-col">
          {[0, 1, 2, 3].map((r) => (
            <span key={r} className="rk-splash-out-slot" />
          ))}
        </div>
      </div>
      <figcaption className="rk-splash-caption">Illustrative example · match their edge to draw gold seams</figcaption>
    </figure>
  );
}

export const Splash = () => {
  const [pulse, setPulse] = useState<PulseResponse | null>(null);

  useEffect(() => {
    fetch('/api/pulse')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PulseResponse | null) => setPulse(d && d.type === 'pulse' ? d : null))
      .catch(() => setPulse(null));
  }, []);

  const date = pulse
    ? new Date(`${pulse.dayUTC}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }).toUpperCase()
    : '';

  const eyebrow = pulse
    ? pulse.official
      ? `No. ${pulse.editionNumber} · ${date} UTC`
      : `Practice kiln · ${date} UTC`
    : 'Daily ceramic relay';

  const communityLine = pulse
    ? pulse.official
      ? pulse.firedToday === 0
        ? 'Be the first to fire a tile.'
        : pulse.firedToday !== undefined
          ? `${pulse.firedToday} ${pulse.firedToday === 1 ? 'tile' : 'tiles'} fired today`
          : 'Official daily relay'
      : 'Practice kiln · unsaved'
    : 'Warming today’s kiln…';

  return (
    <main className="rk-splash">
      <header className="rk-splash-head">
        <p className="rk-splash-eyebrow">{eyebrow}</p>
        <h1 className="rk-title rk-splash-title">Relay Kiln</h1>
      </header>

      <SplashRelayPreview />

      <p className="rk-splash-copy">
        Match the edge left by the last Redditor. Fire a legal 4×4 tile — your outgoing edge becomes the next player’s puzzle.
      </p>

      <div className="rk-splash-cta">
        <button type="button" className="rk-fire rk-splash-btn" onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}>
          {pulse?.official ? 'Play today’s kiln' : 'Open kiln'}
        </button>
        <p className="rk-splash-meta">{communityLine}</p>
      </div>
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
