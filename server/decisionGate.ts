import type {
  FindingStatus,
  Phase2Calculation,
  Phase2DecisionBlocker,
  Phase2DecisionGateRecord,
  Phase2VerdictStatus,
  ReviewIssue,
  ReviewerAuditOutcome,
} from '../src/types/project.ts';
import type { ContextProjectNode } from './contextBuilder.ts';
import type { DomainRoutingDecision } from './domainRouter.ts';
import { enforceFindingStatusTransition } from './normalizers.ts';
import type { AuditIssue } from './qualityAudit.ts';
import {
  validateSafetyAssessmentOutcome,
  type PriorSafetyRiskState,
} from './safetyAssessment.ts';

export interface CalculationRequirementClassification {
  requiredCalcIds: string[];
  ignoredOptionalCalcIds: string[];
  coveredTargetIds: string[];
  uncoveredTargetIds: string[];
  ambiguousCalcIds: string[];
  warnings: string[];
}

export interface ReviewerValidationResult {
  outcome: ReviewerAuditOutcome;
  valid: boolean;
  criticalIssues: ReviewIssue[];
  warningIssues: ReviewIssue[];
  reason?: string;
}

export interface DecisionGateInput {
  candidateVerdict: 'GO' | 'CHANGE' | 'STOP';
  calculations: Phase2Calculation[];
  activeTargets: ContextProjectNode[];
  reviewRaw: Record<string, unknown> | null;
  reviewerSkipped: boolean;
  reviewerError?: string | null;
  safetyAssessmentRaw?: Record<string, unknown> | null;
  safetyAssessmentSkipped?: boolean;
  safetyAssessmentError?: string | null;
  currentEvidenceFingerprint?: string;
  priorSafetyState?: PriorSafetyRiskState | null;
  sanityIssues: AuditIssue[];
  routing: DomainRoutingDecision;
  dispatchedRoles: string[];
  completedAssessments: string[];
  currentFailCount: number;
  /** Externally injected ISO timestamp for pure determinism. */
  decidedAt: string;
}

export interface DecisionGateResult {
  finalVerdict: 'GO' | 'CHANGE' | 'STOP';
  verdictStatus: Phase2VerdictStatus;
  findingStatus: FindingStatus;
  overridden: boolean;
  overrideSummaryPrefix?: string;
  nextFailCount: number;
  needsStudentDecision: boolean;
  calculationFindingStatuses: Record<string, FindingStatus>;
  reviewerOutcome: ReviewerAuditOutcome;
  reviewerValid: boolean;
  record: Phase2DecisionGateRecord;
}

const VALID_SEVERITIES = new Set(['critical', 'warning']);
const VALID_CATEGORIES = new Set(['units', 'invented_value', 'citation', 'risk', 'scope']);

function normalizeTextTokens(text: string): Set<string> {
  const stop = new Set(['the', 'and', 'for', 'max', 'min', 'maximum', 'minimum', 'keep', 'target', 'check', 'limit', 'per', 'with']);
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !stop.has(t))
  );
}

function normalizeUnitSimple(unit?: string): string {
  return (unit ?? '').trim().toLowerCase().replace(/°/g, 'deg').replace(/²/g, '^2').replace(/³/g, '^3');
}

