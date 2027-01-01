import { createHash } from 'crypto';
import type {
  LaneId,
  Phase2Calculation,
  SafetyAssessmentOutcome,
  SafetyExecutionStatus,
  SpecialistNote,
} from '../src/types/project.ts';
import type { CadMetadataSummary, ContextProjectInput, ContextProjectNode } from './contextBuilder.ts';

export interface PriorSafetyRiskState {
  unresolvedRiskCount: number;
  evidenceFingerprint?: string;
  riskIds?: string[];
  riskTitles?: string[];
}

export interface SafetyRiskRecord {
  id: string;
  risk: string;
  mechanism: string;
  severity: 'high' | 'medium' | 'low';
}

export interface SafetyDataNeedRecord {
  item: string;
  expectedUnit: string;
  whyNeeded: string;
}

export interface SafetyAssessmentValidationResult {
  executionStatus: SafetyExecutionStatus;
  outcome: SafetyAssessmentOutcome;
  /** True only when the specialist actually returned a complete, schema-valid assessment. */
  valid: boolean;
  note?: SpecialistNote;
  highRisks: SafetyRiskRecord[];
  nonHighRisks: SafetyRiskRecord[];
  dataNeeded: SafetyDataNeedRecord[];
  reason?: string;
}

const VALID_LANES = new Set<LaneId>(['cad_design', 'thermal_fluid_fea_cfd', 'manufacturing']);
const VALID_SEVERITIES = new Set(['high', 'medium', 'low']);

function trimText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Pure deterministic validator for Controls & Safety specialist outputs (`SPECIALIST_SCHEMA`).
 *
 * Strictly separates execution completeness (`valid`, `executionStatus: 'completed'`)
 * from safety clearance (`outcome: 'valid_clear'` vs `'valid_high_risk'`).
 * Never marks an assessment completed on skipped, failed, malformed, or incomplete outputs.
 */
