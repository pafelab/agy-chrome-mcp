import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Play, RotateCw, Square, Terminal } from 'lucide-react';
import { COMMAND_SPECS, validateRpcPayload, type AntigravityMethod } from '../lib/rpcProtocol';
import type { NetworkLogEntry, NetworkResourceType } from '../lib/ringBuffer';
import { ExtensionPopupPreview, type WsConnectionState } from './ExtensionPopupPreview';
import { SandboxTargetPage, type SandboxInvoice } from './SandboxTargetPage';
import {
  ShadowCursorOverlay,
  type HighlightRect,
  type RippleEvent,
} from './ShadowCursorOverlay';

interface RpcTranscriptItem {
  id: number;
  direction: 'request' | 'response' | 'event';
  method?: string;
  timestamp: string;
  payload: string;
  isError?: boolean;
}

interface LiveSimulatorProps {
  wsUrl: string;
  wsStatus: WsConnectionState;
  reconnectAttempt: number;
  nextBackoffMs: number | null;
  attached: boolean;
  networkLogs: NetworkLogEntry[];
  onChangeWsUrl: (url: string) => void;
  onToggleWsSimulation: () => void;
  onToggleAttach: () => void;
  onForceDetach: (reason: string) => void;
  onRecordNetwork: (input: {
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
  }) => NetworkLogEntry | null;
  onQueryNetworkLogs: (filterUrl: string) => {
    totalCaptured: number;
    matched: number;
    logs: NetworkLogEntry[];
  };
  onGetResponseBody: (requestId: string) => unknown;
  onClearNetworkLogs: () => void;
}

