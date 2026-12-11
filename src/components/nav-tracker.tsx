'use client';

/**
 * Remembers, per browser tab, the last page a visit can be opened from (its full URL) and the previous URL,
 * and the scroll position of each page when it is left (the app scrolls inside <main>). Used by the visit page's
 * in-app back (lib/back-nav.ts). Renders nothing.
 */
import { useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { DASH_KEY, isVisitPath, ORIGIN_KEY, PREV_KEY, SCROLL_KEY } from '@/lib/back-nav';

const store = {
  get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};
const main = () => document.querySelector('main');
const scrolls = (): Record<string, number> => { try { return JSON.parse(store.get(SCROLL_KEY) ?? '{}'); } catch { return {}; } };

export function NavTracker() {
  const path = usePathname();
  const qs = useSearchParams().toString();
  const url = qs ? `${path}?${qs}` : path;
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (last.current && last.current !== url) store.set(PREV_KEY, last.current);
    last.current = url;
    if (!isVisitPath(path) && (path.includes('/mismatch') || path === '/ai-dashboard')) store.set(ORIGIN_KEY, url);
    if (path === '/ai-dashboard') store.set(DASH_KEY, url);
    // Keep this page's scroll (throttled), and restore it once the page has grown tall enough.
    const el = main();
    if (!el) return;
    const want = scrolls()[url];
    let tries = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const restore = () => {
      if (!want || tries++ > 30) return;
      if (el.scrollHeight - el.clientHeight >= want) el.scrollTop = want;
      else timer = setTimeout(restore, 100);
    };
    if (!isVisitPath(path)) restore();
    // Save this page's scroll when the user leaves it by a link or button (the page swap itself resets the
    // scroll to 0, so a scroll listener would record 0).
    const save = () => { const all = scrolls(); all[url] = el.scrollTop; const keys = Object.keys(all); if (keys.length > 40) delete all[keys[0]]; store.set(SCROLL_KEY, JSON.stringify(all)); };
    const onLeave = (e: Event) => { if ((e.target as Element | null)?.closest?.('a[href], button')) save(); };
    document.addEventListener('click', onLeave, true);
    window.addEventListener('pagehide', save);
    return () => { document.removeEventListener('click', onLeave, true); window.removeEventListener('pagehide', save); clearTimeout(timer); };
  }, [url, path]);
  return null;
}
