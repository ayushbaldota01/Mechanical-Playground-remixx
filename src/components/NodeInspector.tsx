import { Link2, Trash2, Unlink, X } from 'lucide-react';
import {
  BASIS_LABELS,
  NODE_CATEGORY_META,
  type BasisStatus,
  type EngineeringLane,
  type LaneId,
  type MapEdge,
  type MapNode,
  type NodeCategory,
} from '../types/project';

interface NodeInspectorProps {
  node: MapNode;
  allNodes: MapNode[];
  edges: MapEdge[];
  lanes: EngineeringLane[];
  onClose: () => void;
  onUpdate: (nodeId: string, patch: Partial<MapNode>) => void;
  onDelete: (nodeId: string) => void;
  onAddEdge: (sourceId: string, targetId: string, label?: string) => void;
  onRemoveEdge: (edgeId: string) => void;
}

const EDITABLE_TYPES: NodeCategory[] = [
  'idea',
  'problem',
  'function',
  'domain',
  'lane',
  'target',
  'constraint',
  'unknown',
  'note',
];

const BASIS_OPTIONS: BasisStatus[] = ['user_provided', 'assumed', 'unknown'];

export function NodeInspector({
  node,
  allNodes,
  edges,
  lanes,
  onClose,
  onUpdate,
  onDelete,
  onAddEdge,
  onRemoveEdge,
}: NodeInspectorProps) {
  const connectedEdges = edges.filter(
    (edge) => edge.sourceId === node.id || edge.targetId === node.id
  );
  const availableTargets = allNodes.filter(
    (other) =>
      other.id !== node.id &&
      !edges.some((e) => e.sourceId === node.id && e.targetId === other.id)
  );
  const missingUnit = node.type === 'target' && (!node.unit || !node.unit.trim());

  return (
    <aside
      aria-label="Node inspector"
      className="absolute top-3 left-3 bottom-16 z-30 w-[300px] max-w-[calc(100%-24px)] bg-sheet border border-rule rounded-lg flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-rule bg-canvas/60">
        <div className="min-w-0">
          <div className="text-[11px] font-mono text-ink-muted truncate">
            {NODE_CATEGORY_META[node.type].label} · {node.editedByUser ? 'Manual edit' : 'Lead draft'}
          </div>
          <h3 className="text-sm font-semibold text-ink truncate">{node.title}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector"
          className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-canvas transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto slim-scroll p-4 space-y-4 text-xs">
        <div>
          <label className="block text-[11px] font-medium text-ink-secondary mb-1" htmlFor="insp-title">
            Title
          </label>
          <input
            id="insp-title"
            type="text"
            value={node.title}
            onChange={(e) => onUpdate(node.id, { title: e.target.value, editedByUser: true })}
            className="w-full px-2.5 py-1.5 rounded-md border border-rule bg-sheet text-ink text-xs focus:border-blueprint focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1" htmlFor="insp-type">
              Node type
            </label>
            <select
              id="insp-type"
              value={node.type}
              onChange={(e) =>
                onUpdate(node.id, {
                  type: e.target.value as NodeCategory,
                  editedByUser: true,
                })
              }
              className="w-full px-2 py-1.5 rounded-md border border-rule bg-sheet text-ink text-xs focus:border-blueprint focus:outline-none"
            >
              {EDITABLE_TYPES.map((typeKey) => (
                <option key={typeKey} value={typeKey}>
                  {NODE_CATEGORY_META[typeKey].label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1" htmlFor="insp-basis">
              Basis
            </label>
            <select
              id="insp-basis"
              value={node.basis}
              onChange={(e) =>
                onUpdate(node.id, {
                  basis: e.target.value as BasisStatus,
                  editedByUser: true,
                })
              }
              className="w-full px-2 py-1.5 rounded-md border border-rule bg-sheet text-ink text-xs focus:border-blueprint focus:outline-none"
            >
              {BASIS_OPTIONS.map((basis) => (
                <option key={basis} value={basis}>
                  {BASIS_LABELS[basis]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {(node.type === 'target' || node.type === 'constraint' || node.value || node.unit) && (
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1" htmlFor="insp-value">
                Value
              </label>
              <input
                id="insp-value"
                type="text"
                value={node.value ?? ''}
                placeholder="e.g. 25 or ≤ 3"
                onChange={(e) => onUpdate(node.id, { value: e.target.value, editedByUser: true })}
                className="w-full px-2.5 py-1.5 rounded-md border border-rule bg-sheet text-ink font-mono tabular-nums text-xs focus:border-blueprint focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1" htmlFor="insp-unit">
                Unit {node.type === 'target' ? '(required)' : ''}
              </label>
              <input
                id="insp-unit"
                type="text"
                value={node.unit ?? ''}
                placeholder="kg, W, L/min"
                onChange={(e) => onUpdate(node.id, { unit: e.target.value, editedByUser: true })}
                className={`w-full px-2.5 py-1.5 rounded-md border bg-sheet text-ink font-mono text-xs focus:outline-none ${
                  missingUnit
                    ? 'border-crimson-ink focus:border-crimson-ink'
                    : 'border-rule focus:border-blueprint'
                }`}
              />
            </div>
            {missingUnit && (
              <p className="col-span-2 text-[11px] text-crimson-ink">
                Targets require an explicit unit before Phase 1 approval.
              </p>
            )}
          </div>
        )}

        <div>
          <label className="block text-[11px] font-medium text-ink-secondary mb-1" htmlFor="insp-summary">
            Engineering summary
          </label>
          <textarea
            id="insp-summary"
            rows={3}
            value={node.summary}
            onChange={(e) => onUpdate(node.id, { summary: e.target.value, editedByUser: true })}
            className="w-full px-2.5 py-1.5 rounded-md border border-rule bg-sheet text-ink text-xs leading-relaxed focus:border-blueprint focus:outline-none resize-y"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-ink-secondary mb-1" htmlFor="insp-lane">
            Engineering lane
          </label>
          <select
            id="insp-lane"
            value={node.laneId ?? ''}
            onChange={(e) =>
              onUpdate(node.id, {
                laneId: (e.target.value || undefined) as LaneId | undefined,
                editedByUser: true,
              })
            }
            className="w-full px-2 py-1.5 rounded-md border border-rule bg-sheet text-ink text-xs focus:border-blueprint focus:outline-none"
          >
            <option value="">None / General brief</option>
            {lanes.map((lane) => (
              <option key={lane.id} value={lane.id}>
                {lane.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-ink-secondary mb-1" htmlFor="insp-source">
            Basis / assumption note
          </label>
          <input
            id="insp-source"
            type="text"
            value={node.sourceNote ?? ''}
            placeholder="Where did this number or claim come from?"
            onChange={(e) => onUpdate(node.id, { sourceNote: e.target.value, editedByUser: true })}
            className="w-full px-2.5 py-1.5 rounded-md border border-rule bg-sheet text-ink text-xs focus:border-blueprint focus:outline-none"
          />
        </div>

        <label className="flex items-start gap-2 pt-1 text-[11px] text-ink-secondary select-none">
          <input
            type="checkbox"
            checked={node.editedByUser}
            onChange={(e) => onUpdate(node.id, { editedByUser: e.target.checked })}
            className="mt-0.5 rounded border-rule text-blueprint focus:ring-blueprint"
          />
          <span>Protect from automatic Lead updates (keep my text and numbers).</span>
        </label>

        <div className="pt-3 border-t border-rule space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary">
            <Link2 className="w-3.5 h-3.5" />
            <span>Connections ({connectedEdges.length})</span>
          </div>

          {connectedEdges.length === 0 ? (
            <p className="text-[11px] text-ink-muted">No links yet. Connect below or drag from the node port.</p>
          ) : (
            <ul className="space-y-1.5">
              {connectedEdges.map((edge) => {
                const isOutgoing = edge.sourceId === node.id;
                const otherNode = allNodes.find(
                  (n) => n.id === (isOutgoing ? edge.targetId : edge.sourceId)
                );
                return (
                  <li
                    key={edge.id}
                    className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-canvas text-[11px]"
                  >
                    <span className="truncate text-ink-secondary">
                      {isOutgoing ? 'To: ' : 'From: '}
                      <strong className="font-medium text-ink">{otherNode?.title ?? 'Unknown'}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveEdge(edge.id)}
                      aria-label="Remove connection"
                      className="text-ink-muted hover:text-crimson-ink transition-colors shrink-0"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {availableTargets.length > 0 && (
            <select
              defaultValue=""
              aria-label="Add outgoing connection"
              onChange={(e) => {
                if (!e.target.value) return;
                onAddEdge(node.id, e.target.value);
                e.target.value = '';
              }}
              className="w-full px-2 py-1.5 rounded-md border border-rule bg-sheet text-ink-secondary text-[11px] focus:border-blueprint focus:outline-none"
            >
              <option value="">Link to another node...</option>
              {availableTargets.map((target) => (
                <option key={target.id} value={target.id}>
                  {NODE_CATEGORY_META[target.type].label}: {target.title}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="px-4 py-3 border-t border-rule bg-canvas/40 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] text-ink-muted tabular-nums">
          x:{Math.round(node.x)} y:{Math.round(node.y)}
        </span>
        <button
          type="button"
          onClick={() => onDelete(node.id)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-crimson-ink hover:bg-crimson-tint transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete</span>
        </button>
      </div>
    </aside>
  );
}
