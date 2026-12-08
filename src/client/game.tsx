import './index.css';
import './kiln/kiln.css';

import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GLAZES } from '../shared/rules';
import type { Analysis } from '../shared/rules';
import { useKiln } from './kiln/useKiln';
import type { Save } from './kiln/useKiln';
import { Board } from './kiln/Board';
import { Rules } from './kiln/Rules';
import { Result } from './kiln/Result';
import { Edge, Sparks } from './kiln/parts';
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
  if (filledEditable === 0)
    return { tone: 'info', text: 'Pick a glaze below, then tap a cell. Try matching their edge in your left column.' };
  const dupCol = a.cols.findIndex((c) => c.state === 'dup');
  if (dupCol >= 0) return { tone: 'warn', text: `Column ${dupCol + 1} repeats a glaze — each column needs all four once.` };
  const over = a.rows.findIndex((r) => r.state === 'over');
  if (over >= 0) return { tone: 'warn', text: `Row ${over + 1} is too hot — it can’t reach heat ${a.rows[over]?.target}.` };
  const short = a.rows.findIndex((r) => r.state === 'short');
  if (short >= 0) return { tone: 'warn', text: `Row ${short + 1} is too cool for heat ${a.rows[short]?.target}.` };
  const stranded = a.flags.some((row) => row.includes('cobalt-stranded'));
  if (stranded) return { tone: 'warn', text: 'A Cobalt is boxed in with no Ash beside it. Cobalt must touch Ash (not diagonally).' };
  if (a.legal) return { tone: 'ready', text: 'The tile is sound. Fire it!' };
  if (a.complete && a.cobaltIssues) return { tone: 'warn', text: 'Every Cobalt needs an Ash directly beside it.' };
  if (a.cobaltIssues) return { tone: 'info', text: 'Cobalt waiting for an Ash neighbor (up, down, left or right).' };
  return { tone: 'info', text: 'Keep glazing. Rows may repeat; columns may not.' };
}

function SaveBanner({ save, onRetry, onReload, onPractice }: { save: Save; onRetry: () => void; onReload: () => void; onPractice: () => void }) {
  if (save.kind !== 'failed') return null;
  const stale = save.code === 'stale' || save.code === 'no-attempt' || save.code === 'parent-mismatch';
  return (
    <div className="rk-status rk-status-error" role="alert">
      <b>Not saved.</b> {save.message}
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

function contactLabel(a: Analysis): string {
  const stranded = a.flags.flat().filter((f) => f === 'cobalt-stranded').length;
  if (stranded) return `${stranded} ✕`;
  if (a.cobaltIssues) return '…';
  return '✓';
}

export const App = () => {
  const k = useKiln();
  const [showRules, setShowRules] = useState(() => !seenRules());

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

  if (k.phase === 'loading' || !k.today) {
    if (k.phase === 'load-error')
      return (
        <main className="rk-app rk-center-screen">
          <h1 className="rk-title">Relay Kiln</h1>
          <p className="rk-status rk-status-error" role="alert">{k.loadError}</p>
          <button type="button" className="rk-btn rk-btn-primary" onClick={() => void k.reload()}>
            Try again
          </button>
        </main>
      );
    return (
      <main className="rk-app rk-center-screen" aria-busy="true">
        <div className="rk-kiln-door" aria-hidden="true" />
        <p className="rk-muted">Warming the kiln…</p>
      </main>
    );
  }

  const t = k.today;
  const a = k.analysis;
  const date = new Date(`${t.dayUTC}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }).toUpperCase();
  const filledEditable = k.board.reduce((n, row, r) => n + row.filter((v, c) => v !== 0 && !k.isAnchor(r, c)).length, 0);
  const g = a ? guidance(a, filledEditable) : null;
  const rulesVisible = showRules && k.phase === 'play';

  const modeBadge = k.practice
    ? t.mode === 'guest'
      ? 'Guest practice · unsaved'
      : 'Practice · unsaved'
    : t.mode === 'done'
      ? 'Fired · saved'
      : 'Official · 1 firing today';

  return (
    <main className="rk-app">
      <header className="rk-header">
        <div>
          <h1 className="rk-title">Relay Kiln</h1>
          <p className="rk-tag">Fire your tile. Pass the pattern.</p>
        </div>
        <div className="rk-header-right">
          <span className="rk-date">
            {t.editionNumber > 0 ? `No. ${t.editionNumber} · ` : ''}
            {date} UTC
          </span>
          <button type="button" className="rk-link" onClick={() => (rulesVisible ? closeRules() : openRules())} aria-expanded={rulesVisible}>
            {rulesVisible ? 'Hide rules' : 'Rules'}
          </button>
        </div>
      </header>

      {t.notice && <p className="rk-status rk-status-practice" role="status">{t.notice}</p>}

      <section className="rk-neighbor" aria-label="Your neighbor">
        <div>
          <span className="rk-muted">Your neighbor</span>
          <b>{t.parent.kind === 'house' ? 'House seed' : `${tileLabel(t.parent.id)} · a real Redditor`}</b>
          {t.parent.kind === 'house' && (
            <span className="rk-muted rk-small">
              {t.mode === 'guest'
                ? 'Guests always start from the House.'
                : t.mode === 'done'
                  ? 'You opened today’s relay from the House edge.'
                  : t.mode === 'practice'
                    ? 'Practice uses the House edge.'
                    : 'Nobody has fired here today yet — you open the relay.'}
            </span>
          )}
        </div>
        <Edge edge={t.parent.edge} label="Their edge" />
      </section>

      <span className={`rk-badge ${k.practice ? 'rk-badge-practice' : 'rk-badge-official'}`}>{modeBadge}</span>

      {k.phase === 'result' && (k.save.kind === 'saved' || k.save.kind === 'practice') ? (
        <Result today={t} board={k.board} save={k.save} onPractice={k.startPractice} />
      ) : (
        a && (
          <>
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

            <div className="rk-meter" aria-live="polite">
              <span>Heat {a.rowsOk}/4</span>
              <span>Columns {a.colsOk}/4</span>
              <span>Contact {contactLabel(a)}</span>
              <span className="rk-meter-seam">
                Seam <Sparks seam={a.seam} />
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
                className={`rk-btn ${k.glaze === 0 ? 'rk-selected-tool' : ''}`}
                aria-pressed={k.glaze === 0}
                onClick={() => k.setGlaze(0)}
              >
                Erase
              </button>
              <button type="button" className="rk-btn" onClick={k.undo} disabled={!k.canUndo}>
                Undo
              </button>
              <button type="button" className="rk-btn" onClick={k.reset} disabled={filledEditable === 0}>
                Reset
              </button>
            </div>

            <SaveBanner save={k.save} onRetry={() => void k.fire()} onReload={() => void k.reload()} onPractice={k.continuePracticeHere} />

            <button
              type="button"
              className="rk-fire"
              disabled={!a.legal || k.firing || k.save.kind === 'saving'}
              onClick={() => void k.fire()}
            >
              {k.firing ? 'Firing…' : k.practice ? 'Fire practice tile' : 'Fire tile'}
              <span className="rk-fire-sub">
                {a.legal ? `${600 + 100 * a.seam} pts${k.practice ? ' · unsaved' : ' · final for today'}` : 'complete a legal tile to fire'}
              </span>
            </button>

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
