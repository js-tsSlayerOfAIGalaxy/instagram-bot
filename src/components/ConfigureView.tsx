import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, RefreshCw, X } from 'lucide-react';
import {
  ActionMode,
  BROWSER_META,
  DownloadCounts,
  ExtensionConfig,
  PRESET_CONFIGS,
  PRESET_META,
  PresetId,
  buildHumanCursorPath,
  computePacingStats,
  formatHour,
  normalizeHashtag,
  sampleDelay,
} from '../extension/types';
import { DownloadRow } from '../db/downloadDb';

interface ConfigureViewProps {
  config: ExtensionConfig;
  downloadCounts: DownloadCounts;
  lastDownload: DownloadRow | null;
  dbReady: boolean;
  onChange: (patch: Partial<ExtensionConfig>) => void;
  onJumpToSimulator: () => void;
  onJumpToGuide: () => void;
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-4 py-2.5 cursor-pointer select-none">
      <div className="min-w-0">
        <div className="text-[13.5px] font-medium text-[#111827]">{label}</div>
        {description && <div className="text-xs text-[#6B7280] mt-0.5">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={(e) => {
          e.preventDefault();
          onChange(!checked);
        }}
        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 rounded-full border border-transparent transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F62FE] focus-visible:ring-offset-2 ${
          checked ? 'bg-[#0F62FE]' : 'bg-[#D0D5DD]'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </button>
    </label>
  );
}

