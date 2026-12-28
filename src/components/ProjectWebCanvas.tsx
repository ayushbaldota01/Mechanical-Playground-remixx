import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  FileText,
  Lock,
  Maximize2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  BASIS_LABELS,
  NODE_CATEGORY_META,
  type BasisStatus,
  type EngineeringLane,
  type MapEdge,
  type MapNode,
  type MapViewport,
  type NodeCategory,
  type ResearchSource,
  type WebLayoutMode,
} from '../types/project';

interface ProjectWebCanvasProps {
  projectTitle: string;
  nodes: MapNode[];
  edges: MapEdge[];
  sources: ResearchSource[];
  lanes: EngineeringLane[];
  viewport: MapViewport;
  onViewportChange: (viewport: MapViewport) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onApplyLayout: (layout: WebLayoutMode, positions: Record<string, { x: number; y: number }>) => void;
  onUpdateNode: (nodeId: string, patch: Partial<MapNode>) => void;
  onDeleteNode: (nodeId: string) => void;
  onAddNode: (type: NodeCategory) => void;
  onToggleSaveSource: (sourceId: string) => void;
  onToggleCompareSource: (sourceId: string) => void;
  compareIds: string[];
  onStarterPrompt: (prompt: string) => void;
}

type WebFilter = 'all' | 'domains' | 'papers' | 'patents' | 'targets' | 'unknowns';

const FILTER_GROUPS: Array<{ id: WebFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'domains', label: 'Domains' },
  { id: 'papers', label: 'Papers' },
  { id: 'patents', label: 'Patents' },
  { id: 'targets', label: 'Targets' },
  { id: 'unknowns', label: 'Unknowns' },
];

const QUICK_IDEAS = [
  'Peltier fuel preheating for cold start',
  'Pedal water pump for a small farm',
  'Desktop thermal rig for Li-ion cells',
];

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function matchesFilter(node: MapNode, filter: WebFilter): boolean {
  if (filter === 'all' || node.type === 'center') return true;
  if (filter === 'domains') {
    return node.type === 'domain' || node.type === 'lane' || node.type === 'idea' || node.type === 'problem' || node.type === 'function' || node.type === 'alternative';
  }
  if (filter === 'papers') {
    return node.type === 'paper' || node.type === 'report' || node.type === 'standard';
  }
  if (filter === 'patents') return node.type === 'patent';
  if (filter === 'targets') {
    return node.type === 'target' || node.type === 'constraint' || node.type === 'calc' || node.type === 'verdict';
  }
  if (filter === 'unknowns') return node.type === 'unknown' || node.basis === 'unknown';
  return true;
}

