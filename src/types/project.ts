export type ProjectPhase = 'phase1' | 'phase2' | 'phase3';

export type NodeCategory =
  | 'center'
  | 'idea'
  | 'problem'
  | 'function'
  | 'domain'
  | 'lane'
  | 'target'
  | 'constraint'
  | 'unknown'
  | 'note'
  | 'alternative'
  | 'paper'
  | 'report'
  | 'patent'
  | 'standard'
  | 'calc'
  | 'verdict'
  | 'designos';

export type BasisStatus = 'user_provided' | 'sourced' | 'assumed' | 'unknown';

export type ProvenanceKind = 'user_provided' | 'sourced' | 'assumed' | 'unknown' | 'handbook';

export type RecordKind =
  | 'target'
  | 'constraint'
  | 'requirement'
  | 'specification'
  | 'measurement'
  | 'assumption'
  | 'claim'
  | 'calculation'
  | 'conclusion'
  | 'unknown';

export type FindingStatus =
  | 'proposed'
  | 'assumed'
  | 'sourced'
  | 'calculated'
  | 'measured'
  | 'verified'
  | 'rejected';

export type BrainCategory = 'core' | 'specialist' | 'quality';
export type ActivationTier = 'core_always' | 'specialist' | 'quality_gate';

export type BrainRoleId =
  | 'chief_engineer'
  | 'research_director'
  | 'engineering_analyst'
  | 'evidence_analyst'
  | 'documenter'
  | 'systems_challenger'
  | 'thermal_fluid'
  | 'structural_mechanics'
  | 'mechanical_design'
  | 'manufacturing'
  | 'materials_failure'
  | 'controls_safety'
  | 'chief_reviewer'
  | 'research_auditor'
  | 'calculation_auditor'
  | 'test_verification';

export interface CadMetadataSummary {
  fileName: string;
  format: string;
  schema?: string;
  sourceSystem?: string;
  description?: string;
  author?: string;
  units?: string;
  pointCount?: number;
  bboxSize?: [number, number, number];
  entityCounts?: Array<{ label: string; count: number }>;
  layers?: string[];
  note?: string;
}

export type LaneId = 'cad_design' | 'thermal_fluid_fea_cfd' | 'manufacturing';

export type WebLayoutMode = 'circular' | 'spectral' | 'random';

export type TeamRoleId =
  | 'lead'
  | 'researcher'
  | 'analyst'
  | 'designer'
  | 'manufacturing'
  | 'documenter';

export interface EngineeringLane {
  id: LaneId;
  label: string;
  shortLabel: string;
  description: string;
  active: boolean;
  reason: string;
}

export interface TeamRole {
  id: TeamRoleId;
  name: string;
  responsibility: string;
  activePhase: ProjectPhase;
  status: 'active' | 'queued';
  roleId?: BrainRoleId;
  category?: BrainCategory;
}

export interface ExternalBlock {
  id: string;
  name: string;
  phase: ProjectPhase;
  locked: true;
  note: string;
}

export interface MapNode {
  id: string;
  type: NodeCategory;
  title: string;
  summary: string;
  value?: string;
  unit?: string;
  basis: BasisStatus;
  laneId?: LaneId;
  phaseTag: ProjectPhase;
  x: number;
  y: number;
  editedByUser: boolean;
  sourceNote?: string;
  sourceUrl?: string;
  sourceId?: string;
  locked?: boolean;
}

export interface MapEdge {
  id: string;
  sourceId: string;
  targetId: string;
  label?: string;
}

export interface MapViewport {
  x: number;
  y: number;
  zoom: number;
  snapToGrid: boolean;
  layout?: WebLayoutMode;
}

export interface ChatQuestion {
  id: string;
  prompt: string;
  why: string;
  options?: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  speaker: string;
  text: string;
  createdAt: string;
  questions?: ChatQuestion[];
  teachingNote?: string;
  mapChangeSummary?: string[];
  protectedNotes?: string[];
  disproveChecks?: string[];
  simplestAlternative?: {
    name: string;
    summary: string;
    whyHardToBeat: string;
  };
  error?: boolean;
}

