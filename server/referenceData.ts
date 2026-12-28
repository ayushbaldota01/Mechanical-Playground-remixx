/**
 * Verified common engineering materials and fluids baseline for Phase 2 math
 * and Lead engineering checks. Values reflect standard open engineering
 * handbooks (NIST Chemistry WebBook, ASM/MMPDS nominal room-temperature data,
 * MatWeb nominal specs). Always treat as nominal baseline — verify exact
 * alloy/grade/lot datasheet before final design.
 */

export interface MaterialPropertyEntry {
  id: string;
  name: string;
  aliases: string[];
  category: 'metal' | 'polymer' | 'ceramic_glass' | 'elastomer';
  condition: string;
  source: string;
  properties: {
    density_kg_m3: number;
    thermal_conductivity_W_mK: number;
    specific_heat_J_kgK: number;
    yield_strength_MPa?: number;
    ultimate_tensile_MPa?: number;
    youngs_modulus_GPa?: number;
    max_service_temp_C: number;
    melting_or_tg_C: string;
  };
}

export interface FluidPropertyEntry {
  id: string;
  name: string;
  aliases: string[];
  temp_C: number;
  source: string;
  properties: {
    density_kg_m3: number;
    specific_heat_J_kgK: number;
    thermal_conductivity_W_mK: number;
    dynamic_viscosity_mPa_s: number;
    boiling_or_flash_C: string;
    freezing_or_pour_C?: string;
    prandtl?: number;
  };
}

