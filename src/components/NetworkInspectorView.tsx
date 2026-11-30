import { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import type { NetworkLogEntry } from '../lib/ringBuffer';

interface NetworkInspectorViewProps {
  logs: NetworkLogEntry[];
  ignoredStaticCount: number;
  onSimulateApiCall: () => void;
  onSimulateStaticAsset: () => void;
  onClearLogs: () => void;
}

export function NetworkInspectorView({
  logs,
  ignoredStaticCount,
  onSimulateApiCall,
  onSimulateStaticAsset,
  onClearLogs,
}: NetworkInspectorViewProps) {
  const [urlFilter, setUrlFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState<'ALL' | 'GET' | 'POST'>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(logs[0]?.requestId ?? null);

  const filtered = useMemo(() => {
    const q = urlFilter.trim().toLowerCase();
    return logs.filter((entry) => {
      if (methodFilter !== 'ALL' && entry.method !== methodFilter) return false;
      if (q && !entry.url.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [logs, methodFilter, urlFilter]);

  const activeEntry =
    filtered.find((e) => e.requestId === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-100">
            Network &amp; API Ring Buffer
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Intercepts XHR &amp; Fetch via CDP <code className="text-slate-300">Network.enable</code> · {logs.length} / 100 captured · {ignoredStaticCount} static assets filtered out
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSimulateApiCall}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trigger Fetch Call</span>
          </button>
          <button
            type="button"
            onClick={onSimulateStaticAsset}
            className="rounded-lg border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Test Static Filter (.png)
          </button>
          <button
            type="button"
            onClick={onClearLogs}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear Logs</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search
            className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={urlFilter}
            onChange={(e) => setUrlFilter(e.target.value)}
            placeholder="Filter by URL (e.g. /api/v2/invoices)..."
            aria-label="Filter network requests by URL"
            className="w-full rounded-lg border border-slate-800 bg-[#111827] pl-8 pr-3 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111827] border border-slate-800">
          {(['ALL', 'GET', 'POST'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethodFilter(m)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                methodFilter === m
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* Master-Detail Split */}
      {logs.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-12 text-center space-y-3">
          <div className="font-display text-sm font-semibold text-slate-200">
            Network ring buffer is empty
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Only XHR and Fetch requests are recorded. Trigger a sample API request or run actions in the Live Simulator to inspect request and response payloads.
          </p>
          <button
            type="button"
            onClick={onSimulateApiCall}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Capture First API Request</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Request Table */}
          <div className="xl:col-span-7 rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0F1522] border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Method</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium">Type</th>
                    <th className="py-2.5 px-3 font-medium">Endpoint</th>
                    <th className="py-2.5 px-3 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center font-sans text-slate-500">
                        No requests match the active URL or method filter.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((entry) => {
                      const isSelected = activeEntry?.requestId === entry.requestId;
                      return (
                        <tr
                          key={entry.requestId}
                          onClick={() => setSelectedId(entry.requestId)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-blue-600/15' : 'hover:bg-slate-800/50'
                          }`}
                        >
                          <td className="py-2.5 px-3 font-semibold text-blue-300">{entry.method}</td>
                          <td
                            className={`py-2.5 px-3 font-medium ${
                              entry.failed || (entry.status && entry.status >= 400)
                                ? 'text-red-400'
                                : 'text-emerald-400'
                            }`}
                          >
                            {entry.failed ? 'ERR' : `${entry.status ?? '...'} ${entry.statusText}`.trim()}
                          </td>
                          <td className="py-2.5 px-3 text-slate-400">{entry.resourceType}</td>
                          <td className="py-2.5 px-3 text-slate-200 max-w-[260px] truncate" title={entry.url}>
                            {entry.url}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-400">
                            {entry.durationMs != null ? `${entry.durationMs}ms` : '--'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payload Detail Inspector */}
          <div className="xl:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-4">
            {activeEntry ? (
              <>
                <div className="space-y-1 pb-3 border-b border-slate-800">
                  <div className="flex items-center justify-between gap-2 font-mono text-xs">
                    <span className="font-semibold text-slate-100">
                      {activeEntry.method} · {activeEntry.status ?? 'Pending'} {activeEntry.statusText}
                    </span>
                    <span className="text-slate-500 tabular-nums">{activeEntry.requestId}</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-400 break-all">
                    {activeEntry.url}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-300">Request Headers</div>
                  <pre className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3 font-mono text-[11px] text-slate-300 overflow-x-auto">
                    {JSON.stringify(activeEntry.requestHeaders, null, 2)}
                  </pre>
                </div>

                {activeEntry.requestPayload && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-300">Request Payload</div>
                    <pre className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3 font-mono text-[11px] text-blue-200 overflow-x-auto">
                      {activeEntry.requestPayload}
                    </pre>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-300">Response Headers</div>
                  <pre className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3 font-mono text-[11px] text-slate-300 overflow-x-auto">
                    {JSON.stringify(activeEntry.responseHeaders, null, 2)}
                  </pre>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-300">
                    Response Body (Network.getResponseBody)
                  </div>
                  <pre className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3 font-mono text-[11px] text-emerald-200 overflow-x-auto max-h-56">
                    {activeEntry.responseBody ?? '(Empty body)'}
                  </pre>
                </div>
              </>
            ) : (
              <div className="py-12 text-center text-xs text-slate-500">
                Select a captured request to inspect headers and payload.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
