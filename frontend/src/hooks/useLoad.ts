'use client';
// Loads data when a page opens. It gives back the data, a loading flag, an error text and a reload function.
//
// Example:
//   const projects = useLoad(() => getApi().listProjects(), []);
//   projects.loading   -> true while the data is loading
//   projects.error     -> a plain sentence when loading failed
//   projects.data      -> the loaded data (null until it is there)
//   projects.reload()  -> load it again
import { useCallback, useEffect, useRef, useState } from 'react';
import { plainErrorMessage } from '@/lib/errors';

export interface Loaded<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload(): Promise<void>;
  setData(value: T): void;
}

// `loader` is the function that fetches the data.
// `deps` is the list of values that, when they change, make the data load again (like in useEffect).
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Always keep the newest loader function, so reload() never uses an old one.
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  // False once the page has been closed. Then we must not change the state any more.
  const pageIsOpen = useRef(true);

  const reload = useCallback(async () => {
    try {
      const value = await loaderRef.current();
      if (pageIsOpen.current) {
        setData(value);
        setError(null);
      }
    } catch (err) {
      if (pageIsOpen.current) {
        setError(plainErrorMessage(err));
      }
    } finally {
      if (pageIsOpen.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    pageIsOpen.current = true;
    setLoading(true);
    void reload();

    // When the page closes (or the deps change), stop updating the state.
    return () => {
      pageIsOpen.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, loading, reload, setData };
}
