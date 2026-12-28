import { describe, expect, it } from 'vitest';
import {
  classifyCalculationRequirements,
  deriveCalculationFindingStatus,
  evaluatePhase2DecisionGate,
  validateReviewerAuditOutcome,
} from '../server/decisionGate.ts';
import {
  classifyEngineeringDomain,
  detectDesignOsBoundary,
  detectSafetyTriggers,
} from '../server/domainRouter.ts';
import {
  normalizePhase2Calculations,
  PHASE2_PROVE_NORMALIZE_OPTIONS,
} from '../server/normalizers.ts';
import type { ContextProjectInput, ContextProjectNode } from '../server/contextBuilder.ts';
import type { Phase2Calculation } from '../src/types/project.ts';
import type { AuditIssue } from '../server/qualityAudit.ts';

const FIXED_TIME = '2026-12-27T12:00:00.000Z';

function makeCalc(overrides: Partial<Phase2Calculation> = {}): Phase2Calculation {
  return {
    id: 'calc_1',
    title: 'Pipe pressure drop',
    purpose: 'Verify Darcy-Weisbach drop',
    domain: 'thermal_fluid',
    formula: 'f * (L / D) * (rho * v^2 / 2)',
    resultUnit: 'kPa',
    inputs: [],
    comparison: '<=',
    targetValue: '50',
    targetUnit: 'kPa',
    targetLabel: 'Max pressure drop',
    targetId: 't_dp',
    status: 'computed',
    computedValue: 32.5,
    computedDisplay: '32.5 kPa',
    checkStatus: 'pass',
    marginPercent: 35,
    ...overrides,
  };
}

function makeTarget(overrides: Partial<ContextProjectNode> = {}): ContextProjectNode {
  return {
    id: 't_dp',
    type: 'target',
    title: 'Max pressure drop',
    summary: 'Pressure drop across pipe run',
    value: '50',
    unit: 'kPa',
    basis: 'user_provided',
    ...overrides,
  };
}

function makeProject(overrides: Partial<ContextProjectInput> = {}): ContextProjectInput {
  return {
    id: 'proj_test',
    title: 'Water pipe flow',
    brief: {
      rawIdea: 'Verify water pipe flow pressure drop and Reynolds number',
      problem: 'Excessive friction loss in horizontal circular pipe',
      primaryFunction: 'Deliver coolant flow within head loss target',
      domain: 'Fluid mechanics / pipe flow',
    },
    nodes: [makeTarget()],
    ...overrides,
  };
}

function makePassReview(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    verdict: 'PASS',
    summary: 'All calculations, units, and margins pass independent audit.',
    issues: [],
    missingChecks: [],
    ...overrides,
  };
}

