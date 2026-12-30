export type ActionMode = 'like_and_follow' | 'like_only' | 'follow_only';
export type PresetId = 'conservative' | 'balanced' | 'discovery' | 'custom';
export type RiskTier = 'Low' | 'Moderate' | 'High';
export type TargetBrowser = 'edge' | 'chrome' | 'firefox';

export const BROWSER_META: Record<
  TargetBrowser,
  {
    label: string;
    shortLabel: string;
    engine: string;
    zipName: string;
    folderName: string;
    extensionsUrl: string;
  }
> = {
  edge: {
    label: 'Microsoft Edge',
    shortLabel: 'Edge',
    engine: 'Chromium MV3',
    zipName: 'cadence-edge-extension.zip',
    folderName: 'cadence-edge-extension',
    extensionsUrl: 'edge://extensions',
  },
  chrome: {
    label: 'Google Chrome',
    shortLabel: 'Chrome',
    engine: 'Chromium MV3',
    zipName: 'cadence-chrome-extension.zip',
    folderName: 'cadence-chrome-extension',
    extensionsUrl: 'chrome://extensions',
  },
  firefox: {
    label: 'Mozilla Firefox',
    shortLabel: 'Firefox',
    engine: 'Gecko MV3',
    zipName: 'cadence-firefox-addon.zip',
    folderName: 'cadence-firefox-addon',
    extensionsUrl: 'about:debugging#/runtime/this-firefox',
  },
};

export interface DownloadCounts {
  total: number;
  edge: number;
  chrome: number;
  firefox: number;
}

export interface ExtensionConfig {
  preset: PresetId;
  mode: ActionMode;
  dryRunByDefault: boolean;

  // Delay & jitter
  minDelaySec: number;
  maxDelaySec: number;
  gaussianJitter: boolean;
  likeToFollowOffsetMinSec: number;
  likeToFollowOffsetMaxSec: number;

  // Micro-breaks
  enableMicroBreaks: boolean;
  breakEveryActions: number;
  breakMinMinutes: number;
  breakMaxMinutes: number;

  // Safety caps
  maxLikesPerHour: number;
  maxLikesPerDay: number;
  maxFollowsPerHour: number;
  maxFollowsPerDay: number;

  // Active schedule
  enableActiveWindow: boolean;
  activeStartHour: number; // 0-23
  activeEndHour: number;   // 0-23

  // Targeting filters
  skipPrivate: boolean;
  skipVerified: boolean;
  skipAlreadyInteracted: boolean;
  skipHandles: string[];

  // Hashtag-specific discovery
  enableHashtagMode: boolean;
  targetHashtags: string[];
  maxPostsPerHashtag: number;
  matchHashtagInCaptionOnly: boolean;

  // Human-like interaction behavior
  simulateCursor: boolean;
  showCursorOverlay: boolean;
  cursorCurveIntensity: number; // 0.1 - 1.0
  cursorOvershoot: boolean;
  randomClickOffset: boolean;
  hoverDwellMinMs: number;
  hoverDwellMaxMs: number;
  idleCursorDrift: boolean;
  readingDwellMinSec: number;
  readingDwellMaxSec: number;
  variableScrollRhythm: boolean;
  scrollBackChancePct: number; // 0 - 35
  naturalSkipChancePct: number; // 0 - 40

  // Auto-scroll through feed
  enableAutoScroll: boolean;
  scrollStepMinPx: number;
  scrollStepMaxPx: number;
  scrollPauseMinSec: number;
  scrollPauseMaxSec: number;
  maxScrollsWithoutNewPosts: number;
  autoScrollBackToTop: boolean;

  // Circuit breaker
  pauseOnActionBlock: boolean;
  pauseCooldownMinutes: number;

  // Custom DOM selector overrides (for Options page)
  customLikeSelector: string;
  customFollowSelector: string;
}

