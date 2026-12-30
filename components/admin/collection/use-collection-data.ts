"use client";

import { useCallback, useEffect, useRef, useState, type DependencyList, type Dispatch, type SetStateAction } from "react";

export type CollectionData<T> = {
  items: T[];
  /** Replace or edit the list locally (optimistic updates after an action). */
  setItems: Dispatch<SetStateAction<T[]>>;
  loading: boolean;
  error: string | null;
  /** Loads again; resolves when done. Safe to call from actions. */
  reload: () => Promise<void>;
  /** Spread onto CollectionView: items, loading, error, onRetry. */
  collection: { items: T[]; loading: boolean; error: string | null; onRetry: () => void };
};

/**
 * Loads a list for CollectionView and tracks loading / error / reload.
 *
 *   const data = useCollectionData(async () => {
 *     const { data, error } = await db.from("coupons").select("*").order("created_at", { ascending: false });
 *     if (error) throw error;
 *     return data as Coupon[];
 *   });
 *   <CollectionView {...data.collection} … />
 *
 * The loader runs on mount and again whenever `deps` change. Only the latest
 * call's answer is kept (a slow earlier load can't overwrite a newer one).
 * Items already shown stay on screen while reloading (CollectionView shows a
 * small spinner instead of the skeleton).
 */
export function useCollectionData<T>(loader: () => Promise<T[]>, deps: DependencyList = []): CollectionData<T> {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loaderRef = useRef(loader);
  const seq = useRef(0);

  useEffect(() => {
    loaderRef.current = loader;
  });

  const reload = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    try {
      const next = await loaderRef.current();
      if (id !== seq.current) return;
      setItems(Array.isArray(next) ? next : []);
      setError(null);
    } catch (err) {
      if (id !== seq.current) return;
      setError(errorText(err));
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loaderRef.current = loader;
    void reload();
    return () => {
      // Ignore answers that arrive after unmount or a deps change.
      seq.current += 1;
    };
    // The caller's deps decide when to reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const onRetry = useCallback(() => void reload(), [reload]);

  return { items, setItems, loading, error, reload, collection: { items, loading, error, onRetry } };
}

/** A readable message from an Error, a Supabase/PostgREST error object, or a string. */
export function errorText(err: unknown): string {
  if (typeof err === "string" && err) return err;
  if (err && typeof err === "object") {
    const e = err as { message?: unknown; error?: unknown; details?: unknown };
    if (typeof e.message === "string" && e.message) return e.message;
    if (typeof e.error === "string" && e.error) return e.error;
    if (typeof e.details === "string" && e.details) return e.details;
  }
  return "Something went wrong loading this list.";
}
