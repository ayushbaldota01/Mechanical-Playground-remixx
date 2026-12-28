import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { all as mathAll, create as createMath } from 'mathjs';
import { evaluatePhase2Calculation } from '../src/lib/calcEngine.ts';
import {
  normalizeLeadPayload,
  normalizePhase2Calculations,
  PHASE2_PROVE_NORMALIZE_OPTIONS,
  PHASE2_RECOMPUTE_NORMALIZE_OPTIONS,
} from '../server/normalizers.ts';
import { verifyHandbookReference } from '../server/referenceData.ts';
import { auditCalculationsSanity } from '../server/qualityAudit.ts';
import {
  assessResearchEvidenceQuality,
  searchCrossref,
  type CandidateSource,
} from '../server/researcher.ts';

const unitMath = createMath(mathAll, { number: 'number', precision: 14 });
const handbookHook = (inp: {
  symbol: string;
  label: string;
  value: string;
  unit: string;
  sourceRef?: string;
  referenceId?: string;
}) =>
  verifyHandbookReference({
    ...inp,
    mathUnitConvert: (val, fromUnit, toUnit) => unitMath.unit(val, fromUnit).toNumber(toUnit),
  });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('M2.8 — D1: Explicit dimensionless targetUnit preservation', () => {
  it('preserves targetUnit: "" through normalizePhase2Calculations and rejects % vs dimensionless mismatch', () => {
    const normalized = normalizePhase2Calculations(
      [
        {
          id: 'd1_pct_dimless',
          title: 'Percent vs dimensionless',
          formula: '0.85',
          resultUnit: '%',
          comparison: '>=',
          targetValue: '0.8',
          targetUnit: '',
          inputs: [],
        },
        {
          id: 'd1_omitted',
          title: 'Omitted targetUnit inherits resultUnit',
          formula: '0.85',
          resultUnit: '%',
          comparison: '>=',
          targetValue: '80',
          inputs: [],
        },
      ],
      PHASE2_RECOMPUTE_NORMALIZE_OPTIONS
    );
    expect(normalized[0].targetUnit).toBe('');
    const evalMismatch = evaluatePhase2Calculation(normalized[0]);
    expect(evalMismatch.status).toBe('error');
    expect(evalMismatch.errorMessage).toMatch(/Target unit/i);

    expect(normalized[1].targetUnit).toBeUndefined();
    const evalInherited = evaluatePhase2Calculation(normalized[1]);
    expect(evalInherited.status).toBe('computed');
    expect(evalInherited.checkStatus).toBe('pass');
  });
});

