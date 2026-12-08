import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Draws what is inside it only while it is near the screen, and holds its
 * height the rest of the time. For long pages whose parts are not all the
 * same size (a moodboard, a day on the timeline), where rows can't simply
 * be counted. `guess` is the height to hold before it has ever been drawn.
 */
export function Near({ className, guess, first, children }: { className?: string; guess: number; first?: boolean; children: () => React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(!!first);
  const height = useRef(guess);
  useEffect(() => {
    const el = ref.current!;
    const io = new IntersectionObserver(seen => setOn(seen[seen.length - 1].isIntersecting), { root: el.closest('.content'), rootMargin: '1400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useLayoutEffect(() => { if (on && ref.current) height.current = ref.current.offsetHeight; });
  return <div ref={ref} className={className} style={on ? undefined : { height: height.current }}>{on ? children() : null}</div>;
}

/** A long list in runs of `size`, each one a Near. */
export function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
