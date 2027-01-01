import { GoogleGenAI } from '@google/genai';
import { DEFAULT_MODEL } from './constants.ts';

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export function extractErrorDetails(err: unknown): { status: number; message: string } {
  const errorObj = (err && typeof err === 'object' ? err : {}) as Record<string, unknown>;
  const rawMessage =
    typeof errorObj.message === 'string'
      ? errorObj.message
      : 'Unexpected error communicating with Gemini.';
  const statusCode =
    typeof errorObj.status === 'number'
      ? errorObj.status
      : typeof errorObj.statusCode === 'number'
        ? errorObj.statusCode
        : 500;

  if (
    statusCode === 403 ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('API key not valid')
  ) {
    return {
      status: 403,
      message: 'Gemini API access failed authentication. Check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (statusCode === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Gemini API rate limit or quota reached. Wait a moment and retry.',
    };
  }
  return {
    status: statusCode >= 400 && statusCode < 600 ? statusCode : 500,
    message: rawMessage.slice(0, 400),
  };
}

export function safeParseJson<T = Record<string, unknown>>(rawText: string | undefined): T {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) {
    throw new Error('Model returned an empty response.');
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new Error('Model output could not be parsed as JSON.');
    }
    return JSON.parse(match[0]) as T;
  }
}

export type LlmThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export type LlmErrorCategory =
  | 'auth_error'
  | 'rate_limit_429'
  | 'bad_request_400'
  | 'timeout'
  | 'server_5xx'
  | 'network_error'
  | 'parse_error'
  | 'empty_response'
  | 'unknown_error';

export interface CallTelemetryRecord {
  event: 'llm_call';
  model: string;
  role?: string;
  endpoint?: string;
  thinkingLevel?: LlmThinkingLevel;
  attempt: number;
  maxAttempts: number;
  durationMs: number;
  status: number;
  ok: boolean;
  errorCategory?: LlmErrorCategory;
  inputTokens?: number;
  outputTokens?: number;
  thoughtTokens?: number;
  cachedTokens?: number;
  totalTokens?: number;
}

export function categorizeError(err: unknown): LlmErrorCategory {
  const errorObj = (err && typeof err === 'object' ? err : {}) as Record<string, unknown>;
  const rawMessage = typeof errorObj.message === 'string' ? errorObj.message : '';
  const statusCode =
    typeof errorObj.status === 'number'
      ? errorObj.status
      : typeof errorObj.statusCode === 'number'
        ? errorObj.statusCode
        : 0;

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    /PERMISSION_DENIED|API_KEY_INVALID|API key not valid/i.test(rawMessage)
  ) {
    return 'auth_error';
  }
  if (statusCode === 429 || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(rawMessage)) {
    return 'rate_limit_429';
  }
  if (statusCode === 400) return 'bad_request_400';
  if (
    statusCode === 504 ||
    statusCode === 499 ||
    errorObj.name === 'LlmTimeoutError' ||
    errorObj.name === 'LlmAbortError' ||
    errorObj.name === 'AbortError' ||
    /timeout|aborted|ETIMEDOUT/i.test(rawMessage)
  ) {
    return 'timeout';
  }
  if (/empty response/i.test(rawMessage)) return 'empty_response';
  if (/could not be parsed as JSON|JSON/i.test(rawMessage)) return 'parse_error';
  if (statusCode >= 500 && statusCode < 600) return 'server_5xx';
  if (/fetch failed|ECONNRESET|ENOTFOUND|network/i.test(rawMessage)) return 'network_error';
  return 'unknown_error';
}

export function emitRedactedTelemetry(record: CallTelemetryRecord): void {
  const safe: CallTelemetryRecord = {
    event: 'llm_call',
    model: record.model,
    role: record.role,
    endpoint: record.endpoint,
    thinkingLevel: record.thinkingLevel,
    attempt: record.attempt,
    maxAttempts: record.maxAttempts,
    durationMs: Math.round(record.durationMs),
    status: record.status,
    ok: record.ok,
    ...(record.errorCategory ? { errorCategory: record.errorCategory } : {}),
    ...(typeof record.inputTokens === 'number' ? { inputTokens: record.inputTokens } : {}),
    ...(typeof record.outputTokens === 'number' ? { outputTokens: record.outputTokens } : {}),
    ...(typeof record.thoughtTokens === 'number' ? { thoughtTokens: record.thoughtTokens } : {}),
    ...(typeof record.cachedTokens === 'number' ? { cachedTokens: record.cachedTokens } : {}),
    ...(typeof record.totalTokens === 'number' ? { totalTokens: record.totalTokens } : {}),
  };
  console.info('[llm]', JSON.stringify(safe));
}

