import { jsonApi } from '@/lib/api';
import type { AiRun, PickedDx } from '@/lib/ai-runs';

// Mirrors backend src/mismatch. NAS and TURN each have a workspace whose
// visits are synced from OpenMRS (ES GraphQL) in the background; a visit is a
// mismatch when the doctor picked none of the AI's top 5 diagnoses (ddx) or
// changed / skipped / added to the AI's medicines (ttx).

export type MismatchSource = 'NAS' | 'TURN';
/** TURN is the API's key; the programme is Arogya Path (PAT). */
export const SOURCE_LABEL: Record<MismatchSource, string> = { NAS: 'NAS', TURN: 'Arogya Path (PAT)' };
export type MismatchType = 'none' | 'ddx' | 'ttx' | 'both';
export type ReviewStatus = 'pending' | 'in_progress' | 'done';

export interface SyncState {
  source: MismatchSource;
  configured: boolean;
  running: boolean;
  status?: 'idle' | 'running' | 'error';
  backfilled?: boolean;
  coveredUntil?: string;
  lastSuccessAt?: string;
  lastRun?: {
    trigger: string; startedAt: string; finishedAt?: string; window: string;
    fetched: number; total: number; inserted: number; updated: number; unchanged?: number; error?: string;
  };
}

/** ACL1: what this user may do in a mismatch workspace (the server enforces it; the UI only hides controls). */
export interface MismatchAccess { role: 'admin' | 'ws_admin' | 'reviewer' | 'annotator'; canAnnotate: boolean; canExport: boolean; canSync: boolean; canManage: boolean }

export interface MismatchWorkspace {
  _id: string; name: string; description?: string; icon?: string; source: MismatchSource;
  members: number; total: number; mismatches: number; pending: number; sync: SyncState; access?: MismatchAccess;
}

export interface Highlight {
  kind: 'ddx' | 'ttx';
  type: 'not_in_top5' | 'doctor_added' | 'modified' | 'ignored' | 'added' | 'doctor_flag';
  text: string;
  detail?: string;
}

export interface QueueItem {
  uuid: string; visitId?: number; visitPseudoId: string | null; doctor: string | null; encounterAt?: string; gender?: string; age?: number; /** #42 when the API sends it */ ageMonths?: number | null; specialty?: string;
  complaint?: string; referral?: { specialist: string; urgent: boolean } | null; followUpInDays?: number | null; mismatchType: MismatchType; aiTop1: string | null; bestRank: number | null;
  pickedBy: 'clicked' | 'name' | null; followUpOnly: boolean;
  /** false = the doctor has not written or clicked a diagnosis yet (shown only with the No doctor response toggle). */
  doctorResponded?: boolean;
  /** AI suggestions whose rank was lost to the gateway merge. */
  rankLost?: number;
  /** Picks from run 2+, with where that name sat in run 1. */
  laterPicks?: { diagnosis: string; pickedRun: number; pickedRank: number | null; run1Rank: number | null; status: 'same_rank' | 'moved' | 'new' }[];
  doctorDx: string[]; highlights: Highlight[];
  ttx: { exact: number; modified: number; ignored: number; added: number } | null;
  review: {
    status: ReviewStatus; claimedBy: string | null; annotatedBy: string | null; annotatedAt?: string;
    ddxVerdict?: string; ttxVerdict?: string; followUp: boolean;
    discussed?: { at: string; by: string } | null;
    /** #27 How many people the viewer may see have finished it (annotatedBy lists them). */
    annotators?: number;
  };
}

export type QueueTab = 'todo' | 'done' | 'all';

export interface QueueQuery {
  tab?: QueueTab; mismatch?: string; ddx?: string; ttx?: string; status?: string;
  from?: string; to?: string; specialty?: string; gender?: string; age?: string;
  dx?: string; med?: string; reviewer?: string; verdict?: string; followUp?: string; discussed?: string; images?: string;
  /** Q1: paediatric (age <= 17) | general. */
  population?: string;
  /** 1 = show follow-up visits / visits without a doctor response (both hidden by default). */
  fu?: string; nr?: string;
  flag?: string; model?: string; doctor?: string;
  /** #21: 'all' = every date; without from / to / range the server shows the last 45 days. */
  range?: string;
  q?: string; sort?: string; page?: number; limit?: number;
  /** #20/#29 drill-down from an AI Dashboard number (src/lib/drill.ts DRILL_KEYS). */
  dm?: string; dk?: string; ddoc?: string; dday?: string; dsp?: string; dfx?: string; dt1?: string; dpop?: string;
  dfrom?: string; dto?: string; dpopn?: string; dfu?: string; dmatch?: string; dl?: string; du?: string;
}

