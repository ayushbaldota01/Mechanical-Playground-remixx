export type BrainCategory = 'core' | 'specialist' | 'quality';
export type ActivationTier = 'core_always' | 'specialist' | 'quality_gate';
export type ProtocolId = 'research' | 'evidence' | 'calculations' | 'communication';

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

export type LegacyBrainRoleKey =
  | 'lead'
  | 'reviewer'
  | 'researcher'
  | 'analyst'
  | 'designer'
  | 'manufacturing'
  | 'documenter';

export type ContextSectionKey =
  | 'identity_brief'
  | 'targets_constraints'
  | 'safety_hazards'
  | 'assumptions_unknowns'
  | 'calculations'
  | 'review_findings'
  | 'specialist_notes'
  | 'reference_properties'
  | 'cad_metadata'
  | 'documents'
  | 'sources'
  | 'chat_history'
  | 'agent_narratives'
  | 'deleted_node_ids';

export type DeterministicCheckId =
  | 'citation_url_verification'
  | 'citation_doi_verification'
  | 'source_traceability'
  | 'numeric_claim_traceability'
  | 'calc_physical_sanity'
  | 'calc_unit_consistency'
  | 'calc_basis_honesty'
  | 'calc_numeric_traceability';

export interface DeterministicCheckSpec {
  id: DeterministicCheckId;
  module: 'server/qualityAudit.ts' | 'src/lib/calcEngine.ts';
  fnName: string;
  scope: 'research' | 'report' | 'calculations';
  description: string;
  limitations: string;
  requiresLlm: false;
}

export interface RoleBudgets {
  charBudget: number;
  tokenBudget: number;
  docCharBudget: number;
  sourcesCharBudget: number;
}

export interface RoleDefinition {
  id: BrainRoleId;
  name: string;
  category: BrainCategory;
  tier: ActivationTier;
  promptPath: string;
  protocols: ProtocolId[];
  mappedLaneId?: 'cad_design' | 'thermal_fluid_fea_cfd' | 'manufacturing';
  activation: {
    alwaysInCore: boolean;
    requiresLane?: 'cad_design' | 'thermal_fluid_fea_cfd' | 'manufacturing';
    keywords?: string[];
    requiresCad?: boolean;
    requiresSources?: boolean;
    requiresCalculations?: boolean;
  };
  contextProfile: ContextSectionKey[];
  budgets: RoleBudgets;
  forbidChatHistory: boolean;
  forbidOtherAgentNarratives: boolean;
  canRejectChiefConclusion: boolean;
  deterministicChecks: DeterministicCheckId[];
  contributions: string[];
  outputSchemaKey: string;
  legacyAliases?: LegacyBrainRoleKey[];
}

export const CONSTITUTION_PATH = 'constitution.md';

export const PROTOCOL_PATHS: Record<ProtocolId, string> = {
  research: 'protocols/research.md',
  evidence: 'protocols/evidence.md',
  calculations: 'protocols/calculations.md',
  communication: 'protocols/communication.md',
};

