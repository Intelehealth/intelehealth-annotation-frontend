'use client';

/**
 * The straight-line SVG trend that the Overview used until v5 ("Is it improving?", "Treatment over time").
 * Moved unchanged; the Treatment tab keeps "Treatment over time" until the D2 trend replaces it.
 */
import { useCallback, useRef, useState } from 'react';
import { trendWeekly } from '@/lib/trend-grain';
import { LOW_N } from './diagnosis-v2';
import type { DashboardData } from '@/lib/api/mismatch';
import { tipLabel, trendTip } from '@/lib/chart-tooltip';
import { FloatingTip, useFloatingTip } from './chart-tip';

export type Period = { label: string; visits: number; scored: number; top1: number; top3: number; top5: number; ttx: number; kept: number; changed: number; gap: boolean;
  /** Run measures (scored visits with stored AI runs, since 6 Dec 2026). */
  runScored: number; runTop1: number; runTop5: number; run1Top1: number; run1Top5: number; multiRun: number; newDxRun: number; orderOnly: number };

const monday = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const short = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekday = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });

/**
 * Daily rows, or weekly sums for a long low-volume range (D5, P7: see trendWeekly). Outage = AI list on
 * under half the visits. Only days (or weeks) with visits are plotted: weekends and holidays are
 * skipped, not drawn as empty slots (user, 5 Nov); the weekday label shows the jump (Fri -> Mon).
 */
export function periods(byDay: DashboardData['ai']['byDay']): { rows: Period[]; weekly: boolean } {
  const days = byDay.filter((d) => d.visits > 0);
  const weekly = trendWeekly(days.map((d) => d.visits));
  const map = new Map<string, Period>();
  for (const d of days) {
    const k = weekly ? monday(d.name) : d.name;
    const g = map.get(k) ?? { label: k, visits: 0, scored: 0, top1: 0, top3: 0, top5: 0, ttx: 0, kept: 0, changed: 0, gap: false, runScored: 0, runTop1: 0, runTop5: 0, run1Top1: 0, run1Top5: 0, multiRun: 0, newDxRun: 0, orderOnly: 0 };
    g.visits += d.visits; g.scored += d.scored; g.top1 += d.top1; g.top3 += d.top3; g.top5 += d.top5;
    g.ttx += d.ttxGenerated; g.kept += d.casesUnchanged; g.changed += d.casesChanged;
    g.runScored += d.runScored ?? 0; g.runTop1 += d.runTop1 ?? 0; g.runTop5 += d.runTop5 ?? 0; g.run1Top1 += d.run1Top1 ?? 0; g.run1Top5 += d.run1Top5 ?? 0;
    g.multiRun += d.multiRun ?? 0; g.newDxRun += d.newDxRun ?? 0; g.orderOnly += d.orderOnly ?? 0;
    map.set(k, g);
  }
  const rows = [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
  for (const r of rows) r.gap = r.visits >= 10 && r.scored / r.visits < 0.5;
  return { rows, weekly };
}

/**
 * B1: the element's live width. A callback ref, so the ResizeObserver re-attaches whenever the
 * element is replaced (the old effect-based version observed only the first element: after a
 * "Too few points" render the new chart was never measured and stayed at a stale width).
 * Zero widths (detached / hidden) are ignored; 0 = not measured yet.
 */
export function useWidth<T extends HTMLElement>() {
  const [w, setW] = useState(0);
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el) return;
    const measure = (width: number) => { if (width > 0) setW(Math.round(width)); };
    measure(el.getBoundingClientRect().width);
    ro.current = new ResizeObserver(([e]) => measure(e.contentRect.width));
    ro.current.observe(el);
  }, []);
  return [ref, w] as const;
}

export const ownerSvg = (m: Element) => (m as SVGElement).ownerSVGElement;