export interface QueueWindow { from: string | null; to: string | null; recent: boolean; days: number; recentFrom: string; /** #54 latest IST date before today with visits */ lastWorkingDay?: string | null }
export interface QueuePage {
  total: number; page: number; limit: number; counts: Record<QueueTab, number>; populationCounts?: Record<'all' | 'paediatric' | 'general', number>;
  /** Visits flagged by the clinical-team checkbox in this tab, every other filter applied. */
  redFlagCount?: number;
  /** Follow-up visits / visits without a doctor response in this tab, every other filter applied. */
  followUpCount?: number; noResponseCount?: number;
  /** #21: the dates the server used for this view. */
  window?: QueueWindow;
  /** #20/#29 an open drill: how many units (visits, medicines, suggestions) its visits hold. */
  drill?: { units: number; visits: number } | null;
  items: QueueItem[];
}
/** #21 archive picker: one month of a workspace. */
export interface ArchiveMonth { month: string; year: number; from: string; to: string; archived: boolean; total: number; toAnnotate: number; annotated: number; redFlag: number }
export interface ArchivePage { recentFrom: string; days: number; months: ArchiveMonth[] }
/** #23 notes page */
export interface MismatchNote { _id: string; author: string; authorName: string; day: string; text: string; createdAt: string; updatedAt: string; mine: boolean; edited: boolean; cite: string }
export type ReportCategory = 'ai_wrong' | 'doctor_wrong' | 'safety' | 'note_unclear' | 'process' | 'other';
export interface ReportLine { text: string; category?: ReportCategory; visitIds: string[] }
export interface ReviewReport {
  _id: string; window: 'day' | '7d' | '30d'; from: string; to: string; status: 'running' | 'ok' | 'insufficient' | 'error';
  model?: string; promptVersion?: string; trigger?: string; error?: string; fallback?: boolean; updatedAt: string;
  counts?: { reviews: number; visits: number; withText: number; flagged: number; final: number; drafts: number; notes?: number; byPerson: { name: string; reviews: number }[]; verdicts: Record<string, number> };
  lines: ReportLine[]; droppedCount: number;
  feedback: { line: number; by: string; at: string; wrong: boolean }[];
}
/** #23 one person's reports; admins also get the people they can switch to. */
export interface ReportsPage {
  configured: boolean; model: string | null; canSeeAll: boolean; me: string;
  person: { id: string; name: string }; people: { id: string; name: string }[];
  reports: ReviewReport[]; uuidOf: Record<string, string>;
}
export type QueueCounts = Record<'mismatch' | 'ddx' | 'ttx' | 'doctor', Record<string, number>>;
export interface Facets { specialties: string[]; models: string[]; doctors: string[]; rejectReasons: string[]; reviewers: { _id: string; name: string }[] }

export interface AiDiagnosis { diagnosis: string; rank: string | null; likelihood?: string | null; aiAssisted?: string | null; rationale?: unknown; run?: number | null; pickedRank?: string | null; pickedRun?: number | null }
export interface AiMedication {
  medication: string; confidence?: string | null; dosage?: string | null; frequency?: string | null;
  duration?: string | null; durationUnits?: string | null; instructions?: string | null; aiAssisted?: string | null; rationale?: unknown;
}

/** rank = place in the latest AI list (null: a pick the latest run no longer lists); pickedRank / pickedRun = where the doctor picked it (top-k). */
export interface RankedDx { diagnosis: string; rank: number | null; likelihood?: string | null; picked: 'clicked' | 'name' | null; run?: number | null; pickedRank?: number | null; pickedRun?: number | null }

