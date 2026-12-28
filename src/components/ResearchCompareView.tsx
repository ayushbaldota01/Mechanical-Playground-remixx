import { AlertTriangle, Bookmark, ExternalLink, FileText, Search } from 'lucide-react';
import type { FailedProviderInfo, ResearchSource } from '../types/project';

interface ResearchCompareViewProps {
  sources: ResearchSource[];
  failedProviders: FailedProviderInfo[];
  compareIds: string[];
  onToggleSave: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onRunResearch: () => void;
  isResearching: boolean;
}

const READ_DEPTH_LABEL: Record<ResearchSource['readDepth'], string> = {
  full_text: 'Full text read',
  abstract: 'Abstract only',
  snippet: 'Snippet only',
};

export function ResearchCompareView({
  sources,
  failedProviders,
  compareIds,
  onToggleSave,
  onToggleCompare,
  onRunResearch,
  isResearching,
}: ResearchCompareViewProps) {
  const compared = sources.filter((s) => compareIds.includes(s.id)).slice(0, 4);

  return (
    <div className="flex-1 overflow-y-auto slim-scroll bg-canvas p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">Research & Compare</h2>
            <p className="text-xs text-ink-secondary mt-0.5 tabular-nums">
              {sources.length} verified sources · {sources.filter((s) => s.saved).length} saved ·{' '}
              Select 2–4 to compare side by side
            </p>
          </div>
          <button
            type="button"
            disabled={isResearching}
            onClick={onRunResearch}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blueprint hover:bg-blueprint-hover text-xs font-medium text-white disabled:opacity-50"
          >
            <Search className="w-3.5 h-3.5" />
            <span>{isResearching ? 'Searching...' : 'Search Sources'}</span>
          </button>
        </div>

        {/* Real provider failures notice (never fake data) */}
        {failedProviders.length > 0 && (
          <div className="rounded-lg border border-amber-ink/30 bg-amber-tint px-4 py-3 text-xs text-amber-ink space-y-1">
            <div className="flex items-center gap-1.5 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Some providers were skipped or failed</span>
            </div>
            <ul className="space-y-0.5 pl-5 list-disc">
              {failedProviders.map((fp, i) => (
                <li key={i}>
                  <strong>{fp.provider}:</strong> {fp.reason}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Side-by-side compare matrix (2-4 sources) */}
        {compared.length >= 2 && (
          <section className="rounded-lg border border-rule bg-sheet overflow-hidden">
            <div className="px-4 py-2.5 border-b border-rule bg-canvas/60 text-xs font-semibold text-ink">
              Side-by-side comparison ({compared.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-rule bg-canvas/40">
                    <th className="py-2.5 px-3 w-[130px] text-ink-muted font-medium">Field</th>
                    {compared.map((src) => (
                      <th key={src.id} className="py-2.5 px-3 min-w-[200px] align-top">
                        <div className="font-semibold text-ink leading-snug">{src.title}</div>
                        <button
                          type="button"
                          onClick={() => onToggleCompare(src.id)}
                          className="text-[11px] font-normal text-blueprint hover:underline mt-1"
                        >
                          Remove
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  <tr>
                    <td className="py-2 px-3 text-ink-muted font-medium">Type / Year</td>
                    {compared.map((s) => (
                      <td key={s.id} className="py-2 px-3 font-mono tabular-nums text-ink-secondary">
                        {s.type} · {s.year ?? 'n/d'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-ink-muted font-medium">Read depth</td>
                    {compared.map((s) => (
                      <td key={s.id} className="py-2 px-3 text-ink-secondary">
                        {READ_DEPTH_LABEL[s.readDepth]}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-ink-muted font-medium align-top">Method</td>
                    {compared.map((s) => (
                      <td key={s.id} className="py-2 px-3 text-ink-secondary leading-relaxed align-top">
                        {s.method}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-ink-muted font-medium align-top">Key result</td>
                    {compared.map((s) => (
                      <td key={s.id} className="py-2 px-3 text-ink leading-relaxed align-top">
                        {s.keyResultWithConditions}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-ink-muted font-medium align-top">Limitation</td>
                    {compared.map((s) => (
                      <td key={s.id} className="py-2 px-3 text-ink-secondary leading-relaxed align-top">
                        {s.limitation}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-ink-muted font-medium align-top">Why it matters</td>
                    {compared.map((s) => (
                      <td key={s.id} className="py-2 px-3 text-ink-secondary leading-relaxed align-top">
                        {s.whyItMatters}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Source cards */}
        {sources.length === 0 ? (
          <div className="rounded-lg border border-rule bg-sheet p-10 text-center space-y-2">
            <p className="text-sm font-medium text-ink">No sources retrieved yet</p>
            <p className="text-xs text-ink-muted">
              Click <strong>Search Sources</strong> to query OpenAlex, Crossref, NASA NTRS, arXiv, USPTO patents, Unpaywall, Google Search, and patent links.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sources.map((src) => {
              const isCompared = compareIds.includes(src.id);
              return (
                <article
                  key={src.id}
                  className={`rounded-lg border bg-sheet p-4 flex flex-col justify-between gap-3 ${
                    isCompared ? 'border-blueprint' : 'border-rule'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="text-[11px] font-mono text-ink-muted">
                      {src.provider} · {src.type} · {src.year ?? 'n/d'} · {READ_DEPTH_LABEL[src.readDepth]}
                    </div>
                    <h3 className="text-sm font-semibold text-ink leading-snug">{src.title}</h3>
                    {src.authors.length > 0 && (
                      <p className="text-[11px] text-ink-muted truncate">{src.authors.join(', ')}</p>
                    )}
                    {src.doi && (
                      <p className="text-[11px] font-mono text-ink-secondary truncate">
                        DOI: {src.doi}
                      </p>
                    )}
                    <div className="space-y-1 text-xs text-ink-secondary leading-relaxed pt-1">
                      <p>
                        <strong className="text-ink font-medium">Method: </strong>
                        {src.method}
                      </p>
                      <p>
                        <strong className="text-ink font-medium">Result: </strong>
                        {src.keyResultWithConditions}
                      </p>
                      <p>
                        <strong className="text-ink font-medium">Limit: </strong>
                        {src.limitation}
                      </p>
                      <p>
                        <strong className="text-ink font-medium">Relevance: </strong>
                        {src.whyItMatters}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-rule">
                    <a
                      href={src.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blueprint text-white hover:bg-blueprint-hover text-[11px] font-medium"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Open link</span>
                    </a>
                    {src.pdfUrl && (
                      <a
                        href={src.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rule bg-sheet hover:bg-canvas text-[11px] font-medium text-ink"
                      >
                        <FileText className="w-3 h-3" />
                        <span>Free PDF</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleSave(src.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] ${
                        src.saved
                          ? 'border-blueprint bg-blueprint-tint text-blueprint font-medium'
                          : 'border-rule bg-sheet text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <Bookmark className="w-3 h-3" />
                      <span>{src.saved ? 'Saved' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleCompare(src.id)}
                      disabled={!isCompared && compareIds.length >= 4}
                      className={`px-2.5 py-1 rounded-md border text-[11px] ${
                        isCompared
                          ? 'border-blueprint bg-blueprint-tint text-blueprint font-medium'
                          : 'border-rule bg-sheet text-ink-secondary hover:text-ink disabled:opacity-40'
                      }`}
                    >
                      {isCompared ? 'In compare' : 'Compare'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