export const DEFAULT_CONFIG: ExtensionConfig = {
  preset: 'conservative',
  mode: 'like_and_follow',
  dryRunByDefault: true,

  minDelaySec: 28,
  maxDelaySec: 55,
  gaussianJitter: true,
  likeToFollowOffsetMinSec: 5,
  likeToFollowOffsetMaxSec: 12,

  enableMicroBreaks: true,
  breakEveryActions: 8,
  breakMinMinutes: 6,
  breakMaxMinutes: 14,

  maxLikesPerHour: 18,
  maxLikesPerDay: 90,
  maxFollowsPerHour: 10,
  maxFollowsPerDay: 45,

  enableActiveWindow: true,
  activeStartHour: 8,
  activeEndHour: 22,

  skipPrivate: true,
  skipVerified: true,
  skipAlreadyInteracted: true,
  skipHandles: ['instagram', 'creators', 'official'],

  enableHashtagMode: false,
  targetHashtags: ['architecture', 'ceramics', 'filmphotography'],
  maxPostsPerHashtag: 6,
  matchHashtagInCaptionOnly: false,

  simulateCursor: true,
  showCursorOverlay: true,
  cursorCurveIntensity: 0.55,
  cursorOvershoot: true,
  randomClickOffset: true,
  hoverDwellMinMs: 280,
  hoverDwellMaxMs: 760,
  idleCursorDrift: true,
  readingDwellMinSec: 2.2,
  readingDwellMaxSec: 6.0,
  variableScrollRhythm: true,
  scrollBackChancePct: 12,
  naturalSkipChancePct: 15,

  enableAutoScroll: true,
  scrollStepMinPx: 380,
  scrollStepMaxPx: 720,
  scrollPauseMinSec: 2.0,
  scrollPauseMaxSec: 5.2,
  maxScrollsWithoutNewPosts: 6,
  autoScrollBackToTop: false,

  pauseOnActionBlock: true,
  pauseCooldownMinutes: 120,

  customLikeSelector: '',
  customFollowSelector: '',
};

export const PRESET_CONFIGS: Record<Exclude<PresetId, 'custom'>, Partial<ExtensionConfig>> = {
  conservative: {
    preset: 'conservative',
    minDelaySec: 28,
    maxDelaySec: 55,
    gaussianJitter: true,
    likeToFollowOffsetMinSec: 5,
    likeToFollowOffsetMaxSec: 12,
    enableMicroBreaks: true,
    breakEveryActions: 8,
    breakMinMinutes: 6,
    breakMaxMinutes: 14,
    maxLikesPerHour: 18,
    maxLikesPerDay: 90,
    maxFollowsPerHour: 10,
    maxFollowsPerDay: 45,
    simulateCursor: true,
    cursorCurveIntensity: 0.55,
    cursorOvershoot: true,
    randomClickOffset: true,
    hoverDwellMinMs: 280,
    hoverDwellMaxMs: 760,
    idleCursorDrift: true,
    readingDwellMinSec: 2.2,
    readingDwellMaxSec: 6.0,
    variableScrollRhythm: true,
    scrollBackChancePct: 12,
    naturalSkipChancePct: 15,
    enableAutoScroll: true,
    scrollStepMinPx: 340,
    scrollStepMaxPx: 620,
    scrollPauseMinSec: 2.4,
    scrollPauseMaxSec: 5.8,
    maxScrollsWithoutNewPosts: 6,
    autoScrollBackToTop: false,
  },
  balanced: {
    preset: 'balanced',
    minDelaySec: 16,
    maxDelaySec: 34,
    gaussianJitter: true,
    likeToFollowOffsetMinSec: 3,
    likeToFollowOffsetMaxSec: 9,
    enableMicroBreaks: true,
    breakEveryActions: 12,
    breakMinMinutes: 4,
    breakMaxMinutes: 9,
    maxLikesPerHour: 28,
    maxLikesPerDay: 140,
    maxFollowsPerHour: 16,
    maxFollowsPerDay: 75,
    simulateCursor: true,
    cursorCurveIntensity: 0.48,
    cursorOvershoot: true,
    randomClickOffset: true,
    hoverDwellMinMs: 220,
    hoverDwellMaxMs: 600,
    idleCursorDrift: true,
    readingDwellMinSec: 1.5,
    readingDwellMaxSec: 4.5,
    variableScrollRhythm: true,
    scrollBackChancePct: 8,
    naturalSkipChancePct: 10,
    enableAutoScroll: true,
    scrollStepMinPx: 420,
    scrollStepMaxPx: 760,
    scrollPauseMinSec: 1.6,
    scrollPauseMaxSec: 3.8,
    maxScrollsWithoutNewPosts: 8,
    autoScrollBackToTop: false,
  },
  discovery: {
    preset: 'discovery',
    minDelaySec: 8,
    maxDelaySec: 18,
    gaussianJitter: true,
    likeToFollowOffsetMinSec: 2,
    likeToFollowOffsetMaxSec: 6,
    enableMicroBreaks: true,
    breakEveryActions: 18,
    breakMinMinutes: 2,
    breakMaxMinutes: 5,
    maxLikesPerHour: 45,
    maxLikesPerDay: 220,
    maxFollowsPerHour: 25,
    maxFollowsPerDay: 120,
    simulateCursor: true,
    cursorCurveIntensity: 0.4,
    cursorOvershoot: false,
    randomClickOffset: true,
    hoverDwellMinMs: 140,
    hoverDwellMaxMs: 380,
    idleCursorDrift: false,
    readingDwellMinSec: 0.8,
    readingDwellMaxSec: 2.4,
    variableScrollRhythm: true,
    scrollBackChancePct: 4,
    naturalSkipChancePct: 5,
    enableAutoScroll: true,
    scrollStepMinPx: 520,
    scrollStepMaxPx: 920,
    scrollPauseMinSec: 0.9,
    scrollPauseMaxSec: 2.4,
    maxScrollsWithoutNewPosts: 10,
    autoScrollBackToTop: true,
  },
};

