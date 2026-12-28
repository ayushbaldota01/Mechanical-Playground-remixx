import JSZip from 'jszip';
import { afterAll, describe, expect, it } from 'vitest';
import {
  buildRelevantDocumentContext,
  convertBufferToMarkdown,
} from '../server/docConverter.ts';
import { deleteDocFromStore, hasDocInStore } from '../server/docStore.ts';
import {
  auditCalculationsSanity,
  auditPhase1Report,
  findUntracedNumericClaims,
  findUnverifiedCitationsInText,
} from '../server/qualityAudit.ts';
import {
  buildReferencePropertyContext,
  findMatchingReferenceData,
} from '../server/referenceData.ts';
import { deduplicateCandidates, type CandidateSource } from '../server/researcher.ts';
import { evaluateAllCalculations } from '../src/lib/calcEngine.ts';
import {
  applyUnderstandPatch,
  createBlankProject,
  DESIGNOS_NODE_ID,
} from '../src/lib/storage.ts';
import type { Phase2Calculation } from '../src/types/project.ts';

function makeCandidate(overrides: Partial<CandidateSource>): CandidateSource {
  return {
    candidateId: overrides.candidateId ?? 'c1',
    title: overrides.title ?? 'Thermoelectric Cold Start Preheating of Diesel Fuel',
    authors: overrides.authors ?? ['A. Engineer'],
    year: overrides.year ?? 2024,
    type: overrides.type ?? 'paper',
    provider: overrides.provider ?? 'openalex',
    link: overrides.link ?? 'https://example.org/paper1',
    doi: overrides.doi ?? '',
    pdfUrl: overrides.pdfUrl ?? '',
    readDepth: overrides.readDepth ?? 'abstract',
    abstractText: overrides.abstractText ?? 'Abstract text describing experimental results.',
  };
}

describe('referenceData', () => {
  it('matches relevant materials and fluids with handbook citations', () => {
    const res = findMatchingReferenceData('Preheat diesel fuel with an aluminum 6061 block');
    expect(res.materials.some((m) => m.id === 'al_6061_t6')).toBe(true);
    expect(res.fluids.some((f) => f.id === 'diesel_0' || f.id === 'diesel_20')).toBe(true);

    const ctx = buildReferencePropertyContext('Water cooling loop with copper heatsink');
    expect(ctx).toContain('Copper C11000');
    expect(ctx).toContain('Liquid Water');
    expect(ctx).toContain('NIST');
  });

  it('returns empty string when no reference material/fluid is mentioned', () => {
    expect(buildReferencePropertyContext('general brainstorming hello world')).toBe('');
  });
});

describe('qualityAudit', () => {
  it('detects hallucinated URLs and DOIs while allowing verified ones', () => {
    const sources = [
      {
        url: 'https://doi.org/10.1234/real-paper',
        doi: '10.1234/real-paper',
        title: 'Real Paper',
      },
      {
        url: 'https://ntrs.nasa.gov/citations/20250001234',
        title: 'NASA Report',
      },
    ];
    const text =
      'Verified: https://doi.org/10.1234/real-paper and https://ntrs.nasa.gov/citations/20250001234. Fake: https://fake.example.com/nope and 10.9999/invented.';
    const out = findUnverifiedCitationsInText(text, sources);
    expect(out.unverifiedUrls).toContain('https://fake.example.com/nope');
    expect(out.unverifiedUrls).not.toContain('https://ntrs.nasa.gov/citations/20250001234');
    expect(out.unverifiedDois).toEqual(['10.9999/invented']);
  });

  it('flags untraced engineering numbers in report text', () => {
    const untraced = findUntracedNumericClaims(
      'The heater delivers 180 W in 25 s and achieves 92% efficiency.',
      'Target power 180 W in 25 s.'
    );
    expect(untraced).toContain('92%');
    expect(untraced).not.toContain('180 W');
  });

  it('flags non-physical efficiency > 100% and negative Kelvin temperatures', () => {
    const issues = auditCalculationsSanity([
      {
        id: 'c_eff',
        title: 'Thermal Efficiency',
        expression: 'Pout / Pin',
        resultValue: 135,
        resultUnit: '%',
        inputs: [{ symbol: 'Pin', label: 'Power', value: '100', unit: 'W', basis: 'assumed' }],
      },
      {
        id: 'c_k',
        title: 'Final Temperature',
        expression: 'T0 - dT',
        resultValue: -12,
        resultUnit: 'K',
        inputs: [{ symbol: 'T0', label: 'Start', value: '10', unit: 'K', basis: 'user_provided' }],
      },
    ]);
    expect(issues.some((i) => i.id === 'audit_eff_c_eff' && i.severity === 'critical')).toBe(true);
    expect(issues.some((i) => i.id === 'audit_kelvin_c_k' && i.severity === 'critical')).toBe(true);
  });

  it('audits a full Phase 1 report cleanly', () => {
    const issues = auditPhase1Report({
      executiveSummary: 'Confirmed via https://example.org/ok.',
      markdownBrief: 'Target is 45 W. Unverified link https://bad.example.org/x.',
      sources: [{ url: 'https://example.org/ok', abstractText: 'Measured 45 W heater.' }],
      nodes: [{ title: 'Power', value: '45', unit: 'W' }],
    });
    expect(issues.some((i) => i.id === 'audit_unverified_urls')).toBe(true);
    expect(issues.some((i) => i.id === 'audit_untraced_numbers')).toBe(false);
  });
});

