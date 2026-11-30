import { Download, Menu } from 'lucide-react';
import type { WorkspaceTab } from './Sidebar';

interface TopBarProps {
  activeTab: WorkspaceTab;
  selectedFilename?: string;
  onOpenMobile: () => void;
  onDownloadZip: () => void;
}

const TAB_TITLES: Record<WorkspaceTab, string> = {
  simulator: 'Live Simulator',
  codebase: 'Extension Codebase',
  network: 'Network Inspector',
  setup: 'Setup & Protocol',
};

export function TopBar({
  activeTab,
  selectedFilename,
  onOpenMobile,
  onDownloadZip,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-14 bg-[#0B0F17]/95 backdrop-blur-sm border-b border-slate-800/90 px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobile}
          aria-label="Open navigation menu"
          className="lg:hidden rounded-md p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0 truncate">
          <span className="hidden sm:inline text-slate-400 whitespace-nowrap">Antigravity</span>
          <span className="hidden sm:inline text-slate-600" aria-hidden="true">/</span>
          <span className="font-medium text-slate-100 truncate">
            {TAB_TITLES[activeTab]}
          </span>
          {activeTab === 'codebase' && selectedFilename && (
            <>
              <span className="text-slate-600 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-mono text-xs text-slate-400 hidden sm:inline truncate">
                {selectedFilename}
              </span>
            </>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={onDownloadZip}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Export ZIP</span>
      </button>
    </header>
  );
}
