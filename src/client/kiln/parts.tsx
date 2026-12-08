import { useEffect, useState } from 'react';
import { glazeName } from '../../shared/rules';

export function Glaze({ v, size = 'md' }: { v: number; size?: 'sm' | 'md' }) {
  return (
    <span
      className={`rk-chip rk-g${v} rk-chip-${size}`}
      role="img"
      aria-label={`${glazeName(v)} ${v}`}
    >
      <span aria-hidden="true">{v || ''}</span>
    </span>
  );
}

export function Edge({ edge, label }: { edge: readonly number[]; label: string }) {
  return (
    <span className="rk-edge-inline" aria-label={`${label}: ${edge.map(glazeName).join(', ')}`}>
      {edge.map((v, i) => (
        <Glaze key={i} v={v} size="sm" />
      ))}
    </span>
  );
}

export function MiniTile({
  board,
  highlightCol,
  label,
}: {
  board: readonly (readonly number[])[];
  highlightCol?: 0 | 3;
  label: string;
}) {
  if (board.length !== 4)
    return (
      <div className="rk-mini rk-mini-missing" aria-label={label}>
        ?
      </div>
    );
  return (
    <div className="rk-mini" role="img" aria-label={label}>
      {board.map((row, r) =>
        row.map((v, c) => (
          <span
            key={`${r}-${c}`}
            className={`rk-mini-cell rk-g${v} ${highlightCol === c ? 'rk-mini-hl' : ''}`}
          />
        ))
      )}
    </div>
  );
}

export function HouseTile({ edge }: { edge: readonly number[] }) {
  return (
    <div className="rk-mini rk-house" role="img" aria-label={`House seed edge ${edge.map(glazeName).join(', ')}`}>
      {[0, 1, 2, 3].map((r) =>
        [0, 1, 2, 3].map((c) => (
          <span key={`${r}-${c}`} className={`rk-mini-cell ${c === 3 ? `rk-g${edge[r]} rk-mini-hl` : 'rk-house-blank'}`} />
        ))
      )}
    </div>
  );
}

export function Sparks({ seam }: { seam: number }) {
  return (
    <span className="rk-sparks" aria-label={`${seam} of 4 seam sparks`}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} aria-hidden="true" className={i < seam ? 'rk-spark on' : 'rk-spark'}>
          {i < seam ? '✦' : '○'}
        </span>
      ))}
    </span>
  );
}

export function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const ms = Math.max(0, Date.parse(to) - now);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const local = new Date(to).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return (
    <span>
      New kiln in {h}h {m}m <span className="rk-muted">(00:00 UTC · {local} your time)</span>
    </span>
  );
}
