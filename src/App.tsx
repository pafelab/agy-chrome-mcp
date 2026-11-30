import { useCallback, useEffect, useRef, useState } from 'react';
import { computeBackoffDelay } from './lib/backoff';
import { DELIVERABLE_FILES, downloadExtensionZip } from './lib/extensionFiles';
import { NetworkRingBuffer, type NetworkLogEntry, type NetworkResourceType } from './lib/ringBuffer';
import { CodebaseExplorer } from './components/CodebaseExplorer';
import type { WsConnectionState } from './components/ExtensionPopupPreview';
import { LiveSimulator } from './components/LiveSimulator';
import { NetworkInspectorView } from './components/NetworkInspectorView';
import { SetupGuideView } from './components/SetupGuideView';
import { Sidebar, type WorkspaceTab } from './components/Sidebar';
import { TopBar } from './components/TopBar';

function seedInitialRingBuffer(buffer: NetworkRingBuffer) {
  const now = Date.now();
  buffer.recordRequest({
    requestId: 'req-1001',
    url: 'https://api.acorncloud.dev/v2/invoices?limit=20',
    method: 'GET',
    resourceType: 'Fetch',
    timestamp: now - 14000,
    requestHeaders: { Accept: 'application/json', Authorization: 'Bearer tok_live_***' },
  });
  buffer.recordResponse('req-1001', {
    status: 200,
    statusText: 'OK',
    responseHeaders: { 'content-type': 'application/json', 'x-ratelimit-remaining': '99' },
    responseBody: JSON.stringify(
      {
        invoices: [
          { id: 'INV-4091', customer: 'finance@helios.dev', amount: 4800, status: 'Paid' },
          { id: 'INV-4090', customer: 'ap@kestrel.co', amount: 1600, status: 'Pending' },
        ],
        total: 3,
      },
      null,
      2
    ),
    durationMs: 54,
  });

  buffer.recordRequest({
    requestId: 'req-1002',
    url: 'https://api.acorncloud.dev/v2/auth/session',
    method: 'GET',
    resourceType: 'XHR',
    timestamp: now - 9000,
    requestHeaders: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
  });
  buffer.recordResponse('req-1002', {
    status: 200,
    statusText: 'OK',
    responseHeaders: { 'content-type': 'application/json' },
    responseBody: JSON.stringify({ org: 'Acorn Cloud', role: 'billing_admin', mfaVerified: true }, null, 2),
    durationMs: 31,
  });
}

