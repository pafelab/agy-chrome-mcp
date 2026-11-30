# Antigravity Browser-Use Bridge (Chrome Manifest V3)

Complete Chrome Extension (Manifest V3) and local WebSocket Relay Server enabling the **Antigravity** AI Agent to control Chrome via Chrome DevTools Protocol (CDP), render an isolated Shadow DOM virtual cursor with Emergency Stop, and inspect XHR/Fetch network traffic.

## Folder Structure

```text
antigravity-chrome-bridge/
├── extension/
│   ├── manifest.json       # MV3 permissions (debugger, activeTab, scripting, tabs, storage, alarms)
│   ├── background.js       # WebSocket client (exponential backoff), CDP router, 100-entry network ring buffer
│   ├── content.js          # Isolated Shadow DOM cursor, click ripple, highlight box, Emergency Stop, DOM snapshot
│   ├── popup.html          # Dark-mode popup UI
│   └── popup.js            # Popup state sync, tab attach toggle, live XHR/Fetch mini-log
└── relay-server/
    ├── package.json        # Node.js ESM package with ws dependency
    ├── server.js           # WebSocket (ws://127.0.0.1:8765) + HTTP POST /rpc relay
    └── test-client.js      # Automated JSON-RPC verification client
```

## 1. Install Dependencies Once (No Need to Run a Separate Server)

```bash
cd relay-server
npm install
```

> **All-in-One Mode:** `mcp-server.js` now embeds the WebSocket server (`ws://127.0.0.1:8765`) directly inside the MCP process. When you open Antigravity, it starts the bridge automatically and Chrome connects right in—no separate terminal or HTTP RPC server needed.

## 2. Load the Chrome Extension (Unpacked)

1. Open Chrome and navigate to `chrome://extensions`.
2. Toggle **Developer mode** ON in the top-right corner.
3. Click **Load unpacked** and select the `extension/` directory.
4. Click the **Antigravity Bridge** toolbar icon: once Antigravity is open, status automatically switches to **Connected**. Click **Attach Active Tab** on any standard webpage.

## 3. Connect Antigravity (MCP Configuration)

Add `mcp-server.js` to your Antigravity MCP configuration (`mcp_config.json`):

```json
{
  "mcpServers": {
    "antigravity-browser": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/antigravity-chrome-bridge/relay-server/mcp-server.js"]
    }
  }
}
```

Refresh MCP Servers in Antigravity—all 14 browser-use tools are ready immediately.

## 4. Optional: Standalone HTTP / WebSocket Relay (For Custom Scripts or cURL)

If you are automating Chrome from outside Antigravity (e.g., cURL or `test-client.js`), you can still run `npm start` (`relay-server/server.js`) directly:

```bash
# Run the included WebSocket test client
cd relay-server
npm run test:client

# Or invoke any JSON-RPC command via HTTP
curl -X POST http://127.0.0.1:8765/rpc \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"getDOMSnapshot","params":{}}'

curl -X POST http://127.0.0.1:8765/rpc \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"clickSelector","params":{"selector":"button[type=submit]"}}'

curl -X POST http://127.0.0.1:8765/rpc \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":3,"method":"getNetworkLogs","params":{"filterUrl":"/api/"}}'
```
