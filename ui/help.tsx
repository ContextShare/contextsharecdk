'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';

const opening = 'contextshare:open-help';

export type HelpTipProps = {
  name: string;
  trigger: ReactNode;
  children: ReactNode;
  className: string;
  panelClassName: string;
  mode?: { selected: boolean; choose: () => void };
  /** Use a portal to keep rich descriptions out of selectable source text. */
  portal?: (panel: ReactElement) => ReactNode;
};

export function HelpTip({ name, trigger, children, className, panelClassName, mode, portal }: HelpTipProps) {
  const id = useId();
  const anchor = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLElement | null>(null);
  const leave = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState<'preview' | 'pinned'>();
  const stay = useCallback(() => window.clearTimeout(leave.current), []);
  function show() {
    stay();
    setOpen(value => value ?? 'preview');
  }
  function away() {
    if (!open) return;
    stay();
    leave.current = window.setTimeout(() => {
      if (document.activeElement !== anchor.current) setOpen(value => value === 'preview' ? undefined : value);
    }, 150);
  }
  const visible = !!open;
  useEffect(() => {
    const button = anchor.current, panel = tip.current;
    if (!visible || !button || !panel) return;
    document.dispatchEvent(new Event(opening));
    // In a dialog or table, stay in the same DOM subtree but escape clipping.
    if (!portal && typeof panel.showPopover === 'function' && !panel.matches(':popover-open')) {
      panel.popover = 'manual';
      panel.showPopover();
    }
    const region = button.closest('pre, [role="region"]');
    const close = () => setOpen(undefined);
    const place = () => {
      const box = button.getBoundingClientRect();
      const bounds = region?.getBoundingClientRect();
      const width = document.documentElement.clientWidth, height = window.innerHeight;
      if (!box.width || !box.height || box.bottom <= 0 || box.right <= 0 || box.top >= height || box.left >= width ||
          (bounds && (box.bottom <= bounds.top || box.top >= bounds.bottom))) return close();
      const below = height - box.bottom - 12, above = box.top - 12;
      panel.style.maxHeight = Math.max(64, above, below) + 'px';
      const left = portal ? box.left : box.left + (box.width - panel.offsetWidth) / 2;
      const top = below >= panel.offsetHeight || below >= above ? box.bottom + 4 : box.top - panel.offsetHeight - 4;
      panel.style.left = Math.max(8, Math.min(left, width - panel.offsetWidth - 8)) + 'px';
      panel.style.top = Math.max(8, Math.min(top, height - panel.offsetHeight - 8)) + 'px';
      panel.style.visibility = 'visible';
    };
    const outside = (event: Event) => {
      if (event.target instanceof Node && !button.contains(event.target) && !panel.contains(event.target)) close();
    };
    const listeners = new AbortController();
    const capture = {capture: true, signal: listeners.signal};
    place();
    document.addEventListener(opening, close, capture);
    document.addEventListener('pointerdown', outside, capture);
    document.addEventListener('focusin', outside, capture);
    window.addEventListener('resize', place, capture);
    window.addEventListener('scroll', place, capture);
    // Dismiss help before a parent dialog or task tree handles Escape.
    window.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }, capture);
    return () => { stay(); listeners.abort(); };
  }, [visible, children, portal, stay]);

  const Panel = portal ? 'div' : 'span';
  const panel = visible && <Panel ref={(node: HTMLElement | null) => { tip.current = node; }} id={id} role="tooltip"
    className={'invisible fixed inset-auto m-0 overflow-y-auto overscroll-contain whitespace-normal [overflow-wrap:anywhere] ' + panelClassName}
    onPointerEnter={stay} onPointerLeave={away}>{children}</Panel>;
  return <>
    <button type="button" ref={anchor} className={className} aria-label={name}
      aria-describedby={visible ? id : undefined} aria-expanded={mode ? undefined : visible} aria-pressed={mode?.selected}
      onPointerEnter={event => { if (event.pointerType === 'mouse') show(); }}
      onPointerLeave={away} onFocus={show} onBlur={away}
      onKeyDown={event => {
        const panel = tip.current;
        if (!panel || !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(event.key) ||
            panel.scrollHeight <= panel.clientHeight) return;
        event.preventDefault();
        const amount = event.key.startsWith('Page') ? panel.clientHeight * 0.8 : 50;
        panel.scrollBy(0, event.key.endsWith('Up') ? -amount : amount);
      }}
      onClick={() => {
        stay();
        if (mode) {
          setOpen(undefined);
          mode.choose();
        } else {
          // Touch may already have opened a focus preview before the first click.
          setOpen(value => value === 'pinned' ? undefined : 'pinned');
        }
      }}>{trigger}</button>
    {panel && (portal ? portal(panel) : panel)}
  </>;
}
