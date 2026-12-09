// Relay Kiln server-authoritative relay. Pure logic over an injected Redis-like store so it
// can be unit tested; index wires in the real Devvit `redis` client.
//
// Concurrency strategy (installed @devvit/redis 0.15.7):
//  * Attempt and receipt are create-once records written with SET NX, then re-read; whatever
//    value is stored is the single canonical winner (works whatever SET NX returns on conflict).
//  * Publication (tile record -> feed zset -> kids zset) happens strictly after the receipt
//    exists, in that order, and is idempotent; any open/finish retry repairs a partial publish.
//    The tail (latest feed member) therefore only ever points at a stored, validated tile.
//  * Counts are zCard of idempotent zsets keyed by tile id, so they are exact.

import { HOUSE_ID } from '../../shared/api.ts';
import type {
  ErrorResponse,
  PulseResponse,
  FinishResponse,
  ParentInfo,
  TileRecord,
  TodayResponse,
} from '../../shared/api.ts';
import { isValidEdge, result } from '../../shared/rules.ts';
import { dayFromPuzzleId, editionFor } from './edition.ts';
import type { Edition } from './edition.ts';

export type ZItem = { member: string; score: number };

export type Store = {
  get(key: string): Promise<string | undefined | null>;
  set(
    key: string,
    value: string,
    options?: { nx?: boolean; expiration?: Date }
  ): Promise<unknown>;
  zAdd(key: string, ...members: ZItem[]): Promise<number>;
  zRange(
    key: string,
    start: number,
    stop: number,
    options: { by: 'rank'; reverse?: boolean }
  ): Promise<ZItem[]>;
  zCard(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<void>;
};

export type Deps = {
  store: Store;
  scope: string;
  now: () => Date;
  newId: () => string;
};

type Attempt = {
  day: string;
  puzzleId: string;
  parent: ParentInfo;
  openedAtUTC: string;
};

const TTL_SECONDS = 45 * 86_400;

export const keys = (scope: string) => {
  const p = `kiln:v2:${scope}`;
  return {
    attempt: (day: string, uid: string) => `${p}:attempt:${day}:${uid}`,
    receipt: (day: string, uid: string) => `${p}:receipt:${day}:${uid}`,
    tile: (day: string, id: string) => `${p}:tile:${day}:${id}`,
    feed: (day: string) => `${p}:feed:${day}`,
    kids: (day: string, parentId: string) => `${p}:kids:${day}:${parentId}`,
  };
};

// ---------- defensive parsing of stored JSON (no casts) ----------

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);
const isGrid = (v: unknown): v is number[][] =>
  Array.isArray(v) &&
  v.length === 4 &&
  v.every((r) => Array.isArray(r) && r.length === 4 && r.every(isNum));

const safeJson = (raw: string | undefined | null): unknown => {
  if (!raw) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed;
  } catch {
    return undefined;
  }
};

export function parseTile(raw: string | undefined | null): TileRecord | undefined {
  const v = safeJson(raw);
  if (!isObj(v)) return undefined;
  const { id, day, puzzleId, parentId, parentEdge, board, rightEdge, seam, score, finishedAtUTC } = v;
  if (
    !isStr(id) || !isStr(day) || !isStr(puzzleId) || !isStr(parentId) ||
    !isValidEdge(parentEdge) || !isGrid(board) || !isValidEdge(rightEdge) ||
    !isNum(seam) || !isNum(score) || !isStr(finishedAtUTC)
  )
    return undefined;
  return { id, day, puzzleId, parentId, parentEdge, board, rightEdge, seam, score, finishedAtUTC };
}

function parseParent(v: unknown): ParentInfo | undefined {
  if (!isObj(v) || !isValidEdge(v.edge)) return undefined;
  if (v.kind === 'house') return { kind: 'house', id: HOUSE_ID, edge: v.edge };
  if (v.kind === 'tile' && isStr(v.id) && isGrid(v.board) && isNum(v.seam) && isStr(v.finishedAtUTC))
    return { kind: 'tile', id: v.id, edge: v.edge, board: v.board, seam: v.seam, finishedAtUTC: v.finishedAtUTC };
  return undefined;
}

function parseAttempt(raw: string | undefined | null): Attempt | undefined {
  const v = safeJson(raw);
  if (!isObj(v)) return undefined;
  const parent = parseParent(v.parent);
  if (!parent || !isStr(v.day) || !isStr(v.puzzleId) || !isStr(v.openedAtUTC)) return undefined;
  return { day: v.day, puzzleId: v.puzzleId, parent, openedAtUTC: v.openedAtUTC };
}

// ---------- helpers ----------

const houseParent = (ed: Edition): ParentInfo => ({
  kind: 'house',
  id: HOUSE_ID,
  edge: [...ed.data.house_edge],
});

const tileAsParent = (t: TileRecord): ParentInfo => ({
  kind: 'tile',
  id: t.id,
  edge: t.rightEdge,
  board: t.board,
  seam: t.seam,
  finishedAtUTC: t.finishedAtUTC,
});

