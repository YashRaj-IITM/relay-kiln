import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { analyze, result, validate } from '../../shared/rules.ts';
import type { Puzzle } from '../../shared/rules.ts';
import { dayFromPuzzleId, editionFor } from '../core/edition.ts';
import { EDITIONS } from '../data/editions.ts';

// The full solution bank lives OUTSIDE the repo (server-only handover). Point at it with
// RELAY_KILN_BANK, defaulting to the sibling handover folder.
const BANK_PATH =
  process.env.RELAY_KILN_BANK ??
  path.resolve(
    import.meta.dirname,
    '../../../../Relay_Kiln_Fast_Start_V06/02_SERVER_ONLY/RELAY_KILN_SERVER_ONLY_BANK.json'
  );

type BankEntry = {
  day: string;
  anchors: [number, number, number][];
  row_targets: number[];
  house_edge: number[];
  solutions: number[][][];
  possible_parent_edges: number[][];
};

const bank: BankEntry[] | undefined = fs.existsSync(BANK_PATH)
  ? JSON.parse(fs.readFileSync(BANK_PATH, 'utf8'))
  : undefined;

void test('full approved bank: 35 boards / 268 solutions / 101 edges / 101 perfect / 70 multi / 59 distinct', { skip: !bank && 'bank not present' }, () => {
  assert.ok(bank);
  let solutions = 0, edges = 0, perfectCases = 0, multi = 0, distinct = 0;
  for (const p of bank) {
    for (const b of p.solutions) {
      assert.equal(validate(p, b).ok, true, `${p.day} solution invalid`);
      solutions++;
    }
    for (const e of p.possible_parent_edges) {
      edges++;
      const scores = p.solutions.map((b) => result(p, b, e));
      const ok = scores.filter((s) => s.ok);
      assert.equal(ok.length, scores.length);
      assert.ok(ok.every((s) => s.score >= 600 && s.score <= 1000));
      const perfect = ok.filter((s) => s.score === 1000);
      assert.ok(perfect.length);
      perfectCases++;
      if (perfect.length > 1) multi++;
      if (new Set(perfect.map((s) => s.rightEdge.join(','))).size > 1) distinct++;
    }
    // Every outgoing edge a same-day tile can produce is a certified possible parent edge.
    for (const b of p.solutions) {
      const out = b.map((row) => row[3]).join(',');
      assert.ok(p.possible_parent_edges.some((e) => e.join(',') === out), `${p.day} edge ${out} not certified`);
    }
  }
  assert.deepEqual([bank.length, solutions, edges, perfectCases, multi, distinct], [35, 268, 101, 101, 70, 59]);
});

void test('server edition data mirrors the bank exactly and has no solutions', { skip: !bank && 'bank not present' }, () => {
  assert.ok(bank);
  assert.equal(EDITIONS.length, bank.length);
  bank.forEach((p, i) => {
    const e = EDITIONS[i];
    assert.ok(e);
    assert.deepEqual({ ...e }, { day: p.day, anchors: p.anchors, row_targets: p.row_targets, house_edge: p.house_edge });
  });
  const src = fs.readFileSync(path.resolve(import.meta.dirname, '../data/editions.ts'), 'utf8');
  assert.ok(!/solutions\s*:|"solutions"/.test(src));
});

void test('editions are consecutive UTC days', () => {
  EDITIONS.forEach((e, i) => {
    assert.equal(e.day, new Date(Date.parse('2026-12-08T00:00:00Z') + i * 86_400_000).toISOString().slice(0, 10));
  });
});

const p0: Puzzle = { anchors: [[0, 0, 2], [0, 3, 2], [2, 2, 1], [3, 1, 4]], row_targets: [10, 10, 10, 10] };
const launch = [[2, 3, 3, 2], [1, 2, 4, 3], [4, 1, 1, 4], [3, 4, 2, 1]];

void test('launch fixture: perfect vs House, 800 under its own edge, two distinct perfect children', () => {
  assert.deepEqual(result(p0, launch, [2, 1, 4, 3]), { ok: true, seam: 4, score: 1000, rightEdge: [2, 3, 4, 1] });
  const r = result(p0, launch, [2, 3, 4, 1]);
  assert.equal(r.ok && r.score, 800);
  const childA = [[2, 3, 3, 2], [3, 2, 2, 3], [4, 1, 1, 4], [1, 4, 4, 1]];
  const childB = [[2, 3, 3, 2], [3, 2, 4, 1], [4, 1, 1, 4], [1, 4, 2, 3]];
  assert.deepEqual(result(p0, childA, [2, 3, 4, 1]), { ok: true, seam: 4, score: 1000, rightEdge: [2, 3, 4, 1] });
  assert.deepEqual(result(p0, childB, [2, 3, 4, 1]), { ok: true, seam: 4, score: 1000, rightEdge: [2, 1, 4, 3] });
});

void test('every legal seam level scores 600 + 100*seam', () => {
  const edges: [number[], number][] = [[[2, 1, 4, 3], 1000], [[2, 3, 4, 1], 800], [[1, 2, 3, 4], 600], [[3, 1, 2, 4], 700]];
  for (const [e, s] of edges) {
    const r = result(p0, launch, e);
    assert.equal(r.ok && r.score, s, e.join());
  }
  // Left column and parent edge are both permutations, so exactly-3 matches cannot occur.
  const perms: number[][] = [];
  const permute = (a: number[], rest: number[]) => (rest.length ? rest.forEach((v, i) => permute([...a, v], rest.filter((_, j) => j !== i))) : perms.push(a));
  permute([], [1, 2, 3, 4]);
  const seen = new Set<number>();
  for (const e of perms) {
    const r = result(p0, launch, e);
    if (r.ok) seen.add(r.score);
  }
  assert.deepEqual([...seen].sort(), [1000, 600, 700, 800]);
});

