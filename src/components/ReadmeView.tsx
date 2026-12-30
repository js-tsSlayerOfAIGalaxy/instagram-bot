import { useMemo, useState } from 'react';
import { BookOpen, Check, Copy, Download, FileText } from 'lucide-react';
import { BROWSER_META, ExtensionConfig, TargetBrowser, formatHour } from '../extension/types';
import { generateExtensionFiles } from '../extension/generator';

interface ReadmeViewProps {
  config: ExtensionConfig;
  targetBrowser: TargetBrowser;
  onChangeBrowser: (target: TargetBrowser) => void;
}

const BROWSERS: TargetBrowser[] = ['edge', 'chrome', 'firefox'];

export function ReadmeView({ config, targetBrowser, onChangeBrowser }: ReadmeViewProps) {
  const [viewMode, setViewMode] = useState<'formatted' | 'raw'>('formatted');
  const [copied, setCopied] = useState(false);

  const readmeContent = useMemo(() => {
    const files = generateExtensionFiles(config, targetBrowser);
    return files.find((f) => f.path === 'README.md')?.content ?? '';
  }, [config, targetBrowser]);

  const meta = BROWSER_META[targetBrowser];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(readmeContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  const handleDownload = () => {
    const blob = new Blob([readmeContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'README.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const modeLabel =
    config.mode === 'like_and_follow'
      ? 'Like & Follow'
      : config.mode === 'like_only'
        ? 'Like Only'
        : 'Follow Only';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827]">
            README &amp; Feature Reference
          </h1>
          <p className="text-[14.5px] text-[#4B5563] mt-1.5">
            Complete guide to Cadence&apos;s features, hashtag discovery, offline self-test, and{' '}
            <span className="font-medium text-[#111827]">{meta.label}</span> setup.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center p-1 bg-[#ECEEF2] rounded-lg">
            {BROWSERS.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => onChangeBrowser(b)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  targetBrowser === b ? 'bg-white text-[#111827] shadow-sm' : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {BROWSER_META[b].shortLabel}
              </button>
            ))}
          </div>

          <div className="flex items-center p-1 bg-[#ECEEF2] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('formatted')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'formatted' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Formatted
            </button>
            <button
              type="button"
              onClick={() => setViewMode('raw')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'raw' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              README.md
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Save README.md
          </button>
        </div>
      </div>

      {viewMode === 'raw' ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-[#E4E7EC] flex items-center justify-between text-xs text-[#6B7280]">
            <span className="font-mono font-medium text-[#111827]">README.md ({meta.shortLabel} package)</span>
            <span className="font-mono tabular-nums">{readmeContent.split('\n').length} lines</span>
          </div>
          <div className="overflow-auto bg-[#0F172A] text-[#E2E8F0] p-5 max-h-[640px]">
            <pre className="text-[12.5px] leading-[1.65] font-mono whitespace-pre-wrap">{readmeContent}</pre>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Supported Browsers Matrix */}
          <section className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-[#ECEEF2]">
              <h2 className="text-[15px] font-semibold text-[#111827]">Supported Browsers (Edge, Chrome &amp; Firefox)</h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                All three packages are generated from the same unified WebExtension shim with valid per-target Manifest V3 files.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#FAFBFD] border-b border-[#ECEEF2] text-[#4B5563]">
                    <th className="py-2.5 px-5 font-semibold whitespace-nowrap">Browser</th>
                    <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Engine</th>
                    <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Background</th>
                    <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Options</th>
                    <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Min Version</th>
                    <th className="py-2.5 px-5 font-semibold whitespace-nowrap">Archive</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEF2] text-[#374151]">
                  {([
                    {
                      id: 'edge' as TargetBrowser,
                      bg: 'service_worker',
                      opt: 'options_page',
                      min: 'Edge 99+',
                    },
                    {
                      id: 'chrome' as TargetBrowser,
                      bg: 'service_worker',
                      opt: 'options_page',
                      min: 'Chrome 99+',
                    },
                    {
                      id: 'firefox' as TargetBrowser,
                      bg: 'background.scripts',
                      opt: 'options_ui',
                      min: 'Firefox 121.0+',
                    },
                  ]).map((row) => {
                    const rowMeta = BROWSER_META[row.id];
                    const selected = targetBrowser === row.id;
                    return (
                      <tr key={row.id} className={selected ? 'bg-[#F8FAFF]' : 'bg-white'}>
                        <td className="py-2.5 px-5 font-medium text-[#111827] whitespace-nowrap">
                          {rowMeta.label}
                        </td>
                        <td className="py-2.5 px-4 font-mono whitespace-nowrap">{rowMeta.engine}</td>
                        <td className="py-2.5 px-4 font-mono whitespace-nowrap">{row.bg}</td>
                        <td className="py-2.5 px-4 font-mono whitespace-nowrap">{row.opt}</td>
                        <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">{row.min}</td>
                        <td className="py-2.5 px-5 font-mono text-[#0F62FE] whitespace-nowrap">{rowMeta.zipName}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Active Baked Configuration Summary */}
          <section className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold text-[#111827] mb-3">
              Current Package Snapshot ({meta.label})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-3 text-xs border-t border-[#ECEEF2] pt-4">
              <div>
                <div className="text-[#6B7280]">Target Engine</div>
                <div className="font-mono font-medium text-[#111827] mt-0.5">{meta.engine}</div>
              </div>
              <div>
                <div className="text-[#6B7280]">Discovery Mode</div>
                <div className="font-medium text-[#111827] mt-0.5">
                  {modeLabel} · {config.dryRunByDefault ? 'Dry-Run on' : 'Live click'}
                </div>
              </div>
              <div>
                <div className="text-[#6B7280]">Delay Range</div>
                <div className="font-mono tabular-nums text-[#111827] mt-0.5">
                  {config.minDelaySec}s – {config.maxDelaySec}s ({config.gaussianJitter ? 'bell-weighted' : 'uniform'})
                </div>
              </div>
              <div>
                <div className="text-[#6B7280]">Daily Caps</div>
                <div className="font-mono tabular-nums text-[#111827] mt-0.5">
                  {config.maxLikesPerDay} likes · {config.maxFollowsPerDay} follows
                </div>
              </div>
              <div>
                <div className="text-[#6B7280]">Auto-Scroll</div>
                <div className="font-mono tabular-nums text-[#111827] mt-0.5">
                  {config.enableAutoScroll
                    ? `${config.scrollStepMinPx}–${config.scrollStepMaxPx}px · ${config.scrollPauseMinSec}–${config.scrollPauseMaxSec}s`
                    : 'Disabled'}
                </div>
              </div>
              <div>
                <div className="text-[#6B7280]">Active Hours</div>
                <div className="font-mono tabular-nums text-[#111827] mt-0.5">
                  {config.enableActiveWindow
                    ? `${formatHour(config.activeStartHour)} – ${formatHour(config.activeEndHour)}`
                    : 'Always active'}
                </div>
              </div>
              <div className="sm:col-span-2 lg:col-span-3 pt-2 border-t border-[#ECEEF2]">
                <div className="text-[#6B7280]">Hashtag Discovery</div>
                <div className="font-mono text-[#111827] mt-0.5">
                  {config.enableHashtagMode ? 'Enabled' : 'Disabled'} · Max {config.maxPostsPerHashtag} posts/tag ·{' '}
                  {config.matchHashtagInCaptionOnly ? 'Caption-only filter' : 'Explore tag rotation'} ·{' '}
                  {config.targetHashtags.length > 0
                    ? config.targetHashtags.map((t) => `#${t}`).join(', ')
                    : 'No hashtags set'}
                </div>
              </div>
            </div>
          </section>

          {/* Feature Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6 space-y-3">
              <h2 className="text-[15px] font-semibold text-[#111827]">Human-Like Behavior &amp; Auto-Scroll</h2>
              <ul className="space-y-2 text-[13.5px] text-[#374151] leading-relaxed list-disc pl-5">
                <li>
                  <strong>Curved Bézier Cursor:</strong> Eased arcs with adjustable curve intensity, optional
                  overshoot micro-correction, randomized click offsets inside buttons, and an optional pointer overlay.
                </li>
                <li>
                  <strong>Natural Pacing:</strong> Hover dwell before clicking, post reading dwell, subtle idle
                  pointer drift during waits, and probabilistic view-only skips.
                </li>
                <li>
                  <strong>Auto-Scroll Engine:</strong> Variable scroll bursts, occasional scroll-back re-reads, empty
                  scroll pause limits, and optional smooth return to top at feed end.
                </li>
              </ul>
            </section>

            <section className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6 space-y-3">
              <h2 className="text-[15px] font-semibold text-[#111827]">Hashtag Search, Like &amp; Follow</h2>
              <ul className="space-y-2 text-[13.5px] text-[#374151] leading-relaxed list-disc pl-5">
                <li>
                  <strong>Explore Rotation:</strong> Opens{' '}
                  <code className="font-mono text-xs text-[#111827]">/explore/tags/&lt;tag&gt;/</code> pages, opens
                  posts in dialogs, engages up to your per-tag limit, and rotates to the next tag.
                </li>
                <li>
                  <strong>Caption-Only Filter:</strong> Stay on the current feed and automatically skip posts that do
                  not match one of your target hashtags.
                </li>
                <li>
                  <strong>Normalization &amp; Sync:</strong> Cleans raw tag input (e.g.{' '}
                  <code className="font-mono text-xs text-[#111827]">#Architecture!</code> →{' '}
                  <code className="font-mono text-xs text-[#111827]">architecture</code>) and persists rotation state
                  across navigations.
                </li>
              </ul>
            </section>

            <section className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6 space-y-3">
              <h2 className="text-[15px] font-semibold text-[#111827]">Offline Simulator &amp; Self-Test</h2>
              <ul className="space-y-2 text-[13.5px] text-[#374151] leading-relaxed list-disc pl-5">
                <li>
                  <strong>Offline Persistence:</strong> Saves session counts, logs, and imported Instagram{' '}
                  <code className="font-mono text-xs text-[#111827]">following.json</code> or custom queues locally in{' '}
                  <code className="font-mono text-xs text-[#111827]">localStorage</code>.
                </li>
                <li>
                  <strong>Run Self-Test:</strong> Verifies scroll overflow delta, cursor trajectory accuracy, dry-run
                  like/follow highlights, 200 timing samples inside bounds, and hashtag matching.
                </li>
                <li>
                  <strong>Safety Controls:</strong> Includes <code className="font-mono text-xs">1×</code> /{' '}
                  <code className="font-mono text-xs">6×</code> preview speeds, simulated action-block circuit breaker,
                  and JSON log export.
                </li>
              </ul>
            </section>

            <section className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6 space-y-3">
              <h2 className="text-[15px] font-semibold text-[#111827]">Cross-Browser Builds &amp; Local SQLite</h2>
              <ul className="space-y-2 text-[13.5px] text-[#374151] leading-relaxed list-disc pl-5">
                <li>
                  <strong>Edge &amp; Chrome:</strong> Chromium Manifest V3 archives with service workers and{' '}
                  <code className="font-mono text-xs text-[#111827]">options_page</code>.
                </li>
                <li>
                  <strong>Firefox:</strong> Gecko Manifest V3 archives with{' '}
                  <code className="font-mono text-xs text-[#111827]">background.scripts</code>,{' '}
                  <code className="font-mono text-xs text-[#111827]">options_ui</code>, and Promise-returning message
                  handlers (min v121.0).
                </li>
                <li>
                  <strong>SQLite Counter:</strong> Package downloads per browser are tracked locally using embedded{' '}
                  <code className="font-mono text-xs text-[#111827]">sql.js</code> persisted to IndexedDB.
                </li>
              </ul>
            </section>
          </div>

          {/* Install Steps for All 3 Browsers */}
          <section className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold text-[#111827] mb-4">
              Quick Install — Edge, Chrome &amp; Firefox
            </h2>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {BROWSERS.map((b) => {
                const bMeta = BROWSER_META[b];
                const isSelected = targetBrowser === b;
                return (
                  <div
                    key={b}
                    className={`rounded-lg border p-4 ${
                      isSelected ? 'border-[#BFDBFE] bg-[#F8FAFF]' : 'border-[#E4E7EC] bg-[#FAFBFD]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2 pb-2.5 mb-2.5 border-b border-[#ECEEF2]">
                      <h3 className="text-[13.5px] font-semibold text-[#111827]">{bMeta.label}</h3>
                      <span className="text-[11px] font-mono text-[#6B7280] shrink-0">{bMeta.engine}</span>
                    </div>
                    {b === 'firefox' ? (
                      <ol className="list-decimal pl-4 space-y-1.5 text-[12.5px] text-[#374151] leading-relaxed">
                        <li>
                          Download <code className="font-mono text-[11.5px]">{bMeta.zipName}</code> and unzip it.
                        </li>
                        <li>
                          Open <code className="font-mono text-[11.5px]">{bMeta.extensionsUrl}</code>.
                        </li>
                        <li>
                          Click <strong>Load Temporary Add-on…</strong> and select{' '}
                          <code className="font-mono text-[11.5px]">manifest.json</code>.
                        </li>
                        <li>
                          Pin <strong>Cadence</strong>, open <code className="font-mono text-[11.5px]">instagram.com</code>,
                          and keep <strong>Dry-run</strong> on first.
                        </li>
                      </ol>
                    ) : (
                      <ol className="list-decimal pl-4 space-y-1.5 text-[12.5px] text-[#374151] leading-relaxed">
                        <li>
                          Download <code className="font-mono text-[11.5px]">{bMeta.zipName}</code> and unzip it to a
                          permanent folder.
                        </li>
                        <li>
                          Open <code className="font-mono text-[11.5px]">{bMeta.extensionsUrl}</code> and enable{' '}
                          <strong>Developer mode</strong>.
                        </li>
                        <li>
                          Click <strong>Load unpacked</strong> and select the extracted folder.
                        </li>
                        <li>
                          Pin <strong>Cadence</strong>, open <code className="font-mono text-[11.5px]">instagram.com</code>,
                          and keep <strong>Dry-run</strong> on first.
                        </li>
                      </ol>
                    )}
                    {b === 'firefox' && (
                      <p className="text-[11.5px] text-[#6B7280] mt-2.5 leading-snug">
                        Temporary add-ons unload on restart; permanent release installs require AMO signing.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-[#6B7280] mt-3">
              Press <code className="font-mono text-[#111827]">Esc</code> on any Instagram tab to stop automation immediately.
            </p>
          </section>

          {/* Recent Fixes */}
          <section className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold text-[#111827] mb-3">Recent Changes &amp; Fixes</h2>
            <ul className="space-y-1.5 text-[13.5px] text-[#374151] list-disc pl-5">
              <li>Exposed every configuration option, preset switcher, and JSON import/export directly inside the extension&apos;s Options page after installing.</li>
              <li>Replaced the Extension Code tab with this live README and Feature Reference view.</li>
              <li>Added hashtag-specific search, caption matching, explore-tag rotation, and per-tag limits.</li>
              <li>Added the Simulator&apos;s live <strong>Run Self-Test</strong> diagnostic suite.</li>
              <li>Fixed regex escaping in the extension&apos;s handle extractor and explore-tag URL parser.</li>
              <li>Fixed verified-badge SVG detection so Like/Comment icons are never falsely skipped.</li>
              <li>Fixed duplicate React keys in Simulator activity logs and synced manual Like/Follow counters.</li>
              <li>Fixed Like → Follow offset pause so it only runs after a Like in Like &amp; Follow mode.</li>
            </ul>
          </section>

          {/* Important note on browser automation */}
          <section className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-5 sm:p-6 text-[13.5px] text-[#78350F] leading-relaxed space-y-1.5">
            <h2 className="text-[15px] font-semibold text-[#92400E]">Important note on browser automation</h2>
            <p>
              Automated liking and following can violate Instagram&apos;s Terms of Service and may still trigger
              temporary action blocks regardless of delay settings. Script-dispatched pointer and mouse events always
              report <code className="font-mono text-xs text-[#78350F]">event.isTrusted === false</code> in the browser.
              Use Dry-Run mode first, keep daily caps conservative, and pause immediately if prompted by Instagram.
            </p>
          </section>

          {/* Safety & Transparency */}
          <section className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6 text-[13.5px] text-[#4B5563] leading-relaxed space-y-2">
            <h2 className="text-[15px] font-semibold text-[#111827]">Account Safety &amp; Transparency Notice</h2>
            <p>
              Cadence never asks for or stores Instagram passwords or session cookies. All synthetic browser events
              dispatched by extensions carry <code className="font-mono text-xs text-[#111827]">event.isTrusted === false</code>,
              and automated liking or following may violate Instagram&apos;s Terms of Service even with conservative
              delays and curved cursor simulation. Always keep daily caps conservative, enable micro-breaks and the
              action-block circuit breaker, and press <code className="font-mono text-xs">Esc</code> for immediate stop.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