export const REFERENCE_MATERIALS: MaterialPropertyEntry[] = [
  {
    id: 'al_6061_t6',
    name: 'Aluminum 6061-T6',
    aliases: ['aluminum', 'aluminium', '6061', 'al6061', 'al 6061'],
    category: 'metal',
    condition: '20°C, T6 temper',
    source: 'ASM Handbook / NIST nominal',
    properties: {
      density_kg_m3: 2700,
      thermal_conductivity_W_mK: 167,
      specific_heat_J_kgK: 896,
      yield_strength_MPa: 276,
      ultimate_tensile_MPa: 310,
      youngs_modulus_GPa: 68.9,
      max_service_temp_C: 150,
      melting_or_tg_C: '582–652 °C (solidus–liquidus)',
    },
  },
  {
    id: 'steel_1018',
    name: 'Mild Carbon Steel AISI 1018',
    aliases: ['mild steel', 'carbon steel', '1018', 'steel'],
    category: 'metal',
    condition: '20°C, cold-drawn nominal',
    source: 'ASM Handbook nominal',
    properties: {
      density_kg_m3: 7870,
      thermal_conductivity_W_mK: 51.9,
      specific_heat_J_kgK: 486,
      yield_strength_MPa: 370,
      ultimate_tensile_MPa: 440,
      youngs_modulus_GPa: 205,
      max_service_temp_C: 400,
      melting_or_tg_C: '~1420–1515 °C',
    },
  },
  {
    id: 'ss_304',
    name: 'Stainless Steel 304',
    aliases: ['stainless', '304', 'ss304', 'ss 304', 'inox'],
    category: 'metal',
    condition: '20°C, annealed',
    source: 'ASM Handbook nominal',
    properties: {
      density_kg_m3: 8000,
      thermal_conductivity_W_mK: 16.2,
      specific_heat_J_kgK: 500,
      yield_strength_MPa: 215,
      ultimate_tensile_MPa: 505,
      youngs_modulus_GPa: 193,
      max_service_temp_C: 870,
      melting_or_tg_C: '1400–1450 °C',
    },
  },
  {
    id: 'copper_c110',
    name: 'Copper C11000 (ETP)',
    aliases: ['copper', 'cu', 'c110', 'c11000', 'heatsink'],
    category: 'metal',
    condition: '20°C, annealed',
    source: 'Copper Development Assoc. / NIST nominal',
    properties: {
      density_kg_m3: 8890,
      thermal_conductivity_W_mK: 391,
      specific_heat_J_kgK: 385,
      yield_strength_MPa: 69,
      ultimate_tensile_MPa: 220,
      youngs_modulus_GPa: 117,
      max_service_temp_C: 200,
      melting_or_tg_C: '1083 °C',
    },
  },
  {
    id: 'brass_c360',
    name: 'Free-Machining Brass C36000',
    aliases: ['brass', 'c360', 'c36000'],
    category: 'metal',
    condition: '20°C, half-hard',
    source: 'Copper Development Assoc. nominal',
    properties: {
      density_kg_m3: 8490,
      thermal_conductivity_W_mK: 115,
      specific_heat_J_kgK: 380,
      yield_strength_MPa: 310,
      ultimate_tensile_MPa: 400,
      youngs_modulus_GPa: 97,
      max_service_temp_C: 200,
      melting_or_tg_C: '885–900 °C',
    },
  },
  {
    id: 'abs',
    name: 'ABS Polymer (Molded)',
    aliases: ['abs'],
    category: 'polymer',
    condition: '23°C nominal',
    source: 'MatWeb / typical datasheet range',
    properties: {
      density_kg_m3: 1040,
      thermal_conductivity_W_mK: 0.17,
      specific_heat_J_kgK: 1400,
      yield_strength_MPa: 40,
      youngs_modulus_GPa: 2.2,
      max_service_temp_C: 80,
      melting_or_tg_C: 'Tg ~105 °C',
    },
  },
  {
    id: 'pla',
    name: 'PLA (3D Printed, nominal solid)',
    aliases: ['pla'],
    category: 'polymer',
    condition: '23°C nominal (bulk, printed weaker in Z)',
    source: 'Typical filament datasheet nominal',
    properties: {
      density_kg_m3: 1240,
      thermal_conductivity_W_mK: 0.13,
      specific_heat_J_kgK: 1800,
      yield_strength_MPa: 50,
      youngs_modulus_GPa: 3.1,
      max_service_temp_C: 50,
      melting_or_tg_C: 'Tg ~55–60 °C',
    },
  },
  {
    id: 'petg',
    name: 'PETG (Nominal bulk)',
    aliases: ['petg'],
    category: 'polymer',
    condition: '23°C nominal',
    source: 'Typical filament datasheet nominal',
    properties: {
      density_kg_m3: 1270,
      thermal_conductivity_W_mK: 0.2,
      specific_heat_J_kgK: 1200,
      yield_strength_MPa: 45,
      youngs_modulus_GPa: 2.1,
      max_service_temp_C: 70,
      melting_or_tg_C: 'Tg ~80 °C',
    },
  },
  {
    id: 'ptfe',
    name: 'PTFE (Teflon)',
    aliases: ['ptfe', 'teflon'],
    category: 'polymer',
    condition: '23°C nominal',
    source: 'DuPont / Chemours nominal handbook',
    properties: {
      density_kg_m3: 2170,
      thermal_conductivity_W_mK: 0.25,
      specific_heat_J_kgK: 1000,
      yield_strength_MPa: 20,
      youngs_modulus_GPa: 0.5,
      max_service_temp_C: 260,
      melting_or_tg_C: 'Tm ~327 °C',
    },
  },
  {
    id: 'peek',
    name: 'PEEK (Unfilled)',
    aliases: ['peek'],
    category: 'polymer',
    condition: '23°C nominal',
    source: 'Victrex nominal handbook',
    properties: {
      density_kg_m3: 1300,
      thermal_conductivity_W_mK: 0.25,
      specific_heat_J_kgK: 1340,
      yield_strength_MPa: 95,
      youngs_modulus_GPa: 3.6,
      max_service_temp_C: 250,
      melting_or_tg_C: 'Tm 343 °C, Tg 143 °C',
    },
  },
  {
    id: 'borosilicate',
    name: 'Borosilicate Glass (Pyrex-class)',
    aliases: ['borosilicate', 'pyrex', 'glass'],
    category: 'ceramic_glass',
    condition: '20°C nominal',
    source: 'Corning / Schott nominal',
    properties: {
      density_kg_m3: 2230,
      thermal_conductivity_W_mK: 1.14,
      specific_heat_J_kgK: 830,
      youngs_modulus_GPa: 64,
      max_service_temp_C: 260,
      melting_or_tg_C: 'Softening ~821 °C',
    },
  },
  {
    id: 'silicone',
    name: 'Silicone Rubber (VMQ nominal)',
    aliases: ['silicone', 'vmq', 'gasket', 'o-ring'],
    category: 'elastomer',
    condition: '23°C nominal',
    source: 'Parker O-Ring Handbook typical range',
    properties: {
      density_kg_m3: 1150,
      thermal_conductivity_W_mK: 0.2,
      specific_heat_J_kgK: 1250,
      max_service_temp_C: 200,
      melting_or_tg_C: 'Brittle below -55 °C',
    },
  },
];

