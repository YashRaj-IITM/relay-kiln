import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ErrorResponse,
  FinishRequest,
  FinishResponse,
  TileRecord,
  TodayResponse,
} from '../../shared/api';
import { analyze, emptyBoardWithAnchors, result } from '../../shared/rules';

export type Phase = 'loading' | 'load-error' | 'play' | 'result';
export type Save =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; receipt: TileRecord; alreadySaved: boolean }
  | { kind: 'practice'; seam: number; score: number; rightEdge: number[] }
  | { kind: 'failed'; message: string; retryable: boolean; code?: string };

type Board = number[][];

const draftKey = (puzzleId: string, parentId: string) =>
  `rk:draft:${puzzleId}:${parentId}`;

const clone = (b: Board): Board => b.map((r) => [...r]);

function readDraft(key: string, base: Board): Board | undefined {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    const v: unknown = JSON.parse(raw);
    if (
      !Array.isArray(v) ||
      v.length !== 4 ||
      !v.every(
        (r) =>
          Array.isArray(r) &&
          r.length === 4 &&
          r.every((x) => Number.isInteger(x) && x >= 0 && x <= 4)
      )
    )
      return undefined;
    // Anchors always win.
    return base.map((row, r) =>
      row.map((x, c) => (x !== 0 ? x : Number(v[r]?.[c] ?? 0)))
    );
  } catch {
    return undefined;
  }
}

async function requestToday(): Promise<TodayResponse> {
  const res = await fetch('/api/today');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data: TodayResponse = await res.json();
  if (data.type !== 'today') throw new Error('Unexpected response');
  return data;
}

