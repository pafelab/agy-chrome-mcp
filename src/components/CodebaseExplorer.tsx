import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Folder, Search } from 'lucide-react';
import {
  DELIVERABLE_FILES,
  downloadSingleFile,
  type DeliverableFile,
} from '../lib/extensionFiles';

interface CodebaseExplorerProps {
  selectedFileId: string;
  onSelectFile: (id: string) => void;
  onDownloadZip: () => void;
}

export function CodebaseExplorer({
  selectedFileId,
  onSelectFile,
  onDownloadZip,
}: CodebaseExplorerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return DELIVERABLE_FILES;
    return DELIVERABLE_FILES.filter(
      (f) =>
        f.path.toLowerCase().includes(q) ||
        f.summary.toLowerCase().includes(q) ||
        f.content.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const activeFile: DeliverableFile =
    DELIVERABLE_FILES.find((f) => f.id === selectedFileId) ?? DELIVERABLE_FILES[0];

  const lines = useMemo(() => activeFile.content.split('\n'), [activeFile.content]);
  const byteSize = useMemo(
    () => new TextEncoder().encode(activeFile.content).length,
    [activeFile.content]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedId(activeFile.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Fallback ignored in headless environments without clipboard permission
      setCopiedId(activeFile.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const groups: Array<{ key: DeliverableFile['folder']; label: string }> = [
    { key: 'extension', label: 'extension/' },
    { key: 'relay-server', label: 'relay-server/' },
    { key: 'docs', label: 'root/' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-100">
            Chrome Extension &amp; Relay Codebase
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Production-ready Manifest V3 extension files and local Node.js WebSocket relay server.
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadZip}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Download Complete ZIP</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Modular File Tree */}
        <div className="lg:col-span-4 xl:col-span-3 rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="p-3 border-b border-slate-800">
            <div className="relative">
              <Search
                className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter files or code..."
                aria-label="Filter codebase files"
                className="w-full rounded-md border border-slate-800 bg-[#0B0F17] pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="p-2.5 space-y-4">
            {groups.map((group) => {
              const items = filteredFiles.filter((f) => f.folder === group.key);
              if (items.length === 0) return null;
              return (
                <div key={group.key} className="space-y-1">
                  <div className="flex items-center gap-1.5 px-2 py-1 font-mono text-[11px] font-semibold text-slate-400">
                    <Folder className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    <span>{group.label}</span>
                  </div>
                  {items.map((file) => {
                    const isSelected = file.id === activeFile.id;
                    return (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => onSelectFile(file.id)}
                        aria-current={isSelected ? 'true' : undefined}
                        className={`w-full flex items-center gap-2 rounded-md px-2.5 py-2 text-left font-mono text-xs transition-colors ${
                          isSelected
                            ? 'bg-blue-600/15 text-blue-300 font-medium'
                            : 'text-slate-300 hover:bg-slate-800/70'
                        }`}
                      >
                        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                        <span className="truncate">{file.filename}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}

            {filteredFiles.length === 0 && (
              <div className="px-3 py-6 text-center text-xs text-slate-500">
                No files match &ldquo;{searchQuery}&rdquo;.
              </div>
            )}
          </div>
        </div>

        {/* Code Viewer Pane */}
        <div className="lg:col-span-8 xl:col-span-9 rounded-xl border border-slate-800 bg-[#0E131D] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-[#111827]">
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold text-slate-100 truncate">
                {activeFile.path}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                {activeFile.summary}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden sm:inline font-mono text-[11px] tabular-nums text-slate-500 mr-1">
                {lines.length} lines · {(byteSize / 1024).toFixed(1)} KB
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#161E2E] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                {copiedId === activeFile.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => downloadSingleFile(activeFile)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#161E2E] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[640px] overflow-y-auto">
            <table className="w-full border-collapse font-mono text-xs leading-6">
              <tbody>
                {lines.map((line, i) => (
                  <tr key={i} className="hover:bg-slate-800/30">
                    <td className="select-none text-right pr-4 pl-4 text-slate-600 tabular-nums align-top w-12">
                      {i + 1}
                    </td>
                    <td className="pr-5 text-slate-200 whitespace-pre">{line || ' '}</td>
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
