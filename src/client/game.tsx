import './index.css';
import './kiln/kiln.css';

import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GLAZES } from '../shared/rules';
import type { Analysis } from '../shared/rules';
import { useKiln } from './kiln/useKiln';
import type { Save } from './kiln/useKiln';
import { Board } from './kiln/Board';
import { Rules } from './kiln/Rules';
import { Result } from './kiln/Result';
import { EraseIcon, ResetIcon, Sparks, UndoIcon } from './kiln/parts';
import { tileLabel } from './kiln/format';

const ONBOARD_KEY = 'rk:onboarded:v1';

const seenRules = () => {
  try {
    return localStorage.getItem(ONBOARD_KEY) === '1';
  } catch {
    return false;
  }
};

function guidance(a: Analysis, filledEditable: number): { tone: 'info' | 'warn' | 'ready'; text: string } {
  const dupCol = a.cols.findIndex((c) => c.state === 'dup');
  if (dupCol >= 0) return { tone: 'warn', text: `Column ${dupCol + 1} repeats a glaze.` };
  const over = a.rows.findIndex((r) => r.state === 'over');
  if (over >= 0) return { tone: 'warn', text: `Row ${over + 1} is over heat ${a.rows[over]?.target}.` };
  const short = a.rows.findIndex((r) => r.state === 'short');
  if (short >= 0) return { tone: 'warn', text: `Row ${short + 1} can’t reach heat ${a.rows[short]?.target}.` };
  const stranded = a.flags.some((row) => row.includes('cobalt-stranded'));
  if (stranded) return { tone: 'warn', text: 'Cobalt (4) needs an Ash (1) beside it.' };
  if (a.legal) return { tone: 'ready', text: 'Tile is sound — ready to fire.' };
  if (a.complete && a.cobaltIssues) return { tone: 'warn', text: 'Every Cobalt (4) needs an Ash (1) beside it.' };
  if (filledEditable === 0)
    return { tone: 'info', text: 'Tap a glaze, then a cell. Left matches earn +100.' };
  if (filledEditable < 4)
    return { tone: 'info', text: 'Match left for +100. Hit row heats; keep columns 1–4 unique.' };
  if (a.cobaltIssues) return { tone: 'info', text: 'Cobalt (4) needs an Ash (1) beside it (not diagonally).' };
  return { tone: 'info', text: 'Rows may repeat glazes; columns may not.' };
}

function SaveBanner({ save, onRetry, onReload, onPractice }: { save: Save; onRetry: () => void; onReload: () => void; onPractice: () => void }) {
  if (save.kind !== 'failed') return null;
  const stale = save.code === 'stale' || save.code === 'no-attempt' || save.code === 'parent-mismatch';
  return (
    <div className="rk-status rk-status-error" role="alert">
      <b>{save.uncertain ? 'Save not confirmed.' : 'Not saved.'}</b> {save.message}
      <div className="rk-actions">
        {save.retryable && (
          <button type="button" className="rk-btn rk-btn-primary" onClick={onRetry}>
            Retry save
          </button>
        )}
        {stale && (
          <button type="button" className="rk-btn rk-btn-primary" onClick={onReload}>
            Load today’s kiln
          </button>
        )}
        {(stale || save.code === 'unauthenticated') && (
          <button type="button" className="rk-btn" onClick={onPractice}>
            Keep practicing (unsaved)
          </button>
        )}
      </div>
    </div>
  );
}

function contactStatus(a: Analysis): { tone: 'ok' | 'pending' | 'warn'; text: string } {
  const stranded = a.flags.flat().filter((f) => f === 'cobalt-stranded').length;
  if (stranded) return { tone: 'warn', text: `${stranded} blocked` };
  if (a.cobaltIssues) return { tone: a.complete ? 'warn' : 'pending', text: 'needs Ash' };
  return { tone: 'ok', text: '✓' };
}