export interface VisitAnalysis {
  ddxAvailable: boolean; ddxRanked: RankedDx[]; ddxPickedBy: 'clicked' | 'name' | null; followUpOnly: boolean;
  doctorResponded?: boolean;
  /** AI suggestions whose rank was lost to the gateway merge (stored order, never scored). */
  ddxUnranked?: { diagnosis: string; likelihood: string | null }[];
  ddxRejectReason: string | null; ttxRejectReason: string | null; ddxSelectedRanks: number[]; ddxBestRank: number | null; top1: boolean; top3: boolean; top5: boolean;
  ddxMismatch: boolean; doctorAddedDx: string[];
  /** D3: an unpicked AI suggestion equivalent to the doctor's own Dx (separate from strict top-k). */
  equivalentNotPicked?: EquivalentNotPicked | null;
  ttxAvailable: boolean; ttxExact: number; ttxModified: number; ttxIgnored: number; ttxAdded: number;
  ttxUsed: boolean; ttxFullyAccepted: boolean; ttxMismatch: boolean; mismatchType: MismatchType; highlights: Highlight[];
  /** V8: effective letter per ttx.medications index; ttxUnflagged = app "Y" whose prescription clearly differs. */
  ttxStatus?: string[]; ttxUnflagged?: { index: number; medication: string; changes: string[] }[];
  doctorDiagnoses: { code: string; name: string; role: string; status: string }[];
  doctorMedications: { name: string; dose: string; duration: string; unit: string; instructions: string; frequency: string }[];
}

export type EquivalenceRule = 'code' | 'normalised' | 'qualifier' | 'synonym';
export interface EquivalentNotPicked { aiName: string; aiRank: number; doctorName: string; rule: EquivalenceRule }
export const RULE_LABEL: Record<EquivalenceRule, string> = {
  code: 'Same code', normalised: 'Same name (case / punctuation)', qualifier: 'Qualifier only (acute, left …)', synonym: 'Synonym / abbreviation',
};
/** D3: why the doctor did not pick the AI's equivalent suggestion (final list, 7 options). */
export const EQUIV_REASONS: { value: string; label: string }[] = [
  { value: 'more_specific', label: 'Wanted a more specific term' },
  { value: 'not_noticed', label: "Didn't notice it in the list" },
  { value: 'terminology', label: 'Coding / terminology preference' },
  { value: 'workflow', label: 'App or workflow friction' },
  { value: 'disagreed', label: 'Disagreed with the AI despite the similar name' },
  { value: 'not_same_condition', label: 'Not the same condition (matching rule is wrong)' },
  { value: 'other', label: 'Other' },
];
export const EQUIV_REASON_LABEL: Record<string, string> = Object.fromEntries(EQUIV_REASONS.map((r) => [r.value, r.label]));

export interface Review {
  status: ReviewStatus;
  claimedBy?: { _id: string; name: string } | null; claimedAt?: string;
  ddxVerdict?: string; ddxReason?: string; correctDiagnosis?: string;
  ttxVerdict?: string; ttxReason?: string; correctTreatment?: string;
  comment?: string; followUp?: boolean;
  equivReason?: string; equivReasonText?: string;
  annotatedBy?: { _id: string; name: string } | null; annotatedAt?: string;
  /** "Discussed with clinical team" (bulk, from the Annotated tab). */
  discussed?: { at: string; by: { _id: string; name: string } | null } | null;
  history?: ReviewHistoryEntry[];
}

/** One save of a review; newest first. */
export interface ReviewHistoryEntry {
  by: { _id: string; name: string } | null; at: string; action: 'annotated' | 'edited' | 'draft' | 'discussed' | 'undiscussed';
  ddxVerdict?: string; ddxReason?: string; correctDiagnosis?: string;
  ttxVerdict?: string; ttxReason?: string; correctTreatment?: string; comment?: string; followUp?: boolean;
  equivReason?: string; equivReasonText?: string;
}

export type PlanType = 'medicine' | 'test' | 'advice' | 'referral' | 'followup';
export type PlanOutcome = 'exact' | 'changed' | 'not_used' | 'added' | 'ai_not_available';
export interface PlanItem {
  type: PlanType; name: string; ai: string | null; doctor: string | null; outcome: PlanOutcome; changes?: string[];
  referral?: { specialist: string; facility: string; urgency: string; reason: string };
  followUp?: { date: string; time: string; remark: string; inDays: number | null };
}
export const PLAN_TYPE_LABEL: Record<PlanType, string> = { medicine: 'Medicines', test: 'Tests', advice: 'Advice', referral: 'Referral', followup: 'Follow-up' };
export interface PlanTypeStats {
  type: PlanType; aiAvailable: boolean; visits: number; generated: number; aiItems: number;
  casesUnchanged: number; casesChanged: number; casesNotPicked: number; casesAdded: number; doctorEntered: number;
  byItem: { name: string; suggested: number; unchanged: number; changed: number; notPicked: number; added: number }[];
  byDoctor: { doctor: string; generated: number; casesUnchanged: number; casesChanged: number; casesNotPicked: number; casesAdded: number; doctorEntered: number }[];
}

