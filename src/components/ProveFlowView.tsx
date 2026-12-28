import { ArrowRight } from 'lucide-react';
import { Phase2ProveView } from './Phase2ProveView';
import { ResearchCompareView } from './ResearchCompareView';
import type {
  FailedProviderInfo,
  Phase2Calculation,
  Phase2State,
  ResearchSource,
} from '../types/project';

export type ProveSubView = 'sources' | 'math';

interface ProveFlowViewProps {
  subView: ProveSubView;
  onSubViewChange: (view: ProveSubView) => void;
  sources: ResearchSource[];
  failedProviders: FailedProviderInfo[];
  compareIds: string[];
  onToggleSaveSource: (sourceId: string) => void;
  onToggleCompareSource: (sourceId: string) => void;
  onRunResearch: () => void;
  isResearching: boolean;
  phase2: Phase2State;
  hasIdea: boolean;
  isProving: boolean;
  onRunProve: (opts?: { reuseExistingOnly?: boolean; forceRun?: boolean }) => void;
  onUpdateCalculations: (next: Phase2Calculation[]) => void;
  onStudentDecision: (action: 'pivot' | 'revise' | 'stop') => void;
  onOpenWeb: () => void;
}

export function ProveFlowView({
  subView,
  onSubViewChange,
  sources,
  failedProviders,
  compareIds,
  onToggleSaveSource,
  onToggleCompareSource,
  onRunResearch,
  isResearching,
  phase2,
  hasIdea,
  isProving,
  onRunProve,
  onUpdateCalculations,
  onStudentDecision,
  onOpenWeb,
}: ProveFlowViewProps) {
  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-canvas">
      {/* Quiet step switch connecting Sources -> Math & Verdict */}
      <div className="h-11 px-5 bg-sheet border-b border-rule flex items-center justify-between gap-4 shrink-0">
        <div className="inline-flex items-center gap-1 p-0.5 rounded-md bg-canvas border border-rule text-xs">
          <button
            type="button"
            onClick={() => onSubViewChange('sources')}
            className={`px-3 py-1 rounded transition-colors whitespace-nowrap ${
              subView === 'sources'
                ? 'bg-sheet text-ink font-semibold border border-rule'
                : 'text-ink-secondary hover:text-ink border border-transparent'
            }`}
          >
            Sources &amp; Baseline{sources.length > 0 ? ` (${sources.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => onSubViewChange('math')}
            className={`px-3 py-1 rounded transition-colors whitespace-nowrap ${
              subView === 'math'
                ? 'bg-sheet text-ink font-semibold border border-rule'
                : 'text-ink-secondary hover:text-ink border border-transparent'
            }`}
          >
            Math &amp; Verdict{phase2.verdict ? ` · ${phase2.verdict.verdict}` : ''}
          </button>
        </div>

        {subView === 'sources' && (
          <button
            type="button"
            onClick={() => onSubViewChange('math')}
            className="inline-flex items-center gap-1 text-xs font-medium text-blueprint hover:underline whitespace-nowrap"
          >
            <span>Next: Math &amp; Verdict</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {subView === 'sources' ? (
        <ResearchCompareView
          sources={sources}
          failedProviders={failedProviders}
          compareIds={compareIds}
          onToggleSave={onToggleSaveSource}
          onToggleCompare={onToggleCompareSource}
          onRunResearch={onRunResearch}
          isResearching={isResearching}
        />
      ) : (
        <Phase2ProveView
          phase2={phase2}
          hasIdea={hasIdea}
          isProving={isProving}
          sourcesCount={sources.length}
          onRunProve={onRunProve}
          onUpdateCalculations={onUpdateCalculations}
          onStudentDecision={onStudentDecision}
          onOpenWeb={onOpenWeb}
        />
      )}
    </div>
  );
}
