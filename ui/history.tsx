'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Widget } from './lazy';
import { Pager } from './pager';
import { checkedPage, HistoryConflictError, type HistoryPage } from './revisions';
import { button, divider, focus, panel, quiet, selected } from './styles';

export { pageHistory, HistoryConflictError, type HistoryPage } from './revisions';

type Action<T,D> = (value: D, item: T) => void | Promise<void>;

export type VersionHistoryProps<T, D = T> = {
  title: string;
  /** Change when the resource, reader or reviewed head changes. Never include a secret. */
  historyKey: string;
  loadPage: (before: string | null, signal: AbortSignal) => Promise<HistoryPage<T>>;
  getId: (item: T) => string;
  summary: (item: T) => ReactNode;
  isCurrent?: (item: T) => boolean;
  preview: (value: D, item: T) => ReactNode;
  onEdit?: Action<T,D>;
  onRestore?: Action<T,D>;
  canEdit?: (value: D, item: T) => boolean;
  canRestore?: (value: D, item: T) => boolean;
  disabled?: boolean;
  editLabel?: (item: T) => string;
  restoreLabel?: (item: T) => string;
  /** Omit when restore opens a separate review form. */
  confirmRestore?: string;
  empty?: string;
  expanded?: boolean;
} & ([T] extends [D]
  ? {loadRevision?: (item: T, signal: AbortSignal) => Promise<D>}
  : {loadRevision: (item: T, signal: AbortSignal) => Promise<D>});

type Read<T> = {status: 'ready'; value: T} | {status: 'loading'} | {status: 'failed'; message: string};
const failure = (cause: unknown, fallback: string) =>
  cause instanceof HistoryConflictError && cause.message ? cause.message : fallback;

// Mount a new read for each resource/page/disclosure. Never share a cached
// document between identities. Inline adapters can rerender without refetching.
function ReadHistory<T>({load, name, children}: {
  load: (signal: AbortSignal) => Promise<T>;
  name: string;
  children: (value: T) => ReactNode;
}) {
  const [read, setRead] = useState<Read<T>>({status: 'loading'});
  const [attempt, setAttempt] = useState(0);
  const loader = useRef(load);
  useEffect(() => { loader.current = load; });
  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    const timer = setTimeout(() => {
      controller.abort();
      setRead({status: 'failed', message: 'The request for ' + name + ' timed out.'});
    }, 30000);
    async function resolve() {
      try {
        const value = await loader.current(signal);
        if (!signal.aborted) setRead({status: 'ready', value});
      } catch (error) {
        if (!signal.aborted) setRead({status: 'failed', message: failure(error,
          'Could not load ' + name + '. Check your access and connection.')});
      } finally {
        clearTimeout(timer);
      }
    }
    void resolve();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [attempt, name]);

  if (read.status === 'loading') return <p role="status" className={quiet}>Loading {name}…</p>;
  if (read.status === 'failed') return <div role="alert" className="flex flex-wrap items-center gap-2">
    <span>{read.message}</span>
    <button type="button" className={button} onClick={() => {
      setRead({status: 'loading'});
      setAttempt(n => n + 1);
    }}>Retry {name}</button>
  </div>;
  return <>{children(read.value)}</>;
}

function Revisions<T,D>(props: VersionHistoryProps<T,D>) {
  const [cursors, setCursors] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const before = cursors[cursors.length - 1] ?? null;
  const pageNumber = cursors.length + 1;

  async function apply(action: Action<T,D>, value: D, item: T, confirm?: string) {
    if (props.disabled || busy.current || (confirm && !window.confirm(confirm))) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      await action(value, item);
    } catch (cause) {
      setError(failure(cause, 'Could not apply this revision. Refresh the latest version before trying again.'));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function inspect(item: T, current: boolean, value: D) {
    const edit = props.onEdit;
    const restore = props.onRestore;
    const showEdit = edit && (props.canEdit?.(value, item) ?? true);
    const showRestore = restore && !current && (props.canRestore?.(value, item) ?? true);
    return <div className="min-w-0 space-y-3 pb-3">
      {props.preview(value, item)}
      {(showEdit || showRestore) && <div className="flex flex-wrap gap-2" aria-busy={pending}>
        {showEdit && <button type="button" className={button} disabled={pending || props.disabled}
          onClick={() => void apply(edit, value, item)}>{props.editLabel?.(item) ?? 'Edit as new version'}</button>}
        {showRestore && <button type="button" className={button} disabled={pending || props.disabled}
          onClick={() => void apply(restore, value, item, props.confirmRestore)}>
          {props.restoreLabel?.(item) ?? 'Restore version'}
        </button>}
      </div>}
    </div>;
  }

  function change(page: number, next: string | null) {
    if (busy.current) return;
    setError('');
    if (page < pageNumber) setCursors(cursors.slice(0,-1));
    else if (next) setCursors([...cursors, next]);
  }

  return <div className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
    {error && <p role="alert" className="text-amber-800 dark:text-amber-200">{error}</p>}
    <ReadHistory key={pageNumber} name="history"
      load={async signal => checkedPage(await props.loadPage(before, signal), props.getId, cursors)}>
      {page => <>
        {!page.items.length && <p className={quiet}>{props.empty ?? 'No versions recorded.'}</p>}
        {page.items.map(item => {
          const current = !!props.isCurrent?.(item);
          const load = props.loadRevision;
          return <Revision key={props.getId(item)} current={current} summary={props.summary(item)}>
            {() => load ? <ReadHistory load={signal => load(item, signal)} name="revision">
              {value => inspect(item, current, value)}
            </ReadHistory> : inspect(item, current, item as unknown as D)}
          </Revision>;
        })}
        <Pager label={props.title} page={pageNumber} hasMore={page.next !== null} compact={false}
          busy={pending} change={n => change(n, page.next)} />
      </>}
    </ReadHistory>
  </div>;
}

function Revision({current, summary, children}: {current: boolean; summary: ReactNode; children: () => ReactNode}) {
  const [open, setOpen] = useState(false);
  return <details className={'min-w-0 border-t ' + divider}
    onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}>
    <summary className={'cursor-pointer rounded py-3 font-medium' + focus}>
      {summary}
      {current && <span className={'ml-2 inline-block rounded-full px-2 py-0.5 text-xs ' + selected}>Current</span>}
    </summary>
    {open && children()}
  </details>;
}

/** Render inline inside an existing dialog, or lazily inside a disclosure. */
export function VersionHistory<T, D = T>(props: VersionHistoryProps<T,D>) {
  const list = <Revisions key={props.historyKey} {...props} />;
  return props.expanded ? <section aria-label={props.title}>{list}</section> :
    <div className={panel}><Widget title={props.title}>{list}</Widget></div>;
}
