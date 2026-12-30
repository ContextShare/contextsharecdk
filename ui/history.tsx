'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Widget } from './lazy';
import { cursorPages, Pager } from './pager';
import { checkedPage, HistoryConflictError, type HistoryPage } from './revisions';
import { button, divider, focus, panel, primary, quiet, selected } from './styles';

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
function ReadHistory<T>({load, name, children, receive}: {
  load: (signal: AbortSignal) => Promise<T>;
  name: string;
} & ({children: (value: T) => ReactNode; receive?:never} | {receive:(value:T)=>void; children?:never})) {
  const [read, setRead] = useState<Read<T>>({status: 'loading'});
  const [attempt, setAttempt] = useState(0);
  const loader = useRef({load,receive});
  useEffect(() => { loader.current = {load,receive}; });
  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    const timer = setTimeout(() => {
      controller.abort();
      setRead({status: 'failed', message: 'The request for ' + name + ' timed out.'});
    }, 30000);
    async function resolve() {
      try {
        const value = await loader.current.load(signal);
        if (signal.aborted) return;
        if (loader.current.receive) loader.current.receive(value);
        else setRead({status: 'ready', value});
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
  return <>{children?.(read.value)}</>;
}

function Revisions<T,D>(props: VersionHistoryProps<T,D>) {
  const [cursors, setCursors] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const before = cursors.at(-1) ?? null;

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

  function change(updated: string[]) {
    if (busy.current) return;
    setError('');
    setCursors(updated);
  }

  return <div className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
    {error && <p role="alert" className="text-amber-800 dark:text-amber-200">{error}</p>}
    <ReadHistory key={cursors.length} name="history"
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
        <Pager label={props.title} compact={false} busy={pending} {...cursorPages(cursors, page.next, change)} />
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

type HistoryViewProps<T,D> = VersionHistoryProps<T,D> & {dateTime:(item:T)=>string};
export type HistoryPopupProps<T,D=T> = HistoryViewProps<T,D> & {
  triggerLabel?:string;
  className?:string;
};
export type HistoryDialogProps<T,D=T> = HistoryViewProps<T,D> & {
  onClose:(reason:'cancel'|'apply'|'edit')=>void;
};

const iconButton = 'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800' + focus;

/** Place at the end of an item's actions, or use HistoryPopup for a local trigger. */
export function HistoryButton({label,onClick,disabled,className=''}:{
  label:string; onClick:()=>void; disabled?:boolean; className?:string;
}) {
  return <button type="button" aria-label={label} title={label} aria-haspopup="dialog" disabled={disabled}
    className={iconButton+' '+className} onClick={onClick}>
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 4v5h5M3.6 9a9 9 0 1 1 0 6M12 7v5l3 2"/>
    </svg>
  </button>;
}

function timestamp(value:string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'}) :
    'Unknown time';
}

type Stream<T> = HistoryPage<T> & {cursors:string[]};

/** The active sheet alone can load a document. The final scroll stop reads the next page. */
function HistoryWindow<T,D>(props:HistoryDialogProps<T,D>) {
  const titleId=useId();
  const confirmId=useId();
  const applyButton=useRef<HTMLButtonElement>(null);
  const modal=useRef<HTMLDialogElement>(null);
  const deck=useRef<HTMLDivElement>(null);
  const active=useRef(0);
  const move=useRef(false);
  const busy=useRef(false);
  const [pending,setPending]=useState(false);
  const [confirming,setConfirming]=useState(false);
  const locked=pending || confirming;
  const [stream,setStream]=useState<Stream<T>>();
  const [index,setIndex]=useState(0);
  const [markCount,setMarkCount]=useState(9);
  const [hovered,setHovered]=useState<number>();
  const [focused,setFocused]=useState<number>();
  const [error,setError]=useState('');
  const items=stream?.items ?? [];
  const hasMore=!stream || stream.next!==null;
  const count=items.length+Number(hasMore);
  const from=Math.max(0,index-2), through=Math.min(items.length,index+3);

  useEffect(()=>{
    const element=modal.current;
    if (!element) return;
    const trigger=element.ownerDocument.activeElement;
    element.showModal();
    deck.current?.focus();
    return ()=>{
      element.close();
      if (!element.ownerDocument.hidden && trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  },[]);

  useEffect(()=>{
    const node=deck.current;
    const win=node?.ownerDocument.defaultView;
    if (!node || !win?.ResizeObserver) return;
    const observer=new win.ResizeObserver(()=>{
      const height=node.getBoundingClientRect().height;
      node.scrollTop=active.current*height;
      // Leave room for both arrows and a two-line position counter. Show
      // fewer marks on short screens instead of shrinking the touch targets.
      const rem=parseFloat(win.getComputedStyle(node.ownerDocument.documentElement).fontSize);
      setMarkCount(Math.max(1,Math.min(9,Math.floor((height/rem-8)/2))));
    });
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);

  useEffect(()=>{
    const node=deck.current;
    if (!node || locked) return;
    let distance=0, lastEvent=0, lastStep=-Infinity;
    function wheel(event:WheelEvent) {
      if (!node || event.ctrlKey || event.shiftKey || event.defaultPrevented ||
        Math.abs(event.deltaX)>=Math.abs(event.deltaY)) return;
      const direction=Math.sign(event.deltaY);
      // Let long previews scroll normally until the reader reaches an edge.
      for (let part=event.target as HTMLElement|null; part && part!==node; part=part.parentElement) {
        if (part.scrollHeight<=part.clientHeight || !/^(auto|scroll)$/.test(getComputedStyle(part).overflowY)) continue;
        if (direction<0 ? part.scrollTop>1 : part.scrollTop+part.clientHeight<part.scrollHeight-1) return;
      }
      event.preventDefault();
      if (event.timeStamp-lastEvent>200 || Math.sign(distance)!==direction) distance=0;
      lastEvent=event.timeStamp;
      if (lastEvent-lastStep<220) return;
      distance+=event.deltaMode ? direction*60 : event.deltaY;
      if (Math.abs(distance)<48) return;
      lastStep=lastEvent;
      distance=0;
      const smooth=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      node.scrollTo({top:(active.current+direction)*node.getBoundingClientRect().height,behavior:smooth?'smooth':'instant'});
    }
    node.addEventListener('wheel',wheel,{passive:false});
    return ()=>node.removeEventListener('wheel',wheel);
  },[locked]);

  // Seek after the target sheet is mounted, including jumps from the timeline.
  useLayoutEffect(()=>{
    const node=deck.current;
    if (move.current && node) node.scrollTop=index*node.getBoundingClientRect().height;
    move.current=false;
  },[index]);

  function choose(position:number,scroll=true) {
    if (busy.current || confirming || position<0 || position>=count || position===active.current) return;
    active.current=position;
    move.current=scroll;
    setIndex(position);
    setHovered(undefined);
    setFocused(undefined);
    setError('');
  }

  function more() {
    const before=stream?.next ?? null;
    const cursors=before===null ? [] : [...(stream?.cursors ?? []),before];
    return <ReadHistory<HistoryPage<T>> name="history" key={before} load={async signal=>{
      const page=checkedPage(await props.loadPage(before,signal),props.getId,cursors);
      const previous=new Set(items.map(props.getId));
      if (page.items.some(item=>previous.has(props.getId(item)))) throw Error('Duplicate version in history.');
      return page;
    }} receive={page=>{
      if (!page.items.length && index>0) choose(index-1);
      setStream({items:[...items,...page.items],next:page.next,cursors});
    }} />;
  }

  async function apply(kind:'edit'|'apply',action:Action<T,D>,value:D,item:T) {
    if (props.disabled || busy.current) return;
    busy.current=true;
    setPending(true);
    setError('');
    try {
      await action(value,item);
      props.onClose(kind);
    } catch (cause) {
      setError(failure(cause,'History could not save this version. Refresh the latest version and try again.'));
      setConfirming(false);
    } finally {
      busy.current=false;
      setPending(false);
    }
  }

  function keepReviewing() {
    if (busy.current) return;
    setConfirming(false);
    requestAnimationFrame(()=>applyButton.current?.focus());
  }

  function documentView(item:T,current:boolean,value:D) {
    const {onEdit,onRestore}=props;
    const restore=onRestore && !current && (props.canRestore?.(value,item) ?? true);
    const edit=onEdit && (props.canEdit?.(value,item) ?? true);
    return <>
      <div className="min-h-0 flex-1 overflow-auto px-3 py-2 sm:px-5" tabIndex={0} aria-label="Version preview"
        role="region">{props.preview(value,item)}</div>
      {(error || restore || edit) && <div className={'max-h-[60%] shrink-0 space-y-1 overflow-y-auto border-t px-3 py-2 sm:px-5 '+divider}>
        {error && <p role="alert" className="text-amber-800 dark:text-amber-200">{error}</p>}
        {confirming && restore ? <div role="group" aria-labelledby={confirmId} className="space-y-2" aria-busy={pending}>
          <p id={confirmId} role="alert" className="font-medium">{props.confirmRestore}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} disabled={pending || props.disabled}
              onClick={()=>void apply('apply',onRestore,value,item)}>{pending?'Applying…':'Confirm apply'}</button>
            <button type="button" className={button} disabled={pending} autoFocus onClick={keepReviewing}>Keep reviewing</button>
          </div>
        </div> : (restore || edit) && <div className="flex flex-wrap items-center gap-2" aria-busy={pending}>
          {restore && <button type="button" className={primary} disabled={pending || props.disabled} ref={applyButton}
            aria-label={props.restoreLabel?.(item)} onClick={()=>{
              if (props.confirmRestore) {setError('');setConfirming(true);}
              else void apply('apply',onRestore,value,item);
            }}>Apply</button>}
          {edit && <button type="button" className={button} disabled={pending || props.disabled}
            onClick={()=>void apply('edit',onEdit,value,item)}>{props.editLabel?.(item) ?? 'Edit as new version'}</button>}
        </div>}
      </div>}
    </>;
  }

  function sheet(item:T,position:number) {
    const visible=position===index;
    const current=props.isCurrent?.(item) ?? position===0;
    const read=props.loadRevision;
    return <article key={props.getId(item)} aria-hidden={!visible} aria-current={visible || undefined}
      className="relative h-full snap-start snap-always pb-2 pt-5">
      {position+1<count && <div aria-hidden="true" className="absolute inset-x-6 top-0 h-12 rounded-t-xl border border-slate-300 bg-slate-200 dark:border-slate-600 dark:bg-slate-700" />}
      {position+1<count && <div aria-hidden="true" className="absolute inset-x-3 top-2 h-12 rounded-t-xl border border-slate-300 bg-slate-100 dark:border-slate-600 dark:bg-slate-800" />}
      <div className={panel+' relative flex h-full min-w-0 flex-col overflow-hidden shadow-md'}>
        <div className={'flex max-h-[30%] shrink-0 flex-wrap items-center justify-between gap-1 overflow-y-auto border-b px-3 py-2 font-medium sm:px-5 sm:py-3 '+divider}>
          <span className="min-w-0">{props.summary(item)}</span>
          {current && <span className={'rounded-full px-2 py-0.5 text-xs '+selected}>Current</span>}
        </div>
        {visible && (read ? <ReadHistory name="revision" load={signal=>read(item,signal)}>
          {value=>documentView(item,current,value)}
        </ReadHistory> : documentView(item,current,item as unknown as D))}
      </div>
    </article>;
  }

  function step(direction:-1|1) {
    const label=direction===-1?'Newer version':'Older version';
    return <button type="button" className={iconButton} aria-label={label} title={label}
      disabled={locked || (direction===-1 ? index===0 : index+1>=count)} onClick={()=>choose(index+direction)}>
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={direction===-1?'m5 15 7-7 7 7':'m5 9 7 7 7-7'}/>
      </svg>
    </button>;
  }

  const first=Math.max(0,Math.min(index-Math.floor(markCount/2),items.length-markCount));
  const mark=hovered ?? focused;
  const position=!locked && mark!==undefined && mark>=first && mark<first+markCount ? mark : index;
  const time=position<items.length ? props.dateTime(items[position]) : undefined;
  return <dialog ref={modal} aria-labelledby={titleId}
    className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none flex-col gap-1 overflow-hidden overscroll-contain bg-transparent p-2 text-sm text-slate-950 backdrop:bg-slate-950/50 open:flex dark:text-slate-50 dark:backdrop:bg-black/50"
    onCancel={event=>{event.preventDefault(); if (confirming) keepReviewing(); else if (!busy.current) props.onClose('cancel');}}
    onKeyDown={event=>{
      event.stopPropagation();
      if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.defaultPrevented) return;
      if (event.target!==deck.current && event.target!==modal.current &&
          !(event.target instanceof HTMLButtonElement && event.target.closest('nav'))) return;
      const step=event.key==='ArrowDown'||event.key==='PageDown'?1:event.key==='ArrowUp'||event.key==='PageUp'?-1:0;
      if (step) {
        event.preventDefault();
        // A mark may leave the visible range when paging. Keep keyboard
        // navigation on the deck, which stays mounted across page loads.
        if (!locked && event.target!==deck.current) deck.current?.focus({preventScroll:true});
        choose(index+step);
      }
    }}>
    <div className="m-auto flex h-full max-h-[min(90dvh,52rem)] min-h-0 w-full max-w-5xl flex-col gap-2 overflow-hidden rounded-2xl bg-slate-50 p-2 shadow-2xl [overflow-wrap:anywhere] dark:bg-slate-950 sm:p-5">
      <header className="flex items-center justify-between gap-2">
        <h2 id={titleId} className="min-w-0 pl-1 text-base font-semibold">{props.title}</h2>
        <button type="button" className={button} disabled={pending} onClick={()=>props.onClose('cancel')}>Cancel</button>
      </header>
      <div className="flex min-h-0 flex-1 gap-1 sm:gap-3">
        <div ref={deck} tabIndex={0} role="region" aria-label="Versions, newest first"
          className={'min-h-0 min-w-0 flex-1 snap-y snap-mandatory overscroll-contain rounded-lg px-1 [overflow-anchor:none] '+
            (locked?'overflow-hidden':'overflow-y-auto')+focus}
          onScroll={event=>{
            const node=event.currentTarget;
            const height=node.getBoundingClientRect().height;
            if (height) choose(Math.round(node.scrollTop/height),false);
          }}>
          {/* Two neighbors on each side keep swipe transitions smooth. The
              spacers preserve the native scroll range without rendering every version. */}
          {from>0 && <div aria-hidden="true" style={{height:from*100+'%'}} />}
          {items.slice(from,through).map((item,n)=>sheet(item,from+n))}
          {through<items.length && <div aria-hidden="true" style={{height:(items.length-through)*100+'%'}} />}
          {/* A new cursor needs a new scroll target. Reusing the old target
              makes native scroll snap follow it to the end of each page. */}
          {hasMore && <div key={'cursor-'+items.length} className="flex h-full snap-start snap-always items-center justify-center">
            {index===items.length && more()}
          </div>}
          {!count && <p role="status" className={quiet}>{props.empty ?? 'No versions recorded.'}</p>}
        </div>
        <nav aria-label="Version navigation" className="flex w-10 shrink-0 flex-col items-center justify-center gap-1">
          {step(-1)}
          <div className="flex min-h-0 flex-col justify-center gap-1">
            {items.slice(first,first+markCount).map((item,n)=>{
              const time=props.dateTime(item);
              const position=first+n;
              return <button key={props.getId(item)} type="button" aria-label={'Show version '+(position+1)+' · '+timestamp(time)}
                disabled={locked} aria-current={position===index || undefined}
                className={'flex h-7 w-10 shrink-0 items-center justify-center rounded-md hover:bg-slate-200 dark:hover:bg-slate-800'+focus}
                onClick={()=>choose(position)} onFocus={()=>{setHovered(undefined);setFocused(position);}} onBlur={()=>setFocused(undefined)}
                onMouseEnter={()=>setHovered(position)} onMouseLeave={()=>setHovered(undefined)}>
                <span className={position===index?'h-1 w-7 rounded-full bg-sky-700 dark:bg-sky-300':
                  'h-0.5 w-4 rounded-full bg-slate-400 dark:bg-slate-500'} />
              </button>;
            })}
          </div>
          {step(1)}
          {!!items.length && <p role="status" className={'text-center text-xs tabular-nums '+quiet}>
            <span className="sr-only">Position </span>{Math.min(index+1,items.length)}
            {hasMore ? '' : ' / '+items.length}
          </p>}
        </nav>
      </div>
    </div>
    <footer className="flex min-h-6 shrink-0 items-end">
      {time!==undefined && <time dateTime={time}
        className="rounded-md bg-white px-2 py-1 text-xs tabular-nums shadow-sm dark:bg-slate-900">{timestamp(time)}</time>}
    </footer>
  </dialog>;
}

/** Use with HistoryButton when a parent verifies scope before opening. */
export function HistoryDialog<T,D=T>(props:HistoryDialogProps<T,D>) {
  return <HistoryWindow key={props.historyKey} {...props} />;
}

function TriggeredHistory<T,D>(props:HistoryPopupProps<T,D>) {
  const [open,setOpen]=useState(false);
  return <div className={props.className ?? 'flex justify-end'}>
    <HistoryButton label={props.triggerLabel ?? props.title} disabled={props.disabled} onClick={()=>setOpen(true)} />
    {open && <HistoryDialog key={props.historyKey} {...props} onClose={()=>setOpen(false)} />}
  </div>;
}

/** Opening a reviewed item is explicit. A different resource or reader starts closed. */
export function HistoryPopup<T,D=T>(props:HistoryPopupProps<T,D>) {
  return <TriggeredHistory key={props.historyKey} {...props} />;
}
