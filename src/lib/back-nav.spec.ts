import { describe, expect, it } from 'vitest';
import { backTarget, isOriginFor, isVisitPath } from './back-nav';

describe('back-nav', () => {
  it('knows visit pages', () => {
    expect(isVisitPath('/workspaces/w1/mismatch/abc-123')).toBe(true);
    expect(isVisitPath('/workspaces/w1/mismatch')).toBe(false);
    expect(isVisitPath('/workspaces/w1/mismatch/notes')).toBe(false);
  });
  it('returns to the remembered origin of this workspace', () => {
    expect(backTarget('w1', '/workspaces/w1/mismatch?tab=done&doctor=x', 'tab=todo')).toBe('/workspaces/w1/mismatch?tab=done&doctor=x');
    expect(backTarget('w1', '/ai-dashboard?program=NAS', null)).toBe('/ai-dashboard?program=NAS');
    expect(isOriginFor('/workspaces/w2/mismatch', 'w1')).toBe(false);
  });
  it('falls back to the queue view the link carried (direct link)', () => {
    expect(backTarget('w1', '/workspaces/w2/mismatch?tab=done', 'tab=done&dm=top5')).toBe('/workspaces/w1/mismatch?tab=done&dm=top5');
    expect(backTarget('w1', null, null)).toBe('/workspaces/w1/mismatch');
  });
});
