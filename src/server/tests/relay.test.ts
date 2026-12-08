import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finishOfficial, keys, openToday } from '../core/relay.ts';
import type { Deps, Store, ZItem } from '../core/relay.ts';
import type { FinishOutcome } from '../core/relay.ts';
import { EDITIONS } from '../data/editions.ts';

// In-memory Redis subset. Every op yields to the event loop first so concurrent calls interleave.
class MemStore implements Store {
  kv = new Map<string, string>();
  z = new Map<string, Map<string, number>>();
  writes = 0;
  failOn: ((op: string, key: string) => boolean) | undefined;
  private async tick(op: string, key: string) {
    await new Promise((r) => setImmediate(r));
    if (this.failOn?.(op, key)) throw new Error(`injected ${op} failure`);
  }
  async get(key: string) {
    await this.tick('get', key);
    return this.kv.get(key);
  }
  async set(key: string, value: string, options?: { nx?: boolean; expiration?: Date }) {
    await this.tick('set', key);
    if (options?.nx && this.kv.has(key)) return '';
    this.kv.set(key, value);
    this.writes++;
    return 'OK';
  }
  async zAdd(key: string, ...members: ZItem[]) {
    await this.tick('zAdd', key);
    const m = this.z.get(key) ?? new Map<string, number>();
    let added = 0;
    for (const { member, score } of members) {
      if (!m.has(member)) added++;
      m.set(member, score);
    }
    this.z.set(key, m);
    this.writes++;
    return added;
  }
  async zRange(key: string, start: number, stop: number, options: { by: 'rank'; reverse?: boolean }) {
    await this.tick('zRange', key);
    const items = [...(this.z.get(key) ?? new Map<string, number>())]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => a.score - b.score || (a.member < b.member ? -1 : 1));
    if (options.reverse) items.reverse();
    return items.slice(start, stop + 1);
  }
  async zCard(key: string) {
    await this.tick('zCard', key);
    return this.z.get(key)?.size ?? 0;
  }
  async expire(key: string) {
    await this.tick('expire', key);
  }
}

const SCOPE = 't5_test';
let clock = new Date('2026-12-08T10:00:00Z');
let idSeq = 0;
const mk = (store: MemStore): Deps => ({
  store,
  scope: SCOPE,
  now: () => clock,
  newId: () => `tile${++idSeq}`,
});
const at = (iso: string) => {
  clock = new Date(iso);
};

const PID = 'kiln-v1:2026-12-08';
const launch = [[2, 3, 3, 2], [1, 2, 4, 3], [4, 1, 1, 4], [3, 4, 2, 1]]; // out [2,3,4,1]
const childA = [[2, 3, 3, 2], [3, 2, 2, 3], [4, 1, 1, 4], [1, 4, 4, 1]]; // out [2,3,4,1]
const childB = [[2, 3, 3, 2], [3, 2, 4, 1], [4, 1, 1, 4], [1, 4, 2, 3]]; // out [2,1,4,3]

const ok = (o: FinishOutcome) => {
  assert.equal(o.status, 200, JSON.stringify(o.body));
  if (o.body.type !== 'finish') throw new Error('expected finish');
  return o.body;
};

void test('guest gets labelled House practice and writes nothing', async () => {
  at('2026-12-08T10:00:00Z');
  const s = new MemStore();
  const t = await openToday(mk(s), undefined);
  assert.equal(t.mode, 'guest');
  assert.equal(t.parent.kind, 'house');
  assert.deepEqual(t.parent.edge, [2, 1, 4, 3]);
  assert.equal(t.firedToday, 0);
  const f = await finishOfficial(mk(s), undefined, { puzzleId: PID, parentId: 'house', board: launch });
  assert.equal(f.status, 401);
  assert.equal(s.writes, 0);
});