export interface ChecklistItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface Phase1Approval {
  phase1Approved: boolean;
  phase1ApprovedAt?: string;
  assumptionsAcknowledged: boolean;
  unknownsAcknowledged: boolean;
  checklistSnapshot?: ChecklistItem[];
}

export interface ProjectBrief {
  rawIdea: string;
  problem: string;
  primaryFunction: string;
  domain: string;
  simplestAlternative?: {
    name: string;
    summary: string;
    whyHardToBeat: string;
  };
  disproveChecks?: string[];
}

export interface ResearchSource {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  type:
    | 'paper'
    | 'report'
    | 'preprint'
    | 'standard'
    | 'product'
    | 'book'
    | 'course'
    | 'patent'
    | 'patent_search';
  provider: string;
  link: string;
  doi: string;
  pdfUrl: string;
  readDepth: 'full_text' | 'abstract' | 'snippet';
  method: string;
  keyResultWithConditions: string;
  limitation: string;
  whyItMatters: string;
  relatedDomain?: string;
  saved?: boolean;
  venue?: string;
  publicationType?: string;
  peerReviewEvidence?: 'unknown' | 'preprint_not_peer_reviewed' | 'venue_reported' | 'not_confirmed';
}

export interface SpecialistNote {
  lane: LaneId;
  role: 'analyst' | 'designer' | 'manufacturing';
  summary: string;
  keyQuestions: string[];
  dataNeeded: Array<{ item: string; expectedUnit: string; whyNeeded: string }>;
  risks: Array<{ risk: string; mechanism: string; severity: 'high' | 'medium' | 'low' }>;
  roleId?: BrainRoleId;
  category?: BrainCategory;
}

export interface ReviewIssue {
  id: string;
  severity: 'critical' | 'warning';
  category: 'units' | 'invented_value' | 'citation' | 'risk' | 'scope';
  targetId?: string;
  description: string;
  suggestedFix: string;
}

export interface ReviewReport {
  verdict: 'PASS' | 'ISSUES';
  summary: string;
  issues: ReviewIssue[];
  missingChecks: string[];
  fixRoundsUsed: number;
  reviewedAt: string;
}

export interface DocumenterBrief {
  title: string;
  executiveSummary: string;
  markdownBrief: string;
  generatedAt: string;
}

export interface FailedProviderInfo {
  provider: string;
  reason: string;
}

export interface RunTelemetry {
  callsUsed: number;
  callCap: number;
  lastStep: string;
}

export type CalcComparisonOp = '<=' | '<' | '>=' | '>' | 'none';
export type CalcEvaluationStatus = 'pending' | 'computed' | 'blocked' | 'error';
export type CalcCheckStatus = 'pass' | 'fail' | 'info' | 'none';

export interface HandbookVerificationRecord {
  verified: boolean;
  referenceId?: string;
  source?: string;
  propertyKey?: string;
  canonicalValue?: number;
  canonicalUnit?: string;
  reason?: string;
}

export interface CalcInputVar {
  symbol: string;
  label: string;
  value: string;
  unit: string;
  basis: BasisStatus;
  sourceRef?: string;
  provenance?: ProvenanceKind;
  findingStatus?: FindingStatus;
  referenceId?: string;
  handbookVerification?: HandbookVerificationRecord;
  pressureBasis?: 'gauge' | 'absolute';
}

export type AngleConvention = 'rad' | 'deg';

export interface Phase2Calculation {
  id: string;
  title: string;
  purpose: string;
  domain: string;
  formula: string;
  resultUnit: string;
  angleConvention?: AngleConvention;
  inputs: CalcInputVar[];
  comparison?: CalcComparisonOp;
  targetValue?: string;
  targetUnit?: string;
  targetLabel?: string;
  targetId?: string;
  criticality?: 'required' | 'optional';
  findingStatus?: FindingStatus;
  status: CalcEvaluationStatus;
  computedValue?: number;
  computedDisplay?: string;
  checkStatus: CalcCheckStatus;
  marginPercent?: number;
  errorMessage?: string;
}