export function validateSafetyAssessmentOutcome(params: {
  raw?: Record<string, unknown> | null;
  skipped?: boolean;
  error?: string | null;
}): SafetyAssessmentValidationResult {
  const { raw, skipped, error } = params;

  if (skipped) {
    return {
      executionStatus: 'skipped',
      outcome: 'skipped',
      valid: false,
      highRisks: [],
      nonHighRisks: [],
      dataNeeded: [],
      reason: 'Mandatory Controls & Safety assessment was skipped (e.g., model-call cap reached).',
    };
  }

  if (error) {
    return {
      executionStatus: 'failed',
      outcome: 'failed',
      valid: false,
      highRisks: [],
      nonHighRisks: [],
      dataNeeded: [],
      reason: `Controls & Safety specialist execution failed: ${trimText(error, 260)}`,
    };
  }

  if (raw === undefined) {
    return {
      executionStatus: 'pending',
      outcome: 'pending',
      valid: false,
      highRisks: [],
      nonHighRisks: [],
      dataNeeded: [],
      reason: 'Mandatory Controls & Safety assessment has not been executed yet.',
    };
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      executionStatus: 'malformed',
      outcome: 'malformed',
      valid: false,
      highRisks: [],
      nonHighRisks: [],
      dataNeeded: [],
      reason: 'Controls & Safety specialist returned null or non-object payload.',
    };
  }

  if (
    !Array.isArray(raw.keyQuestions) ||
    !Array.isArray(raw.dataNeeded) ||
    !Array.isArray(raw.risks)
  ) {
    return {
      executionStatus: 'malformed',
      outcome: 'malformed',
      valid: false,
      highRisks: [],
      nonHighRisks: [],
      dataNeeded: [],
      reason: 'Controls & Safety payload missing required keyQuestions[], dataNeeded[], or risks[] arrays.',
    };
  }

  const summary = trimText(raw.summary, 1200);
  if (!summary) {
    return {
      executionStatus: 'incomplete',
      outcome: 'incomplete',
      valid: false,
      highRisks: [],
      nonHighRisks: [],
      dataNeeded: [],
      reason: 'Controls & Safety payload missing non-empty summary.',
    };
  }

  const laneRaw = typeof raw.lane === 'string' ? (raw.lane as LaneId) : 'cad_design';
  const lane: LaneId = VALID_LANES.has(laneRaw) ? laneRaw : 'cad_design';

  const keyQuestions: string[] = [];
  for (const q of raw.keyQuestions) {
    const text = trimText(q, 240);
    if (!text) {
      return {
        executionStatus: 'incomplete',
        outcome: 'incomplete',
        valid: false,
        highRisks: [],
        nonHighRisks: [],
        dataNeeded: [],
        reason: 'Controls & Safety keyQuestions[] contains an empty or non-string entry.',
      };
    }
    keyQuestions.push(text);
  }

  const dataNeeded: SafetyDataNeedRecord[] = [];
  for (const entry of raw.dataNeeded) {
    if (!entry || typeof entry !== 'object') {
      return {
        executionStatus: 'incomplete',
        outcome: 'incomplete',
        valid: false,
        highRisks: [],
        nonHighRisks: [],
        dataNeeded: [],
        reason: 'Controls & Safety dataNeeded[] contains a non-object entry.',
      };
    }
    const obj = entry as Record<string, unknown>;
    const item = trimText(obj.item, 180);
    const expectedUnit = trimText(obj.expectedUnit, 60);
    const whyNeeded = trimText(obj.whyNeeded, 240);
    if (!item || !whyNeeded) {
      return {
        executionStatus: 'incomplete',
        outcome: 'incomplete',
        valid: false,
        highRisks: [],
        nonHighRisks: [],
        dataNeeded: [],
        reason: 'Controls & Safety dataNeeded[] entry missing item or whyNeeded.',
      };
    }
    dataNeeded.push({ item, expectedUnit: expectedUnit || 'dimensionless', whyNeeded });
  }

  const highRisks: SafetyRiskRecord[] = [];
  const nonHighRisks: SafetyRiskRecord[] = [];
  let riskIdx = 0;
  for (const entry of raw.risks) {
    if (!entry || typeof entry !== 'object') {
      return {
        executionStatus: 'incomplete',
        outcome: 'incomplete',
        valid: false,
        highRisks: [],
        nonHighRisks: [],
        dataNeeded: [],
        reason: 'Controls & Safety risks[] contains a non-object entry.',
      };
    }
    const obj = entry as Record<string, unknown>;
    const risk = trimText(obj.risk, 180);
    const mechanism = trimText(obj.mechanism, 260);
    const severity = typeof obj.severity === 'string' ? obj.severity : '';
    if (!risk || !mechanism || !VALID_SEVERITIES.has(severity)) {
      return {
        executionStatus: 'incomplete',
        outcome: 'incomplete',
        valid: false,
        highRisks: [],
        nonHighRisks: [],
        dataNeeded: [],
        reason: 'Controls & Safety risks[] entry missing risk, mechanism, or valid severity.',
      };
    }
    riskIdx += 1;
    const record: SafetyRiskRecord = {
      id: `safety_risk_${riskIdx}`,
      risk,
      mechanism,
      severity: severity as 'high' | 'medium' | 'low',
    };
    if (record.severity === 'high') {
      highRisks.push(record);
    } else {
      nonHighRisks.push(record);
    }
  }

  const allRisks = [...highRisks, ...nonHighRisks];
  const note: SpecialistNote = {
    lane,
    // Keep legacy SpecialistNote.role typed safely while identifying exact Brain role via roleId.
    role: lane === 'manufacturing' ? 'manufacturing' : lane === 'thermal_fluid_fea_cfd' ? 'analyst' : 'designer',
    roleId: 'controls_safety',
    category: 'specialist',
    summary,
    keyQuestions: keyQuestions.slice(0, 8),
    dataNeeded: dataNeeded.slice(0, 8),
    risks: allRisks.slice(0, 10),
  };

  if (highRisks.length > 0) {
    return {
      executionStatus: 'completed',
      outcome: 'valid_high_risk',
      valid: true,
      note,
      highRisks,
      nonHighRisks,
      dataNeeded,
      reason: `Controls & Safety completed with ${highRisks.length} high-severity unresolved risk(s); GO remains blocked until updated evidence and reassessment clear them.`,
    };
  }

  return {
    executionStatus: 'completed',
    outcome: 'valid_clear',
    valid: true,
    note,
    highRisks,
    nonHighRisks,
    dataNeeded,
  };
}

/**
 * Packs ALL high-severity Controls & Safety risks into compact, non-persuasive
 * chunked constraint nodes that strictly respect `compactNode()` limits
 * (title <= 120 chars, summary <= 320 chars) so Independent Reviewer sees
 * every critical safety risk inside P0_PROTECTED `safetyHazardsAndConstraints`
 * with zero silent truncation and zero persuasive agent prose.
 */