export const REFERENCE_FLUIDS: FluidPropertyEntry[] = [
  {
    id: 'water_20',
    name: 'Liquid Water',
    aliases: ['water', 'coolant', 'h2o', 'pump'],
    temp_C: 20,
    source: 'NIST Chemistry WebBook (1 atm)',
    properties: {
      density_kg_m3: 998.2,
      specific_heat_J_kgK: 4184,
      thermal_conductivity_W_mK: 0.598,
      dynamic_viscosity_mPa_s: 1.002,
      boiling_or_flash_C: '100 °C (boil)',
      freezing_or_pour_C: '0 °C',
      prandtl: 7.01,
    },
  },
  {
    id: 'water_80',
    name: 'Liquid Water (Hot)',
    aliases: ['water', 'hot water', 'boiler', 'h2o'],
    temp_C: 80,
    source: 'NIST Chemistry WebBook (1 atm)',
    properties: {
      density_kg_m3: 971.8,
      specific_heat_J_kgK: 4196,
      thermal_conductivity_W_mK: 0.67,
      dynamic_viscosity_mPa_s: 0.354,
      boiling_or_flash_C: '100 °C (boil)',
      prandtl: 2.22,
    },
  },
  {
    id: 'air_20',
    name: 'Dry Air',
    aliases: ['air', 'airflow', 'fan', 'convection', 'cooling', 'laptop'],
    temp_C: 20,
    source: 'NIST / Incropera Table A.4 (1 atm)',
    properties: {
      density_kg_m3: 1.204,
      specific_heat_J_kgK: 1005,
      thermal_conductivity_W_mK: 0.0257,
      dynamic_viscosity_mPa_s: 0.0182,
      boiling_or_flash_C: 'N/A (gas)',
      prandtl: 0.713,
    },
  },
  {
    id: 'air_60',
    name: 'Dry Air (Warm)',
    aliases: ['air', 'exhaust', 'hot air', 'convection', 'heatsink'],
    temp_C: 60,
    source: 'NIST / Incropera Table A.4 (1 atm)',
    properties: {
      density_kg_m3: 1.06,
      specific_heat_J_kgK: 1008,
      thermal_conductivity_W_mK: 0.0285,
      dynamic_viscosity_mPa_s: 0.0201,
      boiling_or_flash_C: 'N/A (gas)',
      prandtl: 0.709,
    },
  },
  {
    id: 'diesel_0',
    name: 'Diesel Fuel (#2, Cold)',
    aliases: ['diesel', 'fuel', 'cold start', 'preheat', 'preheating'],
    temp_C: 0,
    source: 'CRC / ASTM D975 typical mid-range',
    properties: {
      density_kg_m3: 855,
      specific_heat_J_kgK: 1950,
      thermal_conductivity_W_mK: 0.13,
      dynamic_viscosity_mPa_s: 6.0,
      boiling_or_flash_C: 'Flash > 52 °C (closed cup)',
      freezing_or_pour_C: 'Cloud -15 to 0 °C (grade dependent)',
    },
  },
  {
    id: 'diesel_20',
    name: 'Diesel Fuel (#2, Ambient)',
    aliases: ['diesel', 'fuel', 'preheat', 'preheating'],
    temp_C: 20,
    source: 'CRC / ASTM D975 typical mid-range',
    properties: {
      density_kg_m3: 835,
      specific_heat_J_kgK: 2050,
      thermal_conductivity_W_mK: 0.125,
      dynamic_viscosity_mPa_s: 3.2,
      boiling_or_flash_C: 'Flash > 52 °C (closed cup)',
    },
  },
  {
    id: 'gasoline_20',
    name: 'Gasoline (Petrol)',
    aliases: ['gasoline', 'petrol', 'fuel', 'cold start', 'preheat', 'preheating'],
    temp_C: 20,
    source: 'CRC / ASTM D4814 typical range',
    properties: {
      density_kg_m3: 740,
      specific_heat_J_kgK: 2100,
      thermal_conductivity_W_mK: 0.12,
      dynamic_viscosity_mPa_s: 0.45,
      boiling_or_flash_C: 'Flash -43 °C (HIGHLY FLAMMABLE), IBP ~35 °C',
    },
  },
  {
    id: 'ethanol_20',
    name: 'Ethanol (100%)',
    aliases: ['ethanol', 'e85', 'alcohol', 'fuel'],
    temp_C: 20,
    source: 'NIST Chemistry WebBook (1 atm)',
    properties: {
      density_kg_m3: 789,
      specific_heat_J_kgK: 2440,
      thermal_conductivity_W_mK: 0.171,
      dynamic_viscosity_mPa_s: 1.2,
      boiling_or_flash_C: 'Boil 78.4 °C, Flash 13 °C',
    },
  },
  {
    id: 'oil_5w30_20',
    name: 'Engine Oil 5W-30 (Cold)',
    aliases: ['oil', 'engine oil', 'lubricant', '5w30', '5w-30', 'hydraulic'],
    temp_C: 20,
    source: 'SAE J300 typical synthetic datasheet',
    properties: {
      density_kg_m3: 855,
      specific_heat_J_kgK: 1900,
      thermal_conductivity_W_mK: 0.145,
      dynamic_viscosity_mPa_s: 120,
      boiling_or_flash_C: 'Flash ~225 °C',
      freezing_or_pour_C: 'Pour ~ -39 °C',
    },
  },
  {
    id: 'oil_5w30_80',
    name: 'Engine Oil 5W-30 (Warm)',
    aliases: ['oil', 'engine oil', 'lubricant', '5w30', '5w-30'],
    temp_C: 80,
    source: 'SAE J300 typical synthetic datasheet',
    properties: {
      density_kg_m3: 820,
      specific_heat_J_kgK: 2120,
      thermal_conductivity_W_mK: 0.138,
      dynamic_viscosity_mPa_s: 15,
      boiling_or_flash_C: 'Flash ~225 °C',
    },
  },
];