export type Phase2VerdictStatus =
  | 'verified_go'
  | 'lead_change_recommended'
  | 'blocked_pending_data'
  | 'failed_target'
  | 'rejected_by_review'
  | 'concept_stopped'
  | 'unsupported_domain'
  | 'designos_handoff_pending';

export type ReviewerAuditOutcome =
  | 'valid_pass'
  | 'valid_issues'
  | 'valid_inconsistent'
  | 'skipped'
  | 'failed'
  | 'malformed'
  | 'incomplete';

export type DecisionBlockerCode =
  | 'calc_fail'
  | 'calc_blocked'
  | 'calc_error'
  | 'no_required_checks'
  | 'uncovered_active_target'
  | 'reviewer_critical'
  | 'reviewer_missing'
  | 'reviewer_failed'
  | 'reviewer_malformed'
  | 'reviewer_incomplete'
  | 'safety_assessment_pending'
  | 'safety_assessment_failed'
  | 'safety_assessment_incomplete'
  | 'safety_unresolved_critical'
  | 'safety_resolution_unsubstantiated'
  | 'domain_unsupported'
  | 'designos_handoff_pending';

export type SafetyExecutionStatus =
  | 'not_triggered'
  | 'pending'
  | 'skipped'
  | 'failed'
  | 'malformed'
  | 'incomplete'
  | 'completed';

export type SafetyAssessmentOutcome =
  | 'not_triggered'
  | 'pending'
  | 'skipped'
  | 'failed'
  | 'malformed'
  | 'incomplete'
  | 'valid_clear'
  | 'valid_high_risk';

export interface Phase2DecisionBlocker {
  code: DecisionBlockerCode;
  source:
    | 'mathjs'
    | 'controls_safety'
    | 'chief_reviewer'
    | 'calculation_auditor'
    | 'domain_router'
    | 'system';
  refId?: string;
  reason: string;
}

export interface Phase2DecisionGateRecord {
  originalLeadVerdict: 'GO' | 'CHANGE' | 'STOP';
  finalVerdict: 'GO' | 'CHANGE' | 'STOP';
  verdictStatus: Phase2VerdictStatus;
  overridden: boolean;
  findingStatus: FindingStatus;
  reviewerOutcome: ReviewerAuditOutcome;
  blockers: Phase2DecisionBlocker[];
  warnings: string[];
  requiredCalcIds: string[];
  ignoredOptionalCalcIds: string[];
  coveredTargetIds: string[];
  uncoveredTargetIds: string[];
  warningIssueIds: string[];
  recommendedRoles: string[];
  dispatchedRoles: string[];
  completedAssessments: string[];
  safety: {
    triggered: boolean;
    assessmentRequired: boolean;
    assessmentCompleted: boolean;
    executionStatus?: SafetyExecutionStatus;
    assessmentOutcome?: SafetyAssessmentOutcome;
    highRiskCount?: number;
    requiredDataCount?: number;
    evidenceFingerprint?: string;
    priorUnresolvedRiskCount?: number;
    resolutionStatus?: 'none' | 'retained_unresolved' | 'cleared_with_evidence';
    status:
      | 'not_triggered'
      | 'pending_assessment'
      | 'assessment_failed'
      | 'assessment_incomplete'
      | 'completed_pass'
      | 'completed_critical';
  };
  decidedAt: string;
}

export interface Phase2VerdictReport {
  verdict: 'GO' | 'CHANGE' | 'STOP';
  verdictStatus?: Phase2VerdictStatus;
  findingStatus?: FindingStatus;
  decisionGate?: Phase2DecisionGateRecord;
  summary: string;
  baselineComparison: string;
  keyReasons: string[];
  conceptChangeGuidance: string;
  citationsUsed: string[];
  decidedAt: string;
}

export interface Phase2AttemptRecord {
  attemptNumber: number;
  verdict: 'GO' | 'CHANGE' | 'STOP';
  summary: string;
  failedCalcTitles: string[];
  timestamp: string;
}

