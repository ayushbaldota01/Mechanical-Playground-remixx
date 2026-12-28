import type { CadMetadataSummary, ContextProjectInput } from './contextBuilder.ts';

export type EngineeringDomainKey =
  | 'thermal_fluid'
  | 'structural_mechanics'
  | 'mechanical_design'
  | 'manufacturing'
  | 'materials_failure'
  | 'controls_safety';

export type Phase2ProposerRoleId =
  | 'thermal_fluid'
  | 'structural_mechanics'
  | 'engineering_analyst';

export interface SafetyTrigger {
  nodeId?: string;
  term: string;
  source: 'node' | 'brief';
}

export interface SafetyTriggerResult {
  triggered: boolean;
  triggers: SafetyTrigger[];
}

export interface DesignOsBoundaryResult {
  detected: boolean;
  integrationPending: boolean;
  ownedCapabilities: string[];
  reason: string;
}

export interface DomainRoutingDecision {
  status: 'supported' | 'mixed' | 'ambiguous' | 'unsupported' | 'designos_owned';
  proposerRoleId: Phase2ProposerRoleId | null;
  primaryDomain: EngineeringDomainKey | 'cross_domain' | 'unsupported' | 'designos_owned';
  confidence: 'high' | 'medium' | 'low';
  matchedDomains: EngineeringDomainKey[];
  /** Roles whose expertise is relevant (NOT proof of execution). */
  recommendedRoles: string[];
  matchedSignals: Record<string, string[]>;
  safety: SafetyTriggerResult;
  designOsBoundary: DesignOsBoundaryResult;
  reason: string;
}

// Strict safety trigger regex — excludes bare "pressure" (matches pipe-flow delta-P).
const SAFETY_TRIGGER_RE =
  /\b(safety|hazard|flammab\w*|flash\s*point|explos\w*|overpressure|high[\s-]*pressure|pressure\s*(?:vessel|rating|relief|surge|spike|limit|test)|rupture|burst|voltage|shock|short\s*circuit|thermal\s*runaway|runaway|toxic|interlock|relief\s*valve|fail[\s-]*safe|e[\s-]*stop|emergency\s*stop|lockout)\b/gi;

// Thermal & fluid engineering signals (aligned with ROLE_REGISTRY.thermal_fluid).
const THERMAL_FLUID_RE =
  /\b(heat(?:\s*transfer|\s*sink|\s*exchanger|\s*flux|\s*loss)?|thermal|thermo\w*|fluid\w*|flow(?:\s*rate)?|pipe(?:\s*flow)?|darcy|weisbach|colebrook|moody|swamee|reynolds|friction\s*factor|pressure\s*drop|head\s*loss|convection|conduction|radiation|cool(?:ing|ant)?|heater|heating|boiler|pump|valve|nozzle|hvac|refrigerat\w*|boiling|cavitation|viscosity|prandtl|nusselt|enthalpy|specific\s*heat|temperature)\b/gi;

