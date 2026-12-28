import {
  DEFAULT_EXTERNAL_BLOCKS,
  DEFAULT_LANES,
  DEFAULT_TEAM,
  type ChecklistItem,
  type MapEdge,
  type MapNode,
  type Phase2Calculation,
  type Phase2State,
  type ProjectFile,
  type ResearchSource,
  type UnderstandResponsePayload,
} from '../types/project';
import {
  buildDomainAtlas,
  DESIGNOS_NODE_ID as ATLAS_DESIGNOS_ID,
  HUB_NODE_ID as ATLAS_HUB_ID,
  matchDomainsForText,
} from './domainAtlas';

const STORAGE_INDEX_KEY = 'mech_playground_projects_v1';
const STORAGE_ACTIVE_KEY = 'mech_playground_active_id_v1';

export const HUB_NODE_ID = ATLAS_HUB_ID;
export const DESIGNOS_NODE_ID = ATLAS_DESIGNOS_ID;

export function createProjectId(): string {
  return `mp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createCoreNodes(): MapNode[] {
  return buildDomainAtlas().nodes;
}

export function createCoreEdges(): MapEdge[] {
  return buildDomainAtlas().edges;
}

export function createBlankProject(title = 'Untitled Project'): ProjectFile {
  const now = new Date().toISOString();
  return {
    schemaVersion: '1.0',
    id: createProjectId(),
    title,
    createdAt: now,
    updatedAt: now,
    phase: 'phase1',
    approval: {
      phase1Approved: false,
      assumptionsAcknowledged: false,
      unknownsAcknowledged: false,
    },
    brief: {
      rawIdea: '',
      problem: '',
      primaryFunction: '',
      domain: '',
    },
    lanes: DEFAULT_LANES.map((lane) => ({ ...lane })),
    team: DEFAULT_TEAM.map((role) => ({ ...role })),
    externalBlocks: DEFAULT_EXTERNAL_BLOCKS.map((block) => ({ ...block })),
    deletedNodeIds: [],
    map: {
      nodes: createCoreNodes(),
      edges: createCoreEdges(),
      viewport: {
        x: 0,
        y: 0,
        zoom: 1,
        snapToGrid: true,
        layout: 'circular',
      },
    },
    messages: [],
    sources: [],
    failedProviders: [],
    specialistNotes: [],
    review: null,
    phase1Brief: null,
    phase2: {
      calculations: [],
      verdict: null,
      review: null,
      failCount: 0,
      needsStudentDecision: false,
      history: [],
    },
    compareIds: [],
    lastRun: {
      callsUsed: 0,
      callCap: 12,
      lastStep: 'Ready',
    },
    reserved: {
      calculations: [],
      verdict: null,
      conceptIterations: 0,
      cadInputs: [],
      gdtNotes: [],
      testPlan: [],
    },
  };
}

function normalizeLoadedProject(raw: ProjectFile): ProjectFile {
  const blank = createBlankProject(raw.title || 'Untitled Project');
  const atlas = buildDomainAtlas();
  const deletedSet = new Set(Array.isArray(raw.deletedNodeIds) ? raw.deletedNodeIds : []);
  const nodes: MapNode[] = Array.isArray(raw.map?.nodes) ? [...raw.map.nodes] : [];
  const nodeIds = new Set(nodes.map((n) => n.id));

  for (const seedNode of atlas.nodes) {
    if (!nodeIds.has(seedNode.id) && !deletedSet.has(seedNode.id)) {
      nodes.push(seedNode);
      nodeIds.add(seedNode.id);
    }
  }

  const edges: MapEdge[] = Array.isArray(raw.map?.edges) ? [...raw.map.edges] : [];
  const edgeKeys = new Set(edges.map((e) => `${e.sourceId}__${e.targetId}`));
  for (const seedEdge of atlas.edges) {
    if (
      nodeIds.has(seedEdge.sourceId) &&
      nodeIds.has(seedEdge.targetId) &&
      !edgeKeys.has(`${seedEdge.sourceId}__${seedEdge.targetId}`) &&
      !edgeKeys.has(`${seedEdge.targetId}__${seedEdge.sourceId}`)
    ) {
      edges.push(seedEdge);
      edgeKeys.add(`${seedEdge.sourceId}__${seedEdge.targetId}`);
    }
  }

  return {
    ...blank,
    ...raw,
    externalBlocks: DEFAULT_EXTERNAL_BLOCKS.map((b) => ({ ...b })),
    deletedNodeIds: Array.from(deletedSet),
    sources: Array.isArray(raw.sources) ? raw.sources : [],
    failedProviders: Array.isArray(raw.failedProviders) ? raw.failedProviders : [],
    specialistNotes: Array.isArray(raw.specialistNotes) ? raw.specialistNotes : [],
    compareIds: Array.isArray(raw.compareIds) ? raw.compareIds : [],
    review: raw.review ?? null,
    phase1Brief: raw.phase1Brief ?? null,
    phase2: {
      calculations: Array.isArray(raw.phase2?.calculations) ? raw.phase2.calculations : [],
      verdict: raw.phase2?.verdict ?? null,
      review: raw.phase2?.review ?? null,
      failCount: typeof raw.phase2?.failCount === 'number' ? raw.phase2.failCount : 0,
      needsStudentDecision: Boolean(raw.phase2?.needsStudentDecision),
      studentDecisionNote: raw.phase2?.studentDecisionNote,
      history: Array.isArray(raw.phase2?.history) ? raw.phase2.history : [],
      lastEvaluatedAt: raw.phase2?.lastEvaluatedAt,
    },
    lastRun: raw.lastRun ?? blank.lastRun,
    map: {
      nodes,
      edges,
      viewport: {
        x: raw.map?.viewport?.x ?? 0,
        y: raw.map?.viewport?.y ?? 0,
        zoom: raw.map?.viewport?.zoom ?? 1,
        snapToGrid: raw.map?.viewport?.snapToGrid ?? true,
        layout: raw.map?.viewport?.layout ?? 'circular',
      },
    },
  };
}

export function loadProjectLibrary(): ProjectFile[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidProjectFile).map(normalizeLoadedProject);
  } catch {
    return [];
  }
}

export function saveProjectLibrary(projects: ProjectFile[]): void {
  try {
    window.localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(projects));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function loadActiveProjectId(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function saveActiveProjectId(id: string): void {
  try {
    window.localStorage.setItem(STORAGE_ACTIVE_KEY, id);
  } catch {
    // Ignore storage errors safely
  }
}

export function upsertProjectInLibrary(project: ProjectFile): ProjectFile[] {
  const existing = loadProjectLibrary();
  const next = existing.some((p) => p.id === project.id)
    ? existing.map((p) => (p.id === project.id ? project : p))
    : [project, ...existing];
  saveProjectLibrary(next);
  saveActiveProjectId(project.id);
  return next;
}

export function deleteProjectFromLibrary(projectId: string): ProjectFile[] {
  const next = loadProjectLibrary().filter((p) => p.id !== projectId);
  saveProjectLibrary(next);
  return next;
}

export function isValidProjectFile(value: unknown): value is ProjectFile {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.schemaVersion !== '1.0') return false;
  if (typeof candidate.id !== 'string' || typeof candidate.title !== 'string') return false;
  if (!candidate.map || typeof candidate.map !== 'object') return false;
  const map = candidate.map as Record<string, unknown>;
  if (!Array.isArray(map.nodes) || !Array.isArray(map.edges)) return false;
  if (!Array.isArray(candidate.messages)) return false;
  if (!Array.isArray(candidate.lanes)) return false;
  return true;
}

export function exportProjectAsJson(project: ProjectFile): void {
  const slug =
    project.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'mechanical-project';
  const filename = `${slug}.json`;
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseImportedProjectJson(rawText: string): {
  project?: ProjectFile;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText);
    if (!isValidProjectFile(parsed)) {
      return {
        error:
          'Invalid project file format. Expected a Mechanical Playground JSON file (schemaVersion "1.0").',
      };
    }
    return {
      project: {
        ...normalizeLoadedProject(parsed),
        updatedAt: new Date().toISOString(),
      },
    };
  } catch {
    return { error: 'Could not parse JSON file. Check syntax and try again.' };
  }
}

export function evaluatePhase1Readiness(project: ProjectFile): ChecklistItem[] {
  const targets = project.map.nodes.filter((n) => n.type === 'target');
  const targetsMissingUnits = targets.filter((t) => !t.unit || !t.unit.trim());
  const activeLanes = project.lanes.filter((l) => l.active);
  const assumedNodes = project.map.nodes.filter((n) => n.basis === 'assumed');
  const unknownNodes = project.map.nodes.filter(
    (n) => n.type === 'unknown' || n.basis === 'unknown'
  );

  const hasProblem =
    Boolean(project.brief.problem.trim()) ||
    project.map.nodes.some((n) => n.type === 'problem' && n.summary.trim().length > 0);
  const hasFunction =
    Boolean(project.brief.primaryFunction.trim()) ||
    project.map.nodes.some((n) => n.type === 'function' && n.summary.trim().length > 0);
  const hasDomain =
    Boolean(project.brief.domain.trim()) ||
    project.map.nodes.some((n) => n.type === 'domain' && n.summary.trim().length > 0);

  return [
    {
      id: 'problem',
      label: 'Problem statement defined',
      passed: hasProblem,
      detail: hasProblem
        ? 'Core engineering problem is on the web.'
        : 'Add or refine a Problem node explaining the physical need.',
    },
    {
      id: 'function',
      label: 'Primary function defined',
      passed: hasFunction,
      detail: hasFunction
        ? 'Function (verb + object) captured before solutions.'
        : 'Define what the system must physically do.',
    },
    {
      id: 'domain',
      label: 'Engineering domain set',
      passed: hasDomain,
      detail: hasDomain
        ? 'Operating environment and domain specified.'
        : 'Add a Domain node (e.g., thermal, fluid, biomechanics).',
    },
    {
      id: 'lanes',
      label: 'Active lanes chosen',
      passed: activeLanes.length > 0,
      detail:
        activeLanes.length > 0
          ? `${activeLanes.length} active: ${activeLanes.map((l) => l.shortLabel).join(', ')}.`
          : 'Enable only the engineering lanes this project needs.',
    },
    {
      id: 'targets',
      label: 'Measurable targets mapped',
      passed: targets.length > 0,
      detail:
        targets.length > 0
          ? `${targets.length} target${targets.length === 1 ? '' : 's'} mapped.`
          : 'Add at least one measurable target.',
    },
    {
      id: 'units',
      label: 'Every target has explicit units',
      passed: targets.length > 0 && targetsMissingUnits.length === 0,
      detail:
        targets.length === 0
          ? 'Waiting for targets.'
          : targetsMissingUnits.length === 0
            ? 'All targets carry explicit units.'
            : `${targetsMissingUnits.length} missing unit: ${targetsMissingUnits.map((t) => t.title).join(', ')}.`,
    },
    {
      id: 'assumptions',
      label: 'Assumptions acknowledged',
      passed: assumedNodes.length === 0 || project.approval.assumptionsAcknowledged,
      detail:
        assumedNodes.length === 0
          ? 'No assumed nodes flagged.'
          : project.approval.assumptionsAcknowledged
            ? `${assumedNodes.length} assumed item${assumedNodes.length === 1 ? '' : 's'} acknowledged.`
            : `${assumedNodes.length} assumed item${assumedNodes.length === 1 ? '' : 's'} need review.`,
    },
    {
      id: 'unknowns',
      label: 'Open unknowns acknowledged',
      passed: unknownNodes.length === 0 || project.approval.unknownsAcknowledged,
      detail:
        unknownNodes.length === 0
          ? 'No open unknowns flagged.'
          : project.approval.unknownsAcknowledged
            ? `${unknownNodes.length} open unknown${unknownNodes.length === 1 ? '' : 's'} carried forward.`
            : `${unknownNodes.length} unknown${unknownNodes.length === 1 ? '' : 's'} need review.`,
    },
  ];
}

export function applyUnderstandPatch(
  project: ProjectFile,
  payload: UnderstandResponsePayload
): {
  updated: ProjectFile;
  mapChangeSummary: string[];
  protectedNotes: string[];
} {
  const mapChangeSummary: string[] = [];
  const protectedNotes: string[] = [];
  const deletedSet = new Set(project.deletedNodeIds);

  const nextNodes: MapNode[] = project.map.nodes.map((n) => ({ ...n }));
  const nextEdges: MapEdge[] = project.map.edges.map((e) => ({ ...e }));

  const nextLanes = project.lanes.map((lane) => {
    const rec = payload.laneRecommendations.find((r) => r.id === lane.id);
    if (!rec) return lane;
    return {
      ...lane,
      active: rec.active,
      reason: rec.reason || lane.reason,
    };
  });

  const bu = payload.briefUpdate;
  const nextBrief = {
    rawIdea: bu?.rawIdea?.trim() || project.brief.rawIdea,
    problem: bu?.problem?.trim() || project.brief.problem,
    primaryFunction: bu?.primaryFunction?.trim() || project.brief.primaryFunction,
    domain: bu?.domain?.trim() || project.brief.domain,
    simplestAlternative: payload.simplestAlternative ?? project.brief.simplestAlternative,
    disproveChecks: payload.disproveChecks?.length
      ? payload.disproveChecks
      : project.brief.disproveChecks,
  };

  for (const patchNode of payload.mapPatch?.nodes ?? []) {
    if (patchNode.id === HUB_NODE_ID || patchNode.id === DESIGNOS_NODE_ID) continue;
    if (deletedSet.has(patchNode.id)) {
      protectedNotes.push(`Skipped deleted node "${patchNode.title}".`);
      continue;
    }

    const existingIndex = nextNodes.findIndex((n) => n.id === patchNode.id);
    if (existingIndex >= 0) {
      const existing = nextNodes[existingIndex];
      if (existing.editedByUser || existing.locked) {
        protectedNotes.push(`Kept your edits on "${existing.title}".`);
        continue;
      }
      nextNodes[existingIndex] = {
        ...existing,
        type: patchNode.type,
        title: patchNode.title,
        summary: patchNode.summary,
        value: patchNode.value ?? existing.value,
        unit: patchNode.unit ?? existing.unit,
        basis: patchNode.basis,
        laneId: patchNode.laneId ?? existing.laneId,
        sourceNote: patchNode.sourceNote ?? existing.sourceNote,
      };
      mapChangeSummary.push(`Updated ${patchNode.type}: ${patchNode.title}`);
    } else {
      const angle = (nextNodes.length * 2.39996) % (Math.PI * 2);
      const radius = 230 + (nextNodes.length % 3) * 28;
      nextNodes.push({
        id: patchNode.id,
        type: patchNode.type,
        title: patchNode.title,
        summary: patchNode.summary,
        value: patchNode.value,
        unit: patchNode.unit,
        basis: patchNode.basis,
        laneId: patchNode.laneId,
        sourceNote: patchNode.sourceNote,
        phaseTag: 'phase1',
        x: Math.round(Math.cos(angle) * radius),
        y: Math.round(Math.sin(angle) * radius),
        editedByUser: false,
      });
      // Attach new project node to matching domain hubs AND center hub
      if (
        !nextEdges.some((e) => e.sourceId === HUB_NODE_ID && e.targetId === patchNode.id)
      ) {
        nextEdges.push({
          id: `edge_${HUB_NODE_ID}_${patchNode.id}`,
          sourceId: HUB_NODE_ID,
          targetId: patchNode.id,
        });
      }
      const matchedDomains = matchDomainsForText(`${patchNode.title} ${patchNode.summary}`);
      for (const domId of matchedDomains) {
        if (
          domId !== 'dom_research' &&
          nextNodes.some((n) => n.id === domId) &&
          !nextEdges.some(
            (e) =>
              (e.sourceId === domId && e.targetId === patchNode.id) ||
              (e.sourceId === patchNode.id && e.targetId === domId)
          )
        ) {
          nextEdges.push({
            id: `edge_${domId}_${patchNode.id}`,
            sourceId: domId,
            targetId: patchNode.id,
          });
        }
      }
      mapChangeSummary.push(`Added ${patchNode.type}: ${patchNode.title}`);
    }
  }

  for (const patchEdge of payload.mapPatch.edges) {
    if (deletedSet.has(patchEdge.sourceId) || deletedSet.has(patchEdge.targetId)) continue;
    const sourceExists = nextNodes.some((n) => n.id === patchEdge.sourceId);
    const targetExists = nextNodes.some((n) => n.id === patchEdge.targetId);
    if (!sourceExists || !targetExists || patchEdge.sourceId === patchEdge.targetId) continue;
    const duplicate = nextEdges.some(
      (e) =>
        (e.sourceId === patchEdge.sourceId && e.targetId === patchEdge.targetId) ||
        (e.sourceId === patchEdge.targetId && e.targetId === patchEdge.sourceId)
    );
    if (!duplicate) {
      nextEdges.push({
        id: `edge_${patchEdge.sourceId}_${patchEdge.targetId}`,
        sourceId: patchEdge.sourceId,
        targetId: patchEdge.targetId,
        label: patchEdge.label,
      });
    }
  }

  const nextTitle =
    project.title === 'Untitled Project' && payload.projectTitle?.trim()
      ? payload.projectTitle.trim()
      : project.title;

  const updated: ProjectFile = {
    ...project,
    title: nextTitle,
    updatedAt: new Date().toISOString(),
    approval: {
      ...project.approval,
      phase1Approved: mapChangeSummary.length > 0 ? false : project.approval.phase1Approved,
    },
    brief: nextBrief,
    lanes: nextLanes,
    map: {
      ...project.map,
      nodes: nextNodes,
      edges: nextEdges,
    },
    lastRun: {
      callsUsed: payload.callsUsed ?? project.lastRun.callsUsed,
      callCap: payload.callCap ?? project.lastRun.callCap,
      lastStep: 'Lead updated web',
    },
  };

  return { updated, mapChangeSummary, protectedNotes };
}

export function mergeSourcesIntoProject(
  project: ProjectFile,
  incoming: ResearchSource[]
): ProjectFile {
  const deletedSet = new Set(project.deletedNodeIds);
  const existingSavedMap = new Map(project.sources.map((s) => [s.link, Boolean(s.saved)]));

  const mergedSources = incoming.map((s) => ({
    ...s,
    saved: existingSavedMap.get(s.link) ?? Boolean(s.saved),
  }));

  const nextNodes: MapNode[] = [...project.map.nodes];
  const nextEdges: MapEdge[] = [...project.map.edges];

  mergedSources.forEach((src, idx) => {
    const nodeId = `src_${src.id}`;
    if (deletedSet.has(nodeId)) return;
    if (nextNodes.some((n) => n.id === nodeId)) return;

    const category: MapNode['type'] =
      src.type === 'patent_search' || src.type === 'patent'
        ? 'patent'
        : src.type === 'report'
          ? 'report'
          : src.type === 'standard' || src.type === 'course' || src.type === 'book'
            ? 'standard'
            : 'paper';

    const angle = ((idx + 1) / Math.max(1, mergedSources.length)) * Math.PI * 2;
    const radius = 310;
    nextNodes.push({
      id: nodeId,
      type: category,
      title: src.title,
      summary: src.whyItMatters || src.keyResultWithConditions,
      basis: 'sourced',
      phaseTag: 'phase2',
      x: Math.round(Math.cos(angle) * radius),
      y: Math.round(Math.sin(angle) * radius),
      editedByUser: false,
      sourceNote: `${src.provider} · ${src.readDepth.replace('_', ' ')}${src.year ? ` · ${src.year}` : ''}`,
      sourceUrl: src.pdfUrl || src.link,
      sourceId: src.id,
    });

    // Attach directly to matching mechanical engineering domain hubs
    const matchedDomains = matchDomainsForText(
      `${src.title} ${src.relatedDomain ?? ''} ${src.whyItMatters} ${src.keyResultWithConditions}`
    );
    for (const domId of matchedDomains) {
      if (
        nextNodes.some((n) => n.id === domId) &&
        !nextEdges.some(
          (e) =>
            (e.sourceId === domId && e.targetId === nodeId) ||
            (e.sourceId === nodeId && e.targetId === domId)
        )
      ) {
        nextEdges.push({
          id: `edge_${domId}_${nodeId}`,
          sourceId: domId,
          targetId: nodeId,
        });
      }
    }

    // Also link to matching active lane if present
    const matchingText = `${src.title} ${src.relatedDomain ?? ''} ${src.whyItMatters}`.toLowerCase();
    for (const laneNode of nextNodes.filter((n) => n.type === 'lane')) {
      const token = laneNode.title.toLowerCase().split(/[\s,/]+/)[0];
      if (token && token.length > 2 && matchingText.includes(token)) {
        nextEdges.push({
          id: `edge_${laneNode.id}_${nodeId}`,
          sourceId: laneNode.id,
          targetId: nodeId,
        });
      }
    }
  });

  return {
    ...project,
    updatedAt: new Date().toISOString(),
    sources: mergedSources,
    map: {
      ...project.map,
      nodes: nextNodes,
      edges: nextEdges,
    },
  };
}

export function mergePhase2IntoProject(
  project: ProjectFile,
  nextPhase2: Phase2State
): ProjectFile {
  const deletedSet = new Set(project.deletedNodeIds);
  const nextNodes = project.map.nodes.filter(
    (n) => !n.id.startsWith('calc_') && n.id !== 'verdict_phase2'
  );
  const nextEdges = project.map.edges.filter(
    (e) =>
      !e.sourceId.startsWith('calc_') &&
      !e.targetId.startsWith('calc_') &&
      e.sourceId !== 'verdict_phase2' &&
      e.targetId !== 'verdict_phase2'
  );

  const calcNodeIds: string[] = [];
  nextPhase2.calculations.forEach((calc: Phase2Calculation) => {
    const nodeId = `calc_${calc.id}`;
    if (deletedSet.has(nodeId)) return;
    calcNodeIds.push(nodeId);

    const statusTag =
      calc.status === 'blocked'
        ? 'blocked (unknown input)'
        : calc.status === 'error'
          ? 'unit/formula error'
          : calc.checkStatus === 'pass'
            ? 'PASS'
            : calc.checkStatus === 'fail'
              ? 'FAIL'
              : 'computed';

    nextNodes.push({
      id: nodeId,
      type: 'calc',
      title: calc.title,
      summary: `${calc.formula} — ${calc.purpose} [${statusTag}]`,
      value: calc.computedDisplay ?? (calc.status === 'blocked' ? 'TBD' : 'Err'),
      unit: calc.resultUnit,
      basis: calc.inputs.some((i) => i.basis === 'unknown')
        ? 'unknown'
        : calc.inputs.some((i) => i.basis === 'assumed')
          ? 'assumed'
          : calc.inputs.some((i) => i.basis === 'sourced')
            ? 'sourced'
            : 'user_provided',
      phaseTag: 'phase2',
      x: 0,
      y: 0,
      editedByUser: false,
      sourceNote:
        calc.marginPercent !== undefined
          ? `mathjs · margin ${calc.marginPercent >= 0 ? '+' : ''}${calc.marginPercent}%`
          : `mathjs · ${statusTag}`,
    });

    const matchedDomains = matchDomainsForText(`${calc.domain} ${calc.title} ${calc.purpose}`);
    for (const domId of matchedDomains) {
      if (domId !== 'dom_research' && nextNodes.some((n) => n.id === domId)) {
        nextEdges.push({
          id: `edge_${domId}_${nodeId}`,
          sourceId: domId,
          targetId: nodeId,
        });
      }
    }
    if (!nextEdges.some((e) => e.targetId === nodeId)) {
      nextEdges.push({
        id: `edge_${HUB_NODE_ID}_${nodeId}`,
        sourceId: HUB_NODE_ID,
        targetId: nodeId,
      });
    }
  });

  if (nextPhase2.verdict && !deletedSet.has('verdict_phase2')) {
    nextNodes.push({
      id: 'verdict_phase2',
      type: 'verdict',
      title: `Verdict: ${nextPhase2.verdict.verdict}`,
      summary: nextPhase2.verdict.summary,
      value: nextPhase2.verdict.verdict,
      unit: `fails ${nextPhase2.failCount}/3`,
      basis: 'sourced',
      phaseTag: 'phase2',
      x: 0,
      y: 0,
      editedByUser: false,
      sourceNote: nextPhase2.verdict.baselineComparison.slice(0, 140),
    });
    nextEdges.push({
      id: `edge_${HUB_NODE_ID}_verdict_phase2`,
      sourceId: HUB_NODE_ID,
      targetId: 'verdict_phase2',
      label: nextPhase2.verdict.verdict,
    });
    for (const cid of calcNodeIds) {
      nextEdges.push({
        id: `edge_${cid}_verdict_phase2`,
        sourceId: cid,
        targetId: 'verdict_phase2',
      });
    }
  }

  return {
    ...project,
    phase: nextPhase2.verdict ? 'phase2' : project.phase,
    updatedAt: new Date().toISOString(),
    phase2: nextPhase2,
    reserved: {
      ...project.reserved,
      verdict: nextPhase2.verdict?.verdict ?? null,
      conceptIterations: nextPhase2.history.length,
      calculations: nextPhase2.calculations.map((c) => ({
        id: c.id,
        title: c.title,
        formula: c.formula,
        result: c.computedDisplay ?? c.status,
        unit: c.resultUnit,
      })),
    },
    map: {
      ...project.map,
      nodes: nextNodes,
      edges: nextEdges,
    },
  };
}