const INITIAL_INVOICES: SandboxInvoice[] = [
  { id: 'INV-4091', customer: 'finance@helios.dev', plan: 'Enterprise', amount: '4800', status: 'Paid' },
  { id: 'INV-4090', customer: 'ap@kestrel.co', plan: 'Growth', amount: '1600', status: 'Pending' },
  { id: 'INV-4089', customer: 'ops@veridian.ai', plan: 'Starter', amount: '490', status: 'Paid' },
];

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Aborted by Emergency Stop'));
      return;
    }
    const t = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(t);
      reject(new Error('Aborted by Emergency Stop'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function buildElementCssSelector(el: Element): string {
  if (el.id) return `#${el.id}`;
  const name = el.getAttribute('name');
  if (name) return `${el.tagName.toLowerCase()}[name="${name}"]`;
  return el.tagName.toLowerCase();
}

function buildElementXPath(el: Element, root: Element): string {
  if (el.id) return `//*[@id="${el.id}"]`;
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && node !== root) {
    const tag = node.tagName.toLowerCase();
    const parent: Element | null = node.parentElement;
    if (!parent) break;
    const sameTag = Array.from(parent.children).filter((c) => c.tagName === node!.tagName);
    const idx = sameTag.indexOf(node) + 1;
    parts.unshift(sameTag.length > 1 ? `${tag}[${idx}]` : tag);
    node = parent;
  }
  return '//' + parts.join('/');
}

export function LiveSimulator({
  wsUrl,
  wsStatus,
  reconnectAttempt,
  nextBackoffMs,
  attached,
  networkLogs,
  onChangeWsUrl,
  onToggleWsSimulation,
  onToggleAttach,
  onForceDetach,
  onRecordNetwork,
  onQueryNetworkLogs,
  onGetResponseBody,
  onClearNetworkLogs,
}: LiveSimulatorProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(1);
  const rippleIdRef = useRef(1);

  const [history, setHistory] = useState<Array<'/invoices' | '/customers' | '/webhooks'>>(['/invoices']);
  const [historyIndex, setHistoryIndex] = useState(0);
  const currentPath = history[historyIndex];
  const currentUrl = `https://console.acorncloud.dev${currentPath}`;

  const [invoices, setInvoices] = useState<SandboxInvoice[]>(INITIAL_INVOICES);
  const [cursorX, setCursorX] = useState(260);
  const [cursorY, setCursorY] = useState(140);
  const [cursorVisible, setCursorVisible] = useState(false);
  const [highlight, setHighlight] = useState<HighlightRect | null>(null);
  const [ripples, setRipples] = useState<RippleEvent[]>([]);
  const [statusLabel, setStatusLabel] = useState('Ready');
  const [isRunning, setIsRunning] = useState(false);

  const [selectedMethod, setSelectedMethod] = useState<AntigravityMethod>('getDOMSnapshot');
  const [paramsText, setParamsText] = useState('{}');
  const [paramsError, setParamsError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<RpcTranscriptItem[]>([]);

  const appendTranscript = useCallback(
    (direction: RpcTranscriptItem['direction'], payload: unknown, method?: string, isError = false) => {
      const item: RpcTranscriptItem = {
        id: seqRef.current++,
        direction,
        method,
        timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
        payload: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
        isError,
      };
      setTranscript((prev) => [item, ...prev].slice(0, 20));
    },
    []
  );

  const navigatePath = useCallback(
    (nextPath: '/invoices' | '/customers' | '/webhooks') => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        return [...sliced, nextPath];
      });
      setHistoryIndex((idx) => idx + 1);

      // Fire realistic Fetch + ignored static CSS to demonstrate filtering
      onRecordNetwork({
        url: `https://console.acorncloud.dev/assets/bundle-${nextPath.slice(1)}.css`,
        method: 'GET',
        resourceType: 'Stylesheet',
        status: 200,
        statusText: 'OK',
        durationMs: 12,
      });
      onRecordNetwork({
        url: `https://api.acorncloud.dev/v2${nextPath}`,
        method: 'GET',
        resourceType: 'Fetch',
        status: 200,
        statusText: 'OK',
        requestHeaders: { Accept: 'application/json', 'X-Client': 'acorn-web' },
        responseHeaders: { 'content-type': 'application/json', 'cache-control': 'no-store' },
        responseBody: JSON.stringify({ path: nextPath, synced: true, timestamp: new Date().toISOString() }, null, 2),
        durationMs: 42 + Math.floor(Math.random() * 45),
      });
    },
    [historyIndex, onRecordNetwork]
  );

  const handleCreateInvoice = useCallback(
    (customerEmail: string, plan: string, amount: string) => {
      const nextId = `INV-${4092 + invoices.length}`;
      const newInv: SandboxInvoice = {
        id: nextId,
        customer: customerEmail,
        plan,
        amount,
        status: 'Pending',
      };
      setInvoices((prev) => [newInv, ...prev]);

      const payload = JSON.stringify({ customerEmail, plan, amountUsd: Number(amount) || 2400 });
      onRecordNetwork({
        url: 'https://api.acorncloud.dev/v2/invoices',
        method: 'POST',
        resourceType: 'Fetch',
        status: 201,
        statusText: 'Created',
        requestHeaders: { 'Content-Type': 'application/json', Authorization: 'Bearer tok_live_***' },
        requestPayload: payload,
        responseHeaders: { 'content-type': 'application/json', 'x-request-id': `req_${nextId}` },
        responseBody: JSON.stringify({ invoice: newInv, webhookDispatched: true }, null, 2),
        durationMs: 84 + Math.floor(Math.random() * 50),
      });
    },
    [invoices.length, onRecordNetwork]
  );

  const handleSyncBilling = useCallback(() => {
    onRecordNetwork({
      url: `https://api.acorncloud.dev/v2${currentPath}?sync=true`,
      method: 'GET',
      resourceType: 'XHR',
      status: 200,
      statusText: 'OK',
      requestHeaders: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      responseHeaders: { 'content-type': 'application/json', 'x-ratelimit-remaining': '98' },
      responseBody: JSON.stringify(
        {
          endpoint: currentPath,
          recordCount: invoices.length,
          currency: 'USD',
          syncedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      durationMs: 63 + Math.floor(Math.random() * 38),
    });
  }, [currentPath, invoices.length, onRecordNetwork]);

  const handleEmergencyStop = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsRunning(false);
    setHighlight(null);
    setCursorVisible(false);
    setStatusLabel('Stopped');
    onForceDetach('Emergency Stop triggered by user');
    appendTranscript(
      'event',
      { jsonrpc: '2.0', method: 'agent.detached', params: { reason: 'Emergency Stop triggered by user' } },
      'agent.detached',
      true
    );
  }, [appendTranscript, onForceDetach]);

  const spawnRippleAt = useCallback((x: number, y: number) => {
    const id = rippleIdRef.current++;
    setRipples((prev) => [...prev.slice(-6), { id, x, y }]);
  }, []);

  const captureDomSnapshotFromSandbox = useCallback(() => {
    const container = viewportRef.current;
    if (!container) return { elements: [], interactiveCount: 0 };
    const containerRect = container.getBoundingClientRect();
    const nodes = Array.from(
      container.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea')
    );

    const elements = nodes.map((el, index) => {
      const r = el.getBoundingClientRect();
      const left = Math.round(r.left - containerRect.left);
      const top = Math.round(r.top - containerRect.top);
      const width = Math.round(r.width);
      const height = Math.round(r.height);
      const attrs: Record<string, string> = {};
      for (const attr of ['id', 'name', 'type', 'placeholder', 'href']) {
        const val = el.getAttribute(attr);
        if (val !== null) attrs[attr] = val;
      }
      return {
        index,
        tag: el.tagName.toLowerCase(),
        text: (el.textContent || el.getAttribute('placeholder') || el.tagName).trim().slice(0, 60),
        cssSelector: buildElementCssSelector(el),
        xpath: buildElementXPath(el, container),
        attributes: attrs,
        rect: {
          x: left,
          y: top,
          width,
          height,
          centerX: Math.round(left + width / 2),
          centerY: Math.round(top + height / 2),
        },
      };
    });

    return {
      url: currentUrl,
      title: `Acorn Cloud Billing — ${currentPath.slice(1)}`,
      viewport: {
        width: Math.round(containerRect.width),
        height: Math.round(containerRect.height),
      },
      interactiveCount: elements.length,
      elements,
    };
  }, [currentPath, currentUrl]);

  const executeSingleCommand = useCallback(
    async (
      method: AntigravityMethod,
      params: Record<string, unknown>,
      signal?: AbortSignal
    ): Promise<unknown> => {
      if (wsStatus !== 'connected') {
        throw new Error('WebSocket relay disconnected. Reconnect before dispatching commands.');
      }
      if (!attached && method !== 'getCurrentTabInfo' && method !== 'getNetworkLogs' && method !== 'clearNetworkLogs') {
        throw new Error('Debugger is detached. Attach active tab first.');
      }

      const container = viewportRef.current;

      switch (method) {
        case 'getCurrentTabInfo':
          return {
            tabId: 104,
            url: currentUrl,
            title: `Acorn Cloud Billing — ${currentPath.slice(1)}`,
            attached,
            viewport: container
              ? { width: Math.round(container.clientWidth), height: Math.round(container.clientHeight) }
              : { width: 800, height: 470 },
          };

        case 'navigate': {
          const rawUrl = String(params.url || '');
          setStatusLabel(`Navigating to ${rawUrl}`);
          await sleepAbortable(320, signal);
          if (rawUrl.includes('customers')) navigatePath('/customers');
          else if (rawUrl.includes('webhooks')) navigatePath('/webhooks');
          else navigatePath('/invoices');
          setStatusLabel('Ready');
          return { navigated: true, url: rawUrl };
        }

        case 'reload': {
          setStatusLabel('Reloading page...');
          await sleepAbortable(300, signal);
          handleSyncBilling();
          setStatusLabel('Ready');
          return { reloaded: true, url: currentUrl };
        }

        case 'goBack': {
          if (historyIndex > 0) {
            setStatusLabel('Navigating back...');
            await sleepAbortable(260, signal);
            setHistoryIndex((i) => Math.max(0, i - 1));
            setStatusLabel('Ready');
            return { navigatedBack: true, path: history[historyIndex - 1] };
          }
          return { navigatedBack: false, reason: 'Already at earliest history entry' };
        }

        case 'getDOMSnapshot': {
          setStatusLabel('Capturing DOM snapshot...');
          await sleepAbortable(180, signal);
          const snap = captureDomSnapshotFromSandbox();
          setStatusLabel('Ready');
          return snap;
        }

        case 'captureScreenshot': {
          setStatusLabel('Capturing viewport screenshot...');
          await sleepAbortable(220, signal);
          setStatusLabel('Ready');
          return {
            format: params.format === 'jpeg' ? 'jpeg' : 'png',
            viewport: container
              ? { width: Math.round(container.clientWidth), height: Math.round(container.clientHeight) }
              : { width: 800, height: 470 },
            capturedAt: new Date().toISOString(),
            dataUrlPrefix: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg...',
          };
        }

        case 'hover': {
          const x = Number(params.x);
          const y = Number(params.y);
          setStatusLabel(`Hovering (${Math.round(x)}, ${Math.round(y)})`);
          setCursorVisible(true);
          setCursorX(x);
          setCursorY(y);
          await sleepAbortable(420, signal);
          setStatusLabel('Ready');
          return { hovered: true, x, y };
        }

        case 'click': {
          const x = Number(params.x);
          const y = Number(params.y);
          setStatusLabel(`Clicking (${Math.round(x)}, ${Math.round(y)})`);
          setCursorVisible(true);
          setCursorX(x);
          setCursorY(y);
          await sleepAbortable(400, signal);
          spawnRippleAt(x, y);
          await sleepAbortable(240, signal);
          setStatusLabel('Ready');
          return { clicked: true, x, y };
        }

        case 'clickSelector': {
          const selector = String(params.selector || '');
          const el = container?.querySelector(selector) as HTMLElement | null;
          if (!el || !container) {
            throw new Error(`Element not found for selector: ${selector}`);
          }
          const cRect = container.getBoundingClientRect();
          const eRect = el.getBoundingClientRect();
          const left = eRect.left - cRect.left;
          const top = eRect.top - cRect.top;
          const cx = left + eRect.width / 2;
          const cy = top + eRect.height / 2;
          const label = (el.textContent || selector).trim().slice(0, 32);

          setStatusLabel(`Clicking ${label}...`);
          setHighlight({ left, top, width: eRect.width, height: eRect.height, label: selector });
          setCursorVisible(true);
          setCursorX(cx);
          setCursorY(cy);
          await sleepAbortable(440, signal);
          spawnRippleAt(cx, cy);
          el.click();
          await sleepAbortable(260, signal);
          setHighlight(null);
          setStatusLabel('Ready');
          return { clicked: true, selector, x: Math.round(cx), y: Math.round(cy) };
        }

        case 'type': {
          const selector = String(params.selector || '');
          const text = String(params.text || '');
          const delayMs = Math.min(140, Math.max(15, Number(params.delayMs ?? 40)));
          const el = container?.querySelector(selector) as HTMLInputElement | null;
          if (!el || !container) {
            throw new Error(`Input not found for selector: ${selector}`);
          }
          const cRect = container.getBoundingClientRect();
          const eRect = el.getBoundingClientRect();
          const left = eRect.left - cRect.left;
          const top = eRect.top - cRect.top;
          const cx = left + eRect.width / 2;
          const cy = top + eRect.height / 2;

          setStatusLabel(`Typing into ${selector}...`);
          setHighlight({ left, top, width: eRect.width, height: eRect.height, label: selector });
          setCursorVisible(true);
          setCursorX(cx);
          setCursorY(cy);
          await sleepAbortable(420, signal);
          spawnRippleAt(cx, cy);
          el.focus();

          // React controlled input value setter
          const nativeSetter = Object.getOwnPropertyDescriptor(
            window.HTMLInputElement.prototype,
            'value'
          )?.set;
          let typedSoFar = '';
          for (const char of text) {
            if (signal?.aborted) throw new Error('Aborted by Emergency Stop');
            typedSoFar += char;
            nativeSetter?.call(el, typedSoFar);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            await sleepAbortable(delayMs, signal);
          }

          await sleepAbortable(180, signal);
          setHighlight(null);
          setStatusLabel('Ready');
          return { typed: true, selector, length: text.length };
        }

        case 'scroll': {
          const deltaX = Number(params.deltaX ?? 0);
          const deltaY = Number(params.deltaY ?? 220);
          setStatusLabel(`Scrolling (${deltaX}, ${deltaY})...`);
          container?.scrollBy({ left: deltaX, top: deltaY, behavior: 'smooth' });
          await sleepAbortable(300, signal);
          setStatusLabel('Ready');
          return { scrolled: true, deltaX, deltaY };
        }

        case 'getNetworkLogs': {
          const filterUrl = typeof params.filterUrl === 'string' ? params.filterUrl : '';
          return onQueryNetworkLogs(filterUrl);
        }

        case 'getResponseBody': {
          const requestId = String(params.requestId || '');
          const body = onGetResponseBody(requestId);
          if (!body) throw new Error(`No network entry found for requestId: ${requestId}`);
          return body;
        }

        case 'clearNetworkLogs': {
          onClearNetworkLogs();
          return { cleared: true, count: 0 };
        }
      }
    },
    [
      attached,
      captureDomSnapshotFromSandbox,
      currentPath,
      currentUrl,
      handleSyncBilling,
      history,
      historyIndex,
      navigatePath,
      onClearNetworkLogs,
      onGetResponseBody,
      onQueryNetworkLogs,
      spawnRippleAt,
      wsStatus,
    ]
  );

  const runCommandFromConsole = async () => {
    setParamsError(null);
    let parsedParams: Record<string, unknown> = {};
    try {
      parsedParams = paramsText.trim() ? JSON.parse(paramsText) : {};
    } catch {
      setParamsError('Params must be valid JSON.');
      return;
    }

    const rpcId = seqRef.current++;
    const payload = { jsonrpc: '2.0', id: rpcId, method: selectedMethod, params: parsedParams };
    const validation = validateRpcPayload(payload);
    if (!validation.valid || !validation.request) {
      setParamsError(validation.error?.message || 'Invalid JSON-RPC request');
      return;
    }

    appendTranscript('request', payload, selectedMethod);
    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);

    try {
      const result = await executeSingleCommand(
        validation.request.method,
        validation.request.params,
        controller.signal
      );
      appendTranscript('response', { jsonrpc: '2.0', id: rpcId, result }, selectedMethod);
    } catch (err) {
      appendTranscript(
        'response',
        {
          jsonrpc: '2.0',
          id: rpcId,
          error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
        },
        selectedMethod,
        true
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsRunning(false);
    }
  };

  const runDemoSequence = async () => {
    if (isRunning) return;
    if (!attached) onToggleAttach();
    if (currentPath !== '/invoices') {
      navigatePath('/invoices');
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);

    const steps: Array<{ method: AntigravityMethod; params: Record<string, unknown> }> = [
      { method: 'getDOMSnapshot', params: {} },
      { method: 'type', params: { selector: '#customer-email', text: 'billing@northstar.io', delayMs: 38 } },
      { method: 'clickSelector', params: { selector: '#create-invoice-btn' } },
      { method: 'clickSelector', params: { selector: '#sync-billing-btn' } },
      { method: 'getNetworkLogs', params: { filterUrl: '/v2/' } },
    ];

    try {
      for (const step of steps) {
        const rpcId = seqRef.current++;
        appendTranscript('request', { jsonrpc: '2.0', id: rpcId, method: step.method, params: step.params }, step.method);
        const result = await executeSingleCommand(step.method, step.params, controller.signal);
        appendTranscript('response', { jsonrpc: '2.0', id: rpcId, result }, step.method);
        await sleepAbortable(220, controller.signal);
      }
    } catch (err) {
      appendTranscript(
        'response',
        {
          jsonrpc: '2.0',
          error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
        },
        'sequence',
        true
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsRunning(false);
    }
  };

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleSelectMethod = (method: AntigravityMethod) => {
    setSelectedMethod(method);
    setParamsError(null);
    const spec = COMMAND_SPECS.find((s) => s.method === method);
    if (spec) {
      if (method === 'getResponseBody' && networkLogs.length > 0) {
        setParamsText(JSON.stringify({ requestId: networkLogs[0].requestId }, null, 2));
      } else {
        setParamsText(JSON.stringify(spec.sampleParams, null, 2));
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Intro Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-100">
            Browser-Use Bridge Simulator
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Dispatch JSON-RPC commands to watch the isolated Shadow DOM cursor, click ripples, bounding boxes, and XHR/Fetch capture live.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {isRunning ? (
            <button
              type="button"
              onClick={handleEmergencyStop}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors whitespace-nowrap"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>Emergency Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={runDemoSequence}
              disabled={wsStatus !== 'connected'}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>Run Demo Sequence</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split: Simulated Chrome Tab (Left) + Live Extension Popup (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          {/* Simulated Chrome Address Bar */}
          <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-slate-800 bg-[#0F1522]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Navigate back in sandbox"
                disabled={historyIndex === 0}
                onClick={() => setHistoryIndex((i) => Math.max(0, i - 1))}
                className="p-1.5 rounded text-slate-400 hover:bg-slate-800 hover:text-slate-200 disabled:opacity-35"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Reload sandbox tab"
                onClick={handleSyncBilling}
                className="p-1.5 rounded text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex-1 min-w-0 rounded-md border border-slate-800 bg-[#0B0F17] px-3 py-1 font-mono text-xs text-slate-300 truncate">
              {currentUrl}
            </div>

            <div className="hidden sm:flex items-center gap-2 text-xs font-medium whitespace-nowrap">
              <span
                className={`h-2 w-2 rounded-full ${attached ? 'bg-emerald-500' : 'bg-slate-600'}`}
                aria-hidden="true"
              />
              <span className={attached ? 'text-emerald-400' : 'text-slate-400'}>
                {attached ? 'CDP Attached' : 'Detached'}
              </span>
            </div>
          </div>

          {/* Sandbox Viewport with Real Shadow DOM Cursor Overlay */}
          <div ref={viewportRef} className="relative overflow-hidden">
            <SandboxTargetPage
              currentPath={currentPath}
              onNavigatePath={navigatePath}
              invoices={invoices}
              onCreateInvoice={handleCreateInvoice}
              onSyncBilling={handleSyncBilling}
            />
            <ShadowCursorOverlay
              cursorX={cursorX}
              cursorY={cursorY}
              cursorVisible={cursorVisible}
              highlight={highlight}
              ripples={ripples}
              statusActive={attached}
              statusLabel={statusLabel}
              onEmergencyStop={handleEmergencyStop}
            />
          </div>
        </div>

        {/* Docked Live Extension Popup */}
        <div className="xl:col-span-4 space-y-4">
          <ExtensionPopupPreview
            wsUrl={wsUrl}
            wsStatus={wsStatus}
            reconnectAttempt={reconnectAttempt}
            nextBackoffMs={nextBackoffMs}
            attached={attached}
            tabTitle={`Acorn Cloud Billing — ${currentPath.slice(1)}`}
            tabUrl={currentUrl}
            logs={networkLogs}
            onChangeWsUrl={onChangeWsUrl}
            onToggleWsSimulation={onToggleWsSimulation}
            onToggleAttach={onToggleAttach}
            onEmergencyStop={handleEmergencyStop}
            onClearLogs={onClearNetworkLogs}
          />
        </div>
      </div>

      {/* JSON-RPC Command Console & Wire Transcript */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Terminal className="h-4 w-4 text-blue-400" aria-hidden="true" />
            <span>JSON-RPC Command Dispatcher</span>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rpc-method-select" className="block text-xs font-medium text-slate-400">
              Agent Command
            </label>
            <select
              id="rpc-method-select"
              value={selectedMethod}
              onChange={(e) => handleSelectMethod(e.target.value as AntigravityMethod)}
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {COMMAND_SPECS.map((spec) => (
                <option key={spec.method} value={spec.method}>
                  {spec.signature} — {spec.category}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rpc-params-input" className="block text-xs font-medium text-slate-400">
              Parameters (JSON)
            </label>
            <textarea
              id="rpc-params-input"
              rows={4}
              value={paramsText}
              onChange={(e) => setParamsText(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] p-3 font-mono text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            />
            {paramsError && (
              <div className="text-xs text-red-400" role="alert">
                {paramsError}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={runCommandFromConsole}
            disabled={isRunning}
            className="w-full rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
          >
            Dispatch JSON-RPC Command
          </button>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
            <span className="text-sm font-semibold text-slate-100">
              Wire Transcript (WebSocket JSON-RPC 2.0)
            </span>
            <button
              type="button"
              onClick={() => setTranscript([])}
              className="text-xs text-slate-400 hover:text-slate-200 transition-colors"
            >
              Clear Output
            </button>
          </div>

          <div
            data-testid="rpc-transcript"
            className="flex-1 p-4 space-y-3 max-h-[285px] overflow-y-auto font-mono text-xs"
          >
            {transcript.length === 0 ? (
              <div className="py-10 text-center font-sans text-xs text-slate-500">
                Dispatch a command or click Run Demo Sequence to inspect live JSON-RPC payloads.
              </div>
            ) : (
              transcript.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span
                      className={
                        item.isError
                          ? 'text-red-400 font-semibold'
                          : item.direction === 'request'
                            ? 'text-blue-400 font-semibold'
                            : 'text-emerald-400 font-semibold'
                      }
                    >
                      {item.direction === 'request'
                        ? `→ Agent Request (${item.method})`
                        : item.direction === 'event'
                          ? `⚡ Event (${item.method})`
                          : `← Extension Response (${item.method})`}
                    </span>
                    <span className="text-slate-500">{item.timestamp}</span>
                  </div>
                  <pre className="text-[11.5px] leading-relaxed text-slate-300 overflow-x-auto max-h-44">
                    {item.payload}
                  </pre>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
