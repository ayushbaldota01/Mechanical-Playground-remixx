import { Lock } from 'lucide-react';
import type { EngineeringLane, ExternalBlock, LaneId, TeamRole } from '../types/project';

interface TeamAndLanesViewProps {
  lanes: EngineeringLane[];
  team: TeamRole[];
  externalBlocks: ExternalBlock[];
  onToggleLane: (laneId: LaneId) => void;
}

const PHASE_LABEL: Record<string, string> = {
  phase1: 'Phase 1 · Understand',
  phase2: 'Phase 2 · Research & Prove',
  phase3: 'Phase 3 · Build & Report',
};

export function TeamAndLanesView({
  lanes,
  team,
  externalBlocks,
  onToggleLane,
}: TeamAndLanesViewProps) {
  return (
    <div className="flex-1 overflow-y-auto slim-scroll bg-canvas p-6">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Lanes Section */}
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold text-ink">Engineering Lanes</h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Use only the lanes this project genuinely needs. Toggle manually or let the Lead recommend them as the brief sharpens.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {lanes.map((lane) => (
              <div
                key={lane.id}
                className={`rounded-lg border p-4 bg-sheet flex flex-col justify-between gap-4 transition-colors ${
                  lane.active ? 'border-blueprint/60' : 'border-rule'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-ink-muted">
                      {lane.active ? 'Active lane' : 'Inactive'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleLane(lane.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                        lane.active
                          ? 'bg-blueprint text-white border-blueprint hover:bg-blueprint-hover'
                          : 'bg-sheet text-ink-secondary border-rule hover:text-ink hover:bg-canvas'
                      }`}
                    >
                      {lane.active ? 'Active' : 'Enable'}
                    </button>
                  </div>
                  <h3 className="text-sm font-semibold text-ink">{lane.label}</h3>
                  <p className="text-xs text-ink-secondary leading-relaxed">{lane.description}</p>
                </div>

                <div className="pt-3 border-t border-rule text-[11px] text-ink-muted leading-relaxed">
                  <span className="font-medium text-ink-secondary">Lead note: </span>
                  {lane.reason}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Team Roster */}
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold text-ink">Engineering Team</h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Phase 1 activates the Lead to define and stress-test the brief. Specialist roles unlock in Phases 2 and 3.
            </p>
          </div>

          <div className="rounded-lg border border-rule bg-sheet divide-y divide-rule">
            {team.map((member) => (
              <div
                key={member.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3.5"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-semibold text-ink">{member.name}</span>
                    <span aria-hidden="true" className="text-ink-muted">
                      ·
                    </span>
                    <span className="text-xs text-ink-muted">{PHASE_LABEL[member.activePhase]}</span>
                  </div>
                  <p className="text-xs text-ink-secondary">{member.responsibility}</p>
                </div>
                <span
                  className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                    member.status === 'active' ? 'text-blueprint' : 'text-ink-muted'
                  }`}
                >
                  {member.status === 'active' ? 'Active now' : 'Queued for next phase'}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Phase Roadmap & Locked DesignOS Boundary */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-lg border border-rule bg-sheet p-4 space-y-3">
            <h3 className="text-sm font-semibold text-ink">Build Sequence</h3>
            <ol className="space-y-2.5 text-xs">
              <li className="pb-2.5 border-b border-rule">
                <div className="font-medium text-ink">01. Phase 1 · Understand (Active)</div>
                <p className="text-ink-secondary mt-0.5">
                  Idea to problem, function, domain, lanes, targets with units, constraints, unknowns, and approval gate.
                </p>
              </li>
              <li className="pb-2.5 border-b border-rule">
                <div className="font-medium text-ink-secondary">02. Phase 2 · Research and Prove (Next build)</div>
                <p className="text-ink-muted mt-0.5">
                  Papers, patents, benchmarks with links, calculations run in code, and GO / CHANGE / STOP verdict.
                </p>
              </li>
              <li>
                <div className="font-medium text-ink-secondary">03. Phase 3 · Build and Report (Planned)</div>
                <p className="text-ink-muted mt-0.5">
                  Concept, CAD inputs, simulation, GD&T and manufacturing, test plan, and final readable report.
                </p>
              </li>
            </ol>
          </div>

          <div className="rounded-lg border border-rule bg-sheet p-4 space-y-3">
            <h3 className="text-sm font-semibold text-ink">External Blocks</h3>
            {externalBlocks.map((block) => (
              <div
                key={block.id}
                className="rounded-md border border-rule bg-canvas/70 p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <Lock className="w-3.5 h-3.5 text-ink-muted" />
                    <span>{block.name}</span>
                  </div>
                  <span className="text-[11px] font-mono text-ink-muted">
                    Locked · {PHASE_LABEL[block.phase]}
                  </span>
                </div>
                <p className="text-xs text-ink-secondary leading-relaxed">{block.note}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