export const App = () => {
  const k = useKiln();
  const [showRules, setShowRules] = useState(() => !seenRules());
  const [firedThisSession, setFiredThisSession] = useState(false);
  const setGlaze = k.setGlaze;
  const playPhase = k.phase === 'play';

  useEffect(() => {
    if (!playPhase) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        setGlaze(Number(e.key));
      } else if (e.key === '0' || e.key === 'Backspace' || e.key === 'Delete') {
        setGlaze(0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playPhase, setGlaze]);

  const closeRules = () => {
    setShowRules(false);
    try {
      localStorage.setItem(ONBOARD_KEY, '1');
    } catch {
      /* ignore */
    }
  };

  const openRules = () => {
    setShowRules(true);
    setTimeout(() => document.getElementById('rk-rules-title')?.scrollIntoView({ block: 'center' }), 30);
  };

  const handleFire = () => {
    setFiredThisSession(true);
    void k.fire();
  };

  const handleReload = () => {
    setFiredThisSession(false);
    void k.reload();
  };

  if (k.phase === 'loading' || !k.today) {
    if (k.phase === 'load-error')
      return (
        <main className="rk-app rk-center-screen">
          <h1 className="rk-title">Relay Kiln</h1>
          <p className="rk-status rk-status-error" role="alert">
            {k.loadError}
          </p>
          <button type="button" className="rk-btn rk-btn-primary" onClick={handleReload}>
            Try again
          </button>
        </main>
      );
    return (
      <main className="rk-app rk-center-screen" aria-busy="true">
        <div className="rk-kiln-door" aria-hidden="true" />
        <p className="rk-muted rk-small">Warming the kiln…</p>
      </main>
    );
  }

  const t = k.today;
  const a = k.analysis;
  const date = new Date(`${t.dayUTC}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }).toUpperCase();
  const filledEditable = k.board.reduce((n, row, r) => n + row.filter((v, c) => v !== 0 && !k.isAnchor(r, c)).length, 0);
  const g = a ? guidance(a, filledEditable) : null;
  const rulesVisible = showRules && k.phase === 'play';
  const contact = a ? contactStatus(a) : { tone: 'ok' as const, text: '✓' };

  const modeBadge = k.practice
    ? t.mode === 'guest'
      ? 'Guest practice · unsaved'
      : 'Practice · unsaved'
    : t.mode === 'done'
      ? 'Fired · saved'
      : 'Official · One attempt daily';

  return (
    <main className={`rk-app ${k.phase === 'play' ? 'rk-app-play' : ''}`}>
      <header className="rk-header">
        <div className="rk-title-block">
          <h1 className="rk-title">Relay Kiln</h1>
          <span className="rk-date">
            {t.editionNumber > 0 ? `No. ${t.editionNumber} · ` : ''}
            {date} UTC
          </span>
        </div>
        <button type="button" className="rk-link" onClick={() => (rulesVisible ? closeRules() : openRules())} aria-expanded={rulesVisible}>
          {rulesVisible ? 'Hide rules' : 'Rules'}
        </button>
      </header>

      {t.notice && k.phase !== 'result' && (
        <p className="rk-status rk-status-practice" role="status">
          {t.notice}
        </p>
      )}

      <section className="rk-neighbor" aria-label="Your neighbor">
        <div className="rk-neighbor-left">
          <span className="rk-kicker-label">Neighbor</span>
          <span className="rk-neighbor-name">
            {t.parent.kind === 'house' ? 'House seed' : `${tileLabel(t.parent.id)} · Redditor`}
          </span>
          {k.phase === 'play' && <span className="rk-relay-cue">· Match left. Pass right.</span>}
        </div>
        <span className={`rk-mode-note ${k.practice ? 'rk-mode-practice' : 'rk-mode-official'}`}>{modeBadge}</span>
      </section>

      {k.phase === 'result' && (k.save.kind === 'saved' || k.save.kind === 'practice') ? (
        <Result today={t} board={k.board} save={k.save} onPractice={k.startPractice} countIsStale={firedThisSession} />
      ) : (
        a && (
          <>
            <div className="rk-workbench">
              <div className="rk-workbench-board">
                <Board
                  board={k.board}
                  rowTargets={t.rowTargets}
                  parentEdge={t.parent.edge}
                  analysis={a}
                  isAnchor={k.isAnchor}
                  onPlace={k.place}
                  firing={k.firing}
                  disabled={k.save.kind === 'saving'}
                  hintFirstMove={filledEditable === 0}
                />
              </div>

              <div className="rk-workbench-controls">
                <div className="rk-meter" aria-live="polite">
                  <span className={`rk-meter-item rk-meter-item-${contact.tone}`}>
                    <span>Cobalt–Ash</span>
                    <span className="rk-meter-val">{contact.text}</span>
                  </span>
                  <span className="rk-meter-item">
                    <span>Seam (+100)</span>
                    <Sparks seam={a.seam} />
                  </span>
                </div>

                {g && <p className={`rk-guide rk-guide-${g.tone}`}>{g.text}</p>}

                <div className="rk-tray" role="radiogroup" aria-label="Glaze">
                  {GLAZES.map((gl) => (
                    <button
                      key={gl.value}
                      type="button"
                      role="radio"
                      aria-checked={k.glaze === gl.value}
                      className={`rk-glaze rk-g${gl.value} ${k.glaze === gl.value ? 'rk-selected' : ''}`}
                      onClick={() => k.setGlaze(gl.value)}
                    >
                      <span className="rk-glaze-num">{gl.value}</span>
                      <span className="rk-glaze-name">{gl.name}</span>
                    </button>
                  ))}
                </div>

                <div className="rk-tools">
                  <button
                    type="button"
                    className={`rk-tool-btn ${k.glaze === 0 ? 'rk-selected-tool' : ''}`}
                    aria-pressed={k.glaze === 0}
                    onClick={() => k.setGlaze(0)}
                  >
                    <EraseIcon />
                    <span>Erase</span>
                  </button>
                  <button type="button" className="rk-tool-btn" onClick={k.undo} disabled={!k.canUndo}>
                    <UndoIcon />
                    <span>Undo</span>
                  </button>
                  <button type="button" className="rk-tool-btn" onClick={k.reset} disabled={filledEditable === 0}>
                    <ResetIcon />
                    <span>Reset</span>
                  </button>
                </div>

                <SaveBanner save={k.save} onRetry={handleFire} onReload={handleReload} onPractice={k.continuePracticeHere} />

                <button
                  type="button"
                  className="rk-fire"
                  disabled={!a.legal || k.firing || k.save.kind === 'saving'}
                  onClick={handleFire}
                >
                  {k.firing ? 'Firing…' : k.practice ? 'Fire practice tile' : 'Fire tile'}
                  <span className="rk-fire-sub">
                    {a.legal ? `${600 + 100 * a.seam} pts${k.practice ? ' · unsaved' : ' · daily attempt'}` : 'Fill a legal 4×4 tile to fire'}
                  </span>
                </button>
              </div>
            </div>

            {rulesVisible && <Rules onClose={closeRules} />}
          </>
        )
      )}
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
