import { describe, expect, it } from 'vitest';
import { DEFAULT_MODEL, RUN_MODEL_CALL_CAP } from '../server/constants.ts';
import { ai, extractErrorDetails, safeParseJson } from '../server/llmClient.ts';
import {
  normalizeLeadPayload,
  normalizePhase2Calculations,
  PHASE2_PROVE_NORMALIZE_OPTIONS,
  PHASE2_RECOMPUTE_NORMALIZE_OPTIONS,
  sanitizeString,
} from '../server/normalizers.ts';
import {
  DOCUMENTER_SCHEMA,
  LEAD_SCHEMA,
  PHASE2_CALCS_SCHEMA,
  PHASE2_VERDICT_SCHEMA,
  QUERY_PLAN_SCHEMA,
  RESEARCH_RANK_SCHEMA,
  REVIEWER_SCHEMA,
  SPECIALIST_SCHEMA,
} from '../server/schemas.ts';

describe('server/constants', () => {
  it('exports unchanged model and run call cap defaults', () => {
    expect(DEFAULT_MODEL).toBe('gemini-helium');
    expect(RUN_MODEL_CALL_CAP).toBe(12);
  });
});

describe('server/schemas', () => {
  it('exports all 8 object schemas with expected required fields', () => {
    expect(LEAD_SCHEMA.type).toBe('object');
    expect(LEAD_SCHEMA.required).toEqual([
      'reply',
      'teachingNote',
      'questions',
      'briefUpdate',
      'laneRecommendations',
      'mapPatch',
      'readinessNote',
    ]);
    expect(QUERY_PLAN_SCHEMA.required).toEqual(['queries']);
    expect(RESEARCH_RANK_SCHEMA.required).toEqual(['summary', 'sources']);
    expect(SPECIALIST_SCHEMA.required).toEqual([
      'lane',
      'summary',
      'keyQuestions',
      'dataNeeded',
      'risks',
    ]);
    expect(REVIEWER_SCHEMA.required).toEqual(['verdict', 'summary', 'issues', 'missingChecks']);
    expect(DOCUMENTER_SCHEMA.required).toEqual(['title', 'executiveSummary', 'markdownBrief']);
    expect(PHASE2_CALCS_SCHEMA.required).toEqual(['calculations']);
    expect(PHASE2_VERDICT_SCHEMA.required).toEqual([
      'verdict',
      'summary',
      'baselineComparison',
      'keyReasons',
      'conceptChangeGuidance',
      'citationsUsed',
    ]);
  });
});