// A parent tile's board is a complete valid solution for today's puzzle. Before the viewer has
// fired, expose only provenance + the inherited edge. The full board is revealed post-solve.
// `board: []` keeps the ParentInfo shape (clients already render a non-4x4 board as unknown).
export const redactParent = (p: ParentInfo): ParentInfo =>
  p.kind === 'tile' ? { ...p, board: [] } : p;

const baseToday = (ed: Edition): Omit<TodayResponse, 'mode' | 'parent'> => ({
  type: 'today',
  puzzleId: ed.puzzleId,
  dayUTC: ed.dayUTC,
  editionNumber: ed.editionNumber,
  nextResetUTC: ed.nextResetUTC,
  rowTargets: [...ed.data.row_targets],
  anchors: ed.data.anchors.map(([r, c, v]): [number, number, number] => [r, c, v]),
});

const expiry = (deps: Deps) => new Date(deps.now().getTime() + TTL_SECONDS * 1000);

async function publish(deps: Deps, t: TileRecord): Promise<void> {
  const k = keys(deps.scope);
  const score = Date.parse(t.finishedAtUTC);
  await deps.store.set(k.tile(t.day, t.id), JSON.stringify(t), { expiration: expiry(deps) });
  await deps.store.zAdd(k.feed(t.day), { member: t.id, score });
  await deps.store.expire(k.feed(t.day), TTL_SECONDS);
  if (t.parentId !== HOUSE_ID) {
    await deps.store.zAdd(k.kids(t.day, t.parentId), { member: t.id, score });
    await deps.store.expire(k.kids(t.day, t.parentId), TTL_SECONDS);
  }
}

// Repair path for an already-committed receipt. Every step of publish() is idempotent
// (same tile JSON, same zset member/score) and always re-applies expiry, so a zset that was
// recreated by repair never lives without a TTL.
async function tryPublish(deps: Deps, t: TileRecord): Promise<boolean> {
  try {
    await publish(deps, t);
    return true;
  } catch (error) {
    console.error('relay publication failed; receipt is saved, will repair on retry', error);
    return false;
  }
}

async function latestTile(deps: Deps, day: string): Promise<TileRecord | undefined> {
  const k = keys(deps.scope);
  // Walk back a few entries in case a record expired/corrupted; never trust uncommitted state.
  const recent = await deps.store.zRange(k.feed(day), 0, 4, { by: 'rank', reverse: true });
  for (const item of recent) {
    const t = parseTile(await deps.store.get(k.tile(day, item.member)));
    if (t && t.day === day) return t;
  }
  return undefined;
}

// ---------- public operations ----------

export async function openToday(deps: Deps, uid: string | undefined): Promise<TodayResponse> {
  const ed = editionFor(deps.now());
  const k = keys(deps.scope);

  if (ed.practiceOnly)
    return {
      ...baseToday(ed),
      mode: 'practice',
      parent: houseParent(ed),
      notice: 'The first official kiln opens on 8 Dec 2026 UTC. This is unsaved practice.',
    };

  const firedToday = await deps.store.zCard(k.feed(ed.dayUTC));

  if (!uid)
    return { ...baseToday(ed), mode: 'guest', parent: houseParent(ed), firedToday };

  const receipt = parseTile(await deps.store.get(k.receipt(ed.dayUTC, uid)));
  if (receipt) {
    // The receipt is committed; a failure below must not turn it into "unsaved".
    const published = await tryPublish(deps, receipt);
    const parent = await resolveDoneParent(deps, uid, receipt);
    const done: TodayResponse = { ...baseToday(ed), mode: 'done', parent, receipt };
    if (!published) done.relayPending = true;
    if (!published)
      done.notice = 'Your tile is saved. Linking it into today’s relay is still pending — it will be retried automatically.';
    try {
      done.firedToday = await deps.store.zCard(k.feed(ed.dayUTC));
      done.childrenOfMine = await deps.store.zCard(k.kids(ed.dayUTC, receipt.id));
    } catch {
      // Counts are optional; omit rather than guess.
    }
    return done;
  }

  let attempt = parseAttempt(await deps.store.get(k.attempt(ed.dayUTC, uid)));
  if (!attempt) {
    const tail = await latestTile(deps, ed.dayUTC);
    const candidate: Attempt = {
      day: ed.dayUTC,
      puzzleId: ed.puzzleId,
      parent: tail ? tileAsParent(tail) : houseParent(ed),
      openedAtUTC: deps.now().toISOString(),
    };
    await deps.store.set(k.attempt(ed.dayUTC, uid), JSON.stringify(candidate), {
      nx: true,
      expiration: expiry(deps),
    });
    // Re-read: a concurrent open may have won; its pinned parent is authoritative.
    attempt = parseAttempt(await deps.store.get(k.attempt(ed.dayUTC, uid)));
    if (!attempt) throw new Error('Attempt could not be stored');
  }
  return { ...baseToday(ed), mode: 'official', parent: redactParent(attempt.parent), firedToday };
}

