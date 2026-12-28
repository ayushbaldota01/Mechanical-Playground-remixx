import { useEffect, useRef, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Box,
  Check,
  FileText,
  Loader2,
  Mic,
  MicOff,
  PanelRightClose,
  Paperclip,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useVoiceChat } from '../hooks/useVoiceChat';
import { getAttachmentBadge, type ProjectAttachment } from '../lib/fileReader';
import type { ChatMessage } from '../types/project';

interface ChatPanelProps {
  mode: 'project' | 'chat';
  onCollapse?: () => void;
  messages: ChatMessage[];
  attachments: ProjectAttachment[];
  onTriggerUpload: () => void;
  onOpenAttachment: (id: string) => void;
  onRemoveAttachment: (id: string) => void;
  composerText: string;
  onComposerChange: (value: string) => void;
  onSend: (overrideText?: string) => void;
  onRetryLast: () => void;
  isLoading: boolean;
  isResearching: boolean;
  isProving: boolean;
  isRunningTeam: boolean;
  liveStatus: string | null;
  callsUsed: number;
  callCap: number;
  errorMessage: string | null;
  lastFailedPrompt: string | null;
  phase1Approved: boolean;
  onOpenReport: () => void;
}

const QUICK_STARTERS = [
  'Peltier fuel preheating for cold start',
  'Pedal-powered water pump for a small farm',
  'A quiet way to cool a laptop on my lap',
];