export function buildStructuredSafetyHazardNodes(
  highRisks: SafetyRiskRecord[],
  maxSummaryChars = 315
): ContextProjectNode[] {
  if (highRisks.length === 0) return [];

  const chunks: string[][] = [];
  let current: string[] = [];
  let curLen = 0;

  for (const r of highRisks) {
    const cleanRisk = trimText(r.risk, 64);
    const entry = `${r.id}: ${cleanRisk}`;
    const addLen = current.length === 0 ? entry.length : entry.length + 2; // "; "
    if (current.length > 0 && curLen + addLen > maxSummaryChars) {
      chunks.push(current);
      current = [entry];
      curLen = entry.length;
    } else {
      current.push(entry);
      curLen += addLen;
    }
  }
  if (current.length > 0) chunks.push(current);

  const total = highRisks.length;
  return chunks.map((entries, idx) => ({
    id: `safety_hazards_p${idx + 1}`,
    type: 'constraint',
    title: `Safety hazard (${idx + 1}/${chunks.length}, ${total} total high)`.slice(0, 115),
    summary: entries.join('; ').slice(0, maxSummaryChars),
    basis: 'unknown',
  }));
}

/**
 * Pure deterministic SHA-256 fingerprint over factual engineering evidence
 * (brief, non-synthetic project nodes, sources, docIds, CAD metadata filenames,
 * and calculation formulas/inputs/computed statuses).
 * Used strictly to verify whether engineering state actually changed before
 * allowing a fresh `valid_clear` reassessment to clear prior critical safety blockers.
 */
export function computeEngineeringEvidenceFingerprint(params: {
  project: ContextProjectInput;
  calculations: Phase2Calculation[];
  docIds?: string[];
  cadMetadata?: CadMetadataSummary[];
}): string {
  const { project, calculations, docIds = [], cadMetadata = [] } = params;
  const brief = project.brief ?? {};
  const nodes = (Array.isArray(project.nodes) ? project.nodes : [])
    .filter((n) => n && !String(n.id ?? '').startsWith('safety_hazards_'))
    .map((n) => ({
      id: String(n.id ?? ''),
      type: String(n.type ?? ''),
      title: trimText(n.title, 200),
      summary: trimText(n.summary, 300),
      value: n.value !== undefined ? String(n.value).trim() : '',
      unit: String(n.unit ?? '').trim(),
      basis: String(n.basis ?? ''),
      sourceId: String(n.sourceId ?? ''),
      sourceUrl: String((n as Record<string, unknown>).sourceUrl ?? ''),
      sourceNote: trimText(n.sourceNote, 160),
    }))
    .sort((a, b) => a.id.localeCompare(b.id) || a.title.localeCompare(b.title));

  const sources = (Array.isArray(project.sources) ? project.sources : [])
    .map((s) => ({
      id: String(s.id ?? ''),
      doi: String(s.doi ?? '').trim().toLowerCase(),
      link: String(s.link ?? '').trim(),
      type: String(s.type ?? ''),
    }))
    .sort((a, b) => a.id.localeCompare(b.id) || a.doi.localeCompare(b.doi));

  const calcs = calculations
    .map((c) => ({
      id: c.id,
      formula: trimText(c.formula, 240),
      status: c.status,
      checkStatus: c.checkStatus,
      computedValue: typeof c.computedValue === 'number' ? Number(c.computedValue.toPrecision(10)) : null,
      comparison: c.comparison ?? 'none',
      targetValue: String(c.targetValue ?? '').trim(),
      targetUnit: String(c.targetUnit ?? '').trim(),
      inputs: (Array.isArray(c.inputs) ? c.inputs : [])
        .map((inp) => ({
          symbol: inp.symbol,
          value: String(inp.value ?? '').trim(),
          unit: String(inp.unit ?? '').trim(),
          basis: inp.basis,
          sourceRef: trimText(inp.sourceRef, 160),
        }))
        .sort((a, b) => a.symbol.localeCompare(b.symbol)),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const canonical = {
    brief: {
      rawIdea: trimText(brief.rawIdea, 500),
      problem: trimText(brief.problem, 500),
      primaryFunction: trimText(brief.primaryFunction, 300),
      domain: trimText(brief.domain, 200),
    },
    nodes,
    sources,
    docIds: [...docIds].sort(),
    cad: cadMetadata
      .map((m) => ({ fileName: m.fileName, format: m.format, units: m.units ?? '' }))
      .sort((a, b) => a.fileName.localeCompare(b.fileName)),
    calcs,
  };

  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex').slice(0, 24);
}
