import { button } from './styles';

type Count = { total: number; limit: number; hasMore?: never } | { hasMore: boolean; total?: never; limit?: never };
export type PagerProps = Count & {
  label: string;
  page: number;
  change: (page: number) => void;
  busy?: boolean;
  compact?: boolean;
  buttonClassName?: string;
};

/** A one-based page for counted lists or APIs that return only has_more. */
export function Pager({page, total, limit, hasMore, label, change, busy, compact = true,
  buttonClassName = button}: PagerProps) {
  const pages = total == null ? undefined : Math.max(1, Math.ceil(total / limit!));
  const next = pages == null ? hasMore : page < pages;
  if (page <= 1 && !next) return null;
  function step(direction: -1 | 1) {
    const text = direction < 0 ? 'Previous' : 'Next';
    const disabled = busy || (direction < 0 ? page <= 1 : !next);
    return <button type="button" className={buttonClassName} disabled={disabled}
      aria-label={compact ? text + ' ' + label : undefined} onClick={() => change(page + direction)}>
      {compact ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={direction < 0 ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'} />
      </svg> : text}
    </button>;
  }
  return <nav aria-label={label + ' pages'} aria-busy={busy}
    className={'flex flex-wrap items-center justify-between gap-2 tabular-nums' + (compact ? ' text-xs' : '')}>
    {step(-1)}
    <span aria-live="polite">{compact ? '' : 'Page '}{page}{pages != null && ' of ' + pages}</span>
    {step(1)}
  </nav>;
}
