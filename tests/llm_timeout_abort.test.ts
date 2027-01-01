import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ai,
  callHeliumJson,
  categorizeError,
  DEFAULT_LLM_CALL_TIMEOUT_MS,
  extractErrorDetails,
  resolveDefaultLlmTimeoutMs,
  type CallTelemetryRecord,
} from '../server/llmClient.ts';
import { validateSafetyAssessmentOutcome } from '../server/safetyAssessment.ts';
import { evaluatePhase2DecisionGate } from '../server/decisionGate.ts';
import { classifyEngineeringDomain } from '../server/domainRouter.ts';
import type { Phase2Calculation } from '../src/types/project.ts';

const BASE_PARAMS = {
  systemInstruction: 'Return JSON.',
  input: 'test input',
  schema: { type: 'object' },
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  delete process.env.LLM_CALL_TIMEOUT_MS;
});

describe('callHeliumJson — per-call timeout, abort & cleanup safeguards', () => {
  it('returns parsed JSON when response completes before timeout and cleans up timer & listener', async () => {
    const controller = new AbortController();
    const removeSpy = vi.spyOn(controller.signal, 'removeEventListener');
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    const telemetry: CallTelemetryRecord[] = [];

    const createSpy = vi.spyOn(ai.interactions, 'create').mockImplementation(async (_params, options) => {
      expect(options?.timeout_ms).toBe(500);
      expect(options?.signal).toBeInstanceOf(AbortSignal);
      expect(options?.signal?.aborted).toBe(false);
      return { output_text: '{"ok":true}' } as never;
    });

    const result = await callHeliumJson({
      ...BASE_PARAMS,
      timeoutMs: 500,
      signal: controller.signal,
      onTelemetry: (rec) => telemetry.push(rec),
    });

    expect(result).toEqual({ ok: true });
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalledWith('abort', expect.any(Function));
    expect(telemetry).toHaveLength(1);
    expect(telemetry[0]).toMatchObject({ ok: true, status: 200, attempt: 1 });
  });

  it('aborts and throws LlmTimeoutError (status 504) without retrying when request stalls past timeoutMs', async () => {
    vi.useFakeTimers();
    const telemetry: CallTelemetryRecord[] = [];
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    let capturedSignal: AbortSignal | undefined;

    const createSpy = vi.spyOn(ai.interactions, 'create').mockImplementation((_params, options) => {
      capturedSignal = options?.signal ?? undefined;
      return new Promise(() => {
        // Never resolves (simulates stalled Gemini call)
      }) as never;
    });

    const promise = callHeliumJson({
      ...BASE_PARAMS,
      timeoutMs: 250,
      onTelemetry: (rec) => telemetry.push(rec),
    });

    const assertion = expect(promise).rejects.toMatchObject({
      name: 'LlmTimeoutError',
      status: 504,
      code: 'LLM_TIMEOUT',
      message: 'Gemini request timed out after 250 ms.',
    });

    await vi.advanceTimersByTimeAsync(250);
    await assertion;

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(capturedSignal?.aborted).toBe(true);
    expect(clearSpy).toHaveBeenCalled();
    expect(telemetry).toHaveLength(1);
    expect(telemetry[0]).toMatchObject({
      ok: false,
      status: 504,
      errorCategory: 'timeout',
      attempt: 1,
    });
  });

  it('aborts immediately on external cancellation/disconnection without retrying and cleans up resources', async () => {
    const controller = new AbortController();
    const removeSpy = vi.spyOn(controller.signal, 'removeEventListener');
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    const telemetry: CallTelemetryRecord[] = [];
    let capturedSignal: AbortSignal | undefined;

    const createSpy = vi.spyOn(ai.interactions, 'create').mockImplementation((_params, options) => {
      capturedSignal = options?.signal ?? undefined;
      return new Promise(() => {
        // Never resolves
      }) as never;
    });

    const promise = callHeliumJson({
      ...BASE_PARAMS,
      timeoutMs: 60_000,
      signal: controller.signal,
      onTelemetry: (rec) => telemetry.push(rec),
    });

    controller.abort(new Error('Client disconnected during Phase 2 request.'));

    await expect(promise).rejects.toMatchObject({
      name: 'LlmAbortError',
      status: 499,
      code: 'LLM_ABORTED',
      message: 'Client disconnected during Phase 2 request.',
    });

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(capturedSignal?.aborted).toBe(true);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalledWith('abort', expect.any(Function));
    expect(telemetry).toHaveLength(1);
    expect(telemetry[0]).toMatchObject({
      ok: false,
      status: 499,
      errorCategory: 'timeout',
    });
  });

  it('fails fast with zero SDK calls when signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort('already cancelled');
    const createSpy = vi.spyOn(ai.interactions, 'create');
    const telemetry: CallTelemetryRecord[] = [];

    await expect(
      callHeliumJson({
        ...BASE_PARAMS,
        signal: controller.signal,
        onTelemetry: (rec) => telemetry.push(rec),
      })
    ).rejects.toMatchObject({
      name: 'LlmAbortError',
      status: 499,
      message: 'already cancelled',
    });

    expect(createSpy).not.toHaveBeenCalled();
    expect(telemetry).toHaveLength(1);
    expect(telemetry[0]).toMatchObject({ ok: false, status: 499, errorCategory: 'timeout' });
  });

  it('preserves existing fail-fast behavior for 429 quota, 403 auth, and 400 bad request errors', async () => {
    for (const [status, rawMsg, expectedCategory] of [
      [429, 'RESOURCE_EXHAUSTED: quota exceeded', 'rate_limit_429'],
      [403, 'PERMISSION_DENIED', 'auth_error'],
      [400, 'Invalid request payload', 'bad_request_400'],
    ] as const) {
      const err = Object.assign(new Error(rawMsg), { status });
      const createSpy = vi.spyOn(ai.interactions, 'create').mockRejectedValue(err);
      const telemetry: CallTelemetryRecord[] = [];

      await expect(
        callHeliumJson({
          ...BASE_PARAMS,
          timeoutMs: 5_000,
          onTelemetry: (rec) => telemetry.push(rec),
        })
      ).rejects.toBe(err);

      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(telemetry).toHaveLength(1);
      expect(telemetry[0]).toMatchObject({ ok: false, status, errorCategory: expectedCategory });
      createSpy.mockRestore();
    }
  });

  it('preserves single retry on transient 503 error and succeeds on attempt 2', async () => {
    vi.useFakeTimers();
    const createSpy = vi
      .spyOn(ai.interactions, 'create')
      .mockRejectedValueOnce(Object.assign(new Error('Service unavailable'), { status: 503 }))
      .mockResolvedValueOnce({ output_text: '{"recovered":true}' } as never);
    const telemetry: CallTelemetryRecord[] = [];

    const promise = callHeliumJson({
      ...BASE_PARAMS,
      timeoutMs: 5_000,
      onTelemetry: (rec) => telemetry.push(rec),
    });

    await vi.advanceTimersByTimeAsync(500);
    const result = await promise;

    expect(result).toEqual({ recovered: true });
    expect(createSpy).toHaveBeenCalledTimes(2);
    expect(telemetry.map((t) => ({ attempt: t.attempt, ok: t.ok, status: t.status }))).toEqual([
      { attempt: 1, ok: false, status: 503 },
      { attempt: 2, ok: true, status: 200 },
    ]);
  });

  it('aborts retry backoff immediately when external signal fires after a transient 503', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const createSpy = vi
      .spyOn(ai.interactions, 'create')
      .mockRejectedValueOnce(Object.assign(new Error('Service unavailable'), { status: 503 }));

    const promise = callHeliumJson({
      ...BASE_PARAMS,
      timeoutMs: 5_000,
      signal: controller.signal,
    });

    // Let attempt 1 settle into backoff timer
    await Promise.resolve();
    await Promise.resolve();
    controller.abort(new Error('Disconnected during retry wait'));

    await expect(promise).rejects.toMatchObject({
      name: 'LlmAbortError',
      status: 499,
      message: 'Disconnected during retry wait',
    });
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it('resolves default timeout from env var with safe fallback and classifies AbortError as timeout', () => {
    expect(resolveDefaultLlmTimeoutMs()).toBe(DEFAULT_LLM_CALL_TIMEOUT_MS);
    process.env.LLM_CALL_TIMEOUT_MS = '45000';
    expect(resolveDefaultLlmTimeoutMs()).toBe(45_000);
    process.env.LLM_CALL_TIMEOUT_MS = '-10';
    expect(resolveDefaultLlmTimeoutMs()).toBe(DEFAULT_LLM_CALL_TIMEOUT_MS);
    process.env.LLM_CALL_TIMEOUT_MS = 'not-a-number';
    expect(resolveDefaultLlmTimeoutMs()).toBe(DEFAULT_LLM_CALL_TIMEOUT_MS);

    const abortErr = new Error('Cancelled');
    abortErr.name = 'AbortError';
    expect(categorizeError(abortErr)).toBe('timeout');
    expect(extractErrorDetails(Object.assign(new Error('Gemini request timed out after 100 ms.'), { status: 504 }))).toEqual({
      status: 504,
      message: 'Gemini request timed out after 100 ms.',
    });
  });

  it('marks timed-out controls_safety assessment as failed/incomplete and blocks GO in decision gate', () => {
    const timeoutMsg = 'Gemini request timed out after 120000 ms.';
    const safetyValidation = validateSafetyAssessmentOutcome({
      raw: null,
      skipped: false,
      error: timeoutMsg,
    });
    expect(safetyValidation.executionStatus).toBe('failed');
    expect(safetyValidation.outcome).toBe('failed');
    expect(safetyValidation.valid).toBe(false);
    expect(safetyValidation.reason).toContain(timeoutMsg);

    const project = {
      id: 'v3_timeout_check',
      title: 'Heated Pressurized Fuel Vessel',
      brief: {
        rawIdea: 'Heated pressurized flammable fuel vessel with pressure relief valve.',
        problem: 'Contain heated pressurized fuel safely.',
        primaryFunction: 'Store pressurized fuel.',
        domain: 'Pressure vessel',
      },
      nodes: [
        {
          id: 't_hoop',
          type: 'target',
          title: 'Max hoop stress',
          summary: 'Keep hoop stress <= 140 MPa',
          value: '140',
          unit: 'MPa',
          basis: 'user_provided' as const,
        },
      ],
    };
    const routing = classifyEngineeringDomain(project);
    const calcs: Phase2Calculation[] = [
      {
        id: 'c_hoop',
        title: 'Hoop stress',
        purpose: 'Check stress',
        domain: 'structural_mechanics',
        formula: 'P * r / t',
        resultUnit: 'MPa',
        inputs: [],
        comparison: '<=',
        targetValue: '140',
        targetUnit: 'MPa',
        targetId: 't_hoop',
        status: 'computed',
        computedValue: 125,
        computedDisplay: '125 MPa',
        checkStatus: 'pass',
        marginPercent: 10.7,
      },
    ];

    const gate = evaluatePhase2DecisionGate({
      candidateVerdict: 'GO',
      calculations: calcs,
      activeTargets: project.nodes,
      reviewRaw: { verdict: 'PASS', summary: 'Math looks clean.', issues: [], missingChecks: [] },
      reviewerSkipped: false,
      safetyAssessmentRaw: null,
      safetyAssessmentSkipped: false,
      safetyAssessmentError: timeoutMsg,
      sanityIssues: [],
      routing,
      dispatchedRoles: ['engineering_analyst', 'controls_safety', 'chief_engineer', 'chief_reviewer'],
      completedAssessments: ['engineering_analyst', 'chief_engineer', 'chief_reviewer'],
      currentFailCount: 0,
      decidedAt: '2026-12-31T17:40:00.000Z',
    });

    expect(gate.finalVerdict).not.toBe('GO');
    expect(gate.record.safety?.executionStatus).toBe('failed');
    expect(gate.record.safety?.assessmentCompleted).toBe(false);
    expect(gate.record.blockers.some((b) => b.code === 'safety_assessment_failed')).toBe(true);
    expect(gate.record.completedAssessments).not.toContain('controls_safety');
  });
});
