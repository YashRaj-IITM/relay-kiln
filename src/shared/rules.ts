// Relay Kiln — pure rules. No SDK dependencies and no solution data.
// Ported from the validated handover engine (core/rules.ts); logic is unchanged.

export type Glaze = 1 | 2 | 3 | 4;
export type Anchor = readonly [number, number, number];
export type Puzzle = {
  anchors: readonly Anchor[];
  row_targets: readonly number[];
};
export type Validation = { ok: boolean; errors: string[] };
export type FireResult =
  | { ok: true; seam: number; score: number; rightEdge: number[] }
  | { ok: false; errors: string[] };

export const GLAZES = [
  { value: 1, name: 'Ash', glyph: '◆' },
  { value: 2, name: 'Celadon', glyph: '●' },
  { value: 3, name: 'Ochre', glyph: '▲' },
  { value: 4, name: 'Cobalt', glyph: '■' },
] as const;

export const glazeName = (v: number): string =>
  GLAZES.find((g) => g.value === v)?.name ?? 'Empty';

const NEIGHBORS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

const isGlaze = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 4;

export function isCompleteGrid(board: unknown): board is number[][] {
  return (
    Array.isArray(board) &&
    board.length === 4 &&
    board.every(
      (row) => Array.isArray(row) && row.length === 4 && row.every(isGlaze)
    )
  );
}

export function validate(puzzle: Puzzle, board: unknown): Validation {
  if (!isCompleteGrid(board))
    return { ok: false, errors: ['Complete all 16 cells with glazes 1–4.'] };
  const grid = board;
  const errors: string[] = [];
  for (const [r, c, v] of puzzle.anchors)
    if (grid[r]?.[c] !== v) errors.push(`Anchor ${r + 1},${c + 1} changed.`);
  for (let r = 0; r < 4; r++) {
    const row = grid[r] ?? [];
    if (row.reduce((a, b) => a + b, 0) !== puzzle.row_targets[r])
      errors.push(`Row ${r + 1} heat must equal ${puzzle.row_targets[r]}.`);
  }
  for (let c = 0; c < 4; c++)
    if (new Set(grid.map((row) => row[c])).size !== 4)
      errors.push(`Column ${c + 1} needs each glaze once.`);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++)
      if (
        grid[r]?.[c] === 4 &&
        !NEIGHBORS.some(([dr, dc]) => grid[r + dr]?.[c + dc] === 1)
      )
        errors.push(`Cobalt at ${r + 1},${c + 1} must touch Ash.`);
  return { ok: errors.length === 0, errors };
}

export function isValidEdge(edge: unknown): edge is number[] {
  return (
    Array.isArray(edge) &&
    edge.length === 4 &&
    edge.every(isGlaze) &&
    new Set(edge).size === 4
  );
}

export function result(
  puzzle: Puzzle,
  board: unknown,
  parentEdge: readonly number[]
): FireResult {
  const checked = validate(puzzle, board);
  if (!checked.ok) return { ok: false, errors: checked.errors };
  if (!isValidEdge(parentEdge))
    throw new Error('Invalid authoritative parent edge');
  if (!isCompleteGrid(board)) return { ok: false, errors: checked.errors };
  const seam = board.reduce(
    (n, row, r) => n + Number(row[0] === parentEdge[r]),
    0
  );
  return {
    ok: true,
    seam,
    score: 600 + 100 * seam,
    rightEdge: board.map((row) => row[3] ?? 0),
  };
}

// ---------- Live (non-authoritative) feedback for partially filled boards ----------
// 0 = empty. Never treated as a glaze.

export type RowStatus = {
  sum: number;
  target: number;
  filled: number;
  state: 'ok' | 'over' | 'short' | 'open';
};
export type ColStatus = {
  duplicates: number[];
  filled: number;
  state: 'ok' | 'dup' | 'open';
};
export type CellFlag = 'none' | 'dup' | 'cobalt-lonely' | 'cobalt-stranded';
export type Analysis = {
  rows: RowStatus[];
  cols: ColStatus[];
  flags: CellFlag[][];
  seam: number;
  complete: boolean;
  legal: boolean;
  rowsOk: number;
  colsOk: number;
  cobaltIssues: number;
};

export function analyze(
  puzzle: Puzzle,
  board: readonly (readonly number[])[],
  parentEdge: readonly number[]
): Analysis {
  const at = (r: number, c: number) => board[r]?.[c] ?? 0;
  const rows: RowStatus[] = [];
  for (let r = 0; r < 4; r++) {
    let sum = 0;
    let filled = 0;
    for (let c = 0; c < 4; c++) {
      const v = at(r, c);
      sum += v;
      if (v) filled++;
    }
    const target = puzzle.row_targets[r] ?? 0;
    const state =
      filled === 4
        ? sum === target
          ? 'ok'
          : sum > target
            ? 'over'
            : 'short'
        : sum + (4 - filled) > target
          ? 'over'
          : sum + 4 * (4 - filled) < target
            ? 'short'
            : 'open';
    rows.push({ sum, target, filled, state });
  }
  const flags: CellFlag[][] = Array.from({ length: 4 }, () =>
    Array.from({ length: 4 }, (): CellFlag => 'none')
  );
  const cols: ColStatus[] = [];
  for (let c = 0; c < 4; c++) {
    const seen = new Map<number, number>();
    let filled = 0;
    for (let r = 0; r < 4; r++) {
      const v = at(r, c);
      if (!v) continue;
      filled++;
      seen.set(v, (seen.get(v) ?? 0) + 1);
    }
    const duplicates = [...seen].filter(([, n]) => n > 1).map(([v]) => v);
    for (let r = 0; r < 4; r++) {
      const fr = flags[r];
      if (fr && duplicates.includes(at(r, c))) fr[c] = 'dup';
    }
    cols.push({
      duplicates,
      filled,
      state: duplicates.length ? 'dup' : filled === 4 ? 'ok' : 'open',
    });
  }
  let cobaltIssues = 0;
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++) {
      if (at(r, c) !== 4) continue;
      const near = NEIGHBORS.filter(
        ([dr, dc]) => r + dr >= 0 && r + dr < 4 && c + dc >= 0 && c + dc < 4
      ).map(([dr, dc]) => at(r + dr, c + dc));
      if (near.includes(1)) continue;
      cobaltIssues++;
      const fr = flags[r];
      if (fr && fr[c] === 'none')
        fr[c] = near.includes(0) ? 'cobalt-lonely' : 'cobalt-stranded';
    }
  const complete = board.every((row) => row.every((v) => v >= 1 && v <= 4));
  const seam = [0, 1, 2, 3].filter(
    (r) => at(r, 0) !== 0 && at(r, 0) === parentEdge[r]
  ).length;
  const legal = complete && validate(puzzle, board).ok;
  return {
    rows,
    cols,
    flags,
    seam,
    complete,
    legal,
    rowsOk: rows.filter((r) => r.state === 'ok').length,
    colsOk: cols.filter((c) => c.state === 'ok').length,
    cobaltIssues,
  };
}

export const emptyBoardWithAnchors = (
  anchors: readonly Anchor[]
): number[][] => {
  const b = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (const [r, c, v] of anchors) {
    const row = b[r];
    if (row) row[c] = v;
  }
  return b;
};
