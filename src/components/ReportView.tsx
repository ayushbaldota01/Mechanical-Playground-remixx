import { AlertTriangle, CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import type { ProjectFile } from '../types/project';

interface ReportViewProps {
  project: ProjectFile;
  onRunTeamReview: () => void;
  isRunningTeam: boolean;
  onToggleLane: (laneId: 'cad_design' | 'thermal_fluid_fea_cfd' | 'manufacturing') => void;
  onOpenProveMath: () => void;
}

export function ReportView({
  project,
  onRunTeamReview,
  isRunningTeam,
  onToggleLane,
  onOpenProveMath,
}: ReportViewProps) {
  const verdict = project.phase2.verdict;
  const calcs = project.phase2.calculations;

  return (
    <div className="flex-1 overflow-y-auto slim-scroll bg-canvas p-5 md:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Clean header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-4">
          <div>
            <h2 className="text-lg font-semibold text-ink tracking-tight">
              Engineering Report
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5 tabular-nums">
              {project.lanes.filter((l) => l.active).length} active lanes ·{' '}
              {project.sources.length} sources · {calcs.length} calculations ·{' '}
              {project.lastRun.callsUsed}/{project.lastRun.callCap} calls last run
            </p>
          </div>
          <button
            type="button"
            disabled={isRunningTeam}
            onClick={onRunTeamReview}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blueprint hover:bg-blueprint-hover text-xs font-medium text-white disabled:opacity-50"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{isRunningTeam ? 'Building report...' : 'Build Report & Audit'}</span>
          </button>
        </div>

        {/* Compact inline lane strip */}
        <section className="rounded-lg border border-rule bg-sheet px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-ink-secondary mr-1">Active lanes:</span>
            {project.lanes.map((lane) => (
              <button
                key={lane.id}
                type="button"
                onClick={() => onToggleLane(lane.id)}
                title={lane.reason}
                className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                  lane.active
                    ? 'bg-blueprint text-white border-blueprint'
                    : 'bg-canvas text-ink-secondary border-rule hover:text-ink'
                }`}
              >
                {lane.shortLabel}
              </button>
            ))}
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
            <Lock className="w-3 h-3" />
            DesignOS locked
          </span>
        </section>

        {/* Phase 2 Feasibility Summary (only shown when Prove has run or calcs exist) */}
        {(verdict || calcs.length > 0) && (
          <section className="rounded-lg border border-rule bg-sheet p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h3 className="text-sm font-semibold text-ink">Phase 2 Feasibility &amp; Verdict</h3>
                {verdict && (
                  <span
                    className={`font-mono text-xs font-semibold ${
                      verdict.verdict === 'GO'
                        ? 'text-forest-ink'
                        : verdict.verdict === 'STOP'
                          ? 'text-crimson-ink'
                          : 'text-amber-ink'
                    }`}
                  >
                    {verdict.verdict} · Fails {project.phase2.failCount}/3
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onOpenProveMath}
                className="text-xs font-medium text-blueprint hover:underline"
              >
                Edit calculations
              </button>
            </div>

            {verdict && (
              <p className="text-xs text-ink-secondary leading-relaxed">{verdict.summary}</p>
            )}

            {calcs.length > 0 && (
              <div className="overflow-x-auto border border-rule rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-canvas text-[10.5px] uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="py-1.5 px-3">Check</th>
                      <th className="py-1.5 px-3">Formula</th>
                      <th className="py-1.5 px-3">Result</th>
                      <th className="py-1.5 px-3">Margin</th>
                      <th className="py-1.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {calcs.map((c) => (
                      <tr key={c.id}>
                        <td className="py-1.5 px-3 font-medium text-ink">{c.title}</td>
                        <td className="py-1.5 px-3 font-mono text-[11px] text-ink-secondary">
                          {c.formula}
                        </td>
                        <td className="py-1.5 px-3 font-mono tabular-nums text-ink">
                          {c.computedDisplay ?? (c.status === 'blocked' ? 'Unknown input' : 'Error')}
                        </td>
                        <td className="py-1.5 px-3 font-mono tabular-nums text-ink-secondary">
                          {c.marginPercent !== undefined
                            ? `${c.marginPercent >= 0 ? '+' : ''}${c.marginPercent}%`
                            : '—'}
                        </td>
                        <td
                          className={`py-1.5 px-3 font-mono text-[11px] font-semibold uppercase ${
                            c.checkStatus === 'pass'
                              ? 'text-forest-ink'
                              : c.checkStatus === 'fail' || c.status === 'error'
                                ? 'text-crimson-ink'
                                : 'text-amber-ink'
                          }`}
                        >
                          {c.status === 'blocked'
                            ? 'BLOCKED'
                            : c.status === 'error'
                              ? 'ERROR'
                              : c.checkStatus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Independent Reviewer Audit */}
        <section className="rounded-lg border border-rule bg-sheet p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">Independent Reviewer</h3>
            {project.review && (
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  project.review.verdict === 'PASS' ? 'text-forest-ink' : 'text-amber-ink'
                }`}
              >
                {project.review.verdict === 'PASS' ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <AlertTriangle className="w-4 h-4" />
                )}
                <span>
                  {project.review.verdict} · {project.review.fixRoundsUsed} fix round
                </span>
              </span>
            )}
          </div>

          {!project.review ? (
            <p className="text-xs text-ink-muted">
              Not audited yet. Click <strong>Build Report &amp; Audit</strong> to run the zero-chat-history Reviewer checking units, invented values, risks, and citations.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <p className="text-ink-secondary leading-relaxed">{project.review.summary}</p>
              {project.review.issues.length > 0 && (
                <ul className="divide-y divide-rule border border-rule rounded-md">
                  {project.review.issues.map((issue) => (
                    <li key={issue.id} className="p-3 space-y-1">
                      <div className="font-medium text-ink">
                        <span
                          className={
                            issue.severity === 'critical' ? 'text-crimson-ink' : 'text-amber-ink'
                          }
                        >
                          {issue.severity.toUpperCase()}
                        </span>{' '}
                        · {issue.category.replace('_', ' ')}
                      </div>
                      <p className="text-ink-secondary">{issue.description}</p>
                      <p className="text-ink-muted">Suggested fix: {issue.suggestedFix}</p>
                    </li>
                  ))}
                </ul>
              )}
              {project.review.missingChecks.length > 0 && (
                <div className="text-[11px] text-ink-muted">
                  Test needed: {project.review.missingChecks.join(' · ')}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Active Lane Specialist Notes */}
        {project.specialistNotes.length > 0 && (
          <section className="rounded-lg border border-rule bg-sheet p-4 space-y-3">
            <h3 className="text-sm font-semibold text-ink">Active Lane Specialist Notes</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {project.specialistNotes.map((note) => (
                <div
                  key={note.lane}
                  className="rounded-md border border-rule bg-canvas/50 p-3.5 text-xs space-y-2"
                >
                  <div className="font-semibold text-ink capitalize">
                    {note.role} · {note.lane.replace(/_/g, ' ')}
                  </div>
                  <p className="text-ink-secondary">{note.summary}</p>
                  <div>
                    <div className="font-medium text-ink mb-1">Key questions</div>
                    <ul className="list-disc pl-4 space-y-0.5 text-ink-secondary">
                      {note.keyQuestions.map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="font-medium text-ink mb-1">Data needed</div>
                    <ul className="space-y-0.5 text-ink-secondary">
                      {note.dataNeeded.map((d, idx) => (
                        <li key={idx}>
                          · {d.item}{' '}
                          <span className="font-mono text-ink-muted">({d.expectedUnit})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="font-medium text-ink mb-1">Risks</div>
                    <ul className="space-y-0.5 text-ink-secondary">
                      {note.risks.map((r, idx) => (
                        <li key={idx}>
                          · <span className="font-medium text-ink">{r.risk}</span> ({r.severity}):{' '}
                          {r.mechanism}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Documenter Engineering Brief */}
        <section className="rounded-lg border border-rule bg-sheet p-4 space-y-3">
          <h3 className="text-sm font-semibold text-ink">Documenter Brief</h3>
          {!project.phase1Brief ? (
            <p className="text-xs text-ink-muted">
              Click <strong>Build Report &amp; Audit</strong> above to generate a plain-language engineering brief separating provided, sourced, assumed, and unknown facts.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="text-xs text-ink-secondary leading-relaxed">
                <strong className="text-ink">{project.phase1Brief.title}: </strong>
                {project.phase1Brief.executiveSummary}
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-ink bg-canvas/50 border border-rule rounded-md p-4">
                {project.phase1Brief.markdownBrief}
              </pre>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