function matchAliases(haystack: string, aliases: string[]): boolean {
  return aliases.some((alias) => {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(haystack);
  });
}

export function findMatchingReferenceData(query: string): {
  materials: MaterialPropertyEntry[];
  fluids: FluidPropertyEntry[];
} {
  const hay = query.toLowerCase();
  const materials = REFERENCE_MATERIALS.filter((m) => matchAliases(hay, m.aliases)).slice(0, 4);
  const fluids = REFERENCE_FLUIDS.filter((f) => matchAliases(hay, f.aliases)).slice(0, 4);
  return { materials, fluids };
}

/**
 * Formats matched handbook material and fluid properties as compact, traceable
 * baseline context so models use verified nominal values instead of guessing.
 */
export function buildReferencePropertyContext(query: string): string {
  const { materials, fluids } = findMatchingReferenceData(query);
  if (materials.length === 0 && fluids.length === 0) return '';

  const lines: string[] = [
    '[Verified nominal reference properties — cite source & temperature condition; confirm exact grade/datasheet before final build]',
  ];

  for (const m of materials) {
    const p = m.properties;
    const extras = [
      p.yield_strength_MPa ? `yield=${p.yield_strength_MPa} MPa` : null,
      p.youngs_modulus_GPa ? `E=${p.youngs_modulus_GPa} GPa` : null,
    ]
      .filter(Boolean)
      .join(', ');
    lines.push(
      `- MATERIAL ${m.name} (${m.condition} | ${m.source}): rho=${p.density_kg_m3} kg/m^3, k=${p.thermal_conductivity_W_mK} W/(m*K), cp=${p.specific_heat_J_kgK} J/(kg*K)${extras ? `, ${extras}` : ''}, max_service=${p.max_service_temp_C} C, ${p.melting_or_tg_C}`
    );
  }

  for (const f of fluids) {
    const p = f.properties;
    lines.push(
      `- FLUID ${f.name} at ${f.temp_C} C (${f.source}): rho=${p.density_kg_m3} kg/m^3, cp=${p.specific_heat_J_kgK} J/(kg*K), k=${p.thermal_conductivity_W_mK} W/(m*K), mu=${p.dynamic_viscosity_mPa_s} mPa*s${p.prandtl ? `, Pr=${p.prandtl}` : ''}, ${p.boiling_or_flash_C}`
    );
  }

  return lines.join('\n');
}

