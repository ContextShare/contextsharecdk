export type HistoryPage<T> = { items: T[]; next: string | null };

/** Only use a message that is safe to show in this view. Other errors stay private. */
export class HistoryConflictError extends Error {}

/** Page an existing, immutable, newest-first snapshot. Remote histories may use opaque cursors. */
export function pageHistory<T>(items: readonly T[], before: string | null, pageSize = 10): HistoryPage<T> {
  const offset = before === null ? 0 : Number(before);
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || !Number.isSafeInteger(offset) ||
      offset < 0 || offset > items.length || (before !== null && String(offset) !== before)) {
    throw new RangeError('History page requires a valid offset and a positive page size.');
  }
  const end = offset + pageSize;
  return {items: items.slice(offset, end), next: end < items.length ? String(end) : null};
}

/** Reject ambiguous rows or a repeating cursor before offering any edit action. */
export function checkedPage<T>(page: HistoryPage<T>, getId: (item: T) => string,
  cursors: readonly string[]): HistoryPage<T> {
  const ids = page.items.map(getId);
  if (ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length ||
      (page.next !== null && (typeof page.next !== 'string' || !page.next ||
       !ids.length || cursors.includes(page.next)))) throw new Error('Invalid revision history page.');
  return page;
}
