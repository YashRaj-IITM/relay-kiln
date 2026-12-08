import { BANK_START_DAY, EDITIONS } from '../data/editions.ts';
import type { EditionData } from '../data/editions.ts';

const DAY_MS = 86_400_000;
const PUZZLE_ID_RE = /^kiln-v1:(\d{4}-\d{2}-\d{2})$/;

export type Edition = {
  dayUTC: string;
  puzzleId: string;
  index: number;
  editionNumber: number;
  practiceOnly: boolean;
  nextResetUTC: string;
  data: EditionData;
};

// Server UTC clock is authoritative. Matches the validated handover editionIndex().
export function editionFor(now: Date): Edition {
  if (!Number.isFinite(now.getTime())) throw new Error('Invalid clock');
  const dayUTC = now.toISOString().slice(0, 10);
  const dayStart = Date.parse(`${dayUTC}T00:00:00Z`);
  const offset = Math.floor(
    (dayStart - Date.parse(`${BANK_START_DAY}T00:00:00Z`)) / DAY_MS
  );
  const practiceOnly = offset < 0;
  const index = practiceOnly ? 0 : offset % EDITIONS.length;
  const data = EDITIONS[index];
  if (!data) throw new Error('Edition bank empty');
  return {
    dayUTC,
    puzzleId: `kiln-v1:${dayUTC}`,
    index,
    editionNumber: practiceOnly ? 0 : offset + 1,
    practiceOnly,
    nextResetUTC: new Date(dayStart + DAY_MS).toISOString(),
    data,
  };
}

export function dayFromPuzzleId(puzzleId: unknown): string | undefined {
  if (typeof puzzleId !== 'string') return undefined;
  const m = PUZZLE_ID_RE.exec(puzzleId);
  const day = m?.[1];
  if (!day) return undefined;
  const t = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== day)
    return undefined;
  return day;
}
