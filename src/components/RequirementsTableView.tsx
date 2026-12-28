import { useState } from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import {
  BASIS_LABELS,
  NODE_CATEGORY_META,
  type BasisStatus,
  type EngineeringLane,
  type LaneId,
  type MapNode,
  type NodeCategory,
} from '../types/project';

interface RequirementsTableViewProps {
  nodes: MapNode[];
  lanes: EngineeringLane[];
  onUpdateNode: (nodeId: string, patch: Partial<MapNode>) => void;
  onDeleteNode: (nodeId: string) => void;
  onAddNode: (type: NodeCategory) => void;
  onJumpToMap: (nodeId: string) => void;
}

type TableFilter = 'all' | 'target' | 'constraint' | 'unknown' | 'brief';

const BRIEF_TYPES = new Set<NodeCategory>(['idea', 'problem', 'function', 'domain', 'lane', 'note']);

export function RequirementsTableView({
  nodes,
  lanes,
  onUpdateNode,
  onDeleteNode,
  onAddNode,
  onJumpToMap,
}: RequirementsTableViewProps) {
  const [filter, setFilter] = useState<TableFilter>('all');

  const filtered = nodes.filter((node) => {
    if (filter === 'all') return true;
    if (filter === 'brief') return BRIEF_TYPES.has(node.type);
    return node.type === filter;
  });

  const targetCount = nodes.filter((n) => n.type === 'target').length;
  const missingUnitsCount = nodes.filter(
    (n) => n.type === 'target' && (!n.unit || !n.unit.trim())
  ).length;
  const assumedCount = nodes.filter((n) => n.basis === 'assumed').length;
  const unknownCount = nodes.filter((n) => n.type === 'unknown' || n.basis === 'unknown').length;

  return (
    <div className="flex-1 overflow-y-auto slim-scroll bg-canvas p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">Project Specifications Table</h2>
            <p className="text-xs text-ink-secondary mt-0.5 tabular-nums">
              {targetCount} targets · {missingUnitsCount} missing units · {assumedCount} assumed ·{' '}
              {unknownCount} open unknowns
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onAddNode('target')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rule bg-sheet hover:bg-blueprint-tint hover:border-blueprint/40 text-xs font-medium text-ink transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-blueprint" />
              <span>Add target</span>
            </button>
            <button
              type="button"
              onClick={() => onAddNode('constraint')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink-secondary hover:text-ink transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add constraint</span>
            </button>
            <button
              type="button"
              onClick={() => onAddNode('unknown')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink-secondary hover:text-ink transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add unknown</span>
            </button>
          </div>
        </div>

        {/* Interactive segmented filter bar */}
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-canvas-subtle border border-rule">
          {(
            [
              { id: 'all', label: `All (${nodes.length})` },
              { id: 'target', label: `Targets (${targetCount})` },
              {
                id: 'constraint',
                label: `Constraints (${nodes.filter((n) => n.type === 'constraint').length})`,
              },
              {
                id: 'unknown',
                label: `Unknowns (${nodes.filter((n) => n.type === 'unknown').length})`,
              },
              {
                id: 'brief',
                label: `Brief & Lanes (${nodes.filter((n) => BRIEF_TYPES.has(n.type)).length})`,
              },
            ] as Array<{ id: TableFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-sheet text-ink border border-rule'
                  : 'text-ink-secondary hover:text-ink border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Ledger Table */}
        <div className="rounded-lg border border-rule bg-sheet overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-ink">No items in this view yet</p>
              <p className="text-xs text-ink-muted">
                Share your engineering idea in the Lead Engineer chat or add rows manually above.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-rule bg-canvas/70 text-[11px] font-medium text-ink-secondary">
                    <th className="py-2.5 px-3 w-[110px]">Type</th>
                    <th className="py-2.5 px-3 min-w-[180px]">Title</th>
                    <th className="py-2.5 px-3 w-[120px] text-right">Value</th>
                    <th className="py-2.5 px-3 w-[110px]">Unit</th>
                    <th className="py-2.5 px-3 w-[125px]">Basis</th>
                    <th className="py-2.5 px-3 w-[155px]">Lane</th>
                    <th className="py-2.5 px-3 w-[90px] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule text-xs">
                  {filtered.map((node) => {
                    const missingUnit = node.type === 'target' && (!node.unit || !node.unit.trim());
                    return (
                      <tr key={node.id} className="hover:bg-canvas/40 transition-colors">
                        <td className="py-2 px-3 text-ink-secondary whitespace-nowrap">
                          {NODE_CATEGORY_META[node.type].label}
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={node.title}
                            onChange={(e) =>
                              onUpdateNode(node.id, {
                                title: e.target.value,
                                editedByUser: true,
                              })
                            }
                            aria-label={`Title for ${node.title}`}
                            className="w-full bg-transparent text-ink font-medium focus:bg-sheet focus:outline-none focus:ring-1 focus:ring-blueprint rounded px-1.5 py-1 -mx-1.5"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="text"
                            value={node.value ?? ''}
                            placeholder="—"
                            onChange={(e) =>
                              onUpdateNode(node.id, {
                                value: e.target.value,
                                editedByUser: true,
                              })
                            }
                            aria-label={`Value for ${node.title}`}
                            className="w-full text-right bg-transparent font-mono tabular-nums text-ink focus:bg-sheet focus:outline-none focus:ring-1 focus:ring-blueprint rounded px-1.5 py-1"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={node.unit ?? ''}
                              placeholder={node.type === 'target' ? 'Req.' : '—'}
                              onChange={(e) =>
                                onUpdateNode(node.id, {
                                  unit: e.target.value,
                                  editedByUser: true,
                                })
                              }
                              aria-label={`Unit for ${node.title}`}
                              className={`w-full bg-transparent font-mono focus:bg-sheet focus:outline-none focus:ring-1 rounded px-1.5 py-1 ${
                                missingUnit
                                  ? 'text-crimson-ink placeholder:text-crimson-ink/70 focus:ring-crimson-ink'
                                  : 'text-ink-secondary focus:ring-blueprint'
                              }`}
                            />
                            {missingUnit && (
                              <span title="Unit required on target" className="text-crimson-ink shrink-0">
                                <AlertTriangle className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={node.basis}
                            onChange={(e) =>
                              onUpdateNode(node.id, {
                                basis: e.target.value as BasisStatus,
                                editedByUser: true,
                              })
                            }
                            aria-label={`Basis for ${node.title}`}
                            className={`w-full bg-transparent text-xs font-medium focus:bg-sheet focus:outline-none focus:ring-1 focus:ring-blueprint rounded px-1 py-1 ${
                              node.basis === 'assumed'
                                ? 'text-amber-ink'
                                : node.basis === 'unknown'
                                  ? 'text-crimson-ink'
                                  : 'text-forest-ink'
                            }`}
                          >
                            {(['user_provided', 'sourced', 'assumed', 'unknown'] as BasisStatus[]).map(
                              (basis) => (
                                <option key={basis} value={basis} className="text-ink">
                                  {BASIS_LABELS[basis]}
                                </option>
                              )
                            )}
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={node.laneId ?? ''}
                            onChange={(e) =>
                              onUpdateNode(node.id, {
                                laneId: (e.target.value || undefined) as LaneId | undefined,
                                editedByUser: true,
                              })
                            }
                            aria-label={`Lane for ${node.title}`}
                            className="w-full bg-transparent text-ink-secondary text-xs focus:bg-sheet focus:outline-none focus:ring-1 focus:ring-blueprint rounded px-1 py-1"
                          >
                            <option value="">General</option>
                            {lanes.map((lane) => (
                              <option key={lane.id} value={lane.id}>
                                {lane.shortLabel}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onJumpToMap(node.id)}
                            className="text-[11px] font-medium text-blueprint hover:underline mr-2.5"
                          >
                            Map
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteNode(node.id)}
                            aria-label={`Delete ${node.title}`}
                            className="text-ink-muted hover:text-crimson-ink align-middle"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
