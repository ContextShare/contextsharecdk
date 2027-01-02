'use client';

import { useEffect, useRef, useState, type AriaAttributes, type CSSProperties, type ReactNode } from 'react';

export type Column = {
  key: string;
  header: ReactNode;
  className?: string;
  sort?: AriaAttributes['aria-sort'];
  /** Accessible column name for JSX headers. Plain text headers supply their own name. */
  label?: string;
  /** Pixel sizes. Omit initial to keep the natural layout until a resize. */
  initial?: number;
  min?: number;
  resizable?: boolean;
};

export type TableProps = {
  label: string;
  columns: readonly Column[];
  children: ReactNode;
  busy?: boolean;
  caption?: ReactNode;
  className?: string;
  headClassName?: string;
  rowClassName?: string;
  bodyClassName?: string;
  /** Without a storage key widths live only as long as the mounted table. */
  storageKey?: string;
  resizable?: boolean;
  /** Use the same breakpoint as a responsive table's desktop header. */
  resizeAt?: 'lg' | 'xl';
  /** Let an existing scroll region contain a sticky header and horizontal overflow. */
  scrollContainer?: 'self' | 'parent';
};

export type ColumnTrack = { key: string; min: number; initial: number; resizable?: boolean };
type Widths = Record<string, number>;
const defaultLimit = 1600;

function readWidths(key?: string): Widths {
  if (!key) return {};
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    // The active layout checks bounds once measured. Keep preferences for
    // wider displays and for columns currently hidden by paging or a filter.
    return Object.fromEntries(Object.entries(saved).filter(([, value]) =>
      typeof value === 'number' && Number.isSafeInteger(value) && value > 0)) as Widths;
  } catch { return {}; }
}

/** The same track sizes and handles drive a table or a group of aligned grids. */
export function useColumnWidths(storageKey: string | undefined, columns: readonly ColumnTrack[], spacing = 0) {
  const container = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  // Load local preferences after hydration so the initial client markup
  // matches a server render, including every separator's announced width.
  const [saved, setSaved] = useState<{key?: string; widths: Widths}>({widths:{}});
  const custom: Widths = saved.key === storageKey ? saved.widths : {};
  useEffect(() => {
    if (saved.key !== storageKey) setSaved({ key: storageKey, widths: readWidths(storageKey) });
  }, [saved.key, storageKey]);
  useEffect(() => {
    const element = container.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setAvailable(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!storageKey || saved.key !== storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify(saved.widths)); }
    catch { /* The in-memory controls still work with storage disabled. */ }
  }, [saved, storageKey]);

  const last = columns.length - 1;
  const editable = (i: number) => i < last && columns[i].resizable !== false;
  const natural = columns.map(column => Math.max(column.min, column.initial));
  const space = available - natural.reduce((sum, width) => sum + width, spacing);
  // Keep the limit stable during a drag, including on ultrawide screens.
  const limits = natural.map(width => Math.max(defaultLimit, Math.ceil(2 * (width + Math.max(0, space)))));
  const adjusted = (column: ColumnTrack, i: number) => editable(i) && Object.hasOwn(custom, column.key)
    && custom[column.key] >= column.min && custom[column.key] <= limits[i];
  // Fit from left to right so dragging a divider never shifts earlier tracks.
  // Reserve the final minimum and shrink unsized tracks only as needed.
  let remaining = available - spacing;
  let deficit = last < 0 ? 0 : columns[last].min - natural[last] - space;
  const widths = columns.map((column, i) => {
    // Ignore a saved preference at the edge without erasing it on reorder.
    if (i === last) return available ? Math.max(column.min, remaining) : natural[i];
    let width = natural[i];
    if (adjusted(column, i)) width = custom[column.key];
    else if (available && editable(i) && deficit > 0) width = Math.max(column.min, width - deficit);
    remaining -= width;
    deficit += width - natural[i];
    return width;
  });
  function resize({ key, min }: ColumnTrack, limit: number, width?: number) {
    setSaved(previous => {
      const next: Widths = previous.key === storageKey ? { ...previous.widths } : {};
      if (width === undefined) delete next[key];
      else next[key] = Math.max(min, Math.min(limit, Math.round(width)));
      return { key: storageKey, widths: next };
    });
  }
  function handle(index: number, label: string, position = 'right-0', display = 'flex') {
    const column = columns[index];
    if (!editable(index)) return null;
    return <ResizeHandle label={label} min={column.min} max={limits[index]} width={widths[index]} position={position + ' ' + display}
      resize={width => resize(column, limits[index], width)} />;
  }
  return { container, widths, total: widths.reduce((sum, width) => sum + width, spacing), handle,
    resized: columns.some(adjusted) };
}

