import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, FolderKanban, MessageSquare, PanelRightOpen, Upload } from 'lucide-react';
import { ApprovalModal } from './components/ApprovalModal';
import { ChatPanel } from './components/ChatPanel';
import { FilesLibraryView } from './components/FilesLibraryView';
import { ProjectMenu } from './components/ProjectMenu';
import { computeLayoutPositions, ProjectWebCanvas } from './components/ProjectWebCanvas';
import { ProveFlowView, type ProveSubView } from './components/ProveFlowView';
import { ReportView } from './components/ReportView';
import { RequirementsTableView } from './components/RequirementsTableView';
import {
  deletePersistedAttachment,
  loadPersistedAttachments,
  savePersistedAttachment,
} from './lib/attachmentStore';
import {
  ACCEPTED_UPLOAD_EXTENSIONS,
  buildAttachmentPromptContext,
  extractCadMetadataSummaries,
  readUploadedFile,
  type ProjectAttachment,
} from './lib/fileReader';
import {
  applyUnderstandPatch,
  createBlankProject,
  deleteProjectFromLibrary,
  DESIGNOS_NODE_ID,
  evaluatePhase1Readiness,
  exportProjectAsJson,
  HUB_NODE_ID,
  loadActiveProjectId,
  loadProjectLibrary,
  mergePhase2IntoProject,
  mergeSourcesIntoProject,
  parseImportedProjectJson,
  upsertProjectInLibrary,
} from './lib/storage';
import {
  NODE_CATEGORY_META,
  type ChatMessage,
  type DocumenterBrief,
  type FailedProviderInfo,
  type LaneId,
  type MapNode,
  type MapViewport,
  type NodeCategory,
  type Phase2Calculation,
  type Phase2VerdictReport,
  type ProjectFile,
  type ResearchSource,
  type ReviewReport,
  type SpecialistNote,
  type UnderstandResponsePayload,
  type WebLayoutMode,
} from './types/project';

type ActiveWindow = 'project' | 'chat';
type WorkspaceTab = 'map' | 'prove' | 'report' | 'files';
type MapSubView = 'web' | 'table';

const NAV_TABS: Array<{ id: WorkspaceTab; step?: number; label: string }> = [
  { id: 'map', step: 1, label: 'Map' },
  { id: 'prove', step: 2, label: 'Prove' },
  { id: 'report', step: 3, label: 'Report' },
  { id: 'files', label: 'Files' },
];

function createInitialState(): { library: ProjectFile[]; active: ProjectFile } {
  const library = loadProjectLibrary();
  const activeId = loadActiveProjectId();
  if (library.length > 0) {
    return { library, active: library.find((p) => p.id === activeId) ?? library[0] };
  }
  const fresh = createBlankProject();
  return { library: [fresh], active: fresh };
}

async function readNdjsonStream(
  response: Response,
  onEvent: (event: Record<string, unknown>) => void
): Promise<void> {
  if (!response.body) {
    throw new Error('Streaming response body unavailable.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        onEvent(JSON.parse(trimmed) as Record<string, unknown>);
      } catch {
        // Ignore partial chunk safely
      }
    }
  }
  if (buffer.trim()) {
    try {
      onEvent(JSON.parse(buffer.trim()) as Record<string, unknown>);
    } catch {
      // Ignore trailing fragment
    }
  }
}