function CursorPathPreview({ config }: { config: ExtensionConfig }) {
  const [replaySeed, setReplaySeed] = useState(0);
  const [progress, setProgress] = useState(1);
  const [clicked, setClicked] = useState(false);
  const rafRef = useRef<number | null>(null);

  const boxW = 360;
  const boxH = 190;
  const targetRect = { x: 244, y: 108, w: 86, h: 36 };

  const previewPath = useMemo(() => {
    const start = {
      x: 34 + (replaySeed % 3) * 14,
      y: 44 + ((replaySeed * 19) % 52),
    };
    const end = config.randomClickOffset
      ? {
          x: targetRect.x + targetRect.w * (0.24 + (((replaySeed * 37) % 52) / 100)),
          y: targetRect.y + targetRect.h * (0.28 + (((replaySeed * 23) % 44) / 100)),
        }
      : {
          x: targetRect.x + targetRect.w / 2,
          y: targetRect.y + targetRect.h / 2,
        };
    return buildHumanCursorPath(
      start,
      end,
      config.simulateCursor ? config.cursorCurveIntensity : 0,
      config.simulateCursor && config.cursorOvershoot,
      36
    );
  }, [
    replaySeed,
    config.simulateCursor,
    config.cursorCurveIntensity,
    config.cursorOvershoot,
    config.randomClickOffset,
  ]);

  const startAnimation = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setClicked(false);
    setProgress(0);
    const startTs = performance.now();
    const duration = config.simulateCursor ? 900 : 240;

    const frame = (now: number) => {
      const p = Math.min(1, (now - startTs) / duration);
      setProgress(p);
      if (p < 1) {
        rafRef.current = requestAnimationFrame(frame);
      } else {
        setClicked(true);
      }
    };
    rafRef.current = requestAnimationFrame(frame);
  }, [config.simulateCursor]);

  useEffect(() => {
    startAnimation();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [replaySeed, config.simulateCursor, config.cursorCurveIntensity, config.cursorOvershoot, config.randomClickOffset, startAnimation]);

  const polyline = previewPath.points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const activeIdx = Math.min(
    previewPath.points.length - 1,
    Math.max(0, Math.round(progress * (previewPath.points.length - 1)))
  );
  const activePt = previewPath.points[activeIdx];

  return (
    <div className="bg-white border border-[#E4E7EC] rounded-lg p-5">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-[#111827]">Cursor Path Preview</h3>
          <p className="text-xs text-[#6B7280] mt-0.5">
            {config.simulateCursor
              ? 'Cubic Bézier arc with randomized landing offset.'
              : 'Direct center-point click without cursor trail.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReplaySeed((s) => s + 1)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-3 h-3" />
          Replay Path
        </button>
      </div>

      <div className="rounded-md bg-[#F7F8FA] border border-[#E4E7EC] overflow-hidden">
        <svg viewBox={`0 0 ${boxW} ${boxH}`} className="w-full h-auto block" role="img" aria-label="Simulated curved cursor trajectory to target button">
          {/* Subtle coordinate grid */}
          <defs>
            <pattern id="cadence-grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#ECEEF2" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width={boxW} height={boxH} fill="url(#cadence-grid)" />

          {/* Mock post card outline */}
          <rect x="202" y="26" width="140" height="134" rx="8" fill="#FFFFFF" stroke="#E4E7EC" strokeWidth="1" />
          <circle cx="222" cy="48" r="9" fill="#E4E7EC" />
          <rect x="238" y="42" width="68" height="6" rx="3" fill="#D0D5DD" />
          <rect x="238" y="52" width="44" height="5" rx="2.5" fill="#E4E7EC" />
          <rect x="214" y="68" width="116" height="28" rx="4" fill="#F2F4F7" />

          {/* Target Follow button */}
          <rect
            x={targetRect.x}
            y={targetRect.y}
            width={targetRect.w}
            height={targetRect.h}
            rx="6"
            fill={clicked ? '#EFF6FF' : '#FFFFFF'}
            stroke={clicked ? '#0F62FE' : '#D0D5DD'}
            strokeWidth={clicked ? '1.5' : '1'}
            strokeDasharray={clicked && config.dryRunByDefault ? '4 3' : undefined}
          />
          <text
            x={targetRect.x + targetRect.w / 2}
            y={targetRect.y + targetRect.h / 2 + 4}
            textAnchor="middle"
            fontSize="11.5"
            fontWeight="600"
            fill={clicked ? '#0F62FE' : '#111827'}
          >
            Follow
          </text>

          {/* Trajectory arc */}
          <polyline
            points={polyline}
            fill="none"
            stroke="#0F62FE"
            strokeOpacity="0.45"
            strokeWidth="1.75"
            strokeDasharray="4 4"
            strokeLinecap="round"
          />

          {/* Start dot */}
          <circle cx={previewPath.start.x} cy={previewPath.start.y} r="3.5" fill="#6B7280" />

          {/* Overshoot marker */}
          {previewPath.overshootPoint && (
            <circle
              cx={previewPath.overshootPoint.x}
              cy={previewPath.overshootPoint.y}
              r="3"
              fill="none"
              stroke="#B45309"
              strokeWidth="1.25"
            />
          )}

          {/* Landing target dot */}
          <circle cx={previewPath.end.x} cy={previewPath.end.y} r="3.5" fill="#0F62FE" />

          {/* Click ripple */}
          {clicked && (
            <circle
              cx={previewPath.end.x}
              cy={previewPath.end.y}
              r="14"
              fill="#0F62FE"
              fillOpacity="0.12"
              stroke="#0F62FE"
              strokeOpacity="0.55"
              strokeWidth="1"
            />
          )}

          {/* Animated pointer icon */}
          <g transform={`translate(${activePt.x - 3}, ${activePt.y - 2})`}>
            <path
              d="M3 2L14 9.5L8.6 10.6L6.4 15.8L3 2Z"
              fill="#0F62FE"
              stroke="#FFFFFF"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 text-[11.5px] text-[#6B7280]">
        <span>Start point</span>
        <span aria-hidden="true">·</span>
        <span className="text-[#0F62FE]">Curved path ({Math.round(config.cursorCurveIntensity * 100)}%)</span>
        {previewPath.overshootPoint && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-[#B45309]">Overshoot correction</span>
          </>
        )}
      </div>
    </div>
  );
}

export function ConfigureView({
  config,
  downloadCounts,
  lastDownload,
  dbReady,
  onChange,
  onJumpToSimulator,
  onJumpToGuide,
}: ConfigureViewProps) {
  const [sampleSeed, setSampleSeed] = useState(0);
  const [newHandle, setNewHandle] = useState('');
  const [newHashtag, setNewHashtag] = useState('');

  const stats = useMemo(() => computePacingStats(config), [config]);

  const sampledIntervals = useMemo(() => {
    void sampleSeed;
    return Array.from({ length: 16 }, (_, i) => {
      const delay = sampleDelay(config.minDelaySec, config.maxDelaySec, config.gaussianJitter);
      const isBreak =
        config.enableMicroBreaks && config.breakEveryActions > 0 && (i + 1) % config.breakEveryActions === 0;
      return {
        index: i + 1,
        delay: Math.round(delay * 10) / 10,
        isBreak,
      };
    });
  }, [
    sampleSeed,
    config.minDelaySec,
    config.maxDelaySec,
    config.gaussianJitter,
    config.enableMicroBreaks,
    config.breakEveryActions,
  ]);

  const maxBar = Math.max(config.maxDelaySec * 1.1, ...sampledIntervals.map((s) => s.delay), 10);

  const applyPreset = (id: Exclude<PresetId, 'custom'>) => {
    onChange(PRESET_CONFIGS[id]);
  };

  const addHandle = () => {
    const cleaned = newHandle.trim().replace(/^@/, '').toLowerCase();
    if (!cleaned || config.skipHandles.includes(cleaned)) {
      setNewHandle('');
      return;
    }
    onChange({ skipHandles: [...config.skipHandles, cleaned], preset: 'custom' });
    setNewHandle('');
  };

  const removeHandle = (h: string) => {
    onChange({ skipHandles: config.skipHandles.filter((item) => item !== h), preset: 'custom' });
  };

  const addHashtag = () => {
    const cleaned = normalizeHashtag(newHashtag);
    if (!cleaned || config.targetHashtags.includes(cleaned)) {
      setNewHashtag('');
      return;
    }
    onChange({ targetHashtags: [...config.targetHashtags, cleaned], preset: 'custom' });
    setNewHashtag('');
  };

  const removeHashtag = (tag: string) => {
    onChange({ targetHashtags: config.targetHashtags.filter((item) => item !== tag), preset: 'custom' });
  };

  const riskColor =
    stats.riskTier === 'Low'
      ? 'text-[#15803D]'
      : stats.riskTier === 'Moderate'
        ? 'text-[#B45309]'
        : 'text-[#B91C1C]';

  return (
    <div className="space-y-6">
      {/* Hero with title, explanation, and live download counter */}
      <section className="bg-white border border-[#E4E7EC] rounded-xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <h1 className="text-[clamp(1.65rem,3vw,2.2rem)] leading-[1.16] font-semibold tracking-tight text-[#111827] text-balance">
            Paced Instagram discovery built for Edge, Chrome, and Firefox
          </h1>
          <p className="text-[15px] text-[#4B5563] mt-3 leading-relaxed max-w-[62ch]">
            Configure randomized delays, daily safety caps, auto-scrolling, and curved human-like cursor trails to
            browse profiles more naturally. Preview every rule offline in the simulator, then download a ready-to-load
            Manifest V3 extension straight from the top bar.
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-5">
            <button
              type="button"
              onClick={onJumpToSimulator}
              className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-[#111827] bg-white border border-[#D0D5DD] rounded-lg hover:bg-[#F9FAFB] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Preview in Simulator
            </button>
            <button
              type="button"
              onClick={onJumpToGuide}
              className="text-sm font-medium text-[#0F62FE] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer px-1"
            >
              Read Install Guide
            </button>
          </div>
        </div>

        {/* SQLite Download Counter */}
        <div className="lg:border-l lg:border-[#ECEEF2] lg:pl-8 pt-5 lg:pt-0 border-t lg:border-t-0 border-[#ECEEF2] shrink-0 lg:min-w-[235px]">
          <div className="text-xs font-medium text-[#6B7280]">Package Downloads</div>
          <div className="text-[36px] leading-none font-semibold text-[#111827] font-mono tabular-nums mt-2">
            {dbReady ? downloadCounts.total : '—'}
          </div>
          <div className="flex items-center gap-2 text-xs text-[#6B7280] font-mono tabular-nums mt-3">
            <span>Edge {downloadCounts.edge}</span>
            <span aria-hidden="true">·</span>
            <span>Chrome {downloadCounts.chrome}</span>
            <span aria-hidden="true">·</span>
            <span>Firefox {downloadCounts.firefox}</span>
          </div>
          <div className="text-[11.5px] text-[#6B7280] mt-1.5">
            {lastDownload
              ? `Last: ${BROWSER_META[lastDownload.browser].shortLabel}`
              : 'Stored in local SQLite'}
          </div>
        </div>
      </section>

      {/* 4-column unboxed KPI summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E4E7EC] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#E4E7EC]">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#6B7280]">Estimated Pace</div>
          <div className="text-xl font-semibold text-[#111827] font-mono tabular-nums mt-1">
            {stats.estimatedActionsPerHour}
            <span className="text-xs font-sans font-normal text-[#6B7280] ml-1.5">actions / hr</span>
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#6B7280]">Daily Ceiling</div>
          <div className="text-xl font-semibold text-[#111827] font-mono tabular-nums mt-1">
            {stats.dailyCeiling}
            <span className="text-xs font-sans font-normal text-[#6B7280] ml-1.5">max / day</span>
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#6B7280]">Micro-Break Cadence</div>
          <div className="text-xl font-semibold text-[#111827] font-mono tabular-nums mt-1">
            {config.enableMicroBreaks ? `Every ${config.breakEveryActions}` : 'Off'}
            {config.enableMicroBreaks && (
              <span className="text-xs font-sans font-normal text-[#6B7280] ml-1.5">actions</span>
            )}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#6B7280]">Estimated Risk Tier</div>
          <div className={`text-xl font-semibold mt-1 ${riskColor}`}>{stats.riskTier}</div>
          <div className="text-[11.5px] text-[#6B7280] mt-0.5 line-clamp-1">{stats.riskNote}</div>
        </div>
      </div>

      {/* Main 2-column configuration & visual preview split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Controls */}
        <div className="xl:col-span-7 space-y-5">
          {/* Safety Preset & Action Mode */}
          <section className="bg-white border border-[#E4E7EC] rounded-lg p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-[15px] font-semibold text-[#111827]">Safety Preset &amp; Mode</h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  {config.preset === 'custom'
                    ? 'Custom configuration — tweaked from a baseline preset.'
                    : PRESET_META[config.preset].summary}
                </p>
              </div>
              {config.preset === 'custom' && (
                <span className="text-xs font-medium text-[#4B5563]">Custom</span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 bg-[#F2F4F7] rounded-lg mb-5">
              {(['conservative', 'balanced', 'discovery'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyPreset(id)}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    config.preset === id
                      ? 'bg-white text-[#111827] shadow-sm'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {PRESET_META[id].label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#ECEEF2]">
              <div>
                <label htmlFor="action-mode" className="block text-xs font-medium text-[#374151] mb-1.5">
                  Action Mode
                </label>
                <select
                  id="action-mode"
                  value={config.mode}
                  onChange={(e) => onChange({ mode: e.target.value as ActionMode, preset: 'custom' })}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#D0D5DD] rounded-md text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25 focus:border-[#0F62FE]"
                >
                  <option value="like_and_follow">Like &amp; Follow</option>
                  <option value="like_only">Like Only</option>
                  <option value="follow_only">Follow Only</option>
                </select>
              </div>

              <div className="flex items-end">
                <ToggleRow
                  label="Start in Dry-Run mode"
                  description="Highlight buttons without clicking"
                  checked={config.dryRunByDefault}
                  onChange={(dryRunByDefault) => onChange({ dryRunByDefault })}
                />
              </div>
            </div>
          </section>

          {/* Human-Like Behavior */}
          <section className="bg-white border border-[#E4E7EC] rounded-lg p-5 sm:p-6">
            <div className="mb-4">
              <h2 className="text-[15px] font-semibold text-[#111827]">Human-Like Interaction Behavior</h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Natural pointer movement, dwell timing, variable scrolling, and occasional browsing skips.
              </p>
            </div>

            <div className="divide-y divide-[#ECEEF2]">
              <ToggleRow
                label="Curved Bézier mouse cursor movement"
                description="Glides along eased arcs instead of teleporting straight to buttons"
                checked={config.simulateCursor}
                onChange={(simulateCursor) => onChange({ simulateCursor, preset: 'custom' })}
              />
              {config.simulateCursor && (
                <div className="py-3 space-y-4">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="font-medium text-[#374151]">Curve Arc Intensity</span>
                      <span className="font-mono tabular-nums text-[#111827]">
                        {Math.round(config.cursorCurveIntensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={Math.round(config.cursorCurveIntensity * 100)}
                      onChange={(e) =>
                        onChange({ cursorCurveIntensity: Number(e.target.value) / 100, preset: 'custom' })
                      }
                      className="cadence-slider"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                    <ToggleRow
                      label="Overshoot & micro-correction"
                      description="Slight pass before settling on target"
                      checked={config.cursorOvershoot}
                      onChange={(cursorOvershoot) => onChange({ cursorOvershoot, preset: 'custom' })}
                    />
                    <ToggleRow
                      label="Visible cursor overlay"
                      description="Show cobalt pointer on instagram.com"
                      checked={config.showCursorOverlay}
                      onChange={(showCursorOverlay) => onChange({ showCursorOverlay })}
                    />
                    <ToggleRow
                      label="Randomized click offset"
                      description="Avoid hitting dead-center every time"
                      checked={config.randomClickOffset}
                      onChange={(randomClickOffset) => onChange({ randomClickOffset, preset: 'custom' })}
                    />
                    <ToggleRow
                      label="Idle pointer drift"
                      description="Subtle wandering during wait intervals"
                      checked={config.idleCursorDrift}
                      onChange={(idleCursorDrift) => onChange({ idleCursorDrift, preset: 'custom' })}
                    />
                  </div>
                </div>
              )}

              <div className="py-4 grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-[#374151]">Hover Dwell Before Click</span>
                    <span className="font-mono tabular-nums text-[#111827]">
                      {config.hoverDwellMinMs}–{config.hoverDwellMaxMs} ms
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={60}
                      max={2500}
                      step={20}
                      value={config.hoverDwellMinMs}
                      onChange={(e) =>
                        onChange({
                          hoverDwellMinMs: Math.max(60, Number(e.target.value) || 60),
                          preset: 'custom',
                        })
                      }
                      className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                      aria-label="Minimum hover dwell in milliseconds"
                    />
                    <span className="text-[#6B7280] text-xs">to</span>
                    <input
                      type="number"
                      min={80}
                      max={4000}
                      step={20}
                      value={config.hoverDwellMaxMs}
                      onChange={(e) =>
                        onChange({
                          hoverDwellMaxMs: Math.max(config.hoverDwellMinMs, Number(e.target.value) || 200),
                          preset: 'custom',
                        })
                      }
                      className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                      aria-label="Maximum hover dwell in milliseconds"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-[#374151]">Reading Dwell on Post</span>
                    <span className="font-mono tabular-nums text-[#111827]">
                      {config.readingDwellMinSec.toFixed(1)}–{config.readingDwellMaxSec.toFixed(1)} s
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0.4}
                      max={15}
                      step={0.2}
                      value={config.readingDwellMinSec}
                      onChange={(e) =>
                        onChange({
                          readingDwellMinSec: Math.max(0.4, Number(e.target.value) || 1),
                          preset: 'custom',
                        })
                      }
                      className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                      aria-label="Minimum reading dwell in seconds"
                    />
                    <span className="text-[#6B7280] text-xs">to</span>
                    <input
                      type="number"
                      min={0.8}
                      max={25}
                      step={0.2}
                      value={config.readingDwellMaxSec}
                      onChange={(e) =>
                        onChange({
                          readingDwellMaxSec: Math.max(config.readingDwellMinSec, Number(e.target.value) || 2),
                          preset: 'custom',
                        })
                      }
                      className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                      aria-label="Maximum reading dwell in seconds"
                    />
                  </div>
                </div>
              </div>

              <div className="py-4 grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-[#374151]">Scroll-Back Re-Read Chance</span>
                    <span className="font-mono tabular-nums text-[#111827]">{config.scrollBackChancePct}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={35}
                    value={config.scrollBackChancePct}
                    onChange={(e) => onChange({ scrollBackChancePct: Number(e.target.value), preset: 'custom' })}
                    className="cadence-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-[#374151]">Natural Skip (View Only)</span>
                    <span className="font-mono tabular-nums text-[#111827]">{config.naturalSkipChancePct}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    value={config.naturalSkipChancePct}
                    onChange={(e) => onChange({ naturalSkipChancePct: Number(e.target.value), preset: 'custom' })}
                    className="cadence-slider"
                  />
                </div>
              </div>

              <ToggleRow
                label="Variable segmented scroll rhythm"
                description="Breaks scroll movement into uneven bursts with short pauses"
                checked={config.variableScrollRhythm}
                onChange={(variableScrollRhythm) => onChange({ variableScrollRhythm, preset: 'custom' })}
              />

              <div className="pt-3 space-y-4">
                <ToggleRow
                  label="Auto-scroll through Instagram feed"
                  description="Smoothly scrolls to load and discover new posts automatically"
                  checked={config.enableAutoScroll}
                  onChange={(enableAutoScroll) => onChange({ enableAutoScroll, preset: 'custom' })}
                />

                {config.enableAutoScroll && (
                  <div className="pb-2 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div>
                        <div className="flex items-center justify-between text-xs mb-2">
                          <span className="font-medium text-[#374151]">Scroll Step Distance</span>
                          <span className="font-mono tabular-nums text-[#111827]">
                            {config.scrollStepMinPx}–{config.scrollStepMaxPx} px
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={120}
                            max={1400}
                            step={20}
                            value={config.scrollStepMinPx}
                            onChange={(e) => {
                              const next = Math.max(120, Number(e.target.value) || 120);
                              onChange({
                                scrollStepMinPx: next,
                                scrollStepMaxPx: Math.max(next + 40, config.scrollStepMaxPx),
                                preset: 'custom',
                              });
                            }}
                            className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                            aria-label="Minimum scroll step in pixels"
                          />
                          <span className="text-[#6B7280] text-xs">to</span>
                          <input
                            type="number"
                            min={160}
                            max={1800}
                            step={20}
                            value={config.scrollStepMaxPx}
                            onChange={(e) =>
                              onChange({
                                scrollStepMaxPx: Math.max(config.scrollStepMinPx + 20, Number(e.target.value) || 400),
                                preset: 'custom',
                              })
                            }
                            className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                            aria-label="Maximum scroll step in pixels"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs mb-2">
                          <span className="font-medium text-[#374151]">Pause Between Scrolls</span>
                          <span className="font-mono tabular-nums text-[#111827]">
                            {config.scrollPauseMinSec.toFixed(1)}–{config.scrollPauseMaxSec.toFixed(1)} s
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0.4}
                            max={20}
                            step={0.2}
                            value={config.scrollPauseMinSec}
                            onChange={(e) => {
                              const next = Math.max(0.4, Number(e.target.value) || 0.4);
                              onChange({
                                scrollPauseMinSec: next,
                                scrollPauseMaxSec: Math.max(next, config.scrollPauseMaxSec),
                                preset: 'custom',
                              });
                            }}
                            className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                            aria-label="Minimum pause between scrolls in seconds"
                          />
                          <span className="text-[#6B7280] text-xs">to</span>
                          <input
                            type="number"
                            min={0.6}
                            max={30}
                            step={0.2}
                            value={config.scrollPauseMaxSec}
                            onChange={(e) =>
                              onChange({
                                scrollPauseMaxSec: Math.max(config.scrollPauseMinSec, Number(e.target.value) || 2),
                                preset: 'custom',
                              })
                            }
                            className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                            aria-label="Maximum pause between scrolls in seconds"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
                      <div>
                        <label
                          htmlFor="max-empty-scrolls"
                          className="block text-xs font-medium text-[#374151] mb-1.5"
                        >
                          Max Empty Scrolls Before Pause
                        </label>
                        <input
                          id="max-empty-scrolls"
                          type="number"
                          min={1}
                          max={30}
                          value={config.maxScrollsWithoutNewPosts}
                          onChange={(e) =>
                            onChange({
                              maxScrollsWithoutNewPosts: Math.max(1, Number(e.target.value) || 1),
                              preset: 'custom',
                            })
                          }
                          className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                        />
                      </div>

                      <ToggleRow
                        label="Loop back to top at feed end"
                        description="Smoothly returns to the top after empty scrolls"
                        checked={config.autoScrollBackToTop}
                        onChange={(autoScrollBackToTop) => onChange({ autoScrollBackToTop, preset: 'custom' })}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Delays, Breaks & Safety Caps */}
          <section className="bg-white border border-[#E4E7EC] rounded-lg p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold text-[#111827] mb-4">Delays, Cooldowns &amp; Safety Caps</h2>

            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-[#374151]">Min Delay Between Profiles</span>
                    <span className="font-mono tabular-nums text-[#111827]">{config.minDelaySec}s</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={120}
                    value={config.minDelaySec}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      onChange({
                        minDelaySec: next,
                        maxDelaySec: Math.max(next + 2, config.maxDelaySec),
                        preset: 'custom',
                      });
                    }}
                    className="cadence-slider"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-[#374151]">Max Delay Between Profiles</span>
                    <span className="font-mono tabular-nums text-[#111827]">{config.maxDelaySec}s</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={180}
                    value={config.maxDelaySec}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      onChange({
                        maxDelaySec: Math.max(next, config.minDelaySec + 2),
                        preset: 'custom',
                      });
                    }}
                    className="cadence-slider"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#ECEEF2] grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-[#4B5563] mb-1">Likes / hr</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={config.maxLikesPerHour}
                    onChange={(e) =>
                      onChange({ maxLikesPerHour: Math.max(1, Number(e.target.value) || 1), preset: 'custom' })
                    }
                    className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#4B5563] mb-1">Likes / day</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={config.maxLikesPerDay}
                    onChange={(e) =>
                      onChange({ maxLikesPerDay: Math.max(1, Number(e.target.value) || 1), preset: 'custom' })
                    }
                    className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#4B5563] mb-1">Follows / hr</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={config.maxFollowsPerHour}
                    onChange={(e) =>
                      onChange({ maxFollowsPerHour: Math.max(1, Number(e.target.value) || 1), preset: 'custom' })
                    }
                    className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#4B5563] mb-1">Follows / day</label>
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={config.maxFollowsPerDay}
                    onChange={(e) =>
                      onChange({ maxFollowsPerDay: Math.max(1, Number(e.target.value) || 1), preset: 'custom' })
                    }
                    className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#ECEEF2] divide-y divide-[#ECEEF2]">
                <ToggleRow
                  label="Bell-weighted jitter"
                  description="Clusters intervals naturally near midpoint instead of flat random spacing"
                  checked={config.gaussianJitter}
                  onChange={(gaussianJitter) => onChange({ gaussianJitter, preset: 'custom' })}
                />
                <ToggleRow
                  label="Automatic micro-breaks"
                  description={`Pause ${config.breakMinMinutes}–${config.breakMaxMinutes} min after every ${config.breakEveryActions} actions`}
                  checked={config.enableMicroBreaks}
                  onChange={(enableMicroBreaks) => onChange({ enableMicroBreaks, preset: 'custom' })}
                />
                <ToggleRow
                  label="Active hours window"
                  description={`Only run between ${formatHour(config.activeStartHour)} and ${formatHour(config.activeEndHour)} local time`}
                  checked={config.enableActiveWindow}
                  onChange={(enableActiveWindow) => onChange({ enableActiveWindow })}
                />
                <ToggleRow
                  label="Action-block circuit breaker"
                  description={`Immediately stop and cool down for ${config.pauseCooldownMinutes} min on warning modals`}
                  checked={config.pauseOnActionBlock}
                  onChange={(pauseOnActionBlock) => onChange({ pauseOnActionBlock, preset: 'custom' })}
                />
              </div>
            </div>
          </section>

          {/* Hashtag-Specific Discovery */}
          <section className="bg-white border border-[#E4E7EC] rounded-lg p-5 sm:p-6">
            <div className="mb-3">
              <h2 className="text-[15px] font-semibold text-[#111827]">Hashtag-Specific Search, Like &amp; Follow</h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Rotate through Instagram hashtag explore pages or filter home-feed posts by matching captions.
              </p>
            </div>

            <div className="divide-y divide-[#ECEEF2]">
              <ToggleRow
                label="Enable hashtag discovery mode"
                description="Opens /explore/tags/<tag>/ pages and engages up to the per-tag limit before rotating"
                checked={config.enableHashtagMode}
                onChange={(enableHashtagMode) => onChange({ enableHashtagMode, preset: 'custom' })}
              />
              <ToggleRow
                label="Match hashtags in caption only"
                description="Stay on the current feed and skip posts without one of your target hashtags"
                checked={config.matchHashtagInCaptionOnly}
                onChange={(matchHashtagInCaptionOnly) => onChange({ matchHashtagInCaptionOnly, preset: 'custom' })}
              />
            </div>

            <div className="mt-4 pt-4 border-t border-[#ECEEF2] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label htmlFor="hashtag-input" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Target Hashtags
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="hashtag-input"
                      type="text"
                      value={newHashtag}
                      onChange={(e) => setNewHashtag(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addHashtag();
                        }
                      }}
                      placeholder="e.g. #architecture or filmphotography"
                      className="flex-1 h-9 px-3 text-sm font-mono border border-[#D0D5DD] rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25 focus:border-[#0F62FE]"
                    />
                    <button
                      type="button"
                      onClick={addHashtag}
                      className="px-3.5 h-9 text-xs font-medium text-[#111827] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
                    >
                      Add
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="max-posts-hashtag" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Max Posts / Tag
                  </label>
                  <input
                    id="max-posts-hashtag"
                    type="number"
                    min={1}
                    max={50}
                    value={config.maxPostsPerHashtag}
                    onChange={(e) =>
                      onChange({
                        maxPostsPerHashtag: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                        preset: 'custom',
                      })
                    }
                    className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-[#D0D5DD] rounded-md"
                  />
                </div>
              </div>

              {config.targetHashtags.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    {config.targetHashtags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => removeHashtag(tag)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono text-[#0F62FE] bg-[#EFF6FF] border border-[#DBEAFE] rounded-md hover:bg-[#DBEAFE] transition-colors"
                        title={`Remove #${tag}`}
                      >
                        #{tag}
                        <X className="w-3 h-3 text-[#0F62FE]/70" />
                      </button>
                    ))}
                  </div>
                  <div className="text-[11.5px] text-[#6B7280] font-mono truncate">
                    Queue: {config.targetHashtags.map((t) => `/explore/tags/${t}/`).join(' · ')}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#6B7280]">No target hashtags added yet.</div>
              )}
            </div>
          </section>

          {/* Filters & Skip List */}
          <section className="bg-white border border-[#E4E7EC] rounded-lg p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold text-[#111827] mb-3">Filters &amp; Skip List</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 divide-y sm:divide-y-0 divide-[#ECEEF2]">
              <ToggleRow
                label="Skip private"
                checked={config.skipPrivate}
                onChange={(skipPrivate) => onChange({ skipPrivate })}
              />
              <ToggleRow
                label="Skip verified"
                checked={config.skipVerified}
                onChange={(skipVerified) => onChange({ skipVerified })}
              />
              <ToggleRow
                label="Skip liked"
                checked={config.skipAlreadyInteracted}
                onChange={(skipAlreadyInteracted) => onChange({ skipAlreadyInteracted })}
              />
            </div>

            <div className="mt-4 pt-4 border-t border-[#ECEEF2]">
              <label htmlFor="skip-handle-input" className="block text-xs font-medium text-[#374151] mb-2">
                Excluded Handles
              </label>
              <div className="flex gap-2">
                <input
                  id="skip-handle-input"
                  type="text"
                  value={newHandle}
                  onChange={(e) => setNewHandle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addHandle();
                    }
                  }}
                  placeholder="e.g. nationalgeographic"
                  className="flex-1 h-9 px-3 text-sm border border-[#D0D5DD] rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25 focus:border-[#0F62FE]"
                />
                <button
                  type="button"
                  onClick={addHandle}
                  className="px-3.5 h-9 text-xs font-medium text-[#111827] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
                >
                  Add
                </button>
              </div>
              {config.skipHandles.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {config.skipHandles.map((handle) => (
                    <button
                      key={handle}
                      type="button"
                      onClick={() => removeHandle(handle)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono text-[#374151] bg-[#F2F4F7] rounded-md hover:bg-[#E4E7EC] transition-colors"
                      title={`Remove @${handle}`}
                    >
                      @{handle}
                      <X className="w-3 h-3 text-[#6B7280]" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right: Visual pacing & cursor previews */}
        <div className="xl:col-span-5 space-y-5 xl:sticky xl:top-20">
          <CursorPathPreview config={config} />

          {/* Randomized Delay Timeline */}
          <div className="bg-white border border-[#E4E7EC] rounded-lg p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[#111827]">Sampled Delay Schedule</h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Next 16 intervals ({config.gaussianJitter ? 'bell-weighted' : 'uniform'} jitter).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSampleSeed((s) => s + 1)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                Resample
              </button>
            </div>

            <div className="h-40 flex items-end gap-1.5 pt-4 pb-1 border-b border-[#E4E7EC]">
              {sampledIntervals.map((bar) => {
                const heightPct = Math.max(8, Math.round((bar.delay / maxBar) * 100));
                return (
                  <div key={bar.index} className="flex-1 flex flex-col items-center justify-end h-full group relative">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-sm transition-colors duration-150 ${
                        bar.isBreak ? 'bg-[#D97706]' : 'bg-[#0F62FE]/80 group-hover:bg-[#0F62FE]'
                      }`}
                      title={`#${bar.index}: ${bar.delay}s${bar.isBreak ? ' (followed by micro-break)' : ''}`}
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between mt-3 text-[11.5px] text-[#6B7280] font-mono tabular-nums">
              <span>Min {config.minDelaySec}s</span>
              <span>Avg {stats.avgDelaySec}s</span>
              <span>Max {config.maxDelaySec}s</span>
            </div>
            {config.enableMicroBreaks && (
              <div className="text-[11.5px] text-[#B45309] mt-2">
                Amber bars mark automatic {config.breakMinMinutes}–{config.breakMaxMinutes} min micro-breaks.
              </div>
            )}
          </div>

          {/* Honest Transparency Note */}
          <div className="bg-white border border-[#E4E7EC] rounded-lg p-5 text-xs text-[#4B5563] leading-relaxed">
            <div className="font-semibold text-[#111827] mb-1">Important note on browser automation</div>
            <p>
              Automated liking and following can violate Instagram&apos;s Terms of Service and may still trigger
              temporary action blocks regardless of delay settings. Script-dispatched pointer and mouse events always
              report <code className="text-[#111827]">event.isTrusted === false</code> in the browser. Use Dry-Run
              mode first, keep daily caps conservative, and pause immediately if prompted by Instagram.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