export interface Phase2State {
  calculations: Phase2Calculation[];
  verdict: Phase2VerdictReport | null;
  review: ReviewReport | null;
  failCount: number;
  needsStudentDecision: boolean;
  studentDecisionNote?: string;
  history: Phase2AttemptRecord[];
  lastEvaluatedAt?: string;
}

export interface ReservedPhaseData {
  calculations: Array<{ id: string; title: string; formula: string; result: string; unit: string }>;
  verdict: 'GO' | 'CHANGE' | 'STOP' | null;
  conceptIterations: number;
  cadInputs: string[];
  gdtNotes: string[];
  testPlan: string[];
}

export interface ProjectFile {
  schemaVersion: '1.0';
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  phase: ProjectPhase;
  approval: Phase1Approval;
  brief: ProjectBrief;
  lanes: EngineeringLane[];
  team: TeamRole[];
  externalBlocks: ExternalBlock[];
  deletedNodeIds: string[];
  map: {
    nodes: MapNode[];
    edges: MapEdge[];
    viewport: MapViewport;
  };
  messages: ChatMessage[];
  sources: ResearchSource[];
  failedProviders: FailedProviderInfo[];
  specialistNotes: SpecialistNote[];
  review: ReviewReport | null;
  phase1Brief: DocumenterBrief | null;
  phase2: Phase2State;
  compareIds: string[];
  lastRun: RunTelemetry;
  reserved: ReservedPhaseData;
}

export interface MapPatchNode {
  id: string;
  type: Exclude<NodeCategory, 'center' | 'designos'>;
  title: string;
  summary: string;
  value?: string;
  unit?: string;
  basis: BasisStatus;
  laneId?: LaneId;
  sourceNote?: string;
}

export interface MapPatchEdge {
  sourceId: string;
  targetId: string;
  label?: string;
}

export interface UnderstandResponsePayload {
  projectTitle?: string;
  reply: string;
  teachingNote: string;
  simplestAlternative?: {
    name: string;
    summary: string;
    whyHardToBeat: string;
  };
  disproveChecks?: string[];
  questions: ChatQuestion[];
  briefUpdate: {
    rawIdea?: string;
    problem?: string;
    primaryFunction?: string;
    domain?: string;
  };
  laneRecommendations: Array<{
    id: LaneId;
    active: boolean;
    reason: string;
  }>;
  mapPatch: {
    nodes: MapPatchNode[];
    edges: MapPatchEdge[];
  };
  recommendResearch?: boolean;
  readinessNote: string;
  callsUsed?: number;
  callCap?: number;
}

export const NODE_CATEGORY_META: Record<
  NodeCategory,
  { label: string; defaultTitle: string; phaseTag: ProjectPhase; dotColor: string }
> = {
  center: { label: 'Hub', defaultTitle: 'Mechanical Engineer', phaseTag: 'phase1', dotColor: '#141923' },
  idea: { label: 'Idea', defaultTitle: 'Project Idea', phaseTag: 'phase1', dotColor: '#1D4E89' },
  problem: { label: 'Problem', defaultTitle: 'Core Problem', phaseTag: 'phase1', dotColor: '#1D4E89' },
  function: { label: 'Function', defaultTitle: 'Primary Function', phaseTag: 'phase1', dotColor: '#2563EB' },
  domain: { label: 'Domain', defaultTitle: 'Engineering Domain', phaseTag: 'phase1', dotColor: '#0E7490' },
  lane: { label: 'Lane', defaultTitle: 'Active Lane', phaseTag: 'phase1', dotColor: '#0369A1' },
  target: { label: 'Target', defaultTitle: 'New Target', phaseTag: 'phase1', dotColor: '#166534' },
  constraint: { label: 'Constraint', defaultTitle: 'New Constraint', phaseTag: 'phase1', dotColor: '#475569' },
  unknown: { label: 'Unknown', defaultTitle: 'Open Unknown', phaseTag: 'phase1', dotColor: '#B45309' },
  note: { label: 'Note', defaultTitle: 'Engineering Note', phaseTag: 'phase1', dotColor: '#64748B' },
  alternative: { label: 'Baseline', defaultTitle: 'Simplest Alternative', phaseTag: 'phase1', dotColor: '#334155' },
  paper: { label: 'Paper', defaultTitle: 'Research Paper', phaseTag: 'phase2', dotColor: '#1D6FA5' },
  report: { label: 'Report', defaultTitle: 'Technical Report', phaseTag: 'phase2', dotColor: '#0F766E' },
  patent: { label: 'Patent', defaultTitle: 'Patent Record', phaseTag: 'phase2', dotColor: '#6D28D9' },
  standard: { label: 'Standard', defaultTitle: 'Standard / Resource', phaseTag: 'phase2', dotColor: '#1E40AF' },
  calc: { label: 'Calc', defaultTitle: 'Feasibility Calc', phaseTag: 'phase2', dotColor: '#0F766E' },
  verdict: { label: 'Verdict', defaultTitle: 'Phase 2 Verdict', phaseTag: 'phase2', dotColor: '#1D4E89' },
  designos: { label: 'Locked', defaultTitle: 'DesignOS', phaseTag: 'phase3', dotColor: '#94A3B8' },
};

