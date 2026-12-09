import { useState } from 'react';
import { showToast } from '@devvit/web/client';
import type { TodayResponse } from '../../shared/api';
import type { Save } from './useKiln';
import { Countdown, Edge, HouseTile, MiniTile, Sparks } from './parts';
import { tileLabel } from './format';

type Props = {
  today: TodayResponse;
  board: number[][];
  save: Extract<Save, { kind: 'saved' | 'practice' }>;
  onPractice: () => void;
  countIsStale?: boolean;
};

const seamLine = (seam: number) =>
  seam === 4 ? 'Perfect seam' : seam === 0 ? 'No seam sparks — legal tile fired' : `${seam} of 4 seam sparks`;

export function Result({ today, board, save, onPractice, countIsStale = false }: Props) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const official = save.kind === 'saved';
  const relayPending = official && save.relayPending;
  const seam = official ? save.receipt.seam : save.seam;
  const score = official ? save.receipt.score : save.score;
  const out = official ? save.receipt.rightEdge : save.rightEdge;
  const myLabel = official ? tileLabel(save.receipt.id) : 'Practice tile';
  const parentName = today.parent.kind === 'house' ? 'House seed' : tileLabel(today.parent.id);
  const parentHasBoard = today.parent.kind === 'tile' && today.parent.board.length === 4;
  const parentSub =
    today.parent.kind === 'house'
      ? 'Opening edge'
      : parentHasBoard
        ? 'Prior Redditor'
        : 'Prior Redditor · tile unavailable';

  const outgoingConsequence = official
    ? relayPending
      ? 'This right edge enters today’s relay once publication succeeds.'
      : 'The pattern you leave — this right edge may become another Redditor’s starting puzzle.'
    : 'In an official firing, this right edge becomes the next player’s starting puzzle.';

  const copyReceipt = async () => {
    const edition = today.editionNumber > 0 ? `No. ${today.editionNumber}` : today.dayUTC;
    const sparks = Array.from({ length: 4 }, (_, i) => (i < seam ? '◆' : '◇')).join('');
    const line = [
      `Relay Kiln · ${edition}${official ? '' : ' (Practice)'}`,
      `${score}/1000 · ${sparks} (${seam}/4 seam)`,
      `${parentName} → ${myLabel}`,
      `Outgoing edge: ${out.join(' · ')}`,
    ].join('\n');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(line);
      setCopyState('copied');
      setTimeout(() => setCopyState('idle'), 2200);
      try {
        showToast('Receipt copied');
      } catch {
        /* outside Devvit host */
      }
    } catch {
      setCopyState('failed');
      try {
        showToast('Copy unavailable here');
      } catch {
        /* outside Devvit host */
      }
    }
  };

  return (
    <section className="rk-result" aria-labelledby="rk-result-title">
      <div className="rk-placard">
        <div className="rk-placard-head">
          <p className={`rk-kicker ${official ? '' : 'rk-kicker-practice'}`}>
            {official ? (relayPending ? 'Receipt saved · relay link pending' : 'Official receipt · saved') : 'Practice firing · unsaved'}
          </p>
          <h2 id="rk-result-title" className="rk-score">
            {score}
            <span className="rk-score-of"> / 1000</span>
          </h2>
          <p className="rk-seamline">
            <Sparks seam={seam} /> <span>{seamLine(seam)}</span>
          </p>
        </div>

        <div className="rk-exhibit" aria-label="Lineage and matched seams">
          <div className="rk-exhibit-grid">
            <div className="rk-lineage-card">
              {today.parent.kind === 'house' ? (
                <HouseTile edge={today.parent.edge} />
              ) : (
                <MiniTile
                  board={today.parent.board}
                  edge={today.parent.edge}
                  highlightCol={3}
                  label={
                    parentHasBoard
                      ? `${parentName}, fired by an earlier player`
                      : `${parentName}, full tile unavailable, showing inherited edge`
                  }
                />
              )}
            </div>

            <div className="rk-exhibit-seam-col" aria-hidden="true">
              {[0, 1, 2, 3].map((r) => {
                const matched = (board[r]?.[0] ?? 0) !== 0 && board[r]?.[0] === today.parent.edge[r];
                return (
                  <div key={r} className={`rk-exhibit-seam-row ${matched ? 'is-matched' : ''}`}>
                    {matched && <span className="rk-seam-diamond" />}
                  </div>
                );
              })}
            </div>

            <div className="rk-lineage-card rk-mine">
              <MiniTile board={board} highlightCol={3} label={`${myLabel}, your glazed tile`} />
            </div>
          </div>

          <div className="rk-exhibit-labels">
            <div className="rk-exhibit-label">
              <span>{parentName}</span>
              <span className="rk-muted rk-small">{parentSub}</span>
            </div>
            <div className="rk-exhibit-label">
              <span>{myLabel}</span>
              <span className="rk-muted rk-small">You</span>
            </div>
          </div>
        </div>

        <div className="rk-outgoing-panel">
          <p className="rk-outgoing-kicker">Your outgoing edge</p>
          <div className="rk-outgoing">
            <Edge edge={out} label="Your outgoing edge" size="md" />
          </div>
          <p className="rk-muted rk-small rk-center" style={{ margin: 0 }}>
            {outgoingConsequence}
          </p>
        </div>

        {official ? (
          relayPending ? (
            <div className="rk-status rk-status-pending" role="status">
              <b>Receipt saved — relay link pending.</b> Your tile is permanently saved for today, but linking it into today’s relay is still pending.
              <p>It retries automatically when you reopen. The next player cannot inherit your edge until publication succeeds.</p>
            </div>
          ) : (
            <div className="rk-status rk-status-saved" role="status">
              <b>Saved to today’s kiln.</b>{' '}
              {save.alreadySaved ? 'This is your fired tile for today — it can’t be changed.' : 'Your receipt is permanent for today.'}
              {today.childrenOfMine !== undefined && today.childrenOfMine > 0 ? (
                <p>
                  <b>
                    {today.childrenOfMine} {today.childrenOfMine === 1 ? 'tile' : 'tiles'}
                  </b>{' '}
                  fired from your edge so far.
                </p>
              ) : (
                <p>The next player to open today’s kiln may inherit your edge — unless someone fires after you first.</p>
              )}
            </div>
          )
        ) : (
          <div className="rk-status rk-status-practice" role="status">
            <b>Practice — not saved.</b>{' '}
            {today.mode === 'guest'
              ? 'Sign in to Reddit to fire an official tile and pass your edge to the next player.'
              : 'Nothing was written to the kiln.'}
          </div>
        )}

        {today.firedToday !== undefined && !relayPending && !countIsStale && (
          <p className="rk-muted rk-small rk-center rk-tabular" style={{ margin: 0 }}>
            {today.firedToday} {today.firedToday === 1 ? 'tile' : 'tiles'} fired in this kiln today
          </p>
        )}
      </div>

      <div className="rk-actions">
        <button type="button" className="rk-btn" onClick={onPractice}>
          {official ? 'Practice this edge (unsaved)' : 'Try another tile'}
        </button>
        <button type="button" className="rk-btn" onClick={() => void copyReceipt()}>
          {copyState === 'copied' ? 'Receipt copied' : 'Copy receipt'}
        </button>
      </div>

      {copyState === 'failed' && (
        <p className="rk-muted rk-small rk-center" role="status" style={{ margin: 0 }}>
          Clipboard copy is unavailable here — screenshot or copy your outgoing edge above.
        </p>
      )}

      <p className="rk-muted rk-small rk-center" style={{ margin: 0 }}>
        <Countdown to={today.nextResetUTC} />
      </p>
    </section>
  );
}