/** Straight-line trend in SVG at the container width; n under each point; gaps where the AI list collapsed. */
export function Trend({ rows: allRows, weekly, lines, base, gapNote }: {
  rows: Period[]; weekly: boolean; lines: { key: keyof Period; label: string; color: string; dash?: boolean }[]; base: (p: Period) => number; gapNote: (p: Period) => string;
}) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const { shown, bind } = useFloatingTip();
  // No empty slots: a period with nothing in this chart's base is skipped, not drawn as a break (outages still break).
  const rows = allRows.filter((r) => r.gap || base(r) > 0);
  if (rows.length < 2) return <p className="py-8 text-center text-sm text-muted-foreground">Too few points</p>;
  const H = 252, L = 40, R = 16, T = 12, B = 58;
  const step = (Math.max(W, 1) - L - R) / rows.length;
  const x = (i: number) => L + (i + 0.5) * step;
  const y = (p: number) => T + (1 - p / 100) * (H - T - B);
  // B1: label every slot unless labels would really collide at the measured width (~46 px per label).
  const every = Math.max(1, Math.ceil(46 / step));
  // v2 A6: a period under LOW_N visits is a hollow dot off the line, so a tiny day never steers it; under 2
  // periods at LOW_N+, no line at all. Outages (no AI list) still break the line.
  const lineOk = rows.filter((r) => !r.gap && base(r) >= LOW_N).length >= 2;
  const onLine = (r: Period) => lineOk && !r.gap && base(r) >= LOW_N;
  const path = (key: keyof Period) => {
    let d = ''; let pen = false;
    rows.forEach((r, i) => {
      if (r.gap) { pen = false; return; }
      if (!onLine(r)) return;
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y((100 * (r[key] as number)) / base(r)).toFixed(1)}`; pen = true;
    });
    return d;
  };
  const activeI = shown ? Number(shown.target.getAttribute('data-i')) : -1;
  const tips = rows.map((r) => trendTip(weekly ? `wk of ${short(r.label)}` : `${weekday(r.label)} ${short(r.label)}`, r, lines, base(r), r.gap));
  return (
    <div ref={ref}>
      <div className="mb-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
        {lines.map((l) => <span key={l.label} className="inline-flex items-center gap-1.5"><i className="inline-block h-0.5 w-3.5" style={{ background: l.color, opacity: l.dash ? 0.7 : 1 }} />{l.label}</span>)}
        {rows.some((r) => !r.gap && !onLine(r)) && <span className="inline-flex items-center gap-1.5"><svg width="14" height="10" aria-hidden><circle cx="7" cy="5" r="3.5" fill="none" stroke="var(--muted-foreground)" strokeWidth="1.5" /></svg>under {LOW_N} visits</span>}
      </div>
      {W === 0 ? <div style={{ height: H }} aria-hidden /> : <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Trend of ${lines.map((l) => l.label).join(', ')}`} className="block">
        {[0, 25, 50, 75, 100].map((g) => (
          <g key={g}>
            <line x1={L} x2={W - R} y1={y(g)} y2={y(g)} stroke="var(--grid)" strokeDasharray={g ? '3 3' : undefined} />
            <text x={L - 8} y={y(g) + 4} textAnchor="end" fontSize={11} fill="var(--muted-foreground)">{g}%</text>
          </g>
        ))}
        {activeI >= 0 && <line x1={x(activeI)} x2={x(activeI)} y1={T} y2={H - B} stroke="var(--control)" />}
        {lines.map((l) => <path key={l.label} d={path(l.key)} fill="none" stroke={l.color} strokeWidth={2} strokeDasharray={l.dash ? '4 3' : undefined} opacity={l.dash ? 0.75 : 1} />)}
        {rows.map((r, i) => (
          <g key={r.label}>
            {r.gap ? (
              <>
                <text x={x(i)} y={y(55)} textAnchor="middle" fontSize={11} fill="var(--muted-foreground)">no AI list</text>
                <text x={x(i)} y={y(55) + 14} textAnchor="middle" fontSize={11} fill="var(--muted-foreground)">{gapNote(r)}</text>
              </>
            ) : base(r) ? lines.map((l) => {
              const v = (100 * (r[l.key] as number)) / base(r);
              return onLine(r)
                ? <circle key={l.label} cx={x(i)} cy={y(v)} r={i === activeI ? 4 : 2.5} fill={l.color} />
                : <circle key={l.label} cx={x(i)} cy={y(v)} r={4} fill="var(--surface)" stroke={l.color} strokeWidth={1.5} opacity={0.55} />;
            }) : null}
            {(rows.length - 1 - i) % every === 0 && (
              <>
                <text x={x(i)} y={H - B + 16} textAnchor="middle" fontSize={11} fill="var(--muted-foreground)">{weekly ? 'wk of' : weekday(r.label)}</text>
                <text x={x(i)} y={H - B + 30} textAnchor="middle" fontSize={11} fill="var(--muted-foreground)">{short(r.label)}</text>
                <text x={x(i)} y={H - B + 44} textAnchor="middle" fontSize={11} fill="var(--faint)">n {base(r)}</text>
              </>
            )}
          </g>
        ))}
        {/* Hit columns: hover, keyboard focus or tap shows the period's values; none where nothing is drawn. */}
        {rows.map((r, i) => {
          const t = tips[i];
          if (!t) return null;
          const top = Math.min(...lines.map((l) => y((100 * (r[l.key] as number)) / base(r))));
          return <rect key={r.label} data-i={i} x={L + i * step} y={T} width={step} height={H - T - B} fill="transparent" tabIndex={0} aria-label={tipLabel(t)} className="cursor-default outline-none"
            {...bind(t, ownerSvg, (m) => { const s = ownerSvg(m)!.getBoundingClientRect(); return { x: s.left + x(i), y: s.top + top }; })} />;
        })}
      </svg>}
      <FloatingTip shown={shown} />
    </div>
  );
}
