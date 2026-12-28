import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ProjectFile } from '../types/project';

interface ProjectMenuProps {
  project: ProjectFile;
  library: ProjectFile[];
  importError: string | null;
  onClearImportError: () => void;
  onRenameProject: (title: string) => void;
  onExportJson: () => void;
  onTriggerImport: () => void;
  onNewProject: () => void;
  onLoadProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  align?: 'left' | 'right';
}

export function ProjectMenu({
  project,
  library,
  importError,
  onClearImportError,
  onRenameProject,
  onExportJson,
  onTriggerImport,
  onNewProject,
  onLoadProject,
  onDeleteProject,
  align = 'left',
}: ProjectMenuProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(project, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be blocked in sandbox
    }
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-rule bg-canvas/60 hover:bg-canvas text-xs font-medium text-ink transition-colors whitespace-nowrap max-w-[180px]"
        title={project.title}
      >
        <FolderOpen className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
        <span className="truncate">{project.title || 'Project'}</span>
        <ChevronDown className="w-3.5 h-3.5 text-ink-muted shrink-0" />
      </button>

      {open && (
        <div
          className={`absolute ${
            align === 'right' ? 'right-0' : 'left-0'
          } mt-2 w-80 rounded-lg border border-rule-strong bg-sheet p-3.5 z-50 space-y-3`}
        >
          {/* Rename */}
          <div className="space-y-1">
            <label
              htmlFor="header-project-title"
              className="block text-[10.5px] uppercase tracking-wider font-medium text-ink-muted"
            >
              Current project
            </label>
            <input
              id="header-project-title"
              type="text"
              value={project.title}
              onChange={(e) => onRenameProject(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-md border border-rule bg-canvas/40 text-xs font-medium text-ink focus:border-blueprint focus:outline-none"
            />
          </div>

          {importError && (
            <div className="flex items-start justify-between gap-2 px-2.5 py-2 rounded-md border border-crimson-ink/30 bg-crimson-tint text-[11px] text-crimson-ink">
              <span>{importError}</span>
              <button type="button" onClick={onClearImportError} className="underline shrink-0">
                Dismiss
              </button>
            </div>
          )}

          {/* File actions */}
          <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-rule">
            <button
              type="button"
              onClick={() => {
                onNewProject();
                setOpen(false);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-blueprint" />
              <span>New</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onTriggerImport();
                setOpen(false);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink"
            >
              <Upload className="w-3.5 h-3.5 text-ink-secondary" />
              <span>Import</span>
            </button>
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-rule bg-sheet hover:bg-canvas text-xs font-medium text-ink"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-forest-ink" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-ink-secondary" />
              )}
              <span>{copied ? 'Copied' : 'Copy JSON'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onExportJson();
                setOpen(false);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-blueprint hover:bg-blueprint-hover text-xs font-medium text-white"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
          </div>

          {/* Local saved projects */}
          <div className="space-y-1.5 pt-2 border-t border-rule">
            <div className="text-[10.5px] uppercase tracking-wider font-medium text-ink-muted">
              Saved on this device ({library.length})
            </div>
            <ul className="space-y-1 max-h-40 overflow-y-auto slim-scroll">
              {library.map((item) => (
                <li
                  key={item.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-xs ${
                    item.id === project.id
                      ? 'border-blueprint/50 bg-blueprint-tint/40'
                      : 'border-rule hover:bg-canvas/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onLoadProject(item.id);
                      setOpen(false);
                    }}
                    className="flex-1 text-left truncate text-ink font-medium"
                  >
                    {item.title}
                  </button>
                  {library.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProject(item.id)}
                      aria-label={`Delete ${item.title}`}
                      className="text-ink-muted hover:text-crimson-ink"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
