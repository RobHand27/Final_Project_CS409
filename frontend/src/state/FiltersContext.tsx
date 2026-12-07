import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import type { Assignment } from '../api/types';
import { useLocalStorage } from '../lib/hooks';

interface Filters {
  hiddenCourses: string[];
  hideCompleted: boolean;
}

interface FiltersValue extends Filters {
  toggleCourse: (id: string) => void;
  setHideCompleted: (value: boolean) => void;
  /** Assignments that pass the sidebar filters */
  apply: (assignments: Assignment[]) => Assignment[];
}

const FiltersContext = createContext<FiltersValue | null>(null);

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

export function FiltersProvider({ children }: { children: ReactNode }) {
  const [filters, setFilters] = useLocalStorage<Filters>('duely-filters', {
    hiddenCourses: [],
    hideCompleted: false,
  });

  const apply = useCallback(
    (assignments: Assignment[]) =>
      assignments.filter((a) => !filters.hiddenCourses.includes(a.courseId) && !(filters.hideCompleted && a.status === 'done')),
    [filters],
  );

  const value = useMemo<FiltersValue>(
    () => ({
      ...filters,
      toggleCourse: (id) => setFilters((f) => ({ ...f, hiddenCourses: toggle(f.hiddenCourses, id) })),
      setHideCompleted: (hideCompleted) => setFilters((f) => ({ ...f, hideCompleted })),
      apply,
    }),
    [filters, setFilters, apply],
  );

  return <FiltersContext.Provider value={value}>{children}</FiltersContext.Provider>;
}

export function useFilters(): FiltersValue {
  const ctx = useContext(FiltersContext);
  if (!ctx) throw new Error('useFilters must be used inside FiltersProvider');
  return ctx;
}
