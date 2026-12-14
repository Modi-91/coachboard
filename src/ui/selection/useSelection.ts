import { useCallback, useEffect, useMemo, useState } from 'react';

export interface Selection {
  /** Selection mode is on: rows are checkboxes instead of links. */
  active: boolean;
  start: () => void;
  /** Leaves selection mode and clears the selection. */
  stop: () => void;
  toggle: (id: string) => void;
  isSelected: (id: string) => boolean;
  isSelectable: (id: string) => boolean;
  selectAll: () => void;
  deselectAll: () => void;
  allSelected: boolean;
  /** Selected ids, in the order of the list. */
  selectedIds: string[];
  count: number;
  /** How many shown items can be selected (the "Select" button shows only above 0). */
  selectableCount: number;
}

/**
 * Multi-selection over the items a list shows, shared by teams, games and plays. Only
 * items shown and selectable can be selected: when a filter hides an item, it leaves the
 * selection. Escape leaves selection mode (unless a dialog is open: Escape closes it).
 */
export function useSelection<T>(
  items: readonly T[],
  getId: (item: T) => string,
  selectable: (item: T) => boolean = () => true,
): Selection {
  const [active, setActive] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());

  const ids = useMemo(
    () => items.filter(selectable).map(getId),
    // The callbacks are usually inline: the items decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items],
  );
  const allowed = useMemo(() => new Set(ids), [ids]);

  // Adjusting state while rendering (React's pattern for "state derived from props"):
  // items that are no longer shown leave the selection, for good.
  if ([...picked].some((id) => !allowed.has(id))) {
    setPicked(new Set([...picked].filter((id) => allowed.has(id))));
  }

  const stop = useCallback(() => {
    setActive(false);
    setPicked(new Set());
  }, []);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('dialog[open]')) return;
      stop();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, stop]);

  const selectedIds = ids.filter((id) => picked.has(id));
  return {
    active,
    start: () => setActive(true),
    stop,
    toggle: (id) => {
      if (!allowed.has(id)) return;
      setPicked((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    isSelected: (id) => picked.has(id) && allowed.has(id),
    isSelectable: (id) => allowed.has(id),
    selectAll: () => setPicked(new Set(ids)),
    deselectAll: () => setPicked(new Set()),
    allSelected: ids.length > 0 && selectedIds.length === ids.length,
    selectedIds,
    count: selectedIds.length,
    selectableCount: ids.length,
  };
}