function findMatchingTargetIds(calc: Phase2Calculation, activeTargets: ContextProjectNode[]): {
  explicitId?: string;
  candidateIds: string[];
} {
  const activeById = new Map<string, ContextProjectNode>();
  for (const t of activeTargets) {
    if (t.id) activeById.set(t.id, t);
  }

  if (calc.targetId && activeById.has(calc.targetId)) {
    return { explicitId: calc.targetId, candidateIds: [calc.targetId] };
  }

  const calcText = `${calc.targetLabel ?? ''} ${calc.title ?? ''} ${calc.purpose ?? ''}`;
  const calcTokens = normalizeTextTokens(calcText);
  const calcUnit = normalizeUnitSimple(calc.targetUnit ?? calc.resultUnit);
  const calcVal = String(calc.targetValue ?? '').trim();

  const matches: Array<{ id: string; score: number }> = [];
  for (const t of activeTargets) {
    if (!t.id) continue;
    const tTokens = normalizeTextTokens(`${t.title ?? ''} ${t.summary ?? ''}`);
    let overlap = 0;
    for (const tok of calcTokens) {
      if (tTokens.has(tok)) overlap += 1;
    }
    const tUnit = normalizeUnitSimple(t.unit);
    const tVal = t.value !== undefined ? String(t.value).trim() : '';
    const unitMatch = Boolean(calcUnit && tUnit && calcUnit === tUnit);
    const valMatch = Boolean(calcVal && tVal && Number(calcVal) === Number(tVal) && Number.isFinite(Number(calcVal)));

    let score = overlap;
    if (unitMatch) score += 2;
    if (valMatch) score += 2;
    if (score >= 3 || (valMatch && unitMatch) || overlap >= 2) {
      matches.push({ id: t.id, score });
    }
  }

  matches.sort((a, b) => b.score - a.score);
  if (matches.length === 0) return { candidateIds: [] };
  if (matches.length === 1 || matches[0].score > matches[1].score + 1) {
    return { candidateIds: [matches[0].id] };
  }
  return { candidateIds: matches.map((m) => m.id) };
}

/**
 * Classifies calculations into decision-required vs optional exploratory.
 *
 * Rules (non-bypassable):
 * - R1: Any calc explicitly or unambiguously linked to an active target is REQUIRED even if marked optional.
 * - R2: An optional calc can NEVER cover/satisfy an active target.
 * - R3: Ambiguous target dependencies (e.g. comparison != 'none' with blank target or multi-target overlap) are conservatively REQUIRED.
 * - R4: Unlinked exploratory calcs (comparison == 'none', no targetId, no targetValue) may remain optional.
 * - R5: Every active target with zero non-optional covering calcs is flagged uncovered.
 */
export function classifyCalculationRequirements(
  calculations: Phase2Calculation[],
  activeTargets: ContextProjectNode[]
): CalculationRequirementClassification {
  const requiredCalcIds: string[] = [];
  const ignoredOptionalCalcIds: string[] = [];
  const ambiguousCalcIds: string[] = [];
  const coveredTargetSet = new Set<string>();
  const warnings: string[] = [];

  for (const calc of calculations) {
    const hasComparison = Boolean(calc.comparison && calc.comparison !== 'none');
    const hasTargetVal = String(calc.targetValue ?? '').trim() !== '';
    const match = findMatchingTargetIds(calc, activeTargets);
    const linkedToActiveTarget = Boolean(match.explicitId) || (match.candidateIds.length > 0 && (hasComparison || hasTargetVal));
    const isAmbiguousTarget =
      (hasComparison && !hasTargetVal) ||
      (!hasComparison && hasTargetVal) ||
      (match.candidateIds.length > 1 && (hasComparison || hasTargetVal));

    // Rule R1: Active target link cannot be bypassed by criticality: 'optional'
    if (linkedToActiveTarget) {
      requiredCalcIds.push(calc.id);
      if (isAmbiguousTarget) {
        ambiguousCalcIds.push(calc.id);
      }
      if (calc.criticality === 'optional') {
        warnings.push(
          isAmbiguousTarget
            ? `optional_flag_ignored_ambiguous_target:${calc.id}`
            : `optional_flag_ignored_for_active_target:${calc.id}`
        );
      } else {
        // Rule R2: Only genuinely non-optional calcs may cover active targets
        if (match.explicitId) {
          coveredTargetSet.add(match.explicitId);
        } else if (match.candidateIds.length === 1 && !isAmbiguousTarget) {
          coveredTargetSet.add(match.candidateIds[0]);
        } else if (!isAmbiguousTarget) {
          ambiguousCalcIds.push(calc.id);
        }
      }
      continue;
    }

    // Rule R3: Ambiguous dependency treated conservatively as required
    if (isAmbiguousTarget) {
      requiredCalcIds.push(calc.id);
      ambiguousCalcIds.push(calc.id);
      if (calc.criticality === 'optional') {
        warnings.push(`optional_flag_ignored_ambiguous_target:${calc.id}`);
      }
      continue;
    }

    // Explicit target-bearing calculation (even if project has no matching target node)
    if (hasComparison && hasTargetVal && calc.criticality !== 'optional') {
      requiredCalcIds.push(calc.id);
      continue;
    }

    // Explicit required flag always honored
    if (calc.criticality === 'required') {
      requiredCalcIds.push(calc.id);
      continue;
    }

    // Rule R4: Unlinked exploratory calculation may remain optional
    ignoredOptionalCalcIds.push(calc.id);
  }

  const allActiveTargetIds = activeTargets
    .map((t) => t.id)
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
  const coveredTargetIds = allActiveTargetIds.filter((id) => coveredTargetSet.has(id));
  const uncoveredTargetIds = allActiveTargetIds.filter((id) => !coveredTargetSet.has(id));

  return {
    requiredCalcIds,
    ignoredOptionalCalcIds,
    coveredTargetIds,
    uncoveredTargetIds,
    ambiguousCalcIds,
    warnings,
  };
}