export const DETERMINISTIC_CHECK_REGISTRY: Record<DeterministicCheckId, DeterministicCheckSpec> = {
  citation_url_verification: {
    id: 'citation_url_verification',
    module: 'server/qualityAudit.ts',
    fnName: 'findUnverifiedCitationsInText',
    scope: 'report',
    description: 'Verifies http(s) URLs in generated report text match normalized URLs in retrieved sources[] (or doi.org links matching verified DOIs).',
    limitations: 'String-membership check only; does not perform HTTP reachability checks or verify semantic claim support.',
    requiresLlm: false,
  },
  citation_doi_verification: {
    id: 'citation_doi_verification',
    module: 'server/qualityAudit.ts',
    fnName: 'findUnverifiedCitationsInText',
    scope: 'report',
    description: 'Verifies 10.xxxx/... DOIs cited in generated text match normalized DOIs in retrieved sources[].',
    limitations: 'String-membership check only; does not resolve DOIs against Crossref/doi.org or confirm paper contents.',
    requiresLlm: false,
  },
  source_traceability: {
    id: 'source_traceability',
    module: 'server/qualityAudit.ts',
    fnName: 'auditPhase1Report',
    scope: 'research',
    description: 'Combines URL/DOI verification and numeric claim checks into structured AuditIssue[] records for Phase 1 reports.',
    limitations: 'Does not verify readDepth honesty (snippet vs full_text) or semantic alignment between claim and abstract.',
    requiresLlm: false,
  },
  numeric_claim_traceability: {
    id: 'numeric_claim_traceability',
    module: 'server/qualityAudit.ts',
    fnName: 'findUntracedNumericClaims',
    scope: 'report',
    description: 'Flags explicit-unit numeric claims in prose not present verbatim in nodes, calculations, or source abstracts (max 8).',
    limitations: 'Exact string match only (does not reconcile unit scaling like 4184 W vs 4.184 kW); skips integers <= 5, 10%, 100%; does not bind number to quantity/unit.',
    requiresLlm: false,
  },
  calc_physical_sanity: {
    id: 'calc_physical_sanity',
    module: 'server/qualityAudit.ts',
    fnName: 'auditCalculationsSanity',
    scope: 'calculations',
    description: 'Flags negative Kelvin results, efficiency/eta outside 0-100% (or 0-1), and calculations where all inputs are assumed.',
    limitations: 'Does not check degC < -273.15, degF < -459.67, conservation laws, yield/buckling limits, or whether assumed inputs carry rationale.',
    requiresLlm: false,
  },
  calc_unit_consistency: {
    id: 'calc_unit_consistency',
    module: 'src/lib/calcEngine.ts',
    fnName: 'evaluatePhase2Calculation',
    scope: 'calculations',
    description: 'Validates formula syntax safety, unit aliases, input units, mathjs execution, and result/target dimensional compatibility.',
    limitations: 'Does not detect wrong physical laws, sign errors, or degC offset bugs; skips target conversion when either side is dimensionless or %.',
    requiresLlm: false,
  },
  calc_basis_honesty: {
    id: 'calc_basis_honesty',
    module: 'src/lib/calcEngine.ts',
    fnName: 'evaluateAllCalculations',
    scope: 'calculations',
    description: 'Blocks evaluation (status: blocked) when any input has basis === unknown, empty value, non-finite number, or invalid unit; pairs with auditCalculationsSanity all-assumed warning.',
    limitations: 'Cannot detect an unknown input dishonestly tagged as assumed with a fabricated numeric value.',
    requiresLlm: false,
  },
  calc_numeric_traceability: {
    id: 'calc_numeric_traceability',
    module: 'server/qualityAudit.ts',
    fnName: 'findUntracedNumericClaims',
    scope: 'calculations',
    description: 'Checks verdict/report numeric figures with explicit units against calculation inputs, outputs, targets, and source evidence corpus.',
    limitations: 'Same exact-string and non-unit-bound limitations as numeric_claim_traceability.',
    requiresLlm: false,
  },
};

const CORE_FULL_CONTEXT: ContextSectionKey[] = [
  'identity_brief',
  'targets_constraints',
  'safety_hazards',
  'assumptions_unknowns',
  'calculations',
  'review_findings',
  'specialist_notes',
  'reference_properties',
  'cad_metadata',
  'documents',
  'sources',
  'chat_history',
  'deleted_node_ids',
];

const SPECIALIST_CONTEXT: ContextSectionKey[] = [
  'identity_brief',
  'targets_constraints',
  'safety_hazards',
  'assumptions_unknowns',
  'calculations',
  'review_findings',
  'reference_properties',
  'cad_metadata',
  'documents',
  'sources',
];

