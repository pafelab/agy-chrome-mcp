import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { COMMAND_SPECS } from '../lib/rpcProtocol';

interface SetupGuideViewProps {
  onDownloadZip: () => void;
}

const SERVER_CMD = `unzip antigravity-chrome-bridge.zip
cd antigravity-chrome-bridge/relay-server
npm install`;

const TEST_CURL = `curl -X POST http://127.0.0.1:8765/rpc \\
  -H "Content-Type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"getDOMSnapshot","params":{}}'`;

const TEST_CLIENT_CMD = `cd antigravity-chrome-bridge/relay-server
npm start # only needed for standalone cURL/script mode`;

const MCP_CONFIG_JSON = `{
  "mcpServers": {
    "antigravity-browser": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/antigravity-chrome-bridge/relay-server/mcp-server.js"]
    }
  }
}`;

export function SetupGuideView({ onDownloadZip }: SetupGuideViewProps) {
  const [copiedBlock, setCopiedBlock] = useState<string | null>(null);

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard fallback
    }
    setCopiedBlock(id);
    window.setTimeout(() => setCopiedBlock(null), 1600);
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-100">
            Setup, Architecture &amp; JSON-RPC Protocol
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Run the local relay server and load the unpacked Manifest V3 extension in Chrome in under two minutes.
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadZip}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Download Extension ZIP</span>
        </button>
      </div>

      {/* Bridge Flow Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            step: '01. Antigravity Agent',
            detail: 'Sends JSON-RPC 2.0 / MCP commands over WebSocket (ws://127.0.0.1:8765?role=agent) or HTTP POST /rpc.',
          },
          {
            step: '02. Local WebSocket Relay',
            detail: 'Correlates request IDs, enforces 30s timeouts, and forwards unsolicited disconnect events in real time.',
          },
          {
            step: '03. Chrome MV3 Extension',
            detail: 'Executes CDP commands via chrome.debugger, animates the Shadow DOM cursor, and buffers XHR/Fetch traffic.',
          },
        ].map((item) => (
          <div key={item.step} className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-1.5">
            <div className="font-display text-sm font-semibold text-slate-100">{item.step}</div>
            <p className="text-xs leading-relaxed text-slate-400">{item.detail}</p>
          </div>
        ))}
      </div>

      {/* Step-by-Step Setup Instructions */}
      <div className="space-y-6">
        <div className="space-y-2.5">
          <h2 className="font-display text-base font-semibold text-slate-100">
            1. Install Dependencies Once (No Separate Server Needed)
          </h2>
          <p className="text-sm text-slate-400">
            Unzip the bundle and install <code className="text-slate-200">ws</code> once. <code className="text-slate-200">mcp-server.js</code> runs the WebSocket server automatically inside Antigravity—you do not need to run <code className="text-slate-200">npm start</code> manually.
          </p>
          <div className="rounded-xl border border-slate-800 bg-[#0E131D] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800 bg-[#111827]">
              <span className="font-mono text-xs text-slate-400">Terminal</span>
              <button
                type="button"
                onClick={() => copyText('server', SERVER_CMD)}
                className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white"
              >
                {copiedBlock === 'server' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedBlock === 'server' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-4 font-mono text-xs text-slate-200 overflow-x-auto">{SERVER_CMD}</pre>
          </div>
        </div>

        <div className="space-y-2.5">
          <h2 className="font-display text-base font-semibold text-slate-100">
            2. Load the Chrome Extension (Manifest V3)
          </h2>
          <ol className="list-decimal list-inside space-y-2 text-sm text-slate-300">
            <li>Open <code className="text-slate-100">chrome://extensions</code> in Google Chrome.</li>
            <li>Enable <strong>Developer mode</strong> in the top-right toggle.</li>
            <li>Click <strong>Load unpacked</strong> and select the <code className="text-slate-100">extension/</code> folder.</li>
            <li>Open the <strong>Antigravity Bridge</strong> popup on any standard webpage and click <strong>Attach Active Tab</strong>.</li>
          </ol>
        </div>

        <div className="space-y-2.5">
          <h2 className="font-display text-base font-semibold text-slate-100">
            3. Connect Antigravity Directly (All-in-One MCP)
          </h2>
          <p className="text-sm text-slate-400">
            Add <code className="text-slate-200">relay-server/mcp-server.js</code> to your Antigravity <code className="text-slate-200">mcp_config.json</code> and refresh MCP servers. Antigravity spawns the embedded WebSocket server automatically and Chrome connects right in.
          </p>
          <div className="rounded-xl border border-slate-800 bg-[#0E131D] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800 bg-[#111827]">
              <span className="font-mono text-xs text-slate-400">mcp_config.json</span>
              <button
                type="button"
                onClick={() => copyText('mcp', MCP_CONFIG_JSON)}
                className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white"
              >
                {copiedBlock === 'mcp' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedBlock === 'mcp' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-4 font-mono text-xs text-slate-200 overflow-x-auto">{MCP_CONFIG_JSON}</pre>
          </div>
        </div>

        <div className="space-y-2.5">
          <h2 className="font-display text-base font-semibold text-slate-100">
            4. Test End-to-End Commands
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-[#0E131D] overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800 bg-[#111827]">
                <span className="font-mono text-xs text-slate-400">HTTP JSON-RPC (cURL)</span>
                <button
                  type="button"
                  onClick={() => copyText('curl', TEST_CURL)}
                  className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white"
                >
                  {copiedBlock === 'curl' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedBlock === 'curl' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="p-4 font-mono text-xs text-slate-200 overflow-x-auto">{TEST_CURL}</pre>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0E131D] overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800 bg-[#111827]">
                <span className="font-mono text-xs text-slate-400">WebSocket Verification Client</span>
                <button
                  type="button"
                  onClick={() => copyText('client', TEST_CLIENT_CMD)}
                  className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white"
                >
                  {copiedBlock === 'client' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedBlock === 'client' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="p-4 font-mono text-xs text-slate-200 overflow-x-auto">{TEST_CLIENT_CMD}</pre>
            </div>
          </div>
        </div>
      </div>

      {/* Complete Method Reference Table */}
      <div className="space-y-3">
        <h2 className="font-display text-base font-semibold text-slate-100">
          JSON-RPC 2.0 / MCP Command Reference
        </h2>
        <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0F1522] border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Method Signature</th>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 font-medium">Behavior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {COMMAND_SPECS.map((spec) => (
                  <tr key={spec.method} className="hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-medium text-blue-300 whitespace-nowrap">
                      {spec.signature}
                    </td>
                    <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap">{spec.category}</td>
                    <td className="py-2.5 px-4 text-slate-300">{spec.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
