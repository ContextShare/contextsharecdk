import type { AriaAttributes, ReactNode } from 'react';

export type Column = {
  key: string;
  header: ReactNode;
  className?: string;
  sort?: AriaAttributes['aria-sort'];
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
};

/** Hosts own row markup, including links, row headers and expandable rows. */
export function Table({label, columns, children, busy, caption, className = 'w-full text-left text-sm',
  headClassName, rowClassName, bodyClassName}: TableProps) {
  return <table aria-label={label} aria-busy={busy} className={className}>
    {caption != null && <caption className="sr-only">{caption}</caption>}
    <thead className={headClassName}>
      <tr className={rowClassName}>
        {columns.map(column => <th scope="col" key={column.key}
          className={column.className} aria-sort={column.sort}>{column.header}</th>)}
      </tr>
    </thead>
    <tbody className={bodyClassName}>{children}</tbody>
  </table>;
}
