import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function SlidingTabs<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly { id: T; label: ReactNode; title?: string }[];
  onChange: (value: T) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const list = track.current;
    const stamp = indicator.current;
    const selected = list?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!list || !stamp || !selected) return;
    const measure = () => {
      stamp.style.setProperty('--stamp-x', selected.offsetLeft + 'px');
      stamp.style.setProperty('--stamp-width', selected.offsetWidth + 'px');
      list.dataset.measured = '';
    };
    measure();
    const viewport = list.parentElement!;
    const left = selected.offsetLeft;
    const right = left + selected.offsetWidth;
    if (left < viewport.scrollLeft || right > viewport.scrollLeft + viewport.clientWidth) {
      viewport.scrollTo({
        left: left < viewport.scrollLeft ? left - 4 : right - viewport.clientWidth + 4,
        behavior: matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant',
      });
    }
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    for (const child of list.querySelectorAll('button')) observer.observe(child);
    return () => observer.disconnect();
  }, [value]);

  return <div className="sliding-viewport">
    <div className="sliding-track" ref={track} role="group" aria-label={label}>
      <span className="sliding-indicator" ref={indicator} aria-hidden="true" />
      {options.map(option => <button type="button" className="filter-option" key={option.id} aria-pressed={option.id === value}
        aria-label={option.title} title={option.title} onClick={() => onChange(option.id)}>{option.label}</button>)}
    </div>
  </div>;
}