export const BASIS_LABELS: Record<BasisStatus, string> = {
  user_provided: 'Provided',
  sourced: 'Sourced',
  assumed: 'Assumed',
  unknown: 'Unknown',
};

export const DEFAULT_LANES: EngineeringLane[] = [
  {
    id: 'cad_design',
    label: 'CAD and Design',
    shortLabel: 'CAD / Design',
    description: 'Packaging, kinematics, joints, mechanisms, clearances, and CAD model inputs.',
    active: false,
    reason: 'Activated only when geometry, motion, or physical layout drives feasibility.',
  },
  {
    id: 'thermal_fluid_fea_cfd',
    label: 'Thermal, Fluid, FEA, CFD',
    shortLabel: 'Thermal / Fluid / FEA',
    description: 'Heat transfer, fluid flow, pressure drop, structural stress, stiffness, and fatigue.',
    active: false,
    reason: 'Activated when loads, fluids, heat, or safety factors govern performance.',
  },
  {
    id: 'manufacturing',
    label: 'Manufacturing',
    shortLabel: 'Manufacturing',
    description: 'Material selection, processes, tolerances, GD&T, assembly, and unit cost.',
    active: false,
    reason: 'Activated when fabrication method, tolerances, or cost limits the design.',
  },
];

export const DEFAULT_TEAM: TeamRole[] = [
  {
    id: 'lead',
    name: 'Lead',
    responsibility: 'Defines problem, function, domain, lanes, targets, constraints, unknowns. Asks ≤ 3 questions.',
    activePhase: 'phase1',
    status: 'active',
  },
  {
    id: 'researcher',
    name: 'Researcher',
    responsibility: 'Searches OpenAlex, NASA NTRS, arXiv, Unpaywall, web & patent links.',
    activePhase: 'phase1',
    status: 'active',
  },
  {
    id: 'analyst',
    name: 'Analyst',
    responsibility: 'Active thermal/fluid/FEA/CFD lane: key physics questions, data needed, risks.',
    activePhase: 'phase1',
    status: 'queued',
  },
  {
    id: 'designer',
    name: 'Designer',
    responsibility: 'Active CAD/Design lane: key architecture questions, data needed, risks.',
    activePhase: 'phase1',
    status: 'queued',
  },
  {
    id: 'manufacturing',
    name: 'Manufacturing',
    responsibility: 'Active Manufacturing lane: process/tolerance questions, data needed, risks.',
    activePhase: 'phase1',
    status: 'queued',
  },
  {
    id: 'documenter',
    name: 'Documenter',
    responsibility: 'Writes the readable Phase 1 brief with sources, assumptions, unknowns, and open issues.',
    activePhase: 'phase1',
    status: 'queued',
  },
];

export const DEFAULT_EXTERNAL_BLOCKS: ExternalBlock[] = [
  {
    id: 'designOS',
    name: 'DesignOS',
    phase: 'phase3',
    locked: true,
    note: 'Locked external block. Mechanical Playground displays it as a reference node and never modifies it.',
  },
];
