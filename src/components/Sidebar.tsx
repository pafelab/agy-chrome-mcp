import { Code2, Download, Activity, Play, BookOpen, X } from 'lucide-react';

export type WorkspaceTab = 'simulator' | 'codebase' | 'network' | 'setup';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onDownloadZip: () => void;
  networkCount: number;
  fileCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: typeof Play;
}> = [
  { id: 'simulator', label: 'Live Simulator', icon: Play },
  { id: 'codebase', label: 'Extension Codebase', icon: Code2 },
  { id: 'network', label: 'Network Inspector', icon: Activity },
  { id: 'setup', label: 'Setup & Protocol', icon: BookOpen },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  onDownloadZip,
  networkCount,
  fileCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-[#0F141F] border-r border-slate-800/90">
      <div className="flex h-14 items-center justify-between px-5 border-b border-slate-800/90">
        <span className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap">
          Antigravity
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Primary workspaces" className="flex-1 px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const trailingCount =
            item.id === 'network'
              ? networkCount
              : item.id === 'codebase'
                ? fileCount
                : null;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500 ${
                isActive
                  ? 'bg-blue-600/15 text-blue-300'
                  : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {trailingCount !== null && (
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  {trailingCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/90 space-y-3">
        <div className="text-xs text-slate-400 space-y-1">
          <div className="text-slate-300 font-medium">Manifest V3 Bridge</div>
          <div className="font-mono text-[11px] text-slate-500">
            CDP 1.3 · WS Relay · {fileCount} files
          </div>
        </div>
        <button
          type="button"
          onClick={onDownloadZip}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Download ZIP</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[248px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[82vw] h-full">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