describe('M2.8 — D4: Handbook provenance round-trip & tamper rejection', () => {
  it('re-verifies and preserves legitimate handbook provenance across recompute round-trip', () => {
    const opts = { ...PHASE2_RECOMPUTE_NORMALIZE_OPTIONS, verifyHandbookInput: handbookHook };
    const first = normalizePhase2Calculations(
      [
        {
          id: 'd4_ok',
          title: 'Water cp',
          formula: 'cp',
          resultUnit: 'J/(kg*K)',
          inputs: [
            {
              symbol: 'cp',
              label: 'Specific heat',
              value: '4.184',
              unit: 'kJ/(kg*K)',
              basis: 'handbook',
              referenceId: 'water_20',
              sourceRef: 'NIST Chemistry WebBook (1 atm)',
            },
          ],
        },
      ],
      opts
    );
    const second = normalizePhase2Calculations(first, opts);
    const inp = second[0].inputs[0];
    expect(inp.basis).toBe('sourced');
    expect(inp.provenance).toBe('handbook');
    expect(inp.findingStatus).toBe('sourced');
    expect(inp.referenceId).toBe('water_20');
    expect(inp.handbookVerification).toMatchObject({
      verified: true,
      referenceId: 'water_20',
      canonicalValue: 4184,
      canonicalUnit: 'J/(kg*K)',
    });
    expect(evaluatePhase2Calculation(second[0]).status).toBe('computed');
  });

  it('rejects tampered client-supplied handbookVerification.verified: true and blocks calculation', () => {
    const opts = { ...PHASE2_RECOMPUTE_NORMALIZE_OPTIONS, verifyHandbookInput: handbookHook };
    const tampered = normalizePhase2Calculations(
      [
        {
          id: 'd4_tampered',
          title: 'Tampered water cp',
          formula: 'cp',
          resultUnit: 'J/(kg*K)',
          inputs: [
            {
              symbol: 'cp',
              label: 'Specific heat',
              value: '9999',
              unit: 'J/(kg*K)',
              basis: 'sourced',
              provenance: 'handbook',
              findingStatus: 'sourced',
              referenceId: 'water_20',
              sourceRef: 'NIST Chemistry WebBook (1 atm)',
              handbookVerification: {
                verified: true,
                referenceId: 'water_20',
                canonicalValue: 4184,
                canonicalUnit: 'J/(kg*K)',
              },
            },
          ],
        },
      ],
      opts
    );
    const inp = tampered[0].inputs[0];
    expect(inp.basis).toBe('unknown');
    expect(inp.provenance).toBe('handbook');
    expect(inp.findingStatus).toBe('proposed');
    expect(inp.handbookVerification?.verified).toBe(false);
    expect(evaluatePhase2Calculation(tampered[0]).status).toBe('blocked');
  });

  it('fails closed when verifier hook is unavailable on a claimed handbook round-trip', () => {
    const noHook = normalizePhase2Calculations(
      [
        {
          id: 'd4_no_hook',
          title: 'No verifier hook',
          formula: 'cp',
          resultUnit: 'J/(kg*K)',
          inputs: [
            {
              symbol: 'cp',
              label: 'Specific heat',
              value: '4.184',
              unit: 'kJ/(kg*K)',
              basis: 'sourced',
              provenance: 'handbook',
              handbookVerification: { verified: true, referenceId: 'water_20' },
            },
          ],
        },
      ],
      PHASE2_PROVE_NORMALIZE_OPTIONS
    );
    const inp = noHook[0].inputs[0];
    expect(inp.basis).toBe('unknown');
    expect(inp.value).toBe('');
    expect(inp.handbookVerification?.verified).toBe(false);
  });
});

