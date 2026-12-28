/**
 * Deterministic quality & anti-hallucination audits for research citations,
 * Phase 1 reports, and Phase 2 mathjs calculations. Zero LLM calls.
 */

export interface AuditIssue {
  id: string;
  severity: 'critical' | 'warning';
  category: 'units' | 'invented_value' | 'citation' | 'risk' | 'scope';
  targetId?: string;
  description: string;
  suggestedFix: string;
}

export interface CitationSourceLike {
  url?: string;
  doi?: string;
  title?: string;
  abstractText?: string;
  keyResultWithConditions?: string;
}

export interface CalculationLike {
  id: string;
  title: string;
  expression: string;
  resultValue?: number;
  resultUnit?: string;
  targetValue?: number;
  targetUnit?: string;
  inputs?: Array<{
    symbol: string;
    label: string;
    value: string;
    unit: string;
    basis: string;
    pressureBasis?: 'gauge' | 'absolute';
  }>;
}

function normalizeUrlForCompare(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = '';
    const pathname = u.pathname.replace(/\/+$/, '');
    return `${u.protocol}//${u.hostname.toLowerCase()}${pathname}${u.search}`;
  } catch {
    return raw.trim().toLowerCase().replace(/\/+$/, '');
  }
}

function normalizeDoiForCompare(raw?: string): string {
  if (!raw) return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//, '')
    .replace(/^doi:\s*/, '')
    .replace(/[.,;)\]]+$/, '');
}

/**
 * Verifies every URL and DOI mentioned in a markdown brief traces verbatim to
 * the raw retrieved sources array (plus optional safe domain search links).
 */
export function findUnverifiedCitationsInText(
  text: string,
  sources: CitationSourceLike[]
): { unverifiedUrls: string[]; unverifiedDois: string[] } {
  const allowedUrls = new Set(
    sources
      .map((s) => (s.url ? normalizeUrlForCompare(s.url) : ''))
      .filter(Boolean)
  );
  const allowedDois = new Set(
    sources
      .map((s) => normalizeDoiForCompare(s.doi))
      .filter(Boolean)
  );

  const urlRegex = /https?:\/\/[^\s)>"'\]]+/gi;
  const doiRegex = /\b10\.\d{4,9}\/[^\s)>"'\]]+/gi;

  const seenUrls = new Set<string>();
  const unverifiedUrls: string[] = [];
  for (const match of text.matchAll(urlRegex)) {
    const cleaned = match[0].replace(/[.,;]+$/, '');
    const norm = normalizeUrlForCompare(cleaned);
    if (!norm || seenUrls.has(norm)) continue;
    seenUrls.add(norm);
    // Allow DOI links if the DOI itself is verified
    if (norm.includes('doi.org/')) {
      const doiPart = normalizeDoiForCompare(cleaned);
      if (allowedDois.has(doiPart)) continue;
    }
    if (!allowedUrls.has(norm)) {
      unverifiedUrls.push(cleaned);
    }
  }

  const seenDois = new Set<string>();
  const unverifiedDois: string[] = [];
  for (const match of text.matchAll(doiRegex)) {
    const doi = normalizeDoiForCompare(match[0]);
    if (!doi || seenDois.has(doi)) continue;
    seenDois.add(doi);
    if (!allowedDois.has(doi)) {
      unverifiedDois.push(doi);
    }
  }

  return { unverifiedUrls, unverifiedDois };
}

/**
 * Flags numeric values with explicit engineering units in a report that do not
 * trace back to user targets, calculations, or retrieved source abstracts.
 */
function normalizeAuditNumberToken(raw: string): string {
  const cleaned = raw.replace(/,/g, '');
  const num = Number(cleaned);
  return Number.isFinite(num) ? String(num) : cleaned;
}

export function findUntracedNumericClaims(
  text: string,
  evidenceCorpus: string
): string[] {
  const evidenceNums = new Set<string>();
  for (const m of evidenceCorpus.matchAll(/-?\d+(?:[.,]\d+)?/g)) {
    const raw = m[0].replace(/,/g, '');
    evidenceNums.add(raw);
    evidenceNums.add(normalizeAuditNumberToken(raw));
  }

  const claimRegex =
    /(?<![A-Za-z0-9_])(\d+(?:\.\d+)?)\s*(kg\/m\^3|kg\/m³|mPa\*s|Pa\*s|J\/\(kg\*K\)|W\/\(m\*K\)|m\/s|kW|MW|mW|W|kPa|MPa|GPa|Pa|bar|psi|L\/min|mL\/s|kg\/s|RPM|rpm|degC|°C|K\b|kg(?![/^*A-Za-z])|mm|cm|m(?![/^*A-Za-z0-9])|N\b|kN|Nm|J(?![/^*A-Za-z])|kJ|Wh|kWh|V\b|mA|A\b|%)/g;

  const untraced: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(claimRegex)) {
    const num = match[1];
    const normNum = normalizeAuditNumberToken(num);
    const full = match[0].trim();
    if (seen.has(full)) continue;
    // Skip tiny trivial integers like "1 m", "2 mm", "100%" often used generically
    const val = Number(num);
    if (Number.isNaN(val) || (val <= 5 && Number.isInteger(val))) continue;
    if (match[2] === '%' && (val === 10 || val === 100)) continue;
    if (!evidenceNums.has(num) && !evidenceNums.has(normNum)) {
      seen.add(full);
      untraced.push(full);
    }
  }
  return untraced.slice(0, 8);
}

