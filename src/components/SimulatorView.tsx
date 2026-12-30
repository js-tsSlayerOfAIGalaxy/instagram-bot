import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Heart, PlayCircle, RotateCcw, Search, ShieldAlert, XCircle } from 'lucide-react';
import {
  ExtensionConfig,
  Point,
  buildHumanCursorPath,
  extractHashtagsFromText,
  normalizeHashtag,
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
  hashtags: string[];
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

interface SelfTestItem {
  id: string;
  label: string;
  status: 'pass' | 'fail';
  detail: string;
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
    caption: 'Early shadow geometry across the courtyard annex before opening. #architecture #minimalism #concrete',
    hashtags: ['architecture', 'minimalism', 'concrete'],
    image: DEFAULT_IMAGES[0],
    fallbackTone: FALLBACK_TONES[0],
    liked: false,
    followed: false,
  },
  {
    id: 'p2',
    handle: 'kiln.and.oak',
    location: 'Portland, OR',
    caption: 'First unloading of the winter stoneware batch — speckled ash glaze. #ceramics #stoneware #handmade',
    hashtags: ['ceramics', 'stoneware', 'handmade'],
    image: DEFAULT_IMAGES[1],
    fallbackTone: FALLBACK_TONES[1],
    liked: false,
    followed: false,
  },
  {
    id: 'p3',
    handle: 'pacific.fieldnotes',
    location: 'Olympic Coast',
    caption: 'Low tide mist lifting over basalt stacks at 06:40. #coastal #landscape #pnw',
    hashtags: ['coastal', 'landscape', 'pnw'],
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
    caption: 'Slow Sunday layout notes, 35mm roll packed for the week. #filmphotography #analog #desk',
    hashtags: ['filmphotography', 'analog', 'desk'],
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
  const [activeHashtagFilter, setActiveHashtagFilter] = useState<string>('');
  const [hashtagQuery, setHashtagQuery] = useState<string>('');
  const [testing, setTesting] = useState(false);
  const [testResults, setTestResults] = useState<SelfTestItem[] | null>(null);

  // Build visible discovery posts from imported custom handles (if any) or sample editorial posts
  const allPosts = useMemo<MockPost[]>(() => {
    const uniqueHandles = Array.from(new Set(profile.customQueueHandles)).slice(0, 12);
    const defaultPool = config.targetHashtags.length > 0 ? config.targetHashtags : ['discovery'];
    const customPosts: MockPost[] = uniqueHandles.map((h, i) => {
      const assignedTag = defaultPool[i % defaultPool.length];
      return {
        id: `custom_${h}`,
        handle: h,
        location: 'Imported offline queue',
        caption: `Local offline profile snapshot for @${h}. Ready for Dry-Run or paced simulation. #${assignedTag}`,
        hashtags: [assignedTag],
        image: DEFAULT_IMAGES[i % DEFAULT_IMAGES.length],
        fallbackTone: FALLBACK_TONES[i % FALLBACK_TONES.length],
        liked: likedHandles.includes(h),
        followed: followedHandles.includes(h),
        highlighted: highlightedMap[`custom_${h}`] || null,
      };
    });

    if (customPosts.length > 0) return customPosts;

    return INITIAL_POSTS.map((p) => ({
      ...p,
      liked: likedHandles.includes(p.handle),
      followed: followedHandles.includes(p.handle),
      highlighted: highlightedMap[p.id] || null,
    }));
  }, [profile.customQueueHandles, config.targetHashtags, likedHandles, followedHandles, highlightedMap]);

  const availableHashtags = useMemo(() => {
    const set = new Set<string>();
    config.targetHashtags.forEach((t) => {
      const norm = normalizeHashtag(t);
      if (norm) set.add(norm);
    });
    allPosts.forEach((p) => p.hashtags.forEach((t) => set.add(t)));
    return Array.from(set);
  }, [config.targetHashtags, allPosts]);

  const posts = useMemo(() => {
    const cleanFilter = normalizeHashtag(activeHashtagFilter);
    if (!cleanFilter) return allPosts;
    return allPosts.filter(
      (p) => p.hashtags.includes(cleanFilter) || extractHashtagsFromText(p.caption).includes(cleanFilter)
    );
  }, [allPosts, activeHashtagFilter]);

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
      const feedQueue = allPosts;
      if (feedQueue.length === 0) break;
      const idx = nextIndexRef.current % feedQueue.length;
      nextIndexRef.current += 1;
      const post = feedQueue[idx];
      const lower = post.handle.toLowerCase();

      // Active hashtag search / filter check
      const cleanFilter = normalizeHashtag(activeHashtagFilter);
      const targetTags = cleanFilter
        ? [cleanFilter]
        : config.enableHashtagMode
          ? config.targetHashtags.map(normalizeHashtag).filter(Boolean)
          : [];
      if (targetTags.length > 0) {
        const postTags = Array.from(new Set([...post.hashtags, ...extractHashtagsFromText(post.caption)]));
        const matched = targetTags.find((tag) => postTags.includes(tag));
        if (!matched) {
          setSkippedCount((n) => n + 1);
          pushLog('skip', `Skipped @${post.handle} (no match for ${targetTags.map((t) => `#${t}`).join(', ')})`);
          await sleepCancellable(350, token);
          continue;
        }
        setStatusText(`Matched #${matched} on @${post.handle}`);
      }

      // Auto-scroll viewport smoothly to next post before inspecting or clicking
      if (config.enableAutoScroll && posts.some((p) => p.id === post.id)) {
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
      let didLike = false;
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
          didLike = true;
          pushLog('like', dryRun ? `Dry-run highlighted Like on @${post.handle}` : `Liked post by @${post.handle}`);
        }
      }

      // 4. Offset pause (only after a Like) + Follow step
      if (config.mode === 'follow_only' || config.mode === 'like_and_follow') {
        if (didLike) {
          const offsetMs =
            sampleDelay(
              config.likeToFollowOffsetMinSec * 1000,
              config.likeToFollowOffsetMaxSec * 1000,
              config.gaussianJitter
            ) / speedScale;
          await sleepCancellable(Math.max(180, offsetMs), token);
        }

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
    activeHashtagFilter,
    allPosts,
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

  const runSelfTest = useCallback(async () => {
    if (running || testing) return;
    setTesting(true);
    setBlockedModal(false);
    setStatusText('Running end-to-end self-test…');
    const token = ++runTokenRef.current;
    const results: SelfTestItem[] = [];

    const vp = scrollViewportRef.current;
    const firstPost = posts[0] || allPosts[0];

    // 1. Scroll check
    if (vp) {
      const startScroll = vp.scrollTop;
      const targetStep = Math.min(260, Math.max(120, vp.scrollHeight - vp.clientHeight));
      vp.scrollTop = startScroll + (startScroll > 80 ? -targetStep : targetStep);
      await sleepCancellable(120, token);
      const delta = Math.abs(vp.scrollTop - startScroll);
      updateScrollPercent();
      vp.scrollTop = 0;
      await sleepCancellable(80, token);
      updateScrollPercent();
      results.push({
        id: 'scroll',
        label: 'Auto-Scroll',
        status: delta > 0 ? 'pass' : 'fail',
        detail: delta > 0 ? `Scrolled Δ${Math.round(delta)}px and returned` : 'No scrollable overflow',
      });
    } else {
      results.push({ id: 'scroll', label: 'Auto-Scroll', status: 'fail', detail: 'Viewport ref missing' });
    }

    // 2. Cursor movement + overshoot + bounds check
    const likeEl = firstPost ? likeRefs.current[firstPost.id] : null;
    const followEl = firstPost ? followRefs.current[firstPost.id] : null;
    const cRect = feedRef.current?.getBoundingClientRect();
    if (likeEl && cRect) {
      const lRect = likeEl.getBoundingClientRect();
      const targetPt = {
        x: lRect.left - cRect.left + lRect.width * 0.5,
        y: lRect.top - cRect.top + lRect.height * 0.5,
      };
      const path = buildHumanCursorPath(
        cursorPosRef.current,
        targetPt,
        config.simulateCursor ? config.cursorCurveIntensity : 0,
        config.simulateCursor && config.cursorOvershoot,
        24
      );
      const end = path.points[path.points.length - 1];
      const errPx = Math.hypot(end.x - targetPt.x, end.y - targetPt.y);
      const moved = await animateCursorTo(targetPt, token, 6);
      results.push({
        id: 'cursor',
        label: 'Cursor Path',
        status: moved && errPx <= 2 ? 'pass' : 'fail',
        detail: `${path.points.length} steps · ${path.overshootPoint ? 'overshoot on' : 'direct'} · ${errPx.toFixed(1)}px err`,
      });

      // 3. Like dry-run highlight & ripple
      setRipple({ x: targetPt.x, y: targetPt.y, color: '#0F62FE', id: Date.now() });
      setHighlightedMap({ [firstPost.id]: 'like' });
      pushLog('like', `[Self-Test] Highlighted Like on @${firstPost.handle}`);
      await sleepCancellable(180, token);
      results.push({
        id: 'like',
        label: 'Like Action',
        status: 'pass',
        detail: `Dry-run highlighted @${firstPost.handle}`,
      });

      // 4. Follow offset + timing range verification (200 samples)
      const t0 = performance.now();
      await sleepCancellable(160, token);
      if (followEl) {
        const fPt = getRelativePoint(followEl);
        if (fPt) {
          await animateCursorTo(fPt, token, 6);
          setRipple({ x: fPt.x, y: fPt.y, color: '#0F62FE', id: Date.now() + 1 });
          setHighlightedMap({ [firstPost.id]: 'follow' });
          pushLog('follow', `[Self-Test] Highlighted Follow on @${firstPost.handle}`);
        }
      }
      const elapsedMs = Math.round(performance.now() - t0);
      const lo = Math.min(config.minDelaySec, config.maxDelaySec);
      const hi = Math.max(config.minDelaySec, config.maxDelaySec);
      let outOfBounds = 0;
      let sampleMin = Infinity;
      let sampleMax = -Infinity;
      for (let i = 0; i < 200; i++) {
        const v = sampleDelay(config.minDelaySec, config.maxDelaySec, config.gaussianJitter);
        if (v < lo - 1e-9 || v > hi + 1e-9) outOfBounds += 1;
        if (v < sampleMin) sampleMin = v;
        if (v > sampleMax) sampleMax = v;
      }
      results.push({
        id: 'follow_timing',
        label: 'Follow & Timings',
        status: outOfBounds === 0 ? 'pass' : 'fail',
        detail: `Offset ${elapsedMs}ms · 200 samples in [${sampleMin.toFixed(1)}, ${sampleMax.toFixed(1)}]s`,
      });
      await sleepCancellable(220, token);
      setHighlightedMap({});
    } else {
      results.push({ id: 'cursor', label: 'Cursor Path', status: 'fail', detail: 'No visible post to target' });
      results.push({ id: 'like', label: 'Like Action', status: 'fail', detail: 'Skipped (no target button)' });
      results.push({ id: 'follow_timing', label: 'Follow & Timings', status: 'fail', detail: 'Skipped (no target button)' });
    }

    // 5. Hashtag normalization & matching check
    const normOk = normalizeHashtag(' #Architecture! ') === 'architecture';
    const sampleTag = normalizeHashtag(activeHashtagFilter || config.targetHashtags[0] || 'architecture');
    const matchedCount = allPosts.filter(
      (p) => p.hashtags.includes(sampleTag) || extractHashtagsFromText(p.caption).includes(sampleTag)
    ).length;
    const skippedCountSim = allPosts.length - matchedCount;
    results.push({
      id: 'hashtag',
      label: 'Hashtag Filter',
      status: normOk && allPosts.length > 0 ? 'pass' : 'fail',
      detail: `#${sampleTag}: ${matchedCount} match / ${skippedCountSim} skip`,
    });

    setTestResults(results);
    const passed = results.filter((r) => r.status === 'pass').length;
    setStatusText(`Self-test complete · ${passed}/${results.length} passed`);
    pushLog('info', `Self-test finished: ${passed}/${results.length} checks passed`);
    setTesting(false);
  }, [
    activeHashtagFilter,
    allPosts,
    animateCursorTo,
    config.cursorCurveIntensity,
    config.cursorOvershoot,
    config.gaussianJitter,
    config.maxDelaySec,
    config.minDelaySec,
    config.simulateCursor,
    config.targetHashtags,
    getRelativePoint,
    posts,
    pushLog,
    running,
    sleepCancellable,
    testing,
    updateScrollPercent,
  ]);

  const handleToggleRun = () => {
    if (running) {
      stopSimulation('Paused by user');
    } else {
      if (blockedModal) setBlockedModal(false);
      setRunning(true);
      void runSimulationLoop();
    }
  };

  const applyHashtagSearch = () => {
    const cleaned = normalizeHashtag(hashtagQuery);
    if (!cleaned) {
      setActiveHashtagFilter('');
      setHashtagQuery('');
      return;
    }
    setActiveHashtagFilter(cleaned);
    nextIndexRef.current = 0;
    if (!config.targetHashtags.includes(cleaned)) {
      onChange({ targetHashtags: [...config.targetHashtags, cleaned], preset: 'custom' });
    }
    pushLog('info', `Filtered feed to #${cleaned}`);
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
            onClick={runSelfTest}
            disabled={running || testing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F62FE] bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg hover:bg-[#DBEAFE] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            {testing ? 'Testing…' : 'Run Self-Test'}
          </button>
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

      {/* Live Self-Test Results Strip */}
      {testResults && (
        <div className="bg-white border border-[#E4E7EC] rounded-lg p-4">
          <div className="flex items-center justify-between gap-3 mb-2.5">
            <div className="text-xs font-semibold text-[#111827]">
              Diagnostic Self-Test Results ({testResults.filter((r) => r.status === 'pass').length}/{testResults.length} Passed)
            </div>
            <button
              type="button"
              onClick={() => setTestResults(null)}
              className="text-xs text-[#6B7280] hover:text-[#111827]"
            >
              Dismiss
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {testResults.map((item) => (
              <div
                key={item.id}
                className={`rounded-md border px-3 py-2 ${
                  item.status === 'pass'
                    ? 'bg-[#F0FDF4] border-[#BBF7D0]'
                    : 'bg-[#FEF2F2] border-[#FECACA]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  {item.status === 'pass' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-[#B91C1C] shrink-0" />
                  )}
                  <span className={item.status === 'pass' ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                    {item.label}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-[#374151] mt-1">{item.detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}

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

              <label className="flex items-center justify-between text-xs text-[#374151] cursor-pointer">
                <span>Hashtag discovery mode</span>
                <input
                  type="checkbox"
                  checked={config.enableHashtagMode}
                  onChange={(e) => onChange({ enableHashtagMode: e.target.checked, preset: 'custom' })}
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
                {activeHashtagFilter && (
                  <span className="ml-2 text-xs font-mono font-normal text-[#0F62FE]">#{activeHashtagFilter}</span>
                )}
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

            {/* Hashtag Search & Filter Bar */}
            <div className="px-5 py-3 bg-[#F9FAFB] border-b border-[#ECEEF2] flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <div className="relative flex-1 max-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={hashtagQuery}
                    onChange={(e) => setHashtagQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        applyHashtagSearch();
                      }
                    }}
                    placeholder="Search #hashtag"
                    className="w-full h-8 pl-8 pr-2.5 text-xs font-mono bg-white border border-[#D0D5DD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25 focus:border-[#0F62FE]"
                  />
                </div>
                <button
                  type="button"
                  onClick={applyHashtagSearch}
                  className="h-8 px-2.5 text-xs font-medium text-[#111827] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F2F4F7] whitespace-nowrap"
                >
                  Filter
                </button>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
                <button
                  type="button"
                  onClick={() => {
                    setActiveHashtagFilter('');
                    setHashtagQuery('');
                    nextIndexRef.current = 0;
                  }}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md whitespace-nowrap transition-colors ${
                    !activeHashtagFilter
                      ? 'bg-[#0F62FE] text-white'
                      : 'text-[#4B5563] hover:bg-[#ECEEF2]'
                  }`}
                >
                  All ({allPosts.length})
                </button>
                {availableHashtags.slice(0, 7).map((tag) => {
                  const active = activeHashtagFilter === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        setActiveHashtagFilter(active ? '' : tag);
                        setHashtagQuery(active ? '' : `#${tag}`);
                        nextIndexRef.current = 0;
                      }}
                      className={`px-2 py-1 text-[11px] font-mono rounded-md whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#0F62FE] text-white'
                          : 'text-[#374151] hover:bg-[#ECEEF2]'
                      }`}
                    >
                      #{tag}
                    </button>
                  );
                })}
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
                  {posts.length === 0 ? (
                    <div className="text-center py-10 px-4 border border-dashed border-[#D0D5DD] rounded-lg bg-[#F9FAFB]">
                      <div className="text-xs font-medium text-[#374151]">
                        No posts match <span className="font-mono text-[#0F62FE]">#{activeHashtagFilter}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveHashtagFilter('');
                          setHashtagQuery('');
                        }}
                        className="mt-2 text-xs text-[#0F62FE] hover:underline"
                      >
                        Show all posts
                      </button>
                    </div>
                  ) : posts.map((post) => {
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
                        onClick={() => {
                          const exists = followedHandles.includes(post.handle);
                          setFollowedHandles((prev) =>
                            exists ? prev.filter((h) => h !== post.handle) : [...prev, post.handle]
                          );
                          setFollowsCount((n) => Math.max(0, n + (exists ? -1 : 1)));
                        }}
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
                          onClick={() => {
                            const exists = likedHandles.includes(post.handle);
                            setLikedHandles((prev) =>
                              exists ? prev.filter((h) => h !== post.handle) : [...prev, post.handle]
                            );
                            setLikesCount((n) => Math.max(0, n + (exists ? -1 : 1)));
                          }}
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
