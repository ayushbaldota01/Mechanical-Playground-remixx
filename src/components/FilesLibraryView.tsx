import { useState, type DragEvent } from 'react';
import {
  Box,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  formatBytes,
  getAttachmentBadge,
  type DxfPreviewData,
  type ProjectAttachment,
} from '../lib/fileReader';
import { CadViewer3D, type CadModelStats } from './CadViewer3D';

interface FilesLibraryViewProps {
  attachments: ProjectAttachment[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onTriggerUpload: () => void;
  onFilesDropped: (files: FileList) => void;
  onDelete: (id: string) => void;
  onAskAboutFile: (attachment: ProjectAttachment) => void;
  onLoadProjectJson?: (text: string) => void;
}

function FileTypeIcon({ kind }: { kind: ProjectAttachment['kind'] }) {
  if (kind === 'cad_mesh' || kind === 'cad_step' || kind === 'cad_iges' || kind === 'cad_dxf') {
    return <Box className="w-4 h-4 text-blueprint shrink-0" />;
  }
  if (kind === 'csv') return <FileSpreadsheet className="w-4 h-4 text-forest-ink shrink-0" />;
  if (kind === 'image') return <ImageIcon className="w-4 h-4 text-ink-secondary shrink-0" />;
  if (kind === 'json' || kind === 'archive') return <FileCode2 className="w-4 h-4 text-amber-ink shrink-0" />;
  return <FileText className="w-4 h-4 text-ink-secondary shrink-0" />;
}

function DxfSvgPreview({ preview }: { preview: DxfPreviewData }) {
  const w = Math.max(preview.maxX - preview.minX, 1);
  const h = Math.max(preview.maxY - preview.minY, 1);
  const pad = Math.max(w, h) * 0.08;
  const vbX = preview.minX - pad;
  const vbY = -preview.maxY - pad;
  const vbW = w + pad * 2;
  const vbH = h + pad * 2;
  const strokeW = Math.max(w, h) * 0.004;

  const arcPath = (cx: number, cy: number, r: number, startDeg: number, endDeg: number) => {
    const startRad = (startDeg * Math.PI) / 180;
    const endRad = (endDeg * Math.PI) / 180;
    const x1 = cx + r * Math.cos(startRad);
    const y1 = -(cy + r * Math.sin(startRad));
    const x2 = cx + r * Math.cos(endRad);
    const y2 = -(cy + r * Math.sin(endRad));
    let delta = endDeg - startDeg;
    if (delta < 0) delta += 360;
    const largeArc = delta > 180 ? 1 : 0;
    return `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 0 ${x2} ${y2}`;
  };

  if (preview.primitives.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center rounded-lg border border-rule bg-canvas/40 p-6 text-xs text-ink-muted">
        No LINE, CIRCLE, ARC, or LWPOLYLINE geometry found in this DXF file.
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-[280px] rounded-lg border border-rule bg-[#f7f9fc] overflow-hidden flex items-center justify-center p-4">
      <svg
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        className="w-full h-full max-h-[460px]"
        role="img"
        aria-label="DXF 2D CAD preview"
      >
        {preview.primitives.map((p, idx) => {
          if (p.type === 'line') {
            return (
              <line
                key={idx}
                x1={p.x1}
                y1={-p.y1}
                x2={p.x2}
                y2={-p.y2}
                stroke="#1D4E89"
                strokeWidth={strokeW}
                strokeLinecap="round"
              />
            );
          }
          if (p.type === 'circle') {
            return (
              <circle
                key={idx}
                cx={p.cx}
                cy={-p.cy}
                r={p.r}
                fill="none"
                stroke="#1D4E89"
                strokeWidth={strokeW}
              />
            );
          }
          if (p.type === 'arc') {
            return (
              <path
                key={idx}
                d={arcPath(p.cx, p.cy, p.r, p.startAngle, p.endAngle)}
                fill="none"
                stroke="#0F766E"
                strokeWidth={strokeW}
              />
            );
          }
          const pts = p.points.map(([x, y]) => `${x},${-y}`).join(' ');
          return p.closed ? (
            <polygon
              key={idx}
              points={pts}
              fill="none"
              stroke="#141923"
              strokeWidth={strokeW}
            />
          ) : (
            <polyline
              key={idx}
              points={pts}
              fill="none"
              stroke="#141923"
              strokeWidth={strokeW}
            />
          );
        })}
      </svg>
    </div>
  );
}

export function FilesLibraryView({
  attachments,
  selectedId,
  onSelect,
  onTriggerUpload,
  onFilesDropped,
  onDelete,
  onAskAboutFile,
  onLoadProjectJson,
}: FilesLibraryViewProps) {
  const [dragging, setDragging] = useState(false);
  const [cadStats, setCadStats] = useState<CadModelStats | null>(null);
  const [docViewMode, setDocViewMode] = useState<'preview' | 'markdown'>('preview');

  const active =
    attachments.find((a) => a.id === selectedId) ?? attachments[0] ?? null;

  const hasMarkdown = Boolean(active?.markdown);
  const showMarkdown =
    hasMarkdown &&
    (docViewMode === 'markdown' || active?.kind === 'office' || active?.kind === 'archive');

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesDropped(e.dataTransfer.files);
    }
  };