const MASS_UNITS = new Set(['kg', 'g', 'mg', 'lb', 'lbm', 'oz', 'tonne', 't']);
const DENSITY_UNITS = new Set(['kg/m^3', 'kg/m3', 'kg/m³', 'g/cm^3', 'g/cm3', 'g/cm³', 'g/l', 'kg/l', 'lb/ft^3', 'lb/ft3']);
const LENGTH_AREA_VOL_UNITS = new Set([
  'm', 'mm', 'cm', 'km', 'in', 'ft', 'm^2', 'm2', 'm²', 'mm^2', 'mm2', 'mm²', 'cm^2', 'cm2', 'cm²',
  'in^2', 'in2', 'ft^2', 'ft2', 'm^3', 'm3', 'm³', 'mm^3', 'mm3', 'mm³', 'cm^3', 'cm3', 'cm³', 'l', 'ml',
]);
const PRESSURE_UNITS = new Set(['pa', 'kpa', 'mpa', 'gpa', 'bar', 'mbar', 'psi', 'atm', 'bara', 'barg', 'psia', 'psig', 'kpaa', 'kpag', 'paa', 'pag']);
const ABSOLUTE_PRESSURE_UNITS = new Set(['bara', 'psia', 'kpaa', 'paa']);
const GAUGE_PRESSURE_UNITS = new Set(['barg', 'psig', 'kpag', 'pag']);
const UNSIGNED_DIM_TERM_RE = /\b(diameter|radius|width|height|depth|thickness|wall|bore|length|span|area|volume|clearance|pitch|perimeter|circumference)\b/i;
const SIGNED_QUANTITY_RE = /\b(deflection|displacement|position|coordinate|coord|offset|delta|dt|dl|dx|dy|dz|change|rise|drop|difference|tolerance|error|margin|slope|strain|stress|bending|shear|torsion|velocity|accel|acceleration|force|load|moment|torque|heat\s*flux|gradient)\b/i;
const GAUGE_PRESSURE_RE = /\b(gauge|gage|vacuum|suction|draft|differential|delta\s*p|dp)\b/i;
const ABS_PRESSURE_RE = /\b(absolute|abs|stagnation|total\s+pressure|barometric|atmospheric)\b/i;

function normalizeSanityUnit(raw: string | undefined): string {
  return (raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/·/g, '*')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/°/g, 'deg')
    .replace(/º/g, 'deg')
    .replace(/℃/g, 'degc')
    .replace(/℉/g, 'degf');
}

function classifyPressureBasis(
  text: string,
  unitNorm: string,
  explicit?: 'gauge' | 'absolute'
): 'gauge' | 'absolute' | 'unspecified' {
  if (explicit === 'gauge' || explicit === 'absolute') return explicit;
  if (GAUGE_PRESSURE_UNITS.has(unitNorm) || GAUGE_PRESSURE_RE.test(text)) return 'gauge';
  if (ABSOLUTE_PRESSURE_UNITS.has(unitNorm) || ABS_PRESSURE_RE.test(text)) return 'absolute';
  return 'unspecified';
}

