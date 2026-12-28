import { useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { evaluatePhase2Calculation } from '../lib/calcEngine';
import {
  BASIS_LABELS,
  type BasisStatus,
  type CalcComparisonOp,
  type Phase2Calculation,
  type Phase2State,
} from '../types/project';

interface Phase2ProveViewProps {
  phase2: Phase2State;
  hasIdea: boolean;
  isProving: boolean;
  sourcesCount: number;
  onRunProve: (opts?: { reuseExistingOnly?: boolean; forceRun?: boolean }) => void;
  onUpdateCalculations: (next: Phase2Calculation[]) => void;
  onStudentDecision: (action: 'pivot' | 'revise' | 'stop') => void;
  onOpenWeb: () => void;
}

export function Phase2ProveView({
  phase2,
  hasIdea,
  isProving,
  sourcesCount,
  onRunProve,
  onUpdateCalculations,
  onStudentDecision,
  onOpenWeb,
}: Phase2ProveViewProps) {
  const [showHistory, setShowHistory] = useState(false);

  const verdict = phase2.verdict;
  const calcs = phase2.calculations;
  const passCount = calcs.filter((c) => c.checkStatus === 'pass').length;
  const failCheckCount = calcs.filter((c) => c.checkStatus === 'fail').length;
  const blockedCount = calcs.filter((c) => c.status === 'blocked' || c.status === 'error').length;

  const verdictStyles =
    verdict?.verdict === 'GO'
      ? 'border-forest-ink/40 bg-forest-tint/70 text-forest-ink'
      : verdict?.verdict === 'STOP'
        ? 'border-crimson-ink/40 bg-crimson-tint/70 text-crimson-ink'
        : verdict?.verdict === 'CHANGE'
          ? 'border-amber-ink/40 bg-amber-tint/70 text-amber-ink'
          : 'border-rule bg-sheet text-ink';

  const handleUpdateCalc = (calcId: string, updater: (c: Phase2Calculation) => Phase2Calculation) => {
    const next = calcs.map((c) => (c.id === calcId ? evaluatePhase2Calculation(updater(c)) : c));
    onUpdateCalculations(next);
  };

  const handleAddCustomCalc = () => {
    const fresh: Phase2Calculation = evaluatePhase2Calculation({
      id: `custom_${Date.now().toString(36)}`,
      title: 'Custom Feasibility Check',
      purpose: 'Editable unit-checked equation (runs deterministically via mathjs).',
      domain: 'Thermodynamics',
      formula: 'm * cp * dT / t',
      resultUnit: 'W',
      comparison: '<=',
      targetValue: '',
      targetUnit: 'W',
      targetLabel: 'Max available power',
      inputs: [
        { symbol: 'm', label: 'Mass', value: '1', unit: 'kg', basis: 'assumed' },
        { symbol: 'cp', label: 'Specific heat', value: '', unit: 'J/(kg*K)', basis: 'unknown' },
        { symbol: 'dT', label: 'Temp rise', value: '20', unit: 'K', basis: 'assumed' },
        { symbol: 't', label: 'Warmup time', value: '60', unit: 's', basis: 'user_provided' },
      ],
      status: 'pending',
      checkStatus: 'none',
    });
    onUpdateCalculations([...calcs, fresh]);
  };

  const handleAddInput = (calcId: string) => {
    handleUpdateCalc(calcId, (c) => ({
      ...c,
      inputs: [
        ...c.inputs,
        {
          symbol: `x${c.inputs.length + 1}`,
          label: 'Variable',
          value: '',
          unit: '',
          basis: 'unknown',
        },
      ],
    }));
  };

  const handleDeleteInput = (calcId: string, idx: number) => {
    handleUpdateCalc(calcId, (c) => ({
      ...c,
      inputs: c.inputs.filter((_, i) => i !== idx),
    }));
  };

  const handleDeleteCalc = (calcId: string) => {
    onUpdateCalculations(calcs.filter((c) => c.id !== calcId));
  };

  return (
    <div className="flex-1 overflow-y-auto bg-canvas p-5 md:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header & actions */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-4">
          <div>
            <h2 className="text-lg font-semibold text-ink tracking-tight">
              Phase 2: Research &amp; Prove
            </h2>
            <p className="text-xs text-ink-secondary mt-1">
              Equations execute deterministically with <code className="font-mono">mathjs</code> unit checks — zero LLM arithmetic. Edit any input to recompute live.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAddCustomCalc}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-blueprint" />
              <span>Add calc</span>
            </button>
            {calcs.length > 0 && (
              <button
                type="button"
                onClick={() => onRunProve({ reuseExistingOnly: true })}
                disabled={isProving || phase2.needsStudentDecision}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-rule bg-sheet hover:bg-canvas disabled:opacity-50 text-xs font-medium text-ink transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 text-ink-secondary" />
                <span>Re-evaluate verdict</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onRunProve({ reuseExistingOnly: false })}
              disabled={!hasIdea || isProving || phase2.needsStudentDecision}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blueprint hover:bg-blueprint-hover disabled:opacity-50 text-white text-xs font-medium transition-colors"
            >
              {isProving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>{isProving ? 'Running checks...' : 'Run Phase 2 Prove'}</span>
            </button>
          </div>
        </div>

        {/* 3-Fail Gate: ask student instead of silently looping or relaxing targets */}
        {phase2.needsStudentDecision && (
          <div className="rounded-lg border border-crimson-ink/40 bg-crimson-tint/60 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-crimson-ink shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-crimson-ink">
                  Student decision required (3 failed attempts)
                </h3>
                <p className="text-xs text-ink leading-relaxed">
                  Three consecutive concept checks did not pass. Per engineering rules, change the <strong>concept</strong> — do not lower the target. Choose how to continue:
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pl-6">
              <button
                type="button"
                onClick={() => onStudentDecision('pivot')}
                className="px-3 py-1.5 rounded-md bg-blueprint text-white text-xs font-medium hover:bg-blueprint-hover"
              >
                Pivot concept (reset count)
              </button>
              <button
                type="button"
                onClick={() => onStudentDecision('revise')}
                className="px-3 py-1.5 rounded-md border border-rule-strong bg-sheet text-ink text-xs font-medium hover:bg-canvas"
              >
                Revise inputs / supply missing data
              </button>
              <button
                type="button"
                onClick={() => onStudentDecision('stop')}
                className="px-3 py-1.5 rounded-md border border-crimson-ink/40 bg-sheet text-crimson-ink text-xs font-medium hover:bg-crimson-tint"
              >
                Accept STOP verdict
              </button>
            </div>
          </div>
        )}

        {/* Verdict Card */}
        <section className={`rounded-lg border p-4 space-y-3 ${verdictStyles}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="font-mono text-sm font-bold tracking-wide uppercase">
                {verdict ? `Verdict: ${verdict.verdict}` : 'Verdict: Not evaluated yet'}
              </span>
              <span className="text-xs font-mono text-ink-secondary tabular-nums">
                Fails: {phase2.failCount}/3
              </span>
              {calcs.length > 0 && (
                <span className="text-xs text-ink-secondary tabular-nums">
                  · {passCount} pass · {failCheckCount} fail · {blockedCount} blocked/err
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenWeb}
              className="text-xs font-medium text-blueprint hover:underline"
            >
              View on web
            </button>
          </div>

          {verdict ? (
            <div className="space-y-2 text-xs text-ink">
              <p className="leading-relaxed">{verdict.summary}</p>
              {verdict.baselineComparison && (
                <p className="text-ink-secondary">
                  <strong className="text-ink font-medium">vs. simplest baseline: </strong>
                  {verdict.baselineComparison}
                </p>
              )}
              {verdict.keyReasons.length > 0 && (
                <ul className="list-disc pl-5 space-y-0.5 text-ink-secondary">
                  {verdict.keyReasons.map((reason, i) => (
                    <li key={i}>{reason}</li>
                  ))}
                </ul>
              )}
              {verdict.conceptChangeGuidance && verdict.verdict !== 'GO' && (
                <div className="pt-2 border-t border-rule/80">
                  <strong className="text-ink font-medium">Concept change (keep target): </strong>
                  <span className="text-ink-secondary">{verdict.conceptChangeGuidance}</span>
                </div>
              )}
              {verdict.citationsUsed.length > 0 && (
                <div className="pt-1 text-[11px] text-ink-muted font-mono break-all">
                  Cited: {verdict.citationsUsed.join(' · ')}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-ink-secondary">
              {hasIdea
                ? `Ready to generate first-principles equations using ${sourcesCount} retrieved source${sourcesCount === 1 ? '' : 's'}, run real unit-checked math via mathjs, and issue a GO / CHANGE / STOP verdict.`
                : 'Describe your mechanical idea in the chat panel first, then run Search Sources and Phase 2 Prove.'}
            </p>
          )}
        </section>

        {/* Calculation Cards */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
              Feasibility Calculations ({calcs.length})
            </h3>
            <span className="text-[11px] text-ink-muted">
              Unknown inputs stay blocked until supplied
            </span>
          </div>

          {calcs.length === 0 ? (
            <div className="rounded-lg border border-rule bg-sheet p-10 text-center space-y-2">
              <Calculator className="w-5 h-5 text-ink-muted mx-auto" />
              <p className="text-sm font-medium text-ink">No calculations yet</p>
              <p className="text-xs text-ink-muted max-w-md mx-auto">
                Click <strong>Run Phase 2 Prove</strong> to draft governing equations from your project and run them in code, or click <strong>Add calc</strong> to enter your own formula.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {calcs.map((calc) => (
                <article
                  key={calc.id}
                  className="rounded-lg border border-rule bg-sheet p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5 flex-1 min-w-[200px]">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={calc.title}
                          onChange={(e) =>
                            handleUpdateCalc(calc.id, (c) => ({ ...c, title: e.target.value }))
                          }
                          className="text-sm font-semibold text-ink bg-transparent border-b border-transparent hover:border-rule focus:border-blueprint focus:outline-none w-full"
                        />
                        <span className="text-[10.5px] font-mono text-ink-muted whitespace-nowrap">
                          {calc.domain}
                        </span>
                      </div>
                      <p className="text-xs text-ink-secondary">{calc.purpose}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[11px] font-medium border ${
                          calc.status === 'blocked'
                            ? 'border-amber-ink/30 bg-amber-tint text-amber-ink'
                            : calc.status === 'error'
                              ? 'border-crimson-ink/30 bg-crimson-tint text-crimson-ink'
                              : calc.checkStatus === 'pass'
                                ? 'border-forest-ink/30 bg-forest-tint text-forest-ink'
                                : calc.checkStatus === 'fail'
                                  ? 'border-crimson-ink/30 bg-crimson-tint text-crimson-ink'
                                  : 'border-rule bg-canvas text-ink-secondary'
                        }`}
                      >
                        {calc.checkStatus === 'pass' && <CheckCircle2 className="w-3 h-3" />}
                        {calc.checkStatus === 'fail' && <XCircle className="w-3 h-3" />}
                        {calc.status === 'blocked'
                          ? 'BLOCKED'
                          : calc.status === 'error'
                            ? 'ERROR'
                            : calc.checkStatus === 'pass'
                              ? 'PASS'
                              : calc.checkStatus === 'fail'
                                ? 'FAIL'
                                : 'COMPUTED'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteCalc(calc.id)}
                        aria-label="Delete calculation"
                        className="p-1 text-ink-muted hover:text-crimson-ink"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Formula + computed output strip */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center rounded-md border border-rule bg-canvas/60 px-3 py-2.5">
                    <div className="md:col-span-6 space-y-1">
                      <label className="text-[10px] uppercase tracking-wider text-ink-muted block">
                        Formula (mathjs)
                      </label>
                      <input
                        type="text"
                        value={calc.formula}
                        onChange={(e) =>
                          handleUpdateCalc(calc.id, (c) => ({ ...c, formula: e.target.value }))
                        }
                        className="w-full font-mono text-xs text-ink bg-sheet border border-rule rounded px-2 py-1 focus:border-blueprint focus:outline-none"
                      />
                    </div>
                    <div className="md:col-span-2 space-y-1">
                      <label className="text-[10px] uppercase tracking-wider text-ink-muted block">
                        Output unit
                      </label>
                      <input
                        type="text"
                        value={calc.resultUnit}
                        onChange={(e) =>
                          handleUpdateCalc(calc.id, (c) => ({ ...c, resultUnit: e.target.value }))
                        }
                        className="w-full font-mono text-xs text-ink bg-sheet border border-rule rounded px-2 py-1 focus:border-blueprint focus:outline-none"
                      />
                    </div>
                    <div className="md:col-span-4 md:text-right space-y-0.5">
                      <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                        Computed Result
                      </div>
                      <div className="font-mono text-base font-semibold text-ink tabular-nums">
                        {calc.computedDisplay ?? (calc.status === 'blocked' ? 'Needs input' : '—')}
                      </div>
                      {calc.marginPercent !== undefined && (
                        <div
                          className={`font-mono text-[11px] tabular-nums ${
                            calc.checkStatus === 'pass'
                              ? 'text-forest-ink'
                              : calc.checkStatus === 'fail'
                                ? 'text-crimson-ink'
                                : 'text-ink-muted'
                          }`}
                        >
                          Margin: {calc.marginPercent >= 0 ? '+' : ''}
                          {calc.marginPercent}%
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Target check row */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                    <span className="text-[11px] text-ink-muted">Target check:</span>
                    <select
                      value={calc.comparison ?? 'none'}
                      onChange={(e) =>
                        handleUpdateCalc(calc.id, (c) => ({
                          ...c,
                          comparison: e.target.value as CalcComparisonOp,
                        }))
                      }
                      className="px-2 py-1 rounded border border-rule bg-sheet font-mono text-xs text-ink"
                    >
                      <option value="none">No check</option>
                      <option value="<=">&le;</option>
                      <option value="<">&lt;</option>
                      <option value=">=">&ge;</option>
                      <option value=">">&gt;</option>
                    </select>
                    {calc.comparison && calc.comparison !== 'none' && (
                      <>
                        <input
                          type="text"
                          value={calc.targetValue ?? ''}
                          placeholder="Target value"
                          onChange={(e) =>
                            handleUpdateCalc(calc.id, (c) => ({ ...c, targetValue: e.target.value }))
                          }
                          className="w-24 px-2 py-1 rounded border border-rule bg-sheet font-mono text-xs text-ink"
                        />
                        <input
                          type="text"
                          value={calc.targetUnit ?? calc.resultUnit}
                          placeholder="Unit"
                          onChange={(e) =>
                            handleUpdateCalc(calc.id, (c) => ({ ...c, targetUnit: e.target.value }))
                          }
                          className="w-20 px-2 py-1 rounded border border-rule bg-sheet font-mono text-xs text-ink"
                        />
                        {calc.targetLabel && (
                          <span className="text-[11px] text-ink-muted">({calc.targetLabel})</span>
                        )}
                      </>
                    )}
                  </div>

                  {/* Inputs table */}
                  <div className="overflow-x-auto border border-rule rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-canvas text-[10.5px] uppercase tracking-wider text-ink-muted">
                        <tr>
                          <th className="py-1.5 px-2.5">Var</th>
                          <th className="py-1.5 px-2.5">Description</th>
                          <th className="py-1.5 px-2.5">Value</th>
                          <th className="py-1.5 px-2.5">Unit</th>
                          <th className="py-1.5 px-2.5">Basis</th>
                          <th className="py-1.5 px-2.5">Source / note</th>
                          <th className="py-1.5 px-2 w-8" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rule">
                        {calc.inputs.map((inp, idx) => (
                          <tr key={`${calc.id}_${idx}`}>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={inp.symbol}
                                onChange={(e) =>
                                  handleUpdateCalc(calc.id, (c) => ({
                                    ...c,
                                    inputs: c.inputs.map((row, i) =>
                                      i === idx ? { ...row, symbol: e.target.value } : row
                                    ),
                                  }))
                                }
                                className="w-16 font-mono text-xs text-ink bg-transparent border border-transparent hover:border-rule focus:border-blueprint rounded px-1 py-0.5 focus:outline-none"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={inp.label}
                                onChange={(e) =>
                                  handleUpdateCalc(calc.id, (c) => ({
                                    ...c,
                                    inputs: c.inputs.map((row, i) =>
                                      i === idx ? { ...row, label: e.target.value } : row
                                    ),
                                  }))
                                }
                                className="w-full min-w-[110px] text-xs text-ink bg-transparent border border-transparent hover:border-rule focus:border-blueprint rounded px-1 py-0.5 focus:outline-none"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={inp.value}
                                placeholder={inp.basis === 'unknown' ? 'unknown' : '0'}
                                onChange={(e) =>
                                  handleUpdateCalc(calc.id, (c) => ({
                                    ...c,
                                    inputs: c.inputs.map((row, i) =>
                                      i === idx
                                        ? {
                                            ...row,
                                            value: e.target.value,
                                            basis:
                                              e.target.value.trim() && row.basis === 'unknown'
                                                ? 'user_provided'
                                                : row.basis,
                                          }
                                        : row
                                    ),
                                  }))
                                }
                                className="w-20 font-mono text-xs text-ink bg-sheet border border-rule rounded px-1.5 py-0.5 tabular-nums focus:border-blueprint focus:outline-none"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={inp.unit}
                                placeholder="unit"
                                onChange={(e) =>
                                  handleUpdateCalc(calc.id, (c) => ({
                                    ...c,
                                    inputs: c.inputs.map((row, i) =>
                                      i === idx ? { ...row, unit: e.target.value } : row
                                    ),
                                  }))
                                }
                                className="w-20 font-mono text-xs text-ink bg-sheet border border-rule rounded px-1.5 py-0.5 focus:border-blueprint focus:outline-none"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <select
                                value={inp.basis}
                                onChange={(e) =>
                                  handleUpdateCalc(calc.id, (c) => ({
                                    ...c,
                                    inputs: c.inputs.map((row, i) =>
                                      i === idx
                                        ? { ...row, basis: e.target.value as BasisStatus }
                                        : row
                                    ),
                                  }))
                                }
                                className="text-[11px] bg-sheet border border-rule rounded px-1.5 py-0.5 text-ink"
                              >
                                {(['user_provided', 'sourced', 'assumed', 'unknown'] as BasisStatus[]).map(
                                  (b) => (
                                    <option key={b} value={b}>
                                      {BASIS_LABELS[b]}
                                    </option>
                                  )
                                )}
                              </select>
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={inp.sourceRef ?? ''}
                                placeholder="URL / DOI / why assumed"
                                onChange={(e) =>
                                  handleUpdateCalc(calc.id, (c) => ({
                                    ...c,
                                    inputs: c.inputs.map((row, i) =>
                                      i === idx ? { ...row, sourceRef: e.target.value } : row
                                    ),
                                  }))
                                }
                                className="w-full min-w-[130px] text-[11px] text-ink-secondary bg-transparent border border-transparent hover:border-rule focus:border-blueprint rounded px-1 py-0.5 focus:outline-none"
                              />
                            </td>
                            <td className="py-1.5 px-1 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteInput(calc.id, idx)}
                                aria-label="Remove variable"
                                className="text-ink-muted hover:text-crimson-ink"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleAddInput(calc.id)}
                      className="text-[11px] font-medium text-blueprint hover:underline"
                    >
                      + Add input variable
                    </button>
                    {calc.errorMessage && (
                      <p className="text-[11px] text-amber-ink font-mono">{calc.errorMessage}</p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Independent Reviewer Phase 2 Audit */}
        {phase2.review && (
          <section className="rounded-lg border border-rule bg-sheet p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className={`w-4 h-4 ${
                    phase2.review.verdict === 'PASS' ? 'text-forest-ink' : 'text-amber-ink'
                  }`}
                />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">
                  Independent Phase 2 Audit: {phase2.review.verdict}
                </h3>
              </div>
              <span className="text-[11px] font-mono text-ink-muted">No chat history</span>
            </div>
            <p className="text-xs text-ink-secondary">{phase2.review.summary}</p>
            {phase2.review.issues.length > 0 && (
              <ul className="space-y-1.5 pt-1">
                {phase2.review.issues.map((issue) => (
                  <li
                    key={issue.id}
                    className="rounded border border-rule bg-canvas/70 px-3 py-2 text-xs space-y-0.5"
                  >
                    <div className="font-mono text-[10.5px] text-amber-ink">
                      {issue.severity} · {issue.category}
                    </div>
                    <p className="text-ink">{issue.description}</p>
                    <p className="text-ink-muted">Fix: {issue.suggestedFix}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Attempt History */}
        {phase2.history.length > 0 && (
          <section className="rounded-lg border border-rule bg-sheet px-4 py-3 space-y-2">
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-semibold text-ink-secondary hover:text-ink"
            >
              <span>Concept attempt history ({phase2.history.length})</span>
              <span>{showHistory ? 'Hide' : 'Show'}</span>
            </button>
            {showHistory && (
              <div className="divide-y divide-rule text-xs pt-1">
                {phase2.history.map((item) => (
                  <div key={`${item.attemptNumber}_${item.timestamp}`} className="py-2 space-y-0.5">
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span className="text-ink font-semibold">Attempt #{item.attemptNumber}</span>
                      <span
                        className={
                          item.verdict === 'GO'
                            ? 'text-forest-ink'
                            : item.verdict === 'STOP'
                              ? 'text-crimson-ink'
                              : 'text-amber-ink'
                        }
                      >
                        {item.verdict}
                      </span>
                      <span className="text-ink-muted">
                        {new Date(item.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-ink-secondary">{item.summary}</p>
                    {item.failedCalcTitles.length > 0 && (
                      <p className="text-[11px] text-crimson-ink">
                        Failed: {item.failedCalcTitles.join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