void test('full relay: A from House, B inherits A exact edge, retries return same receipt', async () => {
  at('2026-12-08T10:00:00Z');
  const s = new MemStore();
  const d = mk(s);
  const a = await openToday(d, 't2_alice');
  assert.equal(a.mode, 'official');
  assert.equal(a.parent.kind, 'house');
  // Client-supplied score/uid fields are ignored.
  const fa = ok(await finishOfficial(d, 't2_alice', { puzzleId: PID, parentId: 'house', board: launch, score: 99999, uid: 't2_bob' }));
  assert.equal(fa.alreadySaved, false);
  assert.deepEqual([fa.receipt.score, fa.receipt.seam], [1000, 4]);
  assert.deepEqual(fa.receipt.rightEdge, [2, 3, 4, 1]);
  assert.equal(fa.receipt.parentId, 'house');
  assert.ok(!JSON.stringify(fa.receipt).includes('alice'));

  // Lost response retry, even with a different board, returns the immutable receipt.
  const retry = ok(await finishOfficial(d, 't2_alice', { puzzleId: PID, parentId: 'house', board: childB }));
  assert.equal(retry.alreadySaved, true);
  assert.deepEqual(retry.receipt, fa.receipt);

  const reopen = await openToday(d, 't2_alice');
  assert.equal(reopen.mode, 'done');
  assert.deepEqual(reopen.receipt, fa.receipt);

  at('2026-12-08T10:05:00Z');
  const b = await openToday(d, 't2_bob');
  assert.equal(b.mode, 'official');
  assert.equal(b.parent.kind, 'tile');
  assert.equal(b.parent.id, fa.receipt.id);
  assert.deepEqual(b.parent.edge, [2, 3, 4, 1]);
  // Same launch board under A's edge is legal but imperfect: 800.
  const fb = ok(await finishOfficial(d, 't2_bob', { puzzleId: PID, parentId: fa.receipt.id, board: launch }));
  assert.deepEqual([fb.receipt.score, fb.receipt.seam, fb.receipt.parentId], [800, 2, fa.receipt.id]);

  const aAgain = await openToday(d, 't2_alice');
  assert.equal(aAgain.childrenOfMine, 1);
  assert.equal(aAgain.firedToday, 2);
  assert.deepEqual(aAgain.receipt, fa.receipt);
});

void test('parent edge stays pinned when someone else fires mid-attempt; branches are real', async () => {
  at('2026-12-08T11:00:00Z');
  const s = new MemStore();
  const d = mk(s);
  // Finishing without an opened (pinned) attempt is rejected.
  const noAttempt = await finishOfficial(d, 'x', { puzzleId: PID, parentId: 'house', board: launch });
  assert.equal(noAttempt.status, 409);
  await openToday(d, 'x');
  ok(await finishOfficial(d, 'x', { puzzleId: PID, parentId: 'house', board: launch }));
  const root = (await openToday(d, 'x')).receipt;
  assert.ok(root);
  const [c1, c2] = await Promise.all([openToday(d, 'c1'), openToday(d, 'c2')]);
  assert.equal(c1.parent.id, root.id);
  assert.equal(c2.parent.id, root.id);
  at('2026-12-08T11:01:00Z');
  const f2 = ok(await finishOfficial(d, 'c2', { puzzleId: PID, parentId: root.id, board: childB }));
  // c1 reopens after c2 fired: still pinned to root, not c2.
  const c1Again = await openToday(d, 'c1');
  assert.equal(c1Again.parent.id, root.id);
  at('2026-12-08T11:02:00Z');
  const f1 = ok(await finishOfficial(d, 'c1', { puzzleId: PID, parentId: root.id, board: childA }));
  assert.deepEqual([f1.receipt.score, f2.receipt.score], [1000, 1000]);
  assert.notDeepEqual(f1.receipt.rightEdge, f2.receipt.rightEdge);
  assert.equal(await s.zCard(keys(SCOPE).kids('2026-12-08', root.id)), 2);
  // Tail is the latest committed tile (c1).
  const fresh = await openToday(d, 'newcomer');
  assert.equal(fresh.parent.id, f1.receipt.id);
  assert.deepEqual(fresh.parent.edge, [2, 3, 4, 1]);
  // Forged parent rejected without writes.
  const before = s.writes;
  const forged = await finishOfficial(d, 'newcomer', { puzzleId: PID, parentId: f2.receipt.id, board: childA });
  assert.equal(forged.status, 409);
  assert.equal(s.writes, before);
});

void test('same user, concurrent tabs: one attempt, one receipt', async () => {
  at('2026-12-08T12:00:00Z');
  const s = new MemStore();
  const d = mk(s);
  await openToday(d, 'seed');
  ok(await finishOfficial(d, 'seed', { puzzleId: PID, parentId: 'house', board: launch }));
  const opens = await Promise.all([openToday(d, 'u'), openToday(d, 'u'), openToday(d, 'u')]);
  assert.equal(new Set(opens.map((o) => o.parent.id)).size, 1);
  const pid = opens[0]?.parent.id ?? '';
  const fins = await Promise.all([
    finishOfficial(d, 'u', { puzzleId: PID, parentId: pid, board: childA }),
    finishOfficial(d, 'u', { puzzleId: PID, parentId: pid, board: childB }),
    finishOfficial(d, 'u', { puzzleId: PID, parentId: pid, board: launch }),
  ]);
  const ids = new Set(fins.map((f) => ok(f).receipt.id));
  assert.equal(ids.size, 1);
  assert.equal(fins.filter((f) => ok(f).alreadySaved === false).length >= 1, true);
  // Only one tile from 'u' in the feed (seed + u).
  assert.equal(await s.zCard(keys(SCOPE).feed('2026-12-08')), 2);
});

