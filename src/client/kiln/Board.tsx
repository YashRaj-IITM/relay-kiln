import { useState } from 'react';
import type { Analysis } from '../../shared/rules';
import { glazeName } from '../../shared/rules';
import { LockMark } from './parts';

type Props = {
  board: number[][];
  rowTargets: number[];
  parentEdge: number[];
  analysis: Analysis;
  isAnchor: (r: number, c: number) => boolean;
  onPlace: (r: number, c: number) => 'placed' | 'anchor' | 'same' | 'locked';
  firing: boolean;
  disabled: boolean;
  hintFirstMove: boolean;
};

export function Board({ board, rowTargets, parentEdge, analysis, isAnchor, onPlace, firing, disabled, hintFirstMove }: Props) {
  const [shake, setShake] = useState<string | null>(null);

  const tap = (r: number, c: number) => {
    const out = onPlace(r, c);
    if (out === 'anchor') {
      setShake(`${r}-${c}`);
      setTimeout(() => setShake(null), 400);
    }
  };

  return (
    <div className={`rk-board-wrap ${firing ? 'rk-firing' : ''}`}>
      <div className="rk-board" role="grid" aria-label="Your tile, 4 by 4">
        <div className="rk-row rk-headrow" aria-hidden="true">
          <div className="rk-head rk-head-edge">
            Their
            <br />
            edge
          </div>
          <div />
          <div className="rk-head rk-head-tile">Your tile</div>
          <div />
          <div className="rk-head">Heat</div>
        </div>
        {board.map((row, r) => {
          const rs = analysis.rows[r];
          const edgeV = parentEdge[r] ?? 0;
          const matched = row[0] !== 0 && row[0] === edgeV;
          return (
            <div className="rk-row" role="row" key={r}>
              <div
                className={`rk-edge rk-g${edgeV} ${matched ? 'rk-edge-matched' : ''}`}
                role="rowheader"
                aria-label={`Inherited edge row ${r + 1}: ${glazeName(edgeV)} ${edgeV}${matched ? ', seam matched' : ''}`}
              >
                <span aria-hidden="true">{edgeV}</span>
              </div>
              <div className={`rk-seam-bridge ${matched ? 'is-matched' : ''}`} aria-hidden="true">
                {matched && <span className="rk-seam-diamond" />}
              </div>
              <div className="rk-tile-cells" role="presentation">
                {row.map((v, c) => {
                  const anchor = isAnchor(r, c);
                  const flag = analysis.flags[r]?.[c] ?? 'none';
                  const label = `Row ${r + 1}, column ${c + 1}: ${v ? `${glazeName(v)} ${v}` : 'empty'}${anchor ? ', fixed anchor' : ''}${
                    flag === 'dup' ? ', repeated in column' : flag !== 'none' ? ', Cobalt needs an Ash neighbor' : ''
                  }`;
                  return (
                    <button
                      key={c}
                      type="button"
                      role="gridcell"
                      className={[
                        'rk-cell',
                        v ? `rk-g${v}` : 'rk-empty',
                        anchor ? 'rk-anchor' : '',
                        !anchor && flag === 'dup' ? 'rk-flag-dup' : flag !== 'none' && flag !== 'dup' ? `rk-flag-${flag}` : '',
                        shake === `${r}-${c}` ? 'rk-shake' : '',
                        hintFirstMove && c === 0 && !anchor && !v ? 'rk-hint' : '',
                        c === 0 ? 'rk-seam-col' : '',
                        c === 0 && matched ? 'rk-cell-matched' : '',
                        c === 0 && matched && firing ? 'rk-seam-cell-glow' : '',
                        c === 3 ? 'rk-out-col' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-label={label}
                      aria-disabled={anchor || disabled}
                      onClick={() => tap(r, c)}
                    >
                      <span className="rk-num" aria-hidden="true">
                        {v || ''}
                      </span>
                      {anchor && (
                        <span className="rk-lock" aria-hidden="true">
                          <LockMark />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div aria-hidden="true" />
              <div
                className={`rk-heat rk-heat-${rs?.state ?? 'open'}`}
                aria-label={`Row ${r + 1} heat ${rs?.sum ?? 0} of ${rowTargets[r]}`}
              >
                <span className="rk-heat-sum">{rs?.sum ?? 0}</span>
                <span className="rk-heat-target">/{rowTargets[r]}</span>
              </div>
            </div>
          );
        })}
        <div className="rk-row rk-colrow" aria-hidden="true">
          <div className="rk-colrow-label">Cols</div>
          <div />
          <div className="rk-tile-cells">
            {analysis.cols.map((col, c) => (
              <div key={c} className={`rk-colstat rk-col-${col.state}`}>
                {col.state === 'ok' ? '✓' : col.state === 'dup' ? '✕' : `${col.filled}/4`}
              </div>
            ))}
          </div>
          <div />
          <div />
        </div>
      </div>
    </div>
  );
}