/**
 * Validates independent Reviewer output strictly without trusting prose wording.
 * Distinguishes: valid_pass, valid_issues, valid_inconsistent, skipped, failed, malformed, incomplete.
 */
export function validateReviewerAuditOutcome(params: {
  reviewRaw: Record<string, unknown> | null;
  reviewerSkipped: boolean;
  reviewerError?: string | null;
}): ReviewerValidationResult {
  const { reviewRaw, reviewerSkipped, reviewerError } = params;

  if (reviewerSkipped) {
    return {
      outcome: 'skipped',
      valid: false,
      criticalIssues: [],
      warningIssues: [],
      reason: 'Independent Reviewer audit was skipped (e.g., call cap or upstream short-circuit).',
    };
  }
  if (reviewerError) {
    return {
      outcome: 'failed',
      valid: false,
      criticalIssues: [],
      warningIssues: [],
      reason: `Independent Reviewer audit failed: ${reviewerError}`,
    };
  }
  if (!reviewRaw || typeof reviewRaw !== 'object') {
    return {
      outcome: 'malformed',
      valid: false,
      criticalIssues: [],
      warningIssues: [],
      reason: 'Independent Reviewer returned null or non-object payload.',
    };
  }

  const verdict = reviewRaw.verdict;
  if (verdict !== 'PASS' && verdict !== 'ISSUES') {
    return {
      outcome: 'malformed',
      valid: false,
      criticalIssues: [],
      warningIssues: [],
      reason: `Independent Reviewer returned invalid verdict "${String(verdict)}".`,
    };
  }
  if (!Array.isArray(reviewRaw.issues) || !Array.isArray(reviewRaw.missingChecks)) {
    return {
      outcome: 'malformed',
      valid: false,
      criticalIssues: [],
      warningIssues: [],
      reason: 'Independent Reviewer payload missing required issues[] or missingChecks[] arrays.',
    };
  }

  const summary = typeof reviewRaw.summary === 'string' ? reviewRaw.summary.trim() : '';
  if (!summary) {
    return {
      outcome: 'incomplete',
      valid: false,
      criticalIssues: [],
      warningIssues: [],
      reason: 'Independent Reviewer payload missing non-empty summary.',
    };
  }

  const criticalIssues: ReviewIssue[] = [];
  const warningIssues: ReviewIssue[] = [];
  for (const rawItem of reviewRaw.issues) {
    if (!rawItem || typeof rawItem !== 'object') {
      return {
        outcome: 'incomplete',
        valid: false,
        criticalIssues: [],
        warningIssues: [],
        reason: 'Independent Reviewer issue entry is not a valid object.',
      };
    }
    const item = rawItem as Record<string, unknown>;
    const sev = typeof item.severity === 'string' ? item.severity : '';
    const cat = typeof item.category === 'string' ? item.category : '';
    const desc = typeof item.description === 'string' ? item.description.trim() : '';
    if (!VALID_SEVERITIES.has(sev) || !VALID_CATEGORIES.has(cat) || !desc) {
      return {
        outcome: 'incomplete',
        valid: false,
        criticalIssues: [],
        warningIssues: [],
        reason: 'Independent Reviewer issue entry is missing valid severity, category, or description.',
      };
    }
    const normalized: ReviewIssue = {
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `rev_${criticalIssues.length + warningIssues.length + 1}`,
      severity: sev as 'critical' | 'warning',
      category: cat as ReviewIssue['category'],
      ...(typeof item.targetId === 'string' && item.targetId.trim() ? { targetId: item.targetId.trim() } : {}),
      description: desc,
      suggestedFix: typeof item.suggestedFix === 'string' ? item.suggestedFix : '',
    };
    if (normalized.severity === 'critical') criticalIssues.push(normalized);
    else warningIssues.push(normalized);
  }

  // Enforce critical objections even if Reviewer inconsistently returned verdict: 'PASS'
  if (verdict === 'PASS' && criticalIssues.length > 0) {
    return {
      outcome: 'valid_inconsistent',
      valid: true,
      criticalIssues,
      warningIssues,
      reason: 'Reviewer returned PASS alongside critical severity issue(s); critical issue enforced.',
    };
  }

  return {
    outcome: verdict === 'PASS' ? 'valid_pass' : 'valid_issues',
    valid: true,
    criticalIssues,
    warningIssues,
  };
}

