import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FilePlus2,
  Lock,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ProjectFile } from '../types/project';

interface BriefAndFilesViewProps {
  project: ProjectFile;
  library: ProjectFile[];
  importError: string | null;
  onClearImportError: () => void;
  onRenameProject: (title: string) => void;
  onExportJson: () => void;
  onTriggerImport: () => void;
  onNewProject: () => void;
  onLoadProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onRunTeamReview: () => void;
  isRunningTeam: boolean;
  onToggleLane: (laneId: 'cad_design' | 'thermal_fluid_fea_cfd' | 'manufacturing') => void;
}

export function BriefAndFilesView({
  project,
  library,
  importError,
  onClearImportError,
  onRenameProject,
  onExportJson,
  onTriggerImport,
  onNewProject,
  onLoadProject,
  onDeleteProject,
  onRunTeamReview,
  isRunningTeam,
  onToggleLane,
}: BriefAndFilesViewProps) {
  const [copied, setCopied] = useState(false);
  const serialized = JSON.stringify(project, null, 2);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(serialized);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be blocked in sandbox
    }
  };

  return (
    <div className="flex-1 overflow-y-auto slim-scroll bg-canvas p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header + core actions */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">Brief, Review & Project File</h2>
            <p className="text-xs text-ink-secondary mt-0.5 tabular-nums">
              {project.lanes.filter((l) => l.active).length} active lanes ·{' '}
              {project.sources.length} sources · {project.map.nodes.length} web nodes ·{' '}
              {project.lastRun.callsUsed}/{project.lastRun.callCap} model calls last run
            </p>
          </div>
          <button
            type="button"
            disabled={isRunningTeam}
            onClick={onRunTeamReview}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blueprint hover:bg-blueprint-hover text-xs font-medium text-white disabled:opacity-50"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{isRunningTeam ? 'Running team...' : 'Run Review & Brief'}</span>
          </button>
        </div>

        {/* Active lanes (simple toggles) */}
        <section className="rounded-lg border border-rule bg-sheet p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">Active Lanes</h3>
            <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
              <Lock className="w-3 h-3" />
              DesignOS locked
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {project.lanes.map((lane) => (
              <div
                key={lane.id}
                className={`rounded-md border p-3 text-xs space-y-2 ${
                  lane.active ? 'border-blueprint/60 bg-blueprint-tint/30' : 'border-rule bg-canvas/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{lane.shortLabel}</span>
                  <button
                    type="button"
                    onClick={() => onToggleLane(lane.id)}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                      lane.active
                        ? 'bg-blueprint text-white border-blueprint'
                        : 'bg-sheet text-ink-secondary border-rule hover:text-ink'
                    }`}
                  >
                    {lane.active ? 'On' : 'Off'}
                  </button>
                </div>
                <p className="text-ink-secondary leading-relaxed">{lane.reason}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Independent Reviewer Report */}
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
              Not run yet. The Reviewer executes in a separate call with zero chat history to audit units, invented values, risks, and citations.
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

        {/* Active Lane Specialist Notes (Questions, Data Needed, Risks — no calcs/CAD) */}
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
                          · {d.item} <span className="font-mono text-ink-muted">({d.expectedUnit})</span>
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

        {/* Documenter Readable Phase 1 Brief */}
        <section className="rounded-lg border border-rule bg-sheet p-4 space-y-3">
          <h3 className="text-sm font-semibold text-ink">Documenter Phase 1 Brief</h3>
          {!project.phase1Brief ? (
            <p className="text-xs text-ink-muted">
              Click <strong>Run Review & Brief</strong> above (or in chat) to generate a readable Phase 1 brief.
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

        {/* Single-File JSON Management */}
        <section className="rounded-lg border border-rule bg-sheet p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-ink">Project JSON File</h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onNewProject}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
              <button
                type="button"
                onClick={onTriggerImport}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-forest-ink" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={onExportJson}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-blueprint hover:bg-blueprint-hover text-xs font-medium text-white"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
            </div>
          </div>

          {importError && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-crimson-ink/30 bg-crimson-tint text-xs text-crimson-ink">
              <span>{importError}</span>
              <button type="button" onClick={onClearImportError} className="underline font-medium">
                Dismiss
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label htmlFor="proj-name-field" className="block text-[11px] font-medium text-ink-secondary">
                Project title
              </label>
              <input
                id="proj-name-field"
                type="text"
                value={project.title}
                onChange={(e) => onRenameProject(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md border border-rule bg-sheet text-xs text-ink focus:border-blueprint focus:outline-none"
              />
            </div>
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-ink-secondary">
                Saved locally ({library.length})
              </div>
              <ul className="space-y-1 max-h-32 overflow-y-auto slim-scroll">
                {library.map((item) => (
                  <li
                    key={item.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-xs ${
                      item.id === project.id ? 'border-blueprint/50 bg-blueprint-tint/40' : 'border-rule'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onLoadProject(item.id)}
                      className="flex-1 text-left truncate text-ink font-medium"
                    >
                      {item.title}
                    </button>
                    {library.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteProject(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="text-ink-muted hover:text-crimson-ink"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
