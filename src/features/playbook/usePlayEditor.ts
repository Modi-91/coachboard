import { useCallback, useEffect, useRef, useState } from 'react';
import { playSchema, type Play } from '@/core/playbook';
import { playRepository } from '@/db/plays';

const HISTORY_LIMIT = 60;
/** Typing in a field is grouped into one undo entry while it stays under this pause. */
const COALESCE_MS = 1200;
const AUTOSAVE_MS = 500;

interface History {
  present: Play;
  past: Play[];
  future: Play[];
  lastKey: string | null;
  lastAt: number;
}

export type SaveStatus = 'saved' | 'saving';

/**
 * Editing state of one play: undo/redo history, validation of every change (an invalid
 * play is never stored) and autosave to the device.
 */
export function usePlayEditor(initial: Play) {
  const [history, setHistory] = useState<History>({
    present: initial,
    past: [],
    future: [],
    lastKey: null,
    lastAt: 0,
  });
  const [invalid, setInvalid] = useState(false);

  /** `key` groups successive edits of the same field into one undo entry. */
  const commit = useCallback((next: Play, key?: string) => {
    if (!playSchema.safeParse(next).success) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setHistory((h) => {
      if (next === h.present) return h;
      const now = Date.now();
      const coalesce = key !== undefined && key === h.lastKey && now - h.lastAt < COALESCE_MS;
      return {
        present: next,
        past: coalesce ? h.past : [...h.past, h.present].slice(-HISTORY_LIMIT),
        future: [],
        lastKey: key ?? null,
        lastAt: now,
      };
    });
  }, []);

  const undo = useCallback(() => {
    setHistory((h) =>
      h.past.length
        ? {
            present: h.past.at(-1)!,
            past: h.past.slice(0, -1),
            future: [h.present, ...h.future],
            lastKey: null,
            lastAt: 0,
          }
        : h,
    );
  }, []);

  const redo = useCallback(() => {
    setHistory((h) =>
      h.future.length
        ? {
            present: h.future[0]!,
            past: [...h.past, h.present],
            future: h.future.slice(1),
            lastKey: null,
            lastAt: 0,
          }
        : h,
    );
  }, []);

  const play = history.present;
  // Last play written to the device: the status is "saving" while they differ.
  const [stored, setStored] = useState(initial);
  useEffect(() => {
    if (play === stored) return;
    const timer = window.setTimeout(() => {
      void playRepository.save(play).then(() => setStored(play));
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [play, stored]);

  // Leaving the page (back link, tab bar) must not lose the last half-second of edits.
  const latest = useRef({ play, stored });
  useEffect(() => {
    latest.current = { play, stored };
  }, [play, stored]);
  useEffect(
    () => () => {
      const { play: last, stored: written } = latest.current;
      if (last !== written) void playRepository.save(last);
    },
    [],
  );

  /** Saves now (before leaving the editor). */
  const flush = useCallback(async () => {
    if (play === stored) return;
    await playRepository.save(play);
    setStored(play);
  }, [play, stored]);

  return {
    flush,
    play,
    commit,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    status: (play === stored ? 'saved' : 'saving') as SaveStatus,
    invalid,
  };
}
