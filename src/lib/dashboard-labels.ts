/**
 * #40 Labels of the AI Dashboard numbers, shared by the tabs and the Excel export so the same
 * number always carries the same name on screen and in the sheet.
 */
import type { ChangeType } from '@/lib/api/mismatch';

export const LABEL = {
  dxGenerated: 'AI generated a Dx list',
  top5: 'In the AI top 5',
  top3: 'In the AI top 3',
  top1: "Doctor's Dx was the AI's #1",
  dxAdded: 'Doctor added own Dx',
  ttxGenerated: 'AI generated a TTx list',
  ttxKept: 'AI medicine kept as is',
  ttxChanged: 'AI medicine changed',
  ttxNotUsed: 'AI medications not used',
  ttxAdded: 'Doctor added a medicine',
  aiMedsPerCase: 'AI medicines per case',
  paedVsGeneral: 'Paediatric vs general',
  general: 'General',
  unchanged: 'Unchanged',
  changed: 'Changed',
  notUsed: 'Not used',
} as const;

export const CHANGE_LABEL: Record<ChangeType, string> = {
  dose: 'Dose', frequency: 'Frequency', duration: 'Duration', instructions: 'Instructions',
  not_in_prescription: 'Not found in prescription', no_visible_difference: 'No visible difference',
};

/** Annotator verdicts, short form (annotator table and its Excel block). */
export const VERDICT_SHORT: Record<string, string> = {
  ai_correct: 'AI right', doctor_correct: 'Doctor right', both_acceptable: 'Both OK', neither: 'Neither', insufficient: 'Too thin',
};

/** "Where it fails" rank bands (Overview). */
export const RANK_BAND = { r1: "AI's #1", r23: '#2–3', r45: '#4–5', out: 'Not in top 5', notAt1: 'Not at #1' } as const;
