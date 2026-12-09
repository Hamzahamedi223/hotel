import { useEffect, useState } from 'react';
import type { ToastKind } from '../../components/Toast';

/**
 * Pages inside Entretien des chambres use hash routes (#insp/room/12), so the
 * phone's back button goes from a report back to its room, then to the list.
 */
const PREFIX = '#insp/';

const read = () => (location.hash.startsWith(PREFIX) ? location.hash.slice(PREFIX.length).split('/').filter(Boolean) : []);

export function useInspRoute(): string[] {
  const [parts, setParts] = useState(read);
  useEffect(() => {
    const on = () => setParts(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parts;
}

export const go = (path: string) => {
  location.hash = PREFIX + path.replace(/^\//, '');
};

/** Leaving the module: drop its hash without adding a history entry. */
export const clearInspRoute = () => {
  if (location.hash.startsWith(PREFIX)) history.replaceState(null, '', location.pathname + location.search);
};

export type Notify = (message: string, kind?: ToastKind) => void;