export function computeLayoutPositions(
  nodes: MapNode[],
  layout: WebLayoutMode
): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};
  const isInnerHub = (n: MapNode) =>
    n.type === 'domain' || n.type === 'lane' || n.type === 'designos';
  const innerNodes = nodes.filter((n) => n.type !== 'center' && isInnerHub(n));
  const outerNodes = nodes.filter((n) => n.type !== 'center' && !isInnerHub(n));

  for (const node of nodes) {
    if (node.type === 'center') {
      positions[node.id] = { x: 0, y: 0 };
    }
  }

  if (layout === 'circular') {
    const innerR = 148;
    const outerR = Math.max(278, Math.min(340, 238 + outerNodes.length * 1.4));

    innerNodes.forEach((node, idx) => {
      const angle = (idx / Math.max(1, innerNodes.length)) * Math.PI * 2 - Math.PI / 2;
      positions[node.id] = {
        x: Math.round(Math.cos(angle) * innerR),
        y: Math.round(Math.sin(angle) * innerR),
      };
    });

    // Order outer resources evenly so they form a crisp circular ring like the reference
    const sortedOuter = [...outerNodes].sort((a, b) => a.type.localeCompare(b.type) || a.title.localeCompare(b.title));
    sortedOuter.forEach((node, idx) => {
      const angle = (idx / Math.max(1, sortedOuter.length)) * Math.PI * 2 - Math.PI / 2;
      positions[node.id] = {
        x: Math.round(Math.cos(angle) * outerR),
        y: Math.round(Math.sin(angle) * outerR),
      };
    });
    return positions;
  }

  if (layout === 'spectral') {
    const domainList = nodes.filter((n) => n.type === 'domain' || n.type === 'designos');
    const domainPos = new Map<string, { x: number; y: number; angle: number }>();
    const clusterR = 195;
    domainList.forEach((dom, idx) => {
      const angle = (idx / Math.max(1, domainList.length)) * Math.PI * 2 - Math.PI / 2;
      const x = Math.round(Math.cos(angle) * clusterR);
      const y = Math.round(Math.sin(angle) * clusterR);
      positions[dom.id] = { x, y };
      domainPos.set(dom.id, { x, y, angle });
    });

    // Place non-domain nodes in small constellations grouped around the nearest thematic bucket
    const bucketIndex = new Map<string, number>();
    const assignBucket = (node: MapNode): string => {
      if (node.id.startsWith('res_nist') || node.id.startsWith('res_eng') || node.id.startsWith('res_mit') || node.id.startsWith('res_nptel')) return 'dom_thermo';
      if (node.id.startsWith('res_openfoam') || node.id.startsWith('res_cfd') || node.id.startsWith('res_nasa')) return 'dom_fluids';
      if (node.id.startsWith('res_efunda') || node.id.startsWith('res_asme') || node.id.startsWith('res_calculix')) return 'dom_solids';
      if (node.id.startsWith('res_freecad') || node.id.startsWith('res_mcmaster') || node.id.startsWith('res_grabcad')) return 'dom_cad';
      if (node.id.startsWith('res_iso') || node.id.startsWith('res_astm') || node.id.startsWith('res_protolabs')) return 'dom_mfg';
      if (node.id.startsWith('res_matweb') || node.id.startsWith('res_azom') || node.id.startsWith('res_asm')) return 'dom_materials';
      if (node.id.startsWith('res_ieee') || node.id.startsWith('res_sae') || node.id.startsWith('res_matlab')) return 'dom_controls';
      if (node.type === 'paper' || node.type === 'patent' || node.type === 'report') return 'dom_research';
      return 'dom_thermo';
    };

    const remaining = nodes.filter((n) => !positions[n.id]);
    remaining.forEach((node) => {
      const bucket = assignBucket(node);
      const center = domainPos.get(bucket) ?? { x: 0, y: 0, angle: 0 };
      const k = bucketIndex.get(bucket) ?? 0;
      bucketIndex.set(bucket, k + 1);
      const orbitR = 72 + Math.floor(k / 5) * 34;
      const orbitAngle = center.angle - 0.9 + (k % 5) * 0.45;
      positions[node.id] = {
        x: Math.round(center.x + Math.cos(orbitAngle) * orbitR),
        y: Math.round(center.y + Math.sin(orbitAngle) * orbitR),
      };
    });
    return positions;
  }

  // Random organic web layout filling the canvas (matching right reference graph)
  nodes
    .filter((n) => n.type !== 'center')
    .forEach((node) => {
      const r1 = deterministicHash(`${node.id}_x`);
      const r2 = deterministicHash(`${node.id}_y`);
      let rx = (r1 - 0.5) * 680;
      let ry = (r2 - 0.5) * 500;
      const dist = Math.hypot(rx, ry);
      if (dist < 110) {
        const angle = Math.atan2(ry || 1, rx || 1);
        rx = Math.cos(angle) * 145;
        ry = Math.sin(angle) * 145;
      }
      positions[node.id] = { x: Math.round(rx), y: Math.round(ry) };
    });
  return positions;
}