export function extractUsageTokens(usage: unknown): {
  inputTokens?: number;
  outputTokens?: number;
  thoughtTokens?: number;
  cachedTokens?: number;
  totalTokens?: number;
} {
  if (!usage || typeof usage !== 'object') return {};
  const u = usage as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  return {
    inputTokens: num(u.total_input_tokens),
    outputTokens: num(u.total_output_tokens),
    thoughtTokens: num(u.total_thought_tokens),
    cachedTokens: num(u.total_cached_tokens),
    totalTokens: num(u.total_tokens),
  };
}

export const DEFAULT_LLM_CALL_TIMEOUT_MS = 120_000;

export function resolveDefaultLlmTimeoutMs(): number {
  const raw = process.env.LLM_CALL_TIMEOUT_MS;
  if (raw) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return DEFAULT_LLM_CALL_TIMEOUT_MS;
}

export interface LlmCodedError extends Error {
  status: number;
  code: 'LLM_TIMEOUT' | 'LLM_ABORTED';
}

function createLlmTimeoutError(timeoutMs: number): LlmCodedError {
  const err = new Error(`Gemini request timed out after ${timeoutMs} ms.`) as LlmCodedError;
  err.name = 'LlmTimeoutError';
  err.status = 504;
  err.code = 'LLM_TIMEOUT';
  return err;
}

function createLlmAbortError(reason?: unknown): LlmCodedError {
  const detail =
    reason instanceof Error
      ? reason.message
      : typeof reason === 'string' && reason.trim()
        ? reason.trim()
        : 'Gemini request was aborted by caller.';
  const err = new Error(detail) as LlmCodedError;
  err.name = 'LlmAbortError';
  err.status = 499;
  err.code = 'LLM_ABORTED';
  return err;
}