// Post-solve only: the full parent (including its board) for the receipt's own day.
async function resolveDoneParent(deps: Deps, uid: string, receipt: TileRecord): Promise<ParentInfo> {
  const ed = editionFor(new Date(`${receipt.day}T00:00:00Z`));
  try {
    const attempt = parseAttempt(await deps.store.get(keys(deps.scope).attempt(receipt.day, uid)));
    if (attempt && attempt.parent.id === receipt.parentId) return attempt.parent;
    if (receipt.parentId === HOUSE_ID) return houseParent(ed);
    return await parentFromTile(deps, receipt.day, receipt);
  } catch {
    return receipt.parentId === HOUSE_ID
      ? houseParent(ed)
      : { kind: 'tile', id: receipt.parentId, edge: receipt.parentEdge, board: [], seam: 0, finishedAtUTC: '' };
  }
}

async function parentFromTile(deps: Deps, day: string, child: TileRecord): Promise<ParentInfo> {
  const t = parseTile(await deps.store.get(keys(deps.scope).tile(day, child.parentId)));
  if (t) return tileAsParent(t);
  return { kind: 'tile', id: child.parentId, edge: child.parentEdge, board: [], seam: 0, finishedAtUTC: '' };
}

export type FinishOutcome =
  | { status: 200; body: FinishResponse }
  | { status: 400 | 401 | 409 | 422; body: ErrorResponse };

const err = (
  status: 400 | 401 | 409 | 422,
  code: ErrorResponse['code'],
  message: string,
  errors?: string[]
): FinishOutcome => ({
  status,
  body: errors ? { type: 'error', code, message, errors } : { type: 'error', code, message },
});

export async function finishOfficial(
  deps: Deps,
  uid: string | undefined,
  body: unknown
): Promise<FinishOutcome> {
  if (!uid) return err(401, 'unauthenticated', 'Sign in to fire an official tile. Guest tiles stay unsaved.');
  if (!isObj(body)) return err(400, 'bad-request', 'Malformed request.');
  const { puzzleId, parentId, board } = body;
  const day = dayFromPuzzleId(puzzleId);
  if (!day || !isStr(puzzleId)) return err(400, 'bad-request', 'Unknown edition.');
  if (!isStr(parentId) || parentId.length > 64) return err(400, 'bad-request', 'Unknown parent tile.');

  const k = keys(deps.scope);

  // Retry / lost-response path first, even after the UTC rollover.
  const prior = parseTile(await deps.store.get(k.receipt(day, uid)));
  if (prior) return saved(deps, uid, prior, true);

  const ed = editionFor(deps.now());
  if (ed.practiceOnly) return err(409, 'not-official', 'No official kiln today. Practice only.');
  if (ed.puzzleId !== puzzleId)
    return err(409, 'stale', 'That kiln closed at UTC midnight. Load today’s tile, or keep practicing unsaved.');

  const attempt = parseAttempt(await deps.store.get(k.attempt(day, uid)));
  if (!attempt) return err(409, 'no-attempt', 'Your attempt was not found. Reload to receive your neighbor’s edge.');
  if (attempt.parent.id !== parentId)
    return err(409, 'parent-mismatch', 'This tile was pinned to a different neighbor. Reload to continue.');

  const fired = result(ed.data, board, attempt.parent.edge);
  if (!fired.ok) return err(422, 'invalid-board', 'This tile cannot fire yet.', fired.errors);
  if (!Array.isArray(board)) return err(400, 'bad-request', 'Malformed board.');

  const now = deps.now();
  const tile: TileRecord = {
    id: deps.newId(),
    day,
    puzzleId,
    parentId: attempt.parent.id,
    parentEdge: [...attempt.parent.edge],
    board: board.map((row: unknown) => (Array.isArray(row) ? row.map(Number) : [])),
    rightEdge: fired.rightEdge,
    seam: fired.seam,
    score: fired.score,
    finishedAtUTC: now.toISOString(),
  };
  // Throws here mean the save state is UNKNOWN (the route reports "could not confirm"; a retry
  // returns the same receipt if it was written).
  await deps.store.set(k.receipt(day, uid), JSON.stringify(tile), { nx: true, expiration: expiry(deps) });
  const canonical = parseTile(await deps.store.get(k.receipt(day, uid)));
  if (!canonical) throw new Error('Receipt could not be confirmed');
  return saved(deps, uid, canonical, canonical.id !== tile.id);
}

// From here the receipt is committed: report it as saved, and report relay publication truthfully.
async function saved(deps: Deps, uid: string, receipt: TileRecord, alreadySaved: boolean): Promise<FinishOutcome> {
  const published = await tryPublish(deps, receipt);
  const parent = await resolveDoneParent(deps, uid, receipt);
  return {
    status: 200,
    body: { type: 'finish', saved: true, alreadySaved, receipt, published, parent },
  };
}

export async function pulse(deps: Deps): Promise<PulseResponse> {
  const ed = editionFor(deps.now());
  if (ed.practiceOnly)
    return { type: 'pulse', dayUTC: ed.dayUTC, editionNumber: 0, official: false };
  return {
    type: 'pulse',
    dayUTC: ed.dayUTC,
    editionNumber: ed.editionNumber,
    official: true,
    firedToday: await deps.store.zCard(keys(deps.scope).feed(ed.dayUTC)),
  };
}