export interface HandbookVerificationResult {
  verified: boolean;
  referenceId?: string;
  source?: string;
  propertyKey?: string;
  canonicalValue?: number;
  canonicalUnit?: string;
  reason?: string;
}

const PROPERTY_UNIT_MAP: Record<string, { unit: string; keywords: string[] }> = {
  density_kg_m3: {
    unit: 'kg/m^3',
    keywords: ['density', 'rho'],
  },
  specific_heat_J_kgK: {
    unit: 'J/(kg*K)',
    keywords: ['specific heat', 'heat capacity', 'cp'],
  },
  thermal_conductivity_W_mK: {
    unit: 'W/(m*K)',
    keywords: ['thermal conductivity', 'conductivity', 'k'],
  },
  dynamic_viscosity_mPa_s: {
    unit: 'mPa*s',
    keywords: ['dynamic viscosity', 'viscosity', 'mu'],
  },
  yield_strength_MPa: {
    unit: 'MPa',
    keywords: ['yield strength', 'yield', 'sy', 'sigma_y'],
  },
  ultimate_tensile_MPa: {
    unit: 'MPa',
    keywords: ['ultimate tensile', 'tensile strength', 'uts', 'su'],
  },
  youngs_modulus_GPa: {
    unit: 'GPa',
    keywords: ['young', 'modulus', 'elastic modulus', 'e'],
  },
  prandtl: {
    unit: '',
    keywords: ['prandtl', 'pr'],
  },
};

const GENERIC_SOURCE_ONLY_RE = /^(nist|asm|crc|matweb|sae|astm|dupont|handbook|textbook|table|datasheet|standard)(\s+(handbook|webbook|nominal|data|datasheet|table))?$/i;

function normalizeHandbookUnit(raw: string): string {
  const t = raw.trim();
  if (!t) return '';
  return t
    .replace(/·/g, '*')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/µ/g, 'u')
    .replace(/μ/g, 'u')
    .replace(/\bJ\/kgK\b/gi, 'J/(kg*K)')
    .replace(/\bW\/mK\b/gi, 'W/(m*K)')
    .replace(/^(1|-|dimensionless|unitless|ratio)$/i, '');
}