/** #27 Someone else's annotation of the visit (only those the viewer may see). */
export type OtherReview = Review & { by: { _id: string; name: string } | null; savedAt?: string; doneAt?: string };

export interface VisitDetail {
  uuid: string; visitId?: number; visitPseudoId?: string; source: MismatchSource; encounterAt?: string;
  demographics?: { patientId?: number; patientPseudoId?: string; gender?: string; age?: number; /** #42 total months, when the API sends it */ ageMonths?: number | null; visitStartedDate?: string | null };
  /** IST wall-clock strings from OpenMRS: doctor opened the visit note / shared the prescription. */
  doctorTimestamps?: { doctorStartedVisitNoteAt?: string | null; prescriptionSharedAt?: string | null } | null;
  providers?: { creatorPseudoId?: string | null; doctorPseudoIds?: string[] | null } | null;
  attributes?: { specialty?: string; doctorPatientInteraction?: string };
  vitals?: Record<string, number | string | null>;
  visitNote?: Record<string, string | null>;
  images: string[];
  /** runs: every AI run (null on visits before 6 Dec 2026, [] when the AI did not run); picked: the doctor's saved list. */
  ddx?: { diagnoses: AiDiagnosis[]; runs?: AiRun[] | null; picked?: PickedDx[] | null; conclusion?: string | null; furtherQuestions?: string[]; reason?: string | null; aiSurface?: string | null; details?: unknown } | null;
  ttx?: { medications: AiMedication[]; planRationale?: string | null; reason?: string | null; aiSurface?: string | null } | null;
  langfuse?: { model?: string; engine?: string; latency?: number; totalTokens?: number | null; success?: unknown; name?: string } | null;
  notes: { chiefComplaint: string; physicalExamination: string; patientMedicalHistory: string; familyHistory: string };
  /** Marathi text of the same fields (empty string when the note has none). */
  /** Note fields cut off in the stored record, per language. */
  /** L1: per note field, whether its English text was cut off upstream. */
  notesCut?: Record<string, boolean>;
  /** The doctor's note that can trigger a DDx re-run (visitNote.additionalComments). */
  doctorNote?: string | null;
  /** Treatment plan as one item model (backend treatment-plan.ts). */
  plan?: PlanItem[];
  analysis: VisitAnalysis;
  mismatchType: MismatchType;
  /** #27 MY own annotation (the form). */
  review: Review;
  /** #27 Other people's annotations this viewer may see, read-only. */
  reviews?: OtherReview[];
  /** ACL1: this user's rights here (a reviewer gets canAnnotate false: view-only). */
  access?: MismatchAccess;
}

export type ReviewInput = Pick<Review, 'ddxVerdict' | 'ddxReason' | 'correctDiagnosis' | 'ttxVerdict' | 'ttxReason' | 'correctTreatment' | 'comment' | 'followUp' | 'equivReason' | 'equivReasonText'>;

