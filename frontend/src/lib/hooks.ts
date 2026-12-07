import { useEffect, useRef, useState } from 'react';

/** Current time, refreshed every `intervalMs` so relative labels ("2 min ago", "overdue") stay correct. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · Duely` : 'Duely';
  }, [title]);
}

/** Calls `fn` once `delayMs` has passed without another call. Pending calls run on unmount. */
export function useDebouncedCallback<A extends unknown[]>(fn: (...args: A) => void, delayMs: number) {
  const fnRef = useRef(fn);
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<A | undefined>(undefined);

  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (pending.current) fnRef.current(...pending.current);
    },
    [],
  );

  return (...args: A) => {
    pending.current = args;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      pending.current = undefined;
      fnRef.current(...args);
    }, delayMs);
  };
}

/** Reads and writes a JSON value in localStorage. */
export function useLocalStorage<T extends object>(key: string, initial: T): [T, (value: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : ({ ...initial, ...JSON.parse(raw) } as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue];
}