function isNonRetryableTimeoutOrAbort(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as Record<string, unknown>;
  return (
    e.status === 504 ||
    e.status === 499 ||
    e.code === 'LLM_TIMEOUT' ||
    e.code === 'LLM_ABORTED' ||
    e.name === 'LlmTimeoutError' ||
    e.name === 'LlmAbortError' ||
    e.name === 'AbortError'
  );
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  if (signal.aborted) {
    return Promise.reject(createLlmAbortError(signal.reason));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createLlmAbortError(signal.reason));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function callHeliumJson(params: {
  systemInstruction: string;
  input: string;
  schema: Record<string, unknown>;
  thinkingLevel?: LlmThinkingLevel;
  timeoutMs?: number;
  signal?: AbortSignal;
  telemetryMeta?: { role?: string; endpoint?: string };
  onTelemetry?: (record: CallTelemetryRecord) => void;
}): Promise<Record<string, unknown>> {
  const maxAttempts = 2;
  const thinkingLevel = params.thinkingLevel ?? 'medium';
  const effectiveTimeoutMs =
    typeof params.timeoutMs === 'number' && Number.isFinite(params.timeoutMs) && params.timeoutMs > 0
      ? Math.floor(params.timeoutMs)
      : resolveDefaultLlmTimeoutMs();
  let lastErr: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const startMs = performance.now();
    if (params.signal?.aborted) {
      const abortErr = createLlmAbortError(params.signal.reason);
      const record: CallTelemetryRecord = {
        event: 'llm_call',
        model: DEFAULT_MODEL,
        role: params.telemetryMeta?.role,
        endpoint: params.telemetryMeta?.endpoint,
        thinkingLevel,
        attempt,
        maxAttempts,
        durationMs: performance.now() - startMs,
        status: abortErr.status,
        ok: false,
        errorCategory: 'timeout',
      };
      emitRedactedTelemetry(record);
      params.onTelemetry?.(record);
      throw abortErr;
    }

    const attemptController = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onExternalAbort: (() => void) | undefined;
    let rejectRace: ((err: unknown) => void) | undefined;
    let settled = false;

    const abortRace = new Promise<never>((_resolve, reject) => {
      rejectRace = reject;
    });

    if (params.signal) {
      onExternalAbort = () => {
        const abortErr = createLlmAbortError(params.signal?.reason);
        if (!attemptController.signal.aborted) {
          attemptController.abort(abortErr);
        }
        if (!settled) {
          settled = true;
          rejectRace?.(abortErr);
        }
      };
      params.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    timer = setTimeout(() => {
      const timeoutErr = createLlmTimeoutError(effectiveTimeoutMs);
      if (!attemptController.signal.aborted) {
        attemptController.abort(timeoutErr);
      }
      if (!settled) {
        settled = true;
        rejectRace?.(timeoutErr);
      }
    }, effectiveTimeoutMs);

    try {
      const requestPromise = ai.interactions.create(
        {
          model: DEFAULT_MODEL,
          system_instruction: params.systemInstruction,
          input: params.input,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: params.schema,
          },
          generation_config: {
            thinking_level: thinkingLevel,
          },
          store: false,
        },
        {
          timeout_ms: effectiveTimeoutMs,
          signal: attemptController.signal,
        }
      );
      requestPromise.catch(() => {});
      const interaction = await Promise.race([requestPromise, abortRace]);
      settled = true;
      const parsed = safeParseJson<Record<string, unknown>>(interaction.output_text);
      const usage = extractUsageTokens((interaction as unknown as Record<string, unknown>).usage);
      const record: CallTelemetryRecord = {
        event: 'llm_call',
        model: DEFAULT_MODEL,
        role: params.telemetryMeta?.role,
        endpoint: params.telemetryMeta?.endpoint,
        thinkingLevel,
        attempt,
        maxAttempts,
        durationMs: performance.now() - startMs,
        status: 200,
        ok: true,
        ...usage,
      };
      emitRedactedTelemetry(record);
      params.onTelemetry?.(record);
      return parsed;
    } catch (err) {
      settled = true;
      lastErr = err;
      const details = extractErrorDetails(err);
      const record: CallTelemetryRecord = {
        event: 'llm_call',
        model: DEFAULT_MODEL,
        role: params.telemetryMeta?.role,
        endpoint: params.telemetryMeta?.endpoint,
        thinkingLevel,
        attempt,
        maxAttempts,
        durationMs: performance.now() - startMs,
        status: details.status,
        ok: false,
        errorCategory: categorizeError(err),
      };
      emitRedactedTelemetry(record);
      params.onTelemetry?.(record);
      // Fail fast on auth, bad request, quota/rate-limit, timeout, and caller abort
      if (
        details.status === 400 ||
        details.status === 403 ||
        details.status === 429 ||
        isNonRetryableTimeoutOrAbort(err)
      ) {
        break;
      }
      if (attempt < maxAttempts) {
        try {
          await waitWithSignal(500 * attempt, params.signal);
        } catch (waitAbortErr) {
          lastErr = waitAbortErr;
          break;
        }
      }
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      if (params.signal && onExternalAbort) {
        params.signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }
  throw lastErr ?? new Error('Model request failed.');
}

/**
 * Best-effort provider token count via @google/genai ai.models.countTokens.
 * Combines systemInstruction + input inside `contents` for counting ONLY
 * (never generation), because Gemini Developer API rejects config.systemInstruction.
 * Never throws: returns { ok: false, reason } when offline, unconfigured, or timed out.
 */
export async function countTokensSafe(params: {
  systemInstruction?: string;
  input: string;
  model?: string;
  timeoutMs?: number;
}): Promise<{ ok: true; totalTokens: number } | { ok: false; reason: string }> {
  if (!process.env.GEMINI_API_KEY) {
    return { ok: false, reason: 'GEMINI_API_KEY not configured.' };
  }
  const combined = [params.systemInstruction, params.input].filter(Boolean).join('\n\n');
  const timeoutMs = params.timeoutMs ?? 5000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const countPromise = ai.models.countTokens({
      model: params.model ?? DEFAULT_MODEL,
      contents: combined,
    });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('countTokens timeout')), timeoutMs);
    });
    const res = await Promise.race([countPromise, timeoutPromise]);
    if (typeof res.totalTokens === 'number' && Number.isFinite(res.totalTokens)) {
      return { ok: true, totalTokens: res.totalTokens };
    }
    return { ok: false, reason: 'Provider did not return totalTokens.' };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'countTokens request failed.',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