export function ProjectWebCanvas({
  projectTitle,
  nodes,
  edges,
  sources,
  lanes,
  viewport,
  onViewportChange,
  onMoveNode,
  onApplyLayout,
  onUpdateNode,
  onDeleteNode,
  onAddNode,
  onToggleSaveSource,
  onToggleCompareSource,
  compareIds,
  onStarterPrompt,
}: ProjectWebCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [filter, setFilter] = useState<WebFilter>('all');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [hoverTipPos, setHoverTipPos] = useState<{ x: number; y: number } | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 900,
    height: 620,
  });

  const [panState, setPanState] = useState<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const [dragNode, setDragNode] = useState<{
    id: string;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const hoverHideTimer = useRef<number | null>(null);
  const layout: WebLayoutMode = viewport.layout ?? 'circular';
  const activeNodeId = pinnedId ?? hoveredId;

  const visibleNodes = useMemo(
    () => nodes.filter((n) => matchesFilter(n, filter)),
    [nodes, filter]
  );
  const visibleNodeMap = useMemo(
    () => new Map(visibleNodes.map((n) => [n.id, n])),
    [visibleNodes]
  );
  const visibleEdges = useMemo(
    () => edges.filter((e) => visibleNodeMap.has(e.sourceId) && visibleNodeMap.has(e.targetId)),
    [edges, visibleNodeMap]
  );

  // Subtle ambient cross-web chords inside Circular/Random mode when nodes exist so the web stays connected like the reference
  const neighborSet = useMemo(() => {
    const set = new Set<string>();
    if (!activeNodeId) return set;
    set.add(activeNodeId);
    for (const e of visibleEdges) {
      if (e.sourceId === activeNodeId) set.add(e.targetId);
      if (e.targetId === activeNodeId) set.add(e.sourceId);
    }
    return set;
  }, [activeNodeId, visibleEdges]);

  const activeNode = activeNodeId ? visibleNodeMap.get(activeNodeId) ?? null : null;
  const activeSource = activeNode?.sourceId
    ? sources.find((s) => s.id === activeNode.sourceId) ?? null
    : null;

  const outerNodeCount = useMemo(
    () =>
      nodes.filter(
        (n) =>
          n.type !== 'center' &&
          n.type !== 'domain' &&
          n.type !== 'lane' &&
          n.type !== 'designos'
      ).length,
    [nodes]
  );
  const outerRingRadius = Math.max(278, Math.min(340, 238 + outerNodeCount * 1.4));

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      setCanvasSize({
        width: el.clientWidth || 900,
        height: el.clientHeight || 620,
      });
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const clearHoverTimer = () => {
    if (hoverHideTimer.current) {
      window.clearTimeout(hoverHideTimer.current);
      hoverHideTimer.current = null;
    }
  };

  const handleLayoutClick = (nextLayout: WebLayoutMode) => {
    const positions = computeLayoutPositions(nodes, nextLayout);
    onApplyLayout(nextLayout, positions);
  };

  const fitView = useCallback(() => {
    onViewportChange({
      ...viewport,
      x: 0,
      y: 0,
      zoom: 1,
    });
  }, [onViewportChange, viewport]);

  // Auto-arrange neatly on mount if nodes are stacked at (0,0) or whenever count changes
  const prevCountRef = useRef(0);
  useEffect(() => {
    const stackedAtOrigin = nodes.filter((n) => n.type !== 'center' && n.x === 0 && n.y === 0).length;
    if (stackedAtOrigin > 0 || (prevCountRef.current > 0 && nodes.length !== prevCountRef.current)) {
      const positions = computeLayoutPositions(nodes, layout);
      onApplyLayout(layout, positions);
    }
    prevCountRef.current = nodes.length;
  }, [nodes.length, layout, onApplyLayout, nodes]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    const nextZoom = Math.max(0.45, Math.min(2.1, Number((viewport.zoom * factor).toFixed(2))));
    onViewportChange({ ...viewport, zoom: nextZoom });
  };

  const handleBgPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-web-ui="true"]')) return;
    setPinnedId(null);
    setEditing(false);
    setShowAddMenu(false);
    setPanState({
      startX: e.clientX,
      startY: e.clientY,
      originX: viewport.x,
      originY: viewport.y,
    });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragNode) {
      const dx = (e.clientX - dragNode.startX) / viewport.zoom;
      const dy = (e.clientY - dragNode.startY) / viewport.zoom;
      const moved = dragNode.moved || Math.abs(dx) > 3 || Math.abs(dy) > 3;
      if (moved) {
        onMoveNode(dragNode.id, Math.round(dragNode.originX + dx), Math.round(dragNode.originY + dy));
      }
      if (moved !== dragNode.moved) {
        setDragNode({ ...dragNode, moved });
      }
      return;
    }
    if (panState) {
      onViewportChange({
        ...viewport,
        x: Math.round(panState.originX + (e.clientX - panState.startX)),
        y: Math.round(panState.originY + (e.clientY - panState.startY)),
      });
    }
  };

  const handlePointerUp = () => {
    setPanState(null);
    setDragNode(null);
  };

  const updatePopoverPosition = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const rawX = clientX - rect.left + 18;
    const rawY = clientY - rect.top - 16;
    const maxW = 310;
    const x = Math.max(12, Math.min(rawX, rect.width - maxW - 12));
    const y = Math.max(56, Math.min(rawY, rect.height - 270));
    setHoverTipPos({ x, y });
  };

  const nodeDotColor = (node: MapNode) => {
    if (node.type === 'designos') return '#94A3B8';
    if (node.type === 'unknown') return '#B45309';
    if (node.type === 'target') return '#166534';
    if (node.type === 'calc') return '#0F766E';
    if (node.type === 'verdict') {
      if (node.value === 'GO') return '#166534';
      if (node.value === 'STOP') return '#B91C1C';
      return '#B45309';
    }
    if (node.type === 'patent') return '#5B4B9E';
    if (node.type === 'paper' || node.type === 'report' || node.type === 'standard') return '#1D6FA5';
    return '#1B6CA8';
  };

  const nodeDotRadius = (node: MapNode) => {
    if (node.type === 'center') return 46;
    if (node.type === 'verdict') return 17;
    if (
      node.type === 'domain' ||
      node.type === 'lane' ||
      node.type === 'problem' ||
      node.type === 'function' ||
      node.type === 'calc'
    ) {
      return 14;
    }
    if (node.type === 'designos') return 13;
    return 11;
  };

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handleBgPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`relative flex-1 overflow-hidden bg-sheet select-none ${
        panState ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      {/* Clean top-left filter row */}
      <div
        data-web-ui="true"
        className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1 bg-sheet/95 border border-rule rounded-lg p-1"
      >
        {FILTER_GROUPS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              filter === item.id
                ? 'bg-blueprint text-white'
                : 'text-ink-secondary hover:text-ink hover:bg-canvas'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Top-right quick add & fit */}
      <div
        data-web-ui="true"
        className="absolute top-3 right-3 z-20 flex items-center gap-1.5"
      >
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowAddMenu((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rule bg-sheet hover:bg-canvas text-[11px] font-medium text-ink transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-blueprint" />
            <span>Add node</span>
          </button>
          {showAddMenu && (
            <div className="absolute right-0 mt-1.5 w-40 rounded-lg border border-rule bg-sheet py-1 z-40">
              {(['domain', 'target', 'constraint', 'unknown', 'note'] as NodeCategory[]).map(
                (type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      onAddNode(type);
                      setShowAddMenu(false);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-ink hover:bg-blueprint-tint hover:text-blueprint"
                  >
                    {NODE_CATEGORY_META[type].label}
                  </button>
                )
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={fitView}
          title="Reset center & zoom"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rule bg-sheet hover:bg-canvas text-[11px] font-medium text-ink-secondary hover:text-ink transition-colors"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Center</span>
        </button>
      </div>

      {/* Interactive SVG Network Web (Circular / Spectral / Random) */}
      <svg className="w-full h-full block">
        <g
          transform={`translate(${viewport.x}, ${viewport.y})`}
          style={{ transition: panState || dragNode ? 'none' : 'transform 220ms ease-out' }}
        >
          {/* Shift world origin to exact canvas center */}
          <g transform={`translate(${canvasSize.width / 2}, ${canvasSize.height / 2}) scale(${viewport.zoom})`}>
            {/* Subtle outer & inner guide rings in Circular mode */}
            {layout === 'circular' && visibleNodes.length > 2 && (
              <>
                <circle
                  cx={0}
                  cy={0}
                  r={148}
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth={1}
                  strokeDasharray="3 5"
                />
                <circle
                  cx={0}
                  cy={0}
                  r={outerRingRadius}
                  fill="none"
                  stroke="#CBD5E1"
                  strokeWidth={0.9}
                  strokeOpacity={0.7}
                />
              </>
            )}

            {/* Thin dark web connection lines */}
            {visibleEdges.map((edge) => {
              const s = visibleNodeMap.get(edge.sourceId);
              const t = visibleNodeMap.get(edge.targetId);
              if (!s || !t) return null;
              const isHighlighted =
                activeNodeId !== null &&
                (edge.sourceId === activeNodeId || edge.targetId === activeNodeId);
              const isDimmed = activeNodeId !== null && !isHighlighted;
              return (
                <line
                  key={edge.id}
                  x1={s.x}
                  y1={s.y}
                  x2={t.x}
                  y2={t.y}
                  stroke={isHighlighted ? '#1D4E89' : '#0F172A'}
                  strokeOpacity={isDimmed ? 0.06 : isHighlighted ? 0.92 : 0.34}
                  strokeWidth={isHighlighted ? 1.8 : 0.85}
                  className="transition-opacity duration-150"
                />
              );
            })}

            {/* Nodes */}
            {visibleNodes.map((node) => {
              const r = nodeDotRadius(node);
              const isCenter = node.type === 'center';
              const isActive = activeNodeId === node.id;
              const isNeighbor = !activeNodeId || neighborSet.has(node.id);
              const fill = nodeDotColor(node);

              return (
                <g
                  key={node.id}
                  data-web-ui="true"
                  transform={`translate(${node.x}, ${node.y})`}
                  style={{
                    transition: dragNode?.id === node.id ? 'none' : 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1), opacity 160ms ease',
                    opacity: isNeighbor ? 1 : 0.25,
                    cursor: node.locked && !isCenter ? 'pointer' : 'grab',
                  }}
                  onPointerEnter={(e) => {
                    clearHoverTimer();
                    if (!pinnedId) {
                      setHoveredId(node.id);
                      updatePopoverPosition(e.clientX, e.clientY);
                    }
                  }}
                  onPointerMove={(e) => {
                    if (!pinnedId && !dragNode) {
                      updatePopoverPosition(e.clientX, e.clientY);
                    }
                  }}
                  onPointerLeave={() => {
                    if (!pinnedId) {
                      clearHoverTimer();
                      hoverHideTimer.current = window.setTimeout(() => {
                        setHoveredId(null);
                      }, 220);
                    }
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    updatePopoverPosition(e.clientX, e.clientY);
                    if (!isCenter && !node.locked) {
                      setDragNode({
                        id: node.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        originX: node.x,
                        originY: node.y,
                        moved: false,
                      });
                    }
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (dragNode?.moved) return;
                    setPinnedId((prev) => (prev === node.id ? null : node.id));
                    setEditing(false);
                    updatePopoverPosition(e.clientX, e.clientY);
                  }}
                >
                  {/* Hover halo */}
                  {isActive && !isCenter && (
                    <circle r={r + 6} fill="#1D4E89" fillOpacity={0.14} />
                  )}

                  {isCenter ? (
                    <>
                      <circle
                        r={r + 8}
                        fill="#EEF3FA"
                        stroke="#1D4E89"
                        strokeOpacity={0.25}
                        strokeWidth={1}
                      />
                      <circle r={r} fill="#1B6CA8" stroke="#FFFFFF" strokeWidth={2.5} />
                      <text
                        textAnchor="middle"
                        y={-4}
                        className="fill-white text-[11px] font-semibold pointer-events-none"
                      >
                        Mechanical
                      </text>
                      <text
                        textAnchor="middle"
                        y={11}
                        className="fill-white text-[11px] font-semibold pointer-events-none"
                      >
                        Engineer
                      </text>
                      {projectTitle && projectTitle !== 'Untitled Project' && (
                        <text
                          textAnchor="middle"
                          y={r + 22}
                          className="fill-ink-secondary text-[11px] font-medium pointer-events-none"
                        >
                          {projectTitle}
                        </text>
                      )}
                    </>
                  ) : (
                    <>
                      <circle
                        r={r}
                        fill={fill}
                        stroke={node.editedByUser ? '#141923' : '#FFFFFF'}
                        strokeWidth={node.editedByUser ? 2 : 1.5}
                      />
                      {node.type === 'designos' && (
                        <circle r={r - 3} fill="none" stroke="#FFFFFF" strokeWidth={1} strokeDasharray="2 2" />
                      )}
                      {/* Keep domains/hub/hovered neighbors crisply labeled; reveal dense outer node labels on hover or zoom */}
                      {(isActive ||
                        (activeNodeId !== null && neighborSet.has(node.id)) ||
                        node.type === 'domain' ||
                        node.type === 'lane' ||
                        node.type === 'designos' ||
                        node.type === 'problem' ||
                        node.type === 'function' ||
                        node.type === 'target' ||
                        node.type === 'calc' ||
                        node.type === 'verdict' ||
                        node.type === 'unknown' ||
                        node.sourceId !== undefined ||
                        viewport.zoom >= 1.2) && (
                        <text
                          textAnchor="middle"
                          y={r + 13}
                          className={`text-[10px] pointer-events-none ${
                            isActive
                              ? 'fill-ink font-semibold'
                              : node.type === 'domain'
                                ? 'fill-ink font-semibold'
                                : 'fill-ink-secondary font-medium'
                          }`}
                        >
                          {node.title.length > 21 ? `${node.title.slice(0, 19)}…` : node.title}
                        </text>
                      )}
                    </>
                  )}
                </g>
              );
            })}
          </g>
        </g>
      </svg>

      {/* Subtle quick-start chip only before any student idea is submitted */}
      {!projectTitle || projectTitle === 'Untitled Project' ? (
        <div
          data-web-ui="true"
          className="hidden md:flex absolute bottom-14 left-1/2 -translate-x-1/2 z-20 items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sheet/95 border border-rule text-[11px]"
        >
          <span className="text-ink-muted whitespace-nowrap">Try:</span>
          {QUICK_IDEAS.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => onStarterPrompt(idea)}
              className="px-2 py-0.5 rounded border border-rule bg-canvas/70 hover:border-blueprint hover:text-blueprint text-ink whitespace-nowrap transition-colors"
            >
              {idea}
            </button>
          ))}
        </div>
      ) : null}

      {/* Floating Hover / Pinned Source & Node Preview Card */}
      {activeNode && hoverTipPos && (
        <div
          data-web-ui="true"
          style={{ left: hoverTipPos.x, top: hoverTipPos.y }}
          onPointerEnter={clearHoverTimer}
          onPointerLeave={() => {
            if (!pinnedId) {
              clearHoverTimer();
              hoverHideTimer.current = window.setTimeout(() => setHoveredId(null), 160);
            }
          }}
          className="absolute z-30 w-[308px] rounded-lg bg-sheet border border-rule-strong p-3.5 text-xs space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10.5px] text-ink-muted font-mono">
                <span>{NODE_CATEGORY_META[activeNode.type].label}</span>
                <span>·</span>
                <span>{BASIS_LABELS[activeNode.basis]}</span>
                {activeNode.locked && <Lock className="w-3 h-3 shrink-0" />}
              </div>
              <h4 className="text-[13px] font-semibold text-ink leading-snug mt-0.5">
                {activeNode.title}
              </h4>
            </div>
            {pinnedId && (
              <button
                type="button"
                onClick={() => {
                  setPinnedId(null);
                  setEditing(false);
                }}
                aria-label="Close node preview"
                className="p-1 rounded text-ink-muted hover:text-ink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!editing ? (
            <>
              {(activeNode.value || activeNode.unit) && (
                <div className="font-mono text-xs text-ink tabular-nums">
                  <span className="font-semibold">{activeNode.value || 'TBD'}</span>{' '}
                  <span className="text-ink-muted">{activeNode.unit || '(missing unit)'}</span>
                </div>
              )}

              {activeNode.summary && (
                <p className="text-[11.5px] text-ink-secondary leading-relaxed">
                  {activeNode.summary}
                </p>
              )}

              {/* Rich source preview when hovering a paper / report / patent node */}
              {activeSource && (
                <div className="pt-2 border-t border-rule space-y-1.5 text-[11px] text-ink-secondary">
                  <div className="text-ink-muted font-mono">
                    {activeSource.provider} · {activeSource.readDepth.replace('_', ' ')}
                    {activeSource.year ? ` · ${activeSource.year}` : ''}
                  </div>
                  {activeSource.authors.length > 0 && (
                    <div className="truncate">{activeSource.authors.join(', ')}</div>
                  )}
                  <p>
                    <strong className="text-ink font-medium">Result: </strong>
                    {activeSource.keyResultWithConditions}
                  </p>
                  <p>
                    <strong className="text-ink font-medium">Limit: </strong>
                    {activeSource.limitation}
                  </p>
                </div>
              )}

              {activeNode.sourceNote && !activeSource && (
                <div className="text-[10.5px] font-mono text-ink-muted">{activeNode.sourceNote}</div>
              )}

              {/* Direct source & actions row */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-rule">
                {(activeNode.sourceUrl || activeSource?.link) && (
                  <a
                    href={activeSource?.link || activeNode.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blueprint text-white hover:bg-blueprint-hover text-[11px] font-medium"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open source</span>
                  </a>
                )}

                {activeSource?.pdfUrl && (
                  <a
                    href={activeSource.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rule bg-sheet hover:bg-canvas text-[11px] font-medium text-ink"
                  >
                    <FileText className="w-3 h-3" />
                    <span>Free PDF</span>
                  </a>
                )}

                {activeSource && (
                  <>
                    <button
                      type="button"
                      onClick={() => onToggleSaveSource(activeSource.id)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] ${
                        activeSource.saved
                          ? 'border-blueprint bg-blueprint-tint text-blueprint font-medium'
                          : 'border-rule bg-sheet text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <Bookmark className="w-3 h-3" />
                      <span>{activeSource.saved ? 'Saved' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleCompareSource(activeSource.id)}
                      className={`px-2 py-1 rounded-md border text-[11px] ${
                        compareIds.includes(activeSource.id)
                          ? 'border-blueprint bg-blueprint-tint text-blueprint font-medium'
                          : 'border-rule bg-sheet text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {compareIds.includes(activeSource.id) ? 'Comparing' : 'Compare'}
                    </button>
                  </>
                )}

                {!activeNode.locked && activeNode.type !== 'center' && (
                  <button
                    type="button"
                    onClick={() => {
                      setPinnedId(activeNode.id);
                      setEditing(true);
                    }}
                    className="px-2 py-1 rounded-md border border-rule bg-sheet hover:bg-canvas text-[11px] font-medium text-ink"
                  >
                    Edit
                  </button>
                )}

                {!activeNode.locked && activeNode.type !== 'center' && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteNode(activeNode.id);
                      setPinnedId(null);
                      setHoveredId(null);
                    }}
                    aria-label="Delete node"
                    className="ml-auto p-1 rounded text-ink-muted hover:text-crimson-ink"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <input
                type="text"
                value={activeNode.title}
                onChange={(e) => onUpdateNode(activeNode.id, { title: e.target.value, editedByUser: true })}
                className="w-full px-2 py-1 rounded border border-rule text-xs text-ink focus:border-blueprint focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={activeNode.value ?? ''}
                  placeholder="Value"
                  onChange={(e) => onUpdateNode(activeNode.id, { value: e.target.value, editedByUser: true })}
                  className="px-2 py-1 rounded border border-rule font-mono text-xs text-ink focus:border-blueprint focus:outline-none"
                />
                <input
                  type="text"
                  value={activeNode.unit ?? ''}
                  placeholder="Unit"
                  onChange={(e) => onUpdateNode(activeNode.id, { unit: e.target.value, editedByUser: true })}
                  className="px-2 py-1 rounded border border-rule font-mono text-xs text-ink focus:border-blueprint focus:outline-none"
                />
              </div>
              <select
                value={activeNode.basis}
                onChange={(e) =>
                  onUpdateNode(activeNode.id, {
                    basis: e.target.value as BasisStatus,
                    editedByUser: true,
                  })
                }
                className="w-full px-2 py-1 rounded border border-rule text-xs text-ink bg-sheet focus:border-blueprint focus:outline-none"
              >
                {(['user_provided', 'sourced', 'assumed', 'unknown'] as BasisStatus[]).map((b) => (
                  <option key={b} value={b}>
                    {BASIS_LABELS[b]}
                  </option>
                ))}
              </select>
              <textarea
                rows={3}
                value={activeNode.summary}
                onChange={(e) => onUpdateNode(activeNode.id, { summary: e.target.value, editedByUser: true })}
                className="w-full px-2 py-1 rounded border border-rule text-xs text-ink focus:border-blueprint focus:outline-none resize-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-2.5 py-1 rounded bg-blueprint text-white text-[11px] font-medium"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom-left layout switcher directly matching reference: Spectral | Circular | Random */}
      <div
        data-web-ui="true"
        className="absolute bottom-3 left-3 z-20 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-sheet/95 border border-rule text-xs"
      >
        {(['spectral', 'circular', 'random'] as WebLayoutMode[]).map((mode, idx) => (
          <span key={mode} className="flex items-center gap-2">
            {idx > 0 && <span className="text-rule-strong">|</span>}
            <button
              type="button"
              onClick={() => handleLayoutClick(mode)}
              className={`capitalize transition-colors ${
                layout === mode
                  ? 'font-semibold text-blueprint'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              {mode}
            </button>
          </span>
        ))}
      </div>

      {/* Bottom-right tiny legend (no clutter) */}
      <div
        data-web-ui="true"
        className="hidden sm:flex absolute bottom-3 right-3 z-20 items-center gap-3 px-3 py-1.5 rounded-lg bg-sheet/95 border border-rule text-[11px] text-ink-muted"
      >
        <span>{visibleNodes.length} nodes</span>
        <span>·</span>
        <span>Active lanes: {lanes.filter((l) => l.active).length}</span>
        <span>·</span>
        <span>Hover node to open source</span>
      </div>
    </div>
  );
}
