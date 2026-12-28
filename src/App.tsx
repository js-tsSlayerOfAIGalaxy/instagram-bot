import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Download } from 'lucide-react';
import {
  BROWSER_META,
  DEFAULT_CONFIG,
  DownloadCounts,
  ExtensionConfig,
  TargetBrowser,
} from './extension/types';
import { downloadExtensionZip } from './extension/packZip';
import { ConfigureView } from './components/ConfigureView';
import { SimulatorView } from './components/SimulatorView';
import { CodeInspectorView } from './components/CodeInspectorView';
import { InstallGuideView } from './components/InstallGuideView';

type TabId = 'configure' | 'simulator' | 'code' | 'guide';

const STORAGE_KEY = 'cadence_edge_config_v1';
const BROWSER_STORAGE_KEY = 'cadence_target_browser_v1';
const DOWNLOAD_COUNTS_KEY = 'cadence_download_counts_v1';

const EMPTY_COUNTS: DownloadCounts = { total: 0, edge: 0, chrome: 0, firefox: 0 };

const NAV_ITEMS: { id: TabId; label: string }[] = [
  { id: 'configure', label: 'Configure' },
  { id: 'simulator', label: 'Simulator' },
  { id: 'code', label: 'Extension Code' },
  { id: 'guide', label: 'Install Guide' },
];

const BROWSER_ORDER: TargetBrowser[] = ['edge', 'chrome', 'firefox'];

function loadInitialConfig(): ExtensionConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<ExtensionConfig>;
    return { ...DEFAULT_CONFIG, ...parsed };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function loadInitialBrowser(): TargetBrowser {
  try {
    const raw = localStorage.getItem(BROWSER_STORAGE_KEY);
    if (raw === 'edge' || raw === 'chrome' || raw === 'firefox') return raw;
    return 'edge';
  } catch {
    return 'edge';
  }
}