describe('Priority 1 — Engineering Decision Safety (T1–T13)', () => {
  it('T1: active target calc marked optional and blocked stays required and blocks GO', () => {
    const target = makeTarget({ id: 't_dp' });
    const calc = makeCalc({
      id: 'c_opt_blocked',
      targetId: 't_dp',
      criticality: 'optional',
      status: 'blocked',
      checkStatus: 'none',
      computedValue: undefined,
    });
    const routing = classifyEngineeringDomain(makeProject({ nodes: [target] }));
    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [calc],
      activeTargets: [target],
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['thermal_fluid', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['thermal_fluid', 'chief_engineer'],
      currentFailCount: 0,
      decidedAt: FIXED_TIME,
    });

    expect(gate.finalVerdict).toBe('CHANGE');
    expect(gate.overridden).toBe(true);
    expect(gate.record.originalLeadVerdict).toBe('GO');
    expect(gate.verdictStatus).toBe('blocked_pending_data');
    expect(gate.record.requiredCalcIds).toContain('c_opt_blocked');
    expect(gate.record.ignoredOptionalCalcIds).not.toContain('c_opt_blocked');
    expect(gate.record.warnings).toContain('optional_flag_ignored_for_active_target:c_opt_blocked');
    expect(gate.record.blockers.some((b) => b.code === 'calc_blocked' && b.refId === 'c_opt_blocked')).toBe(true);
    expect(gate.record.uncoveredTargetIds).toContain('t_dp');
  });

  it('T2: active target covered only by optional passing calc is flagged uncovered and blocks GO', () => {
    const target = makeTarget({ id: 't_dp' });
    const optPassing = makeCalc({
      id: 'c_opt_pass',
      targetId: 't_dp',
      criticality: 'optional',
      status: 'computed',
      checkStatus: 'pass',
    });
    const routing = classifyEngineeringDomain(makeProject({ nodes: [target] }));
    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [optPassing],
      activeTargets: [target],
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['thermal_fluid', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['thermal_fluid', 'chief_engineer'],
      currentFailCount: 0,
      decidedAt: FIXED_TIME,
    });

    expect(gate.finalVerdict).toBe('CHANGE');
    expect(gate.overridden).toBe(true);
    expect(gate.record.uncoveredTargetIds).toContain('t_dp');
    expect(gate.record.blockers.some((b) => b.code === 'uncovered_active_target' && b.refId === 't_dp')).toBe(true);
  });

  it('T3: unlinked exploratory optional calc blocked/error does not block GO when active targets pass', () => {
    const target = makeTarget({ id: 't_dp' });
    const reqCalc = makeCalc({ id: 'c_req', targetId: 't_dp', status: 'computed', checkStatus: 'pass' });
    const exploratory = makeCalc({
      id: 'c_exp',
      title: 'Roughness sensitivity curiosity check',
      targetId: undefined,
      comparison: 'none',
      targetValue: '',
      targetLabel: '',
      criticality: 'optional',
      status: 'blocked',
      checkStatus: 'none',
    });
    const routing = classifyEngineeringDomain(makeProject({ nodes: [target] }));
    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [reqCalc, exploratory],
      activeTargets: [target],
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['thermal_fluid', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['thermal_fluid', 'chief_engineer'],
      currentFailCount: 1,
      decidedAt: FIXED_TIME,
    });

    expect(gate.finalVerdict).toBe('GO');
    expect(gate.verdictStatus).toBe('verified_go');
    expect(gate.findingStatus).toBe('verified');
    expect(gate.nextFailCount).toBe(0);
    expect(gate.record.ignoredOptionalCalcIds).toContain('c_exp');
    expect(gate.record.requiredCalcIds).toContain('c_req');
  });

  it('T4: ambiguous target dependency is conservatively classified as required', () => {
    const targetA = makeTarget({ id: 't_a', title: 'Flow pressure drop limit', value: '50', unit: 'kPa' });
    const targetB = makeTarget({ id: 't_b', title: 'Pipe pressure drop limit', value: '50', unit: 'kPa' });
    const blankTargetCalc = makeCalc({
      id: 'c_blank_target',
      targetId: undefined,
      comparison: '<=',
      targetValue: '',
      targetLabel: 'Unresolved limit',
      criticality: 'optional',
      status: 'blocked',
      checkStatus: 'none',
    });
    const overlapCalc = makeCalc({
      id: 'c_overlap',
      targetId: undefined,
      title: 'Pipe flow pressure drop',
      comparison: '<=',
      targetValue: '50',
      targetUnit: 'kPa',
      targetLabel: 'Pressure drop limit',
      status: 'computed',
      checkStatus: 'pass',
    });

    const cls = classifyCalculationRequirements([blankTargetCalc, overlapCalc], [targetA, targetB]);
    expect(cls.requiredCalcIds).toContain('c_blank_target');
    expect(cls.ambiguousCalcIds).toContain('c_blank_target');
    expect(cls.warnings).toContain('optional_flag_ignored_ambiguous_target:c_blank_target');
    expect(cls.requiredCalcIds).toContain('c_overlap');
    expect(cls.ambiguousCalcIds).toContain('c_overlap');
  });

  it('T5: zero calculations or zero required calculations blocks GO with no_required_checks', () => {
    const target = makeTarget({ id: 't_dp' });
    const routing = classifyEngineeringDomain(makeProject({ nodes: [target] }));
    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [],
      activeTargets: [target],
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['thermal_fluid', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['thermal_fluid', 'chief_engineer'],
      currentFailCount: 0,
      decidedAt: FIXED_TIME,
    });

    expect(gate.finalVerdict).toBe('CHANGE');
    expect(gate.overridden).toBe(true);
    expect(gate.record.blockers.some((b) => b.code === 'no_required_checks')).toBe(true);
  });

  it('T6: required calc fail/blocked/error/pending overrides Lead GO to CHANGE', () => {
    const target = makeTarget({ id: 't_dp' });
    const routing = classifyEngineeringDomain(makeProject({ nodes: [target] }));
    const cases: Array<{
      patch: Partial<Phase2Calculation>;
      expectedBlocker: string;
      expectedStatus: string;
    }> = [
      { patch: { status: 'computed', checkStatus: 'fail' }, expectedBlocker: 'calc_fail', expectedStatus: 'failed_target' },
      { patch: { status: 'blocked', checkStatus: 'none' }, expectedBlocker: 'calc_blocked', expectedStatus: 'blocked_pending_data' },
      { patch: { status: 'error', checkStatus: 'none' }, expectedBlocker: 'calc_error', expectedStatus: 'blocked_pending_data' },
      { patch: { status: 'pending', checkStatus: 'none' }, expectedBlocker: 'calc_error', expectedStatus: 'blocked_pending_data' },
    ];

    for (const tc of cases) {
      const gate = evaluatePhase2DecisionGate({
        candidateVerdict: 'GO',
        calculations: [makeCalc(tc.patch)],
        activeTargets: [target],
        reviewRaw: makePassReview(),
        reviewerSkipped: false,
        sanityIssues: [],
        routing,
        dispatchedRoles: ['thermal_fluid', 'chief_engineer', 'chief_reviewer'],
        completedAssessments: ['thermal_fluid', 'chief_engineer'],
        currentFailCount: 0,
        decidedAt: FIXED_TIME,
      });
      expect(gate.finalVerdict).toBe('CHANGE');
      expect(gate.overridden).toBe(true);
      expect(gate.record.originalLeadVerdict).toBe('GO');
      expect(gate.verdictStatus).toBe(tc.expectedStatus);
      expect(gate.record.blockers.some((b) => b.code === tc.expectedBlocker)).toBe(true);
    }
  });

  it('T7: Reviewer skipped/failed/malformed/incomplete blocks GO and omits chief_reviewer from completedAssessments', () => {
    const target = makeTarget({ id: 't_dp' });
    const routing = classifyEngineeringDomain(makeProject({ nodes: [target] }));
    const reqCalc = makeCalc({ id: 'c_ok' });

    const cases: Array<{
      name: string;
      reviewRaw: Record<string, unknown> | null;
      reviewerSkipped: boolean;
      reviewerError?: string;
      expectedOutcome: string;
      expectedBlocker: string;
    }> = [
      { name: 'skipped', reviewRaw: null, reviewerSkipped: true, expectedOutcome: 'skipped', expectedBlocker: 'reviewer_missing' },
      { name: 'failed', reviewRaw: null, reviewerSkipped: false, reviewerError: 'timeout', expectedOutcome: 'failed', expectedBlocker: 'reviewer_failed' },
      { name: 'malformed', reviewRaw: { verdict: 'MAYBE' }, reviewerSkipped: false, expectedOutcome: 'malformed', expectedBlocker: 'reviewer_malformed' },
      { name: 'incomplete', reviewRaw: { verdict: 'PASS', summary: '', issues: [], missingChecks: [] }, reviewerSkipped: false, expectedOutcome: 'incomplete', expectedBlocker: 'reviewer_incomplete' },
    ];

    for (const tc of cases) {
      const check = validateReviewerAuditOutcome({
        reviewRaw: tc.reviewRaw,
        reviewerSkipped: tc.reviewerSkipped,
        reviewerError: tc.reviewerError,
      });
      expect(check.outcome).toBe(tc.expectedOutcome);
      expect(check.valid).toBe(false);

      const gate = evaluatePhase2DecisionGate({
        candidateVerdict: 'GO',
        calculations: [reqCalc],
        activeTargets: [target],
        reviewRaw: tc.reviewRaw,
        reviewerSkipped: tc.reviewerSkipped,
        reviewerError: tc.reviewerError,
        sanityIssues: [],
        routing,
        dispatchedRoles: ['thermal_fluid', 'chief_engineer', 'chief_reviewer'],
        completedAssessments: ['thermal_fluid', 'chief_engineer'],
        currentFailCount: 0,
        decidedAt: FIXED_TIME,
      });
      expect(gate.finalVerdict).toBe('CHANGE');
      expect(gate.reviewerOutcome).toBe(tc.expectedOutcome);
      expect(gate.record.completedAssessments).not.toContain('chief_reviewer');
      expect(gate.record.blockers.some((b) => b.code === tc.expectedBlocker)).toBe(true);
    }
  });

  it('T8: Reviewer PASS with critical issue becomes valid_inconsistent and rejects verdict', () => {
    const target = makeTarget({ id: 't_dp' });
    const routing = classifyEngineeringDomain(makeProject({ nodes: [target] }));
    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [makeCalc()],
      activeTargets: [target],
      reviewRaw: makePassReview({
        verdict: 'PASS',
        issues: [
          {
            id: 'rev_crit_1',
            severity: 'critical',
            category: 'invented_value',
            description: 'Roughness assumed without source.',
            suggestedFix: 'Source standard pipe roughness.',
          },
        ],
      }),
      reviewerSkipped: false,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['thermal_fluid', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['thermal_fluid', 'chief_engineer'],
      currentFailCount: 0,
      decidedAt: FIXED_TIME,
    });

    expect(gate.reviewerOutcome).toBe('valid_inconsistent');
    expect(gate.finalVerdict).toBe('CHANGE');
    expect(gate.verdictStatus).toBe('rejected_by_review');
    expect(gate.findingStatus).toBe('rejected');
    expect(gate.record.blockers.some((b) => b.code === 'reviewer_critical' && b.refId === 'rev_crit_1')).toBe(true);
  });

  it('T9: Reviewer ISSUES with warning-only issues permits GO when all required checks pass', () => {
    const target = makeTarget({ id: 't_dp' });
    const routing = classifyEngineeringDomain(makeProject({ nodes: [target] }));
    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [makeCalc()],
      activeTargets: [target],
      reviewRaw: makePassReview({
        verdict: 'ISSUES',
        issues: [
          {
            id: 'warn_1',
            severity: 'warning',
            category: 'scope',
            description: 'Minor bends excluded from straight-pipe estimate.',
            suggestedFix: 'Add K-factor loss before detailed design.',
          },
        ],
      }),
      reviewerSkipped: false,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['thermal_fluid', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['thermal_fluid', 'chief_engineer'],
      currentFailCount: 2,
      decidedAt: FIXED_TIME,
    });

    expect(gate.reviewerOutcome).toBe('valid_issues');
    expect(gate.finalVerdict).toBe('GO');
    expect(gate.verdictStatus).toBe('verified_go');
    expect(gate.findingStatus).toBe('verified');
    expect(gate.nextFailCount).toBe(0);
    expect(gate.record.warningIssueIds).toEqual(['warn_1']);
  });

  it('T10: critical sanity issue after Reviewer PASS rejects calculation and verdict', () => {
    const target = makeTarget({ id: 't_dp' });
    const routing = classifyEngineeringDomain(makeProject({ nodes: [target] }));
    const calc = makeCalc({ id: 'c_eff', title: 'Pump efficiency', computedValue: 120, resultUnit: '%' });
    const sanityIssues: AuditIssue[] = [
      {
        id: 'sanity_eff_1',
        severity: 'critical',
        category: 'units',
        targetId: 'c_eff',
        description: 'Efficiency 120% exceeds 100% physical bound.',
        suggestedFix: 'Check dimensionless fraction.',
      },
    ];
    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [calc],
      activeTargets: [target],
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      sanityIssues,
      routing,
      dispatchedRoles: ['thermal_fluid', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['thermal_fluid', 'chief_engineer'],
      currentFailCount: 0,
      decidedAt: FIXED_TIME,
    });

    expect(gate.calculationFindingStatuses.c_eff).toBe('rejected');
    expect(gate.finalVerdict).toBe('CHANGE');
    expect(gate.verdictStatus).toBe('rejected_by_review');
    expect(gate.findingStatus).toBe('rejected');
  });

  it('T11: safety trigger without completed controls_safety assessment blocks GO', () => {
    const target = makeTarget({ id: 't_wall', title: 'Max hoop stress', summary: 'Wall hoop stress limit', value: '120', unit: 'MPa' });
    const vesselProject = makeProject({
      title: 'Heated pressurized fuel vessel',
      brief: {
        rawIdea: 'Design a heated pressurized flammable fuel vessel with relief valve',
        problem: 'Contain pressurized fuel safely at elevated temperature',
        primaryFunction: 'Store heated fuel under pressure',
        domain: 'Thermal and pressure vessel design',
      },
      nodes: [target],
    });
    const routing = classifyEngineeringDomain(vesselProject);
    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [makeCalc({ id: 'c_hoop', targetId: 't_wall', targetUnit: 'MPa', resultUnit: 'MPa' })],
      activeTargets: [target],
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['engineering_analyst', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['engineering_analyst', 'chief_engineer'],
      currentFailCount: 0,
      decidedAt: FIXED_TIME,
    });

    expect(gate.finalVerdict).toBe('CHANGE');
    expect(gate.record.safety.triggered).toBe(true);
    expect(gate.record.safety.assessmentCompleted).toBe(false);
    expect(gate.record.safety.status).toBe('pending_assessment');
    expect(gate.record.recommendedRoles).toContain('controls_safety');
    expect(gate.record.completedAssessments).not.toContain('controls_safety');
    expect(gate.record.blockers.some((b) => b.code === 'safety_assessment_pending')).toBe(true);
  });

  it('T12: FindingStatus separation via enforceFindingStatusTransition()', () => {
    expect(deriveCalculationFindingStatus(makeCalc({ status: 'blocked' }), [])).toBe('proposed');
    expect(deriveCalculationFindingStatus(makeCalc({ status: 'computed', checkStatus: 'fail' }), [])).toBe('calculated');
    expect(deriveCalculationFindingStatus(makeCalc({ status: 'error' }), [])).toBe('rejected');
    expect(
      deriveCalculationFindingStatus(makeCalc({ id: 'c_bad', status: 'computed' }), [
        {
          id: 'san_1',
          severity: 'critical',
          category: 'units',
          targetId: 'c_bad',
          description: 'Temp -300 C below absolute zero.',
          suggestedFix: 'Fix unit offset.',
        },
      ])
    ).toBe('rejected');
  });

  it('T13: pure determinism, STOP never upgraded, CHANGE not upgraded, and post-gate failCount', () => {
    const target = makeTarget({ id: 't_dp' });
    const routing = classifyEngineeringDomain(makeProject({ nodes: [target] }));

    const input = {
      candidateVerdict: 'GO' as const,
      calculations: [makeCalc({ status: 'blocked', checkStatus: 'none' })],
      activeTargets: [target],
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['thermal_fluid', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['thermal_fluid', 'chief_engineer'],
      currentFailCount: 2,
      decidedAt: FIXED_TIME,
    };
    const g1 = evaluatePhase2DecisionGate(input);
    const g2 = evaluatePhase2DecisionGate(input);
    expect(g1).toEqual(g2);
    expect(g1.nextFailCount).toBe(3);
    expect(g1.needsStudentDecision).toBe(true);

    const stopped = evaluatePhase2DecisionGate({
      ...input,
      candidateVerdict: 'STOP',
      calculations: [makeCalc({ status: 'computed', checkStatus: 'pass' })],
      currentFailCount: 0,
    });
    expect(stopped.finalVerdict).toBe('STOP');
    expect(stopped.verdictStatus).toBe('concept_stopped');

    const leadChange = evaluatePhase2DecisionGate({
      ...input,
      candidateVerdict: 'CHANGE',
      calculations: [makeCalc({ status: 'computed', checkStatus: 'pass' })],
      currentFailCount: 0,
    });
    expect(leadChange.finalVerdict).toBe('CHANGE');
    expect(leadChange.verdictStatus).toBe('lead_change_recommended');
    expect(leadChange.overridden).toBe(false);
  });

  it('normalizes optional targetId and criticality safely', () => {
    const normalized = normalizePhase2Calculations(
      [
        {
          id: 'c_norm',
          title: 'Check',
          purpose: 'Check target',
          domain: 'thermal_fluid',
          formula: '1 + 1',
          resultUnit: 'kPa',
          inputs: [],
          targetId: 't_dp',
          criticality: 'optional',
        },
        {
          id: 'c_bad_crit',
          title: 'Check 2',
          purpose: 'Check invalid criticality',
          domain: 'thermal_fluid',
          formula: '2 + 2',
          resultUnit: 'kPa',
          inputs: [],
          criticality: 'ignored_everything',
        },
      ],
      PHASE2_PROVE_NORMALIZE_OPTIONS
    );
    expect(normalized[0].targetId).toBe('t_dp');
    expect(normalized[0].criticality).toBe('optional');
    expect(normalized[1].criticality).toBeUndefined();
  });
});