/** #14 Flagged by doctors: issues a doctor raised in the EMR (backend doctor-flags.ts). TTx flags carry no note yet. */
export interface DoctorFlagStats {
  visits: number; flags: number; ddx: number; ttx: number; withText: number;
  byReason: { kind: 'ddx' | 'ttx'; reason: string; count: number }[];
  byReasonAll?: { reason: string; count: number }[];
  bySurface: { kind: 'ddx' | 'ttx'; surface: string; count: number }[];
  byDay: { date: string; ddx: number; ttx: number; visits: number }[];
  byDoctor: { doctor: string; ddx: number; ttx: number; visits: number }[];
  list: { uuid: string; visitId: number | string | null; date: string | null; doctor: string; kind: 'ddx' | 'ttx'; reason: string; surface: string | null; text: string | null }[];
}
export interface DashboardData {
  doctorFlags?: DoctorFlagStats;
  source: MismatchSource; from: string | null; to: string | null;
  /** #18: false = a signed-in dashboard viewer outside the workspace (no annotator names, no workspace links). */
  member?: boolean;
  summary: {
    visits: number; ddxVisits: number; top1: number; top3: number; top5: number; ddxMismatch: number; doctorAddedDx: number;
    pickedByName: number; followUpExcluded: number; noAiDdx: number;
    ttxVisits: number; ttxUsed: number; ttxFullyAccepted: number; ttxMismatch: number;
    meds: { exact: number; modified: number; ignored: number; added: number };
    mismatch: Record<MismatchType, number>;
    /** Mismatches in the workspace queue (follow-up-only visits are not in it); discussed = annotated + discussed with clinical team. */
    review: Record<ReviewStatus, number> & { discussed?: number; redFlag?: number };
    /** Annotation v5: mismatch type over the workspace queue (same base as review). */
    queueMismatch?: { ddx: number; ttx: number; both: number };
    rankHist: number[];
  };
  trend: { date: string; visits: number; ddxVisits: number; top1: number; top5: number; ttxVisits: number; ttxUsed: number; mismatches: number }[];
  top: Record<'missedDx' | 'aiTop1WhenMissed' | 'modifiedMeds' | 'ignoredMeds' | 'addedMeds', { name: string; count: number }[]>;
  rejections: { name: string; count: number }[];
  models: { model: string; visits: number; ddxVisits: number; top1: number; top5: number; ttxVisits: number; ttxUsed: number; avgLatency: number | null }[];
  doctors: DoctorStat[];
  ai: AiMetrics;
  /** Consultation turnaround, every visit in range (follow-ups included). */
  tat: TatMetrics;
  /** Treatment plan per type (aiAvailable=false: the AI does not suggest that type yet). */
  plan?: PlanTypeStats[];
  mrr: number;
  aiTop1Agreement: GroupStat[];
  specialties: (GroupStat & { ttxVisits: number; ttxUsed: number })[];
  /** Every AI suggestion (ranks 1-5) by its confidence label: how often the doctor picked it. */
  confidence: { name: string; suggestions: number; picked: number; asTop1: number; top1Picked: number; avgRank: number | null }[];
  mismatchPairs: { missed: { name: string; count: number }[]; rankedLower: { name: string; count: number }[] };
  medicines: { name: string; suggested: number; exact: number; modified: number; ignored: number; acceptance: number }[];
  addedForDiagnosis: { name: string; count: number }[];
  progress: {
    total: number;
    openInRange: number;
    reviewers: { id?: string; name: string; annotated: number; drafts?: number; ddx: number; ttx: number; followUp: number; discussed?: number; verdicts: Record<string, number>; lastActive: string | null }[];
    daily: ({ date: string } & Record<string, number | string>)[];
  };
}

/** Chief-of-AI metric set (backend src/mismatch/ai-metrics.ts). */
export interface AiHeadline {
  visits: number;
  dxGenerated: number; dxScored: number; dxPicked: number; top1: number; top3: number; top5: number; dxAddedNonAi: number; followUpOnly: number;
  ttxGenerated: number; aiMedicines: number;
  casesUnchanged: number; casesChanged: number; casesNotPicked: number; casesAdded: number; casesFullyAccepted: number;
  investigations: number; advice: number; referral: number; followUp: number;
  /** D3, separate from the strict picks. */
  dxEquivalentNotPicked: number;
  /** #17 case patterns (backend src/mismatch/case-patterns.ts). */
  patterns?: CasePatterns;
  runs?: RunCounts;
}
export const PATTERN_KEYS = [
  'dxScored', 'dxOnlyAi', 'dxAiPlusOwn', 'dxOnlyOwn', 'dxNone',
  'dxMulti', 'dxMultiAi', 'dxMultiMixed', 'dxMultiNoAi',
  'dxTotal', 'dxAiSelected', 'dxOwnAdded',
  'ttxCases', 'ttxOnlyAi', 'ttxMixed', 'ttxNoAiSelected',
  'ttxAiSuggested', 'ttxAiSelected', 'ttxOwnAdded', 'ttxPrescribed',
] as const;
export type PatternKey = (typeof PATTERN_KEYS)[number];
export type CasePatterns = Record<PatternKey, number>;
/** #18: AI Dashboard programme switcher entry (every signed-in user). */
export interface DashboardProgramme { _id: string; name: string; icon?: string; source: MismatchSource; member: boolean }
/**
 * Run measures (backend ai-metrics RUN_KEYS), over scored visits with stored AI runs (since 6 Dec 2026): runTop* = top-k at the
 * place the doctor saw (pickedRank) on that base; run1Top* = a picked diagnosis was in run 1's top k; multiRun = 2+ runs;
 * listChanged = names or order changed between runs, split into newDxRun (a new diagnosis entered a later run) and orderOnly.
 * Optional: older backends do not send them.
 */
