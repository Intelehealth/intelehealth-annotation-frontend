'use client';

import { ChevronRight, Flag } from 'lucide-react';
import { cn } from '@/lib/utils';

const fmt = (n: number) => n.toLocaleString();

/** D2 / D2b: the purple doctor-flag row; opens Annotation › Flagged by doctors for that kind. Hidden at 0. */
export function FlagRow({ kind, n, onOpen }: { kind: 'ddx' | 'ttx' | 'any'; n: number; onOpen?: () => void }) {
  if (!n) return null;
  const body = (
    <>
      <Flag className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 text-left">{kind === 'any' ? 'Doctor flagged the AI' : `Doctor flagged AI ${kind === 'ddx' ? 'diagnosis' : 'treatment'}`} <b className="ml-1 font-bold tabular-nums">{fmt(n)}</b></span>
      {onOpen && <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />}
    </>
  );
  const cls = 'flex min-h-11 w-full items-center gap-2.5 rounded-lg border border-[var(--flag-line)] bg-[var(--flag-bg)] px-4 text-sm font-semibold text-[var(--flag-ink)]';
  return onOpen
    ? <button type="button" onClick={onOpen} className={cn(cls, 'outline-none hover:brightness-[.98] focus-visible:ring-2 focus-visible:ring-[var(--flag-ink)]')}>{body}</button>
    : <div className={cls}>{body}</div>;
}