export function useKiln() {
  const [today, setToday] = useState<TodayResponse | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [loadError, setLoadError] = useState('');
  const [board, setBoard] = useState<Board>([]);
  const [history, setHistory] = useState<Board[]>([]);
  const [glaze, setGlaze] = useState<number>(1);
  const [save, setSave] = useState<Save>({ kind: 'idle' });
  // When true, firing is local-only (guest, practice, or replay after an official finish).
  const [practice, setPractice] = useState(false);
  const [firing, setFiring] = useState(false);

  const applyToday = useCallback((data: TodayResponse) => {
    setToday(data);
    const base = emptyBoardWithAnchors(data.anchors);
    setHistory([]);
    if (data.mode === 'done' && data.receipt) {
      setPractice(false);
      setBoard(clone(data.receipt.board));
      setSave({ kind: 'saved', receipt: data.receipt, alreadySaved: true });
      setPhase('result');
    } else {
      setPractice(data.mode !== 'official');
      setBoard(readDraft(draftKey(data.puzzleId, data.parent.id), base) ?? base);
      setSave({ kind: 'idle' });
      setPhase('play');
    }
  }, []);

  const applyLoadError = useCallback((e: unknown) => {
    console.error('load failed', e);
    setLoadError('Could not reach the kiln. Check your connection and try again.');
    setPhase('load-error');
  }, []);

  useEffect(() => {
    let alive = true;
    requestToday().then(
      (d) => alive && applyToday(d),
      (e: unknown) => alive && applyLoadError(e)
    );
    return () => {
      alive = false;
    };
  }, [applyToday, applyLoadError]);

  const load = useCallback(async () => {
    setPhase('loading');
    try {
      applyToday(await requestToday());
    } catch (e) {
      applyLoadError(e);
    }
  }, [applyToday, applyLoadError]);

  const puzzle = useMemo(
    () =>
      today
        ? { anchors: today.anchors, row_targets: today.rowTargets }
        : { anchors: [], row_targets: [0, 0, 0, 0] },
    [today]
  );
  const parentEdge = useMemo(() => today?.parent.edge ?? [0, 0, 0, 0], [today]);
  const analysis = useMemo(
    () => (board.length === 4 ? analyze(puzzle, board, parentEdge) : null),
    [board, puzzle, parentEdge]
  );
  const isAnchor = useCallback(
    (r: number, c: number) =>
      !!today?.anchors.some(([ar, ac]) => ar === r && ac === c),
    [today]
  );

  // Persist the in-progress board so a reload or failed save keeps edits.
  useEffect(() => {
    if (!today || phase !== 'play' || board.length !== 4) return;
    try {
      localStorage.setItem(draftKey(today.puzzleId, today.parent.id), JSON.stringify(board));
    } catch {
      /* storage may be unavailable in the webview; edits still live in memory */
    }
  }, [board, today, phase]);

  const place = useCallback(
    (r: number, c: number): 'placed' | 'anchor' | 'same' | 'locked' => {
      if (phase !== 'play' || save.kind === 'saving' || firing) return 'locked';
      if (isAnchor(r, c)) return 'anchor';
      const cur = board[r]?.[c];
      if (cur === glaze) return 'same';
      setHistory((h) => [...h.slice(-99), clone(board)]);
      setBoard((b) => b.map((row, i) => row.map((v, j) => (i === r && j === c ? glaze : v))));
      if (save.kind === 'failed') setSave({ kind: 'idle' });
      return 'placed';
    },
    [board, glaze, isAnchor, phase, save.kind, firing]
  );

  const undo = useCallback(() => {
    const prev = history[history.length - 1];
    if (!prev || phase !== 'play' || firing) return;
    setBoard(prev);
    setHistory(history.slice(0, -1));
  }, [history, phase, firing]);

  const reset = useCallback(() => {
    if (!today) return;
    setHistory((h) => [...h, clone(board)]);
    setBoard(emptyBoardWithAnchors(today.anchors));
  }, [today, board]);

  const fire = useCallback(async () => {
    if (!today || !analysis?.legal || firing) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const glow = () => new Promise((r) => setTimeout(r, reduced ? 0 : 850));
    if (practice) {
      const r = result(puzzle, board, parentEdge);
      if (!r.ok) return;
      setFiring(true);
      await glow();
      setFiring(false);
      setSave({ kind: 'practice', seam: r.seam, score: r.score, rightEdge: r.rightEdge });
      setPhase('result');
      return;
    }
    const body: FinishRequest = { puzzleId: today.puzzleId, parentId: today.parent.id, board };
    setSave({ kind: 'saving' });
    setFiring(true);
    try {
      const [res] = await Promise.all([
        fetch('/api/finish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
        glow(),
      ]);
      const data: FinishResponse | ErrorResponse = await res.json();
      if (data.type === 'finish') {
        setSave({ kind: 'saved', receipt: data.receipt, alreadySaved: data.alreadySaved });
        setBoard(clone(data.receipt.board));
        try {
          localStorage.removeItem(draftKey(today.puzzleId, today.parent.id));
        } catch {
          /* ignore */
        }
        setToday({ ...today, mode: 'done', receipt: data.receipt });
        setPhase('result');
      } else {
        setSave({
          kind: 'failed',
          message: data.errors?.length ? `${data.message} ${data.errors[0]}` : data.message,
          retryable: data.code === 'storage',
          code: data.code,
        });
      }
    } catch (e) {
      console.error('finish failed', e);
      setSave({
        kind: 'failed',
        message: 'Network hiccup — your tile is NOT saved yet. Your glazes are kept; retry when ready.',
        retryable: true,
      });
    } finally {
      setFiring(false);
    }
  }, [today, analysis, firing, practice, puzzle, board, parentEdge]);

  // Replay after finishing, or keep going after a stale/failed official attempt. Never writes.
  const startPractice = useCallback(() => {
    if (!today) return;
    setPractice(true);
    setHistory([]);
    setBoard(emptyBoardWithAnchors(today.anchors));
    setSave({ kind: 'idle' });
    setPhase('play');
  }, [today]);

  const continuePracticeHere = useCallback(() => {
    setPractice(true);
    setSave({ kind: 'idle' });
  }, []);

  return {
    today,
    phase,
    loadError,
    board,
    glaze,
    setGlaze,
    analysis,
    isAnchor,
    place,
    undo,
    canUndo: history.length > 0,
    reset,
    fire,
    firing,
    save,
    practice,
    startPractice,
    continuePracticeHere,
    reload: load,
  };
}
