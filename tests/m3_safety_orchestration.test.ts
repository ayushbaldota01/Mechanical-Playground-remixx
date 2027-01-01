import { describe, expect, it } from 'vitest';
import {
  buildStructuredSafetyHazardNodes,
  computeEngineeringEvidenceFingerprint,
  validateSafetyAssessmentOutcome,
} from '../server/safetyAssessment.ts';
import { buildRoleContext, evaluatePhase2ContextIntegrity } from '../server/contextBuilder.ts';
import { loadRoleInstruction } from '../server/brainLoader.ts';
import { evaluatePhase2DecisionGate } from '../server/decisionGate.ts';
import { classifyEngineeringDomain } from '../server/domainRouter.ts';
import type { ContextProjectInput, ContextProjectNode } from '../server/contextBuilder.ts';
import type { Phase2Calculation } from '../src/types/project.ts';

const FIXED_TIME = '2026-12-30T17:30:00.000Z';

function makeVesselProject(): ContextProjectInput {
  return {
    id: 'v3_fuel_vessel',
    title: 'Heated Pressurized Fuel Vessel',
    brief: {
      rawIdea: 'Evaluate heat transfer and hoop stress in a heated pressurized flammable fuel vessel with a pressure relief valve.',
      problem: 'Contain heated pressurized flammable fuel safely while managing thermal load and wall stress.',
      primaryFunction: 'Store heated fuel under internal pressure without yielding or runaway thermal hazard.',
      domain: 'Thermo-structural pressure vessel design',
    },
    nodes: [
      {
        id: 't_hoop',
        type: 'target',
        title: 'Max hoop stress',
        summary: 'Keep thin-wall hoop stress <= 140 MPa',
        value: '140',
        unit: 'MPa',
        basis: 'user_provided',
      },
    ],
  };
}

function makeBeamProject(): ContextProjectInput {
  return {
    id: 'v2_beam',
    title: '1018 Steel Cantilever Beam',
    brief: {
      rawIdea: 'Check bending stress and tip deflection for a 1018 steel rectangular cantilever beam.',
      problem: 'Verify bending stress stays below allowable limit.',
      primaryFunction: 'Carry vertical tip load over 0.5 m span.',
      domain: 'Structural mechanics',
    },
    nodes: [
      {
        id: 't_hoop',
        type: 'target',
        title: 'Max bending stress',
        summary: 'Keep bending stress <= 120 MPa',
        value: '120',
        unit: 'MPa',
        basis: 'user_provided',
      },
    ],
  };
}

function makePassingCalc(targetId = 't_hoop', unit = 'MPa'): Phase2Calculation {
  return {
    id: 'c_pass',
    title: 'Stress check',
    purpose: 'Verify allowable stress',
    domain: 'structural_mechanics',
    formula: 'P * r / t',
    resultUnit: unit,
    inputs: [],
    comparison: '<=',
    targetValue: '140',
    targetUnit: unit,
    targetLabel: 'Max stress',
    targetId,
    status: 'computed',
    computedValue: 120,
    computedDisplay: `120 ${unit}`,
    checkStatus: 'pass',
    marginPercent: 14.3,
  };
}

function makePassReview(): Record<string, unknown> {
  return {
    verdict: 'PASS',
    summary: 'Independent audit passed.',
    issues: [],
    missingChecks: [],
  };
}

function makeSafetyPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    lane: 'cad_design',
    summary: 'Hazard review assessed overpressure, flammability, and thermal runaway. Safe-state requires passive relief valve and fail-safe heater cutoff.',
    keyQuestions: ['What is the exact fuel flash point and boiling point?'],
    dataNeeded: [
      {
        item: 'Relief valve set pressure',
        expectedUnit: 'MPa',
        whyNeeded: 'Verify overpressure protection below shell yield limit.',
      },
    ],
    risks: [
      {
        risk: 'Flammable vapor ignition above flash point',
        mechanism: 'Heated wall exceeding fuel flash point with leak or spark source',
        severity: 'high',
      },
    ],
    ...overrides,
  };
}