  return (
    <div
      className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden bg-sheet"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setDragging(false);
        }
      }}
      onDrop={handleDrop}
    >
      {/* Left file list */}
      <div className="w-full md:w-64 lg:w-72 border-b md:border-b-0 md:border-r border-rule flex flex-col shrink-0 max-h-56 md:max-h-none bg-canvas/30">
        <div className="p-3 border-b border-rule flex items-center justify-between gap-2 shrink-0">
          <span className="text-xs font-semibold text-ink">
            Files ({attachments.length})
          </span>
          <button
            type="button"
            onClick={onTriggerUpload}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blueprint hover:bg-blueprint-hover text-[11px] font-medium text-white transition-colors"
          >
            <Upload className="w-3 h-3" />
            <span>Upload</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto slim-scroll p-2 space-y-1">
          {attachments.length === 0 ? (
            <button
              type="button"
              onClick={onTriggerUpload}
              className={`w-full rounded-lg border border-dashed p-4 text-center space-y-1.5 transition-colors ${
                dragging
                  ? 'border-blueprint bg-blueprint-tint/50'
                  : 'border-rule-strong hover:border-blueprint bg-sheet'
              }`}
            >
              <Upload className="w-4 h-4 mx-auto text-ink-muted" />
              <p className="text-xs font-medium text-ink">Drop or upload files</p>
              <p className="text-[10.5px] text-ink-muted leading-snug">
                CAD (.stl, .obj, .ply, .glb, .step, .iges, .dxf), PDF, DOCX, PPTX, XLSX, CSV, HTML, EPUB, ZIP, images, TXT
              </p>
            </button>
          ) : (
            attachments.map((item) => (
              <div
                key={item.id}
                className={`group flex items-start gap-2 p-2 rounded-md border text-xs transition-colors cursor-pointer ${
                  active?.id === item.id
                    ? 'border-blueprint/50 bg-blueprint-tint/40'
                    : 'border-rule bg-sheet hover:bg-canvas/50'
                }`}
                onClick={() => {
                  setCadStats(null);
                  onSelect(item.id);
                }}
              >
                <FileTypeIcon kind={item.kind} />
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-ink truncate" title={item.name}>
                    {item.name}
                  </div>
                  <div className="text-[10.5px] text-ink-muted font-mono">
                    {getAttachmentBadge(item.kind, item.ext)} · {formatBytes(item.sizeBytes)}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${item.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(item.id);
                  }}
                  className="text-ink-muted hover:text-crimson-ink opacity-70 hover:opacity-100 shrink-0 p-0.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="px-3 py-2 border-t border-rule text-[10px] text-ink-muted leading-snug">
          Files stay in this browser session so autosaves remain fast.
        </div>
      </div>

      {/* Right reader / preview area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 p-4 gap-3 overflow-y-auto slim-scroll">
        {!active ? (
          <div
            className={`flex-1 flex flex-col items-center justify-center rounded-xl border border-dashed p-8 text-center gap-3 transition-colors ${
              dragging ? 'border-blueprint bg-blueprint-tint/40' : 'border-rule-strong bg-canvas/20'
            }`}
          >
            <Box className="w-8 h-8 text-blueprint/80" />
            <div className="space-y-1 max-w-sm">
              <h3 className="text-sm font-semibold text-ink">File, CAD &amp; Document Reader</h3>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Upload 3D/2D CAD files (STL, OBJ, PLY, GLB, STEP, IGES, DXF) or large documents (PDF, DOCX, PPTX, XLSX, CSV, HTML, EPUB, ZIP). Documents are converted to searchable Markdown via our MarkItDown pipeline so the brain can read and cite them.
              </p>
            </div>
            <button
              type="button"
              onClick={onTriggerUpload}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blueprint hover:bg-blueprint-hover text-xs font-medium text-white transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Choose files to upload</span>
            </button>
          </div>
        ) : (
          <>
            {/* Active file bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-rule shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-ink truncate">{active.name}</h3>
                  <span className="font-mono text-[10.5px] text-ink-muted border border-rule bg-canvas px-1.5 py-0.5 rounded shrink-0">
                    {getAttachmentBadge(active.kind, active.ext)}
                  </span>
                </div>
                <p className="text-[11px] text-ink-secondary mt-0.5">{active.summary}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {hasMarkdown && active.kind !== 'office' && active.kind !== 'archive' && (
                  <div className="inline-flex items-center p-0.5 rounded-md bg-canvas border border-rule text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDocViewMode('preview')}
                      className={`px-2 py-0.5 rounded transition-colors ${
                        docViewMode === 'preview'
                          ? 'bg-sheet text-ink font-semibold border border-rule'
                          : 'text-ink-secondary border border-transparent'
                      }`}
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocViewMode('markdown')}
                      className={`px-2 py-0.5 rounded transition-colors ${
                        docViewMode === 'markdown'
                          ? 'bg-sheet text-ink font-semibold border border-rule'
                          : 'text-ink-secondary border border-transparent'
                      }`}
                    >
                      Markdown
                    </button>
                  </div>
                )}
                {active.isProjectJsonCandidate && active.textPreview && onLoadProjectJson && (
                  <button
                    type="button"
                    onClick={() => onLoadProjectJson(active.textPreview!)}
                    className="px-2.5 py-1.5 rounded-md border border-blueprint/40 bg-blueprint-tint/60 hover:bg-blueprint-tint text-xs font-medium text-blueprint"
                  >
                    Open as project
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onAskAboutFile(active)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rule bg-sheet hover:border-blueprint hover:text-blueprint text-xs font-medium text-ink transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Ask in Chat</span>
                </button>
              </div>
            </div>

            {/* Converted Markdown viewer (MarkItDown pipeline output for PDF/DOCX/PPTX/XLSX/HTML/EPUB/ZIP/CSV/TXT) */}
            {showMarkdown && (
              <div className="flex-1 flex flex-col gap-2.5 min-h-0">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-secondary shrink-0">
                  {active.converterUsed && (
                    <span className="font-mono bg-canvas border border-rule px-2 py-0.5 rounded text-ink">
                      {active.converterUsed}
                    </span>
                  )}
                  {active.docStats && (
                    <span className="font-mono">
                      {active.docStats.words.toLocaleString()} words · {active.docStats.chunks} sections
                      {active.docStats.pagesOrSheets ? ` · ${active.docStats.pagesOrSheets} pages/sheets` : ''}
                    </span>
                  )}
                </div>
                {active.docWarnings && active.docWarnings.length > 0 && (
                  <div className="rounded-md border border-amber-ink/25 bg-amber-tint px-3 py-1.5 text-[11px] text-amber-ink shrink-0">
                    {active.docWarnings.join(' · ')}
                  </div>
                )}
                {active.docHeadings && active.docHeadings.length > 0 && (
                  <div className="rounded-md border border-rule bg-canvas/30 px-3 py-2 text-[11px] text-ink-secondary shrink-0">
                    <strong className="text-ink font-medium">Outline: </strong>
                    {active.docHeadings.slice(0, 10).join(' · ')}
                  </div>
                )}
                <pre className="flex-1 overflow-auto slim-scroll rounded-lg border border-rule bg-canvas/40 p-4 text-[12px] font-mono text-ink whitespace-pre-wrap leading-relaxed">
                  {active.markdown}
                </pre>
              </div>
            )}

            {/* 3D CAD mesh viewer */}
            {active.kind === 'cad_mesh' && (
              <>
                <CadViewer3D attachment={active} onStats={setCadStats} />
                {cadStats && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs shrink-0">
                    <div className="rounded-md border border-rule bg-canvas/40 px-3 py-2">
                      <div className="text-[10.5px] text-ink-muted">Dimensions (native)</div>
                      <div className="font-mono font-medium text-ink mt-0.5">
                        {cadStats.sizeX.toFixed(1)} × {cadStats.sizeY.toFixed(1)} × {cadStats.sizeZ.toFixed(1)}
                      </div>
                    </div>
                    <div className="rounded-md border border-rule bg-canvas/40 px-3 py-2">
                      <div className="text-[10.5px] text-ink-muted">Triangles</div>
                      <div className="font-mono font-medium text-ink mt-0.5">
                        {cadStats.triangles.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-md border border-rule bg-canvas/40 px-3 py-2">
                      <div className="text-[10.5px] text-ink-muted">Vertices</div>
                      <div className="font-mono font-medium text-ink mt-0.5">
                        {cadStats.vertices.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-md border border-rule bg-canvas/40 px-3 py-2">
                      <div className="text-[10.5px] text-ink-muted">File size</div>
                      <div className="font-mono font-medium text-ink mt-0.5">
                        {formatBytes(active.sizeBytes)}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* STEP / IGES CAD metadata + 3D point cloud */}
            {(active.kind === 'cad_step' || active.kind === 'cad_iges') && active.cadMeta && (
              <div className="flex-1 flex flex-col gap-3 min-h-0">
                {active.kind === 'cad_step' && active.stepPoints && (
                  <CadViewer3D attachment={active} onStats={setCadStats} />
                )}

                {active.cadMeta.note && (
                  <div className="rounded-md border border-amber-ink/25 bg-amber-tint px-3 py-2 text-[11.5px] text-amber-ink">
                    {active.cadMeta.note}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-rule bg-canvas/30 p-3 space-y-1.5">
                    <div className="text-[11px] font-semibold text-ink">Header info</div>
                    <dl className="space-y-1 text-[11.5px]">
                      <div>
                        <dt className="inline text-ink-muted">Format: </dt>
                        <dd className="inline text-ink font-medium">{active.cadMeta.format}</dd>
                      </div>
                      {active.cadMeta.schema && (
                        <div>
                          <dt className="inline text-ink-muted">Schema: </dt>
                          <dd className="inline text-ink font-mono">{active.cadMeta.schema}</dd>
                        </div>
                      )}
                      {active.cadMeta.units && (
                        <div>
                          <dt className="inline text-ink-muted">Units: </dt>
                          <dd className="inline text-ink font-medium">{active.cadMeta.units}</dd>
                        </div>
                      )}
                      {active.cadMeta.sourceSystem && (
                        <div>
                          <dt className="inline text-ink-muted">Source CAD: </dt>
                          <dd className="inline text-ink">{active.cadMeta.sourceSystem}</dd>
                        </div>
                      )}
                      {active.cadMeta.bboxSize && (
                        <div>
                          <dt className="inline text-ink-muted">Bounding box: </dt>
                          <dd className="inline text-ink font-mono">
                            {active.cadMeta.bboxSize.map((v) => v.toFixed(2)).join(' × ')}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>

                  <div className="rounded-lg border border-rule bg-canvas/30 p-3 space-y-1.5">
                    <div className="text-[11px] font-semibold text-ink">Parsed entities</div>
                    {active.cadMeta.entityCounts.length === 0 ? (
                      <p className="text-[11.5px] text-ink-muted">No recognized entities found.</p>
                    ) : (
                      <div className="space-y-1 text-[11.5px] max-h-48 overflow-y-auto slim-scroll">
                        {active.cadMeta.entityCounts.map((e) => (
                          <div key={e.label} className="flex justify-between gap-2">
                            <span className="text-ink-secondary">{e.label}</span>
                            <span className="font-mono font-medium text-ink">{e.count.toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* DXF 2D preview + layers */}
            {active.kind === 'cad_dxf' && active.dxfPreview && active.cadMeta && (
              <div className="flex-1 flex flex-col gap-3 min-h-0">
                <DxfSvgPreview preview={active.dxfPreview} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs shrink-0">
                  <div className="rounded-lg border border-rule bg-canvas/30 p-3 space-y-1">
                    <div className="text-[11px] font-semibold text-ink">Drawing info</div>
                    <p className="text-[11.5px] text-ink-secondary">
                      Units: <strong className="text-ink">{active.cadMeta.units}</strong>
                    </p>
                    {active.cadMeta.bboxSize && (
                      <p className="text-[11.5px] text-ink-secondary">
                        Extents:{' '}
                        <span className="font-mono text-ink">
                          {active.cadMeta.bboxSize[0].toFixed(2)} × {active.cadMeta.bboxSize[1].toFixed(2)}
                        </span>
                      </p>
                    )}
                    {active.cadMeta.layers && active.cadMeta.layers.length > 0 && (
                      <p className="text-[11.5px] text-ink-secondary">
                        Layers: <span className="text-ink">{active.cadMeta.layers.join(', ')}</span>
                      </p>
                    )}
                  </div>
                  <div className="rounded-lg border border-rule bg-canvas/30 p-3 space-y-1">
                    <div className="text-[11px] font-semibold text-ink">Entities</div>
                    <div className="space-y-0.5 text-[11.5px] max-h-28 overflow-y-auto slim-scroll">
                      {active.cadMeta.entityCounts.map((e) => (
                        <div key={e.label} className="flex justify-between gap-2">
                          <span className="text-ink-secondary">{e.label}</span>
                          <span className="font-mono text-ink">{e.count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Image preview */}
            {active.kind === 'image' && active.objectUrl && (
              <div className="flex-1 flex items-center justify-center rounded-lg border border-rule bg-canvas/30 p-4 overflow-hidden">
                <img
                  src={active.objectUrl}
                  alt={active.name}
                  className="max-w-full max-h-[520px] object-contain rounded"
                />
              </div>
            )}

            {/* PDF viewer */}
            {!showMarkdown && active.kind === 'pdf' && active.objectUrl && (
              <div className="flex-1 flex flex-col gap-2 min-h-[380px]">
                <iframe
                  src={active.objectUrl}
                  title={active.name}
                  className="w-full flex-1 min-h-[360px] rounded-lg border border-rule bg-sheet"
                />
                <div className="text-[11px] text-ink-muted flex items-center justify-between">
                  <span>Embedded PDF preview</span>
                  <a
                    href={active.objectUrl}
                    download={active.name}
                    className="text-blueprint underline font-medium"
                  >
                    Download PDF
                  </a>
                </div>
              </div>
            )}

            {/* CSV table preview */}
            {!showMarkdown && active.kind === 'csv' && active.csvRows && active.csvRows.length > 0 && (
              <div className="flex-1 overflow-auto slim-scroll rounded-lg border border-rule">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-canvas sticky top-0 border-b border-rule">
                    <tr>
                      {active.csvRows[0].map((cell, idx) => (
                        <th key={idx} className="px-3 py-2 font-semibold text-ink whitespace-nowrap">
                          {cell || `Col ${idx + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {active.csvRows.slice(1).map((row, rIdx) => (
                      <tr key={rIdx} className="border-b border-rule/60 hover:bg-canvas/40">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-1.5 text-ink-secondary whitespace-nowrap font-mono text-[11px]">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Text / JSON preview */}
            {!showMarkdown && (active.kind === 'text' || active.kind === 'json') && active.textPreview && (
              <pre className="flex-1 overflow-auto slim-scroll rounded-lg border border-rule bg-canvas/40 p-4 text-[11.5px] font-mono text-ink whitespace-pre-wrap leading-relaxed">
                {active.textPreview}
              </pre>
            )}

            {/* Office / Archive fallback when server conversion returned nothing */}
            {!showMarkdown && (active.kind === 'office' || active.kind === 'archive') && (
              <div className="flex-1 flex items-center justify-center rounded-lg border border-rule bg-canvas/30 p-8 text-center text-xs text-ink-secondary">
                Uploaded <strong>{active.name}</strong> ({formatBytes(active.sizeBytes)}). No selectable text or Markdown output was extracted from this file.
              </div>
            )}

            {/* Fallback for unknown binary files */}
            {active.kind === 'other' && (
              <div className="flex-1 flex items-center justify-center rounded-lg border border-rule bg-canvas/30 p-8 text-center text-xs text-ink-secondary">
                Uploaded <strong>{active.name}</strong> ({formatBytes(active.sizeBytes)}). No built-in preview for <span className="font-mono">.{active.ext || 'file'}</span>, but its metadata is available to reference in Chat.
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
