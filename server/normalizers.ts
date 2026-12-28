import type { Phase2Calculation } from '../src/types/project.ts';
import { RUN_MODEL_CALL_CAP } from './constants.ts';

export function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function normalizeLeadPayload(
  raw: Record<string, unknown>,
  callsUsed: number,
  mode: 'project' | 'chat' = 'project'
) {
  const validNodeTypes = new Set([
    'idea',
    'problem',
    'function',
    'domain',
    'lane',
    'target',
    'constraint',
    'unknown',
    'note',
    'alternative',
  ]);
  const validBasis = new Set(['user_provided', 'sourced', 'assumed', 'unknown']);
  const validLanes = new Set(['cad_design', 'thermal_fluid_fea_cfd', 'manufacturing']);

  const rawQuestions = Array.isArray(raw.questions) ? raw.questions : [];
  const questions =
    mode === 'chat'
      ? []
      : rawQuestions
          .slice(0, 3)
          .map((q, idx) => {
            const item = (q && typeof q === 'object' ? q : {}) as Record<string, unknown>;
            return {
              id: sanitizeString(item.id, 60) || `q_${Date.now()}_${idx + 1}`,
              prompt: sanitizeString(item.prompt, 320),
              why: sanitizeString(item.why, 240),
              options: Array.isArray(item.options)
                ? item.options
                    .map((o) => sanitizeString(o, 100))
                    .filter(Boolean)
                    .slice(0, 4)
                : undefined,
            };
          })
          .filter((q) => q.prompt.length > 0);

  const rawBrief = (raw.briefUpdate && typeof raw.briefUpdate === 'object'
    ? raw.briefUpdate
    : {}) as Record<string, unknown>;
  const rawPatch = (raw.mapPatch && typeof raw.mapPatch === 'object'
    ? raw.mapPatch
    : {}) as Record<string, unknown>;

  const nodes = (Array.isArray(rawPatch.nodes) ? rawPatch.nodes : [])
    .map((n, idx) => {
      const item = (n && typeof n === 'object' ? n : {}) as Record<string, unknown>;
      const type = sanitizeString(item.type, 30);
      if (!validNodeTypes.has(type)) return null;
      const basisRaw = sanitizeString(item.basis, 30);
      const laneRaw = sanitizeString(item.laneId, 40);
      return {
        id: sanitizeString(item.id, 80) || `${type}_${idx + 1}`,
        type,
        title: sanitizeString(item.title, 120) || 'Untitled',
        summary: sanitizeString(item.summary, 420),
        value: sanitizeString(item.value, 80) || undefined,
        unit: sanitizeString(item.unit, 40) || undefined,
        basis: validBasis.has(basisRaw) ? basisRaw : 'unknown',
        laneId: validLanes.has(laneRaw) ? laneRaw : undefined,
        sourceNote: sanitizeString(item.sourceNote, 180) || undefined,
      };
    })
    .filter((n): n is NonNullable<typeof n> => n !== null);

  const edges = (Array.isArray(rawPatch.edges) ? rawPatch.edges : [])
    .map((e) => {
      const item = (e && typeof e === 'object' ? e : {}) as Record<string, unknown>;
      const sourceId = sanitizeString(item.sourceId, 80);
      const targetId = sanitizeString(item.targetId, 80);
      if (!sourceId || !targetId) return null;
      return {
        sourceId,
        targetId,
        label: sanitizeString(item.label, 60) || undefined,
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null);

  const laneRecommendations = (Array.isArray(raw.laneRecommendations)
    ? raw.laneRecommendations
    : []
  )
    .map((l) => {
      const item = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>;
      const id = sanitizeString(item.id, 40);
      if (!validLanes.has(id)) return null;
      return {
        id,
        active: Boolean(item.active),
        reason: sanitizeString(item.reason, 300),
      };
    })
    .filter((l): l is NonNullable<typeof l> => l !== null);

  const alt =
    raw.simplestAlternative && typeof raw.simplestAlternative === 'object'
      ? (raw.simplestAlternative as Record<string, unknown>)
      : null;

  return {
    projectTitle: sanitizeString(raw.projectTitle, 90) || undefined,
    reply: sanitizeString(raw.reply, 2000),
    teachingNote: sanitizeString(raw.teachingNote, 600),
    simplestAlternative: alt
      ? {
          name: sanitizeString(alt.name, 120),
          summary: sanitizeString(alt.summary, 500),
          whyHardToBeat: sanitizeString(alt.whyHardToBeat, 300),
        }
      : undefined,
    disproveChecks: Array.isArray(raw.disproveChecks)
      ? raw.disproveChecks
          .map((d) => sanitizeString(d, 260))
          .filter(Boolean)
          .slice(0, 3)
      : [],
    questions,
    briefUpdate: {
      rawIdea: sanitizeString(rawBrief.rawIdea, 500) || undefined,
      problem: sanitizeString(rawBrief.problem, 500),
      primaryFunction: sanitizeString(rawBrief.primaryFunction, 500),
      domain: sanitizeString(rawBrief.domain, 200),
    },
    laneRecommendations,
    mapPatch: { nodes, edges },
    recommendResearch: Boolean(raw.recommendResearch),
    readinessNote: sanitizeString(raw.readinessNote, 400),
    callsUsed,
    callCap: RUN_MODEL_CALL_CAP,
  };
}

export interface NormalizePhase2CalcsOptions {
  maxItems: number;
  idPrefix: string;
  defaultTitlePrefix: string;
  defaultDomain: string;
  clearUnknownValue: boolean;
  trimBasis: boolean;
  verifyHandbookInput?: (input: {
    symbol: string;
    label: string;
    value: string;
    unit: string;
    sourceRef?: string;
    referenceId?: string;
  }) => {
    verified: boolean;
    referenceId?: string;
    source?: string;
    propertyKey?: string;
    canonicalValue?: number;
    canonicalUnit?: string;
    reason?: string;
  };
}

export const PHASE2_RECOMPUTE_NORMALIZE_OPTIONS: NormalizePhase2CalcsOptions = {
  maxItems: 20,
  idPrefix: 'c',
  defaultTitlePrefix: 'Calculation',
  defaultDomain: '',
  clearUnknownValue: false,
  trimBasis: false,
};

export const PHASE2_PROVE_NORMALIZE_OPTIONS: NormalizePhase2CalcsOptions = {
  maxItems: 6,
  idPrefix: 'eq',
  defaultTitlePrefix: 'Check',
  defaultDomain: 'Mechanics',
  clearUnknownValue: true,
  trimBasis: true,
};

export function normalizePhase2Calculations(
  rawCalcsInput: unknown,
  options: NormalizePhase2CalcsOptions
): Phase2Calculation[] {
  const rawCalcs = Array.isArray(rawCalcsInput) ? rawCalcsInput : [];
  return rawCalcs.slice(0, options.maxItems).map((c, idx) => {
    const obj = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
    const rawInputs = Array.isArray(obj.inputs) ? obj.inputs : [];
    const rawDomain = sanitizeString(obj.domain, 120);
    const angleRaw = sanitizeString(obj.angleConvention, 10);
    const angleConvention: Phase2Calculation['angleConvention'] =
      angleRaw === 'rad' || angleRaw === 'deg' ? angleRaw : undefined;
    return {
      id: sanitizeString(obj.id, 60) || `${options.idPrefix}_${idx + 1}`,
      title: sanitizeString(obj.title, 120) || `${options.defaultTitlePrefix} ${idx + 1}`,
      purpose: sanitizeString(obj.purpose, 400),
      domain: options.defaultDomain ? rawDomain || options.defaultDomain : rawDomain,
      formula: sanitizeString(obj.formula, 260),
      resultUnit: sanitizeString(obj.resultUnit, 40),
      ...(angleConvention ? { angleConvention } : {}),
      comparison: (['<=', '<', '>=', '>', 'none'].includes(String(obj.comparison))
        ? String(obj.comparison)
        : 'none') as Phase2Calculation['comparison'],
      targetValue: sanitizeString(obj.targetValue, 40) || undefined,
      targetUnit:
        obj.targetUnit === undefined || obj.targetUnit === null
          ? undefined
          : sanitizeString(obj.targetUnit, 40),
      targetLabel: sanitizeString(obj.targetLabel, 120) || undefined,
      ...(sanitizeString(obj.targetId, 80) ? { targetId: sanitizeString(obj.targetId, 80) } : {}),
      ...(obj.criticality === 'required' || obj.criticality === 'optional'
        ? { criticality: obj.criticality }
        : {}),
      inputs: rawInputs.slice(0, 12).map((inp) => {
        const v = (inp && typeof inp === 'object' ? inp : {}) as Record<string, unknown>;
        const symbol = sanitizeString(v.symbol, 30);
        const label = sanitizeString(v.label, 80);
        const rawValue = sanitizeString(v.value, 40);
        const unit = sanitizeString(v.unit, 40);
        const sourceRef = sanitizeString(v.sourceRef, 200) || undefined;
        const referenceId = sanitizeString(v.referenceId, 80) || undefined;
        const basisCandidate = options.trimBasis
          ? sanitizeString(v.basis, 30)
          : String(v.basis);
        const provenanceCandidate = sanitizeString(v.provenance, 30);
        const hasClientHandbookClaim =
          v.handbookVerification !== undefined && v.handbookVerification !== null;
        const pressureBasisRaw = sanitizeString(v.pressureBasis, 20);
        const pressureBasis: 'gauge' | 'absolute' | undefined =
          pressureBasisRaw === 'gauge' || pressureBasisRaw === 'absolute'
            ? pressureBasisRaw
            : undefined;

        if (
          basisCandidate === 'handbook' ||
          provenanceCandidate === 'handbook' ||
          hasClientHandbookClaim
        ) {
          // Always re-verify against trusted server-side handbook records.
          // Never trust client-supplied handbookVerification.verified.
          const check = options.verifyHandbookInput
            ? options.verifyHandbookInput({
                symbol,
                label,
                value: rawValue,
                unit,
                sourceRef,
                referenceId,
              })
            : {
                verified: false,
                reason: 'Handbook verifier unavailable; unverified handbook claims remain blocked.',
              };
          if (check.verified) {
            return {
              symbol,
              label,
              value: rawValue,
              unit,
              basis: 'sourced' as const,
              sourceRef,
              provenance: 'handbook' as const,
              findingStatus: 'sourced' as const,
              referenceId: check.referenceId ?? referenceId,
              handbookVerification: check,
              ...(pressureBasis ? { pressureBasis } : {}),
            };
          }
          return {
            symbol,
            label,
            value: options.clearUnknownValue ? '' : rawValue,
            unit,
            basis: 'unknown' as const,
            sourceRef,
            provenance: 'handbook' as const,
            findingStatus: 'proposed' as const,
            ...(referenceId ? { referenceId } : {}),
            handbookVerification: check,
            ...(pressureBasis ? { pressureBasis } : {}),
          };
        }

        const basis = ['user_provided', 'sourced', 'assumed', 'unknown'].includes(basisCandidate)
          ? (basisCandidate as Phase2Calculation['inputs'][number]['basis'])
          : 'unknown';
        return {
          symbol,
          label,
          value:
            options.clearUnknownValue && basis === 'unknown'
              ? ''
              : rawValue,
          unit,
          basis,
          sourceRef,
          ...(pressureBasis ? { pressureBasis } : {}),
        };
      }),
      status: 'pending',
      checkStatus: 'none',
    };
  });
}

export type ProvenanceKind = 'user_provided' | 'sourced' | 'assumed' | 'unknown' | 'handbook';

export type FindingStatus =
  | 'proposed'
  | 'assumed'
  | 'sourced'
  | 'calculated'
  | 'measured'
  | 'verified'
  | 'rejected';

export type FindingActorCategory =
  | 'ai_core'
  | 'ai_specialist'
  | 'ai_quality'
  | 'deterministic_code'
  | 'user';

export interface FindingEvidenceContext {
  hasVerifiedSourceRecord?: boolean;
  hasCodeCalcResult?: boolean;
  hasMeasurementRecord?: boolean;
  hasIndependentAuditPass?: boolean;
  hasRejectionRecord?: boolean;
}

/**
 * Server-side guardrail preventing AI-generated outputs from self-promoting
 * findings to sourced, calculated, measured, verified, or rejected without
 * matching evidence records.
 */
export function enforceFindingStatusTransition(params: {
  currentStatus?: FindingStatus;
  requestedStatus: FindingStatus;
  actorCategory: FindingActorCategory;
  evidence: FindingEvidenceContext;
}): { acceptedStatus: FindingStatus; downgraded: boolean; reason?: string } {
  const { currentStatus, requestedStatus, actorCategory, evidence } = params;

  // Rejected findings cannot be silently cleared by AI core/specialists without user or new evidence.
  if (
    currentStatus === 'rejected' &&
    requestedStatus !== 'rejected' &&
    (actorCategory === 'ai_core' || actorCategory === 'ai_specialist')
  ) {
    return {
      acceptedStatus: 'rejected',
      downgraded: true,
      reason: 'Rejected findings require user action or independent re-verification to reopen.',
    };
  }

  if (requestedStatus === 'verified') {
    const allowedActor =
      actorCategory === 'ai_quality' ||
      actorCategory === 'deterministic_code' ||
      actorCategory === 'user';
    if (allowedActor && evidence.hasIndependentAuditPass) {
      return { acceptedStatus: 'verified', downgraded: false };
    }
    const fallback: FindingStatus = evidence.hasCodeCalcResult
      ? 'calculated'
      : evidence.hasMeasurementRecord
        ? 'measured'
        : evidence.hasVerifiedSourceRecord
          ? 'sourced'
          : 'proposed';
    return {
      acceptedStatus: fallback,
      downgraded: true,
      reason: 'Status "verified" requires independent quality audit pass and authorized actor.',
    };
  }

  if (requestedStatus === 'measured') {
    if (evidence.hasMeasurementRecord) {
      return { acceptedStatus: 'measured', downgraded: false };
    }
    return {
      acceptedStatus: 'proposed',
      downgraded: true,
      reason: 'Status "measured" requires an explicit measurement record (method, instrument, conditions).',
    };
  }

  if (requestedStatus === 'calculated') {
    if (actorCategory === 'deterministic_code' && evidence.hasCodeCalcResult) {
      return { acceptedStatus: 'calculated', downgraded: false };
    }
    return {
      acceptedStatus: 'proposed',
      downgraded: true,
      reason: 'Status "calculated" is reserved for deterministic code execution (mathjs).',
    };
  }

  if (requestedStatus === 'sourced') {
    if (evidence.hasVerifiedSourceRecord) {
      return { acceptedStatus: 'sourced', downgraded: false };
    }
    return {
      acceptedStatus: 'proposed',
      downgraded: true,
      reason: 'Status "sourced" requires a matched source record or project document reference.',
    };
  }

  if (requestedStatus === 'rejected') {
    if (
      evidence.hasRejectionRecord &&
      (actorCategory === 'ai_quality' ||
        actorCategory === 'deterministic_code' ||
        actorCategory === 'user')
    ) {
      return { acceptedStatus: 'rejected', downgraded: false };
    }
    return {
      acceptedStatus: currentStatus ?? 'proposed',
      downgraded: true,
      reason: 'Status "rejected" requires an explicit rejectionReason from quality, deterministic check, or user.',
    };
  }

  return { acceptedStatus: requestedStatus, downgraded: false };
}

