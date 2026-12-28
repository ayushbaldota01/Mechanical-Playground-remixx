import { CheckCircle2, CircleAlert, X } from 'lucide-react';
import { evaluatePhase1Readiness } from '../lib/storage';
import type { ProjectFile } from '../types/project';

interface ApprovalModalProps {
  project: ProjectFile;
  onClose: () => void;
  onToggleAssumptionsAck: (checked: boolean) => void;
  onToggleUnknownsAck: (checked: boolean) => void;
  onApprove: () => void;
  onReopen: () => void;
}

export function ApprovalModal({
  project,
  onClose,
  onToggleAssumptionsAck,
  onToggleUnknownsAck,
  onApprove,
  onReopen,
}: ApprovalModalProps) {
  const checklist = evaluatePhase1Readiness(project);
  const allPassed = checklist.every((item) => item.passed);
  const hasAssumed = project.map.nodes.some((n) => n.basis === 'assumed');
  const hasUnknowns = project.map.nodes.some(
    (n) => n.type === 'unknown' || n.basis === 'unknown'
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="approval-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/30 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-lg bg-sheet border border-rule overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-rule">
          <div>
            <p className="text-[11px] font-mono text-blueprint mb-0.5">Phase 1 Completion Gate</p>
            <h2 id="approval-modal-title" className="text-base font-semibold text-ink">
              {project.approval.phase1Approved
                ? 'Phase 1 Map Approved'
                : 'Review and Approve Phase 1 Map'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close approval modal"
            className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-canvas transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto slim-scroll space-y-5">
          {project.approval.phase1Approved && project.approval.phase1ApprovedAt && (
            <div className="px-3.5 py-2.5 rounded-md border border-forest-ink/25 bg-forest-tint text-xs text-forest-ink">
              Approved on{' '}
              <span className="font-mono tabular-nums">
                {new Date(project.approval.phase1ApprovedAt).toLocaleString()}
              </span>
              . Your single JSON file is stamped and ready for Phase 2 (Research and Prove).
            </div>
          )}

          <ul className="divide-y divide-rule border border-rule rounded-md">
            {checklist.map((item) => (
              <li key={item.id} className="flex items-start gap-2.5 px-3.5 py-2.5 text-xs">
                {item.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-forest-ink shrink-0 mt-0.5" />
                ) : (
                  <CircleAlert className="w-4 h-4 text-amber-ink shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="font-medium text-ink">{item.label}</div>
                  <div className="text-ink-secondary mt-0.5">{item.detail}</div>
                </div>
              </li>
            ))}
          </ul>

          {(hasAssumed || hasUnknowns) && (
            <div className="space-y-2.5 pt-1">
              {hasAssumed && (
                <label className="flex items-start gap-2.5 text-xs text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={project.approval.assumptionsAcknowledged}
                    onChange={(e) => onToggleAssumptionsAck(e.target.checked)}
                    className="mt-0.5 rounded border-rule text-blueprint focus:ring-blueprint"
                  />
                  <span>
                    I reviewed all <strong className="font-medium text-ink">assumed</strong> items
                    and understand they must be checked or replaced with real data in Phase 2.
                  </span>
                </label>
              )}
              {hasUnknowns && (
                <label className="flex items-start gap-2.5 text-xs text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={project.approval.unknownsAcknowledged}
                    onChange={(e) => onToggleUnknownsAck(e.target.checked)}
                    className="mt-0.5 rounded border-rule text-blueprint focus:ring-blueprint"
                  />
                  <span>
                    I acknowledge the remaining{' '}
                    <strong className="font-medium text-ink">open unknowns</strong> to carry forward
                    into Phase 2 research and calculations.
                  </span>
                </label>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-rule bg-canvas/50">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink-secondary hover:text-ink transition-colors"
          >
            Back to workspace
          </button>

          {project.approval.phase1Approved ? (
            <button
              type="button"
              onClick={onReopen}
              className="px-3.5 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink transition-colors"
            >
              Reopen editing
            </button>
          ) : (
            <button
              type="button"
              disabled={!allPassed}
              onClick={onApprove}
              className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors ${
                allPassed
                  ? 'bg-blueprint hover:bg-blueprint-hover text-white'
                  : 'bg-canvas-subtle text-ink-muted border border-rule cursor-not-allowed'
              }`}
            >
              Approve Phase 1 Map
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