export interface RunCounts { runScored: number; runTop1: number; runTop3: number; runTop5: number; run1Top1: number; run1Top3: number; run1Top5: number; multiRun: number; listChanged: number; newDxRun?: number; orderOnly?: number; pickedLater?: number }
export interface DxAgg extends Partial<RunCounts> { name: string; visits: number; scored: number; picked: number; top1: number; top3: number; top5: number; addedNonAi: number; equivalent: number }
export type ChangeType = 'dose' | 'frequency' | 'duration' | 'instructions' | 'not_in_prescription' | 'no_visible_difference';
export interface AiMetrics {
  headline: { all: AiHeadline; paediatric: AiHeadline; adult: AiHeadline; paediatricMaxAge: number; includeFollowUps: boolean };
  rationaleClicks: number | null;
  /** Follow-up visits left out of every AI metric (nothing in the note for the AI to work from). */
  followUpVisitsExcluded: number;
  /** Visits in the range the doctor has not written or clicked a diagnosis for: left out of every number. */
  noResponseExcluded?: number;
  /** Every follow-up visit in the range, in both modes. */
  followUpVisits?: number;
  /** #36 all four treatment outcomes share ttxGenerated as their base. */
  byDoctor: (DxAgg & { ttxGenerated: number; casesUnchanged: number; casesChanged: number; casesNotPicked?: number; casesAdded?: number })[];
  /** Tests v5: investigations / advice / referral / followUp = visits with each order (same flags as the headline). */
  byDay: (DxAgg & { ttxGenerated: number; casesUnchanged: number; casesChanged: number; casesNotPicked: number; casesAdded: number; investigations?: number; advice?: number; referral?: number; followUp?: number } & Partial<CasePatterns>)[];
  byDoctorDay: (DxAgg & { doctor: string; date: string })[];
  byDx: DxAgg[];
  medicines: { name: string; suggested: number; unchanged: number; changed: number; notPicked: number; paediatric: number; changes: Record<ChangeType, number> }[];
  changeTypes: Record<ChangeType, number>;
  addedMedicines: { name: string; count: number; paediatric: number; dose: string | null; frequency: string | null; duration: string | null }[];
  /** #29 the doctor's own diagnoses (not from the AI list), most common first. */
  addedDiagnoses?: { name: string; count: number }[];
  /** Run change per AI diagnosis, over scored visits with 2+ runs (visits where it entered / dropped / moved). */
  runDx?: { name: string; entered: number; dropped: number; moved: number }[];
  orders: Record<'investigations' | 'advice' | 'referrals', { name: string; count: number }[]>;
  /** D3 pairs table (overruled = annotators answered "Not the same condition"), per-rule totals and reason counts. */
  equivalent: {
    pairs: { aiName: string; doctorName: string; rule: EquivalenceRule; count: number; avgRank: number; reviewed: number; overruled: number }[];
    byRule: { rule: EquivalenceRule; count: number; reviewed: number; overruled: number }[];
    reasons: { name: string; count: number }[];
  };
}

/** Minutes. wait = visit start -> doctor opened the note; consult = note -> prescription shared; total = visit start -> shared. */
export interface TatRow {
  name: string; visits: number; shared: number;
  waitMedian: number | null; waitP90: number | null; consultMedian: number | null; consultP90: number | null;
  totalMedian: number | null; totalP90: number | null; sharedWithin1h: number; over24h: number;
}
export interface TatMetrics {
  all: TatRow; paediatric: TatRow; adult: TatRow;
  byDoctor: TatRow[]; byDay: TatRow[]; byMonth: TatRow[];
  /** D11: new vs follow-up visits (follow-up = the doctor's only Dx is "Follow-up visit"). */
  byKind?: TatRow[]; byDoctorKind?: (TatRow & { doctor: string; kind: 'new' | 'follow_up' })[]; byDoctorMonth: (TatRow & { doctor: string; month: string })[];
}

