import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Heart, RotateCcw, ShieldAlert } from 'lucide-react';
import {
  ExtensionConfig,
  Point,
  buildHumanCursorPath,
  sampleDelay,
} from '../extension/types';
import { OfflineAccountPanel, OfflineProfile } from './OfflineAccountPanel';

interface SimulatorViewProps {
  config: ExtensionConfig;
  onChange: (patch: Partial<ExtensionConfig>) => void;
}

interface MockPost {
  id: string;
  handle: string;
  location: string;
  caption: string;
  image: string;
  fallbackTone: string;
  verified?: boolean;
  isPrivate?: boolean;
  liked: boolean;
  followed: boolean;
  highlighted?: 'like' | 'follow' | null;
}

interface SimLog {
  id: number;
  time: string;
  kind: 'like' | 'follow' | 'skip' | 'cursor' | 'block' | 'info';
  text: string;
}

interface PersistedOfflineSession {
  profile: OfflineProfile;
  likesCount: number;
  followsCount: number;
  skippedCount: number;
  likedHandles: string[];
  followedHandles: string[];
  logs: SimLog[];
}

const OFFLINE_STORAGE_KEY = 'cadence_offline_session_v1';

const FALLBACK_TONES = [
  'from-slate-200 to-stone-300',
  'from-stone-200 to-amber-100',
  'from-slate-300 to-blue-200',
  'from-zinc-200 to-slate-200',
];

const DEFAULT_IMAGES = [
  '/src/assets/images/feed_photo_architecture_1798376664545.jpg',
  '/src/assets/images/feed_photo_ceramics_1798376664914.jpg',
  '/src/assets/images/feed_photo_coastal_1798376666193.jpg',
  '/src/assets/images/feed_photo_desk_1798376667978.jpg',
];

const INITIAL_POSTS: MockPost[] = [
  {
    id: 'p1',
    handle: 'concrete.forms',
    location: 'Copenhagen',
    caption: 'Early shadow geometry across the courtyard annex before opening.',
    image: DEFAULT_IMAGES[0],
    fallbackTone: FALLBACK_TONES[0],
    liked: false,
    followed: false,
  },
  {
    id: 'p2',
    handle: 'kiln.and.oak',
    location: 'Portland, OR',
    caption: 'First unloading of the winter stoneware batch — speckled ash glaze.',
    image: DEFAULT_IMAGES[1],
    fallbackTone: FALLBACK_TONES[1],
    liked: false,
    followed: false,
  },
  {
    id: 'p3',
    handle: 'pacific.fieldnotes',
    location: 'Olympic Coast',
    caption: 'Low tide mist lifting over basalt stacks at 06:40.',
    image: DEFAULT_IMAGES[2],
    fallbackTone: FALLBACK_TONES[2],
    verified: true,
    liked: false,
    followed: false,
  },
  {
    id: 'p4',
    handle: 'drafting.table',
    location: 'Edinburgh',
    caption: 'Slow Sunday layout notes, 35mm roll packed for the week.',
    image: DEFAULT_IMAGES[3],
    fallbackTone: FALLBACK_TONES[3],
    liked: false,
    followed: false,
  },
];

const EMPTY_SESSION: PersistedOfflineSession = {
  profile: {
    handle: '',
    followingSet: [],
    customQueueHandles: [],
  },
  likesCount: 0,
  followsCount: 0,
  skippedCount: 0,
  likedHandles: [],
  followedHandles: [],
  logs: [],
};

function loadOfflineSession(): PersistedOfflineSession {
  try {
    const raw = localStorage.getItem(OFFLINE_STORAGE_KEY);
    if (!raw) return EMPTY_SESSION;
    const parsed = JSON.parse(raw) as Partial<PersistedOfflineSession>;
    return {
      profile: {
        handle: parsed.profile?.handle || '',
        followingSet: Array.isArray(parsed.profile?.followingSet) ? parsed.profile!.followingSet : [],
        customQueueHandles: Array.isArray(parsed.profile?.customQueueHandles)
          ? parsed.profile!.customQueueHandles
          : [],
      },
      likesCount: Number(parsed.likesCount) || 0,
      followsCount: Number(parsed.followsCount) || 0,
      skippedCount: Number(parsed.skippedCount) || 0,
      likedHandles: Array.isArray(parsed.likedHandles) ? parsed.likedHandles : [],
      followedHandles: Array.isArray(parsed.followedHandles) ? parsed.followedHandles : [],
      logs: Array.isArray(parsed.logs)
        ? parsed.logs.slice(0, 30).map((entry, idx) => ({
            id: idx + 1,
            time: typeof entry?.time === 'string' ? entry.time : '',
            kind: entry?.kind ?? 'info',
            text: typeof entry?.text === 'string' ? entry.text : '',
          }))
        : [],
    };
  } catch {
    return EMPTY_SESSION;
  }
}

function nowTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function SimulatorView({ config, onChange }: SimulatorViewProps) {
  const initialSession = useMemo(() => loadOfflineSession(), []);

  const [profile, setProfile] = useState<OfflineProfile>(initialSession.profile);
  const [likedHandles, setLikedHandles] = useState<string[]>(initialSession.likedHandles);
  const [followedHandles, setFollowedHandles] = useState<string[]>(initialSession.followedHandles);
  const [highlightedMap, setHighlightedMap] = useState<Record<string, 'like' | 'follow' | null>>({});

  const [running, setRunning] = useState(false);
  const [dryRun, setDryRun] = useState(config.dryRunByDefault);
  const [fastPreview, setFastPreview] = useState(true);
  const [blockedModal, setBlockedModal] = useState(false);
  const [likesCount, setLikesCount] = useState(initialSession.likesCount);
  const [followsCount, setFollowsCount] = useState(initialSession.followsCount);
  const [skippedCount, setSkippedCount] = useState(initialSession.skippedCount);
  const [statusText, setStatusText] = useState(
    initialSession.profile.handle
      ? `Offline mode · @${initialSession.profile.handle}`
      : 'Offline mode · ready to preview'
  );
  const [logs, setLogs] = useState<SimLog[]>(initialSession.logs);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Build visible discovery posts from imported custom handles (if any) or sample editorial posts
  const posts = useMemo<MockPost[]>(() => {
    const uniqueHandles = Array.from(new Set(profile.customQueueHandles)).slice(0, 12);
    const customPosts: MockPost[] = uniqueHandles.map((h, i) => ({
      id: `custom_${h}`,
      handle: h,
      location: 'Imported offline queue',
      caption: `Local offline profile snapshot for @${h}. Ready for Dry-Run or paced simulation.`,
      image: DEFAULT_IMAGES[i % DEFAULT_IMAGES.length],
      fallbackTone: FALLBACK_TONES[i % FALLBACK_TONES.length],
      liked: likedHandles.includes(h),
      followed: followedHandles.includes(h),
      highlighted: highlightedMap[`custom_${h}`] || null,
    }));

    if (customPosts.length > 0) return customPosts;

    return INITIAL_POSTS.map((p) => ({
      ...p,
      liked: likedHandles.includes(p.handle),
      followed: followedHandles.includes(p.handle),
      highlighted: highlightedMap[p.id] || null,
    }));
  }, [profile.customQueueHandles, likedHandles, followedHandles, highlightedMap]);

  // Persist offline session state across reloads
  useEffect(() => {
    const payload: PersistedOfflineSession = {
      profile,
      likesCount,
      followsCount,
      skippedCount,
      likedHandles,
      followedHandles,
      logs: logs.slice(0, 30),
    };
    try {
      localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [profile, likesCount, followsCount, skippedCount, likedHandles, followedHandles, logs]);

  // Virtual cursor & scrollable feed refs
  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const articleRefs = useRef<Record<string, HTMLElement | null>>({});
  const likeRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const followRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const cursorPosRef = useRef<Point>({ x: 160, y: 120 });

  const [cursorPos, setCursorPos] = useState<Point>({ x: 160, y: 120 });
  const [trailPoints, setTrailPoints] = useState<Point[]>([]);
  const [ripple, setRipple] = useState<{ x: number; y: number; color: string; id: number } | null>(null);
  const [cursorVisible, setCursorVisible] = useState(false);
  const [scrollPercent, setScrollPercent] = useState(0);

  const runTokenRef = useRef(0);
  const logIdRef = useRef(initialSession.logs.reduce((m, l) => Math.max(m, l.id), 0));
  const nextIndexRef = useRef(0);

  const pushLog = useCallback((kind: SimLog['kind'], text: string) => {
    const id = logIdRef.current + 1;
    logIdRef.current = id;
    const time = nowTime();
    setLogs((prev) => [{ id, time, kind, text }, ...prev].slice(0, 30));
  }, []);

  const sleepCancellable = useCallback((ms: number, token: number) => {
    return new Promise<boolean>((resolve) => {
      const target = Date.now() + ms;
      const tick = () => {
        if (token !== runTokenRef.current) return resolve(false);
        const rem = target - Date.now();
        if (rem <= 0) return resolve(true);
        setTimeout(tick, Math.min(rem, 80));
      };
      tick();
    });
  }, []);

  const animateCursorTo = useCallback(
    async (end: Point, token: number, speedScale: number): Promise<boolean> => {
      const start = cursorPosRef.current;
      const path = buildHumanCursorPath(
        start,
        end,
        config.simulateCursor ? config.cursorCurveIntensity : 0,
        config.simulateCursor && config.cursorOvershoot,
        26
      );

      setCursorVisible(config.showCursorOverlay || config.simulateCursor);
      setTrailPoints(config.simulateCursor ? path.points : [start, end]);

      const totalMs = config.simulateCursor
        ? Math.max(180, Math.round(720 / speedScale))
        : Math.max(60, Math.round(120 / speedScale));
      const stepMs = totalMs / Math.max(1, path.points.length);

      for (const pt of path.points) {
        if (token !== runTokenRef.current) return false;
        cursorPosRef.current = pt;
        setCursorPos(pt);
        await sleepCancellable(stepMs, token);
      }
      return true;
    },
    [config.simulateCursor, config.cursorCurveIntensity, config.cursorOvershoot, config.showCursorOverlay, sleepCancellable]
  );

  const getRelativePoint = useCallback(
    (el: HTMLElement | null): Point | null => {
      const container = feedRef.current;
      if (!el || !container) return null;
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const fx = config.randomClickOffset ? sampleDelay(0.25, 0.75, true) : 0.5;
      const fy = config.randomClickOffset ? sampleDelay(0.28, 0.72, true) : 0.5;
      return {
        x: eRect.left - cRect.left + eRect.width * fx,
        y: eRect.top - cRect.top + eRect.height * fy,
      };
    },
    [config.randomClickOffset]
  );

  const updateScrollPercent = useCallback(() => {
    const vp = scrollViewportRef.current;
    if (!vp) return;
    const maxScroll = Math.max(1, vp.scrollHeight - vp.clientHeight);
    setScrollPercent(Math.min(100, Math.max(0, Math.round((vp.scrollTop / maxScroll) * 100))));
  }, []);

  const scrollFeedToPost = useCallback(
    async (postId: string, token: number, speedScale: number): Promise<boolean> => {
      const vp = scrollViewportRef.current;
      const el = articleRefs.current[postId];
      if (!vp || !el || !config.enableAutoScroll) return true;

      const vRect = vp.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const targetScrollTop = Math.max(
        0,
        Math.min(vp.scrollHeight - vp.clientHeight, vp.scrollTop + (eRect.top - vRect.top) - 24)
      );
      const delta = targetScrollTop - vp.scrollTop;
      if (Math.abs(delta) < 12) return true;

      if (!config.variableScrollRhythm) {
        vp.scrollTo({ top: targetScrollTop, behavior: 'smooth' });
        const pauseMs = Math.max(220, (sampleDelay(config.scrollPauseMinSec, config.scrollPauseMaxSec, true) * 1000) / speedScale);
        return sleepCancellable(pauseMs, token);
      }

      const bursts = Math.max(2, Math.min(4, Math.ceil(Math.abs(delta) / 180)));
      let remaining = delta;
      for (let i = 0; i < bursts; i++) {
        if (token !== runTokenRef.current) return false;
        const chunk = i === bursts - 1 ? remaining : remaining * sampleDelay(0.3, 0.55, false);
        remaining -= chunk;
        vp.scrollBy({ top: chunk, behavior: 'smooth' });
        const stepWait = Math.max(120, Math.round(sampleDelay(220, 460, false) / speedScale));
        await sleepCancellable(stepWait, token);
      }

      if (Math.random() * 100 < config.scrollBackChancePct) {
        vp.scrollBy({ top: -sampleDelay(40, 100, false), behavior: 'smooth' });
        await sleepCancellable(Math.max(160, Math.round(420 / speedScale)), token);
        vp.scrollTo({ top: targetScrollTop, behavior: 'smooth' });
        await sleepCancellable(Math.max(140, Math.round(320 / speedScale)), token);
      }

      const pauseMs = Math.max(
        220,
        (sampleDelay(config.scrollPauseMinSec, config.scrollPauseMaxSec, config.gaussianJitter) * 1000) / speedScale
      );
      return sleepCancellable(pauseMs, token);
    },
    [
      config.enableAutoScroll,
      config.gaussianJitter,
      config.scrollBackChancePct,
      config.scrollPauseMaxSec,
      config.scrollPauseMinSec,
      config.variableScrollRhythm,
      sleepCancellable,
    ]
  );

  const handleManualScrollStep = useCallback(() => {
    const vp = scrollViewportRef.current;
    if (!vp) return;
    const maxScroll = Math.max(0, vp.scrollHeight - vp.clientHeight);
    if (vp.scrollTop >= maxScroll - 8) {
      vp.scrollTo({ top: 0, behavior: 'smooth' });
      pushLog('info', 'Auto-scroll: returned smoothly to top');
      return;
    }
    const step = sampleDelay(config.scrollStepMinPx, config.scrollStepMaxPx, config.gaussianJitter);
    vp.scrollBy({ top: step, behavior: 'smooth' });
    pushLog('info', `Auto-scroll: stepped ${Math.round(step)}px down feed`);
  }, [config.gaussianJitter, config.scrollStepMaxPx, config.scrollStepMinPx, pushLog]);

  const stopSimulation = useCallback((reason = 'Paused by user') => {
    runTokenRef.current += 1;
    setRunning(false);
    setStatusText(reason);
  }, []);

  const triggerActionBlock = useCallback(() => {
    setBlockedModal(true);
    stopSimulation('Circuit breaker tripped');
    pushLog('block', 'Detected "Try Again Later" modal — halted immediately');
  }, [pushLog, stopSimulation]);

  const resetCountersOnly = useCallback(() => {
    stopSimulation(profile.handle ? `Offline mode · @${profile.handle}` : 'Offline mode · ready to preview');
    setLikedHandles([]);
    setFollowedHandles([]);
    setHighlightedMap({});
    setLikesCount(0);
    setFollowsCount(0);
    setSkippedCount(0);
    setBlockedModal(false);
    setLogs([]);
    setTrailPoints([]);
    setRipple(null);
    setCursorVisible(false);
    nextIndexRef.current = 0;
  }, [profile.handle, stopSimulation]);

  const clearAllOfflineData = useCallback(() => {
    stopSimulation('Offline data cleared');
    setProfile(EMPTY_SESSION.profile);
    setLikedHandles([]);
    setFollowedHandles([]);
    setHighlightedMap({});
    setLikesCount(0);
    setFollowsCount(0);
    setSkippedCount(0);
    setBlockedModal(false);
    setLogs([]);
    setTrailPoints([]);
    setRipple(null);
    setCursorVisible(false);
    nextIndexRef.current = 0;
    try {
      localStorage.removeItem(OFFLINE_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, [stopSimulation]);

  const exportOfflineLog = useCallback(() => {
    const data = {
      exportedAt: new Date().toISOString(),
      mode: 'offline_simulator',
      accountHandle: profile.handle || null,
      counts: { likes: likesCount, follows: followsCount, skipped: skippedCount },
      likedHandles,
      followedHandles,
      configSnapshot: {
        mode: config.mode,
        minDelaySec: config.minDelaySec,
        maxDelaySec: config.maxDelaySec,
        simulateCursor: config.simulateCursor,
        cursorOvershoot: config.cursorOvershoot,
      },
      logs,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cadence-offline-log-${profile.handle || 'session'}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, [config, followedHandles, likedHandles, likesCount, followsCount, skippedCount, logs, profile.handle]);

  const runSimulationLoop = useCallback(async () => {
    const token = ++runTokenRef.current;
    const speedScale = fastPreview ? 6 : 1;
    const who = profile.handle ? ` as @${profile.handle}` : '';

    setStatusText(dryRun ? `Dry-run active${who} — highlighting only` : `Offline run${who}`);
    pushLog('info', dryRun ? `Started offline dry-run${who}` : `Started offline session${who}`);

    while (token === runTokenRef.current) {
      if (posts.length === 0) break;
      const idx = nextIndexRef.current % posts.length;
      nextIndexRef.current += 1;
      const post = posts[idx];
      const lower = post.handle.toLowerCase();

      // Auto-scroll viewport smoothly to next post before inspecting or clicking
      if (config.enableAutoScroll) {
        setStatusText(`Auto-scrolling to @${post.handle}`);
        const scrolled = await scrollFeedToPost(post.id, token, speedScale);
        if (!scrolled) break;
      }

      // 1. Skip checks (own handle, skip list, imported following.json, verified, private)
      if (profile.handle && lower === profile.handle.toLowerCase()) {
        setSkippedCount((n) => n + 1);
        pushLog('skip', `Skipped @${post.handle} (your own account)`);
        await sleepCancellable(500, token);
        continue;
      }
      if (profile.followingSet.includes(lower)) {
        setSkippedCount((n) => n + 1);
        pushLog('skip', `Skipped @${post.handle} (already in following.json)`);
        await sleepCancellable(550, token);
        continue;
      }
      if (config.skipHandles.includes(lower)) {
        setSkippedCount((n) => n + 1);
        pushLog('skip', `Skipped @${post.handle} (skip list)`);
        await sleepCancellable(550, token);
        continue;
      }
      if (config.skipVerified && post.verified) {
        setSkippedCount((n) => n + 1);
        pushLog('skip', `Skipped @${post.handle} (verified badge)`);
        await sleepCancellable(600, token);
        continue;
      }
      if (config.skipPrivate && post.isPrivate) {
        setSkippedCount((n) => n + 1);
        pushLog('skip', `Skipped @${post.handle} (private account)`);
        await sleepCancellable(600, token);
        continue;
      }

      // 2. Natural skip chance
      if (Math.random() * 100 < config.naturalSkipChancePct) {
        setSkippedCount((n) => n + 1);
        setStatusText(`Viewing @${post.handle} (natural skip)`);
        pushLog('skip', `Viewed @${post.handle} without engaging`);
        const dwell =
          sampleDelay(config.readingDwellMinSec * 1000, config.readingDwellMaxSec * 1000, config.gaussianJitter) /
          speedScale;
        await sleepCancellable(Math.max(300, dwell), token);
        continue;
      }

      // 3. Like step
      if (config.mode === 'like_only' || config.mode === 'like_and_follow') {
        const likeBtn = likeRefs.current[post.id];
        const pt = getRelativePoint(likeBtn);
        if (pt) {
          setStatusText(`Moving cursor to @${post.handle} Like`);
          const moved = await animateCursorTo(pt, token, speedScale);
          if (!moved) break;

          const hoverMs = sampleDelay(config.hoverDwellMinMs, config.hoverDwellMaxMs, true) / speedScale;
          await sleepCancellable(Math.max(80, hoverMs), token);

          setRipple({ x: pt.x, y: pt.y, color: dryRun ? '#0F62FE' : '#15803D', id: Date.now() });
          setHighlightedMap((prev) => ({ ...prev, [post.id]: 'like' }));
          if (!dryRun) {
            setLikedHandles((prev) => (prev.includes(post.handle) ? prev : [...prev, post.handle]));
            setLikesCount((n) => n + 1);
          }
          pushLog('like', dryRun ? `Dry-run highlighted Like on @${post.handle}` : `Liked post by @${post.handle}`);
        }
      }

      // 4. Offset pause + Follow step
      if (config.mode === 'follow_only' || config.mode === 'like_and_follow') {
        const offsetMs =
          sampleDelay(
            config.likeToFollowOffsetMinSec * 1000,
            config.likeToFollowOffsetMaxSec * 1000,
            config.gaussianJitter
          ) / speedScale;
        await sleepCancellable(Math.max(180, offsetMs), token);

        const followBtn = followRefs.current[post.id];
        const pt = getRelativePoint(followBtn);
        if (pt) {
          setStatusText(`Moving cursor to @${post.handle} Follow`);
          const moved = await animateCursorTo(pt, token, speedScale);
          if (!moved) break;

          const hoverMs = sampleDelay(config.hoverDwellMinMs, config.hoverDwellMaxMs, true) / speedScale;
          await sleepCancellable(Math.max(80, hoverMs), token);

          setRipple({ x: pt.x, y: pt.y, color: dryRun ? '#0F62FE' : '#15803D', id: Date.now() + 1 });
          setHighlightedMap((prev) => ({ ...prev, [post.id]: 'follow' }));
          if (!dryRun) {
            setFollowedHandles((prev) => (prev.includes(post.handle) ? prev : [...prev, post.handle]));
            setFollowsCount((n) => n + 1);
          }
          pushLog('follow', dryRun ? `Dry-run highlighted Follow on @${post.handle}` : `Followed @${post.handle}`);
        }
      }

      // 5. Randomized inter-action delay with optional idle drift
      const waitSec = sampleDelay(config.minDelaySec, config.maxDelaySec, config.gaussianJitter);
      const waitMs = Math.max(450, (waitSec * 1000) / speedScale);
      setStatusText(`Waiting ${waitSec.toFixed(1)}s${config.idleCursorDrift ? ' · idle drift' : ''}`);

      if (config.simulateCursor && config.idleCursorDrift && feedRef.current) {
        const vp = scrollViewportRef.current;
        const minY = vp ? vp.scrollTop + 40 : 40;
        const maxY = vp ? vp.scrollTop + vp.clientHeight - 40 : feedRef.current.clientHeight - 40;
        const half = waitMs / 2;
        await sleepCancellable(half, token);
        const driftPt = {
          x: Math.max(
            40,
            Math.min(feedRef.current.clientWidth - 40, cursorPosRef.current.x + sampleDelay(-90, 90, false))
          ),
          y: Math.max(
            minY,
            Math.min(Math.max(minY, maxY), cursorPosRef.current.y + sampleDelay(-60, 60, false))
          ),
        };
        await animateCursorTo(driftPt, token, speedScale * 0.7);
        await sleepCancellable(half, token);
      } else {
        await sleepCancellable(waitMs, token);
      }

      setHighlightedMap((prev) => ({ ...prev, [post.id]: null }));
    }
  }, [
    animateCursorTo,
    config,
    dryRun,
    fastPreview,
    getRelativePoint,
    posts,
    profile.followingSet,
    profile.handle,
    pushLog,
    scrollFeedToPost,
    sleepCancellable,
  ]);

  useEffect(() => {
    return () => {
      runTokenRef.current += 1;
    };
  }, []);

  const handleToggleRun = () => {
    if (running) {
      stopSimulation('Paused by user');
    } else {
      if (blockedModal) setBlockedModal(false);
      setRunning(true);
      void runSimulationLoop();
    }
  };

  const polyline = trailPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div className="space-y-5">
      {/* Header & simulation controls */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827]">
            Offline Extension Simulator
          </h1>
          <p className="text-[14.5px] text-[#4B5563] mt-1.5">
            Test curved cursor paths, pacing delays, and your own exported Instagram handle list entirely offline in
            your browser before sideloading the Edge add-on.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center p-1 bg-[#ECEEF2] rounded-lg">
            <button
              type="button"
              onClick={() => setFastPreview(false)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                !fastPreview ? 'bg-white text-[#111827] shadow-sm' : 'text-[#4B5563]'
              }`}
            >
              1× Real-Time
            </button>
            <button
              type="button"
              onClick={() => setFastPreview(true)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                fastPreview ? 'bg-white text-[#111827] shadow-sm' : 'text-[#4B5563]'
              }`}
            >
              6× Fast Preview
            </button>
          </div>
          <button
            type="button"
            onClick={triggerActionBlock}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2] transition-colors whitespace-nowrap"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Simulate Action Block
          </button>
          <button
            type="button"
            onClick={resetCountersOnly}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#374151] bg-white border border-[#D0D5DD] rounded-lg hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Run
          </button>
        </div>
      </div>

      {/* Offline Account Profile & Import Panel */}
      <OfflineAccountPanel
        profile={profile}
        onUpdateProfile={(next) => {
          setProfile(next);
          nextIndexRef.current = 0;
        }}
        stats={{ likes: likesCount, follows: followsCount, skipped: skippedCount, queued: posts.length }}
        onExportLog={exportOfflineLog}
        onClearAll={clearAllOfflineData}
      />

      {/* Side-by-side layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Realistic Edge Extension Popup Frame */}
        <div className="lg:col-span-4 flex justify-center lg:justify-start">
          <div className="w-full max-w-[348px] bg-[#F7F8FA] border border-[#D0D5DD] rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-[#E4E7EC]">
              <span className="font-semibold text-[15px] text-[#111827]">Cadence</span>
              <span className="text-[11px] font-mono text-[#6B7280] truncate max-w-[160px]">
                {profile.handle ? `@${profile.handle}` : 'Offline Preview'}
              </span>
            </div>

            <div className="py-3 border-b border-[#E4E7EC]">
              <div
                className={`text-xs font-semibold ${
                  blockedModal ? 'text-[#B91C1C]' : running ? 'text-[#0F62FE]' : 'text-[#111827]'
                }`}
              >
                {blockedModal
                  ? 'Action Block Pause'
                  : running
                    ? dryRun
                      ? 'Running (Dry-Run)'
                      : 'Running (Offline)'
                    : 'Idle'}
              </div>
              <div className="text-xs text-[#4B5563] mt-0.5 truncate">{statusText}</div>
            </div>

            <div className="py-3 space-y-3 border-b border-[#E4E7EC]">
              <div>
                <label className="block text-[11px] font-medium text-[#4B5563] mb-1">Discovery Mode</label>
                <select
                  value={config.mode}
                  onChange={(e) => onChange({ mode: e.target.value as ExtensionConfig['mode'], preset: 'custom' })}
                  className="w-full h-8 px-2.5 text-xs bg-white border border-[#D0D5DD] rounded-md"
                >
                  <option value="like_and_follow">Like &amp; Follow</option>
                  <option value="like_only">Like Only</option>
                  <option value="follow_only">Follow Only</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-white border border-[#E4E7EC] rounded-md px-2.5 py-1.5">
                  <div className="text-[10.5px] text-[#6B7280]">Min Delay</div>
                  <div className="font-mono tabular-nums font-medium">{config.minDelaySec}s</div>
                </div>
                <div className="bg-white border border-[#E4E7EC] rounded-md px-2.5 py-1.5">
                  <div className="text-[10.5px] text-[#6B7280]">Max Delay</div>
                  <div className="font-mono tabular-nums font-medium">{config.maxDelaySec}s</div>
                </div>
              </div>

              <label className="flex items-center justify-between text-xs text-[#374151] cursor-pointer">
                <span>Dry-run mode (highlight only)</span>
                <input
                  type="checkbox"
                  checked={dryRun}
                  onChange={(e) => setDryRun(e.target.checked)}
                  className="accent-[#0F62FE] w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between text-xs text-[#374151] cursor-pointer">
                <span>Curved cursor &amp; hover dwell</span>
                <input
                  type="checkbox"
                  checked={config.simulateCursor}
                  onChange={(e) => onChange({ simulateCursor: e.target.checked, preset: 'custom' })}
                  className="accent-[#0F62FE] w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between text-xs text-[#374151] cursor-pointer">
                <span>Auto-scroll through feed</span>
                <input
                  type="checkbox"
                  checked={config.enableAutoScroll}
                  onChange={(e) => onChange({ enableAutoScroll: e.target.checked, preset: 'custom' })}
                  className="accent-[#0F62FE] w-4 h-4"
                />
              </label>

              <button
                type="button"
                onClick={handleToggleRun}
                className={`w-full py-2.5 text-xs font-semibold text-white rounded-md transition-colors ${
                  running ? 'bg-[#B91C1C] hover:bg-[#991B1B]' : 'bg-[#0F62FE] hover:bg-[#0353E9]'
                }`}
              >
                {running ? 'Pause Discovery' : 'Start Offline Run'}
              </button>
            </div>

            <div className="py-3 space-y-2.5 border-b border-[#E4E7EC]">
              <div>
                <div className="flex justify-between text-[11px] text-[#4B5563] mb-1">
                  <span>Likes today (offline)</span>
                  <span className="font-mono tabular-nums">
                    {likesCount} / {config.maxLikesPerDay}
                  </span>
                </div>
                <div className="h-1.5 bg-[#E4E7EC] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F62FE] transition-all duration-200"
                    style={{ width: `${Math.min(100, (likesCount / Math.max(1, config.maxLikesPerDay)) * 100)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-[#4B5563] mb-1">
                  <span>Follows today (offline)</span>
                  <span className="font-mono tabular-nums">
                    {followsCount} / {config.maxFollowsPerDay}
                  </span>
                </div>
                <div className="h-1.5 bg-[#E4E7EC] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F62FE] transition-all duration-200"
                    style={{ width: `${Math.min(100, (followsCount / Math.max(1, config.maxFollowsPerDay)) * 100)}%` }}
                  />
                </div>
              </div>
              <div className="text-[11px] text-[#6B7280] font-mono tabular-nums">
                Skipped: {skippedCount}
              </div>
            </div>

            <div className="pt-3">
              <div className="text-[11px] font-semibold text-[#4B5563] mb-1.5">Activity Log (Saved Offline)</div>
              <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {logs.length === 0 ? (
                  <li className="text-[11.5px] text-[#6B7280] bg-white border border-[#E4E7EC] rounded px-2.5 py-2">
                    Click Start Offline Run to preview cursor paths and pacing.
                  </li>
                ) : (
                  logs.map((item) => (
                    <li
                      key={item.id}
                      className={`text-[11px] bg-white border rounded px-2 py-1.5 ${
                        item.kind === 'block'
                          ? 'border-[#FECACA] text-[#B91C1C]'
                          : 'border-[#E4E7EC] text-[#374151]'
                      }`}
                    >
                      <span className="font-mono text-[#6B7280] mr-1.5">{item.time}</span>
                      {item.text}
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>
        </div>

        {/* Right: Scrollable Discovery Feed with Live Curved Cursor Overlay */}
        <div className="lg:col-span-8">
          <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#ECEEF2] bg-white">
              <div className="text-sm font-semibold text-[#111827]">
                {profile.customQueueHandles.length > 0
                  ? `Your Imported Offline Queue (${profile.customQueueHandles.length} accounts)`
                  : 'Sample Offline Discovery Feed'}
              </div>
              <div className="flex items-center gap-3 text-xs text-[#6B7280]">
                <span className="font-mono tabular-nums">Scroll {scrollPercent}%</span>
                <button
                  type="button"
                  onClick={handleManualScrollStep}
                  className="px-2.5 py-1 text-xs font-medium text-[#374151] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
                >
                  {scrollPercent >= 96 ? 'Scroll to Top' : 'Scroll Step'}
                </button>
              </div>
            </div>

            <div
              ref={scrollViewportRef}
              onScroll={updateScrollPercent}
              className="max-h-[580px] overflow-y-auto"
            >
              <div ref={feedRef} className="relative p-5">
                {blockedModal && (
                  <div className="mb-4 p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-lg flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
                    <div className="text-xs text-[#7F1D1D] flex-1">
                      <div className="font-semibold text-sm mb-0.5">Try Again Later — Action Blocked</div>
                      <p>
                        Simulated Instagram restriction modal detected. Cadence&apos;s circuit breaker immediately
                        paused the loop and started a {config.pauseCooldownMinutes}-minute cooldown.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBlockedModal(false)}
                      className="text-xs font-medium text-[#B91C1C] underline shrink-0"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <div className="space-y-4 max-w-[540px] mx-auto">
                  {posts.map((post) => {
                    const alreadyFollowing = profile.followingSet.includes(post.handle.toLowerCase());
                    return (
                      <article
                        key={post.id}
                        ref={(el) => {
                          articleRefs.current[post.id] = el;
                        }}
                        className="border border-[#E4E7EC] rounded-lg overflow-hidden bg-white flex flex-col"
                      >
                    <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#ECEEF2]">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#111827] truncate">
                          <span>@{post.handle}</span>
                          {post.verified && (
                            <span className="text-[11px] font-normal text-[#0F62FE]">Verified</span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#6B7280]">{post.location}</div>
                      </div>
                      <button
                        ref={(el) => {
                          followRefs.current[post.id] = el;
                        }}
                        type="button"
                        onClick={() =>
                          setFollowedHandles((prev) =>
                            prev.includes(post.handle)
                              ? prev.filter((h) => h !== post.handle)
                              : [...prev, post.handle]
                          )
                        }
                        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          post.followed || alreadyFollowing
                            ? 'bg-[#F2F4F7] text-[#374151]'
                            : 'bg-[#0F62FE] text-white hover:bg-[#0353E9]'
                        } ${post.highlighted === 'follow' ? 'ring-2 ring-dashed ring-[#0F62FE] ring-offset-2' : ''}`}
                      >
                        {alreadyFollowing ? 'Following' : post.followed ? 'Following' : 'Follow'}
                      </button>
                    </div>

                    <div className={`relative aspect-[4/3] bg-gradient-to-br ${post.fallbackTone} overflow-hidden`}>
                      {!failedImages[post.id] ? (
                        <img
                          src={post.image}
                          alt={post.caption}
                          referrerPolicy="no-referrer"
                          onError={() => setFailedImages((prev) => ({ ...prev, [post.id]: true }))}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-[#4B5563] p-4 text-center">
                          @{post.handle}
                        </div>
                      )}
                    </div>

                    <div className="px-3.5 py-3 flex-1 flex flex-col justify-between gap-2">
                      <p className="text-xs text-[#374151] leading-relaxed">{post.caption}</p>
                      <div className="flex items-center justify-between pt-1">
                        <button
                          ref={(el) => {
                            likeRefs.current[post.id] = el;
                          }}
                          type="button"
                          onClick={() =>
                            setLikedHandles((prev) =>
                              prev.includes(post.handle)
                                ? prev.filter((h) => h !== post.handle)
                                : [...prev, post.handle]
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                            post.liked ? 'text-[#B91C1C] bg-[#FEF2F2]' : 'text-[#374151] hover:bg-[#F2F4F7]'
                          } ${post.highlighted === 'like' ? 'ring-2 ring-dashed ring-[#0F62FE] ring-offset-2' : ''}`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${post.liked ? 'fill-current' : ''}`} />
                          {post.liked ? 'Liked' : 'Like'}
                        </button>
                        {alreadyFollowing ? (
                          <span className="text-[11px] text-[#6B7280]">Auto-skipped (following)</span>
                        ) : post.verified && config.skipVerified ? (
                          <span className="text-[11px] text-[#6B7280]">Skipped by filter</span>
                        ) : null}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {cursorVisible && (
              <svg className="pointer-events-none absolute inset-0 w-full h-full z-20" aria-hidden="true">
                {trailPoints.length > 1 && (
                  <polyline
                    points={polyline}
                    fill="none"
                    stroke="#0F62FE"
                    strokeOpacity="0.48"
                    strokeWidth="1.75"
                    strokeDasharray="4 4"
                    strokeLinecap="round"
                  />
                )}
                {ripple && (
                  <circle
                    key={ripple.id}
                    cx={ripple.x}
                    cy={ripple.y}
                    r="16"
                    fill={ripple.color}
                    fillOpacity="0.16"
                    stroke={ripple.color}
                    strokeWidth="1.5"
                    strokeOpacity="0.7"
                  />
                )}
              </svg>
            )}

            {cursorVisible && (
              <div
                className="pointer-events-none absolute z-30 -translate-x-1 -translate-y-1 transition-opacity duration-150"
                style={{
                  left: `${cursorPos.x}px`,
                  top: `${cursorPos.y}px`,
                }}
                aria-hidden="true"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M5 3L19 12L12.2 13.6L9.4 20.5L5 3Z"
                    fill="#0F62FE"
                    stroke="#FFFFFF"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