describe('researcher deduplication', () => {
  it('merges duplicate DOI and fuzzy preprint/journal titles keeping richer metadata', () => {
    const items = [
      makeCandidate({
        candidateId: 'preprint',
        title: 'Thermoelectric Cold-Start Preheating of Diesel Fuel Systems',
        year: 2023,
        abstractText: 'No abstract returned by Crossref.',
        doi: '',
        pdfUrl: 'https://arxiv.org/pdf/2301.00001.pdf',
      }),
      makeCandidate({
        candidateId: 'journal',
        title: 'Thermoelectric Cold Start Preheating of Diesel Fuel Systems',
        year: 2024,
        doi: 'https://doi.org/10.5555/diesel.2024',
        abstractText: 'Full detailed experimental abstract covering cold start temperature rise, power consumption, and energy loss analysis over 30 seconds.',
        pdfUrl: '',
      }),
      makeCandidate({
        candidateId: 'distinct',
        title: 'Pedal Powered Centrifugal Irrigation Pump Design',
        year: 2022,
        doi: '10.5555/pump.2022',
      }),
    ];

    const deduped = deduplicateCandidates(items);
    expect(deduped).toHaveLength(2);
    const diesel = deduped.find((d) => d.title.includes('Diesel'));
    expect(diesel?.candidateId).toBe('journal');
    expect(diesel?.pdfUrl).toBe('https://arxiv.org/pdf/2301.00001.pdf');
    expect(diesel?.doi).toContain('10.5555/diesel.2024');
  });
});

describe('docConverter + SQLite FTS5 BM25 docStore', () => {
  const createdDocIds: string[] = [];

  afterAll(() => {
    for (const id of createdDocIds) {
      deleteDocFromStore(id);
    }
  });

  it('converts XLSX via safe jszip OOXML parser and stores in SQLite', async () => {
    const zip = new JSZip();
    zip.file(
      'xl/sharedStrings.xml',
      '<sst><si><t>Component</t></si><si><t>MassKg</t></si><si><t>Heatsink</t></si></sst>'
    );
    zip.file(
      'xl/workbook.xml',
      '<workbook><sheets><sheet name="BOM" sheetId="1"/></sheets></workbook>'
    );
    zip.file(
      'xl/worksheets/sheet1.xml',
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>1.45</v></c></row></sheetData></worksheet>'
    );
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const doc = await convertBufferToMarkdown('test_bom.xlsx', buf);
    createdDocIds.push(doc.docId);

    expect(doc.converterUsed).toContain('xlsx/jszip');
    expect(doc.previewMarkdown).toContain('| Heatsink | 1.45 |');
    expect(hasDocInStore(doc.docId)).toBe(true);
  });

  it('retrieves relevant sections using BM25 even with punctuation in the query', async () => {
    const bigMd =
      '# Overview\nGeneral notes on flow rate and brackets.\n\n'.repeat(35) +
      '# Thermal Protection\nThe Peltier heatsink trips at 95 C and requires ceramic paste.';
    const doc = await convertBufferToMarkdown('thermal_manual.md', Buffer.from(bigMd, 'utf8'));
    createdDocIds.push(doc.docId);

    const ctx = buildRelevantDocumentContext(
      [doc.docId],
      'What is the "Peltier" heatsink trip (limit)?'
    );
    expect(ctx).toContain('BM25 ranked');
    expect(ctx).toContain('trips at 95 C');
  });
});

