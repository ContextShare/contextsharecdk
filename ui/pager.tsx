import { button, touchTarget } from './styles';

type Count = { total: number; limit: number; hasMore?: never } | { hasMore: boolean; total?: never; limit?: never };
export type PagerProps = Count & {
  label: string;
  page: number;
  change: (page: number) => void;
  busy?: boolean;
  compact?: boolean;
  buttonClassName?: string;
  /** Full button names, also used as text when compact is false. */
  previousText?: string;
  nextText?: string;
  /** Show first and last page actions for a counted list. */
  edges?: boolean;
};

/** Keep the server's exact cursors for visited pages. The first page has no cursor. */
export function cursorPages<T extends string | number>(cursors: readonly T[], next: T | null, setCursors: (values: T[]) => void) {
  const page = cursors.length + 1;
  const hasMore = typeof next === 'number' ? Number.isSafeInteger(next) && next > Number(cursors.at(-1) ?? 0)
    : !!next && !cursors.includes(next);
  function change(target: number) {
    if (target === page - 1 && cursors.length) setCursors(cursors.slice(0, -1));
    if (target === page + 1 && hasMore && next !== null) setCursors([...cursors, next]);
  }
  return { page, hasMore, change };
}

/** A one-based page for counted lists or APIs that return only has_more. */
export function Pager({page, total, limit, hasMore, label, change, busy, compact = true,
  buttonClassName = button + ' ' + touchTarget, previousText, nextText, edges = false}: PagerProps) {
  const pages = total == null ? undefined : Math.max(1, Math.ceil(total / limit!));
  const next = pages == null ? hasMore : page < pages;
  if (page <= 1 && !next) return null;
  function step(direction: -1 | 1, edge = false) {
    const custom = edge ? undefined : direction < 0 ? previousText : nextText;
    const text = edge ? (direction < 0 ? 'First' : 'Last') : (direction < 0 ? 'Previous' : 'Next');
    const destination = edge ? (direction < 0 ? 1 : pages!) : page + direction;
    const name = custom ?? text + ' ' + (edges && pages != null ? 'page' : label);
    const disabled = busy || (direction < 0 ? page <= 1 : !next);
    return <button type="button" className={buttonClassName} disabled={disabled}
      aria-label={compact ? name : undefined} title={compact ? name : undefined} onClick={() => change(destination)}>
      {compact ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={direction < 0 ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'} />
        {edge && <path d={direction < 0 ? 'M5 6v12' : 'M19 6v12'} />}
      </svg> : custom ?? text}
    </button>;
  }
  return <nav aria-label={label + ' pages'} aria-busy={busy}
    className={'flex flex-wrap items-center justify-between gap-2 tabular-nums' + (compact ? ' text-xs' : '')}>
    {edges && pages != null && step(-1,true)}
    {step(-1)}
    <span aria-live="polite">{compact ? '' : 'Page '}{page}{pages != null && ' of ' + pages}</span>
    {step(1)}
    {edges && pages != null && step(1,true)}
  </nav>;
}
