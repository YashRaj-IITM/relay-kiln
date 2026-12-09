import { Hono } from 'hono';
import { context, redis } from '@devvit/web/server';
import { randomUUID } from 'node:crypto';
import type { ErrorResponse, PulseResponse, TodayResponse } from '../../shared/api';
import { finishOfficial, openToday, pulse } from '../core/relay';
import type { Deps } from '../core/relay';
import { editionFor } from '../core/edition';

export const api = new Hono();

const MAX_BODY_BYTES = 2048;

const deps = (): Deps => ({
  store: redis,
  // Redis is already installation-isolated; the subreddit id is an explicit extra scope.
  scope: context.subredditId,
  now: () => new Date(),
  newId: () => randomUUID().replace(/-/g, '').slice(0, 12),
});

api.get('/pulse', async (c) => {
  try {
    return c.json<PulseResponse>(await pulse(deps()));
  } catch (error) {
    console.error('pulse failed', error);
    const ed = editionFor(new Date());
    // Counts omitted rather than guessed.
    return c.json<PulseResponse>({ type: 'pulse', dayUTC: ed.dayUTC, editionNumber: ed.editionNumber, official: !ed.practiceOnly });
  }
});

api.get('/today', async (c) => {
  try {
    return c.json<TodayResponse>(await openToday(deps(), context.userId));
  } catch (error) {
    console.error('today failed', error);
    // Storage unreachable: offer clearly-labelled unsaved House practice, never fake state.
    try {
      const ed = editionFor(new Date());
      return c.json<TodayResponse>({
        type: 'today',
        mode: 'practice',
        puzzleId: ed.puzzleId,
        dayUTC: ed.dayUTC,
        editionNumber: ed.editionNumber,
        nextResetUTC: ed.nextResetUTC,
        rowTargets: [...ed.data.row_targets],
        anchors: ed.data.anchors.map(([r, col, v]): [number, number, number] => [r, col, v]),
        parent: { kind: 'house', id: 'house', edge: [...ed.data.house_edge] },
        notice: 'The kiln’s storage is unreachable right now. You can practice, but nothing will be saved.',
      });
    } catch {
      return c.json<ErrorResponse>({ type: 'error', code: 'storage', message: 'Kiln unavailable.' }, 503);
    }
  }
});

api.post('/finish', async (c) => {
  const raw = await c.req.text();
  if (raw.length > MAX_BODY_BYTES)
    return c.json<ErrorResponse>({ type: 'error', code: 'bad-request', message: 'Request too large.' }, 400);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return c.json<ErrorResponse>({ type: 'error', code: 'bad-request', message: 'Malformed request.' }, 400);
  }
  try {
    const out = await finishOfficial(deps(), context.userId, body);
    return c.json(out.body, out.status);
  } catch (error) {
    console.error('finish failed', error);
    return c.json<ErrorResponse>(
      { type: 'error', code: 'storage', message: 'The kiln could not confirm your save. Retry — if it was saved you will get the same receipt, never a duplicate.' },
      503
    );
  }
});