describe('M3.1 — Controlled Controls & Safety Specialist Execution', () => {
  it('S1: safety triggered and skipped/pending prevents GO and omits controls_safety from completedAssessments', () => {
    const project = makeVesselProject();
    const routing = classifyEngineeringDomain(project);
    const activeTargets = project.nodes as ContextProjectNode[];

    const skippedGate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [makePassingCalc()],
      activeTargets,
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      safetyAssessmentRaw: null,
      safetyAssessmentSkipped: true,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['engineering_analyst', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['engineering_analyst', 'chief_engineer'],
      currentFailCount: 0,
      decidedAt: FIXED_TIME,
    });

    expect(skippedGate.finalVerdict).toBe('CHANGE');
    expect(skippedGate.overridden).toBe(true);
    expect(skippedGate.record.safety.triggered).toBe(true);
    expect(skippedGate.record.safety.assessmentCompleted).toBe(false);
    expect(skippedGate.record.safety.executionStatus).toBe('skipped');
    expect(skippedGate.record.safety.assessmentOutcome).toBe('skipped');
    expect(skippedGate.record.safety.status).toBe('pending_assessment');
    expect(skippedGate.record.completedAssessments).not.toContain('controls_safety');
    expect(skippedGate.record.blockers.some((b) => b.code === 'safety_assessment_pending')).toBe(true);
  });

  it('S2: safety specialist execution failure records failed status and blocks GO', () => {
    const project = makeVesselProject();
    const routing = classifyEngineeringDomain(project);
    const activeTargets = project.nodes as ContextProjectNode[];

    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [makePassingCalc()],
      activeTargets,
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      safetyAssessmentRaw: null,
      safetyAssessmentSkipped: false,
      safetyAssessmentError: 'Upstream timeout during controls_safety call',
      sanityIssues: [],
      routing,
      dispatchedRoles: ['engineering_analyst', 'controls_safety', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['engineering_analyst', 'chief_engineer'],
      currentFailCount: 0,
      decidedAt: FIXED_TIME,
    });

    expect(gate.finalVerdict).toBe('CHANGE');
    expect(gate.record.dispatchedRoles).toContain('controls_safety');
    expect(gate.record.completedAssessments).not.toContain('controls_safety');
    expect(gate.record.safety.assessmentCompleted).toBe(false);
    expect(gate.record.safety.executionStatus).toBe('failed');
    expect(gate.record.safety.status).toBe('assessment_failed');
    expect(gate.record.blockers.some((b) => b.code === 'safety_assessment_failed')).toBe(true);
  });

  it('S3: malformed and incomplete safety payloads block GO and never count as completed', () => {
    const project = makeVesselProject();
    const routing = classifyEngineeringDomain(project);
    const activeTargets = project.nodes as ContextProjectNode[];

    const malformed = validateSafetyAssessmentOutcome({ raw: { summary: 'only summary' } });
    expect(malformed.executionStatus).toBe('malformed');
    expect(malformed.valid).toBe(false);

    const incompleteEmptySummary = validateSafetyAssessmentOutcome({
      raw: makeSafetyPayload({ summary: '   ' }),
    });
    expect(incompleteEmptySummary.executionStatus).toBe('incomplete');
    expect(incompleteEmptySummary.valid).toBe(false);

    const incompleteBadSeverity = validateSafetyAssessmentOutcome({
      raw: makeSafetyPayload({
        risks: [{ risk: 'Overpressure', mechanism: 'Valve stuck', severity: 'severe' }],
      }),
    });
    expect(incompleteBadSeverity.executionStatus).toBe('incomplete');
    expect(incompleteBadSeverity.valid).toBe(false);

    for (const badRaw of [
      { summary: 'missing arrays' },
      makeSafetyPayload({ summary: '' }),
      makeSafetyPayload({ risks: [{ risk: 'Burst', mechanism: 'Overpressure', severity: 'invalid' }] }),
    ]) {
      const gate = evaluatePhase2DecisionGate({
        candidateVerdict: 'GO',
        calculations: [makePassingCalc()],
        activeTargets,
        reviewRaw: makePassReview(),
        reviewerSkipped: false,
        safetyAssessmentRaw: badRaw,
        safetyAssessmentSkipped: false,
        sanityIssues: [],
        routing,
        dispatchedRoles: ['engineering_analyst', 'controls_safety', 'chief_engineer', 'chief_reviewer'],
        completedAssessments: ['engineering_analyst', 'chief_engineer'],
        currentFailCount: 0,
        decidedAt: FIXED_TIME,
      });
      expect(gate.finalVerdict).toBe('CHANGE');
      expect(gate.record.completedAssessments).not.toContain('controls_safety');
      expect(gate.record.safety.assessmentCompleted).toBe(false);
      expect(gate.record.safety.status).toBe('assessment_incomplete');
      expect(gate.record.blockers.some((b) => b.code === 'safety_assessment_incomplete')).toBe(true);
    }
  });

  it('S4: completed safety assessment with high-severity risk stays completed but STILL blocks GO', () => {
    const project = makeVesselProject();
    const routing = classifyEngineeringDomain(project);
    const activeTargets = project.nodes as ContextProjectNode[];

    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [makePassingCalc()],
      activeTargets,
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      safetyAssessmentRaw: makeSafetyPayload(),
      safetyAssessmentSkipped: false,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['engineering_analyst', 'controls_safety', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['engineering_analyst', 'chief_engineer'],
      currentFailCount: 0,
      decidedAt: FIXED_TIME,
    });

    // Execution succeeded...
    expect(gate.record.completedAssessments).toContain('controls_safety');
    expect(gate.record.safety.assessmentCompleted).toBe(true);
    expect(gate.record.safety.executionStatus).toBe('completed');
    // ...but safety approval MUST still block GO!
    expect(gate.record.safety.assessmentOutcome).toBe('valid_high_risk');
    expect(gate.record.safety.status).toBe('completed_critical');
    expect(gate.record.safety.highRiskCount).toBe(1);
    expect(gate.finalVerdict).toBe('CHANGE');
    expect(gate.overridden).toBe(true);
    expect(gate.verdictStatus).toBe('rejected_by_review');
    expect(gate.findingStatus).toBe('rejected');
    expect(gate.record.blockers.some((b) => b.code === 'safety_unresolved_critical' && b.source === 'controls_safety')).toBe(true);
  });

  it('S5: reassessment after updated evidence returning only low/medium risks clears safety blocker and allows GO', () => {
    const project = makeVesselProject();
    const routing = classifyEngineeringDomain(project);
    const activeTargets = project.nodes as ContextProjectNode[];

    const clearedPayload = makeSafetyPayload({
      summary: 'Updated design adds verified ASME-rated relief valve, thermal fuse, and wall temperature below flash point. Residual risk is medium/low.',
      dataNeeded: [],
      risks: [
        {
          risk: 'Sensor drift requiring periodic calibration',
          mechanism: 'Thermocouple drift over thermal cycles',
          severity: 'medium',
        },
      ],
    });

    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [makePassingCalc()],
      activeTargets,
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      safetyAssessmentRaw: clearedPayload,
      safetyAssessmentSkipped: false,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['engineering_analyst', 'controls_safety', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['engineering_analyst', 'chief_engineer'],
      currentFailCount: 1,
      decidedAt: FIXED_TIME,
    });

    expect(gate.finalVerdict).toBe('GO');
    expect(gate.verdictStatus).toBe('verified_go');
    expect(gate.record.completedAssessments).toContain('controls_safety');
    expect(gate.record.safety.executionStatus).toBe('completed');
    expect(gate.record.safety.assessmentOutcome).toBe('valid_clear');
    expect(gate.record.safety.status).toBe('completed_pass');
    expect(gate.record.safety.highRiskCount).toBe(0);
    expect(gate.nextFailCount).toBe(0);
  });

  it('S6: non-safety problem skips controls_safety cleanly with not_triggered and allows GO', () => {
    const project = makeBeamProject();
    const routing = classifyEngineeringDomain(project);
    const activeTargets = project.nodes as ContextProjectNode[];

    expect(routing.safety.triggered).toBe(false);
    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: [makePassingCalc('t_hoop', 'MPa')],
      activeTargets,
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['structural_mechanics', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['structural_mechanics', 'chief_engineer'],
      currentFailCount: 0,
      decidedAt: FIXED_TIME,
    });

    expect(gate.finalVerdict).toBe('GO');
    expect(gate.record.safety.triggered).toBe(false);
    expect(gate.record.safety.executionStatus).toBe('not_triggered');
    expect(gate.record.safety.assessmentOutcome).toBe('not_triggered');
    expect(gate.record.safety.status).toBe('not_triggered');
    expect(gate.record.dispatchedRoles).not.toContain('controls_safety');
    expect(gate.record.completedAssessments).not.toContain('controls_safety');
  });

  it('S7: all 7 high-severity risks survive buildRoleContext/compactNode inside Reviewer P0_PROTECTED safetyHazardsAndConstraints under 5,000 token budget', () => {
    const sevenRisks = [
      { risk: 'Catastrophic pressure vessel rupture and fragmentation', mechanism: 'Internal pressure exceeds derated wall strength', severity: 'high' },
      { risk: 'Thermal runaway from unmitigated 1500 W heat input', mechanism: 'Heater controller welded closed drives T past 393 K', severity: 'high' },
      { risk: 'Flammable vapor fire, flash fire, or explosion (BLEVE)', mechanism: 'Vapor leak meets ignition source', severity: 'high' },
      { risk: 'Electrical ignition and shock hazard', mechanism: 'Ungrounded shell or degraded insulation near wall', severity: 'high' },
      { risk: 'Severe contact burn injury', mechanism: 'Hot wall at 393 K lacks physical guard', severity: 'high' },
      { risk: 'Toxic or hazardous fuel leak without containment', mechanism: 'Seal degradation causes spray/seepage', severity: 'high' },
      { risk: 'Single-point failure or fouling of pressure relief valve', mechanism: 'PRV sticking eliminates overpressure protection', severity: 'high' },
    ];
    const validated = validateSafetyAssessmentOutcome({
      raw: makeSafetyPayload({ risks: sevenRisks }),
    });
    expect(validated.valid).toBe(true);
    expect(validated.highRisks).toHaveLength(7);

    const packedNodes = buildStructuredSafetyHazardNodes(validated.highRisks);
    expect(packedNodes.length).toBeGreaterThanOrEqual(2);
    for (const n of packedNodes) {
      expect(n.type).toBe('constraint');
      expect(n.basis).toBe('unknown');
      expect((n.summary ?? '').length).toBeLessThanOrEqual(315);
      expect((n.summary ?? '')).not.toContain('Safe-state requires');
    }

    const project = makeVesselProject();
    const reviewerInstruction = loadRoleInstruction('reviewer');
    const revCtx = buildRoleContext({
      roleKey: 'reviewer',
      projectId: 'v3_fuel_vessel',
      project: {
        ...project,
        nodes: [...(project.nodes ?? []), ...packedNodes],
        calculations: [makePassingCalc()] as unknown as Array<Record<string, unknown>>,
        verdict: { verdict: 'CHANGE', summary: 'Blocked pending thermal and safety checks.' },
      },
      docIds: [],
      cadMetadata: [],
      systemInstruction: reviewerInstruction,
      mode: 'phase2_prove',
      extraTaskPrompt: 'Audit independently with NO persuasive agent narratives.',
    });

    const integrity = evaluatePhase2ContextIntegrity(revCtx, {
      requiredSections: ['calculations'],
      requireCandidateVerdict: true,
    });
    expect(integrity.ok).toBe(true);
    expect(revCtx.truncationReport.safeEstimatedTokens).toBeLessThanOrEqual(5_000);

    const envSafetyJson = JSON.stringify(
      (revCtx.envelope.projectState as Record<string, unknown>).safetyHazardsAndConstraints ?? []
    );
    for (const hr of validated.highRisks) {
      expect(envSafetyJson).toContain(hr.id);
    }
  });

  it('S8: fresh valid_clear reassessment with UNCHANGED engineering evidence cannot clear prior critical safety blockers', () => {
    const project = makeVesselProject();
    const routing = classifyEngineeringDomain(project);
    const activeTargets = project.nodes as ContextProjectNode[];
    const calcs = [makePassingCalc()];
    const fp = computeEngineeringEvidenceFingerprint({ project, calculations: calcs });

    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: calcs,
      activeTargets,
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      safetyAssessmentRaw: makeSafetyPayload({ risks: [], dataNeeded: [] }),
      safetyAssessmentSkipped: false,
      currentEvidenceFingerprint: fp,
      priorSafetyState: { unresolvedRiskCount: 7, evidenceFingerprint: fp },
      sanityIssues: [],
      routing,
      dispatchedRoles: ['engineering_analyst', 'controls_safety', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['engineering_analyst', 'chief_engineer'],
      currentFailCount: 1,
      decidedAt: FIXED_TIME,
    });

    expect(gate.finalVerdict).toBe('CHANGE');
    expect(gate.overridden).toBe(true);
    expect(gate.record.safety.status).toBe('completed_critical');
    expect(gate.record.safety.resolutionStatus).toBe('retained_unresolved');
    expect(gate.record.safety.priorUnresolvedRiskCount).toBe(7);
    expect(gate.record.blockers.some((b) => b.code === 'safety_resolution_unsubstantiated')).toBe(true);
  });

  it('S9: changed evidence + valid_clear still blocks GO if independent Reviewer fails, skips, or flags critical issue', () => {
    const baseProject = makeVesselProject();
    const calcs = [makePassingCalc()];
    const oldFp = computeEngineeringEvidenceFingerprint({ project: baseProject, calculations: calcs });
    const updatedProject: ContextProjectInput = {
      ...baseProject,
      nodes: [
        ...(baseProject.nodes ?? []),
        {
          id: 'c_prv',
          type: 'constraint',
          title: 'Dual relief valve',
          summary: 'Verified dual PRV set at 2.4 MPa with flare vent',
          value: '2.4',
          unit: 'MPa',
          basis: 'sourced',
        },
      ],
    };
    const newFp = computeEngineeringEvidenceFingerprint({ project: updatedProject, calculations: calcs });
    expect(newFp).not.toBe(oldFp);

    const routing = classifyEngineeringDomain(updatedProject);
    const activeTargets = (updatedProject.nodes ?? []).filter((n) => n.type === 'target');

    const skippedRevGate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: calcs,
      activeTargets,
      reviewRaw: null,
      reviewerSkipped: true,
      safetyAssessmentRaw: makeSafetyPayload({ risks: [], dataNeeded: [] }),
      safetyAssessmentSkipped: false,
      currentEvidenceFingerprint: newFp,
      priorSafetyState: { unresolvedRiskCount: 2, evidenceFingerprint: oldFp },
      sanityIssues: [],
      routing,
      dispatchedRoles: ['engineering_analyst', 'controls_safety', 'chief_engineer'],
      completedAssessments: ['engineering_analyst', 'chief_engineer'],
      currentFailCount: 1,
      decidedAt: FIXED_TIME,
    });

    expect(skippedRevGate.finalVerdict).toBe('CHANGE');
    expect(skippedRevGate.record.safety.resolutionStatus).toBe('retained_unresolved');
    expect(skippedRevGate.record.blockers.some((b) => b.code === 'safety_resolution_unsubstantiated')).toBe(true);
  });

  it('S10: changed evidence + fresh valid_clear reassessment + clean independent Reviewer clears prior critical safety blockers', () => {
    const baseProject = makeVesselProject();
    const calcs = [makePassingCalc()];
    const oldFp = computeEngineeringEvidenceFingerprint({ project: baseProject, calculations: calcs });
    const updatedProject: ContextProjectInput = {
      ...baseProject,
      nodes: [
        ...(baseProject.nodes ?? []),
        {
          id: 'c_prv',
          type: 'constraint',
          title: 'Dual relief valve & thermal fuse',
          summary: 'Verified dual PRV set at 2.4 MPa and passive thermal fuse below flash point',
          value: '2.4',
          unit: 'MPa',
          basis: 'sourced',
        },
      ],
    };
    const newFp = computeEngineeringEvidenceFingerprint({ project: updatedProject, calculations: calcs });
    const routing = classifyEngineeringDomain(updatedProject);
    const activeTargets = (updatedProject.nodes ?? []).filter((n) => n.type === 'target');

    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: calcs,
      activeTargets,
      reviewRaw: makePassReview(),
      reviewerSkipped: false,
      safetyAssessmentRaw: makeSafetyPayload({ risks: [], dataNeeded: [] }),
      safetyAssessmentSkipped: false,
      currentEvidenceFingerprint: newFp,
      priorSafetyState: { unresolvedRiskCount: 7, evidenceFingerprint: oldFp },
      sanityIssues: [],
      routing,
      dispatchedRoles: ['engineering_analyst', 'controls_safety', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['engineering_analyst', 'chief_engineer'],
      currentFailCount: 1,
      decidedAt: FIXED_TIME,
    });

    expect(gate.finalVerdict).toBe('GO');
    expect(gate.verdictStatus).toBe('verified_go');
    expect(gate.record.safety.status).toBe('completed_pass');
    expect(gate.record.safety.resolutionStatus).toBe('cleared_with_evidence');
    expect(gate.record.safety.priorUnresolvedRiskCount).toBe(7);
    expect(gate.nextFailCount).toBe(0);
  });
});