describe('M2.8 — D2 & D3: Physical sanity checks (temperature, negatives, pressure basis, signed quantities)', () => {
  it('flags sub-absolute-zero K, °C, and °F while allowing valid temperatures and thermal resistances/deltas', () => {
    const issues = auditCalculationsSanity([
      { id: 't_negK', title: 'Gas temp', expression: 'T', resultValue: -10, resultUnit: 'K' },
      { id: 't_negC', title: 'Coolant temp', expression: 'T', resultValue: -300, resultUnit: 'degC' },
      { id: 't_okC', title: 'Absolute zero C', expression: 'T', resultValue: -273.15, resultUnit: 'degC' },
      { id: 't_negF', title: 'Cryo temp', expression: 'T', resultValue: -500, resultUnit: '°F' },
      { id: 't_dT', title: 'Temperature change delta', expression: 'dT', resultValue: -15, resultUnit: 'K' },
      { id: 't_R', title: 'Thermal resistance', expression: 'R', resultValue: -2, resultUnit: '°C/W' },
    ]);
    expect(issues.some((i) => i.targetId === 't_negK' && i.severity === 'critical')).toBe(true);
    expect(issues.some((i) => i.targetId === 't_negC' && i.severity === 'critical')).toBe(true);
    expect(issues.some((i) => i.targetId === 't_negF' && i.severity === 'critical')).toBe(true);
    expect(issues.some((i) => i.targetId === 't_okC')).toBe(false);
    expect(issues.some((i) => i.targetId === 't_dT')).toBe(false);
    expect(issues.some((i) => i.targetId === 't_R')).toBe(false);
  });

  it('flags negative mass, density, and unsigned dimensions without false-positiving signed quantities', () => {
    const issues = auditCalculationsSanity([
      {
        id: 'neg_mass',
        title: 'Part mass',
        expression: 'm',
        resultValue: -2,
        resultUnit: 'kg',
        inputs: [{ symbol: 'm', label: 'Mass', value: '-2', unit: 'kg', basis: 'user_provided' }],
      },
      {
        id: 'neg_rho',
        title: 'Fluid density',
        expression: 'rho',
        resultValue: -998,
        resultUnit: 'kg/m^3',
      },
      {
        id: 'neg_dim',
        title: 'Shaft diameter',
        expression: 'd',
        resultValue: -0.05,
        resultUnit: 'm',
      },
      {
        id: 'signed_defl',
        title: 'Beam tip deflection',
        expression: 'delta',
        resultValue: -3.2,
        resultUnit: 'mm',
      },
      {
        id: 'signed_coord',
        title: 'Z coordinate',
        expression: 'z',
        resultValue: -5,
        resultUnit: 'mm',
      },
    ]);
    expect(issues.some((i) => i.targetId === 'neg_mass' && i.severity === 'critical')).toBe(true);
    expect(issues.some((i) => i.targetId === 'neg_rho' && i.severity === 'critical')).toBe(true);
    expect(issues.some((i) => i.targetId === 'neg_dim' && i.severity === 'critical')).toBe(true);
    expect(issues.some((i) => i.targetId === 'signed_defl')).toBe(false);
    expect(issues.some((i) => i.targetId === 'signed_coord')).toBe(false);
  });

  it('distinguishes valid negative gauge pressure, critical negative absolute pressure, and warning unlabeled negative pressure', () => {
    const issues = auditCalculationsSanity([
      {
        id: 'p_gauge_label',
        title: 'Pump inlet gauge suction pressure',
        expression: 'P_g',
        resultValue: -50,
        resultUnit: 'kPa',
      },
      {
        id: 'p_gauge_unit',
        title: 'Manifold pressure',
        expression: 'P',
        resultValue: -0.4,
        resultUnit: 'barg',
      },
      {
        id: 'p_abs_label',
        title: 'Tank absolute pressure',
        expression: 'P_abs',
        resultValue: -50,
        resultUnit: 'kPa',
      },
      {
        id: 'p_abs_unit',
        title: 'Chamber pressure',
        expression: 'P',
        resultValue: -10,
        resultUnit: 'bara',
      },
      {
        id: 'p_abs_input_field',
        title: 'Static calc',
        expression: 'P',
        resultValue: 100,
        resultUnit: 'kPa',
        inputs: [
          {
            symbol: 'P',
            label: 'Inlet pressure',
            value: '-20',
            unit: 'kPa',
            basis: 'user_provided',
            pressureBasis: 'absolute',
          },
        ],
      },
      {
        id: 'p_unspec',
        title: 'Pipe pressure',
        expression: 'P',
        resultValue: -50,
        resultUnit: 'kPa',
      },
    ]);
    expect(issues.some((i) => i.targetId === 'p_gauge_label')).toBe(false);
    expect(issues.some((i) => i.targetId === 'p_gauge_unit')).toBe(false);
    expect(issues.some((i) => i.targetId === 'p_abs_label' && i.severity === 'critical')).toBe(true);
    expect(issues.some((i) => i.targetId === 'p_abs_unit' && i.severity === 'critical')).toBe(true);
    expect(issues.some((i) => i.targetId === 'p_abs_input_field' && i.severity === 'critical')).toBe(true);
    expect(issues.some((i) => i.targetId === 'p_unspec' && i.severity === 'warning')).toBe(true);
  });
});

