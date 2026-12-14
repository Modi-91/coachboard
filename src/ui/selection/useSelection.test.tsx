import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useSelection } from './useSelection';

interface Item {
  id: string;
  live?: boolean;
}
const items: Item[] = [{ id: 'a' }, { id: 'b' }, { id: 'c', live: true }, { id: 'd' }];

function setup(initial: Item[] = items) {
  return renderHook(
    ({ list }) =>
      useSelection(
        list,
        (item) => item.id,
        (item) => !item.live,
      ),
    { initialProps: { list: initial } },
  );
}

describe('useSelection', () => {
  it('selects all shown and selectable items only', () => {
    const { result } = setup();
    act(() => result.current.start());
    act(() => result.current.selectAll());
    expect(result.current.selectedIds).toEqual(['a', 'b', 'd']);
    expect(result.current.allSelected).toBe(true);
    act(() => result.current.toggle('c'));
    expect(result.current.isSelected('c')).toBe(false);
    expect(result.current.count).toBe(3);
    act(() => result.current.deselectAll());
    expect(result.current.count).toBe(0);
  });

  it('drops items hidden by a filter, and does not bring them back', () => {
    const { result, rerender } = setup();
    act(() => result.current.start());
    act(() => result.current.toggle('a'));
    act(() => result.current.toggle('b'));
    rerender({ list: [{ id: 'b' }] });
    expect(result.current.selectedIds).toEqual(['b']);
    rerender({ list: items });
    expect(result.current.selectedIds).toEqual(['b']);
  });

  it('clears the selection when leaving selection mode, also with Escape', () => {
    const { result } = setup();
    act(() => result.current.start());
    act(() => result.current.toggle('a'));
    act(() => result.current.stop());
    expect(result.current.active).toBe(false);
    expect(result.current.count).toBe(0);

    act(() => result.current.start());
    act(() => result.current.toggle('b'));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(result.current.active).toBe(false);
    expect(result.current.count).toBe(0);
  });
});