/**
 * Derives an individual calculation's FindingStatus via enforceFindingStatusTransition().
 * - Computed with no critical sanity issue -> 'calculated' (even if checkStatus === 'fail')
 * - Blocked (missing/unknown input) -> 'proposed' (NOT rejected)
 * - Error or critical sanity issue -> 'rejected'
 */
export function deriveCalculationFindingStatus(
  calc: Phase2Calculation,
  sanityIssues: AuditIssue[]
): FindingStatus {
  const hasCriticalSanity = sanityIssues.some(
    (i) => i.severity === 'critical' && i.targetId === calc.id
  );
  if (calc.status === 'error' || hasCriticalSanity) {
    return enforceFindingStatusTransition({
      requestedStatus: 'rejected',
      actorCategory: 'deterministic_code',
      evidence: { hasRejectionRecord: true },
    }).acceptedStatus;
  }
  if (calc.status === 'computed') {
    return enforceFindingStatusTransition({
      requestedStatus: 'calculated',
      actorCategory: 'deterministic_code',
      evidence: { hasCodeCalcResult: true },
    }).acceptedStatus;
  }
  // Blocked or pending stays 'proposed' — incomplete data is not a disproof.
  return enforceFindingStatusTransition({
    requestedStatus: 'proposed',
    actorCategory: 'deterministic_code',
    evidence: {},
  }).acceptedStatus;
}

/**
 * Pure, deterministic post-audit Phase 2 decision gate.
 * Runs AFTER mathjs execution, independent Reviewer audit, and auditCalculationsSanity().
 * Cannot be bypassed by LLM prose wording.
 */