void test('invalid boards are rejected', () => {
  const edit = (r: number, c: number, v: unknown) => launch.map((row, i) => row.map((x, j) => (i === r && j === c ? v : x)));
  const bad: unknown[] = [
    null, [], [[], [], [], []], launch.slice(1), [...launch, launch[0]],
    edit(0, 0, 0), edit(0, 0, '2'), edit(0, 0, true), edit(0, 0, NaN), edit(0, 0, 2.5), edit(0, 0, 5), edit(0, 0, null),
    launch.map((row) => [...row, 1]),
  ];
  for (const b of bad) assert.equal(validate(p0, b).ok, false, JSON.stringify(b));
  // invalid anchor
  assert.ok(validate(p0, edit(0, 0, 1)).errors.some((e) => e.startsWith('Anchor 1,1')));
  // R2C3 (1-based) 4 -> 3: row heat and column fail
  const e = validate(p0, edit(1, 2, 3)).errors;
  assert.ok(e.some((x) => x.startsWith('Row 2 heat')));
  assert.ok(e.some((x) => x.startsWith('Column 3')));
  // invalid fire result never throws for bad boards
  assert.equal(result(p0, edit(1, 2, 3), [2, 1, 4, 3]).ok, false);
});

void test('rows may repeat; columns must be a permutation', () => {
  // launch row 3 (1-based) [4,1,1,4] repeats values and is legal
  assert.equal(validate(p0, launch).ok, true);
  const colDup = [[2, 3, 3, 2], [2, 3, 3, 2], [4, 1, 1, 4], [3, 4, 2, 1]];
  assert.ok(validate({ anchors: [], row_targets: [10, 10, 10, 10] }, colDup).errors.some((x) => x.startsWith('Column 1')));
});

void test('Cobalt must touch Ash orthogonally; diagonal contact fails', () => {
  const diagonalOnly = [[4, 2, 3, 1], [2, 1, 4, 3], [3, 4, 1, 2], [1, 3, 2, 4]];
  const errs = validate({ anchors: [], row_targets: [10, 10, 10, 10] }, diagonalOnly).errors;
  assert.ok(errs.some((x) => x.includes('Cobalt at 1,1')));
});

void test('live analysis distinguishes incomplete from violation', () => {
  const b = [[2, 0, 0, 2], [0, 0, 0, 0], [0, 0, 1, 0], [0, 4, 0, 0]];
  const a = analyze(p0, b, [2, 1, 4, 3]);
  assert.equal(a.complete, false);
  assert.equal(a.legal, false);
  assert.equal(a.seam, 1);
  assert.equal(a.flags[3]?.[1], 'cobalt-lonely');
  assert.equal(a.rows[0]?.state, 'open');
  const over = analyze(p0, [[2, 4, 4, 2], [0, 0, 0, 0], [0, 0, 1, 0], [0, 4, 0, 0]], [2, 1, 4, 3]);
  assert.equal(over.rows[0]?.state, 'over');
  const dup = analyze(p0, [[2, 0, 0, 2], [2, 0, 0, 0], [0, 0, 1, 0], [0, 4, 0, 0]], [2, 1, 4, 3]);
  assert.equal(dup.cols[0]?.state, 'dup');
  const full = analyze(p0, launch, [2, 1, 4, 3]);
  assert.deepEqual([full.legal, full.seam, full.rowsOk, full.colsOk, full.cobaltIssues], [true, 4, 4, 4, 0]);
});

void test('UTC day mapping and boundaries', () => {
  assert.equal(editionFor(new Date('2026-12-07T23:59:59Z')).practiceOnly, true);
  assert.equal(editionFor(new Date('2026-12-08T00:00:00Z')).index, 0);
  assert.equal(editionFor(new Date('2026-12-08T00:00:00Z')).editionNumber, 1);
  assert.equal(editionFor(new Date('2026-12-08T23:59:59.999Z')).index, 0);
  assert.equal(editionFor(new Date('2026-12-09T00:00:00Z')).index, 1);
  assert.equal(editionFor(new Date('2026-12-09T00:00:00Z')).nextResetUTC, '2026-12-10T00:00:00.000Z');
  assert.equal(editionFor(new Date('2027-01-11T23:59:59Z')).index, 34);
  const cyc = editionFor(new Date('2027-01-12T00:00:00Z'));
  assert.equal(cyc.index, 0);
  assert.equal(cyc.puzzleId, 'kiln-v1:2027-01-12');
  assert.equal(dayFromPuzzleId('kiln-v1:2026-12-09'), '2026-12-09');
  for (const bad of ['kiln-v1:2026-02-30', 'kiln-v2:2026-12-09', '2026-12-09', 7, null, 'kiln-v1:2026-12-09x'])
    assert.equal(dayFromPuzzleId(bad), undefined, String(bad));
  assert.throws(() => editionFor(new Date('nope')));
});