const QUALITY_CONTEXT: ContextSectionKey[] = [
  'identity_brief',
  'targets_constraints',
  'safety_hazards',
  'assumptions_unknowns',
  'calculations',
  'review_findings',
  'reference_properties',
  'cad_metadata',
  'documents',
  'sources',
];

export const ROLE_REGISTRY: Record<BrainRoleId, RoleDefinition> = {
  chief_engineer: {
    id: 'chief_engineer',
    name: 'Chief Mechanical Engineer',
    category: 'core',
    tier: 'core_always',
    promptPath: 'core/chief_engineer.md',
    protocols: ['evidence', 'calculations', 'communication'],
    activation: { alwaysInCore: true },
    contextProfile: CORE_FULL_CONTEXT,
    budgets: {
      charBudget: 18_000,
      tokenBudget: 5_600,
      docCharBudget: 6_000,
      sourcesCharBudget: 2_800,
    },
    forbidChatHistory: false,
    forbidOtherAgentNarratives: false,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: [
      'brief',
      'laneRecommendations',
      'mapPatch',
      'proposedTargetsConstraintsUnknowns',
      'phase2VerdictSynthesis',
    ],
    outputSchemaKey: 'LEAD_SCHEMA',
    legacyAliases: ['lead'],
  },
  research_director: {
    id: 'research_director',
    name: 'Research Director',
    category: 'core',
    tier: 'core_always',
    promptPath: 'core/research_director.md',
    protocols: ['research', 'evidence'],
    activation: { alwaysInCore: true, requiresSources: true },
    contextProfile: [
      'identity_brief',
      'targets_constraints',
      'assumptions_unknowns',
      'documents',
      'sources',
    ],
    budgets: {
      charBudget: 16_000,
      tokenBudget: 5_000,
      docCharBudget: 4_000,
      sourcesCharBudget: 6_000,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: false,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: ['searchQueries', 'rankedSourceIds', 'failedProviders'],
    outputSchemaKey: 'RESEARCH_RANK_SCHEMA',
    legacyAliases: ['researcher'],
  },
  engineering_analyst: {
    id: 'engineering_analyst',
    name: 'Engineering Analyst',
    category: 'core',
    tier: 'core_always',
    promptPath: 'core/engineering_analyst.md',
    protocols: ['evidence', 'calculations'],
    activation: { alwaysInCore: true, requiresCalculations: true },
    contextProfile: SPECIALIST_CONTEXT,
    budgets: {
      charBudget: 15_000,
      tokenBudget: 4_600,
      docCharBudget: 4_500,
      sourcesCharBudget: 3_000,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: false,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: ['proposedEquations', 'modelingQuestions', 'requiredInputs'],
    outputSchemaKey: 'PHASE2_CALCS_SCHEMA',
  },
  evidence_analyst: {
    id: 'evidence_analyst',
    name: 'Evidence Analyst',
    category: 'core',
    tier: 'core_always',
    promptPath: 'core/evidence_analyst.md',
    protocols: ['evidence', 'research'],
    activation: { alwaysInCore: true, requiresSources: true },
    contextProfile: [
      'identity_brief',
      'targets_constraints',
      'assumptions_unknowns',
      'review_findings',
      'reference_properties',
      'documents',
      'sources',
    ],
    budgets: {
      charBudget: 16_000,
      tokenBudget: 5_000,
      docCharBudget: 4_500,
      sourcesCharBudget: 6_000,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: true,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: ['claimEvidenceMappings', 'readDepthNotes', 'conflictFlags'],
    outputSchemaKey: 'REVIEWER_SCHEMA',
  },
  documenter: {
    id: 'documenter',
    name: 'Technical Knowledge & Documentation Engineer',
    category: 'core',
    tier: 'core_always',
    promptPath: 'core/documenter.md',
    protocols: ['evidence', 'communication'],
    activation: { alwaysInCore: true },
    contextProfile: [
      'identity_brief',
      'targets_constraints',
      'safety_hazards',
      'assumptions_unknowns',
      'calculations',
      'review_findings',
      'specialist_notes',
      'cad_metadata',
      'documents',
      'sources',
    ],
    budgets: {
      charBudget: 18_000,
      tokenBudget: 5_600,
      docCharBudget: 3_500,
      sourcesCharBudget: 4_500,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: false,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: ['phase1Brief', 'engineeringRecordSummary'],
    outputSchemaKey: 'DOCUMENTER_SCHEMA',
    legacyAliases: ['documenter'],
  },
  systems_challenger: {
    id: 'systems_challenger',
    name: 'Systems Challenger',
    category: 'core',
    tier: 'core_always',
    promptPath: 'core/systems_challenger.md',
    protocols: ['evidence', 'calculations', 'communication'],
    activation: { alwaysInCore: true },
    contextProfile: SPECIALIST_CONTEXT,
    budgets: {
      charBudget: 14_000,
      tokenBudget: 4_300,
      docCharBudget: 3_500,
      sourcesCharBudget: 3_000,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: false,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: ['simplestAlternative', 'disproveChecks', 'counterHypotheses'],
    outputSchemaKey: 'SPECIALIST_SCHEMA',
  },
  thermal_fluid: {
    id: 'thermal_fluid',
    name: 'Thermal & Fluid Systems Specialist',
    category: 'specialist',
    tier: 'specialist',
    promptPath: 'specialists/thermal_fluid.md',
    protocols: ['evidence', 'calculations'],
    mappedLaneId: 'thermal_fluid_fea_cfd',
    activation: {
      alwaysInCore: false,
      requiresLane: 'thermal_fluid_fea_cfd',
      keywords: ['heat', 'thermal', 'fluid', 'flow', 'cool', 'heater', 'pressure', 'pump', 'temp'],
    },
    contextProfile: SPECIALIST_CONTEXT,
    budgets: {
      charBudget: 14_000,
      tokenBudget: 4_300,
      docCharBudget: 4_500,
      sourcesCharBudget: 3_000,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: false,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: ['specialistNote_thermal_fluid', 'proposedEquations'],
    outputSchemaKey: 'SPECIALIST_SCHEMA',
    legacyAliases: ['analyst'],
  },
  structural_mechanics: {
    id: 'structural_mechanics',
    name: 'Structural & Mechanics Specialist',
    category: 'specialist',
    tier: 'specialist',
    promptPath: 'specialists/structural_mechanics.md',
    protocols: ['evidence', 'calculations'],
    mappedLaneId: 'thermal_fluid_fea_cfd',
    activation: {
      alwaysInCore: false,
      requiresLane: 'thermal_fluid_fea_cfd',
      keywords: ['stress', 'load', 'beam', 'shaft', 'bolt', 'bearing', 'fea', 'fatigue', 'buckling'],
    },
    contextProfile: SPECIALIST_CONTEXT,
    budgets: {
      charBudget: 14_000,
      tokenBudget: 4_300,
      docCharBudget: 4_500,
      sourcesCharBudget: 3_000,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: false,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: ['specialistNote_structural_mechanics', 'proposedEquations'],
    outputSchemaKey: 'SPECIALIST_SCHEMA',
  },
  mechanical_design: {
    id: 'mechanical_design',
    name: 'Mechanical Design & Systems Specialist',
    category: 'specialist',
    tier: 'specialist',
    promptPath: 'specialists/mechanical_design.md',
    protocols: ['evidence', 'communication'],
    mappedLaneId: 'cad_design',
    activation: {
      alwaysInCore: false,
      requiresLane: 'cad_design',
      requiresCad: true,
      keywords: ['cad', 'geometry', 'packaging', 'joint', 'seal', 'linkage', 'mechanism', 'mount'],
    },
    contextProfile: SPECIALIST_CONTEXT,
    budgets: {
      charBudget: 14_000,
      tokenBudget: 4_300,
      docCharBudget: 4_000,
      sourcesCharBudget: 2_800,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: false,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: ['specialistNote_mechanical_design', 'cadObservations'],
    outputSchemaKey: 'SPECIALIST_SCHEMA',
    legacyAliases: ['designer'],
  },
  manufacturing: {
    id: 'manufacturing',
    name: 'Manufacturing & Industrialisation Specialist',
    category: 'specialist',
    tier: 'specialist',
    promptPath: 'specialists/manufacturing.md',
    protocols: ['evidence', 'communication'],
    mappedLaneId: 'manufacturing',
    activation: {
      alwaysInCore: false,
      requiresLane: 'manufacturing',
      keywords: ['cnc', 'machining', 'sheet metal', 'molding', 'casting', '3d print', 'dfm', 'tolerance', 'cost'],
    },
    contextProfile: SPECIALIST_CONTEXT,
    budgets: {
      charBudget: 14_000,
      tokenBudget: 4_300,
      docCharBudget: 4_000,
      sourcesCharBudget: 2_800,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: false,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: ['specialistNote_manufacturing', 'dfmChecks'],
    outputSchemaKey: 'SPECIALIST_SCHEMA',
    legacyAliases: ['manufacturing'],
  },
  materials_failure: {
    id: 'materials_failure',
    name: 'Materials & Failure Analysis Specialist',
    category: 'specialist',
    tier: 'specialist',
    promptPath: 'specialists/materials_failure.md',
    protocols: ['evidence', 'calculations'],
    mappedLaneId: 'manufacturing',
    activation: {
      alwaysInCore: false,
      keywords: ['material', 'alloy', 'polymer', 'corrosion', 'creep', 'wear', 'dfmea', 'failure', 'coating'],
    },
    contextProfile: SPECIALIST_CONTEXT,
    budgets: {
      charBudget: 14_000,
      tokenBudget: 4_300,
      docCharBudget: 4_000,
      sourcesCharBudget: 3_000,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: false,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: ['specialistNote_materials_failure', 'dfmeaRisks'],
    outputSchemaKey: 'SPECIALIST_SCHEMA',
  },
  controls_safety: {
    id: 'controls_safety',
    name: 'Controls & Safety Specialist',
    category: 'specialist',
    tier: 'specialist',
    promptPath: 'specialists/controls_safety.md',
    protocols: ['evidence', 'communication'],
    mappedLaneId: 'cad_design',
    activation: {
      alwaysInCore: false,
      keywords: ['safety', 'hazard', 'flammable', 'flash point', 'pressure', 'voltage', 'interlock', 'cutoff', 'sensor'],
    },
    contextProfile: SPECIALIST_CONTEXT,
    budgets: {
      charBudget: 14_000,
      tokenBudget: 4_300,
      docCharBudget: 4_000,
      sourcesCharBudget: 3_000,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: false,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: ['specialistNote_controls_safety', 'safetyHazards'],
    outputSchemaKey: 'SPECIALIST_SCHEMA',
  },
  chief_reviewer: {
    id: 'chief_reviewer',
    name: 'Chief Engineering Reviewer',
    category: 'quality',
    tier: 'quality_gate',
    promptPath: 'quality/chief_reviewer.md',
    protocols: ['evidence', 'calculations'],
    activation: { alwaysInCore: false },
    contextProfile: QUALITY_CONTEXT,
    budgets: {
      charBudget: 16_000,
      tokenBudget: 5_000,
      docCharBudget: 3_500,
      sourcesCharBudget: 4_500,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: true,
    canRejectChiefConclusion: true,
    deterministicChecks: [],
    contributions: ['reviewReport', 'rejectedFindings', 'missingChecks'],
    outputSchemaKey: 'REVIEWER_SCHEMA',
    legacyAliases: ['reviewer'],
  },
  research_auditor: {
    id: 'research_auditor',
    name: 'Research Auditor',
    category: 'quality',
    tier: 'quality_gate',
    promptPath: 'quality/research_auditor.md',
    protocols: ['research', 'evidence'],
    activation: { alwaysInCore: false, requiresSources: true },
    contextProfile: [
      'identity_brief',
      'targets_constraints',
      'review_findings',
      'documents',
      'sources',
    ],
    budgets: {
      charBudget: 16_000,
      tokenBudget: 5_000,
      docCharBudget: 3_500,
      sourcesCharBudget: 6_000,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: true,
    canRejectChiefConclusion: true,
    deterministicChecks: [
      'citation_url_verification',
      'citation_doi_verification',
      'source_traceability',
      'numeric_claim_traceability',
    ],
    contributions: ['auditIssues_research', 'citationRejections'],
    outputSchemaKey: 'REVIEWER_SCHEMA',
  },
  calculation_auditor: {
    id: 'calculation_auditor',
    name: 'Calculation Auditor',
    category: 'quality',
    tier: 'quality_gate',
    promptPath: 'quality/calculation_auditor.md',
    protocols: ['calculations', 'evidence'],
    activation: { alwaysInCore: false, requiresCalculations: true },
    contextProfile: [
      'identity_brief',
      'targets_constraints',
      'safety_hazards',
      'assumptions_unknowns',
      'calculations',
      'review_findings',
      'reference_properties',
    ],
    budgets: {
      charBudget: 16_000,
      tokenBudget: 5_000,
      docCharBudget: 2_500,
      sourcesCharBudget: 2_500,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: true,
    canRejectChiefConclusion: true,
    deterministicChecks: [
      'calc_physical_sanity',
      'calc_unit_consistency',
      'calc_basis_honesty',
      'calc_numeric_traceability',
    ],
    contributions: ['auditIssues_calculations', 'calculationRejections'],
    outputSchemaKey: 'REVIEWER_SCHEMA',
  },
  test_verification: {
    id: 'test_verification',
    name: 'Test & Verification Engineer',
    category: 'quality',
    tier: 'quality_gate',
    promptPath: 'quality/test_verification.md',
    protocols: ['evidence', 'calculations', 'communication'],
    activation: { alwaysInCore: false },
    contextProfile: QUALITY_CONTEXT,
    budgets: {
      charBudget: 14_000,
      tokenBudget: 4_300,
      docCharBudget: 3_000,
      sourcesCharBudget: 2_500,
    },
    forbidChatHistory: true,
    forbidOtherAgentNarratives: true,
    canRejectChiefConclusion: false,
    deterministicChecks: [],
    contributions: ['missingChecks', 'testPlanEntries'],
    outputSchemaKey: 'REVIEWER_SCHEMA',
  },
};

export const LEGACY_ROLE_ALIASES: Record<LegacyBrainRoleKey, BrainRoleId> = {
  lead: 'chief_engineer',
  reviewer: 'chief_reviewer',
  researcher: 'research_director',
  analyst: 'thermal_fluid',
  designer: 'mechanical_design',
  manufacturing: 'manufacturing',
  documenter: 'documenter',
};

export type RoleLookupKey = BrainRoleId | LegacyBrainRoleKey;

export function resolveRoleDefinition(key: RoleLookupKey): RoleDefinition {
  if (Object.prototype.hasOwnProperty.call(ROLE_REGISTRY, key)) {
    return ROLE_REGISTRY[key as BrainRoleId];
  }
  const aliasTarget = LEGACY_ROLE_ALIASES[key as LegacyBrainRoleKey];
  if (aliasTarget) {
    return ROLE_REGISTRY[aliasTarget];
  }
  throw new Error(`Unknown brain role key: "${String(key)}".`);
}

export function getAllRoleDefinitions(): RoleDefinition[] {
  return Object.values(ROLE_REGISTRY);
}

export function getRolesByCategory(category: BrainCategory): RoleDefinition[] {
  return getAllRoleDefinitions().filter((r) => r.category === category);
}