export default function App() {
  const bufferRef = useRef<NetworkRingBuffer | null>(null);
  if (!bufferRef.current) {
    const buf = new NetworkRingBuffer(100);
    seedInitialRingBuffer(buf);
    bufferRef.current = buf;
  }

  const reqSeqRef = useRef(1003);
  const reconnectTimerRef = useRef<number | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('simulator');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [selectedFileId, setSelectedFileId] = useState('background');

  const [wsUrl, setWsUrl] = useState('ws://localhost:8765');
  const [wsStatus, setWsStatus] = useState<WsConnectionState>('connected');
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [nextBackoffMs, setNextBackoffMs] = useState<number | null>(null);
  const [attached, setAttached] = useState(true);

  const [networkLogs, setNetworkLogs] = useState<NetworkLogEntry[]>(() =>
    bufferRef.current!.cloneLogs()
  );
  const [ignoredStaticCount, setIgnoredStaticCount] = useState(14);

  const syncLogs = useCallback(() => {
    setNetworkLogs(bufferRef.current!.cloneLogs());
  }, []);

  const recordNetwork = useCallback(
    (input: {
      url: string;
      method: string;
      resourceType: NetworkResourceType;
      status: number;
      statusText: string;
      requestHeaders?: Record<string, string>;
      requestPayload?: string | null;
      responseHeaders?: Record<string, string>;
      responseBody?: string | null;
      durationMs: number;
    }) => {
      const requestId = `req-${reqSeqRef.current++}`;
      const recorded = bufferRef.current!.recordRequest({
        requestId,
        url: input.url,
        method: input.method,
        resourceType: input.resourceType,
        requestHeaders: input.requestHeaders,
        requestPayload: input.requestPayload,
      });

      if (!recorded) {
        setIgnoredStaticCount((c) => c + 1);
        return null;
      }

      bufferRef.current!.recordResponse(requestId, {
        status: input.status,
        statusText: input.statusText,
        responseHeaders: input.responseHeaders ?? { 'content-type': 'application/json' },
        responseBody: input.responseBody ?? null,
        durationMs: input.durationMs,
      });

      syncLogs();
      return bufferRef.current!.getLogs(requestId)[0] ?? recorded;
    },
    [syncLogs]
  );

  const handleToggleWsSimulation = useCallback(() => {
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    if (wsStatus === 'connected') {
      // Simulate socket drop -> exponential backoff auto-reconnect
      const attempt = 1;
      const delayMs = computeBackoffDelay(0);
      setWsStatus('reconnecting');
      setReconnectAttempt(attempt);
      setNextBackoffMs(delayMs);

      reconnectTimerRef.current = window.setTimeout(() => {
        setWsStatus('connected');
        setReconnectAttempt(0);
        setNextBackoffMs(null);
      }, Math.min(2800, delayMs + 800));
    } else {
      setWsStatus('connected');
      setReconnectAttempt(0);
      setNextBackoffMs(null);
    }
  }, [wsStatus]);

  useEffect(() => {
    return () => {
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
    };
  }, []);

  const handleClearNetworkLogs = useCallback(() => {
    bufferRef.current!.clear();
    syncLogs();
  }, [syncLogs]);

  const handleQueryNetworkLogs = useCallback((filterUrl: string) => {
    const matchedLogs = bufferRef.current!.getLogs(filterUrl);
    return {
      totalCaptured: bufferRef.current!.size,
      matched: matchedLogs.length,
      logs: matchedLogs,
    };
  }, []);

  const handleGetResponseBody = useCallback((requestId: string) => {
    return bufferRef.current!.getResponseBody(requestId);
  }, []);

  const handleSimulateApiCall = useCallback(() => {
    const n = reqSeqRef.current;
    recordNetwork({
      url: `https://api.acorncloud.dev/v2/usage/metrics?window=24h&seq=${n}`,
      method: n % 2 === 0 ? 'POST' : 'GET',
      resourceType: n % 2 === 0 ? 'Fetch' : 'XHR',
      status: 200,
      statusText: 'OK',
      requestHeaders: { Accept: 'application/json', Authorization: 'Bearer tok_live_***' },
      requestPayload: n % 2 === 0 ? JSON.stringify({ granularity: 'hourly', includeErrors: false }) : null,
      responseHeaders: { 'content-type': 'application/json', 'x-trace-id': `tr_${n}` },
      responseBody: JSON.stringify(
        { requestSeq: n, activeSessions: 12, p95LatencyMs: 41, status: 'nominal' },
        null,
        2
      ),
      durationMs: 38 + (n % 45),
    });
  }, [recordNetwork]);

  const handleSimulateStaticAsset = useCallback(() => {
    recordNetwork({
      url: `https://cdn.acorncloud.dev/static/avatar-${reqSeqRef.current}.png`,
      method: 'GET',
      resourceType: 'Image',
      status: 200,
      statusText: 'OK',
      durationMs: 14,
    });
  }, [recordNetwork]);

  const selectedFile = DELIVERABLE_FILES.find((f) => f.id === selectedFileId);

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onDownloadZip={downloadExtensionZip}
        networkCount={networkLogs.length}
        fileCount={DELIVERABLE_FILES.length}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeTab={activeTab}
          selectedFilename={selectedFile?.filename}
          onOpenMobile={() => setMobileOpen(true)}
          onDownloadZip={downloadExtensionZip}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'simulator' && (
            <LiveSimulator
              wsUrl={wsUrl}
              wsStatus={wsStatus}
              reconnectAttempt={reconnectAttempt}
              nextBackoffMs={nextBackoffMs}
              attached={attached}
              networkLogs={networkLogs}
              onChangeWsUrl={setWsUrl}
              onToggleWsSimulation={handleToggleWsSimulation}
              onToggleAttach={() => setAttached((a) => !a)}
              onForceDetach={() => setAttached(false)}
              onRecordNetwork={recordNetwork}
              onQueryNetworkLogs={handleQueryNetworkLogs}
              onGetResponseBody={handleGetResponseBody}
              onClearNetworkLogs={handleClearNetworkLogs}
            />
          )}

          {activeTab === 'codebase' && (
            <CodebaseExplorer
              selectedFileId={selectedFileId}
              onSelectFile={setSelectedFileId}
              onDownloadZip={downloadExtensionZip}
            />
          )}

          {activeTab === 'network' && (
            <NetworkInspectorView
              logs={networkLogs}
              ignoredStaticCount={ignoredStaticCount}
              onSimulateApiCall={handleSimulateApiCall}
              onSimulateStaticAsset={handleSimulateStaticAsset}
              onClearLogs={handleClearNetworkLogs}
            />
          )}

          {activeTab === 'setup' && (
            <SetupGuideView onDownloadZip={downloadExtensionZip} />
          )}
        </main>
      </div>
    </div>
  );
}