describe('server/llmClient', () => {
  it('exports a shared GoogleGenAI client instance', () => {
    expect(ai).toBeTruthy();
    expect(typeof ai.interactions.create).toBe('function');
  });

  it('extractErrorDetails preserves auth, rate-limit, passthrough 4xx, and 500 truncation rules', () => {
    expect(extractErrorDetails({ status: 403, message: 'Forbidden' })).toEqual({
      status: 403,
      message: 'Gemini API access failed authentication. Check GEMINI_API_KEY in Settings > Secrets.',
    });
    expect(extractErrorDetails({ message: 'API_KEY_INVALID in header' })).toEqual({
      status: 403,
      message: 'Gemini API access failed authentication. Check GEMINI_API_KEY in Settings > Secrets.',
    });
    expect(extractErrorDetails({ statusCode: 429, message: 'Too many requests' })).toEqual({
      status: 429,
      message: 'Gemini API rate limit or quota reached. Wait a moment and retry.',
    });
    expect(extractErrorDetails({ message: 'RESOURCE_EXHAUSTED quota' })).toEqual({
      status: 429,
      message: 'Gemini API rate limit or quota reached. Wait a moment and retry.',
    });
    expect(extractErrorDetails({ status: 400, message: 'Bad schema' })).toEqual({
      status: 400,
      message: 'Bad schema',
    });
    const longMsg = 'x'.repeat(500);
    expect(extractErrorDetails({ message: longMsg })).toEqual({
      status: 500,
      message: 'x'.repeat(400),
    });
    expect(extractErrorDetails(null)).toEqual({
      status: 500,
      message: 'Unexpected error communicating with Gemini.',
    });
  });

  it('safeParseJson handles plain JSON, prose-wrapped JSON, empty text, and invalid output', () => {
    expect(safeParseJson('{"ok":true}')).toEqual({ ok: true });
    expect(safeParseJson('Result:\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(() => safeParseJson('   ')).toThrow('Model returned an empty response.');
    expect(() => safeParseJson(undefined)).toThrow('Model returned an empty response.');
    expect(() => safeParseJson('no json here')).toThrow('Model output could not be parsed as JSON.');
  });
});

describe('server/normalizers', () => {
  it('sanitizeString handles non-strings, trimming, and maxLen slicing', () => {
    expect(sanitizeString('  hello world  ', 5)).toBe('hello');
    expect(sanitizeString(42, 10)).toBe('');
    expect(sanitizeString(null, 10)).toBe('');
  });

  it('normalizeLeadPayload preserves chat vs project question rules and schema filtering', () => {
    const raw = {
      projectTitle: '  Cold Start Heater  ',
      reply: '  Let us check energy balance.  ',
      teachingNote: '  Transient heating matters.  ',
      questions: [
        { id: 'q1', prompt: 'What fluid?', why: 'Sets cp', options: ['Diesel', 'Water', '', 'Oil', 'Air'] },
        { id: 'q2', prompt: 'What ambient temp?', why: 'Sets dT' },
        { id: 'q3', prompt: '   ', why: 'Should be filtered out' },
        { id: 'q4', prompt: 'What target time?', why: 'Sets power' },
        { id: 'q5', prompt: 'Extra question', why: 'Over cap' },
      ],
      laneRecommendations: [
        { id: 'thermal_fluid_fea_cfd', active: true, reason: 'Heat transfer dominates' },
        { id: 'invalid_lane', active: true, reason: 'Ignored' },
      ],
      mapPatch: {
        nodes: [
          {
            id: '',
            type: 'target',
            title: '',
            summary: 'Heat fuel',
            value: ' 40 ',
            unit: ' C ',
            basis: 'bogus_basis',
            laneId: 'bad_lane',
          },
          { id: 'bad', type: 'designos', title: 'Blocked', summary: 'Invalid type', basis: 'assumed' },
        ],
        edges: [
          { sourceId: 'a', targetId: 'b', label: ' feeds ' },
          { sourceId: 'a', targetId: '' },
        ],
      },
      disproveChecks: ['Loss path', '', 'Cost', 'Power', 'Ignored 4th'],
      recommendResearch: 1,
      readinessNote: 'Ready',
    };

    const projectOut = normalizeLeadPayload(raw, 3, 'project');
    // Preserved behavior: .slice(0, 3) runs before .filter(prompt), so blank q3 drops out leaving 2 items.
    expect(projectOut.questions.map((q) => q.id)).toEqual(['q1', 'q2']);
    expect(projectOut.questions[0].options).toEqual(['Diesel', 'Water', 'Oil', 'Air']);
    expect(projectOut.laneRecommendations).toHaveLength(1);
    expect(projectOut.mapPatch.nodes).toEqual([
      {
        id: 'target_1',
        type: 'target',
        title: 'Untitled',
        summary: 'Heat fuel',
        value: '40',
        unit: 'C',
        basis: 'unknown',
        laneId: undefined,
        sourceNote: undefined,
      },
    ]);
    expect(projectOut.mapPatch.edges).toEqual([{ sourceId: 'a', targetId: 'b', label: 'feeds' }]);
    expect(projectOut.disproveChecks).toEqual(['Loss path', 'Cost', 'Power']);
    expect(projectOut.callsUsed).toBe(3);
    expect(projectOut.callCap).toBe(12);

    const chatOut = normalizeLeadPayload(raw, 2, 'chat');
    expect(chatOut.questions).toEqual([]);
    expect(chatOut.callsUsed).toBe(2);
    expect(chatOut.callCap).toBe(12);
  });

  it('normalizePhase2Calculations preserves exact /api/phase2/recompute parity', () => {
    const rawList = Array.from({ length: 25 }, (_, idx) => ({
      id: idx === 0 ? '   ' : `custom_${idx}`,
      title: idx === 0 ? '' : `Title ${idx}`,
      domain: idx === 0 ? '' : 'Thermal',
      formula: 'm * cp * dT / t',
      resultUnit: 'W',
      comparison: idx === 0 ? '==' : '<=',
      inputs:
        idx === 0
          ? [
              { symbol: 'm', label: 'Mass', value: ' 2.5 ', unit: 'kg', basis: 'unknown' },
              { symbol: 'cp', label: 'Cp', value: '4184', unit: 'J/(kg*K)', basis: ' assumed ' },
              { symbol: 'dT', label: 'dT', value: 10, unit: 'K', basis: 'invalid' },
              ...Array.from({ length: 12 }, (__unused, j) => ({
                symbol: `x${j}`,
                label: `X${j}`,
                value: `${j}`,
                unit: 'm',
                basis: 'user_provided',
              })),
            ]
          : [],
    }));

    const out = normalizePhase2Calculations(rawList, PHASE2_RECOMPUTE_NORMALIZE_OPTIONS);
    expect(out).toHaveLength(20);
    expect(out[0].id).toBe('c_1');
    expect(out[0].title).toBe('Calculation 1');
    expect(out[0].domain).toBe('');
    expect(out[0].comparison).toBe('none');
    expect(out[0].inputs).toHaveLength(12);
    expect(out[0].inputs[0]).toEqual({
      symbol: 'm',
      label: 'Mass',
      value: '2.5', // recompute preserves value even when basis === 'unknown'
      unit: 'kg',
      basis: 'unknown',
      sourceRef: undefined,
    });
    expect(out[0].inputs[1].basis).toBe('unknown'); // untrimmed ' assumed ' stays unknown in recompute
    expect(out[0].inputs[1].value).toBe('4184');
    expect(out[0].inputs[2].value).toBe(''); // non-string value becomes ''
    expect(out[0].inputs[2].basis).toBe('unknown');
    expect(out[0].status).toBe('pending');
    expect(out[0].checkStatus).toBe('none');
    expect(out[19].id).toBe('custom_19');
  });

  it('normalizePhase2Calculations preserves exact /api/phase2/prove parity', () => {
    const rawList = Array.from({ length: 10 }, (_, idx) => ({
      id: idx === 0 ? '' : `p_${idx}`,
      title: idx === 0 ? '  ' : `Prove ${idx}`,
      domain: idx === 0 ? '' : 'Fluids',
      formula: 'Q / A',
      resultUnit: 'm/s',
      comparison: idx === 0 ? 'invalid' : '>=',
      inputs:
        idx === 0
          ? [
              { symbol: 'Q', label: 'Flow', value: '99', unit: 'm^3/s', basis: 'unknown' },
              { symbol: 'A', label: 'Area', value: '0.5', unit: 'm^2', basis: ' assumed ' },
              { symbol: 'k', label: 'K', value: '12', unit: 'W/(m*K)', basis: 'unrecognized' },
              { symbol: 'n', label: 'N', value: null, unit: '', basis: 'sourced', sourceRef: 'NIST' },
            ]
          : [],
    }));

    const out = normalizePhase2Calculations(rawList, PHASE2_PROVE_NORMALIZE_OPTIONS);
    expect(out).toHaveLength(6);
    expect(out[0].id).toBe('eq_1');
    expect(out[0].title).toBe('Check 1');
    expect(out[0].domain).toBe('Mechanics');
    expect(out[0].comparison).toBe('none');
    expect(out[0].inputs[0]).toEqual({
      symbol: 'Q',
      label: 'Flow',
      value: '', // prove clears value when basis === 'unknown'
      unit: 'm^3/s',
      basis: 'unknown',
      sourceRef: undefined,
    });
    expect(out[0].inputs[1]).toEqual({
      symbol: 'A',
      label: 'Area',
      value: '0.5',
      unit: 'm^2',
      basis: 'assumed', // prove trims basis via sanitizeString before matching
      sourceRef: undefined,
    });
    expect(out[0].inputs[2]).toEqual({
      symbol: 'k',
      label: 'K',
      value: '', // unrecognized basis becomes 'unknown' and prove clears value
      unit: 'W/(m*K)',
      basis: 'unknown',
      sourceRef: undefined,
    });
    expect(out[0].inputs[3]).toEqual({
      symbol: 'n',
      label: 'N',
      value: '',
      unit: '',
      basis: 'sourced',
      sourceRef: 'NIST',
    });
    expect(out[5].id).toBe('p_5');
  });

  it('normalizePhase2Calculations handles non-array and null item edge cases identically', () => {
    expect(normalizePhase2Calculations(null, PHASE2_RECOMPUTE_NORMALIZE_OPTIONS)).toEqual([]);
    expect(normalizePhase2Calculations('bad', PHASE2_PROVE_NORMALIZE_OPTIONS)).toEqual([]);
    const [recomputeItem] = normalizePhase2Calculations([null], PHASE2_RECOMPUTE_NORMALIZE_OPTIONS);
    const [proveItem] = normalizePhase2Calculations([null], PHASE2_PROVE_NORMALIZE_OPTIONS);
    expect(recomputeItem.id).toBe('c_1');
    expect(recomputeItem.title).toBe('Calculation 1');
    expect(recomputeItem.domain).toBe('');
    expect(proveItem.id).toBe('eq_1');
    expect(proveItem.title).toBe('Check 1');
    expect(proveItem.domain).toBe('Mechanics');
  });
});
