import './index.css';
import './kiln/kiln.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { PulseResponse } from '../shared/api';

// Decorative glaze pattern only — not a puzzle board or solution.
const DECOR = [2, 3, 4, 1, 1, 4, 3, 2];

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

  return (
    <main className="rk-splash">
      <div className="rk-splash-decor" aria-hidden="true">
        {DECOR.map((v, i) => (
          <span key={i} className={`rk-mini-cell rk-g${v}`} />
        ))}
      </div>
      <h1 className="rk-title">Relay Kiln</h1>
      <p className="rk-tag">Fire your tile. Pass the pattern.</p>
      <p className="rk-splash-copy">
        Match the edge the last Redditor left you. Your tile’s edge becomes the next player’s puzzle.
      </p>
      <button type="button" className="rk-fire rk-splash-btn" onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}>
        Open today’s kiln
      </button>
      <p className="rk-muted rk-small">
        {pulse?.official
          ? `No. ${pulse.editionNumber} · ${date} UTC${pulse.firedToday !== undefined ? ` · ${pulse.firedToday} ${pulse.firedToday === 1 ? 'tile' : 'tiles'} fired today` : ''}`
          : pulse
            ? 'Practice kiln'
            : ' '}
      </p>
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
