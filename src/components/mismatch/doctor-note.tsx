'use client';

/** The doctor's note that can trigger a DDx re-run (visitNote.additionalComments): label + text, 2 lines, tap for more. */
import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export function DoctorNote({ text, className }: { text: string | null | undefined; className?: string }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !open) setLong(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);
  if (!text?.trim()) return null;
  return (
    <div className={cn('text-[13px] leading-snug', className)}>
      <span className="text-xs font-semibold text-muted-foreground">Doctor&apos;s note</span>
      <p ref={ref} title={text} className={cn('mt-0.5 break-words text-foreground', !open && 'line-clamp-2')}>{text}</p>
      {(long || open) && (
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
          className="mt-0.5 min-h-8 text-xs font-semibold text-[var(--chart-1)] hover:underline">
          {open ? 'less' : 'more'}
        </button>
      )}
    </div>
  );
}
