import { all, create } from 'mathjs';
import type {
  CalcCheckStatus,
  CalcEvaluationStatus,
  CalcInputVar,
  Phase2Calculation,
} from '../types/project';

const math = create(all, {
  number: 'number',
  precision: 14,
});

const UNSAFE_EXPR_PATTERN = /\b(import|createUnit|evaluate|parse|compile|simplify|derivative|range|ones|zeros|identity|map|forEach|filter|Symbol|Function|eval|window|globalThis|process)\b/;

const UNIT_ALIASES: Record<string, string> = {
  '°C': 'degC',
  'ºC': 'degC',
  '℃': 'degC',
  '°F': 'degF',
  'ºF': 'degF',
  'ΔT_K': 'K',
  'deltaC': 'K',
  'ΔC': 'K',
  '°C/W': 'K/W',
  'USD': '',
  'usd': '',
  '$': '',
  'RPM': 'rev/min',
  'rpm': 'rev/min',
  'L/min': 'L/min',
  'l/min': 'L/min',
  'L/s': 'L/s',
  'm3/s': 'm^3/s',
  'm³/s': 'm^3/s',
  'm2': 'm^2',
  'm²': 'm^2',
  'mm2': 'mm^2',
  'mm²': 'mm^2',
  'cm2': 'cm^2',
  'cm²': 'cm^2',
  'mm3': 'mm^3',
  'mm³': 'mm^3',
  'm3': 'm^3',
  'm³': 'm^3',
  'kg/m3': 'kg/m^3',
  'kg/m³': 'kg/m^3',
  'W/mK': 'W/(m*K)',
  'W/m·K': 'W/(m*K)',
  'W/m2K': 'W/(m^2*K)',
  'W/(m²·K)': 'W/(m^2*K)',
  'J/kgK': 'J/(kg*K)',
  'J/(kg·K)': 'J/(kg*K)',
  'N·m': 'N*m',
  'Nm': 'N*m',
  '1': '',
  '-': '',
  'dimensionless': '',
  'ratio': '',
  'unitless': '',
  'count': '',
  'cycles': '',
  '°': 'deg',
  'degree': 'deg',
  'degrees': 'deg',
  'radian': 'rad',
  'radians': 'rad',
};

const ANGLE_UNITS = new Set(['rad', 'deg', 'grad', 'arcmin', 'arcsec', 'rev', 'turn']);

function hasExplicitPercentScaling(expr: string): boolean {
  try {
    const ast = math.parse(expr) as {
      type?: string;
      op?: string;
      args?: Array<unknown>;
      content?: unknown;
    };
    const unwrap = (node: unknown): { type?: string; op?: string; args?: unknown[]; value?: unknown } | null => {
      let cur = node as { type?: string; op?: string; args?: unknown[]; value?: unknown; content?: unknown } | null;
      while (cur && cur.type === 'ParenthesisNode') {
        cur = cur.content as { type?: string; op?: string; args?: unknown[]; value?: unknown; content?: unknown } | null;
      }
      return cur;
    };
    const checkProductChain = (node: unknown): boolean => {
      const cur = unwrap(node);
      if (!cur || cur.type !== 'OperatorNode' || !Array.isArray(cur.args) || cur.args.length !== 2) {
        return false;
      }
      const left = unwrap(cur.args[0]);
      const right = unwrap(cur.args[1]);
      if (cur.op === '*') {
        if (
          (left?.type === 'ConstantNode' && Number(left.value) === 100) ||
          (right?.type === 'ConstantNode' && Number(right.value) === 100)
        ) {
          return true;
        }
        return checkProductChain(left) || checkProductChain(right);
      }
      if (cur.op === '/') {
        if (right?.type === 'ConstantNode' && Number(right.value) === 0.01) {
          return true;
        }
        return checkProductChain(left);
      }
      return false;
    };
    return checkProductChain(ast);
  } catch {
    return false;
  }
}

function normalizeUnit(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (Object.prototype.hasOwnProperty.call(UNIT_ALIASES, trimmed)) {
    return UNIT_ALIASES[trimmed];
  }
  return trimmed
    .replace(/·/g, '*')
    .replace(/×/g, '*')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/°C/g, 'degC')
    .replace(/°F/g, 'degF')
    .replace(/Ω/g, 'ohm')
    .replace(/µ/g, 'u')
    .replace(/μ/g, 'u');
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return 'NaN';
  const abs = Math.abs(n);
  if (abs === 0) return '0';
  if (abs >= 1e5 || (abs > 0 && abs < 1e-3)) return n.toExponential(3);
  if (abs >= 100) return Number(n.toFixed(1)).toString();
  if (abs >= 10) return Number(n.toFixed(2)).toString();
  return Number(n.toFixed(3)).toString();
}