function ResizeHandle({ label, width, min, max, resize, position }: {
  label: string; width: number; min: number; max: number; resize: (width?: number) => void; position: string;
}) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  return <span role="separator" aria-label={`Resize ${label} column`} aria-orientation="vertical"
    aria-valuemin={min} aria-valuemax={max} aria-valuenow={width} aria-valuetext={`${width} pixels`}
    tabIndex={0} title={`Resize ${label} (${width} px). Double-click or press Home to reset.`}
    className={`absolute inset-y-0 ${position} w-3 touch-none select-none cursor-col-resize items-center justify-center text-slate-300 after:h-4 after:w-px after:bg-current hover:text-sky-500 focus-visible:text-sky-500 active:text-sky-500 dark:text-slate-600 dark:hover:text-sky-400 dark:focus-visible:text-sky-400`}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { x: event.clientX, width };
    }}
    onPointerMove={event => {
      if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId))
        resize(drag.current.width + event.clientX - drag.current.x);
    }}
    onLostPointerCapture={() => { drag.current = null; }}
    onDoubleClick={() => resize()}
    onKeyDown={event => {
      if (event.key === 'ArrowLeft') resize(width - 8);
      else if (event.key === 'ArrowRight') resize(width + 8);
      else if (event.key === 'Home') resize();
      else return;
      event.preventDefault();
    }} />;
}

const desktop = {
  lg: { handle: 'hidden lg:flex', cols: 'hidden lg:table-column-group', width: 'lg:table-fixed lg:w-[var(--table-width)]', scroll: 'lg:overflow-x-auto' },
  xl: { handle: 'hidden xl:flex', cols: 'hidden xl:table-column-group', width: 'xl:table-fixed xl:w-[var(--table-width)]', scroll: 'xl:overflow-x-auto' },
};

/** Hosts own row markup, including links, row headers and expandable rows. */
export function Table({label, columns, children, busy, caption, className = 'w-full text-left text-sm',
  headClassName, rowClassName, bodyClassName, storageKey, resizable = true, resizeAt = 'lg',
  scrollContainer = 'self'}: TableProps) {
  const table = useRef<HTMLTableElement>(null);
  const [natural, setNatural] = useState<Widths>({});
  const layout = desktop[resizeAt];
  const tracks = columns.map(({ key, min = 64, initial, resizable: enabled }) => ({
    key, min, initial: initial ?? natural[key] ?? Math.max(min, 128), resizable: resizable && enabled !== false,
  }));
  const { container, widths, total, handle, resized } = useColumnWidths(resizable ? storageKey : undefined, tracks);
  const complete = columns.every(column => column.initial !== undefined || natural[column.key] > 0);
  const fixed = resizable && complete && (resized || columns.some(column => column.initial !== undefined));
  // Capture browser-computed widths only while the table is in its natural
  // layout. Re-measuring a resized header would overwrite its reset value.
  useEffect(() => {
    const header = table.current?.tHead?.rows[0];
    if (!header || !resizable || fixed || typeof ResizeObserver === 'undefined') return;
    const cells = Array.from(header.cells);
    const measure = () => {
      if (header.getBoundingClientRect().width <= 1) return;
      const values = cells.map(cell => Math.round(cell.getBoundingClientRect().width));
      if (values.some(width => width <= 0)) return;
      setNatural(previous => columns.every(({key},i) => previous[key] === values[i]) ? previous :
        Object.fromEntries(columns.map(({key},i) => [key, values[i]])));
    };
    const observer = new ResizeObserver(measure);
    cells.forEach(cell => observer.observe(cell));
    return () => observer.disconnect();
  }, [columns, fixed, resizable]);

  const content = <table ref={table} aria-label={label} aria-busy={busy} role="table"
    className={className + (fixed ? ' ' + layout.width : '')}>
    {caption != null && <caption className="sr-only">{caption}</caption>}
    {fixed && <colgroup className={layout.cols}>
      {columns.map(({key}, i) => <col key={key} style={{width: widths[i]}} />)}
    </colgroup>}
    <thead role="rowgroup" className={headClassName}>
      <tr role="row" className={rowClassName}>
        {columns.map((column, i) => {
          const name = column.label ?? (typeof column.header === 'string' ? column.header : undefined);
          return <th scope="col" key={column.key} aria-label={name}
            className={tracks[i].resizable ? 'relative ' + (column.className ?? '') : column.className}
            aria-sort={column.sort}>
            {column.header}
            {handle(i, name ?? column.key, 'right-0', layout.handle)}
          </th>;
        })}
      </tr>
    </thead>
    <tbody role="rowgroup" className={bodyClassName}>{children}</tbody>
  </table>;
  if (!resizable) return content;
  return <div ref={container} className={'min-w-0 max-w-full ' + (scrollContainer === 'self' ? layout.scroll : '')}
    style={fixed ? { '--table-width': total + 'px' } as CSSProperties : undefined}>{content}</div>;
}