export const PRESET_META: Record<Exclude<PresetId, 'custom'>, { label: string; summary: string }> = {
  conservative: {
    label: 'Conservative',
    summary: 'Slowest pace, frequent breaks, and natural skipping for cautious discovery.',
  },
  balanced: {
    label: 'Balanced',
    summary: 'Moderate delays with micro-breaks and realistic pointer movement.',
  },
  discovery: {
    label: 'Faster Discovery',
    summary: 'Shorter gaps and higher caps; carries greater risk of temporary action blocks.',
  },
};

/**
 * Sample a delay value using either uniform distribution or a 3-sample Irwin-Hall
 * bell-shaped approximation centered near the midpoint.
 */
export function sampleDelay(min: number, max: number, gaussian: boolean): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  if (hi === lo) return lo;
  if (!gaussian) {
    return lo + Math.random() * (hi - lo);
  }
  const u = (Math.random() + Math.random() + Math.random()) / 3;
  return lo + u * (hi - lo);
}

export interface Point {
  x: number;
  y: number;
}

export interface BezierPath {
  start: Point;
  c1: Point;
  c2: Point;
  end: Point;
  overshootPoint: Point | null;
  points: Point[];
}

export function cubicBezier(t: number, p0: Point, p1: Point, p2: Point, p3: Point): Point {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

export function buildHumanCursorPath(
  start: Point,
  end: Point,
  intensity: number,
  overshoot: boolean,
  steps = 28
): BezierPath {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;

  const side = Math.random() > 0.5 ? 1 : -1;
  const spread = dist * (0.14 + intensity * 0.34);

  const c1: Point = {
    x: start.x + dx * (0.24 + Math.random() * 0.14) + nx * spread * side * (0.65 + Math.random() * 0.5),
    y: start.y + dy * (0.24 + Math.random() * 0.14) + ny * spread * side * (0.65 + Math.random() * 0.5),
  };

  const c2: Point = {
    x: start.x + dx * (0.62 + Math.random() * 0.16) + nx * spread * side * (0.25 + Math.random() * 0.35),
    y: start.y + dy * (0.62 + Math.random() * 0.16) + ny * spread * side * (0.25 + Math.random() * 0.35),
  };

  const points: Point[] = [];
  let overshootPoint: Point | null = null;

  if (overshoot && dist > 36) {
    const overDist = Math.min(18, Math.max(5, dist * 0.045));
    overshootPoint = {
      x: end.x + (dx / dist) * overDist + nx * (Math.random() - 0.5) * 6,
      y: end.y + (dy / dist) * overDist + ny * (Math.random() - 0.5) * 6,
    };

    const mainSteps = Math.max(12, Math.floor(steps * 0.8));
    for (let i = 0; i <= mainSteps; i++) {
      const linearT = i / mainSteps;
      const easedT = linearT < 0.5
        ? 4 * linearT * linearT * linearT
        : 1 - Math.pow(-2 * linearT + 2, 3) / 2;
      points.push(cubicBezier(easedT, start, c1, c2, overshootPoint));
    }

    const settleSteps = Math.max(5, steps - mainSteps);
    for (let i = 1; i <= settleSteps; i++) {
      const t = i / settleSteps;
      const easeOut = 1 - Math.pow(1 - t, 2);
      points.push({
        x: overshootPoint.x + (end.x - overshootPoint.x) * easeOut,
        y: overshootPoint.y + (end.y - overshootPoint.y) * easeOut,
      });
    }
  } else {
    for (let i = 0; i <= steps; i++) {
      const linearT = i / steps;
      const easedT = linearT < 0.5
        ? 4 * linearT * linearT * linearT
        : 1 - Math.pow(-2 * linearT + 2, 3) / 2;
      points.push(cubicBezier(easedT, start, c1, c2, end));
    }
  }

  return { start, c1, c2, end, overshootPoint, points };
}

export interface PacingStats {
  avgDelaySec: number;
  estimatedActionsPerHour: number;
  dailyCeiling: number;
  riskTier: RiskTier;
  riskNote: string;
}

export function computePacingStats(cfg: ExtensionConfig): PacingStats {
  const avgDelay = (Math.min(cfg.minDelaySec, cfg.maxDelaySec) + Math.max(cfg.minDelaySec, cfg.maxDelaySec)) / 2;
  const avgDwell = (cfg.readingDwellMinSec + cfg.readingDwellMaxSec) / 2;
  const avgHover = (cfg.hoverDwellMinMs + cfg.hoverDwellMaxMs) / 2000;
  const avgOffset = cfg.mode === 'like_and_follow' ? (cfg.likeToFollowOffsetMinSec + cfg.likeToFollowOffsetMaxSec) / 2 : 0;

  const actionsPerCycle = cfg.mode === 'like_and_follow' ? 2 : 1;
  const cycleSec = avgDelay + avgDwell + avgHover + avgOffset;
  const skipFactor = 1 - cfg.naturalSkipChancePct / 100;

  let effectiveActionsPerHour = (3600 / Math.max(cycleSec, 2)) * actionsPerCycle * skipFactor;

  if (cfg.enableMicroBreaks && cfg.breakEveryActions > 0) {
    const avgBreakSec = ((cfg.breakMinMinutes + cfg.breakMaxMinutes) / 2) * 60;
    const activeWindowRatio = (cfg.breakEveryActions * (cycleSec / actionsPerCycle)) /
      (cfg.breakEveryActions * (cycleSec / actionsPerCycle) + avgBreakSec);
    effectiveActionsPerHour *= activeWindowRatio;
  }

  const capPerHour =
    cfg.mode === 'like_only'
      ? cfg.maxLikesPerHour
      : cfg.mode === 'follow_only'
        ? cfg.maxFollowsPerHour
        : cfg.maxLikesPerHour + cfg.maxFollowsPerHour;

  const estimatedActionsPerHour = Math.round(Math.min(effectiveActionsPerHour, capPerHour));

  const dailyCeiling =
    cfg.mode === 'like_only'
      ? cfg.maxLikesPerDay
      : cfg.mode === 'follow_only'
        ? cfg.maxFollowsPerDay
        : cfg.maxLikesPerDay + cfg.maxFollowsPerDay;

  let score = 0;
  if (avgDelay < 12) score += 3;
  else if (avgDelay < 22) score += 1.5;

  if (capPerHour > 55) score += 2.5;
  else if (capPerHour > 34) score += 1;

  if (dailyCeiling > 260) score += 2.5;
  else if (dailyCeiling > 150) score += 1;

  if (!cfg.enableMicroBreaks) score += 1.5;
  if (!cfg.simulateCursor) score += 0.75;
  if (!cfg.pauseOnActionBlock) score += 2;
  if (cfg.naturalSkipChancePct < 5) score += 0.5;

  if (score >= 4.5) {
    return {
      avgDelaySec: Math.round(avgDelay * 10) / 10,
      estimatedActionsPerHour,
      dailyCeiling,
      riskTier: 'High',
      riskNote: 'Short delays or high caps increase the likelihood of temporary action blocks.',
    };
  }
  if (score >= 2) {
    return {
      avgDelaySec: Math.round(avgDelay * 10) / 10,
      estimatedActionsPerHour,
      dailyCeiling,
      riskTier: 'Moderate',
      riskNote: 'Reasonable pace for established accounts; start with Dry-Run first.',
    };
  }
  return {
    avgDelaySec: Math.round(avgDelay * 10) / 10,
    estimatedActionsPerHour,
    dailyCeiling,
    riskTier: 'Low',
    riskNote: 'Conservative pacing with breaks, randomized cursor trails, and hard daily caps.',
  };
}

export function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  return `${String(h).padStart(2, '0')}:00`;
}

export function normalizeHashtag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
}

export function extractHashtagsFromText(text: string): string[] {
  const matches = text.match(/#[a-zA-Z0-9_]+/g);
  if (!matches) return [];
  return Array.from(new Set(matches.map(normalizeHashtag).filter(Boolean)));
}