/** Per consulting doctor (pseudo id from OpenMRS). */
export interface DoctorStat {
  doctor: string; visits: number; ddxVisits: number; top1: number; top5: number; ddxMismatch: number;
  ttxVisits: number; ttxUsed: number; ttxFullyAccepted: number; mismatches: number; annotated: number;
  ddxDoctorRight: number; ddxAiRight: number; ttxDoctorRight: number; ttxAiRight: number;
}

/** Doctors are shown by the pseudo id OpenMRS sends, never by name. */
export const doctorLabel = (id?: string | null) => (id && id !== 'Unknown' ? `Dr #${id}` : 'Unknown doctor');

export interface GroupStat { name: string; visits: number; top1: number; top5: number; mrr: number }

const base = '/mismatch/workspaces';

/**
 * A queue view (tab + filters + sort) as a query string, carried on visit links
 * as ?view= so "Save & next" walks the same list the doctor opened (ticket V3).
 */
export const viewString = (q: QueueQuery & { tab?: QueueTab }) =>
  new URLSearchParams(
    Object.entries(q).filter(([k, v]) => k !== 'page' && k !== 'limit' && v !== undefined && v !== '').map(([k, v]) => [k, String(v)]),
  ).toString();
export const parseView = (s?: string | null): QueueQuery & { tab?: QueueTab } =>
  Object.fromEntries(new URLSearchParams(s ?? '').entries()) as QueueQuery & { tab?: QueueTab };
const clean = (q: object) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== ''));

export const mismatchAPI = {
  list: () => jsonApi.get<MismatchWorkspace[]>(base).then((r) => r.data),
  /** #18: every programme for the AI Dashboard, open to every signed-in user. */
  dashboardProgrammes: () => jsonApi.get<DashboardProgramme[]>('/mismatch/dashboard-programmes').then((r) => r.data),
  overview: (id: string) =>
    jsonApi.get<{ workspace: { _id: string; name: string; description?: string; icon?: string }; source: MismatchSource; sync: SyncState; access?: MismatchAccess }>(`${base}/${id}`).then((r) => r.data),
  sync: (id: string, force = false) => jsonApi.post<SyncState>(`${base}/${id}/sync${force ? '?force=1' : ''}`).then((r) => r.data),
  syncState: (id: string) => jsonApi.get<SyncState>(`${base}/${id}/sync`).then((r) => r.data),
  queue: (id: string, q: QueueQuery) => jsonApi.get<QueuePage>(`${base}/${id}/queue`, { params: clean(q) }).then((r) => r.data),
  facets: (id: string) => jsonApi.get<Facets>(`${base}/${id}/facets`).then((r) => r.data),
  /** Filters v1: per-option counts for mismatch / ddx / ttx / doctor (each with every other filter applied). */
  queueCounts: (id: string, q: QueueQuery) => jsonApi.get<QueueCounts>(`${base}/${id}/queue/counts`, { params: clean(q) }).then((r) => r.data),
  archive: (id: string, opts: { fu?: string; nr?: string } = {}) =>
    jsonApi.get<ArchivePage>(`${base}/${id}/archive`, { params: { fu: opts.fu, nr: opts.nr } }).then((r) => r.data),
  notes: (id: string, person?: string) => jsonApi.get<MismatchNote[]>(`${base}/${id}/notes`, { params: person ? { person } : {} }).then((r) => r.data),
  addNote: (id: string, text: string, day?: string) => jsonApi.post<MismatchNote>(`${base}/${id}/notes`, { text, day }).then((r) => r.data),
  editNote: (id: string, noteId: string, text: string) => jsonApi.put<MismatchNote>(`${base}/${id}/notes/${noteId}`, { text }).then((r) => r.data),
  reports: (id: string, window: 'day' | '7d' | '30d', person?: string) => jsonApi.get<ReportsPage>(`${base}/${id}/reports`, { params: { window, ...(person ? { person } : {}) } }).then((r) => r.data),
  generateReport: (id: string, window: 'day' | '7d' | '30d', day?: string, person?: string) =>
    jsonApi.post<ReviewReport>(`${base}/${id}/reports/generate`, { window, day, person }, { timeout: 600_000 }).then((r) => r.data),
  reportFeedback: (id: string, reportId: string, line: number, wrong: boolean) =>
    jsonApi.post(`${base}/${id}/reports/${reportId}/feedback`, { line, wrong }).then((r) => r.data),
  dashboard: (id: string, from?: string, to?: string, population?: string, followUps?: 'include' | 'exclude', dxMatch?: 'clicked' | 'assisted') =>
    jsonApi.get<DashboardData>(`${base}/${id}/dashboard`, { params: clean({ from, to, population, followUps, dxMatch: dxMatch === 'assisted' ? 'assisted' : undefined }) }).then((r) => r.data),
  visit: (id: string, uuid: string) => jsonApi.get<VisitDetail>(`${base}/${id}/visits/${uuid}`).then((r) => r.data),
  /** Image `index` of a visit as a blob, proxied from OpenMRS by the backend. */
  image: (id: string, uuid: string, index: number) =>
    jsonApi.get<Blob>(`${base}/${id}/visits/${uuid}/images/${index}`, { responseType: 'blob' }).then((r) => r.data),
  /** Position of a visit in a queue view and the visit after it (fallbackIndex = its index before it left the view). */
  position: (id: string, uuid: string, view: QueueQuery & { tab?: QueueTab }, fallbackIndex?: number) =>
    jsonApi.get<{ index: number; total: number; next: string | null; nextSummary?: { encounterAt: string | null; complaint: string } | null }>(`${base}/${id}/queue/position`, { params: clean({ ...view, uuid, fallbackIndex }) }).then((r) => r.data),
  claim: (id: string, uuid: string) => jsonApi.post<{ claimed: boolean }>(`${base}/${id}/visits/${uuid}/claim`).then((r) => r.data),
  /** final = "Save & next" (mark done; the API rejects it without the required verdicts); otherwise a draft. */
  saveReview: (id: string, uuid: string, body: ReviewInput & { final?: boolean }) =>
    jsonApi.put<{ ok: boolean; status: ReviewStatus; missing: string[] }>(`${base}/${id}/visits/${uuid}/review`, body).then((r) => r.data),
  /** Bulk "Discussed with clinical team" on annotated visits (max DISCUSSED_MAX per call); unqualified visits are skipped. */
  markDiscussed: (id: string, uuids: string[], discussed: boolean) =>
    jsonApi.post<{ updated: number; skipped: number }>(`${base}/${id}/reviews/discussed`, { uuids, discussed }).then((r) => r.data),
};

