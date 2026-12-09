import { useEffect, useState } from 'react';
import { glazeName } from '../../shared/rules';

export function LockMark() {
  return (
    <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="5.5" width="7" height="5" rx="1" />
      <path d="M4 5.5V4a2 2 0 1 1 4 0v1.5" />
    </svg>
  );
}

export function EraseIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 13H14" />
      <path d="M3.2 9.4 8.6 4a1.5 1.5 0 0 1 2.1 0l2.1 2.1a1.5 1.5 0 0 1 0 2.1L8 13H4.8L3.2 11.4a1.4 1.4 0 0 1 0-2Z" />
    </svg>
  );
}

export function UndoIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5.5 4.5 2.5 7.5l3 3" />
      <path d="M3 7.5h6.5a3.5 3.5 0 1 1 0 7H8" />
    </svg>
  );
}

export function ResetIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 4.5v3h3" />
      <path d="M3.8 7.5a5 5 0 1 1 1.1 4.2" />
    </svg>
  );
}

export function Glaze({ v, size = 'md' }: { v: number; size?: 'sm' | 'md' }) {
  return (
    <span className={`rk-chip rk-g${v} rk-chip-${size}`} role="img" aria-label={`${glazeName(v)} ${v}`}>
      <span aria-hidden="true">{v || ''}</span>
    </span>
  );
}

export function Edge({ edge, label, size = 'sm' }: { edge: readonly number[]; label: string; size?: 'sm' | 'md' }) {
  return (
    <span className="rk-edge-inline" aria-label={`${label}: ${edge.map(glazeName).join(', ')}`}>
      {edge.map((v, i) => (
        <Glaze key={i} v={v} size={size} />
      ))}
    </span>
  );
}

export function MiniTile({
  board,
  highlightCol,
  label,
  edge,
}: {
  board: readonly (readonly number[])[];
  highlightCol?: 0 | 3;
  label: string;
  edge?: readonly number[];
}) {
  if (board.length !== 4) {
    if (edge && edge.length === 4) {
      return (
        <div className="rk-mini rk-house" role="img" aria-label={label}>
          {[0, 1, 2, 3].map((r) =>
            [0, 1, 2, 3].map((c) => {
              const v = edge[r] ?? 0;
              return c === 3 ? (
                <span key={`${r}-${c}`} className={`rk-mini-cell rk-g${v} rk-mini-hl`}>
                  <span aria-hidden="true">{v}</span>
                </span>
              ) : (
                <span key={`${r}-${c}`} className="rk-mini-cell rk-house-blank" aria-hidden="true">
                  ·
                </span>
              );
            })
          )}
        </div>
      );
    }
    return (
      <div className="rk-mini rk-mini-missing" aria-label={label}>
        ?
      </div>
    );
  }
  return (
    <div className="rk-mini" role="img" aria-label={label}>
      {board.map((row, r) =>
        row.map((v, c) => (
          <span key={`${r}-${c}`} className={`rk-mini-cell rk-g${v} ${highlightCol === c ? 'rk-mini-hl' : ''}`}>
            <span aria-hidden="true">{v}</span>
          </span>
        ))
      )}
    </div>
  );
}

export function HouseTile({ edge }: { edge: readonly number[] }) {
  return (
    <div className="rk-mini rk-house" role="img" aria-label={`House seed edge ${edge.map(glazeName).join(', ')}`}>
      {[0, 1, 2, 3].map((r) =>
        [0, 1, 2, 3].map((c) => {
          const v = edge[r] ?? 0;
          return c === 3 ? (
            <span key={`${r}-${c}`} className={`rk-mini-cell rk-g${v} rk-mini-hl`}>
              <span aria-hidden="true">{v}</span>
            </span>
          ) : (
            <span key={`${r}-${c}`} className="rk-mini-cell rk-house-blank" />
          );
        })
      )}
    </div>
  );
}

export function Sparks({ seam }: { seam: number }) {
  return (
    <span className="rk-sparks" aria-label={`${seam} of 4 seam sparks`}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} aria-hidden="true" className={i < seam ? 'rk-spark on' : 'rk-spark'}>
          {i < seam ? '◆' : '◇'}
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
    <span className="rk-tabular">
      New kiln in {h}h {m}m <span className="rk-muted">(00:00 UTC · {local} local)</span>
    </span>
  );
}
