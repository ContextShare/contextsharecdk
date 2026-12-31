'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pager } from './pager';
import { button, divider, focus, hover, primary, quiet, selected } from './styles';
import { Table, type Column } from './table';

export type BulkResult = {
  /** Successful rows are deselected. Failed and skipped rows stay selected. */
  failedIds?: readonly string[];
  /** Set for a non-mutating operation like copying IDs. */
  keepSelection?: boolean;
  /** Only include feedback safe for the viewer. */
  message?: string;
};

export type BulkOperation<T> = {
  id: string;
  label: string;
  eligible?: (row: T) => boolean;
  /** When present, show this preview and require a second click before run. */
  review?: (rows: readonly T[]) => ReactNode;
  run: (rows: readonly T[], signal: AbortSignal) => void | BulkResult | Promise<void | BulkResult>;
};

export type BulkTableProps<T> = {
  label: string;
  /** All filtered rows, including pages that are not currently visible. */
  rows: readonly T[];
  rowId: (row: T) => string;
  rowLabel: (row: T) => string;
  selectable?: (row: T) => boolean;
  columns: readonly Column[];
  renderCells: (row: T, selected: boolean, locked: boolean) => ReactNode;
  /** An empty list omits the selection controls and clears existing selections. */
  operations: readonly BulkOperation<T>[];
  pageSize?: number;
  busy?: boolean;
  empty?: ReactNode;
  className?: string;
  wrapperClassName?: string;
  storageKey?: string;
  resizable?: boolean;
};

export function SelectionCheckbox({label, checked, mixed = false, disabled, toggle, showLabel}: {
  label: string; checked: boolean; mixed?: boolean; disabled: boolean; toggle: () => void; showLabel?: boolean;
}) {
  return <label className={'flex min-h-10 items-center justify-center ' + (showLabel ? 'gap-1 text-xs ' + quiet : 'w-10')}>
    <input type="checkbox" aria-label={label} className={'h-4 w-4 accent-sky-700' + focus}
      checked={checked} aria-checked={mixed ? 'mixed' : checked} disabled={disabled}
      ref={node => { if (node) node.indeterminate = mixed; }} onChange={toggle} />
    {showLabel && label}
  </label>;
}

type Notice = {error: boolean; message: string};
type Review<T> = {id: string; label: string; rows: readonly T[]};

