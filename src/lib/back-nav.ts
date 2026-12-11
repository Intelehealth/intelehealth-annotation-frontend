/**
 * In-app back from a visit page (11 Dec): return to the exact page the visit was opened from (queue tab +
 * filters, a dashboard drill, the Annotated tab, notes …) and its scroll position, like the browser back.
 * Pure helpers; the tracker component records, the visit page reads.
 */
export const ORIGIN_KEY = 'mm:origin';
export const PREV_KEY = 'mm:prev';
export const SCROLL_KEY = 'mm:scroll';
/** The last AI Dashboard URL (the drill banner's "Back to dashboard"). */
export const DASH_KEY = 'mm:dash';

/** A visit page: /workspaces/<id>/mismatch/<uuid> (not /notes). */
export const isVisitPath = (path: string) => /^\/workspaces\/[^/]+\/mismatch\/(?!notes(?:\/|$))[^/?#]+\/?$/.test(path);

/** Pages a visit can be opened from, for this workspace (queue, notes) or the AI Dashboard. */
export function isOriginFor(url: string, workspaceId: string): boolean {
  const path = url.split(/[?#]/)[0];
  return path === `/workspaces/${workspaceId}/mismatch` || path.startsWith(`/workspaces/${workspaceId}/mismatch/notes`) || path === '/ai-dashboard';
}

/** Where "back" goes: the remembered origin if it belongs to this workspace, else the queue view the link carried. */
export function backTarget(workspaceId: string, origin: string | null, viewQs: string | null): string {
  if (origin && isOriginFor(origin, workspaceId)) return origin;
  return `/workspaces/${workspaceId}/mismatch${viewQs ? `?${viewQs}` : ''}`;
}
