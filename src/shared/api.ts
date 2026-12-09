// Relay Kiln client/server contract. Never contains user IDs or solution data.

export const HOUSE_ID = 'house';

export type TileRecord = {
  id: string;
  day: string;
  puzzleId: string;
  parentId: string;
  parentEdge: number[];
  board: number[][];
  rightEdge: number[];
  seam: number;
  score: number;
  finishedAtUTC: string;
};

export type ParentInfo =
  | { kind: 'house'; id: typeof HOUSE_ID; edge: number[] }
  | {
      kind: 'tile';
      id: string;
      edge: number[];
      board: number[][];
      seam: number;
      finishedAtUTC: string;
    };

// official: signed-in, pinned attempt, can fire once.
// done: signed-in, receipt already saved for this day.
// guest: signed out, House practice only (no writes).
// practice: no official edition (before bank start) or storage unavailable.
export type Mode = 'official' | 'done' | 'guest' | 'practice';

export type TodayResponse = {
  type: 'today';
  mode: Mode;
  puzzleId: string;
  dayUTC: string;
  editionNumber: number;
  nextResetUTC: string;
  rowTargets: number[];
  anchors: [number, number, number][];
  parent: ParentInfo;
  receipt?: TileRecord;
  // Exact number of committed tiles in this kiln today (derived from published records).
  firedToday?: number;
  // Exact number of committed tiles that inherited from the viewer's receipt.
  childrenOfMine?: number;
  // done mode only: receipt is committed but linking it into the relay feed is still pending.
  relayPending?: boolean;
  notice?: string;
};

export type FinishRequest = {
  puzzleId: string;
  parentId: string;
  board: number[][];
};

export type FinishResponse = {
  type: 'finish';
  saved: true;
  alreadySaved: boolean;
  receipt: TileRecord;
  // false: receipt is committed but linking it into the relay feed is pending (auto-retried).
  published?: boolean;
  // Full parent incl. board, revealed only after the viewer's tile is committed.
  parent?: ParentInfo;
};

export type ErrorCode =
  | 'bad-request'
  | 'invalid-board'
  | 'stale'
  | 'no-attempt'
  | 'parent-mismatch'
  | 'unauthenticated'
  | 'not-official'
  | 'storage';

export type ErrorResponse = {
  type: 'error';
  code: ErrorCode;
  message: string;
  errors?: string[];
};

// Feed splash summary. Reading it never pins an attempt.
export type PulseResponse = {
  type: 'pulse';
  dayUTC: string;
  editionNumber: number;
  official: boolean;
  firedToday?: number;
};