export const DISCUSSED_MAX = 100;

export const MISMATCH_LABEL: Record<MismatchType, string> = {
  none: 'Match', ddx: 'Diagnosis', ttx: 'Treatment', both: 'Diagnosis + treatment',
};

export const DDX_VERDICTS = [
  { value: 'doctor_correct', label: 'Doctor is right, AI missed it' },
  { value: 'ai_correct', label: 'AI is right, doctor should have picked it' },
  { value: 'both_acceptable', label: 'Both acceptable / equivalent' },
  { value: 'neither', label: 'Neither is right' },
  { value: 'insufficient', label: 'Note too thin to judge' },
];
export const DDX_REASONS = [
  'AI missed the diagnosis', 'Same condition, different name (synonym)', 'More specific / less specific term',
  'History or exam incomplete in the note', 'Doctor coding or selection error', 'Other',
];
export const TTX_VERDICTS = [
  { value: 'doctor_correct', label: "Doctor's changes are right" },
  { value: 'ai_correct', label: 'AI plan was right' },
  { value: 'both_acceptable', label: 'Both acceptable' },
  { value: 'neither', label: 'Neither is right' },
];
export const TTX_REASONS = [
  'Dose adjusted (age / weight)', 'Frequency or duration changed', 'Formulary / stock availability',
  'AI medicine unnecessary', 'AI medicine unsafe or contraindicated', 'AI missed a needed medicine',
  'Doctor preference (equivalent drug)', 'Doctor referred instead', 'Follow-up or advice covers it', 'Other',
];

// Sidebar "AI Dashboard" link: since #18 every signed-in user may open the dashboard, so this only
// checks that a programme exists. One lookup per signed-in user per page load (the sidebar renders on every page).
const accessCache = new Map<string, Promise<boolean>>();
export const mismatchAccessFor = (userId: string): Promise<boolean> => {
  let p = accessCache.get(userId);
  if (!p) {
    p = mismatchAPI.dashboardProgrammes().then((w) => w.length > 0).catch(() => { accessCache.delete(userId); return false; });
    accessCache.set(userId, p);
  }
  return p;
};