// Structural & mechanics engineering signals (aligned with ROLE_REGISTRY.structural_mechanics).
const STRUCTURAL_MECHANICS_RE =
  /\b(stress|strain|bending|beam|cantilever|shaft|torsion|torque|shear|deflection|stiffness|buckling|euler|column|bolt(?:ed)?|fastener|joint|bearing|fatigue|s-n\s*curve|yield(?:\s*strength)?|tensile|uts|young'?s?\s*modulus|moment\s*of\s*inertia|section\s*modulus|load\s*path|tip\s*load|point\s*load|axial\s*load|fea|von\s*mises|safety\s*factor|vibration|natural\s*frequency|resonance|wall\s*stress|hoop\s*stress|pressure\s*vessel)\b/gi;

// Upstream mechanical design / kinematics / packaging signals.
const MECHANICAL_DESIGN_RE =
  /\b(packaging|kinematics|linkage|mechanism|degrees?\s*of\s*freedom|clearance|seal(?:ing)?|o-ring|gasket|mounting|interface|serviceability|ergonomic\w*|assembly\s*sequence|enclosure)\b/gi;

// Upstream manufacturing process selection & production constraints (non-DesignOS).
const MANUFACTURING_UPSTREAM_RE =
  /\b(process\s*selection|batch\s*volume|production\s*volume|unit\s*cost|tooling\s*cost|lead\s*time|tolerance\s*class|surface\s*finish|injection\s*molding|die\s*casting|sheet\s*metal|cnc\s*machining|additive\s*manufacturing|3d\s*print(?:ing|ed)?)\b/gi;

// Materials & failure analysis signals.
const MATERIALS_FAILURE_RE =
  /\b(material\s*(?:selection|compatibility)?|alloy|polymer|elastomer|corrosion|galvanic|creep|wear|abrasion|galling|hardness|coating|anodiz\w*|heat\s*treatment|temper|glass\s*transition|\btg\b|embrittlement|delamination|dfmea|failure\s*mode|crack\s*growth|fracture\s*toughness|chemical\s*compatibility)\b/gi;

// DesignOS-owned capabilities (CAD geometry, drawings, BOM, exports, CAD-driven DFM).
const DESIGNOS_PATTERNS: Array<{ capability: string; regex: RegExp }> = [
  { capability: 'parametric CAD', regex: /\b(parametric\s*cad|cad\s*model(?:ing)?|solidworks|fusion\s*360|freecad|onshape|catia|creo|b-?rep)\b/i },
  { capability: '3D geometry & assemblies', regex: /\b(generate\s*(?:a\s*)?3d|3d\s*(?:model|geometry|assembly|mesh|bracket)|cad\s*assembly|edit\s*(?:the\s*)?cad)\b/i },
  { capability: 'engineering drawings & dimensions', regex: /\b(engineering\s*drawing|2d\s*drawing|gd&t\s*drawing|shop\s*drawing|detail\s*drawing|dimension(?:ed|ing)\s*drawing|blueprint\s*sheet|title\s*block)\b/i },
  { capability: 'BOM generation', regex: /\b(generate\s*(?:a\s*)?bom|bill\s*of\s*materials|\bbom\b\s*(?:export|table|generation|spreadsheet))\b/i },
  { capability: 'CAD exports', regex: /\b(\.step\b|\bstep\s*(?:file|export|bracket)\b|\.iges\b|\biges\s*export\b|\.dxf\b|\bdxf\s*export\b|\.stl\b|\bobj\s*export\b|export\s*(?:to\s*)?cad)\b/i },
  { capability: 'CAD-driven DFM', regex: /\b(cad[- ]driven\s*dfm|draft[- ]angle\s*check|undercut\s*detection|wall[- ]thickness\s*heatmap|automated\s*dfm|cam\s*toolpath)\b/i },
];

// Clearly non-mechanical unsupported domains (only returned when ZERO mechanical/physics signals match).
const UNSUPPORTED_NON_MECHANICAL_RE =
  /\b(rf\b|patch\s*antenna|s11\b|return\s*loss|impedance\s*matching|pcb\s*(?:layout|impedance|trace|stackup)|emc\b|emi\b|bluetooth|wi-?fi|5g\b|shader|react\s*app|web\s*app|mobile\s*app|saas|kubernetes|sql\s*schema|blockchain|smart\s*contract|cryptocurrenc\w*|stock\s*trading|quantitative\s*finance|chemical\s*kinetics|reaction\s*rate|drug\s*dosing|pharmacokinet\w*|gene\s*editing|crispr|mri\s*segmentation|compiler\s*pass)\b/gi;

// General mechanical physics cue (prevents false unsupported on generic dynamics/energy tasks).
const GENERAL_MECHANICAL_CUE_RE =
  /\b(mass|weight|force|energy|power|efficiency|velocity|speed|acceleration|momentum|work|inertia|friction|motor|gear|spring|actuator|mechanism|bracket|frame|shaft|pipe|tank|vessel|pump|valve|fan|cylinder|piston|rotor|wheel|frame|housing|enclosure|robot|drone)\b/gi;

function collectMatches(text: string, regex: RegExp): string[] {
  const seen = new Set<string>();
  const re = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
  for (const m of text.matchAll(re)) {
    const token = m[0].trim().toLowerCase();
    if (token) seen.add(token);
  }
  return Array.from(seen);
}

/**
 * Pure deterministic safety trigger detector.
 * Excludes node.type === 'idea' and bare "pressure" (matching M2.9 Finding A discipline).
 * Triggering safety is NOT proof of a completed safety assessment.
 */
export function detectSafetyTriggers(project: ContextProjectInput): SafetyTriggerResult {
  const triggers: SafetyTrigger[] = [];
  const seen = new Set<string>();

  const brief = project.brief ?? {};
  const briefText = [brief.domain, brief.primaryFunction, brief.problem]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ');
  for (const term of collectMatches(briefText, SAFETY_TRIGGER_RE)) {
    const key = `brief:${term}`;
    if (!seen.has(key)) {
      seen.add(key);
      triggers.push({ term, source: 'brief' });
    }
  }

  const nodes = Array.isArray(project.nodes) ? project.nodes : [];
  for (const n of nodes) {
    if (n.type === 'idea') continue;
    const nodeText = `${n.title ?? ''} ${n.summary ?? ''} ${n.type ?? ''}`;
    for (const term of collectMatches(nodeText, SAFETY_TRIGGER_RE)) {
      const key = `${n.id ?? 'node'}:${term}`;
      if (!seen.has(key)) {
        seen.add(key);
        triggers.push({ nodeId: n.id, term, source: 'node' });
      }
    }
  }

  return {
    triggered: triggers.length > 0,
    triggers,
  };
}

/**
 * Detects whether a request touches capabilities owned by the external DesignOS application.
 * Does NOT integrate with DesignOS; flags integrationPending honestly.
 */
export function detectDesignOsBoundary(
  project: ContextProjectInput,
  cadMetadata: CadMetadataSummary[] = []
): DesignOsBoundaryResult {
  const brief = project.brief ?? {};
  const nodes = Array.isArray(project.nodes) ? project.nodes : [];
  const textParts = [
    project.title ?? '',
    String(brief.rawIdea ?? ''),
    String(brief.problem ?? ''),
    String(brief.primaryFunction ?? ''),
    String(brief.domain ?? ''),
    ...nodes.map((n) => `${n.title ?? ''} ${n.summary ?? ''}`),
  ];
  const combined = textParts.join(' ');

  const ownedCapabilities: string[] = [];
  for (const entry of DESIGNOS_PATTERNS) {
    if (entry.regex.test(combined)) {
      ownedCapabilities.push(entry.capability);
    }
  }

  const hasCadUploadOnlyCue =
    cadMetadata.length > 0 && ownedCapabilities.length === 0
      ? false
      : ownedCapabilities.length > 0;

  if (!hasCadUploadOnlyCue) {
    return {
      detected: false,
      integrationPending: false,
      ownedCapabilities: [],
      reason: 'No DesignOS-owned CAD, drawing, BOM, export, or CAD-driven DFM request detected.',
    };
  }

  return {
    detected: true,
    integrationPending: true,
    ownedCapabilities,
    reason: `Touches DesignOS-owned capability (${ownedCapabilities.join(', ')}). External DesignOS integration is pending; Mechanical Playground will not rebuild or simulate CAD/drawing/BOM workflows.`,
  };
}

/**
 * Hybrid deterministic domain router for Phase 2 Prove.
 *
 * - Single dominant thermal/fluid domain -> 'thermal_fluid'
 * - Single dominant structural/mechanics domain -> 'structural_mechanics'
 * - Mixed/coupled physics or genuinely ambiguous mechanical problem -> 'engineering_analyst'
 * - DesignOS-only CAD/drawing/BOM/export/CAD-DFM (no upstream physics target) -> 'designos_owned' (0 LLM calls)
 * - Explicit non-mechanical domain with zero mechanical/physics hits -> 'unsupported' (0 LLM calls)
 *
 * Clearly distinguishes recommendedRoles (relevant expertise) from dispatchedRoles (actually invoked).
 */
export function classifyEngineeringDomain(
  project: ContextProjectInput,
  cadMetadata: CadMetadataSummary[] = []
): DomainRoutingDecision {
  const brief = project.brief ?? {};
  const nodes = Array.isArray(project.nodes) ? project.nodes : [];

  // Weight explicit structured brief fields higher than raw idea text
  const primaryText = [
    String(brief.domain ?? ''),
    String(brief.primaryFunction ?? ''),
    String(brief.problem ?? ''),
  ].join(' ');
  const secondaryText = [
    project.title ?? '',
    String(brief.rawIdea ?? ''),
    ...nodes.map((n) => `${n.title ?? ''} ${n.summary ?? ''}`),
  ].join(' ');
  const combinedText = `${primaryText} ${secondaryText}`;

  const matchedSignals: Record<string, string[]> = {};
  const scoreDomain = (key: string, regex: RegExp): number => {
    const primaryHits = collectMatches(primaryText, regex);
    const secondaryHits = collectMatches(secondaryText, regex);
    const allHits = Array.from(new Set([...primaryHits, ...secondaryHits]));
    if (allHits.length > 0) matchedSignals[key] = allHits;
    return primaryHits.length * 2 + secondaryHits.filter((h) => !primaryHits.includes(h)).length;
  };

  const tfScore = scoreDomain('thermal_fluid', THERMAL_FLUID_RE);
  const smScore = scoreDomain('structural_mechanics', STRUCTURAL_MECHANICS_RE);
  const mdScore = scoreDomain('mechanical_design', MECHANICAL_DESIGN_RE);
  const mfgScore = scoreDomain('manufacturing', MANUFACTURING_UPSTREAM_RE);
  const matScore = scoreDomain('materials_failure', MATERIALS_FAILURE_RE);
  const unsupportedHits = collectMatches(combinedText, UNSUPPORTED_NON_MECHANICAL_RE);
  const generalMechHits = collectMatches(combinedText, GENERAL_MECHANICAL_CUE_RE);
  const safety = detectSafetyTriggers(project);
  const designOsBoundary = detectDesignOsBoundary(project, cadMetadata);

  if (unsupportedHits.length > 0) matchedSignals.unsupported = unsupportedHits;

  const hasQuantitativeTarget = nodes.some(
    (n) => n.type === 'target' && n.value !== undefined && String(n.value).trim() !== ''
  );

  // Build ordered matched domain list & honest recommendedRoles list
  const allDomainScores: Array<{ domain: EngineeringDomainKey; score: number }> = [
    { domain: 'thermal_fluid', score: tfScore },
    { domain: 'structural_mechanics', score: smScore },
    { domain: 'mechanical_design', score: mdScore },
    { domain: 'manufacturing', score: mfgScore },
    { domain: 'materials_failure', score: matScore },
  ];
  const domainScores = allDomainScores.filter((d) => d.score > 0);
  domainScores.sort((a, b) => b.score - a.score);

  const matchedDomains: EngineeringDomainKey[] = domainScores.map((d) => d.domain);
  if (safety.triggered) matchedDomains.push('controls_safety');

  const recommendedRolesSet = new Set<string>(matchedDomains);

  // 1. DesignOS-owned boundary check: short-circuit ONLY when there is NO upstream physics/calc analysis
  const hasAnalyticalPhysics = tfScore >= 2 || smScore >= 2 || matScore >= 2;
  const hasUpstreamMechTarget =
    hasQuantitativeTarget && (tfScore > 0 || smScore > 0 || matScore > 0 || generalMechHits.length > 0);
  if (designOsBoundary.detected && !hasAnalyticalPhysics && !hasUpstreamMechTarget) {
    return {
      status: 'designos_owned',
      proposerRoleId: null,
      primaryDomain: 'designos_owned',
      confidence: 'high',
      matchedDomains: [],
      recommendedRoles: ['designos_external'],
      matchedSignals,
      safety,
      designOsBoundary,
      reason: designOsBoundary.reason,
    };
  }

  // 2. Unsupported non-mechanical domain check (only when zero mechanical/physics hits match)
  const totalMechScore = tfScore + smScore + mdScore + mfgScore + matScore + generalMechHits.length;
  if (unsupportedHits.length > 0 && tfScore === 0 && smScore === 0 && matScore === 0 && mdScore === 0 && mfgScore === 0) {
    return {
      status: 'unsupported',
      proposerRoleId: null,
      primaryDomain: 'unsupported',
      confidence: 'high',
      matchedDomains: [],
      recommendedRoles: [],
      matchedSignals,
      safety,
      designOsBoundary,
      reason: `Request falls in an unsupported non-mechanical domain (${unsupportedHits.slice(0, 4).join(', ')}). Refusing to route to Thermal & Fluid Systems.`,
    };
  }

  // Also catch completely empty/non-engineering inputs with zero mechanical cues
  if (unsupportedHits.length > 0 && totalMechScore <= 1 && !hasQuantitativeTarget) {
    return {
      status: 'unsupported',
      proposerRoleId: null,
      primaryDomain: 'unsupported',
      confidence: 'medium',
      matchedDomains: [],
      recommendedRoles: [],
      matchedSignals,
      safety,
      designOsBoundary,
      reason: `Request appears non-mechanical (${unsupportedHits.slice(0, 4).join(', ')}) with insufficient mechanical physics context.`,
    };
  }

  // 3. Coupled / mixed analytical physics -> Engineering Analyst (domain-neutral)
  if (tfScore >= 2 && smScore >= 2) {
    recommendedRolesSet.add('engineering_analyst');
    return {
      status: 'mixed',
      proposerRoleId: 'engineering_analyst',
      primaryDomain: 'cross_domain',
      confidence: 'high',
      matchedDomains,
      recommendedRoles: Array.from(recommendedRolesSet),
      matchedSignals,
      safety,
      designOsBoundary,
      reason: `Coupled thermal/fluid (score ${tfScore}) and structural/mechanics (score ${smScore}) physics detected; routed to cross-domain engineering_analyst.`,
    };
  }

  // 4. Single dominant thermal/fluid domain -> thermal_fluid
  if (tfScore >= 2 && tfScore >= smScore * 2) {
    return {
      status: 'supported',
      proposerRoleId: 'thermal_fluid',
      primaryDomain: 'thermal_fluid',
      confidence: tfScore >= 4 ? 'high' : 'medium',
      matchedDomains,
      recommendedRoles: Array.from(recommendedRolesSet),
      matchedSignals,
      safety,
      designOsBoundary,
      reason: `Thermal/fluid domain dominant (score ${tfScore} vs structural ${smScore}); routed to thermal_fluid.`,
    };
  }

  // 5. Single dominant structural/mechanics domain -> structural_mechanics
  if (smScore >= 2 && smScore >= tfScore * 2) {
    return {
      status: 'supported',
      proposerRoleId: 'structural_mechanics',
      primaryDomain: 'structural_mechanics',
      confidence: smScore >= 4 ? 'high' : 'medium',
      matchedDomains,
      recommendedRoles: Array.from(recommendedRolesSet),
      matchedSignals,
      safety,
      designOsBoundary,
      reason: `Structural/mechanics domain dominant (score ${smScore} vs thermal/fluid ${tfScore}); routed to structural_mechanics.`,
    };
  }

  // 6. Ambiguous / materials-only / upstream-manufacturing / general mechanical -> engineering_analyst
  recommendedRolesSet.add('engineering_analyst');
  const primaryNote =
    matScore > 0 && tfScore === 0 && smScore === 0
      ? 'Materials/failure domain detected without dominant thermal/structural calculation cues; routed to engineering_analyst (materials_failure is recommended, not executed).'
      : mfgScore > 0 && tfScore === 0 && smScore === 0
        ? 'Upstream manufacturing process/constraint domain detected; routed to engineering_analyst (manufacturing is recommended, not executed).'
        : 'Mixed or ambiguous mechanical engineering scope; routed to domain-neutral engineering_analyst instead of thermal_fluid.';

  return {
    status: tfScore > 0 && smScore > 0 ? 'mixed' : 'ambiguous',
    proposerRoleId: 'engineering_analyst',
    primaryDomain: 'cross_domain',
    confidence: tfScore > 0 || smScore > 0 || matScore > 0 ? 'medium' : 'low',
    matchedDomains,
    recommendedRoles: Array.from(recommendedRolesSet),
    matchedSignals,
    safety,
    designOsBoundary,
    reason: primaryNote,
  };
}
