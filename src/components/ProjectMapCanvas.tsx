import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Grid,
  Lock,
  Maximize2,
  Minus,
  Plus,
  Upload,
} from 'lucide-react';
import {
  BASIS_LABELS,
  NODE_CATEGORY_META,
  type EngineeringLane,
  type MapEdge,
  type MapNode,
  type MapViewport,
  type NodeCategory,
} from '../types/project';
import { NodeInspector } from './NodeInspector';

interface ProjectMapCanvasProps {
  nodes: MapNode[];
  edges: MapEdge[];
  viewport: MapViewport;
  lanes: EngineeringLane[];
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onViewportChange: (viewport: MapViewport) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onUpdateNode: (nodeId: string, patch: Partial<MapNode>) => void;
  onDeleteNode: (nodeId: string) => void;
  onAddNode: (type: NodeCategory, x?: number, y?: number) => void;
  onAddEdge: (sourceId: string, targetId: string, label?: string) => void;
  onRemoveEdge: (edgeId: string) => void;
  onStarterPrompt: (promptText: string) => void;
  onTriggerImport: () => void;
}

const NODE_WIDTH = 248;
const NODE_MIN_HEIGHT = 112;
const GRID_STEP = 24;

const ADDABLE_TYPES: Array<{ type: NodeCategory; label: string }> = [
  { type: 'problem', label: 'Problem' },
  { type: 'function', label: 'Function' },
  { type: 'domain', label: 'Domain' },
  { type: 'target', label: 'Target (with unit)' },
  { type: 'constraint', label: 'Constraint' },
  { type: 'unknown', label: 'Unknown' },
  { type: 'note', label: 'Note' },
];

const STARTER_PROMPTS = [
  'Pedal-powered irrigation pump for a small sloped farm',
  'Passive desktop thermal test rig for 21700 Li-ion cells',
  'Compact 2-axis solar tracker for a student rooftop kit',
];

function snap(value: number, enabled: boolean): number {
  return enabled ? Math.round(value / GRID_STEP) * GRID_STEP : Math.round(value);
}

function getEdgePath(source: MapNode, target: MapNode): string {
  const sCenterX = source.x + NODE_WIDTH / 2;
  const tCenterX = target.x + NODE_WIDTH / 2;
  const sY = source.y + 56;
  const tY = target.y + 56;

  const leftToRight = tCenterX >= sCenterX;
  const x1 = leftToRight ? source.x + NODE_WIDTH : source.x;
  const x2 = leftToRight ? target.x : target.x + NODE_WIDTH;
  const dx = Math.max(56, Math.abs(x2 - x1) * 0.48);
  const cx1 = leftToRight ? x1 + dx : x1 - dx;
  const cx2 = leftToRight ? x2 - dx : x2 + dx;

  return `M ${x1} ${sY} C ${cx1} ${sY}, ${cx2} ${tY}, ${x2} ${tY}`;
}