export function evaluatePhase2DecisionGate(input: DecisionGateInput): DecisionGateResult {
  const {
    candidateVerdict,
    calculations,
    activeTargets,
    reviewRaw,
    reviewerSkipped,
    reviewerError,
    safetyAssessmentRaw,
    safetyAssessmentSkipped,
    safetyAssessmentError,
    currentEvidenceFingerprint,
    priorSafetyState,
    sanityIssues,
    routing,
    dispatchedRoles,
    decidedAt,
  } = input;

  const currentFailCount =
    typeof input.currentFailCount === 'number' && Number.isFinite(input.currentFailCount)
      ? Math.max(0, Math.floor(input.currentFailCount))
      : 0;

  const reqClass = classifyCalculationRequirements(calculations, activeTargets);
  const revCheck = validateReviewerAuditOutcome({ reviewRaw, reviewerSkipped, reviewerError });

  // Build completedAssessments honestly: only add 'chief_reviewer' if output passed validation
  const completedSet = new Set<string>(input.completedAssessments);
  if (revCheck.valid) {
    completedSet.add('chief_reviewer');
  } else {
    completedSet.delete('chief_reviewer');
  }
  const completedAssessments = Array.from(completedSet);

  const calculationFindingStatuses: Record<string, FindingStatus> = {};
  for (const calc of calculations) {
    calculationFindingStatuses[calc.id] = deriveCalculationFindingStatus(calc, sanityIssues);
  }

  const blockers: Phase2DecisionBlocker[] = [];
  const warnings = [...reqClass.warnings];
  const warningIssueIds: string[] = [
    ...revCheck.warningIssues.map((i) => i.id),
    ...sanityIssues.filter((i) => i.severity !== 'critical').map((i) => i.id),
  ];

  // 1. Domain / DesignOS boundary blockers
  if (routing.status === 'designos_owned') {
    blockers.push({
      code: 'designos_handoff_pending',
      source: 'domain_router',
      reason: routing.reason,
    });
  } else if (routing.status === 'unsupported') {
    blockers.push({
      code: 'domain_unsupported',
      source: 'domain_router',
      reason: routing.reason,
    });
  } else {
    // 2. Calculation coverage & status checks
    if (calculations.length === 0 || reqClass.requiredCalcIds.length === 0) {
      blockers.push({
        code: 'no_required_checks',
        source: 'system',
        reason: 'No required target-bearing calculation has been executed in code.',
      });
    }
    for (const targetId of reqClass.uncoveredTargetIds) {
      blockers.push({
        code: 'uncovered_active_target',
        source: 'system',
        refId: targetId,
        reason: `Active project target "${targetId}" is not covered by any required calculation.`,
      });
    }

    const reqSet = new Set(reqClass.requiredCalcIds);
    for (const calc of calculations) {
      if (!reqSet.has(calc.id)) continue;
      if (calc.status === 'error' || calc.status === 'pending') {
        blockers.push({
          code: 'calc_error',
          source: 'mathjs',
          refId: calc.id,
          reason: `Required calculation "${calc.title}" did not complete validly (status: ${calc.status}).`,
        });
      } else if (calc.status === 'blocked') {
        blockers.push({
          code: 'calc_blocked',
          source: 'mathjs',
          refId: calc.id,
          reason: `Required calculation "${calc.title}" is blocked on missing/unknown input(s).`,
        });
      } else if (calc.checkStatus === 'fail') {
        blockers.push({
          code: 'calc_fail',
          source: 'mathjs',
          refId: calc.id,
          reason: `Required calculation "${calc.title}" failed its target check.`,
        });
      }
    }
  }

  // 3. Independent Reviewer audit checks (for non-short-circuit paths)
  if (routing.status !== 'designos_owned' && routing.status !== 'unsupported') {
    if (revCheck.outcome === 'skipped') {
      blockers.push({
        code: 'reviewer_missing',
        source: 'chief_reviewer',
        reason: revCheck.reason ?? 'Independent Reviewer audit was skipped.',
      });
    } else if (revCheck.outcome === 'failed') {
      blockers.push({
        code: 'reviewer_failed',
        source: 'chief_reviewer',
        reason: revCheck.reason ?? 'Independent Reviewer audit failed.',
      });
    } else if (revCheck.outcome === 'malformed') {
      blockers.push({
        code: 'reviewer_malformed',
        source: 'chief_reviewer',
        reason: revCheck.reason ?? 'Independent Reviewer audit output was malformed.',
      });
    } else if (revCheck.outcome === 'incomplete') {
      blockers.push({
        code: 'reviewer_incomplete',
        source: 'chief_reviewer',
        reason: revCheck.reason ?? 'Independent Reviewer audit output was incomplete.',
      });
    }

    for (const issue of revCheck.criticalIssues) {
      blockers.push({
        code: 'reviewer_critical',
        source: 'chief_reviewer',
        refId: issue.id,
        reason: issue.description,
      });
    }
  }

  // 4. Deterministic calculation sanity critical errors
  for (const issue of sanityIssues) {
    if (issue.severity === 'critical') {
      blockers.push({
        code: 'reviewer_critical',
        source: 'calculation_auditor',
        refId: issue.id,
        reason: issue.description,
      });
    }
  }

  // 5. Safety-triggered hazard assessment enforcement
  // Strictly separates specialist execution success (`completed`) from safety approval (`completed_pass` vs `completed_critical`).
  // Resolution requires updated engineering evidence and reassessment — Lead prose alone cannot clear safety blockers.
  const safetyTriggered = routing.safety.triggered;
  const isNonCheckRefusalRoute = routing.status === 'designos_owned' || routing.status === 'unsupported';
  const hasExplicitSafetyInput =
    safetyAssessmentRaw !== undefined ||
    safetyAssessmentSkipped !== undefined ||
    Boolean(safetyAssessmentError);
  const hasCriticalSafetyIssue = revCheck.criticalIssues.some((i) => i.category === 'risk');

  let safetyCompleted = false;
  let safetyExecutionStatus: Phase2DecisionGateRecord['safety']['executionStatus'] = 'not_triggered';
  let safetyAssessmentOutcome: Phase2DecisionGateRecord['safety']['assessmentOutcome'] = 'not_triggered';
  let safetyHighRiskCount = 0;
  let safetyRequiredDataCount = 0;
  let safetyStatus: Phase2DecisionGateRecord['safety']['status'] = 'not_triggered';
  const priorUnresolvedRiskCount =
    priorSafetyState && priorSafetyState.unresolvedRiskCount > 0
      ? priorSafetyState.unresolvedRiskCount
      : 0;
  let safetyResolutionStatus: Phase2DecisionGateRecord['safety']['resolutionStatus'] =
    priorUnresolvedRiskCount > 0 ? 'retained_unresolved' : 'none';

  if (safetyTriggered && !isNonCheckRefusalRoute) {
    if (hasExplicitSafetyInput) {
      const safetyCheck = validateSafetyAssessmentOutcome({
        raw: safetyAssessmentRaw,
        skipped: safetyAssessmentSkipped,
        error: safetyAssessmentError,
      });
      safetyExecutionStatus = safetyCheck.executionStatus;
      safetyAssessmentOutcome = safetyCheck.outcome;
      safetyHighRiskCount = safetyCheck.highRisks.length;
      safetyRequiredDataCount = safetyCheck.dataNeeded.length;

      if (safetyCheck.valid) {
        safetyCompleted = true;
        completedSet.add('controls_safety');
        if (safetyCheck.outcome === 'valid_high_risk') {
          safetyStatus = 'completed_critical';
          safetyResolutionStatus = priorUnresolvedRiskCount > 0 ? 'retained_unresolved' : 'none';
          for (const hr of safetyCheck.highRisks) {
            blockers.push({
              code: 'safety_unresolved_critical',
              source: 'controls_safety',
              refId: hr.id,
              reason: `${hr.risk} (${hr.mechanism})`,
            });
          }
        } else if (priorUnresolvedRiskCount > 0) {
          // Evidence-backed clearance rule: a fresh valid_clear assessment alone does NOT
          // clear previously identified critical safety blockers. All three must hold:
          // (1) valid_clear reassessment (satisfied here),
          // (2) changed engineering evidence fingerprint,
          // (3) valid independent Reviewer audit with zero critical objections.
          const evidenceChanged = Boolean(
            currentEvidenceFingerprint &&
              priorSafetyState?.evidenceFingerprint &&
              currentEvidenceFingerprint !== priorSafetyState.evidenceFingerprint
          );
          const reviewClean = revCheck.valid && revCheck.criticalIssues.length === 0;
          if (evidenceChanged && reviewClean) {
            safetyResolutionStatus = 'cleared_with_evidence';
            safetyStatus = 'completed_pass';
          } else {
            safetyResolutionStatus = 'retained_unresolved';
            safetyStatus = 'completed_critical';
            const missingReasons: string[] = [];
            if (!evidenceChanged) {
              missingReasons.push('underlying engineering evidence is unchanged or un-fingerprinted');
            }
            if (!reviewClean) {
              missingReasons.push(
                !revCheck.valid
                  ? `independent Reviewer audit did not complete validly (${revCheck.outcome})`
                  : 'independent Reviewer raised critical issue(s)'
              );
            }
            blockers.push({
              code: 'safety_resolution_unsubstantiated',
              source: 'system',
              reason: `Prior critical safety risk(s) (${priorUnresolvedRiskCount}) cannot be cleared by a valid_clear reassessment alone: ${missingReasons.join('; ')}.`,
            });
          }
        } else if (hasCriticalSafetyIssue) {
          safetyStatus = 'completed_critical';
        } else {
          safetyStatus = 'completed_pass';
        }
      } else {
        // Never report completed simply because controls_safety was recommended or dispatched.
        completedSet.delete('controls_safety');
        if (safetyCheck.executionStatus === 'failed') {
          safetyStatus = 'assessment_failed';
          blockers.push({
            code: 'safety_assessment_failed',
            source: 'controls_safety',
            reason: safetyCheck.reason ?? 'Controls & Safety specialist execution failed.',
          });
        } else if (
          safetyCheck.executionStatus === 'malformed' ||
          safetyCheck.executionStatus === 'incomplete'
        ) {
          safetyStatus = 'assessment_incomplete';
          blockers.push({
            code: 'safety_assessment_incomplete',
            source: 'controls_safety',
            reason: safetyCheck.reason ?? 'Controls & Safety assessment output was incomplete or malformed.',
          });
        } else {
          safetyStatus = 'pending_assessment';
          blockers.push({
            code: 'safety_assessment_pending',
            source: 'system',
            reason: safetyCheck.reason ?? 'Safety hazard triggers detected; Controls & Safety assessment is pending or skipped.',
          });
        }
      }
    } else {
      // Backward-compatible path when callers pass completedAssessments directly without raw safety payload.
      safetyCompleted = completedSet.has('controls_safety');
      if (!safetyCompleted) {
        safetyExecutionStatus = 'pending';
        safetyAssessmentOutcome = 'pending';
        safetyStatus = 'pending_assessment';
        blockers.push({
          code: 'safety_assessment_pending',
          source: 'system',
          reason: 'Safety hazard triggers detected; Controls & Safety assessment has not been invoked and evaluated.',
        });
      } else {
        safetyExecutionStatus = 'completed';
        safetyAssessmentOutcome = hasCriticalSafetyIssue ? 'valid_high_risk' : 'valid_clear';
        safetyStatus = hasCriticalSafetyIssue ? 'completed_critical' : 'completed_pass';
      }
    }
  } else if (safetyTriggered) {
    safetyExecutionStatus = 'skipped';
    safetyAssessmentOutcome = 'skipped';
    safetyStatus = 'pending_assessment';
  }

  const finalCompletedAssessments = Array.from(completedSet);

  // 6. Final verdict & verdictStatus precedence
  let finalVerdict: 'GO' | 'CHANGE' | 'STOP' = candidateVerdict;
  let overridden = false;
  let verdictStatus: Phase2VerdictStatus;
  let findingStatus: FindingStatus;

  const hasCriticalReview = blockers.some(
    (b) =>
      b.code === 'reviewer_critical' ||
      b.code === 'safety_unresolved_critical' ||
      b.code === 'safety_resolution_unsubstantiated'
  );
  const hasCalcFail = blockers.some((b) => b.code === 'calc_fail');

  if (routing.status === 'designos_owned') {
    finalVerdict = 'CHANGE';
    verdictStatus = 'designos_handoff_pending';
    overridden = candidateVerdict !== 'CHANGE';
    findingStatus = enforceFindingStatusTransition({
      requestedStatus: 'proposed',
      actorCategory: 'deterministic_code',
      evidence: {},
    }).acceptedStatus;
  } else if (routing.status === 'unsupported') {
    finalVerdict = 'CHANGE';
    verdictStatus = 'unsupported_domain';
    overridden = candidateVerdict !== 'CHANGE';
    findingStatus = enforceFindingStatusTransition({
      requestedStatus: 'proposed',
      actorCategory: 'deterministic_code',
      evidence: {},
    }).acceptedStatus;
  } else if (candidateVerdict === 'STOP') {
    finalVerdict = 'STOP';
    verdictStatus = 'concept_stopped';
    findingStatus = hasCriticalReview
      ? enforceFindingStatusTransition({
          requestedStatus: 'rejected',
          actorCategory: 'deterministic_code',
          evidence: { hasRejectionRecord: true },
        }).acceptedStatus
      : enforceFindingStatusTransition({
          requestedStatus: 'proposed',
          actorCategory: 'deterministic_code',
          evidence: {},
        }).acceptedStatus;
  } else if (blockers.length > 0) {
    finalVerdict = 'CHANGE';
    overridden = candidateVerdict === 'GO';
    if (hasCriticalReview) {
      verdictStatus = 'rejected_by_review';
      findingStatus = enforceFindingStatusTransition({
        requestedStatus: 'rejected',
        actorCategory: 'deterministic_code',
        evidence: { hasRejectionRecord: true },
      }).acceptedStatus;
    } else if (hasCalcFail) {
      verdictStatus = 'failed_target';
      findingStatus = enforceFindingStatusTransition({
        requestedStatus: 'proposed',
        actorCategory: 'deterministic_code',
        evidence: {},
      }).acceptedStatus;
    } else {
      verdictStatus = 'blocked_pending_data';
      findingStatus = enforceFindingStatusTransition({
        requestedStatus: 'proposed',
        actorCategory: 'deterministic_code',
        evidence: {},
      }).acceptedStatus;
    }
  } else if (candidateVerdict === 'CHANGE') {
    finalVerdict = 'CHANGE';
    verdictStatus = 'lead_change_recommended';
    overridden = false;
    findingStatus = enforceFindingStatusTransition({
      requestedStatus: 'proposed',
      actorCategory: 'deterministic_code',
      evidence: {},
    }).acceptedStatus;
  } else {
    finalVerdict = 'GO';
    verdictStatus = 'verified_go';
    findingStatus = enforceFindingStatusTransition({
      requestedStatus: 'verified',
      actorCategory: 'deterministic_code',
      evidence: { hasIndependentAuditPass: true },
    }).acceptedStatus;
  }

  // 7. Compute failCount and needsStudentDecision strictly AFTER final gate verdict.
  // Non-concept routing refusals (DesignOS-owned / unsupported domain) do not consume concept failure attempts.
  const isNonCheckRefusal = routing.status === 'designos_owned' || routing.status === 'unsupported';
  const nextFailCount = isNonCheckRefusal
    ? currentFailCount
    : finalVerdict === 'GO'
      ? 0
      : currentFailCount + 1;
  const needsStudentDecision = !isNonCheckRefusal && nextFailCount >= 3 && finalVerdict !== 'GO';

  const overrideSummaryPrefix = overridden
    ? `[Decision Gate: candidate ${candidateVerdict} overridden to ${finalVerdict} (${verdictStatus}) — ${blockers
        .slice(0, 3)
        .map((b) => b.code)
        .join(', ')}] `
    : undefined;

  return {
    finalVerdict,
    verdictStatus,
    findingStatus,
    overridden,
    overrideSummaryPrefix,
    nextFailCount,
    needsStudentDecision,
    calculationFindingStatuses,
    reviewerOutcome: revCheck.outcome,
    reviewerValid: revCheck.valid,
    record: {
      originalLeadVerdict: candidateVerdict,
      finalVerdict,
      verdictStatus,
      overridden,
      findingStatus,
      reviewerOutcome: revCheck.outcome,
      blockers,
      warnings,
      requiredCalcIds: reqClass.requiredCalcIds,
      ignoredOptionalCalcIds: reqClass.ignoredOptionalCalcIds,
      coveredTargetIds: reqClass.coveredTargetIds,
      uncoveredTargetIds: reqClass.uncoveredTargetIds,
      warningIssueIds,
      recommendedRoles: routing.recommendedRoles,
      dispatchedRoles,
      completedAssessments: finalCompletedAssessments,
      safety: {
        triggered: safetyTriggered,
        assessmentRequired: safetyTriggered,
        assessmentCompleted: safetyCompleted,
        executionStatus: safetyExecutionStatus,
        assessmentOutcome: safetyAssessmentOutcome,
        highRiskCount: safetyHighRiskCount,
        requiredDataCount: safetyRequiredDataCount,
        ...(currentEvidenceFingerprint ? { evidenceFingerprint: currentEvidenceFingerprint } : {}),
        ...(priorUnresolvedRiskCount > 0 ? { priorUnresolvedRiskCount } : {}),
        resolutionStatus: safetyResolutionStatus,
        status: safetyStatus,
      },
      decidedAt,
    },
  };
}
