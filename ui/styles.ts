// Complete class names keep Tailwind scanning deterministic in every host.
export const quiet = 'text-slate-600 dark:text-slate-400';
export const divider = 'border-slate-200 dark:border-slate-700';
export const hover = 'hover:bg-slate-50 dark:hover:bg-slate-800';
export const focus = ' focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500';
export const selected = 'bg-sky-50 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200';
export const surface = 'min-w-0 border bg-white dark:bg-slate-900 ' + divider;
export const panel = surface + ' rounded-xl';
export const touchTarget = 'max-lg:min-h-11 max-lg:min-w-11';
const action = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50' + focus;
export const button = action + ' border border-slate-300 enabled:hover:bg-slate-100 dark:border-slate-600 dark:enabled:hover:bg-slate-800';
export const primary = action + ' bg-sky-700 text-white enabled:hover:bg-sky-800 dark:bg-sky-400 dark:text-slate-950 dark:enabled:hover:bg-sky-300';
export const control = 'min-h-10 min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-950 placeholder:text-slate-500 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-50 dark:placeholder:text-slate-400' + focus;
export const link = 'font-medium text-sky-800 underline-offset-4 hover:underline dark:text-sky-300';
