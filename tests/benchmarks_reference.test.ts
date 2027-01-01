import { describe, expect, it } from 'vitest';
import { evaluatePhase2Calculation } from '../src/lib/calcEngine.ts';
import { classifyEngineeringDomain } from '../server/domainRouter.ts';
import { ALL_BENCHMARKS, type ReferenceCheck } from './fixtures/benchmarks.ts';

function assertReferenceCheck(ref: ReferenceCheck): void {
  const res = evaluatePhase2Calculation(ref.calc);
  expect(res.status, `${ref.calc.id} status`).toBe(ref.expectedStatus);
  expect(res.checkStatus, `${ref.calc.id} checkStatus`).toBe(ref.expectedCheckStatus);
  if (ref.expectedStatus === 'computed' && ref.expectedValue !== undefined) {
    expect(typeof res.computedValue, `${ref.calc.id} computedValue numeric`).toBe('number');
    expect(
      Math.abs((res.computedValue as number) - ref.expectedValue),
      `${ref.calc.id}: got ${res.computedValue}, expected ${ref.expectedValue}`
    ).toBeLessThanOrEqual(ref.toleranceAbs ?? 1e-3);
  }
  if (ref.expectedStatus === 'blocked') {
    expect(res.computedValue, `${ref.calc.id} must not fabricate a number`).toBeUndefined();
    expect(res.errorMessage, `${ref.calc.id} must explain blocking reason`).toBeTruthy();
  }
}

describe('Independent reference benchmarks (A, B, C) — deterministic mathjs verification', () => {
  for (const bm of ALL_BENCHMARKS) {
    it(`${bm.id}: safety routing matches expectation (${bm.safetyExpected})`, () => {
      const routing = classifyEngineeringDomain(bm.project);
      expect(routing.safety.triggered).toBe(bm.safetyExpected);
    });

    it(`${bm.id}: all baseline reference calculations match hand-verified values and statuses`, () => {
      for (const ref of bm.baselineChecks) {
        assertReferenceCheck(ref);
      }
    });

    if (bm.iterationChecks?.length) {
      it(`${bm.id}: justified iteration reference calculations match hand-verified values and pass targets`, () => {
        for (const ref of bm.iterationChecks ?? []) {
          assertReferenceCheck(ref);
        }
      });
    }
  }
});