export function ProjectMapCanvas({
  nodes,
  edges,
  viewport,
  lanes,
  selectedNodeId,
  onSelectNode,
  onViewportChange,
  onMoveNode,
  onUpdateNode,
  onDeleteNode,
  onAddNode,
  onAddEdge,
  onRemoveEdge,
  onStarterPrompt,
  onTriggerImport,
}: ProjectMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  const [panState, setPanState] = useState<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const [dragNodeState, setDragNodeState] = useState<{
    nodeId: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const [connectState, setConnectState] = useState<{
    sourceId: string;
    pointerX: number;
    pointerY: number;
  } | null>(null);

  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const vp = viewportRef.current;
    return {
      x: (clientX - rect.left - vp.x) / vp.zoom,
      y: (clientY - rect.top - vp.y) / vp.zoom,
    };
  }, []);

  const fitView = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || nodes.length === 0) {
      onViewportChange({ ...viewportRef.current, x: 0, y: 0, zoom: 1 });
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of nodes) {
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x + NODE_WIDTH);
      maxY = Math.max(maxY, node.y + 150);
    }
    const pad = 64;
    const width = Math.max(100, maxX - minX + pad * 2);
    const height = Math.max(100, maxY - minY + pad * 2);
    const nextZoom = Math.max(0.45, Math.min(1.15, Math.min(rect.width / width, rect.height / height)));
    const nextX = (rect.width - (maxX - minX) * nextZoom) / 2 - minX * nextZoom;
    const nextY = (rect.height - (maxY - minY) * nextZoom) / 2 - minY * nextZoom;
    onViewportChange({
      ...viewportRef.current,
      x: Math.round(nextX),
      y: Math.round(nextY),
      zoom: Number(nextZoom.toFixed(2)),
    });
  }, [nodes, onViewportChange]);

  // Fit newly populated map once after first AI turn
  const prevNodeCount = useRef(nodes.length);
  useEffect(() => {
    if (prevNodeCount.current === 0 && nodes.length > 0) {
      const timer = window.setTimeout(() => fitView(), 60);
      prevNodeCount.current = nodes.length;
      return () => window.clearTimeout(timer);
    }
    prevNodeCount.current = nodes.length;
  }, [nodes.length, fitView]);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('aside')) return;
      e.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const vp = viewportRef.current;
      const factor = e.deltaY < 0 ? 1.09 : 0.92;
      const nextZoom = Math.max(0.3, Math.min(2, Number((vp.zoom * factor).toFixed(2))));
      if (nextZoom === vp.zoom) return;

      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const worldX = (mouseX - vp.x) / vp.zoom;
      const worldY = (mouseY - vp.y) / vp.zoom;
      onViewportChange({
        ...vp,
        zoom: nextZoom,
        x: Math.round(mouseX - worldX * nextZoom),
        y: Math.round(mouseY - worldY * nextZoom),
      });
    },
    [onViewportChange]
  );

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-canvas-ui="true"]')) return;
    setAddMenuOpen(false);
    onSelectNode(null);
    setPanState({
      startX: e.clientX,
      startY: e.clientY,
      originX: viewport.x,
      originY: viewport.y,
    });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (connectState) {
      const world = screenToWorld(e.clientX, e.clientY);
      setConnectState({ ...connectState, pointerX: world.x, pointerY: world.y });
      return;
    }
    if (dragNodeState) {
      const vp = viewportRef.current;
      const dx = (e.clientX - dragNodeState.startClientX) / vp.zoom;
      const dy = (e.clientY - dragNodeState.startClientY) / vp.zoom;
      const moved = dragNodeState.moved || Math.abs(dx) > 2 || Math.abs(dy) > 2;
      if (moved) {
        onMoveNode(
          dragNodeState.nodeId,
          snap(dragNodeState.originX + dx, vp.snapToGrid),
          snap(dragNodeState.originY + dy, vp.snapToGrid)
        );
      }
      if (moved !== dragNodeState.moved) {
        setDragNodeState({ ...dragNodeState, moved });
      }
      return;
    }
    if (panState) {
      onViewportChange({
        ...viewportRef.current,
        x: Math.round(panState.originX + (e.clientX - panState.startX)),
        y: Math.round(panState.originY + (e.clientY - panState.startY)),
      });
    }
  };

  const handlePointerUp = () => {
    setPanState(null);
    setDragNodeState(null);
    setConnectState(null);
  };

  const handleAddFromToolbar = (type: NodeCategory) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const vp = viewportRef.current;
    const centerX = rect ? (rect.width / 2 - vp.x) / vp.zoom - NODE_WIDTH / 2 : 300;
    const centerY = rect ? (rect.height / 2 - vp.y) / vp.zoom - 60 : 200;
    onAddNode(type, snap(centerX, vp.snapToGrid), snap(centerY, vp.snapToGrid));
    setAddMenuOpen(false);
  };

  const adjustZoom = (delta: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const vp = viewportRef.current;
    const nextZoom = Math.max(0.3, Math.min(2, Number((vp.zoom + delta).toFixed(2))));
    if (!rect || nextZoom === vp.zoom) return;
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const worldX = (cx - vp.x) / vp.zoom;
    const worldY = (cy - vp.y) / vp.zoom;
    onViewportChange({
      ...vp,
      zoom: nextZoom,
      x: Math.round(cx - worldX * nextZoom),
      y: Math.round(cy - worldY * nextZoom),
    });
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;
  const connectSourceNode = connectState
    ? nodes.find((n) => n.id === connectState.sourceId) ?? null
    : null;

  const gridStyle: React.CSSProperties = {
    backgroundPosition: `${viewport.x}px ${viewport.y}px`,
    backgroundSize: `${24 * viewport.zoom}px ${24 * viewport.zoom}px, ${120 * viewport.zoom}px ${120 * viewport.zoom}px, ${120 * viewport.zoom}px ${120 * viewport.zoom}px`,
  };

  const basisTextClass = (basis: MapNode['basis']) => {
    if (basis === 'assumed') return 'text-amber-ink';
    if (basis === 'unknown') return 'text-crimson-ink';
    return 'text-forest-ink';
  };

  const typeHeaderTint = (type: NodeCategory) => {
    if (type === 'idea') return 'bg-blueprint-tint/70';
    if (type === 'target') return 'bg-canvas';
    if (type === 'unknown') return 'bg-crimson-tint/60';
    if (type === 'lane') return 'bg-blueprint-tint/40';
    return 'bg-canvas/70';
  };

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={gridStyle}
      className={`relative flex-1 overflow-hidden drafting-surface select-none ${
        panState ? 'cursor-grabbing' : connectState ? 'cursor-crosshair' : 'cursor-grab'
      }`}
    >
      {/* Subtle phase track inside top-right corner of drafting sheet */}
      <div
        data-canvas-ui="true"
        className="absolute top-3 right-3 z-20 flex items-center gap-3 px-3 py-1.5 rounded-md bg-sheet/95 border border-rule text-[11px] text-ink-muted"
      >
        <span className="font-medium text-ink whitespace-nowrap">Phase 1 · Understand</span>
        <span aria-hidden="true">·</span>
        <span className="whitespace-nowrap">Phase 2 · Research (next)</span>
        <span aria-hidden="true">·</span>
        <span className="whitespace-nowrap">Phase 3 · Build (locked)</span>
      </div>

      {/* Empty drafting sheet state */}
      {nodes.length === 0 && (
        <div
          data-canvas-ui="true"
          className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none"
        >
          <div className="pointer-events-auto max-w-lg w-full bg-sheet border border-rule rounded-lg p-6 md:p-7">
            <p className="text-xs font-mono text-blueprint mb-1.5">Phase 1 Drafting Sheet</p>
            <h2 className="text-xl font-semibold tracking-tight text-ink mb-2">
              Start with a rough mechanical idea
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed mb-5">
              Describe what you want to build in the Lead Engineer chat on the right. The map grows
              live with your problem statement, primary function, domain, active lanes, targets with
              units, constraints, and open unknowns.
            </p>

            <div className="space-y-2 mb-5">
              <div className="text-[11px] font-medium text-ink-muted">
                Prefill a starter idea in chat
              </div>
              <div className="flex flex-col gap-1.5">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => onStarterPrompt(prompt)}
                    className="text-left px-3 py-2 rounded-md border border-rule bg-canvas/50 hover:bg-blueprint-tint hover:border-blueprint/40 text-xs text-ink transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-rule">
              <button
                type="button"
                onClick={() => handleAddFromToolbar('problem')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add node manually</span>
              </button>
              <button
                type="button"
                onClick={onTriggerImport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink-secondary hover:text-ink transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Open project JSON</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transformed freeform stage */}
      <div
        className="absolute inset-0 origin-top-left"
        style={{
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
        }}
      >
        {/* SVG Edges Layer */}
        <svg
          className="absolute overflow-visible pointer-events-none"
          style={{ left: 0, top: 0, width: 1, height: 1 }}
        >
          {edges.map((edge) => {
            const source = nodes.find((n) => n.id === edge.sourceId);
            const target = nodes.find((n) => n.id === edge.targetId);
            if (!source || !target) return null;
            const pathD = getEdgePath(source, target);
            const isActive =
              hoveredEdgeId === edge.id ||
              selectedNodeId === edge.sourceId ||
              selectedNodeId === edge.targetId;
            return (
              <g key={edge.id}>
                <path
                  d={pathD}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  className="pointer-events-auto cursor-pointer"
                  onMouseEnter={() => setHoveredEdgeId(edge.id)}
                  onMouseLeave={() => setHoveredEdgeId(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveEdge(edge.id);
                  }}
                />
                <path
                  d={pathD}
                  fill="none"
                  stroke={isActive ? '#1D4E89' : '#9AA6B6'}
                  strokeWidth={isActive ? 2 : 1.35}
                  strokeLinecap="round"
                  className="transition-colors"
                />
                {edge.label && (
                  <text
                    x={(source.x + NODE_WIDTH + target.x) / 2}
                    y={(source.y + target.y) / 2 + 48}
                    textAnchor="middle"
                    className="fill-ink-muted text-[10px] font-mono select-none"
                  >
                    {edge.label}
                  </text>
                )}
              </g>
            );
          })}

          {connectSourceNode && connectState && (
            <path
              d={`M ${connectSourceNode.x + NODE_WIDTH} ${connectSourceNode.y + 56} C ${
                connectSourceNode.x + NODE_WIDTH + 60
              } ${connectSourceNode.y + 56}, ${connectState.pointerX - 60} ${
                connectState.pointerY
              }, ${connectState.pointerX} ${connectState.pointerY}`}
              fill="none"
              stroke="#1D4E89"
              strokeWidth={2}
              strokeDasharray="5 4"
            />
          )}
        </svg>

        {/* Nodes */}
        {nodes.map((node) => {
          const isSelected = selectedNodeId === node.id;
          const missingUnit = node.type === 'target' && (!node.unit || !node.unit.trim());
          const lane = node.laneId ? lanes.find((l) => l.id === node.laneId) : undefined;

          return (
            <div
              key={node.id}
              data-canvas-ui="true"
              style={{
                left: node.x,
                top: node.y,
                width: NODE_WIDTH,
                minHeight: NODE_MIN_HEIGHT,
              }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                if ((e.target as HTMLElement).closest('[data-port="true"]')) return;
                e.stopPropagation();
                onSelectNode(node.id);
                setDragNodeState({
                  nodeId: node.id,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  originX: node.x,
                  originY: node.y,
                  moved: false,
                });
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
              }}
              onPointerUp={(e) => {
                if (connectState && connectState.sourceId !== node.id) {
                  e.stopPropagation();
                  onAddEdge(connectState.sourceId, node.id);
                  setConnectState(null);
                }
              }}
              className={`group absolute rounded-lg bg-sheet border transition-colors cursor-move ${
                isSelected
                  ? 'border-blueprint ring-2 ring-blueprint/15 z-20'
                  : 'border-rule hover:border-rule-strong z-10'
              }`}
            >
              {/* Quiet metadata header row (zero-pill discipline) */}
              <div
                className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-t-[7px] border-b border-rule/80 text-[11px] ${typeHeaderTint(
                  node.type
                )}`}
              >
                <div className="flex items-center gap-1.5 min-w-0 truncate">
                  <span className="font-medium text-ink-secondary">
                    {NODE_CATEGORY_META[node.type].label}
                  </span>
                  <span aria-hidden="true" className="text-ink-muted">
                    ·
                  </span>
                  <span className={`font-medium ${basisTextClass(node.basis)}`}>
                    {BASIS_LABELS[node.basis]}
                  </span>
                </div>
                {node.editedByUser && (
                  <span
                    title="Protected from automatic Lead overwrites"
                    className="text-ink-muted shrink-0"
                  >
                    <Lock className="w-3 h-3" />
                  </span>
                )}
              </div>

              <div className="px-3 py-2.5 space-y-1.5">
                <h4 className="text-[13px] font-semibold leading-snug text-ink">{node.title}</h4>

                {(node.type === 'target' || node.value || node.unit) && (
                  <div className="flex items-center gap-1.5 font-mono text-xs tabular-nums">
                    <span className="font-semibold text-ink">
                      {node.value?.trim() ? node.value : 'TBD'}
                    </span>
                    {node.unit?.trim() ? (
                      <span className="text-ink-muted">{node.unit}</span>
                    ) : missingUnit ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-sans font-medium text-crimson-ink">
                        <AlertTriangle className="w-3 h-3" />
                        Missing unit
                      </span>
                    ) : null}
                  </div>
                )}

                {node.summary && (
                  <p className="text-[11.5px] leading-relaxed text-ink-secondary line-clamp-3">
                    {node.summary}
                  </p>
                )}

                {lane && (
                  <div className="pt-1 text-[10.5px] text-ink-muted truncate">
                    Lane · {lane.shortLabel}
                  </div>
                )}
              </div>

              {/* Left incoming port */}
              <div
                data-port="true"
                onPointerUp={(e) => {
                  if (connectState && connectState.sourceId !== node.id) {
                    e.stopPropagation();
                    onAddEdge(connectState.sourceId, node.id);
                    setConnectState(null);
                  }
                }}
                title="Drop connection here"
                className="w-3 h-3 rounded-full bg-sheet border border-rule-strong hover:border-blueprint hover:bg-blueprint-tint absolute -left-1.5 top-[50px] opacity-0 group-hover:opacity-100 transition-opacity cursor-crosshair"
              />

              {/* Right outgoing port */}
              <div
                data-port="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const world = screenToWorld(e.clientX, e.clientY);
                  setConnectState({
                    sourceId: node.id,
                    pointerX: world.x,
                    pointerY: world.y,
                  });
                }}
                title="Drag to connect to another node"
                className="w-3 h-3 rounded-full bg-sheet border border-rule-strong hover:border-blueprint hover:bg-blueprint absolute -right-1.5 top-[50px] opacity-0 group-hover:opacity-100 transition-opacity cursor-crosshair"
              />
            </div>
          );
        })}
      </div>

      {/* Inline node inspector when selected */}
      {selectedNode && (
        <div data-canvas-ui="true">
          <NodeInspector
            node={selectedNode}
            allNodes={nodes}
            edges={edges}
            lanes={lanes}
            onClose={() => onSelectNode(null)}
            onUpdate={onUpdateNode}
            onDelete={onDeleteNode}
            onAddEdge={onAddEdge}
            onRemoveEdge={onRemoveEdge}
          />
        </div>
      )}

      {/* Floating bottom drafting toolbar */}
      <div
        data-canvas-ui="true"
        className="absolute bottom-3 left-3 z-30 flex items-center gap-1 p-1 rounded-lg bg-sheet border border-rule"
      >
        <div className="relative">
          <button
            type="button"
            onClick={() => setAddMenuOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-ink hover:bg-canvas transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-blueprint" />
            <span>Add node</span>
          </button>

          {addMenuOpen && (
            <div className="absolute bottom-full left-0 mb-2 w-44 rounded-lg bg-sheet border border-rule py-1 z-40">
              {ADDABLE_TYPES.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => handleAddFromToolbar(item.type)}
                  className="w-full text-left px-3 py-1.5 text-xs text-ink hover:bg-blueprint-tint hover:text-blueprint transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="h-4 w-px bg-rule mx-0.5" aria-hidden="true" />

        <button
          type="button"
          onClick={() => adjustZoom(-0.15)}
          aria-label="Zoom out"
          className="p-1.5 rounded-md text-ink-secondary hover:text-ink hover:bg-canvas transition-colors"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="w-11 text-center font-mono text-[11px] text-ink tabular-nums">
          {Math.round(viewport.zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => adjustZoom(0.15)}
          aria-label="Zoom in"
          className="p-1.5 rounded-md text-ink-secondary hover:text-ink hover:bg-canvas transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>

        <span className="h-4 w-px bg-rule mx-0.5" aria-hidden="true" />

        <button
          type="button"
          onClick={fitView}
          title="Fit map to view"
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs text-ink-secondary hover:text-ink hover:bg-canvas transition-colors whitespace-nowrap shrink-0"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Fit</span>
        </button>

        <button
          type="button"
          onClick={() =>
            onViewportChange({ ...viewport, snapToGrid: !viewport.snapToGrid })
          }
          title="Toggle 24px drafting grid snap"
          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs transition-colors whitespace-nowrap shrink-0 ${
            viewport.snapToGrid
              ? 'bg-blueprint-tint text-blueprint font-medium'
              : 'text-ink-secondary hover:text-ink hover:bg-canvas'
          }`}
        >
          <Grid className="w-3.5 h-3.5" />
          <span>Snap</span>
        </button>
      </div>

      {/* Bottom-right hint for edge deletion */}
      {hoveredEdgeId && (
        <div
          data-canvas-ui="true"
          className="absolute bottom-3 right-3 z-20 px-2.5 py-1.5 rounded-md bg-sheet border border-rule text-[11px] text-ink-secondary"
        >
          Click line to remove link
        </div>
      )}
    </div>
  );
}