describe('Priority 2 — Domain-Aware Engineering Routing (T14–T21)', () => {
  it('T14: pipe-flow Darcy-Weisbach case routes to thermal_fluid with safety.triggered false', () => {
    const pipe = makeProject({
      id: 'm28_w3_pipe',
      title: 'Horizontal circular pipe flow Darcy-Weisbach',
      brief: {
        rawIdea: 'Check Darcy-Weisbach pressure drop in a horizontal steel pipe carrying water at 20 C.',
        problem: 'Limit pressure drop below 50 kPa at target flow rate',
        primaryFunction: 'Transport cooling water with low head loss',
        domain: 'Fluid mechanics / pipe flow',
      },
      nodes: [makeTarget({ title: 'Max pressure drop', summary: 'Allowable head loss', value: '50', unit: 'kPa' })],
    });
    const routing = classifyEngineeringDomain(pipe);
    expect(routing.status).toBe('supported');
    expect(routing.proposerRoleId).toBe('thermal_fluid');
    expect(routing.safety.triggered).toBe(false);
    expect(detectSafetyTriggers(pipe).triggered).toBe(false);
  });

  it('T15: cantilever steel beam routes to structural_mechanics', () => {
    const beam = makeProject({
      title: '1018 steel cantilever beam',
      brief: {
        rawIdea: 'Check bending stress and tip deflection for a cantilever beam under point load',
        problem: 'Prevent yielding and excessive tip deflection',
        primaryFunction: 'Carry vertical tip load',
        domain: 'Structural mechanics',
      },
      nodes: [makeTarget({ id: 't_stress', title: 'Max bending stress', summary: 'Allowable bending stress', value: '120', unit: 'MPa' })],
    });
    const routing = classifyEngineeringDomain(beam);
    expect(routing.status).toBe('supported');
    expect(routing.proposerRoleId).toBe('structural_mechanics');
    expect(routing.primaryDomain).toBe('structural_mechanics');
  });

  it('T16: heated pressurized fuel vessel routes to engineering_analyst (mixed) with safety triggered', () => {
    const vessel = makeProject({
      title: 'Heated pressurized fuel vessel',
      brief: {
        rawIdea: 'Evaluate heat transfer and hoop stress in a heated pressurized flammable fuel vessel',
        problem: 'Manage thermal load and wall stress safely under internal pressure',
        primaryFunction: 'Contain heated fuel safely',
        domain: 'Thermo-structural pressure vessel design',
      },
      nodes: [makeTarget({ id: 't_hoop', title: 'Max hoop stress', summary: 'Allowable wall hoop stress', value: '140', unit: 'MPa' })],
    });
    const routing = classifyEngineeringDomain(vessel);
    expect(routing.status).toBe('mixed');
    expect(routing.proposerRoleId).toBe('engineering_analyst');
    expect(routing.safety.triggered).toBe(true);
    expect(routing.recommendedRoles).toContain('controls_safety');
  });

  it('T17: ambiguous mechanical problem routes to domain-neutral engineering_analyst', () => {
    const ambig = makeProject({
      title: 'Compact enclosure linkage',
      brief: {
        rawIdea: 'Evaluate mounting clearance and packaging trade-offs for an enclosure',
        problem: 'Fit assembly into tight envelope',
        primaryFunction: 'Hold internal mechanism securely',
        domain: 'General mechanical engineering',
      },
      nodes: [],
    });
    const routing = classifyEngineeringDomain(ambig);
    expect(routing.status).toBe('ambiguous');
    expect(routing.proposerRoleId).toBe('engineering_analyst');
  });

  it('T18: materials/corrosion request routes to engineering_analyst and only recommends materials_failure', () => {
    const mat = makeProject({
      title: 'Marine fastener galvanic corrosion',
      brief: {
        rawIdea: 'Assess alloy corrosion compatibility and coating wear in saltwater',
        problem: 'Prevent galvanic corrosion and embrittlement',
        primaryFunction: 'Maintain corrosion resistance over life',
        domain: 'Materials engineering',
      },
      nodes: [],
    });
    const routing = classifyEngineeringDomain(mat);
    expect(routing.proposerRoleId).toBe('engineering_analyst');
    expect(routing.recommendedRoles).toContain('materials_failure');
  });

  it('T19: DesignOS-only CAD/drawing/BOM/STEP/DFM request returns designos_owned with null proposer and preserves failCount', () => {
    const cadOnly = makeProject({
      title: 'Bracket CAD package',
      brief: {
        rawIdea: 'Generate a parametric CAD STEP bracket, engineering drawing, and bill of materials',
        problem: 'Need 3D model and BOM export for fabrication',
        primaryFunction: 'Produce shop drawings and STEP export',
        domain: 'CAD documentation',
      },
      nodes: [],
    });
    const boundary = detectDesignOsBoundary(cadOnly);
    expect(boundary.detected).toBe(true);
    expect(boundary.integrationPending).toBe(true);

    const routing = classifyEngineeringDomain(cadOnly);
    expect(routing.status).toBe('designos_owned');
    expect(routing.proposerRoleId).toBeNull();

    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'CHANGE',
      calculations: [],
      activeTargets: [],
      reviewRaw: null,
      reviewerSkipped: true,
      sanityIssues: [],
      routing,
      dispatchedRoles: [],
      completedAssessments: [],
      currentFailCount: 2,
      decidedAt: FIXED_TIME,
    });
    expect(gate.verdictStatus).toBe('designos_handoff_pending');
    expect(gate.nextFailCount).toBe(2);
    expect(gate.needsStudentDecision).toBe(false);
  });

  it('T20: unsupported non-mechanical RF antenna request returns unsupported with null proposer and preserves failCount', () => {
    const rf = makeProject({
      title: '2.4 GHz RF patch antenna',
      brief: {
        rawIdea: 'Design a 2.4 GHz RF patch antenna with S11 return loss below -10 dB and PCB impedance matching',
        problem: 'Achieve target S11 bandwidth on FR4 PCB layout',
        primaryFunction: 'Radiate RF signal efficiently',
        domain: 'RF electromagnetics / PCB layout',
      },
      nodes: [],
    });
    const routing = classifyEngineeringDomain(rf);
    expect(routing.status).toBe('unsupported');
    expect(routing.proposerRoleId).toBeNull();

    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'CHANGE',
      calculations: [],
      activeTargets: [],
      reviewRaw: null,
      reviewerSkipped: true,
      sanityIssues: [],
      routing,
      dispatchedRoles: [],
      completedAssessments: [],
      currentFailCount: 1,
      decidedAt: FIXED_TIME,
    });
    expect(gate.verdictStatus).toBe('unsupported_domain');
    expect(gate.nextFailCount).toBe(1);
    expect(gate.needsStudentDecision).toBe(false);
  });

  it('T21: CAD file + steel stress target routes to structural_mechanics with integrationPending true', () => {
    const hybrid = makeProject({
      title: 'Bracket stress check',
      brief: {
        rawIdea: 'Check bending stress and yield safety factor on the uploaded STEP bracket',
        problem: 'Verify bracket does not yield under load',
        primaryFunction: 'Support point load without plastic deformation',
        domain: 'Structural mechanics',
      },
      nodes: [makeTarget({ id: 't_stress', title: 'Max bending stress', summary: 'Allowable bending stress', value: '120', unit: 'MPa' })],
    });
    const routing = classifyEngineeringDomain(hybrid, [
      { fileName: 'bracket.step', format: 'STEP', units: 'mm' },
    ]);
    expect(routing.status).toBe('supported');
    expect(routing.proposerRoleId).toBe('structural_mechanics');
    expect(routing.designOsBoundary.detected).toBe(true);
    expect(routing.designOsBoundary.integrationPending).toBe(true);
  });
});