export function ChatPanel({
  mode,
  onCollapse,
  messages,
  attachments,
  onTriggerUpload,
  onOpenAttachment,
  onRemoveAttachment,
  composerText,
  onComposerChange,
  onSend,
  onRetryLast,
  isLoading,
  isResearching,
  isProving,
  isRunningTeam,
  liveStatus,
  callsUsed,
  callCap,
  errorMessage,
  lastFailedPrompt,
  phase1Approved,
  onOpenReport,
}: ChatPanelProps) {
  const isDocked = mode === 'project';
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastSpokenIdRef = useRef<string | null>(
    messages.length > 0 ? messages[messages.length - 1].id : null
  );
  const busy = isLoading || isResearching || isProving || isRunningTeam;

  const {
    sttSupported,
    ttsSupported,
    isListening,
    interimText,
    voiceError,
    clearVoiceError,
    speakingMessageId,
    autoSpeak,
    toggleAutoSpeak,
    toggleListening,
    stopListening,
    speakMessage,
    stopSpeaking,
  } = useVoiceChat({
    currentText: composerText,
    onTextChange: onComposerChange,
  });

  const buildSpokenText = (msg: ChatMessage) => {
    const parts = [msg.text];
    if (!isDocked) {
      return parts.join(' ');
    }
    if (msg.questions && msg.questions.length > 0) {
      msg.questions.slice(0, 3).forEach((q, idx) => {
        parts.push(`Question ${idx + 1}: ${q.prompt}`);
      });
    }
    return parts.join(' ');
  };

  // Auto-read only newly arriving assistant messages when Auto-read is on.
  useEffect(() => {
    const latest = messages[messages.length - 1];
    if (!latest) return;
    if (latest.id === lastSpokenIdRef.current) return;
    lastSpokenIdRef.current = latest.id;
    const isFresh = Date.now() - new Date(latest.createdAt).getTime() < 15000;
    if (autoSpeak && ttsSupported && latest.role === 'assistant' && isFresh) {
      speakMessage(latest.id, buildSpokenText(latest));
    }
  }, [autoSpeak, messages, speakMessage, ttsSupported, isDocked]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, busy, liveStatus]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [composerText]);

  const handleSubmit = () => {
    if (isListening) stopListening();
    if (!busy && composerText.trim()) {
      onSend();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <aside
      aria-label={isDocked ? 'Project chat panel' : 'Chat window'}
      className={
        isDocked
          ? 'flex flex-col h-[42%] lg:h-full bg-sheet min-h-0 w-full lg:w-[350px] xl:w-[380px] border-t lg:border-t-0 lg:border-l border-rule shrink-0'
          : 'flex flex-col h-full bg-sheet min-h-0 flex-1'
      }
    >
      {/* Header bar */}
      <div
        className={`h-11 ${
          isDocked ? 'px-3.5' : 'px-5'
        } border-b border-rule bg-sheet shrink-0 flex items-center justify-between gap-2`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <h2 className={`${isDocked ? 'text-xs' : 'text-sm'} font-semibold text-ink whitespace-nowrap`}>
            {isDocked ? 'Project Chat' : 'Lead Engineer'}
          </h2>
          {!isDocked && (
            <span className="text-[11px] text-ink-muted truncate hidden sm:inline">
              Simple conversation · same brain, no 3-question intake
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {ttsSupported && (
            <button
              type="button"
              onClick={() => {
                if (autoSpeak && speakingMessageId) stopSpeaking();
                toggleAutoSpeak();
              }}
              title={autoSpeak ? 'Turn off auto-read replies' : 'Auto-read new replies aloud'}
              aria-label={autoSpeak ? 'Turn off auto-read replies' : 'Auto-read new replies aloud'}
              aria-pressed={autoSpeak}
              className={`inline-flex items-center gap-1 ${
                isDocked ? 'p-1' : 'px-2 py-1'
              } rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
                autoSpeak
                  ? 'border-blueprint/40 bg-blueprint-tint text-blueprint'
                  : 'border-rule bg-canvas/60 text-ink-muted hover:text-ink'
              }`}
            >
              {autoSpeak ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
              {!isDocked && <span>Auto-read</span>}
            </button>
          )}
          <span className="font-mono text-[10.5px] text-ink-muted tabular-nums whitespace-nowrap">
            {isDocked ? `${callsUsed}/${callCap}` : `Calls ${callsUsed}/${callCap}`}
          </span>
          {isDocked && onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              title="Hide chat panel"
              aria-label="Hide chat panel"
              className="p-1 rounded border border-transparent text-ink-muted hover:text-ink hover:border-rule transition-colors"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Live progress line (only while working) */}
      {busy && (
        <div
          className={`${
            isDocked ? 'px-3.5 justify-start' : 'px-5 justify-center'
          } py-1.5 border-b border-blueprint/20 bg-blueprint-tint/60 text-xs text-blueprint flex items-center gap-2 shrink-0`}
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span className="truncate">{liveStatus || 'Thinking...'}</span>
        </div>
      )}

      {phase1Approved && (
        <div
          className={`${
            isDocked ? 'px-3.5' : 'px-5'
          } py-1.5 border-b border-forest-ink/20 bg-forest-tint text-[11px] text-forest-ink flex items-center justify-between gap-2 shrink-0`}
        >
          <span className="inline-flex items-center gap-1 font-medium">
            <Check className="w-3.5 h-3.5" />
            Phase 1 approved
          </span>
          <button type="button" onClick={onOpenReport} className="underline font-medium">
            {isDocked ? 'Report' : 'View report in Project'}
          </button>
        </div>
      )}

      {/* Conversation stream */}
      <div
        className={`flex-1 overflow-y-auto slim-scroll ${
          isDocked ? 'px-3.5 py-4' : 'px-5 py-6'
        } min-h-0`}
      >
        <div className={isDocked ? 'space-y-3.5' : 'max-w-3xl mx-auto space-y-5'}>
        {messages.length === 0 && !busy && (
          <div className={isDocked ? 'space-y-3 pt-2' : 'space-y-4 pt-6 max-w-xl mx-auto text-center'}>
            <h3 className={`${isDocked ? 'text-sm' : 'text-lg'} font-semibold text-ink tracking-tight`}>
              {isDocked ? 'Start your project' : 'What do you want to discuss?'}
            </h3>
            <p className={`${isDocked ? 'text-xs' : 'text-[13px]'} text-ink-secondary leading-relaxed`}>
              {isDocked
                ? 'Describe your idea or attach CAD/docs. I will ask up to 3 focused questions and build your Map live.'
                : 'Just talk normally — no 3-question intake here. Same Lead Engineer brain, with big uploaded documents converted to searchable Markdown.'}
            </p>
            <div className={isDocked ? 'space-y-1.5 pt-1' : 'grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 text-left'}>
              {QUICK_STARTERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onComposerChange(s)}
                  className={`${
                    isDocked ? 'w-full text-left px-2.5 py-2' : 'px-3 py-2.5'
                  } rounded-lg border border-rule bg-canvas/50 hover:border-blueprint hover:text-blueprint text-xs text-ink transition-colors leading-snug`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) =>
          msg.role === 'user' ? (
            <div key={msg.id} className="flex justify-end">
              <div
                className={`max-w-[85%] rounded-2xl rounded-tr-sm bg-blueprint text-white ${
                  isDocked ? 'px-3 py-2 text-[12.5px]' : 'px-4 py-2.5 text-[13.5px]'
                } leading-relaxed whitespace-pre-wrap`}
              >
                {msg.text}
              </div>
            </div>
          ) : (
            <div key={msg.id} className={`space-y-1.5 ${isDocked ? 'max-w-[96%]' : 'max-w-[88%]'}`}>
              <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                <div>
                  <strong className="font-semibold text-ink">{msg.speaker}</strong> ·{' '}
                  <span className="font-mono tabular-nums">
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                {ttsSupported && (
                  <button
                    type="button"
                    onClick={() => speakMessage(msg.id, buildSpokenText(msg))}
                    aria-label={
                      speakingMessageId === msg.id ? 'Stop reading message' : 'Read message aloud'
                    }
                    title={speakingMessageId === msg.id ? 'Stop' : 'Listen'}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10.5px] transition-colors ${
                      speakingMessageId === msg.id
                        ? 'border-blueprint/40 bg-blueprint-tint text-blueprint font-medium'
                        : 'border-transparent text-ink-muted hover:text-ink hover:border-rule'
                    }`}
                  >
                    {speakingMessageId === msg.id ? (
                      <>
                        <Square className="w-2.5 h-2.5 fill-current" />
                        <span>Stop</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3 h-3" />
                        <span>Listen</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div
                className={`rounded-2xl rounded-tl-sm bg-canvas/70 border border-rule/80 ${
                  isDocked ? 'px-3 py-2.5 space-y-2' : 'px-4 py-3 space-y-2.5'
                }`}
              >
                <p
                  className={`${
                    isDocked ? 'text-[12.5px]' : 'text-[13.5px]'
                  } text-ink leading-relaxed whitespace-pre-wrap`}
                >
                  {msg.text}
                </p>

                {isDocked && msg.questions && msg.questions.length > 0 && (
                  <ol className="space-y-1 text-[12.5px] text-ink leading-relaxed list-decimal list-inside pt-0.5">
                    {msg.questions.slice(0, 3).map((q) => (
                      <li key={q.id}>{q.prompt}</li>
                    ))}
                  </ol>
                )}

                {isDocked && msg.mapChangeSummary && msg.mapChangeSummary.length > 0 && (
                  <p className="text-[10.5px] text-ink-muted pt-1 border-t border-rule/60">
                    Map: {msg.mapChangeSummary.slice(0, 3).join(' · ')}
                  </p>
                )}
              </div>
            </div>
          )
        )}

        {errorMessage && (
          <div className="rounded-md border border-crimson-ink/30 bg-crimson-tint px-3 py-2 text-xs text-crimson-ink space-y-1.5">
            <div className="flex items-start gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{errorMessage}</p>
            </div>
            {lastFailedPrompt && (
              <button
                type="button"
                onClick={onRetryLast}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-crimson-ink/30 bg-sheet text-[11px] font-medium"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        <div ref={scrollEndRef} />
        </div>
      </div>

      {/* Composer */}
      <div className={`${isDocked ? 'px-3 py-2.5' : 'px-5 py-3'} border-t border-rule bg-sheet shrink-0`}>
        <div className={isDocked ? 'space-y-2' : 'max-w-3xl mx-auto space-y-2'}>
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {attachments.map((file) => (
                <div
                  key={file.id}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-rule bg-canvas/70 text-[11px] text-ink max-w-[230px]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenAttachment(file.id)}
                    className="inline-flex items-center gap-1 min-w-0 hover:text-blueprint"
                    title={
                      file.docId
                        ? `Open ${file.name} (converted to searchable Markdown)`
                        : `Open ${file.name} in CAD / File Reader`
                    }
                  >
                    {file.kind.startsWith('cad_') ? (
                      <Box className="w-3 h-3 text-blueprint shrink-0" />
                    ) : (
                      <FileText className="w-3 h-3 text-ink-secondary shrink-0" />
                    )}
                    <span className="truncate font-medium">{file.name}</span>
                    <span className="font-mono text-[10px] text-ink-muted shrink-0">
                      {getAttachmentBadge(file.kind, file.ext)}
                    </span>
                    {file.docId && (
                      <span
                        className="font-mono text-[9px] text-blueprint shrink-0"
                        title="Converted to searchable Markdown"
                      >
                        MD
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(file.id)}
                    aria-label={`Remove ${file.name}`}
                    className="text-ink-muted hover:text-crimson-ink shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {isListening && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-md border border-crimson-ink/30 bg-crimson-tint text-[11px] text-crimson-ink">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span className="w-1.5 h-1.5 rounded-full bg-crimson-ink shrink-0" />
                <span className="truncate">
                  {interimText ? `Hearing: "${interimText}"` : 'Listening... speak your message'}
                </span>
              </span>
              <button
                type="button"
                onClick={stopListening}
                className="font-medium underline shrink-0"
              >
                Stop
              </button>
            </div>
          )}

          {voiceError && (
            <div className="flex items-start justify-between gap-2 px-3 py-1.5 rounded-md border border-amber-ink/30 bg-amber-tint text-[11px] text-amber-ink">
              <span>{voiceError}</span>
              <button
                type="button"
                onClick={clearVoiceError}
                className="font-medium underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          <div
            className={`rounded-xl border bg-canvas/40 flex items-end gap-1.5 px-3 py-2 transition-colors ${
              isListening ? 'border-crimson-ink/60 bg-sheet' : 'border-rule focus-within:border-blueprint focus-within:bg-sheet'
            }`}
          >
            <button
              type="button"
              disabled={busy}
              onClick={onTriggerUpload}
              aria-label="Upload CAD or project files"
              title="Upload CAD (.stl, .obj, .ply, .glb, .step, .iges, .dxf), PDF, CSV, images, or text"
              className="p-1.5 rounded-md border border-rule bg-sheet text-ink-secondary hover:text-blueprint hover:border-blueprint shrink-0 transition-colors disabled:opacity-40"
            >
              <Paperclip className="w-3.5 h-3.5" />
            </button>
            <textarea
              ref={textareaRef}
              rows={1}
              value={composerText}
              onChange={(e) => onComposerChange(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={busy}
              placeholder={
                isListening
                  ? 'Listening...'
                  : isDocked
                    ? 'Refine your project...'
                    : 'Chat normally with Lead Engineer...'
              }
              aria-label={isDocked ? 'Refine your project' : 'Chat with Lead Engineer'}
              className="flex-1 bg-transparent text-[13px] text-ink placeholder:text-ink-muted focus:outline-none resize-none leading-relaxed max-h-36 py-0.5"
            />
            <button
              type="button"
              disabled={busy}
              onClick={toggleListening}
              aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
              title={
                !sttSupported
                  ? 'Voice input requires Chrome or Edge'
                  : isListening
                    ? 'Stop listening'
                    : 'Speak your message'
              }
              className={`p-1.5 rounded-md shrink-0 transition-colors ${
                busy
                  ? 'bg-canvas-subtle text-ink-muted cursor-not-allowed'
                  : isListening
                    ? 'bg-crimson-ink text-white hover:opacity-90'
                    : 'border border-rule bg-sheet text-ink-secondary hover:text-blueprint hover:border-blueprint'
              }`}
            >
              {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              disabled={busy || !composerText.trim()}
              onClick={handleSubmit}
              aria-label="Send message"
              className={`p-1.5 rounded-md shrink-0 transition-colors ${
                busy || !composerText.trim()
                  ? 'bg-canvas-subtle text-ink-muted cursor-not-allowed'
                  : 'bg-blueprint hover:bg-blueprint-hover text-white'
              }`}
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