void test('invalid boards and malformed requests mutate nothing', async () => {
  at('2026-12-08T13:00:00Z');
  const s = new MemStore();
  const d = mk(s);
  await openToday(d, 'v');
  const before = s.writes;
  const bad: unknown[] = [
    null, 'x', { puzzleId: PID, parentId: 'house' },
    { puzzleId: PID, parentId: 'house', board: launch.map((r, i) => (i === 1 ? [1, 2, 3, 3] : r)) },
    { puzzleId: PID, parentId: 'house', board: launch.map((r, i) => (i === 0 ? [1, 3, 3, 3] : r)) },
    { puzzleId: 'kiln-v1:2026-13-01', parentId: 'house', board: launch },
    { puzzleId: PID, parentId: 'x'.repeat(100), board: launch },
    { puzzleId: PID, parentId: 'house', board: [[4, 2, 3, 1], [2, 1, 4, 3], [3, 4, 1, 2], [1, 3, 2, 4]] },
  ];
  for (const b of bad) {
    const o = await finishOfficial(d, 'v', b);
    assert.notEqual(o.status, 200, JSON.stringify(b));
  }
  const invalid = await finishOfficial(d, 'v', bad[3]);
  assert.equal(invalid.status, 422);
  assert.equal(invalid.body.type === 'error' && invalid.body.errors?.length ? 'has-errors' : 'none', 'has-errors');
  assert.equal(s.writes, before);
});

void test('day rollover: stale new finish rejected; old receipt retrievable after midnight', async () => {
  const s = new MemStore();
  const d = mk(s);
  at('2026-12-08T23:58:00Z');
  await openToday(d, 'late');
  await openToday(d, 'done');
  const saved = ok(await finishOfficial(d, 'done', { puzzleId: PID, parentId: 'house', board: launch }));
  at('2026-12-09T00:00:01Z');
  const stale = await finishOfficial(d, 'late', { puzzleId: PID, parentId: 'house', board: launch });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.type === 'error' && stale.body.code, 'stale');
  const retry = ok(await finishOfficial(d, 'done', { puzzleId: PID, parentId: 'house', board: launch }));
  assert.deepEqual(retry.receipt, saved.receipt);
  // New day: fresh edition, House again (new day has its own relay).
  const next = await openToday(d, 'done');
  assert.equal(next.mode, 'official');
  assert.equal(next.puzzleId, 'kiln-v1:2026-12-09');
  assert.equal(next.parent.kind, 'house');
  assert.deepEqual(next.parent.edge, EDITIONS[1]?.house_edge);
});

void test('before the bank start: practice only, no official writes', async () => {
  at('2026-12-07T12:00:00Z');
  const s = new MemStore();
  const t = await openToday(mk(s), 'early');
  assert.equal(t.mode, 'practice');
  const f = await finishOfficial(mk(s), 'early', { puzzleId: 'kiln-v1:2026-12-07', parentId: 'house', board: launch });
  assert.equal(f.status, 409);
  assert.equal(s.writes, 0);
});

void test('storage failure surfaces as an error, and a crash mid-publish is repaired on retry', async () => {
  at('2026-12-08T14:00:00Z');
  const s = new MemStore();
  const d = mk(s);
  await openToday(d, 'crash');
  s.failOn = (op, key) => op === 'set' && key.includes(':tile:');
  await assert.rejects(finishOfficial(d, 'crash', { puzzleId: PID, parentId: 'house', board: launch }));
  // Receipt exists but nothing published: the tail must not expose it yet.
  assert.equal(await s.zCard(keys(SCOPE).feed('2026-12-08')), 0);
  const other = await openToday(d, 'other');
  assert.equal(other.parent.kind, 'house');
  s.failOn = undefined;
  const r = ok(await finishOfficial(d, 'crash', { puzzleId: PID, parentId: 'house', board: launch }));
  assert.equal(r.alreadySaved, true);
  assert.equal(await s.zCard(keys(SCOPE).feed('2026-12-08')), 1);
  const third = await openToday(d, 'third');
  assert.equal(third.parent.id, r.receipt.id);

  // Total storage outage on open throws (route converts to labelled unsaved practice).
  s.failOn = () => true;
  await assert.rejects(openToday(d, 'down'));
});
