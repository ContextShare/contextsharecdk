'use client';

import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { button, focus } from './styles';

/** Create once at module scope. Share code across mounts, never fetched data or props. */
export function lazyComponent<Props extends object>(label: string, load: () => Promise<ComponentType<Props>>) {
  let pending: Promise<ComponentType<Props>> | undefined;
  function Deferred(props: Props) {
    const [View, setView] = useState<ComponentType<Props>>();
    const [failed, setFailed] = useState(false);
    const [attempt, retry] = useState(0);
    useEffect(() => {
      let current = true;
      setFailed(false);
      pending ??= Promise.resolve().then(load).catch(error => {
        pending = undefined;
        throw error;
      });
      pending.then(view => { if (current) setView(() => view); },
        () => { if (current) setFailed(true); });
      return () => { current = false; };
    }, [attempt]);

    if (View) return <View {...props} />;
    if (failed) return <div role="alert" className="space-x-2 text-sm">
      <span>Could not load {label} because its code was unavailable.</span>
      <button type="button" className={button} onClick={() => retry(n => n + 1)}>Retry</button>
    </div>;
    return <p role="status" className="py-2 text-sm">Loading {label}…</p>;
  }
  return Deferred;
}

/** Keep the native disclosure keyboard behavior. Unmount on close to stop requests. */
export function Widget({title, children}: {title: string; children: ReactNode}) {
  const [open, setOpen] = useState(false);
  return <details className="min-w-0 px-3 py-1" onToggle={event => {
    if (event.target === event.currentTarget) setOpen(event.currentTarget.open);
  }}>
    <summary className={'cursor-pointer py-3 text-sm font-semibold' + focus}>{title}</summary>
    {open && <div className="min-w-0 space-y-3 pb-3 text-sm [overflow-wrap:anywhere]">{children}</div>}
  </details>;
}