describe('storage & calcEngine invariants', () => {
  it('protects user-edited nodes, deletedNodeIds, and locked DesignOS during patches', () => {
    const blank = createBlankProject();
    const withUserNode = {
      ...blank,
      deletedNodeIds: ['target_removed'],
      map: {
        ...blank.map,
        nodes: [
          ...blank.map.nodes,
          {
            id: 'target_power',
            type: 'target' as const,
            title: 'User Power Limit',
            summary: 'Keep mine',
            value: '50',
            unit: 'W',
            basis: 'user_provided' as const,
            phaseTag: 'phase1' as const,
            x: 100,
            y: 100,
            editedByUser: true,
          },
        ],
      },
    };

    const { updated, protectedNotes } = applyUnderstandPatch(withUserNode, {
      reply: 'Updated',
      teachingNote: '',
      disproveChecks: [],
      questions: [],
      laneRecommendations: [],
      recommendResearch: false,
      readinessNote: '',
      callsUsed: 1,
      briefUpdate: {
        problem: 'Test problem',
        primaryFunction: 'Test function',
        domain: 'Thermal',
      },
      mapPatch: {
        nodes: [
          {
            id: 'target_power',
            type: 'target',
            title: 'AI Override Attempt',
            summary: 'Should not overwrite',
            value: '999',
            unit: 'W',
            basis: 'assumed',
          },
          {
            id: 'target_removed',
            type: 'target',
            title: 'Deleted Node',
            summary: 'Should not reappear',
            basis: 'assumed',
          },
          {
            id: DESIGNOS_NODE_ID,
            type: 'note',
            title: 'Tampered',
            summary: 'Should stay locked',
            basis: 'assumed',
          },
        ],
        edges: [],
      },
    });

    expect(updated.map.nodes.find((n) => n.id === 'target_power')?.value).toBe('50');
    expect(updated.map.nodes.find((n) => n.id === 'target_removed')).toBeUndefined();
    expect(updated.map.nodes.find((n) => n.id === DESIGNOS_NODE_ID)?.locked).toBe(true);
    expect(protectedNotes.length).toBeGreaterThan(0);
  });

  it('evaluates unit-checked physics formulas deterministically in mathjs', () => {
    const calcs: Phase2Calculation[] = [
      {
        id: 'q_heat',
        title: 'Heating Power',
        purpose: 'Transient energy balance',
        domain: 'Thermal',
        formula: 'm * cp * dT / t',
        resultUnit: 'W',
        comparison: '<=',
        targetValue: '200',
        targetUnit: 'W',
        inputs: [
          { symbol: 'm', label: 'Mass', value: '0.1', unit: 'kg', basis: 'user_provided' },
          { symbol: 'cp', label: 'Specific heat', value: '2000', unit: 'J/(kg*K)', basis: 'sourced' },
          { symbol: 'dT', label: 'Temp rise', value: '20', unit: 'K', basis: 'user_provided' },
          { symbol: 't', label: 'Time', value: '30', unit: 's', basis: 'user_provided' },
        ],
        status: 'pending',
        checkStatus: 'none',
      },
    ];

    const [evaluated] = evaluateAllCalculations(calcs);
    expect(evaluated.status).toBe('computed');
    expect(evaluated.computedValue).toBeCloseTo(133.33, 1);
    expect(evaluated.checkStatus).toBe('pass');
  });
});
