import { useCallback, useMemo, useState } from 'react';

/** Sélection multiple d’identifiants pour actions en lot (ex. suppression). */
export function useListSelection(allIds: string[]) {
  const [active, setActive] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const idSet = useMemo(() => new Set(allIds), [allIds]);

  const selectedIds = useMemo(
    () => [...selected].filter((id) => idSet.has(id)),
    [idSet, selected],
  );

  const selectedCount = selectedIds.length;
  const allSelected = allIds.length > 0 && selectedCount === allIds.length;

  const enter = useCallback(() => {
    setActive(true);
    setSelected(new Set());
  }, []);

  const exit = useCallback(() => {
    setActive(false);
    setSelected(new Set());
  }, []);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const toggleMany = useCallback((ids: string[]) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const everySelected = ids.length > 0 && ids.every((id) => next.has(id));
      if (everySelected) {
        for (const id of ids) {
          next.delete(id);
        }
      } else {
        for (const id of ids) {
          next.add(id);
        }
      }
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelected(new Set(allIds));
  }, [allIds]);

  const clear = useCallback(() => {
    setSelected(new Set());
  }, []);

  const isSelected = useCallback(
    (id: string) => selected.has(id),
    [selected],
  );

  return {
    active,
    selectedIds,
    selectedCount,
    allSelected,
    enter,
    exit,
    toggle,
    toggleMany,
    selectAll,
    clear,
    isSelected,
  };
}
