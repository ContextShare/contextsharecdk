'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { focus } from './styles';

const desktop = '(min-width: 1024px)';
function watchLayout(change: () => void) {
  const media = window.matchMedia(desktop);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
}

/** Render one set of controls, keeping the initial HTML stable across hydration. */
export function useCards() {
  return useSyncExternalStore(watchLayout, () => !window.matchMedia(desktop).matches, () => false);
}

// Keep desktop tables and controls in charge of their own layout.
export const touchCard = 'max-lg:min-w-0 max-lg:rounded-2xl max-lg:border max-lg:border-slate-200 max-lg:bg-white max-lg:p-3.5 max-lg:dark:border-slate-700 max-lg:dark:bg-slate-900';
export const touchTarget = 'max-lg:min-h-11 max-lg:min-w-11';
export const touchHeading = 'max-lg:min-w-0 max-lg:whitespace-normal max-lg:text-[17px] max-lg:font-bold max-lg:leading-snug max-lg:[overflow-wrap:anywhere]';

/** Omit name for independent disclosures. A shared name groups an accordion. */
export function TouchDetail({ label, value, children, className = '', name }: {
  label: string; value: ReactNode; children: ReactNode; className?: string; name?: string;
}) {
  return <details name={name} className={'group/touch min-w-0 whitespace-normal text-sm [overflow-wrap:anywhere] ' + className}>
    <summary className={'flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md text-left hover:text-sky-800 group-open/touch:text-teal-800 dark:hover:text-sky-300 dark:group-open/touch:text-teal-300 [&::-webkit-details-marker]:hidden' + focus}>
      <span className="min-w-0">{label}{' '}
        <span aria-hidden="true" className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-current align-middle text-[11px] font-medium leading-none text-teal-700 dark:text-teal-300">i</span>
      </span>
      <span className="min-w-0 text-right text-lg font-semibold leading-snug tabular-nums text-sky-800 dark:text-sky-300">{value}</span>
    </summary>
    <div className="mb-2.5 mt-1 rounded-xl bg-teal-50 px-3 py-2.5 text-[13px] leading-5 text-teal-950 dark:bg-teal-950/60 dark:text-teal-100">
      {children}
    </div>
  </details>;
}