export default function App() {
  const [initial] = useState(createInitialState);
  const [project, setProject] = useState<ProjectFile>(initial.active);
  const [library, setLibrary] = useState<ProjectFile[]>(initial.library);

  const [activeWindow, setActiveWindow] = useState<ActiveWindow>('project');
  const [projectChatOpen, setProjectChatOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('map');
  const [mapSubView, setMapSubView] = useState<MapSubView>('web');
  const [proveSubView, setProveSubView] = useState<ProveSubView>('sources');
  const [approvalOpen, setApprovalOpen] = useState(false);

  const [attachments, setAttachments] = useState<ProjectAttachment[]>([]);
  const [selectedAttachmentId, setSelectedAttachmentId] = useState<string | null>(null);

  const [composerText, setComposerText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResearching, setIsResearching] = useState(false);
  const [isProving, setIsProving] = useState(false);
  const [isRunningTeam, setIsRunningTeam] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const attachmentsRef = useRef<ProjectAttachment[]>([]);
  attachmentsRef.current = attachments;

  useEffect(() => {
    let cancelled = false;
    void loadPersistedAttachments().then((restored) => {
      if (cancelled || restored.length === 0) return;
      setAttachments((prev) => {
        const existingIds = new Set(prev.map((a) => a.id));
        const merged = [...prev, ...restored.filter((a) => !existingIds.has(a.id))];
        return merged;
      });
      setSelectedAttachmentId((curr) => curr ?? restored[0].id);
      const restoredDocIds = restored
        .map((a) => a.docId)
        .filter((id): id is string => Boolean(id));
      if (restoredDocIds.length > 0 && project.id) {
        void fetch('/api/files/claim-legacy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: project.id, docIds: restoredDocIds }),
        }).catch(() => {
          // Non-fatal offline/no-server fallback
        });
      }
    });
    return () => {
      cancelled = true;
      attachmentsRef.current.forEach((a) => {
        if (a.objectUrl) URL.revokeObjectURL(a.objectUrl);
      });
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    const nextLibrary = upsertProjectInLibrary(project);
    setLibrary(nextLibrary);
  }, [project]);

  const mutateProject = useCallback((updater: (prev: ProjectFile) => ProjectFile) => {
    setProject((prev) => ({
      ...updater(prev),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const handleViewportChange = useCallback(
    (viewport: MapViewport) => {
      mutateProject((prev) => ({ ...prev, map: { ...prev.map, viewport } }));
    },
    [mutateProject]
  );

  const handleMoveNode = useCallback(
    (nodeId: string, x: number, y: number) => {
      mutateProject((prev) => ({
        ...prev,
        map: {
          ...prev.map,
          nodes: prev.map.nodes.map((n) => (n.id === nodeId ? { ...n, x, y } : n)),
        },
      }));
    },
    [mutateProject]
  );

  const handleApplyLayout = useCallback(
    (layout: WebLayoutMode, positions: Record<string, { x: number; y: number }>) => {
      mutateProject((prev) => ({
        ...prev,
        map: {
          ...prev.map,
          viewport: { ...prev.map.viewport, layout },
          nodes: prev.map.nodes.map((n) =>
            positions[n.id] ? { ...n, x: positions[n.id].x, y: positions[n.id].y } : n
          ),
        },
      }));
    },
    [mutateProject]
  );

  const handleUpdateNode = useCallback(
    (nodeId: string, patch: Partial<MapNode>) => {
      if (nodeId === HUB_NODE_ID || nodeId === DESIGNOS_NODE_ID) return;
      mutateProject((prev) => ({
        ...prev,
        approval: { ...prev.approval, phase1Approved: false },
        map: {
          ...prev.map,
          nodes: prev.map.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
        },
      }));
    },
    [mutateProject]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      if (nodeId === HUB_NODE_ID || nodeId === DESIGNOS_NODE_ID) return;
      mutateProject((prev) => ({
        ...prev,
        approval: { ...prev.approval, phase1Approved: false },
        deletedNodeIds: prev.deletedNodeIds.includes(nodeId)
          ? prev.deletedNodeIds
          : [...prev.deletedNodeIds, nodeId],
        map: {
          ...prev.map,
          nodes: prev.map.nodes.filter((n) => n.id !== nodeId),
          edges: prev.map.edges.filter((e) => e.sourceId !== nodeId && e.targetId !== nodeId),
        },
      }));
    },
    [mutateProject]
  );

  const handleAddNode = useCallback(
    (type: NodeCategory) => {
      const meta = NODE_CATEGORY_META[type];
      const newId = `${type}_${Date.now().toString(36)}`;
      mutateProject((prev) => {
        const count = prev.map.nodes.length;
        const angle = (count * 2.4) % (Math.PI * 2);
        const newNode: MapNode = {
          id: newId,
          type,
          title: meta.defaultTitle,
          summary: '',
          value: type === 'target' ? '' : undefined,
          unit: type === 'target' ? '' : undefined,
          basis: type === 'unknown' ? 'unknown' : 'user_provided',
          phaseTag: 'phase1',
          x: Math.round(Math.cos(angle) * 230),
          y: Math.round(Math.sin(angle) * 230),
          editedByUser: true,
        };
        return {
          ...prev,
          approval: { ...prev.approval, phase1Approved: false },
          map: {
            ...prev.map,
            nodes: [...prev.map.nodes, newNode],
            edges: [
              ...prev.map.edges,
              { id: `edge_${HUB_NODE_ID}_${newId}`, sourceId: HUB_NODE_ID, targetId: newId },
            ],
          },
        };
      });
    },
    [mutateProject]
  );

  const handleToggleLane = useCallback(
    (laneId: LaneId) => {
      mutateProject((prev) => ({
        ...prev,
        approval: { ...prev.approval, phase1Approved: false },
        lanes: prev.lanes.map((l) => (l.id === laneId ? { ...l, active: !l.active } : l)),
      }));
    },
    [mutateProject]
  );

  const handleToggleSaveSource = useCallback(
    (sourceId: string) => {
      mutateProject((prev) => ({
        ...prev,
        sources: prev.sources.map((s) => (s.id === sourceId ? { ...s, saved: !s.saved } : s)),
      }));
    },
    [mutateProject]
  );

  const handleToggleCompareSource = useCallback(
    (sourceId: string) => {
      mutateProject((prev) => {
        const exists = prev.compareIds.includes(sourceId);
        const nextIds = exists
          ? prev.compareIds.filter((id) => id !== sourceId)
          : prev.compareIds.length < 4
            ? [...prev.compareIds, sourceId]
            : prev.compareIds;
        return { ...prev, compareIds: nextIds };
      });
    },
    [mutateProject]
  );

  const handleSendMessage = useCallback(
    async (overrideText?: string, isRetry = false, modeOverride?: ActiveWindow) => {
      const text = (overrideText ?? composerText).trim();
      if (!text || isLoading || isResearching || isProving || isRunningTeam) return;

      const effectiveMode: ActiveWindow = modeOverride ?? activeWindow;
      const docIds = attachments
        .map((a) => a.docId)
        .filter((id): id is string => Boolean(id))
        .slice(0, 6);

      const userMessage: ChatMessage = {
        id: `msg_u_${Date.now().toString(36)}`,
        role: 'user',
        speaker: 'You',
        text,
        createdAt: new Date().toISOString(),
      };

      const snapshotBeforeTurn = project;
      const historyForApi = (
        isRetry ? snapshotBeforeTurn.messages : [...snapshotBeforeTurn.messages, userMessage]
      ).map((m) => ({ role: m.role, text: m.text }));

      setErrorMessage(null);
      setLastFailedPrompt(null);
      if (!overrideText && !isRetry) setComposerText('');
      setIsLoading(true);
      setLiveStatus(
        effectiveMode === 'chat'
          ? 'Lead: replying...'
          : 'Lead: analyzing physics, function, lanes & targets...'
      );

      if (!isRetry) {
        mutateProject((prev) => ({
          ...prev,
          brief: { ...prev.brief, rawIdea: prev.brief.rawIdea || text },
          messages: [...prev.messages, userMessage],
        }));
      }

      try {
        const attachmentContext = buildAttachmentPromptContext(attachments);
        const cadMetadata = extractCadMetadataSummaries(attachments);
        const response = await fetch('/api/understand', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: snapshotBeforeTurn.id,
            mode: effectiveMode,
            docIds,
            cadMetadata,
            message: attachmentContext ? `${text}\n\n${attachmentContext}` : text,
            history: historyForApi,
            projectSnapshot: {
              title: snapshotBeforeTurn.title,
              brief: snapshotBeforeTurn.brief,
              lanes: snapshotBeforeTurn.lanes.map((l) => ({
                id: l.id,
                active: l.active,
                reason: l.reason,
              })),
              deletedNodeIds: snapshotBeforeTurn.deletedNodeIds,
              nodes: snapshotBeforeTurn.map.nodes
                .filter((n) => n.type !== 'center' && n.type !== 'designos')
                .map((n) => ({
                  id: n.id,
                  type: n.type,
                  title: n.title,
                  summary: n.summary,
                  value: n.value,
                  unit: n.unit,
                  basis: n.basis,
                  laneId: n.laneId,
                  editedByUser: n.editedByUser,
                })),
              edges: snapshotBeforeTurn.map.edges.map((e) => ({
                sourceId: e.sourceId,
                targetId: e.targetId,
                label: e.label,
              })),
            },
          }),
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.error || `Request failed (${response.status}).`);
        }

        const payload = data as UnderstandResponsePayload;

        setProject((prev) => {
          const { updated, mapChangeSummary, protectedNotes } = applyUnderstandPatch(prev, payload);
          const layout = updated.map.viewport.layout ?? 'circular';
          const positions = computeLayoutPositions(updated.map.nodes, layout);
          const positionedNodes = updated.map.nodes.map((n) =>
            positions[n.id] ? { ...n, x: positions[n.id].x, y: positions[n.id].y } : n
          );

          const assistantMessage: ChatMessage = {
            id: `msg_a_${Date.now().toString(36)}`,
            role: 'assistant',
            speaker: 'Lead',
            text: payload.reply,
            createdAt: new Date().toISOString(),
            teachingNote: payload.teachingNote || undefined,
            questions: effectiveMode === 'chat' ? [] : payload.questions?.slice(0, 3),
            simplestAlternative: payload.simplestAlternative,
            disproveChecks: payload.disproveChecks,
            mapChangeSummary,
            protectedNotes,
          };

          return {
            ...updated,
            map: { ...updated.map, nodes: positionedNodes },
            messages: [...updated.messages, assistantMessage],
          };
        });
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Failed to reach Lead Engineer.'
        );
        setLastFailedPrompt(text);
      } finally {
        setIsLoading(false);
        setLiveStatus(null);
      }
    },
    [
      activeWindow,
      attachments,
      composerText,
      isLoading,
      isProving,
      isResearching,
      isRunningTeam,
      mutateProject,
      project,
    ]
  );

  const handleRunResearch = useCallback(async () => {
    if (isLoading || isResearching || isProving || isRunningTeam) return;
    setErrorMessage(null);
    setIsResearching(true);
    setLiveStatus('Researcher: planning search queries...');

    try {
      const docIds = attachments
        .map((a) => a.docId)
        .filter((id): id is string => Boolean(id))
        .slice(0, 6);
      const cadMetadata = extractCadMetadataSummaries(attachments);
      const response = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          docIds,
          cadMetadata,
          brief: project.brief,
          lanes: project.lanes.filter((l) => l.active),
          targets: project.map.nodes
            .filter((n) => n.type === 'target')
            .map((t) => ({ title: t.title, value: t.value, unit: t.unit, basis: t.basis })),
          unknowns: project.map.nodes
            .filter((n) => n.type === 'unknown')
            .map((u) => u.title),
        }),
      });

      if (!response.ok) {
        throw new Error(`Research request failed (${response.status}).`);
      }

      await readNdjsonStream(response, (event) => {
        if (event.type === 'progress') {
          setLiveStatus(`${String(event.role ?? 'Researcher')}: ${String(event.step ?? '')}`);
          mutateProject((prev) => ({
            ...prev,
            lastRun: {
              callsUsed: Number(event.callsUsed ?? prev.lastRun.callsUsed),
              callCap: Number(event.callCap ?? prev.lastRun.callCap),
              lastStep: String(event.step ?? ''),
            },
          }));
        } else if (event.type === 'error') {
          throw new Error(String(event.error ?? 'Research failed.'));
        } else if (event.type === 'done') {
          const sources = (event.sources ?? []) as ResearchSource[];
          const failedProviders = (event.failedProviders ?? []) as FailedProviderInfo[];
          const summary = String(event.summary ?? '');

          setProject((prev) => {
            const merged = mergeSourcesIntoProject(prev, sources);
            const layout = merged.map.viewport.layout ?? 'circular';
            const positions = computeLayoutPositions(merged.map.nodes, layout);
            const msg: ChatMessage = {
              id: `msg_r_${Date.now().toString(36)}`,
              role: 'assistant',
              speaker: 'Researcher',
              text:
                sources.length > 0
                  ? `Added ${sources.length} verified sources (papers, reports, web resources, and patent search links) to your web. ${summary}`
                  : 'No matching sources were returned.',
              createdAt: new Date().toISOString(),
            };
            return {
              ...merged,
              failedProviders,
              lastRun: {
                callsUsed: Number(event.callsUsed ?? prev.lastRun.callsUsed),
                callCap: Number(event.callCap ?? prev.lastRun.callCap),
                lastStep: `Found ${sources.length} sources`,
              },
              map: {
                ...merged.map,
                nodes: merged.map.nodes.map((n) =>
                  positions[n.id] ? { ...n, x: positions[n.id].x, y: positions[n.id].y } : n
                ),
              },
              messages: [...merged.messages, msg],
            };
          });
          showToast(`Added ${sources.length} verified sources to the web.`);
          setActiveWindow('project');
          setActiveTab('prove');
          setProveSubView('sources');
        }
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Research failed.');
    } finally {
      setIsResearching(false);
      setLiveStatus(null);
    }
  }, [attachments, isLoading, isProving, isResearching, isRunningTeam, mutateProject, project, showToast]);

  const handleRunTeamReview = useCallback(async () => {
    if (isLoading || isResearching || isProving || isRunningTeam) return;
    setErrorMessage(null);
    setIsRunningTeam(true);
    setLiveStatus('Starting active lane specialists, Reviewer & Documenter...');

    try {
      const docIds = attachments
        .map((a) => a.docId)
        .filter((id): id is string => Boolean(id))
        .slice(0, 6);
      const cadMetadata = extractCadMetadataSummaries(attachments);
      const response = await fetch('/api/team-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          docIds,
          cadMetadata,
          project: {
            id: project.id,
            title: project.title,
            brief: project.brief,
            lanes: project.lanes,
            nodes: project.map.nodes,
            sources: project.sources,
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`Team run failed (${response.status}).`);
      }

      await readNdjsonStream(response, (event) => {
        if (event.type === 'progress') {
          setLiveStatus(`${String(event.role ?? 'Team')}: ${String(event.step ?? '')}`);
          mutateProject((prev) => ({
            ...prev,
            lastRun: {
              callsUsed: Number(event.callsUsed ?? prev.lastRun.callsUsed),
              callCap: Number(event.callCap ?? prev.lastRun.callCap),
              lastStep: String(event.step ?? ''),
            },
          }));
        } else if (event.type === 'error') {
          throw new Error(String(event.error ?? 'Team run failed.'));
        } else if (event.type === 'done') {
          const specialistNotes = (event.specialistNotes ?? []) as SpecialistNote[];
          const review = (event.review ?? null) as ReviewReport | null;
          const phase1Brief = (event.phase1Brief ?? null) as DocumenterBrief | null;

          setProject((prev) => {
            const msg: ChatMessage = {
              id: `msg_t_${Date.now().toString(36)}`,
              role: 'assistant',
              speaker: 'Reviewer & Documenter',
              text: review
                ? `Review verdict: ${review.verdict}${review.issues.length > 0 ? ` (${review.issues.length} open item${review.issues.length === 1 ? '' : 's'})` : ''}. ${review.summary} Open 3. Report to read the full brief and active lane notes.`
                : 'Completed Phase 1 team run. Open 3. Report to inspect.',
              createdAt: new Date().toISOString(),
            };
            return {
              ...prev,
              specialistNotes,
              review,
              phase1Brief,
              lastRun: {
                callsUsed: Number(event.callsUsed ?? prev.lastRun.callsUsed),
                callCap: Number(event.callCap ?? prev.lastRun.callCap),
                lastStep: review ? `Review: ${review.verdict}` : 'Brief ready',
              },
              messages: [...prev.messages, msg],
            };
          });
          setActiveWindow('project');
          setActiveTab('report');
          showToast('Report and audit are ready.');
        }
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Team run failed.');
    } finally {
      setIsRunningTeam(false);
      setLiveStatus(null);
    }
  }, [attachments, isLoading, isResearching, isProving, isRunningTeam, mutateProject, project, showToast]);

  const handleUpdatePhase2Calcs = useCallback(
    (nextCalcs: Phase2Calculation[]) => {
      setProject((prev) => {
        const nextPhase2 = {
          ...prev.phase2,
          calculations: nextCalcs,
          lastEvaluatedAt: new Date().toISOString(),
        };
        const synced = mergePhase2IntoProject(prev, nextPhase2);
        const layout = synced.map.viewport.layout ?? 'circular';
        const positions = computeLayoutPositions(synced.map.nodes, layout);
        return {
          ...synced,
          map: {
            ...synced.map,
            nodes: synced.map.nodes.map((n) =>
              positions[n.id] ? { ...n, x: positions[n.id].x, y: positions[n.id].y } : n
            ),
          },
        };
      });
    },
    []
  );

  const handleStudentDecision = useCallback(
    (action: 'pivot' | 'revise' | 'stop') => {
      mutateProject((prev) => {
        if (action === 'pivot') {
          return {
            ...prev,
            phase2: {
              ...prev.phase2,
              failCount: 0,
              needsStudentDecision: false,
              studentDecisionNote: 'Student chose to pivot the concept (fail counter reset).',
            },
          };
        }
        if (action === 'revise') {
          return {
            ...prev,
            phase2: {
              ...prev.phase2,
              failCount: Math.min(prev.phase2.failCount, 2),
              needsStudentDecision: false,
              studentDecisionNote: 'Student chose to supply missing data / revise inputs.',
            },
          };
        }
        return {
          ...prev,
          phase2: {
            ...prev.phase2,
            needsStudentDecision: false,
            studentDecisionNote: 'Student accepted STOP verdict.',
          },
        };
      });
      if (action === 'pivot') {
        showToast('Concept pivot ready — describe the new concept in chat or re-run Prove.');
        setActiveWindow('chat');
      } else if (action === 'revise') {
        showToast('Edit unknown inputs below, then click Re-evaluate verdict.');
      } else {
        showToast('STOP verdict accepted.');
      }
    },
    [mutateProject, showToast]
  );

  const handleRunPhase2Prove = useCallback(
    async (opts?: { reuseExistingOnly?: boolean; forceRun?: boolean }) => {
      if (isLoading || isResearching || isProving || isRunningTeam) return;
      setErrorMessage(null);
      setIsProving(true);
      setLiveStatus('Phase 2: preparing feasibility equations...');
      setActiveWindow('project');
      setActiveTab('prove');
      setProveSubView('math');

      try {
        const docIds = attachments
          .map((a) => a.docId)
          .filter((id): id is string => Boolean(id))
          .slice(0, 6);
        const cadMetadata = extractCadMetadataSummaries(attachments);
        const response = await fetch('/api/phase2/prove', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: project.id,
            docIds,
            cadMetadata,
            failCount: project.phase2.failCount,
            forceRun: Boolean(opts?.forceRun),
            reuseExistingOnly: Boolean(opts?.reuseExistingOnly),
            existingCalculations: project.phase2.calculations,
            project: {
              id: project.id,
              title: project.title,
              brief: project.brief,
              lanes: project.lanes,
              nodes: project.map.nodes,
              sources: project.sources,
            },
          }),
        });

        if (!response.ok) {
          throw new Error(`Phase 2 prove failed (${response.status}).`);
        }

        await readNdjsonStream(response, (event) => {
          if (event.type === 'progress') {
            setLiveStatus(`${String(event.role ?? 'Phase 2')}: ${String(event.step ?? '')}`);
            mutateProject((prev) => ({
              ...prev,
              lastRun: {
                callsUsed: Number(event.callsUsed ?? prev.lastRun.callsUsed),
                callCap: Number(event.callCap ?? prev.lastRun.callCap),
                lastStep: String(event.step ?? ''),
              },
            }));
          } else if (event.type === 'decision_required') {
            mutateProject((prev) => ({
              ...prev,
              phase2: { ...prev.phase2, needsStudentDecision: true },
            }));
            showToast('3 failed attempts reached — student decision required.');
          } else if (event.type === 'error') {
            throw new Error(String(event.error ?? 'Phase 2 prove failed.'));
          } else if (event.type === 'done') {
            const calculations = (event.calculations ?? []) as Phase2Calculation[];
            const verdict = (event.verdict ?? null) as Phase2VerdictReport | null;
            const review = (event.review ?? null) as ReviewReport | null;
            const failCount = Number(event.failCount ?? 0);
            const needsStudentDecision = Boolean(event.needsStudentDecision);

            setProject((prev) => {
              const failedTitles = calculations
                .filter((c) => c.checkStatus === 'fail' || c.status === 'blocked' || c.status === 'error')
                .map((c) => c.title);

              const nextHistory = verdict
                ? [
                    {
                      attemptNumber: prev.phase2.history.length + 1,
                      verdict: verdict.verdict,
                      summary: verdict.summary,
                      failedCalcTitles: failedTitles,
                      timestamp: verdict.decidedAt,
                    },
                    ...prev.phase2.history,
                  ].slice(0, 12)
                : prev.phase2.history;

              const synced = mergePhase2IntoProject(prev, {
                ...prev.phase2,
                calculations,
                verdict,
                review,
                failCount,
                needsStudentDecision,
                history: nextHistory,
                lastEvaluatedAt: new Date().toISOString(),
              });

              const layout = synced.map.viewport.layout ?? 'circular';
              const positions = computeLayoutPositions(synced.map.nodes, layout);

              const msg: ChatMessage = {
                id: `msg_p2_${Date.now().toString(36)}`,
                role: 'assistant',
                speaker: 'Lead & Math Engine',
                text: verdict
                  ? `Phase 2 verdict: ${verdict.verdict} (fails ${failCount}/3). ${verdict.summary}${verdict.conceptChangeGuidance && verdict.verdict !== 'GO' ? ` Concept change: ${verdict.conceptChangeGuidance}` : ''}`
                  : `Evaluated ${calculations.length} equations in mathjs.`,
                createdAt: new Date().toISOString(),
              };

              return {
                ...synced,
                lastRun: {
                  callsUsed: Number(event.callsUsed ?? prev.lastRun.callsUsed),
                  callCap: Number(event.callCap ?? prev.lastRun.callCap),
                  lastStep: verdict ? `Phase 2: ${verdict.verdict}` : 'Phase 2 evaluated',
                },
                map: {
                  ...synced.map,
                  nodes: synced.map.nodes.map((n) =>
                    positions[n.id] ? { ...n, x: positions[n.id].x, y: positions[n.id].y } : n
                  ),
                },
                messages: [...synced.messages, msg],
              };
            });

            if (verdict) {
              showToast(`Phase 2 verdict: ${verdict.verdict}`);
            }
          }
        });
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Phase 2 prove failed.');
      } finally {
        setIsProving(false);
        setLiveStatus(null);
      }
    },
    [attachments, isLoading, isProving, isResearching, isRunningTeam, mutateProject, project, showToast]
  );

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const result = parseImportedProjectJson(await file.text());
        if (result.error || !result.project) {
          setImportError(result.error || 'Could not import JSON.');
          showToast(result.error || 'Could not import JSON.');
          return;
        }
        setImportError(null);
        setProject(result.project);
        setActiveTab('map');
        setMapSubView('web');
        showToast(`Loaded "${result.project.title}".`);
      } catch {
        setImportError('Failed to read JSON file.');
        showToast('Failed to read JSON file.');
      }
    },
    [showToast]
  );

  const handleIngestFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList);
      if (incoming.length === 0) return;

      const added: ProjectAttachment[] = [];
      let skippedTooLarge = 0;

      for (const file of incoming) {
        if (file.size > 35 * 1024 * 1024) {
          skippedTooLarge++;
          continue;
        }
        try {
          const parsed = await readUploadedFile(file, project.id);
          added.push(parsed);
          void savePersistedAttachment(parsed, file);
        } catch (err) {
          setErrorMessage(
            err instanceof Error ? `Could not read ${file.name}: ${err.message}` : `Failed to read ${file.name}.`
          );
        }
      }

      if (added.length > 0) {
        setAttachments((prev) => [...added, ...prev]);
        setSelectedAttachmentId(added[0].id);
        setActiveWindow('project');
        setActiveTab('files');
        showToast(
          added.length === 1
            ? added[0].docId
              ? `Loaded "${added[0].name}" (indexed as Markdown for chat).`
              : `Loaded "${added[0].name}".`
            : `Loaded ${added.length} files.`
        );
      }
      if (skippedTooLarge > 0) {
        showToast(`Skipped ${skippedTooLarge} file(s) over 35 MB.`);
      }
    },
    [project.id, showToast]
  );

  const handleUploadInputChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (files && files.length > 0) {
        await handleIngestFiles(files);
      }
      e.target.value = '';
    },
    [handleIngestFiles]
  );

  const handleRemoveAttachment = useCallback((id: string) => {
    void deletePersistedAttachment(id);
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target?.objectUrl) URL.revokeObjectURL(target.objectUrl);
      const next = prev.filter((a) => a.id !== id);
      setSelectedAttachmentId((curr) => (curr === id ? (next[0]?.id ?? null) : curr));
      return next;
    });
  }, []);

  const handleLoadProjectFromText = useCallback(
    (rawJson: string) => {
      const result = parseImportedProjectJson(rawJson);
      if (result.error || !result.project) {
        showToast(result.error || 'Could not load project JSON.');
        return;
      }
      setProject(result.project);
      setActiveWindow('project');
      setActiveTab('map');
      setMapSubView('web');
      showToast(`Loaded "${result.project.title}".`);
    },
    [showToast]
  );

  const hasIdea = Boolean(
    project.brief.rawIdea.trim() || project.brief.problem.trim() || project.messages.length > 0
  );
  const hasSources = project.sources.length > 0;
  const hasVerdict = Boolean(project.phase2.verdict);
  const hasReport = Boolean(project.phase1Brief && project.review);

  // Single guided next step inside the Project window bar
  const nextStep: { label: string | null; hint?: string; action: () => void } = !hasIdea
    ? { label: null, action: () => {} }
    : !hasSources
      ? {
          label: 'Find sources',
          hint: 'OpenAlex, Crossref, NASA NTRS, arXiv & USPTO',
          action: () => void handleRunResearch(),
        }
      : !hasVerdict
        ? {
            label: 'Prove math',
            hint: `${project.sources.length} sources ready — run unit-checked equations`,
            action: () => void handleRunPhase2Prove(),
          }
        : !hasReport
          ? {
              label: 'Build report',
              hint: `Verdict: ${project.phase2.verdict?.verdict} — run Reviewer & Documenter`,
              action: () => void handleRunTeamReview(),
            }
          : {
              label: null,
              action: () => {},
            };

  const anyBusy = isLoading || isResearching || isProving || isRunningTeam;

  const stepDone = (id: WorkspaceTab) =>
    (id === 'map' && hasIdea) ||
    (id === 'prove' && hasVerdict) ||
    (id === 'report' && hasReport) ||
    (id === 'files' && attachments.length > 0);

  return (
    <div className="h-screen w-full flex flex-col bg-canvas text-ink overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleFileChange}
      />
      <input
        ref={uploadInputRef}
        type="file"
        multiple
        accept={ACCEPTED_UPLOAD_EXTENSIONS}
        className="hidden"
        onChange={handleUploadInputChange}
      />

      {/* Clean single header: ProjectMenu + [Project | Chat] active-window toggle — Upload & Approve */}
      <header className="h-14 px-4 sm:px-5 bg-sheet border-b border-rule flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              setActiveWindow('project');
              setActiveTab('map');
              setMapSubView('web');
            }}
            className="hidden md:inline text-sm font-semibold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            Mechanical Playground
          </button>

          <ProjectMenu
            project={project}
            library={library}
            importError={importError}
            onClearImportError={() => setImportError(null)}
            onRenameProject={(title) => mutateProject((prev) => ({ ...prev, title }))}
            onExportJson={() => {
              exportProjectAsJson(project);
              showToast('Exported project JSON.');
            }}
            onTriggerImport={() => fileInputRef.current?.click()}
            onNewProject={() => {
              setProject(createBlankProject());
              setComposerText('');
              setErrorMessage(null);
              setActiveWindow('project');
              setActiveTab('map');
              setMapSubView('web');
              showToast('Started new project.');
            }}
            onLoadProject={(id) => {
              const match = library.find((p) => p.id === id);
              if (match) {
                setProject(match);
                setActiveWindow('project');
                setActiveTab('map');
                setMapSubView('web');
                showToast(`Loaded "${match.title}".`);
              }
            }}
            onDeleteProject={(id) => {
              const next = deleteProjectFromLibrary(id);
              setLibrary(next);
              if (project.id === id) {
                setProject(next[0] ?? createBlankProject());
              }
            }}
          />

          {/* Explicit 2-window active toggle button right next to Project */}
          <div
            role="group"
            aria-label="Active window"
            className="inline-flex items-center p-0.5 rounded-lg bg-canvas border border-rule shrink-0"
          >
            <button
              type="button"
              aria-pressed={activeWindow === 'project'}
              onClick={() => setActiveWindow('project')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                activeWindow === 'project'
                  ? 'bg-sheet text-blueprint border border-blueprint/40 font-semibold'
                  : 'text-ink-secondary hover:text-ink border border-transparent'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5 shrink-0" />
              <span>Project</span>
            </button>
            <button
              type="button"
              aria-pressed={activeWindow === 'chat'}
              onClick={() => setActiveWindow('chat')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                activeWindow === 'chat'
                  ? 'bg-sheet text-blueprint border border-blueprint/40 font-semibold'
                  : 'text-ink-secondary hover:text-ink border border-transparent'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>Chat</span>
              {project.messages.length > 0 && (
                <span className="font-mono text-[10px] text-ink-muted">
                  {project.messages.length}
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            title="Upload CAD (.stl, .obj, .ply, .glb, .gltf, .step, .iges, .dxf), PDF, CSV, images, TXT, or JSON"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rule bg-sheet hover:border-blueprint hover:text-blueprint text-xs font-medium text-ink transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Upload</span>
            {attachments.length > 0 && (
              <span className="font-mono text-[10.5px] text-blueprint">{attachments.length}</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setApprovalOpen(true)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              project.approval.phase1Approved
                ? 'bg-forest-tint text-forest-ink border border-forest-ink/30'
                : 'bg-blueprint text-white hover:bg-blueprint-hover'
            }`}
          >
            {project.approval.phase1Approved ? 'Approved' : 'Approve'}
          </button>
        </div>
      </header>

      {/* Main single active window (toggle between full Project window and full Chat window) */}
      <main className="flex-1 flex min-h-0 overflow-hidden">
        {activeWindow === 'project' ? (
          <section
            aria-label="Project window"
            className="flex-1 flex flex-col min-w-0 min-h-0 bg-sheet"
          >
            {/* Project Window internal sub-bar */}
            <div className="h-11 px-4 sm:px-5 bg-sheet border-b border-rule flex items-center justify-between gap-4 shrink-0 overflow-x-auto">
              <nav aria-label="Project sections" className="flex items-center gap-4 shrink-0">
                {NAV_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`py-1 text-xs whitespace-nowrap shrink-0 border-b transition-colors inline-flex items-center gap-1 ${
                      activeTab === tab.id
                        ? 'font-semibold text-ink border-blueprint'
                        : 'font-medium text-ink-secondary hover:text-ink border-transparent'
                    }`}
                  >
                    {tab.step !== undefined && (
                      <span
                        className={`font-mono text-[10.5px] ${
                          stepDone(tab.id) ? 'text-forest-ink font-semibold' : 'text-ink-muted'
                        }`}
                      >
                        {tab.step}.
                      </span>
                    )}
                    <span>{tab.label}</span>
                    {tab.id === 'files' && attachments.length > 0 && (
                      <span className="font-mono text-[10.5px] text-blueprint">
                        ({attachments.length})
                      </span>
                    )}
                  </button>
                ))}
              </nav>

              <div className="flex items-center gap-2 shrink-0">
                {nextStep.label && (
                  <button
                    type="button"
                    disabled={anyBusy}
                    onClick={nextStep.action}
                    title={nextStep.hint}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blueprint/40 bg-blueprint-tint/60 hover:bg-blueprint-tint text-xs font-medium text-blueprint disabled:opacity-40 whitespace-nowrap transition-colors"
                  >
                    <span>{nextStep.label}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
                {!projectChatOpen && (
                  <button
                    type="button"
                    onClick={() => setProjectChatOpen(true)}
                    title="Show project chat panel"
                    aria-label="Show project chat panel"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rule bg-sheet hover:border-blueprint hover:text-blueprint text-xs font-medium text-ink-secondary whitespace-nowrap transition-colors"
                  >
                    <PanelRightOpen className="w-3.5 h-3.5" />
                    <span>Chat</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
              <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
                {activeTab === 'map' && (
                  <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                    <div className="h-10 px-4 sm:px-5 bg-canvas/30 border-b border-rule flex items-center justify-between gap-4 shrink-0">
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-md bg-canvas border border-rule text-xs">
                        <button
                          type="button"
                          onClick={() => setMapSubView('web')}
                          className={`px-3 py-0.5 rounded transition-colors whitespace-nowrap ${
                            mapSubView === 'web'
                              ? 'bg-sheet text-ink font-semibold border border-rule'
                              : 'text-ink-secondary hover:text-ink border border-transparent'
                          }`}
                        >
                          Web
                        </button>
                        <button
                          type="button"
                          onClick={() => setMapSubView('table')}
                          className={`px-3 py-0.5 rounded transition-colors whitespace-nowrap ${
                            mapSubView === 'table'
                              ? 'bg-sheet text-ink font-semibold border border-rule'
                              : 'text-ink-secondary hover:text-ink border border-transparent'
                          }`}
                        >
                          Table
                        </button>
                      </div>
                      <span className="text-[11px] text-ink-muted truncate hidden sm:inline">
                        {mapSubView === 'web'
                          ? 'Hover any dot to inspect & open its source'
                          : 'Quickly edit targets, units & basis — synced live with Web'}
                      </span>
                    </div>

                    {mapSubView === 'web' ? (
                      <ProjectWebCanvas
                        projectTitle={project.title}
                        nodes={project.map.nodes}
                        edges={project.map.edges}
                        sources={project.sources}
                        lanes={project.lanes}
                        viewport={project.map.viewport}
                        onViewportChange={handleViewportChange}
                        onMoveNode={handleMoveNode}
                        onApplyLayout={handleApplyLayout}
                        onUpdateNode={handleUpdateNode}
                        onDeleteNode={handleDeleteNode}
                        onAddNode={handleAddNode}
                        onToggleSaveSource={handleToggleSaveSource}
                        onToggleCompareSource={handleToggleCompareSource}
                        compareIds={project.compareIds}
                        onStarterPrompt={(text) => {
                          setComposerText(text);
                          setProjectChatOpen(true);
                        }}
                      />
                    ) : (
                      <RequirementsTableView
                        nodes={project.map.nodes.filter((n) => n.type !== 'center' && n.type !== 'designos')}
                        lanes={project.lanes}
                        onUpdateNode={handleUpdateNode}
                        onDeleteNode={handleDeleteNode}
                        onAddNode={handleAddNode}
                        onJumpToMap={() => setMapSubView('web')}
                      />
                    )}
                  </div>
                )}

                {activeTab === 'prove' && (
                  <ProveFlowView
                    subView={proveSubView}
                    onSubViewChange={setProveSubView}
                    sources={project.sources}
                    failedProviders={project.failedProviders}
                    compareIds={project.compareIds}
                    onToggleSaveSource={handleToggleSaveSource}
                    onToggleCompareSource={handleToggleCompareSource}
                    onRunResearch={handleRunResearch}
                    isResearching={isResearching}
                    phase2={project.phase2}
                    hasIdea={hasIdea}
                    isProving={isProving}
                    onRunProve={handleRunPhase2Prove}
                    onUpdateCalculations={handleUpdatePhase2Calcs}
                    onStudentDecision={handleStudentDecision}
                    onOpenWeb={() => {
                      setActiveTab('map');
                      setMapSubView('web');
                    }}
                  />
                )}

                {activeTab === 'report' && (
                  <ReportView
                    project={project}
                    onRunTeamReview={handleRunTeamReview}
                    isRunningTeam={isRunningTeam}
                    onToggleLane={handleToggleLane}
                    onOpenProveMath={() => {
                      setActiveTab('prove');
                      setProveSubView('math');
                    }}
                  />
                )}

                {activeTab === 'files' && (
                  <FilesLibraryView
                    attachments={attachments}
                    selectedId={selectedAttachmentId}
                    onSelect={setSelectedAttachmentId}
                    onTriggerUpload={() => uploadInputRef.current?.click()}
                    onFilesDropped={(files) => void handleIngestFiles(files)}
                    onDelete={handleRemoveAttachment}
                    onAskAboutFile={(attachment) => {
                      setComposerText(
                        `Please review the uploaded file "${attachment.name}" (${attachment.summary}) and suggest what matters for this project.`
                      );
                      setProjectChatOpen(true);
                    }}
                    onLoadProjectJson={handleLoadProjectFromText}
                  />
                )}
              </div>

              {projectChatOpen && (
                <ChatPanel
                  mode="project"
                  onCollapse={() => setProjectChatOpen(false)}
                  messages={project.messages}
                  attachments={attachments}
                  onTriggerUpload={() => uploadInputRef.current?.click()}
                  onOpenAttachment={(id) => {
                    setSelectedAttachmentId(id);
                    setActiveTab('files');
                  }}
                  onRemoveAttachment={handleRemoveAttachment}
                  composerText={composerText}
                  onComposerChange={setComposerText}
                  onSend={(overrideText) => void handleSendMessage(overrideText, false, 'project')}
                  onRetryLast={() => {
                    if (lastFailedPrompt) void handleSendMessage(lastFailedPrompt, true, 'project');
                  }}
                  isLoading={isLoading}
                  isResearching={isResearching}
                  isProving={isProving}
                  isRunningTeam={isRunningTeam}
                  liveStatus={liveStatus}
                  callsUsed={project.lastRun.callsUsed}
                  callCap={project.lastRun.callCap}
                  errorMessage={errorMessage}
                  lastFailedPrompt={lastFailedPrompt}
                  phase1Approved={project.approval.phase1Approved}
                  onOpenReport={() => setActiveTab('report')}
                />
              )}
            </div>
          </section>
        ) : (
          <ChatPanel
            mode="chat"
            messages={project.messages}
            attachments={attachments}
            onTriggerUpload={() => uploadInputRef.current?.click()}
            onOpenAttachment={(id) => {
              setSelectedAttachmentId(id);
              setActiveWindow('project');
              setActiveTab('files');
            }}
            onRemoveAttachment={handleRemoveAttachment}
            composerText={composerText}
            onComposerChange={setComposerText}
            onSend={(overrideText) => void handleSendMessage(overrideText, false, 'chat')}
            onRetryLast={() => {
              if (lastFailedPrompt) void handleSendMessage(lastFailedPrompt, true, 'chat');
            }}
            isLoading={isLoading}
            isResearching={isResearching}
            isProving={isProving}
            isRunningTeam={isRunningTeam}
            liveStatus={liveStatus}
            callsUsed={project.lastRun.callsUsed}
            callCap={project.lastRun.callCap}
            errorMessage={errorMessage}
            lastFailedPrompt={lastFailedPrompt}
            phase1Approved={project.approval.phase1Approved}
            onOpenReport={() => {
              setActiveWindow('project');
              setActiveTab('report');
            }}
          />
        )}
      </main>

      {approvalOpen && (
        <ApprovalModal
          project={project}
          onClose={() => setApprovalOpen(false)}
          onToggleAssumptionsAck={(checked) =>
            mutateProject((prev) => ({
              ...prev,
              approval: { ...prev.approval, assumptionsAcknowledged: checked },
            }))
          }
          onToggleUnknownsAck={(checked) =>
            mutateProject((prev) => ({
              ...prev,
              approval: { ...prev.approval, unknownsAcknowledged: checked },
            }))
          }
          onApprove={() => {
            mutateProject((prev) => ({
              ...prev,
              approval: {
                ...prev.approval,
                phase1Approved: true,
                phase1ApprovedAt: new Date().toISOString(),
                checklistSnapshot: evaluatePhase1Readiness(prev),
              },
            }));
            setApprovalOpen(false);
            showToast('Phase 1 approved.');
          }}
          onReopen={() => {
            mutateProject((prev) => ({
              ...prev,
              approval: { ...prev.approval, phase1Approved: false },
            }));
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-md bg-ink text-white text-xs font-medium pointer-events-none"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
