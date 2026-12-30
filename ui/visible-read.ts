'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Scope = string | object;
type Snapshot<T> = { data: T; current: () => boolean };
type Options = { timeoutMs?: number; refreshOnFocus?: boolean };

function verified<T>(snapshot?: Snapshot<T>) {
  try { return snapshot?.current() ? snapshot : undefined; }
  catch { return undefined; }
}

/**
 * One private read per visible panel. Include every resource and page in scope,
 * never credentials. The adapter supplies a pure check of the original reader.
 * Inline adapters may rerender without reloading the same scope. Pass null
 * while the panel is disabled.
 */
export function useVisibleRead<T>(scope: Scope | null, load: (signal: AbortSignal) => Promise<Snapshot<T>>,
  { timeoutMs, refreshOnFocus = false }: Options = {}) {
  const [settled, setSettled] = useState<{scope: Scope; snapshot?: Snapshot<T>}>();
  const loader = useRef(load);
  const refresh = useRef<(() => void) | undefined>(undefined);
  const reload = useCallback(() => refresh.current?.(), []);
  const suspended = useRef(false);
  useEffect(() => { loader.current = load; });

  useEffect(() => {
    if (scope === null) {
      // A disabled panel has no listener to observe a later pageshow.
      suspended.current = false;
      setSettled(undefined);
      return;
    }
    const key = scope;
    const events = new AbortController();
    const options = { signal: events.signal };
    let active: AbortController | undefined;
    let timer: number | undefined;
    function cancel() {
      active?.abort();
      active = undefined;
      window.clearTimeout(timer);
    }
    function hide() {
      cancel();
      setSettled(undefined);
    }
    async function read() {
      hide();
      if (suspended.current || document.hidden) return;
      const request = active = new AbortController();
      function finish(snapshot?: Snapshot<T>) {
        if (request.signal.aborted) return;
        window.clearTimeout(timer);
        if (!document.hidden) setSettled({scope: key, snapshot: verified(snapshot)});
      }
      if (timeoutMs) timer = window.setTimeout(() => {
        finish();
        request.abort();
      }, timeoutMs);
      try { finish(await loader.current(request.signal)); }
      catch { finish(); }
    }
    document.addEventListener('visibilitychange', read, options);
    window.addEventListener('pagehide', () => { suspended.current = true; hide(); }, options);
    window.addEventListener('pageshow', event => {
      // Initial pageshow may follow a read that already started on mount.
      if (active && !suspended.current && !event.persisted) return;
      suspended.current = false;
      void read();
    }, options);
    window.addEventListener('storage', read, options);
    if (refreshOnFocus) window.addEventListener('focus', read, options);
    refresh.current = read;
    void read();
    return () => {
      events.abort();
      cancel();
      refresh.current = undefined;
    };
  }, [scope, timeoutMs, refreshOnFocus]);

  // A different page or reader must never see a previous result, even on
  // the first render before cleanup has run.
  const result = settled?.scope === scope ? settled : undefined;
  const snapshot = verified(result?.snapshot);
  return { data: snapshot?.data, loading: scope !== null && !result, failed: !!result && !snapshot, refresh: reload };
}