function matchPropertyKey(symbol: string, label: string, sourceRef: string): string | null {
  const sym = symbol.trim().toLowerCase();
  const text = `${label} ${sourceRef}`.toLowerCase();
  // Exact single-letter/short symbol checks first
  for (const [key, meta] of Object.entries(PROPERTY_UNIT_MAP)) {
    if (meta.keywords.includes(sym)) return key;
  }
  for (const [key, meta] of Object.entries(PROPERTY_UNIT_MAP)) {
    if (meta.keywords.some((kw) => kw.length >= 2 && new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text))) {
      return key;
    }
  }
  if (text.includes(sym) && ['k', 'e', 'rho', 'cp', 'mu', 'pr'].includes(sym)) {
    for (const [key, meta] of Object.entries(PROPERTY_UNIT_MAP)) {
      if (meta.keywords.includes(sym)) return key;
    }
  }
  return null;
}

interface FlatHandbookRecord {
  id: string;
  name: string;
  aliases: string[];
  condition: string;
  tempC?: number;
  source: string;
  properties: Record<string, number | undefined>;
}

function getAllHandbookRecords(): FlatHandbookRecord[] {
  const mats: FlatHandbookRecord[] = REFERENCE_MATERIALS.map((m) => ({
    id: m.id,
    name: m.name,
    aliases: m.aliases,
    condition: m.condition,
    source: m.source,
    properties: {
      density_kg_m3: m.properties.density_kg_m3,
      thermal_conductivity_W_mK: m.properties.thermal_conductivity_W_mK,
      specific_heat_J_kgK: m.properties.specific_heat_J_kgK,
      yield_strength_MPa: m.properties.yield_strength_MPa,
      ultimate_tensile_MPa: m.properties.ultimate_tensile_MPa,
      youngs_modulus_GPa: m.properties.youngs_modulus_GPa,
    },
  }));
  const fluids: FlatHandbookRecord[] = REFERENCE_FLUIDS.map((f) => ({
    id: f.id,
    name: f.name,
    aliases: f.aliases,
    condition: `${f.temp_C} C`,
    tempC: f.temp_C,
    source: f.source,
    properties: {
      density_kg_m3: f.properties.density_kg_m3,
      specific_heat_J_kgK: f.properties.specific_heat_J_kgK,
      thermal_conductivity_W_mK: f.properties.thermal_conductivity_W_mK,
      dynamic_viscosity_mPa_s: f.properties.dynamic_viscosity_mPa_s,
      prandtl: f.properties.prandtl,
    },
  }));
  return [...mats, ...fluids];
}

function recordMatchesRef(rec: FlatHandbookRecord, sourceRef: string, referenceId?: string): boolean {
  const refIdNorm = (referenceId ?? '').trim().toLowerCase();
  if (refIdNorm) {
    return rec.id.toLowerCase() === refIdNorm;
  }
  const refLower = sourceRef.toLowerCase();
  if (refLower.includes(rec.id.toLowerCase())) return true;
  if (refLower.includes(rec.name.toLowerCase())) {
    if (rec.tempC !== undefined) {
      const tempMatches = new RegExp(`\\b${rec.tempC}\\s*(°?c|degc)\\b`, 'i').test(refLower);
      if (tempMatches) return true;
      // Only allow name-only match if no other record shares the same name
      const sameNameCount = REFERENCE_FLUIDS.filter((f) => f.name.toLowerCase() === rec.name.toLowerCase()).length;
      return sameNameCount <= 1;
    }
    return true;
  }
  // Check specific material/fluid alias WITH source provenance token (never generic source alone)
  const hasSpecificAlias = rec.aliases.some((alias) => {
    if (['water', 'air', 'oil', 'fuel', 'steel', 'aluminum', 'aluminium'].includes(alias)) return false;
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(refLower);
  });
  if (hasSpecificAlias) {
    if (rec.tempC !== undefined) {
      return new RegExp(`\\b${rec.tempC}\\s*(°?c|degc)\\b`, 'i').test(refLower);
    }
    return true;
  }
  // Also allow explicit "water" + temperature condition (e.g. "Liquid Water at 20 C, NIST Chemistry WebBook")
  if (rec.tempC !== undefined) {
    const hasTemp = new RegExp(`\\b${rec.tempC}\\s*(°?c|degc)\\b`, 'i').test(refLower);
    const hasPrimaryWord = rec.id.split('_')[0];
    if (hasTemp && new RegExp(`\\b${hasPrimaryWord}\\b`, 'i').test(refLower)) {
      return true;
    }
  }
  return false;
}

