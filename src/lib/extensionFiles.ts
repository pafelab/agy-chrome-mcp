import manifestRaw from '../../extension/manifest.json?raw';
import backgroundRaw from '../../extension/background.js?raw';
import contentRaw from '../../extension/content.js?raw';
import popupHtmlRaw from '../../extension/popup.html?raw';
import popupJsRaw from '../../extension/popup.js?raw';
import readmeRaw from '../../extension/README.md?raw';
import serverJsRaw from '../../relay-server/server.js?raw';
import mcpServerJsRaw from '../../relay-server/mcp-server.js?raw';
import serverPkgRaw from '../../relay-server/package.json?raw';
import testClientRaw from '../../relay-server/test-client.js?raw';
import { buildZipArchive } from './zipBuilder';

export interface DeliverableFile {
  id: string;
  folder: 'extension' | 'relay-server' | 'docs';
  path: string;
  filename: string;
  language: 'json' | 'javascript' | 'html' | 'markdown';
  summary: string;
  content: string;
}

export const DELIVERABLE_FILES: DeliverableFile[] = [
  {
    id: 'manifest',
    folder: 'extension',
    path: 'extension/manifest.json',
    filename: 'manifest.json',
    language: 'json',
    summary: 'Manifest V3 configuration with debugger, scripting, tabs, activeTab, storage, and alarms permissions.',
    content: manifestRaw,
  },
  {
    id: 'background',
    folder: 'extension',
    path: 'extension/background.js',
    filename: 'background.js',
    language: 'javascript',
    summary: 'MV3 Service Worker managing WebSocket exponential backoff, CDP sessions, JSON-RPC routing, and 100-entry XHR/Fetch ring buffer.',
    content: backgroundRaw,
  },
  {
    id: 'content',
    folder: 'extension',
    path: 'extension/content.js',
    filename: 'content.js',
    language: 'javascript',
    summary: 'Isolated Shadow DOM virtual cursor, cubic-bezier transitions, click ripples, bounding-box highlighter, Emergency Stop pill, and DOM snapshotter.',
    content: contentRaw,
  },
  {
    id: 'popup-html',
    folder: 'extension',
    path: 'extension/popup.html',
    filename: 'popup.html',
    language: 'html',
    summary: 'Minimalist dark-mode extension popup layout for WebSocket status, tab attach controls, and API mini-log.',
    content: popupHtmlRaw,
  },
  {
    id: 'popup-js',
    folder: 'extension',
    path: 'extension/popup.js',
    filename: 'popup.js',
    language: 'javascript',
    summary: 'Popup controller synchronizing live WebSocket telemetry, debugger attach/detach toggle, and intercepted XHR/Fetch list.',
    content: popupJsRaw,
  },
  {
    id: 'server-js',
    folder: 'relay-server',
    path: 'relay-server/server.js',
    filename: 'server.js',
    language: 'javascript',
    summary: 'Local Node.js WebSocket (ws://127.0.0.1:8765) and HTTP POST /rpc relay server bridging Antigravity to Chrome.',
    content: serverJsRaw,
  },
  {
    id: 'mcp-server-js',
    folder: 'relay-server',
    path: 'relay-server/mcp-server.js',
    filename: 'mcp-server.js',
    language: 'javascript',
    summary: 'All-in-One MCP stdio + embedded WebSocket server (ws://127.0.0.1:8765) spawned directly by Antigravity—no separate RPC server needed.',
    content: mcpServerJsRaw,
  },
  {
    id: 'server-pkg',
    folder: 'relay-server',
    path: 'relay-server/package.json',
    filename: 'package.json',
    language: 'json',
    summary: 'Node.js ESM package manifest for the local relay server and test client.',
    content: serverPkgRaw,
  },
  {
    id: 'test-client',
    folder: 'relay-server',
    path: 'relay-server/test-client.js',
    filename: 'test-client.js',
    language: 'javascript',
    summary: 'Automated end-to-end WebSocket JSON-RPC test script verifying tab info, DOM snapshot, and network logs.',
    content: testClientRaw,
  },
  {
    id: 'readme',
    folder: 'docs',
    path: 'README.md',
    filename: 'README.md',
    language: 'markdown',
    summary: 'Setup, Chrome unpacked loading, and cURL / WebSocket testing guide.',
    content: readmeRaw,
  },
];

export function downloadSingleFile(file: DeliverableFile): void {
  const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadExtensionZip(): void {
  const zipBytes = buildZipArchive(
    DELIVERABLE_FILES.map((file) => ({
      path: `antigravity-chrome-bridge/${file.path}`,
      content: file.content,
    }))
  );
  const blob = new Blob([zipBytes.slice().buffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'antigravity-chrome-bridge.zip';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
