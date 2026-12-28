import { useState } from 'react';
import { Check, Copy, Download, FilePlus2, Trash2, Upload } from 'lucide-react';
import type { ProjectFile } from '../types/project';

interface JsonFileViewProps {
  project: ProjectFile;
  library: ProjectFile[];
  importError: string | null;
  onClearImportError: () => void;
  onRenameProject: (title: string) => void;
  onExportJson: () => void;
  onTriggerImport: () => void;
  onNewProject: () => void;
  onLoadProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
}

export function JsonFileView({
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
}: JsonFileViewProps) {
  const [copied, setCopied] = useState(false);
  const serialized = JSON.stringify(project, null, 2);
  const sizeKb = (new Blob([serialized]).size / 1024).toFixed(1);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(serialized);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in certain iframe policies
    }
  };

  return (
    <div className="flex-1 overflow-y-auto slim-scroll bg-canvas p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-ink">Single Project File</h2>
            <p className="text-xs text-ink-secondary">
              One portable JSON document holds the brief, map layout, lanes, chat history, approval state, and reserved Phase 2–3 slots.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onNewProject}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink transition-colors whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>New project</span>
            </button>
            <button
              type="button"
              onClick={onTriggerImport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import JSON</span>
            </button>
            <button
              type="button"
              onClick={onExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blueprint hover:bg-blueprint-hover text-xs font-medium text-white transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
          </div>
        </div>

        {importError && (
          <div className="flex items-start justify-between gap-3 px-4 py-3 rounded-lg border border-crimson-ink/30 bg-crimson-tint text-xs text-crimson-ink">
            <span>{importError}</span>
            <button
              type="button"
              onClick={onClearImportError}
              className="font-medium underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Active project settings + local auto-save library */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-2 rounded-lg border border-rule bg-sheet p-4 space-y-4">
            <div>
              <label
                htmlFor="proj-title-input"
                className="block text-[11px] font-medium text-ink-secondary mb-1"
              >
                Project title
              </label>
              <input
                id="proj-title-input"
                type="text"
                value={project.title}
                onChange={(e) => onRenameProject(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md border border-rule bg-sheet text-sm font-medium text-ink focus:border-blueprint focus:outline-none"
              />
            </div>

            <div className="text-xs text-ink-secondary space-y-1.5 pt-2 border-t border-rule tabular-nums">
              <div className="flex justify-between">
                <span className="text-ink-muted">Schema version</span>
                <span className="font-mono text-ink">{project.schemaVersion}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Nodes / Links</span>
                <span className="font-mono text-ink">
                  {project.map.nodes.length} / {project.map.edges.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Messages stored</span>
                <span className="font-mono text-ink">{project.messages.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">File size</span>
                <span className="font-mono text-ink">{sizeKb} KB</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Last saved</span>
                <span className="font-mono text-ink">
                  {new Date(project.updatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-rule space-y-2">
              <div className="text-[11px] font-medium text-ink-secondary">
                Saved locally in this browser ({library.length})
              </div>
              <ul className="space-y-1.5 max-h-52 overflow-y-auto slim-scroll">
                {library.map((item) => {
                  const isCurrent = item.id === project.id;
                  return (
                    <li
                      key={item.id}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-md border text-xs ${
                        isCurrent
                          ? 'border-blueprint/50 bg-blueprint-tint/50'
                          : 'border-rule bg-canvas/50 hover:bg-canvas'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onLoadProject(item.id)}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="font-medium text-ink truncate">{item.title}</div>
                        <div className="text-[10.5px] text-ink-muted font-mono tabular-nums">
                          {item.map.nodes.length} nodes ·{' '}
                          {item.approval.phase1Approved ? 'Approved' : 'Draft'}
                        </div>
                      </button>
                      {library.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteProject(item.id)}
                          aria-label={`Delete saved project ${item.title}`}
                          className="p-1 text-ink-muted hover:text-crimson-ink transition-colors shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          {/* Raw formatted JSON inspector */}
          <div className="lg:col-span-3 rounded-lg border border-rule bg-sheet flex flex-col overflow-hidden min-h-[380px]">
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-rule bg-canvas/60">
              <span className="text-xs font-mono text-ink-secondary">
                {project.id}.json · Read-only preview
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium text-ink-secondary hover:text-ink hover:bg-canvas transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-forest-ink" />
                    <span className="text-forest-ink">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy JSON</span>
                  </>
                )}
              </button>
            </div>
            <pre className="flex-1 overflow-auto slim-scroll p-4 text-[11px] leading-relaxed font-mono text-ink-secondary max-h-[480px]">
              {serialized}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