function isDimensionlessUnit(unit: string): boolean {
  const n = normalizeUnit(unit);
  return n === '';
}

function buildInputQuantity(input: CalcInputVar): { ok: true; value: unknown } | { ok: false; reason: string } {
  const rawVal = (input.value ?? '').trim();
  if (input.basis === 'unknown' || rawVal === '') {
    return {
      ok: false,
      reason: `Input "${input.symbol}" (${input.label}) is ${input.basis === 'unknown' ? 'unknown' : 'missing a value'}.`,
    };
  }
  const num = Number(rawVal);
  if (!Number.isFinite(num)) {
    return {
      ok: false,
      reason: `Input "${input.symbol}" must be a finite number (got "${rawVal}").`,
    };
  }

  const normUnit = normalizeUnit(input.unit);
  if (!normUnit) {
    return { ok: true, value: num };
  }

  try {
    // Handle relative percentage cleanly as scalar fraction
    if (normUnit === '%') {
      return { ok: true, value: num / 100 };
    }
    return { ok: true, value: math.unit(num, normUnit) };
  } catch {
    return {
      ok: false,
      reason: `Unrecognized unit "${input.unit}" on input "${input.symbol}".`,
    };
  }
}

export function evaluatePhase2Calculation(calc: Phase2Calculation): Phase2Calculation {
  const expr = (calc.formula ?? '').trim();
  if (!expr) {
    return {
      ...calc,
      status: 'error',
      computedValue: undefined,
      computedDisplay: undefined,
      checkStatus: 'none',
      marginPercent: undefined,
      errorMessage: 'Formula is empty.',
    };
  }

  if (expr.length > 260 || UNSAFE_EXPR_PATTERN.test(expr)) {
    return {
      ...calc,
      status: 'error',
      computedValue: undefined,
      computedDisplay: undefined,
      checkStatus: 'none',
      marginPercent: undefined,
      errorMessage: 'Formula contains unsupported syntax or unsafe keywords.',
    };
  }

  const scope: Record<string, unknown> = {};
  const blockingReasons: string[] = [];

  for (const inp of calc.inputs) {
    const sym = (inp.symbol ?? '').trim();
    if (!sym || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(sym)) {
      blockingReasons.push(`Invalid variable symbol "${inp.symbol}".`);
      continue;
    }
    const built = buildInputQuantity(inp);
    if (!built.ok) {
      blockingReasons.push(built.reason);
      continue;
    }
    scope[sym] = built.value;
  }

  if (blockingReasons.length > 0) {
    return {
      ...calc,
      status: 'blocked',
      computedValue: undefined,
      computedDisplay: undefined,
      checkStatus: 'none',
      marginPercent: undefined,
      errorMessage: blockingReasons.join(' '),
    };
  }

  let rawResult: unknown;
  try {
    rawResult = math.evaluate(expr, scope);
  } catch (err) {
    return {
      ...calc,
      status: 'error',
      computedValue: undefined,
      computedDisplay: undefined,
      checkStatus: 'none',
      marginPercent: undefined,
      errorMessage: err instanceof Error ? err.message : 'Formula evaluation failed.',
    };
  }

  const expectedNorm = normalizeUnit(calc.resultUnit);
  let numericValue: number;
  let resultUnitDisplay = calc.resultUnit.trim();

  if (expectedNorm === '%' && hasExplicitPercentScaling(expr)) {
    return {
      ...calc,
      status: 'error',
      computedValue: undefined,
      computedDisplay: undefined,
      checkStatus: 'none',
      marginPercent: undefined,
      errorMessage:
        'Formula contains explicit * 100 (or / 0.01) scaling while resultUnit is "%". Return a dimensionless fraction (e.g., P_out / P_in or eta); the engine converts fractions to % automatically.',
    };
  }

  try {
    if (typeof rawResult === 'number') {
      if (!Number.isFinite(rawResult)) {
        throw new Error('Result is not finite (check for division by zero).');
      }
      if (expectedNorm === '') {
        numericValue = rawResult;
      } else if (expectedNorm === '%') {
        numericValue = rawResult * 100;
      } else if (ANGLE_UNITS.has(expectedNorm)) {
        if (calc.angleConvention !== 'rad' && calc.angleConvention !== 'deg') {
          throw new Error(
            `Formula returned a bare dimensionless scalar without an explicit angle unit. Preserve units (e.g., multiply by 1 rad) or set angleConvention: "rad" | "deg" before converting to "${calc.resultUnit}".`
          );
        }
        numericValue = math.unit(rawResult, calc.angleConvention).toNumber(expectedNorm);
      } else {
        throw new Error(
          `Formula returned a dimensionless scalar, which is incompatible with resultUnit "${calc.resultUnit}".`
        );
      }
    } else if (rawResult && typeof rawResult === 'object' && 'toNumber' in rawResult) {
      const unitObj = rawResult as {
        toNumber: (u?: string) => number;
        formatUnits: () => string;
        value: number | null;
      };
      if (expectedNorm && expectedNorm !== '%') {
        numericValue = unitObj.toNumber(expectedNorm);
      } else if (expectedNorm === '%') {
        // Dimensionless ratio converted to percent if unitless
        const rawUnitStr = unitObj.formatUnits().trim();
        if (rawUnitStr && rawUnitStr !== '1') {
          throw new Error(`Expected dimensionless ratio (%), got unit "${rawUnitStr}".`);
        }
        numericValue = Number(unitObj.toNumber()) * 100;
      } else {
        const rawUnitStr = unitObj.formatUnits().trim();
        numericValue = Number(unitObj.toNumber());
        if (rawUnitStr) resultUnitDisplay = rawUnitStr;
      }
      if (!Number.isFinite(numericValue)) {
        throw new Error('Computed quantity is not finite.');
      }
    } else {
      throw new Error('Formula did not return a numeric or physical quantity.');
    }
  } catch (err) {
    return {
      ...calc,
      status: 'error',
      computedValue: undefined,
      computedDisplay: undefined,
      checkStatus: 'none',
      marginPercent: undefined,
      errorMessage: err instanceof Error ? err.message : 'Unit conversion mismatch.',
    };
  }

  let checkStatus: CalcCheckStatus = 'info';
  let marginPercent: number | undefined;
  let status: CalcEvaluationStatus = 'computed';

  const hasTarget =
    calc.targetValue !== undefined &&
    calc.targetValue !== null &&
    String(calc.targetValue).trim() !== '' &&
    calc.comparison &&
    calc.comparison !== 'none';

  if (hasTarget) {
    const tNum = Number(calc.targetValue);
    if (Number.isFinite(tNum)) {
      let targetInResultUnit = tNum;
      const tUnitNorm = normalizeUnit(
        calc.targetUnit !== undefined && calc.targetUnit !== null
          ? calc.targetUnit
          : calc.resultUnit
      );
      const tIsDimless = isDimensionlessUnit(tUnitNorm);
      const rIsDimless = isDimensionlessUnit(expectedNorm);
      if (
        (tIsDimless !== rIsDimless && tUnitNorm !== '%' && expectedNorm !== '%') ||
        ((tUnitNorm === '%') !== (expectedNorm === '%'))
      ) {
        return {
          ...calc,
          status: 'error',
          computedValue: numericValue,
          computedDisplay: `${formatNumber(numericValue)}${resultUnitDisplay ? ` ${resultUnitDisplay}` : ''}`,
          checkStatus: 'none',
          marginPercent: undefined,
          errorMessage: `Target unit "${calc.targetUnit || '(dimensionless)'}" is incompatible with result unit "${calc.resultUnit || '(dimensionless)'}".`,
        };
      }
      if (!tIsDimless && !rIsDimless && tUnitNorm !== '%' && expectedNorm !== '%') {
        try {
          targetInResultUnit = math.unit(tNum, tUnitNorm).toNumber(expectedNorm);
        } catch (err) {
          return {
            ...calc,
            status: 'error',
            computedValue: numericValue,
            computedDisplay: `${formatNumber(numericValue)}${resultUnitDisplay ? ` ${resultUnitDisplay}` : ''}`,
            checkStatus: 'none',
            marginPercent: undefined,
            errorMessage:
              err instanceof Error
                ? `Target unit mismatch: ${err.message}`
                : 'Target unit incompatible with result unit.',
          };
        }
      }

      const op = calc.comparison;
      const passed =
        op === '<='
          ? numericValue <= targetInResultUnit
          : op === '<'
            ? numericValue < targetInResultUnit
            : op === '>='
              ? numericValue >= targetInResultUnit
              : op === '>'
                ? numericValue > targetInResultUnit
                : true;

      checkStatus = passed ? 'pass' : 'fail';

      if (targetInResultUnit !== 0) {
        const denom = Math.abs(targetInResultUnit);
        const signedDiff =
          op === '<=' || op === '<'
            ? targetInResultUnit - numericValue
            : numericValue - targetInResultUnit;
        marginPercent = Number(((signedDiff / denom) * 100).toFixed(1));
      }
    }
  }

  return {
    ...calc,
    status,
    computedValue: numericValue,
    computedDisplay: `${formatNumber(numericValue)}${resultUnitDisplay ? ` ${resultUnitDisplay}` : ''}`,
    checkStatus,
    marginPercent,
    errorMessage: undefined,
  };
}

export function evaluateAllCalculations(calcs: Phase2Calculation[]): Phase2Calculation[] {
  return calcs.map(evaluatePhase2Calculation);
}
