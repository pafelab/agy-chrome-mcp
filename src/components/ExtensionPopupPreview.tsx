import { useState } from 'react';
import type { NetworkLogEntry } from '../lib/ringBuffer';

export type WsConnectionState = 'connected' | 'reconnecting' | 'disconnected';

interface ExtensionPopupPreviewProps {
  wsUrl: string;
  wsStatus: WsConnectionState;
  reconnectAttempt: number;
  nextBackoffMs: number | null;
  attached: boolean;
  tabTitle: string;
  tabUrl: string;
  logs: NetworkLogEntry[];
  onChangeWsUrl: (url: string) => void;
  onToggleWsSimulation: () => void;
  onToggleAttach: () => void;
  onEmergencyStop: () => void;
  onClearLogs: () => void;
}

function formatPath(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.pathname + parsed.search;
  } catch {
    return rawUrl;
  }
}

export function ExtensionPopupPreview({
  wsUrl,
  wsStatus,
  reconnectAttempt,
  nextBackoffMs,
  attached,
  tabTitle,
  tabUrl,
  logs,
  onChangeWsUrl,
  onToggleWsSimulation,
  onToggleAttach,
  onEmergencyStop,
  onClearLogs,
}: ExtensionPopupPreviewProps) {
  const [urlDraft, setUrlDraft] = useState(wsUrl);

  const dotColor =
    wsStatus === 'connected'
      ? 'bg-emerald-500'
      : wsStatus === 'reconnecting'
        ? 'bg-amber-500'
        : 'bg-red-500';

  const statusText =
    wsStatus === 'connected'
      ? 'Connected'
      : wsStatus === 'reconnecting'
        ? 'Reconnecting'
        : 'Disconnected';

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0D121C] overflow-hidden flex flex-col">
      {/* Popup Chrome Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-[#111827]">
        <span className="font-display text-xs font-bold tracking-tight text-slate-100">
          Antigravity Popup
        </span>
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
          <span className={`h-2 w-2 rounded-full ${dotColor}`} aria-hidden="true" />
          <span>{statusText}</span>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* WebSocket Endpoint */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <label htmlFor="popup-ws-url" className="font-medium">
              WebSocket Relay
            </label>
            {wsStatus === 'reconnecting' && nextBackoffMs !== null && (
              <span className="font-mono tabular-nums text-amber-400">
                Attempt #{reconnectAttempt} · {nextBackoffMs}ms
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <input
              id="popup-ws-url"
              type="text"
              value={urlDraft}
              onChange={(e) => {
                setUrlDraft(e.target.value);
                onChangeWsUrl(e.target.value);
              }}
              className="flex-1 min-w-0 rounded-md border border-slate-800 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={onToggleWsSimulation}
              className="rounded-md border border-slate-700 bg-[#161E2E] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              {wsStatus === 'connected' ? 'Drop WS' : 'Reconnect'}
            </button>
          </div>
        </div>

        {/* Active Tab Attachment */}
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-3 space-y-2.5">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-100 truncate">
              {attached ? tabTitle : 'Debugger Detached'}
            </div>
            <div className="font-mono text-[11px] text-slate-400 truncate">
              {attached ? tabUrl : 'Attach active tab to enable CDP & XHR capture'}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onToggleAttach}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                attached
                  ? 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'bg-blue-600 text-white hover:bg-blue-500'
              }`}
            >
              {attached ? 'Detach Tab' : 'Attach Active Tab'}
            </button>
            <button
              type="button"
              onClick={onEmergencyStop}
              className="rounded-md border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-600 hover:text-white transition-colors whitespace-nowrap"
            >
              Stop
            </button>
          </div>
        </div>

        {/* Live Intercepted API Mini-Log */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-medium font-mono tabular-nums">
              XHR / Fetch ({logs.length})
            </span>
            <button
              type="button"
              onClick={onClearLogs}
              className="text-slate-400 hover:text-slate-200 transition-colors"
            >
              Clear
            </button>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#111827] max-h-[172px] overflow-y-auto divide-y divide-slate-800/80">
            {logs.length === 0 ? (
              <div className="px-3 py-5 text-center text-xs text-slate-500">
                No XHR/Fetch calls captured.
              </div>
            ) : (
              logs.slice(0, 12).map((entry) => (
                <div
                  key={entry.requestId}
                  title={entry.url}
                  className="grid grid-cols-[40px_32px_1fr_40px] gap-1.5 items-center px-2.5 py-1.5 font-mono text-[11px] tabular-nums"
                >
                  <span className="font-semibold text-blue-300">{entry.method}</span>
                  <span
                    className={
                      entry.failed || (entry.status && entry.status >= 400)
                        ? 'text-red-400'
                        : 'text-emerald-400'
                    }
                  >
                    {entry.failed ? 'ERR' : entry.status ?? '...'}
                  </span>
                  <span className="truncate text-slate-300">{formatPath(entry.url)}</span>
                  <span className="text-right text-slate-500">
                    {entry.durationMs != null ? `${entry.durationMs}ms` : '--'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