/**
 * Verifies a handbook-claimed calculation input deterministically against
 * local structured reference records. Rejects generic labels like "NIST"
 * and requires matching record identity, property, compatible unit, and
 * numeric value (within 0.5% relative tolerance).
 */
export function verifyHandbookReference(input: {
  symbol: string;
  label: string;
  value: string;
  unit: string;
  sourceRef?: string;
  referenceId?: string;
  mathUnitConvert?: (value: number, fromUnit: string, toUnit: string) => number;
}): HandbookVerificationResult {
  const ref = (input.sourceRef ?? '').trim();
  const refId = (input.referenceId ?? '').trim();
  if (!ref && !refId) {
    return {
      verified: false,
      reason: 'Missing referenceId and sourceRef for handbook claim.',
    };
  }
  if (!refId && GENERIC_SOURCE_ONLY_RE.test(ref)) {
    return {
      verified: false,
      reason: `Generic handbook label "${ref}" is insufficient; specify exact reference record ID/name, condition, and property.`,
    };
  }

  const rawNum = Number((input.value ?? '').trim());
  if (!Number.isFinite(rawNum)) {
    return {
      verified: false,
      reason: `Non-numeric handbook input value "${input.value}".`,
    };
  }

  const propertyKey = matchPropertyKey(input.symbol, input.label, `${ref} ${refId}`);
  if (!propertyKey) {
    return {
      verified: false,
      reason: `Could not map input "${input.symbol}" (${input.label}) to a known handbook property key.`,
    };
  }

  const records = getAllHandbookRecords().filter((r) => recordMatchesRef(r, ref, refId));
  if (records.length === 0) {
    return {
      verified: false,
      reason: `No verified handbook record matched "${refId || ref}".`,
    };
  }

  const propMeta = PROPERTY_UNIT_MAP[propertyKey];
  const fromUnit = normalizeHandbookUnit(input.unit);
  const toUnit = propMeta.unit;

  const matched: HandbookVerificationResult[] = [];
  for (const rec of records) {
    const canonicalValue = rec.properties[propertyKey];
    if (canonicalValue === undefined) continue;

    let converted = rawNum;
    if (toUnit === '' && fromUnit === '') {
      converted = rawNum;
    } else if (toUnit === '' || fromUnit === '') {
      continue;
    } else if (fromUnit === toUnit) {
      converted = rawNum;
    } else if (input.mathUnitConvert) {
      try {
        converted = input.mathUnitConvert(rawNum, fromUnit, toUnit);
      } catch {
        continue;
      }
    } else {
      continue;
    }

    const denom = Math.max(Math.abs(canonicalValue), 1e-12);
    const relErr = Math.abs(converted - canonicalValue) / denom;
    if (relErr <= 0.005) {
      matched.push({
        verified: true,
        referenceId: rec.id,
        source: rec.source,
        propertyKey,
        canonicalValue,
        canonicalUnit: toUnit,
      });
    }
  }

  if (matched.length === 1) return matched[0];
  if (matched.length > 1) {
    return {
      verified: false,
      reason: `Ambiguous handbook match (${matched.map((m) => m.referenceId).join(', ')}); specify referenceId or exact condition.`,
    };
  }

  return {
    verified: false,
    propertyKey,
    reason: `Input value ${rawNum} ${input.unit || '(unitless)'} for "${propertyKey}" did not match any verified record (${records.map((r) => `${r.id}: ${r.properties[propertyKey] ?? 'N/A'} ${toUnit}`).join('; ')}).`,
  };
}