function checkScalarPhysicalSanity(params: {
  id: string;
  title: string;
  targetName: string;
  contextText: string;
  tempContextText: string;
  value: number;
  rawUnit: string;
  explicitPressureBasis?: 'gauge' | 'absolute';
  isInput: boolean;
}): AuditIssue[] {
  const { id, title, targetName, contextText, tempContextText, value, rawUnit, explicitPressureBasis, isInput } = params;
  const out: AuditIssue[] = [];
  if (!Number.isFinite(value)) return out;
  const u = normalizeSanityUnit(rawUnit);
  const scopeLabel = isInput ? `Input "${targetName}" in "${title}"` : `"${title}"`;
  const idSuffix = isInput ? `${id}_${targetName}` : id;

  // Absolute temperature checks (skip thermal resistances like degC/W or K/W and deltas named in title/label)
  const isDeltaOrDiff = /\b(delta|dt|temp(erature)?\s*(rise|drop|change|diff(erence)?)|°?c\s*rise)\b/i.test(tempContextText);
  if (u === 'k' && value < 0 && !isDeltaOrDiff) {
    out.push({
      id: `audit_kelvin_${idSuffix}`,
      severity: 'critical',
      category: 'units',
      targetId: id,
      description: `${scopeLabel} has a negative absolute temperature (${value} K).`,
      suggestedFix: 'Check temperature offset conversion (°C vs K) and sign conventions.',
    });
  }
  if ((u === 'degc' || u === 'c') && value < -273.15 && !isDeltaOrDiff) {
    out.push({
      id: `audit_celsius_${idSuffix}`,
      severity: 'critical',
      category: 'units',
      targetId: id,
      description: `${scopeLabel} is below absolute zero (${value} °C < -273.15 °C).`,
      suggestedFix: 'Verify temperature units, sign, and physical operating range.',
    });
  }
  if ((u === 'degf' || u === 'f') && value < -459.67 && !isDeltaOrDiff) {
    out.push({
      id: `audit_fahrenheit_${idSuffix}`,
      severity: 'critical',
      category: 'units',
      targetId: id,
      description: `${scopeLabel} is below absolute zero (${value} °F < -459.67 °F).`,
      suggestedFix: 'Verify temperature units, sign, and physical operating range.',
    });
  }

  // Strictly non-negative physical quantities
  if (value < 0) {
    const isSigned = SIGNED_QUANTITY_RE.test(contextText);
    if (MASS_UNITS.has(u) && /\b(mass|weight|m)\b/i.test(contextText) && !isSigned) {
      out.push({
        id: `audit_neg_mass_${idSuffix}`,
        severity: 'critical',
        category: 'invented_value',
        targetId: id,
        description: `${scopeLabel} has a physically invalid negative mass (${value} ${rawUnit}).`,
        suggestedFix: 'Use a positive mass magnitude.',
      });
    } else if (DENSITY_UNITS.has(u) && !isSigned) {
      out.push({
        id: `audit_neg_density_${idSuffix}`,
        severity: 'critical',
        category: 'invented_value',
        targetId: id,
        description: `${scopeLabel} has a physically invalid negative density (${value} ${rawUnit}).`,
        suggestedFix: 'Use a positive material/fluid density.',
      });
    } else if (
      LENGTH_AREA_VOL_UNITS.has(u) &&
      UNSIGNED_DIM_TERM_RE.test(contextText) &&
      !isSigned
    ) {
      out.push({
        id: `audit_neg_dim_${idSuffix}`,
        severity: 'critical',
        category: 'invented_value',
        targetId: id,
        description: `${scopeLabel} has a physically invalid negative geometric dimension (${value} ${rawUnit}).`,
        suggestedFix: 'Check geometry sign conventions; physical lengths, diameters, areas, and volumes must be non-negative.',
      });
    } else if (PRESSURE_UNITS.has(u)) {
      const pBasis = classifyPressureBasis(contextText, u, explicitPressureBasis);
      if (pBasis === 'absolute') {
        out.push({
          id: `audit_neg_p_abs_${idSuffix}`,
          severity: 'critical',
          category: 'invented_value',
          targetId: id,
          description: `${scopeLabel} has a physically impossible negative absolute pressure (${value} ${rawUnit}).`,
          suggestedFix: 'Confirm whether this pressure is gauge (suction/vacuum) or fix the absolute pressure reference.',
        });
      } else if (pBasis === 'unspecified') {
        out.push({
          id: `audit_neg_p_unspec_${idSuffix}`,
          severity: 'warning',
          category: 'units',
          targetId: id,
          description: `${scopeLabel} is negative (${value} ${rawUnit}) without specifying gauge vs. absolute pressure.`,
          suggestedFix: 'Label whether pressure is gauge (vacuum/suction allowed) or absolute (must be >= 0).',
        });
      }
      // Negative gauge pressure is physically valid (suction/vacuum) — no issue emitted.
    }
  }

  return out;
}

/**
 * Runs deterministic physical-sanity checks on Phase 2 mathjs calculations
 * (impossible efficiencies, sub-absolute-zero K/°C/°F, negative mass/density/
 * unsigned dimensions/absolute pressure, ambiguous negative pressure, and
 * all-assumed input warnings).
 */
