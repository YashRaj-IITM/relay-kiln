import { Glaze, LockMark } from './parts';

export function Rules({ onClose }: { onClose: () => void }) {
  return (
    <section className="rk-card rk-rules" aria-labelledby="rk-rules-title">
      <div className="rk-rules-head">
        <h2 id="rk-rules-title">How to fire a tile</h2>
        <button type="button" className="rk-link" onClick={onClose}>
          Got it
        </button>
      </div>
      <ol>
        <li>
          <b>Heat:</b> each row must add up to its heat target. Rows <i>may</i> repeat glazes.
        </li>
        <li>
          <b>Columns:</b> every column holds <Glaze v={1} size="sm" /> <Glaze v={2} size="sm" /> <Glaze v={3} size="sm" />{' '}
          <Glaze v={4} size="sm" /> exactly once.
        </li>
        <li>
          <b>Contact:</b> every Cobalt <Glaze v={4} size="sm" /> must touch an Ash <Glaze v={1} size="sm" /> up, down, left, or right — not diagonally.
        </li>
        <li>
          <b>Seam:</b> your left column meets the edge left by the last Redditor. Each match draws a gold seam worth +100. Any legal tile fires; seams are the bonus.
        </li>
      </ol>
      <p className="rk-muted">
        Your right column becomes the next player’s edge. Select a glaze, then tap a cell.{' '}
        <span className="rk-inline-lock">
          <LockMark />
        </span>{' '}
        cells are fixed anchors.
      </p>
    </section>
  );
}
