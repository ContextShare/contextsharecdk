'use client';

import type { ReactNode } from 'react';
import { button, control, focus } from './styles';
import type { Column } from './table';

type Order = 'asc' | 'desc';
type SortOptions<Key extends string> = {
  labels: Readonly<Record<Key, string>>;
  value: Key;
  change: (value: Key, order: Order) => void;
  /** Supply the current order only when the server supports reversing it. */
  order?: Order;
  /** New columns start descending unless listed here. */
  ascending?: readonly Key[];
  busy?: boolean;
  headerClassName?: string;
};

function arrow(order: Order, size: number) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    className="inline-block shrink-0 align-middle">
    <path d={order === 'asc' ? 'M12 20V4m-7 7 7-7 7 7' : 'M12 4v16m-7-7 7 7 7-7'} />
  </svg>;
}

/** Construct from the current query on each render. The caller owns paging and requests. */
export function sortControls<Key extends string>({ labels, value, change, order, ascending = [], busy,
  headerClassName = 'min-h-8 max-w-full' }: SortOptions<Key>) {
  const keys = Object.keys(labels) as Key[];
  const initial = (key: Key): Order => ascending.includes(key) ? 'asc' : 'desc';
  const current = order ?? initial(value);
  const reverse = current === 'asc' ? 'desc' : 'asc';
  function choose(key: Key) {
    if (busy || !keys.includes(key) || (key === value && !order)) return;
    change(key, key === value ? reverse : initial(key));
  }

  function select(label: string, className = control) {
    return <select aria-label={label} className={className} aria-disabled={busy} value={value}
      onChange={event => {
        const key = keys.find(option => option === event.target.value);
        if (key !== undefined && key !== value) choose(key);
      }}>
      {keys.map(key => <option key={key} value={key}>{labels[key]}</option>)}
    </select>;
  }

  function direction(className = button) {
    if (!order) return null;
    const name = reverse === 'asc' ? 'Sort ascending' : 'Sort descending';
    return <button type="button" className={className} aria-label={name} title={name}
      aria-disabled={busy} onClick={() => choose(value)}>{arrow(current, 16)}</button>;
  }

  function column(key: Key, label = labels[key], extra?: ReactNode): Pick<Column, 'label' | 'sort' | 'header'> {
    const active = key === value;
    const sort = active ? (current === 'asc' ? 'ascending' : 'descending') : undefined;
    const icon = active && arrow(current, 12);
    // The table renders its resize handle as a sibling. Only the button sorts.
    const title = active && !order ? <>{label}{icon}</> :
      <button type="button" aria-label={'Sort by ' + label.toLowerCase()} aria-disabled={busy}
        onClick={() => choose(key)}
        className={'inline-flex items-center gap-0.5 align-middle hover:underline ' + headerClassName + focus}>
        <span className="[overflow-wrap:anywhere]">{label}</span>{icon}
      </button>;
    return {label, sort, header: <>{title}{extra}</>};
  }

  return { value, keys, select, direction, column };
}