/** Selection is local to one mounted list. Give different scopes different React keys. */
export function BulkTable<T>({label, rows, rowId, rowLabel, selectable, columns, renderCells,
  operations, pageSize = 20, busy = false, empty = 'No matching rows.', className,
  wrapperClassName = 'max-h-80', storageKey, resizable}: BulkTableProps<T>) {
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const [pending, setPending] = useState('');
  const [notice, setNotice] = useState<Notice>();
  const [review, setReview] = useState<Review<T>>();
  const running = useRef<AbortController | undefined>(undefined);
  const region = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const hasOperations = operations.length > 0;
  const indexed = rows.map(row => ({row, id: rowId(row), enabled: hasOperations && (selectable?.(row) ?? true)}));
  const ids = new Set(indexed.map(item => item.id));
  const actionIds = new Set(operations.map(op => op.id));
  const invalid = ids.size !== rows.length || ids.has('') || actionIds.size !== operations.length || actionIds.has('');
  const available = hasOperations ? indexed.filter(item => item.enabled) : [];
  const chosen = available.filter(item => selection.has(item.id));
  const actions = operations.map(op => ({
    op, targets: chosen.filter(({row}) => !op.eligible || op.eligible(row)).map(item => item.row),
  }));
  const preview = actions.find(({op}) => op.id === review?.id);
  const stale = review && (!preview?.op.review || review.label !== preview.op.label ||
    review.rows.length !== preview.targets.length || review.rows.some((row, i) => row !== preview.targets[i]));
  const locked = busy || !!pending || (hasOperations && !!review);
  const limit = Number.isSafeInteger(pageSize) && pageSize > 0 ? pageSize : 20;
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / limit)));
  const visible = indexed.slice((current - 1) * limit, current * limit);
  const pageIds = visible.filter(item => item.enabled).map(item => item.id);
  const checked = pageIds.filter(id => selection.has(id)).length;

  useEffect(() => () => running.current?.abort(), []);
  useEffect(() => { if (region.current) region.current.scrollTop = 0; }, [current]);
  useEffect(() => { if (review) heading.current?.focus(); }, [review]);
  // Intersect synchronously above so stale IDs can never reach an adapter.
  // Also drop them from state so a removed row stays unchecked if it returns.
  useEffect(() => {
    if (page !== current) setPage(current);
    if (invalid && selection.size) setSelection(new Set());
    else if (chosen.length !== selection.size) setSelection(new Set(chosen.map(item => item.id)));
    if (!hasOperations) {
      if (review) setReview(undefined);
      if (notice) setNotice(undefined);
    } else if (review && (invalid || stale)) {
      setReview(undefined);
      setNotice({error: true, message: 'The selection or available actions changed. Review the rows again.'});
    }
  });

  if (invalid) return <p role="alert">Cannot select rows in {label}. Each row and action needs a unique ID.</p>;

  function pick(keys: string[], add: boolean) {
    if (locked || running.current) return;
    setNotice(undefined);
    setSelection(old => {
      const next = new Set(old);
      for (const key of keys) {
        if (add) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }

  async function apply(op: BulkOperation<T>, targets: readonly T[]) {
    if (busy || running.current || !targets.length) return;
    setNotice(undefined);
    if (op.review && !review) {
      setReview({id: op.id, label: op.label, rows: targets});
      return;
    }
    if (review && (stale || review.id !== op.id)) return;
    const controller = new AbortController();
    running.current = controller;
    setReview(undefined);
    setPending(op.label);
    try {
      const submitted = new Set(targets.map(rowId));
      const result = await op.run(targets, controller.signal);
      if (controller.signal.aborted) return;
      const failures = new Set(result?.failedIds);
      for (const id of failures) {
        if (!submitted.delete(id)) throw new Error('Unknown result ID');
      }
      if (!result?.keepSelection) setSelection(old => new Set([...old].filter(id => !submitted.has(id))));
      const summary = submitted.size + ' completed' + (failures.size ? ', ' + failures.size + ' failed.' : '.');
      setNotice({error: !!failures.size, message: result?.message || summary});
    } catch {
      if (!controller.signal.aborted) setNotice({error: true,
        message: 'Could not verify the result of ' + op.label + '. Check the selected rows before retrying.'});
    } finally {
      running.current = undefined;
      if (!controller.signal.aborted) setPending('');
    }
  }

  const tableColumns: readonly Column[] = hasOperations ? [{
    key: '__selection', className: 'w-10', resizable: false, min: 40, header:
      <SelectionCheckbox label="Select rows on this page" disabled={locked || !pageIds.length}
        checked={!!pageIds.length && checked === pageIds.length} mixed={checked > 0 && checked < pageIds.length}
        toggle={() => pick(pageIds, checked !== pageIds.length)} />,
  }, ...columns] : columns;

  return <div className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
    {hasOperations && <div role="group" aria-label={label + ' selection'} className="flex flex-wrap items-center gap-2">
      <span className={'text-xs tabular-nums ' + quiet} aria-live="polite">{chosen.length} selected</span>
      {rows.length > limit && available.length > 0 && <button type="button" className={button}
        disabled={locked || chosen.length === available.length} onClick={() => pick(available.map(item => item.id), true)}>
        Select all {available.length} matching rows
      </button>}
      <button type="button" className={button} disabled={locked || !chosen.length}
        onClick={() => pick([...selection], false)}>Clear selection</button>
      {actions.map(({op, targets}) => <button type="button" key={op.id} className={button}
        disabled={locked || !targets.length} onClick={() => apply(op, targets)}>
        {op.label}{targets.length !== chosen.length && ' (' + targets.length + ' of ' + chosen.length + ')'}
      </button>)}
    </div>}
    {pending && <p role="status">{pending}…</p>}
    {hasOperations && notice && <p role={notice.error ? 'alert' : 'status'}>{notice.message}</p>}
    {review && preview && !stale && <div className={'space-y-2 rounded-lg border p-3 ' + divider}>
      <h3 tabIndex={-1} ref={heading} className="font-semibold">{review.label} · {review.rows.length}</h3>
      {preview.op.review?.(review.rows)}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => setReview(undefined)}>Cancel</button>
        <button type="button" className={primary} disabled={busy}
          onClick={() => apply(preview.op, preview.targets)}>Confirm {review.label}</button>
      </div>
    </div>}
    <div ref={region} role="region" tabIndex={0} aria-label={label + ' rows'}
      className={'max-w-full overflow-auto rounded-lg border ' + divider + focus + ' ' + wrapperClassName}>
      <Table label={label} busy={busy || !!pending} className={className}
        storageKey={storageKey} resizable={resizable} scrollContainer="parent"
        headClassName="sticky top-0 z-10 bg-slate-50 text-xs dark:bg-slate-800"
        columns={tableColumns}>
        {visible.map(({row, id, enabled}) => {
          const marked = enabled && selection.has(id);
          return <tr key={id} className={'border-t ' + divider + ' ' + (marked ? selected : hover)}>
            {hasOperations && <td className="w-10"><SelectionCheckbox label={'Select ' + rowLabel(row)} disabled={locked || !enabled}
              checked={marked} toggle={() => pick([id], !marked)} /></td>}
            {renderCells(row, marked, locked)}
          </tr>;
        })}
        {!rows.length && <tr><td colSpan={tableColumns.length} className={'p-3 ' + quiet}>{empty}</td></tr>}
      </Table>
    </div>
    <Pager label={label} total={rows.length} limit={limit} page={current} busy={locked} change={setPage} />
  </div>;
}