describe('M2.8 — D5 & D6: Research classification, peer-review honesty & payload fields', () => {
  it('maps Crossref book-chapter and standard records to book/standard rather than journal paper', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: {
            items: [
              {
                DOI: '10.1201/m28-book-ch',
                title: ['Turbulent Flow Darcy-Weisbach Chapter'],
                type: 'book-chapter',
                'container-title': ['Fluid Mechanics Handbook'],
                URL: 'https://doi.org/10.1201/m28-book-ch',
              },
              {
                DOI: '10.1520/m28-std',
                title: ['ASTM Standard Pipe Roughness'],
                type: 'standard',
                'container-title': ['ASTM International'],
                URL: 'https://doi.org/10.1520/m28-std',
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const items = await searchCrossref('unique_m28_crossref_type_test');
    expect(items[0].type).toBe('book');
    expect(items[0].peerReviewEvidence).toBe('unknown');
    expect(items[1].type).toBe('standard');
    expect(items[1].peerReviewEvidence).toBe('unknown');
  });

  it('separates relevantCount, abstractCompleteNonPreprintCount, venueReportedPaperCount, and confirmedPeerReviewedCount (0)', () => {
    const candidates: CandidateSource[] = [
      {
        candidateId: 'book_1',
        title: 'Darcy-Weisbach turbulent pipe flow friction factor chapter',
        authors: ['Author'],
        year: 2020,
        type: 'book',
        provider: 'crossref',
        link: 'https://example.org/book',
        doi: '10.1000/book',
        pdfUrl: '',
        readDepth: 'abstract',
        abstractText:
          'Comprehensive chapter covering turbulent pipe flow friction factor correlations and Darcy-Weisbach head loss calculations in circular steel conduits.',
        venue: 'Fluid Mechanics Handbook',
        publicationType: 'book-chapter',
        peerReviewEvidence: 'unknown',
      },
      {
        candidateId: 'paper_1',
        title: 'Experimental Darcy-Weisbach friction factor in turbulent steel pipe flow',
        authors: ['Author'],
        year: 2022,
        type: 'paper',
        provider: 'crossref',
        link: 'https://example.org/paper1',
        doi: '10.1000/paper1',
        pdfUrl: '',
        readDepth: 'abstract',
        abstractText:
          'Laboratory measurement of Darcy-Weisbach friction factor and pressure drop across turbulent Reynolds numbers in 50 mm commercial steel pipe.',
        venue: 'Journal of Fluids Engineering',
        publicationType: 'journal-article',
        peerReviewEvidence: 'venue_reported',
      },
      {
        candidateId: 'preprint_1',
        title: 'Turbulent pipe friction factor Darcy-Weisbach analysis',
        authors: ['Author'],
        year: 2024,
        type: 'preprint',
        provider: 'arxiv',
        link: 'https://arxiv.org/abs/2401.00001',
        doi: '10.48550/arXiv.2401.00001',
        pdfUrl: '',
        readDepth: 'abstract',
        abstractText:
          'Preprint studying turbulent pipe flow friction factor and Darcy-Weisbach pressure drop in circular pipes with rough walls.',
        venue: 'arXiv',
        publicationType: 'preprint',
        peerReviewEvidence: 'preprint_not_peer_reviewed',
      },
    ];
    const assessment = assessResearchEvidenceQuality(
      candidates,
      ['Darcy-Weisbach turbulent pipe friction factor'],
      'Estimate pressure drop in 50 mm steel pipe'
    );
    expect(assessment.relevantCount).toBe(3);
    expect(assessment.abstractCompleteNonPreprintCount).toBe(1);
    expect(assessment.venueReportedPaperCount).toBe(1);
    expect(assessment.confirmedPeerReviewedCount).toBe(0);
    expect(assessment.sufficient).toBe(false);
  });

  it('exposes venue, publicationType, peerReviewEvidence, and qualityAssessment in server.ts /api/research payload', () => {
    const src = fs.readFileSync('server.ts', 'utf8');
    expect(src).toContain('venue: candidate.venue');
    expect(src).toContain('publicationType: candidate.publicationType');
    expect(src).toContain('peerReviewEvidence: candidate.peerReviewEvidence');
    expect(src).toContain('confirmedPeerReviewedCount');
    expect(src).toContain('abstractCompleteNonPreprintCount');
  });
});

describe('M2.8 — D8: simplestAlternative.summary truncation limit', () => {
  it('preserves a 420-character simplestAlternative.summary without cutting off at 300 chars', () => {
    const longSummary = 'A'.repeat(420);
    const out = normalizeLeadPayload(
      {
        reply: 'Test',
        simplestAlternative: {
          name: 'Battery-buffered kettle',
          summary: longSummary,
          whyHardToBeat: 'Simple baseline.',
        },
      },
      1,
      'project'
    );
    expect(out.simplestAlternative?.summary).toHaveLength(420);
  });
});