function loadInitialCounts(): DownloadCounts {
  try {
    const raw = localStorage.getItem(DOWNLOAD_COUNTS_KEY);
    if (!raw) return EMPTY_COUNTS;
    const parsed = JSON.parse(raw) as Partial<DownloadCounts>;
    const edge = Math.max(0, Number(parsed.edge) || 0);
    const chrome = Math.max(0, Number(parsed.chrome) || 0);
    const firefox = Math.max(0, Number(parsed.firefox) || 0);
    const total = Math.max(edge + chrome + firefox, Number(parsed.total) || 0);
    return { total, edge, chrome, firefox };
  } catch {
    return EMPTY_COUNTS;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('configure');
  const [config, setConfig] = useState<ExtensionConfig>(loadInitialConfig);
  const [targetBrowser, setTargetBrowser] = useState<TargetBrowser>(loadInitialBrowser);
  const [downloadCounts, setDownloadCounts] = useState<DownloadCounts>(loadInitialCounts);
  const [downloading, setDownloading] = useState(false);
  const [downloadedBrowser, setDownloadedBrowser] = useState<TargetBrowser | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const downloadMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!downloadMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(e.target as Node)) {
        setDownloadMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDownloadMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [downloadMenuOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(BROWSER_STORAGE_KEY, targetBrowser);
    } catch {
      // Ignore storage quota errors
    }
  }, [targetBrowser]);

  useEffect(() => {
    try {
      localStorage.setItem(DOWNLOAD_COUNTS_KEY, JSON.stringify(downloadCounts));
    } catch {
      // Ignore storage quota errors
    }
  }, [downloadCounts]);

  const handlePatchConfig = useCallback((patch: Partial<ExtensionConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleDownloadZip = useCallback(
    async (explicitTarget?: TargetBrowser) => {
      const target = explicitTarget ?? targetBrowser;
      setTargetBrowser(target);
      setDownloadMenuOpen(false);
      setDownloading(true);
      setDownloadError(null);
      try {
        await downloadExtensionZip(config, target);
        setDownloadCounts((prev) => ({
          ...prev,
          total: prev.total + 1,
          [target]: prev[target] + 1,
        }));
        setDownloadedBrowser(target);
        setTimeout(() => setDownloadedBrowser(null), 2600);
      } catch (err) {
        setDownloadError(err instanceof Error ? err.message : 'Failed to build extension archive.');
      } finally {
        setDownloading(false);
      }
    },
    [config, targetBrowser]
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#111827] flex flex-col">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#E4E7EC]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('configure')}
            className="text-[19px] font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cadence
          </button>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-[#0F62FE]' : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[19px] h-[2px] bg-[#0F62FE]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action (dropdown for all 3 browsers) */}
          <div ref={downloadMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setDownloadMenuOpen((open) => !open)}
              disabled={downloading}
              aria-haspopup="menu"
              aria-expanded={downloadMenuOpen}
              className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-semibold text-white bg-[#0F62FE] rounded-lg hover:bg-[#0353E9] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {downloadedBrowser ? (
                <>
                  <Check className="w-4 h-4" />
                  Saved ({BROWSER_META[downloadedBrowser].shortLabel})
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  {downloading ? 'Packaging…' : 'Download .zip'}
                </>
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 opacity-90 transition-transform duration-150 ${
                  downloadMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {downloadMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-64 bg-white border border-[#E4E7EC] rounded-lg shadow-lg py-1.5 z-50"
              >
                <div className="px-3 py-1.5 text-[11px] font-medium text-[#6B7280] border-b border-[#ECEEF2]">
                  Choose browser package
                </div>
                {BROWSER_ORDER.map((b) => {
                  const meta = BROWSER_META[b];
                  const isActive = targetBrowser === b;
                  return (
                    <button
                      key={b}
                      type="button"
                      role="menuitem"
                      onClick={() => handleDownloadZip(b)}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-[#F7F8FA] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#111827] flex items-center gap-1.5">
                          <span>{meta.label}</span>
                          {isActive && <Check className="w-3.5 h-3.5 text-[#0F62FE] shrink-0" />}
                        </div>
                        <div className="text-[11px] text-[#6B7280] font-mono truncate">{meta.engine}</div>
                      </div>
                      <Download className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Compact mobile tab strip */}
        <nav className="md:hidden flex items-center gap-1 overflow-x-auto px-4 pb-2.5 border-t border-[#ECEEF2] pt-2">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                  active ? 'bg-[#EFF6FF] text-[#0F62FE]' : 'text-[#4B5563]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-7 sm:py-9">
        {downloadError && (
          <div className="mb-5 px-4 py-3 text-sm text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg">
            {downloadError}
          </div>
        )}

        {activeTab === 'configure' && (
          <ConfigureView
            config={config}
            downloadCounts={downloadCounts}
            onChange={handlePatchConfig}
            onJumpToSimulator={() => setActiveTab('simulator')}
            onJumpToGuide={() => setActiveTab('guide')}
          />
        )}
        {activeTab === 'simulator' && (
          <SimulatorView config={config} onChange={handlePatchConfig} />
        )}
        {activeTab === 'code' && (
          <CodeInspectorView
            config={config}
            targetBrowser={targetBrowser}
            onChangeBrowser={setTargetBrowser}
          />
        )}
        {activeTab === 'guide' && (
          <InstallGuideView
            config={config}
            targetBrowser={targetBrowser}
            onChangeBrowser={setTargetBrowser}
            onImportConfig={setConfig}
            onDownloadZip={handleDownloadZip}
          />
        )}
      </main>

      {/* Quiet minimal footer */}
      <footer className="border-t border-[#E4E7EC] bg-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#6B7280]">
          <span>Cadence — Manifest V3 Extension Builder for Edge, Chrome &amp; Firefox</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('code')}
              className="hover:text-[#111827] transition-colors"
            >
              Inspect Source
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className="hover:text-[#111827] transition-colors"
            >
              Browser Setup Guide
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