export function auditCalculationsSanity(calculations: CalculationLike[]): AuditIssue[] {
  const issues: AuditIssue[] = [];
  for (const calc of calculations) {
    const titleLower = `${calc.title} ${calc.expression}`.toLowerCase();
    const resVal = calc.resultValue;
    const resUnit = (calc.resultUnit ?? '').toLowerCase().trim();

    if (typeof resVal === 'number' && Number.isFinite(resVal)) {
      issues.push(
        ...checkScalarPhysicalSanity({
          id: calc.id,
          title: calc.title,
          targetName: calc.title,
          contextText: `${calc.title} ${calc.expression}`,
          tempContextText: calc.title,
          value: resVal,
          rawUnit: calc.resultUnit ?? '',
          isInput: false,
        })
      );

      if (
        (titleLower.includes('efficiency') || titleLower.includes('eta')) &&
        (resUnit === '%' ? resVal > 100 || resVal < 0 : resUnit === '' && (resVal > 1.0 || resVal < 0))
      ) {
        issues.push({
          id: `audit_eff_${calc.id}`,
          severity: 'critical',
          category: 'invented_value',
          targetId: calc.id,
          description: `"${calc.title}" produced a non-physical efficiency (${resVal}${resUnit ? ` ${calc.resultUnit}` : ''}).`,
          suggestedFix: 'Verify numerator/denominator order and energy-loss terms.',
        });
      }
    }

    for (const inp of calc.inputs ?? []) {
      const inpNum = Number((inp.value ?? '').trim());
      if (Number.isFinite(inpNum) && (inp.value ?? '').trim() !== '') {
        issues.push(
          ...checkScalarPhysicalSanity({
            id: calc.id,
            title: calc.title,
            targetName: inp.symbol,
            contextText: `${inp.label} ${inp.symbol} ${calc.title}`,
            tempContextText: `${inp.label} ${inp.symbol}`,
            value: inpNum,
            rawUnit: inp.unit,
            explicitPressureBasis: inp.pressureBasis,
            isInput: true,
          })
        );
      }
    }

    const assumedWithoutNote = (calc.inputs ?? []).filter(
      (i) => i.basis === 'assumed' && i.value.trim() !== ''
    );
    if (assumedWithoutNote.length > 0 && calc.inputs && assumedWithoutNote.length === calc.inputs.length) {
      issues.push({
        id: `audit_all_assumed_${calc.id}`,
        severity: 'warning',
        category: 'invented_value',
        targetId: calc.id,
        description: `All inputs for "${calc.title}" are tagged assumed (none from user, source, or file).`,
        suggestedFix: 'Ground at least the primary load or property with a user value, source, or handbook entry.',
      });
    }
  }
  return issues;
}

/**
 * Full automated verification run against a generated Phase 1 report.
 */
export function auditPhase1Report(params: {
  markdownBrief: string;
  executiveSummary: string;
  sources: CitationSourceLike[];
  nodes: Array<{ title?: string; summary?: string; value?: string; unit?: string }>;
  calculations?: CalculationLike[];
}): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const combinedReport = `${params.executiveSummary}\n${params.markdownBrief}`;

  const { unverifiedUrls, unverifiedDois } = findUnverifiedCitationsInText(
    combinedReport,
    params.sources
  );
  if (unverifiedUrls.length > 0) {
    issues.push({
      id: 'audit_unverified_urls',
      severity: 'critical',
      category: 'citation',
      description: `Report references ${unverifiedUrls.length} link(s) not present in retrieved sources: ${unverifiedUrls.slice(0, 3).join(', ')}.`,
      suggestedFix: 'Remove or replace with verbatim links from the verified Sources tab.',
    });
  }
  if (unverifiedDois.length > 0) {
    issues.push({
      id: 'audit_unverified_dois',
      severity: 'critical',
      category: 'citation',
      description: `Report cites ${unverifiedDois.length} DOI(s) not found in retrieved sources: ${unverifiedDois.slice(0, 3).join(', ')}.`,
      suggestedFix: 'Cite only DOIs returned by the Researcher APIs in this project.',
    });
  }

  const evidenceCorpus = [
    ...params.nodes.map((n) => `${n.title ?? ''} ${n.summary ?? ''} ${n.value ?? ''} ${n.unit ?? ''}`),
    ...params.sources.map((s) => `${s.title ?? ''} ${s.abstractText ?? ''} ${s.keyResultWithConditions ?? ''}`),
    ...(params.calculations ?? []).map(
      (c) =>
        `${c.resultValue ?? ''} ${c.targetValue ?? ''} ${(c.inputs ?? []).map((i) => i.value).join(' ')}`
    ),
  ].join(' ');

  const untraced = findUntracedNumericClaims(combinedReport, evidenceCorpus);
  if (untraced.length > 0) {
    issues.push({
      id: 'audit_untraced_numbers',
      severity: 'warning',
      category: 'invented_value',
      description: `Spot-check these figures (not found verbatim in targets, math, or source abstracts): ${untraced.join(', ')}.`,
      suggestedFix: 'Verify each value against a datasheet, source abstract, or tag it explicitly as assumed/test needed.',
    });
  }

  return issues;
}
