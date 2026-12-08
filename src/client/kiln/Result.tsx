import type { ParentInfo, TodayResponse } from '../../shared/api';
import type { Save } from './useKiln';
import { Countdown, Edge, HouseTile, MiniTile, Sparks } from './parts';
import { tileLabel } from './format';

type Props = {
  today: TodayResponse;
  board: number[][];
  save: Extract<Save, { kind: 'saved' | 'practice' }>;
  onPractice: () => void;
};

const seamLine = (seam: number) =>
  seam === 4 ? 'Perfect seam' : seam === 0 ? 'No seam sparks — still a legal, fired tile' : `${seam} of 4 seam sparks`;

function ParentCard({ parent }: { parent: ParentInfo }) {
  return (
    <figure className="rk-lineage-card">
      {parent.kind === 'house' ? (
        <HouseTile edge={parent.edge} />
      ) : (
        <MiniTile board={parent.board} highlightCol={3} label={`${tileLabel(parent.id)}, fired by an earlier player`} />
      )}
      <figcaption>
        {parent.kind === 'house' ? 'House seed' : tileLabel(parent.id)}
        <span className="rk-muted">{parent.kind === 'house' ? 'kiln’s opening edge' : 'a Redditor before you'}</span>
      </figcaption>
    </figure>
  );
}

export function Result({ today, board, save, onPractice }: Props) {
  const official = save.kind === 'saved';
  const seam = official ? save.receipt.seam : save.seam;
  const score = official ? save.receipt.score : save.score;
  const out = official ? save.receipt.rightEdge : save.rightEdge;
  const myLabel = official ? tileLabel(save.receipt.id) : 'Practice tile';

  return (
    <section className="rk-result" aria-labelledby="rk-result-title">
      <p className="rk-kicker">{official ? 'Tile fired' : 'Practice firing'}</p>
      <h2 id="rk-result-title" className="rk-score">
        {score}
        <span className="rk-score-of"> / 1000</span>
      </h2>
      <p className="rk-seamline">
        <Sparks seam={seam} /> {seamLine(seam)}
      </p>

      <div className="rk-lineage" aria-label="Lineage">
        <ParentCard parent={today.parent} />
        <div className="rk-lineage-arrow" aria-hidden="true">
          <span>edge →</span>
          <Sparks seam={seam} />
        </div>
        <figure className="rk-lineage-card rk-mine">
          <MiniTile board={board} highlightCol={3} label={`${myLabel}, your glazed tile`} />
          <figcaption>
            {myLabel}
            <span className="rk-muted">you</span>
          </figcaption>
        </figure>
      </div>

      <p className="rk-outgoing">
        Your outgoing edge <Edge edge={out} label="Your outgoing edge" />
      </p>

      {official ? (
        <div className="rk-status rk-status-saved" role="status">
          <b>Saved to today’s kiln.</b>{' '}
          {save.alreadySaved ? 'This is your fired tile for today — it can’t be changed.' : 'Your receipt is permanent for today.'}
          {today.childrenOfMine !== undefined && today.childrenOfMine > 0 ? (
            <p>
              <b>
                {today.childrenOfMine} {today.childrenOfMine === 1 ? 'Redditor has' : 'Redditors have'}
              </b>{' '}
              inherited your edge so far.
            </p>
          ) : (
            <p>The next player to open today’s kiln inherits your edge — unless someone fires after you first.</p>
          )}
        </div>
      ) : (
        <div className="rk-status rk-status-practice" role="status">
          <b>Practice — not saved.</b>{' '}
          {today.mode === 'guest'
            ? 'Sign in to Reddit to fire an official tile and pass your edge to the next player.'
            : 'Nothing was written to the kiln.'}
        </div>
      )}

      {today.firedToday !== undefined && (
        <p className="rk-muted rk-center">
          {today.firedToday} {today.firedToday === 1 ? 'tile' : 'tiles'} fired in this kiln today
        </p>
      )}

      <div className="rk-actions">
        <button type="button" className="rk-btn" onClick={onPractice}>
          {official ? 'Practice this edge (unsaved)' : 'Try another tile'}
        </button>
      </div>
      <p className="rk-muted rk-center">
        <Countdown to={today.nextResetUTC} />
      </p>
    </section>
  );
}
