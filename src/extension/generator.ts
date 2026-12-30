import { BROWSER_META, ExtensionConfig, PRESET_CONFIGS, TargetBrowser } from './types';

export interface ExtensionFile {
  path: string;
  language: 'json' | 'javascript' | 'html' | 'css' | 'markdown';
  description: string;
  content: string;
}

function buildManifest(cfg: ExtensionConfig, target: TargetBrowser): string {
  const meta = BROWSER_META[target];
  const base: Record<string, unknown> = {
    manifest_version: 3,
    name: 'Cadence — Instagram Discovery Helper',
    version: '1.0.0',
    description:
      `Paced profile discovery for Instagram on ${meta.label} with customizable delays, curved pointer simulation, auto-scroll, daily caps, and action-block pause protection.`,
    permissions: ['storage', 'alarms', 'activeTab', 'scripting'],
    host_permissions: ['https://www.instagram.com/*'],
    action: {
      default_popup: 'popup.html',
      default_title: 'Cadence Discovery Helper',
      default_icon: {
        16: 'icons/icon16.png',
        48: 'icons/icon48.png',
        128: 'icons/icon128.png',
      },
    },
    icons: {
      16: 'icons/icon16.png',
      48: 'icons/icon48.png',
      128: 'icons/icon128.png',
    },
    content_scripts: [
      {
        matches: ['https://www.instagram.com/*'],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
    short_name: cfg.dryRunByDefault ? 'Cadence (Dry-Run)' : 'Cadence',
  };

  if (target === 'firefox') {
    base.background = { scripts: ['background.js'] };
    base.options_ui = { page: 'options.html', open_in_tab: true };
    base.browser_specific_settings = {
      gecko: {
        id: 'cadence-discovery@local.addon',
        strict_min_version: '121.0',
      },
    };
  } else {
    base.background = { service_worker: 'background.js' };
    base.options_page = 'options.html';
  }

  return JSON.stringify(base, null, 2);
}

function buildBackgroundJs(cfg: ExtensionConfig, target: TargetBrowser): string {
  const serializedDefaults = JSON.stringify(cfg, null, 2)
    .split('\n')
    .map((line, i) => (i === 0 ? line : `  ${line}`))
    .join('\n');

  const meta = BROWSER_META[target];

  return `// Cadence — ${meta.label} (${meta.engine}) Background Script
const ext = typeof globalThis.browser !== 'undefined' ? globalThis.browser : globalThis.chrome;
const isFirefox = typeof globalThis.browser !== 'undefined' && Boolean(globalThis.browser.runtime);

const DEFAULT_CONFIG = ${serializedDefaults};

const DEFAULT_STATS = {
  likesThisHour: 0,
  likesToday: 0,
  followsThisHour: 0,
  followsToday: 0,
  skippedToday: 0,
  sessionActions: 0,
  activeHashtagIndex: 0,
  postsOnCurrentHashtag: 0,
  lastHourKey: getHourKey(),
  lastDayKey: getDayKey(),
  cooldownUntil: 0,
  status: 'idle', // 'idle' | 'running' | 'paused' | 'break' | 'blocked' | 'outside_hours' | 'capped'
  statusMessage: 'Ready on instagram.com',
  logs: [],
};

function getHourKey() {
  const d = new Date();
  return \`\${d.getUTCFullYear()}-\${d.getUTCMonth() + 1}-\${d.getUTCDate()}-\${d.getUTCHours()}\`;
}

function getDayKey() {
  const d = new Date();
  return \`\${d.getUTCFullYear()}-\${d.getUTCMonth() + 1}-\${d.getUTCDate()}\`;
}

async function ensureState() {
  const stored = await ext.storage.local.get(['config', 'stats', 'running', 'dryRun']);
  const config = { ...DEFAULT_CONFIG, ...(stored.config || {}) };
  const stats = { ...DEFAULT_STATS, ...(stored.stats || {}) };
  const running = Boolean(stored.running);
  const dryRun = typeof stored.dryRun === 'boolean' ? stored.dryRun : Boolean(config.dryRunByDefault);

  const hourKey = getHourKey();
  const dayKey = getDayKey();
  if (stats.lastHourKey !== hourKey) {
    stats.likesThisHour = 0;
    stats.followsThisHour = 0;
    stats.lastHourKey = hourKey;
  }
  if (stats.lastDayKey !== dayKey) {
    stats.likesToday = 0;
    stats.followsToday = 0;
    stats.skippedToday = 0;
    stats.lastDayKey = dayKey;
  }

  await ext.storage.local.set({ config, stats, running, dryRun });
  updateBadge(running, dryRun, stats);
  return { config, stats, running, dryRun };
}

function updateBadge(running, dryRun, stats) {
  if (stats.status === 'blocked') {
    ext.action.setBadgeText({ text: 'ERR' });
    ext.action.setBadgeBackgroundColor({ color: '#B91C1C' });
    return;
  }
  if (running && stats.status === 'break') {
    ext.action.setBadgeText({ text: 'BRK' });
    ext.action.setBadgeBackgroundColor({ color: '#B45309' });
    return;
  }
  if (running && dryRun) {
    ext.action.setBadgeText({ text: 'DRY' });
    ext.action.setBadgeBackgroundColor({ color: '#0F62FE' });
    return;
  }
  if (running) {
    const total = stats.likesToday + stats.followsToday;
    ext.action.setBadgeText({ text: String(total) });
    ext.action.setBadgeBackgroundColor({ color: '#15803D' });
    return;
  }
  ext.action.setBadgeText({ text: '' });
}

ext.runtime.onInstalled.addListener(async () => {
  await ensureState();
  ext.alarms.create('cadence_quota_tick', { periodInMinutes: 1 });
});

ext.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'cadence_quota_tick') {
    await ensureState();
  }
});

async function handleMessage(message) {
  const state = await ensureState();

  if (message.type === 'GET_STATE') {
    return state;
  }

  if (message.type === 'SET_RUNNING') {
    const nextRunning = Boolean(message.running);
    if (nextRunning && state.stats.cooldownUntil > Date.now()) {
      const minsLeft = Math.ceil((state.stats.cooldownUntil - Date.now()) / 60000);
      state.stats.status = 'blocked';
      state.stats.statusMessage = \`Cooldown active (\${minsLeft}m remaining)\`;
      await ext.storage.local.set({ running: false, stats: state.stats });
      updateBadge(false, state.dryRun, state.stats);
      return { ...state, running: false };
    }
    state.stats.status = nextRunning ? 'running' : 'paused';
    state.stats.statusMessage = nextRunning
      ? state.dryRun ? 'Dry-run active — highlighting only' : 'Discovery running'
      : 'Paused by user';
    await ext.storage.local.set({ running: nextRunning, stats: state.stats });
    updateBadge(nextRunning, state.dryRun, state.stats);
    broadcastToInstagram({ type: 'CADENCE_STATE_SYNC', running: nextRunning, dryRun: state.dryRun, config: state.config });
    return { ...state, running: nextRunning };
  }

  if (message.type === 'UPDATE_CONFIG') {
    const nextConfig = { ...state.config, ...(message.config || {}) };
    await ext.storage.local.set({ config: nextConfig });
    broadcastToInstagram({ type: 'CADENCE_STATE_SYNC', running: state.running, dryRun: state.dryRun, config: nextConfig });
    return { ...state, config: nextConfig };
  }

  if (message.type === 'SET_DRY_RUN') {
    const nextDryRun = Boolean(message.dryRun);
    await ext.storage.local.set({ dryRun: nextDryRun });
    updateBadge(state.running, nextDryRun, state.stats);
    broadcastToInstagram({ type: 'CADENCE_STATE_SYNC', running: state.running, dryRun: nextDryRun, config: state.config });
    return { ...state, dryRun: nextDryRun };
  }

  if (message.type === 'RECORD_EVENT') {
    const { kind, handle, detail, dryRunEvent } = message;
    const stats = state.stats;

    if (kind === 'like' && !dryRunEvent) {
      stats.likesThisHour += 1;
      stats.likesToday += 1;
      stats.sessionActions += 1;
    } else if (kind === 'follow' && !dryRunEvent) {
      stats.followsThisHour += 1;
      stats.followsToday += 1;
      stats.sessionActions += 1;
    } else if (kind === 'skip') {
      stats.skippedToday += 1;
    } else if (kind === 'blocked') {
      stats.status = 'blocked';
      stats.statusMessage = detail || 'Action block detected — paused automatically';
      stats.cooldownUntil = Date.now() + (state.config.pauseCooldownMinutes || 120) * 60000;
      await ext.storage.local.set({ running: false, stats });
      updateBadge(false, state.dryRun, stats);
    } else if (kind === 'status' && message.status) {
      stats.status = message.status;
      stats.statusMessage = detail || stats.statusMessage;
    }

    if (detail) {
      stats.logs.unshift({
        ts: Date.now(),
        kind,
        handle: handle || '',
        detail,
      });
      stats.logs = stats.logs.slice(0, 60);
    }

    await ext.storage.local.set({ stats });
    updateBadge(kind === 'blocked' ? false : state.running, state.dryRun, stats);
    return { ok: true, stats };
  }

  if (message.type === 'SET_HASHTAG_STATE') {
    if (typeof message.activeHashtagIndex === 'number') {
      state.stats.activeHashtagIndex = Math.max(0, Math.floor(message.activeHashtagIndex));
    }
    if (typeof message.postsOnCurrentHashtag === 'number') {
      state.stats.postsOnCurrentHashtag = Math.max(0, Math.floor(message.postsOnCurrentHashtag));
    }
    await ext.storage.local.set({ stats: state.stats });
    return { ok: true, stats: state.stats };
  }

  if (message.type === 'RESET_STATS') {
    const reset = {
      ...DEFAULT_STATS,
      lastHourKey: getHourKey(),
      lastDayKey: getDayKey(),
      statusMessage: 'Counters cleared',
    };
    await ext.storage.local.set({ stats: reset, running: false });
    updateBadge(false, state.dryRun, reset);
    return { ok: true, stats: reset };
  }

  if (message.type === 'STOP_EMERGENCY') {
    state.stats.status = 'paused';
    state.stats.statusMessage = 'Stopped with Escape key';
    state.stats.logs.unshift({ ts: Date.now(), kind: 'status', handle: '', detail: 'Emergency stop triggered (Esc)' });
    state.stats.logs = state.stats.logs.slice(0, 60);
    await ext.storage.local.set({ running: false, stats: state.stats });
    updateBadge(false, state.dryRun, state.stats);
    return { ok: true };
  }

  return { ok: false, error: 'Unknown message type' };
}

ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (isFirefox) {
    return handleMessage(message);
  }
  handleMessage(message).then(sendResponse).catch((err) => sendResponse({ ok: false, error: String(err) }));
  return true;
});

async function broadcastToInstagram(payload) {
  const tabs = await ext.tabs.query({ url: 'https://www.instagram.com/*' });
  for (const tab of tabs) {
    if (tab.id) {
      Promise.resolve(ext.tabs.sendMessage(tab.id, payload)).catch(() => {});
    }
  }
}
`;
}

function buildContentJs(): string {
  return `// Cadence — Instagram Discovery Content Script (Edge / Chrome / Firefox MV3)
// Implements randomized delays, curved Bézier pointer movement, hover dwell,
// auto-scroll, variable scroll rhythm, safety caps, dry-run highlighting, and block detection.
//
// Important transparency note:
// Browser-dispatched MouseEvent/PointerEvent objects always have event.isTrusted === false.
// Curved trails and human-like pacing mimic natural browsing cadence, but cannot guarantee
// exemption from platform automation limits or Instagram Terms of Service.

(() => {
  if (window.__CADENCE_LOADED__) return;
  window.__CADENCE_LOADED__ = true;

  const ext = typeof globalThis.browser !== 'undefined' ? globalThis.browser : globalThis.chrome;

  let running = false;
  let dryRun = true;
  let config = null;
  let loopActive = false;
  let stopToken = 0;

  let lastPointer = {
    x: Math.round(window.innerWidth * (0.35 + Math.random() * 0.3)),
    y: Math.round(window.innerHeight * (0.3 + Math.random() * 0.3)),
  };

  let cursorEl = null;
  let visitedArticles = new WeakSet();
  let visitedPostLinks = new Set();

  const BLOCK_PHRASES = [
    'try again later',
    'action blocked',
    'we restrict certain activity',
    'temporarily blocked',
    'confirm it’s you',
    "confirm it's you",
    'suspicious activity',
    'your account has been temporarily locked',
  ];

  // Utility helpers
  const sleep = (ms, token) =>
    new Promise((resolve) => {
      const end = Date.now() + ms;
      const tick = () => {
        if (token !== stopToken || !running) return resolve(false);
        const remaining = end - Date.now();
        if (remaining <= 0) return resolve(true);
        setTimeout(tick, Math.min(remaining, 250));
      };
      tick();
    });

  function sampleRange(min, max, gaussian = true) {
    const lo = Math.min(min, max);
    const hi = Math.max(min, max);
    if (hi <= lo) return lo;
    if (!gaussian) return lo + Math.random() * (hi - lo);
    const u = (Math.random() + Math.random() + Math.random()) / 3;
    return lo + u * (hi - lo);
  }

  function isWithinActiveWindow(cfg) {
    if (!cfg.enableActiveWindow) return true;
    const hour = new Date().getHours();
    const start = cfg.activeStartHour;
    const end = cfg.activeEndHour;
    if (start === end) return true;
    if (start < end) return hour >= start && hour < end;
    return hour >= start || hour < end;
  }

  // Optional visual cursor overlay so you can inspect pointer paths on-screen
  function ensureCursorOverlay() {
    if (!config || !config.showCursorOverlay || !config.simulateCursor) {
      if (cursorEl) cursorEl.style.opacity = '0';
      return null;
    }
    if (!cursorEl) {
      cursorEl = document.createElement('div');
      cursorEl.id = 'cadence-virtual-cursor';
      cursorEl.style.cssText = [
        'position:fixed',
        'left:0',
        'top:0',
        'width:20px',
        'height:20px',
        'pointer-events:none',
        'z-index:2147483647',
        'transform:translate(-2px,-2px)',
        'transition:opacity 180ms ease',
        'opacity:0',
      ].join(';');
      cursorEl.innerHTML =
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none">' +
        '<path d="M5 3L19 12L12.2 13.6L9.4 20.5L5 3Z" fill="#0F62FE" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round"/>' +
        '</svg>';
      document.documentElement.appendChild(cursorEl);
    }
    cursorEl.style.opacity = '0.92';
    return cursorEl;
  }

  function showClickRipple(x, y, color = '#0F62FE') {
    if (!config || !config.showCursorOverlay) return;
    const ring = document.createElement('div');
    ring.style.cssText = [
      'position:fixed',
      \`left:\${x - 10}px\`,
      \`top:\${y - 10}px\`,
      'width:20px',
      'height:20px',
      'border-radius:9999px',
      \`border:2px solid \${color}\`,
      'pointer-events:none',
      'z-index:2147483646',
      'transform:scale(0.6)',
      'opacity:0.9',
      'transition:transform 420ms cubic-bezier(0.16,1,0.3,1),opacity 420ms ease',
    ].join(';');
    document.documentElement.appendChild(ring);
    requestAnimationFrame(() => {
      ring.style.transform = 'scale(2.1)';
      ring.style.opacity = '0';
    });
    setTimeout(() => ring.remove(), 460);
  }

  function cubicBezier(t, p0, p1, p2, p3) {
    const u = 1 - t;
    return {
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    };
  }

  function dispatchPointer(el, type, x, y, extra = {}) {
    if (!el) return;
    const opts = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: x,
      clientY: y,
      screenX: x + window.screenX,
      screenY: y + window.screenY,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      ...extra,
    };
    if (type.startsWith('pointer')) {
      el.dispatchEvent(new PointerEvent(type, opts));
    } else {
      el.dispatchEvent(new MouseEvent(type, opts));
    }
  }

  // Human-like curved Bézier pointer travel with optional overshoot + micro-correction
  async function moveCursorTo(targetPoint, token, targetEl = null) {
    const start = { ...lastPointer };
    const end = { x: targetPoint.x, y: targetPoint.y };
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.hypot(dx, dy) || 1;
    const intensity = config ? config.cursorCurveIntensity : 0.55;
    const overshoot = config ? Boolean(config.cursorOvershoot) : true;

    const nx = -dy / dist;
    const ny = dx / dist;
    const side = Math.random() > 0.5 ? 1 : -1;
    const spread = dist * (0.14 + intensity * 0.34);

    const c1 = {
      x: start.x + dx * (0.24 + Math.random() * 0.14) + nx * spread * side * (0.65 + Math.random() * 0.5),
      y: start.y + dy * (0.24 + Math.random() * 0.14) + ny * spread * side * (0.65 + Math.random() * 0.5),
    };
    const c2 = {
      x: start.x + dx * (0.62 + Math.random() * 0.16) + nx * spread * side * (0.25 + Math.random() * 0.35),
      y: start.y + dy * (0.62 + Math.random() * 0.16) + ny * spread * side * (0.25 + Math.random() * 0.35),
    };

    const overlay = ensureCursorOverlay();
    const waypoints = [];
    const stepCount = Math.min(40, Math.max(16, Math.round(dist / 16)));

    if (overshoot && dist > 38) {
      const overDist = Math.min(18, Math.max(5, dist * 0.045));
      const over = {
        x: end.x + (dx / dist) * overDist + nx * (Math.random() - 0.5) * 6,
        y: end.y + (dy / dist) * overDist + ny * (Math.random() - 0.5) * 6,
      };
      for (let i = 0; i <= stepCount; i++) {
        const lt = i / stepCount;
        const et = lt < 0.5 ? 4 * lt * lt * lt : 1 - Math.pow(-2 * lt + 2, 3) / 2;
        waypoints.push(cubicBezier(et, start, c1, c2, over));
      }
      for (let i = 1; i <= 6; i++) {
        const t = i / 6;
        const eo = 1 - Math.pow(1 - t, 2);
        waypoints.push({ x: over.x + (end.x - over.x) * eo, y: over.y + (end.y - over.y) * eo });
      }
    } else {
      for (let i = 0; i <= stepCount; i++) {
        const lt = i / stepCount;
        const et = lt < 0.5 ? 4 * lt * lt * lt : 1 - Math.pow(-2 * lt + 2, 3) / 2;
        waypoints.push(cubicBezier(et, start, c1, c2, end));
      }
    }

    const totalMs = Math.min(920, Math.max(240, dist * 0.95 + sampleRange(80, 220)));
    const frameMs = totalMs / Math.max(1, waypoints.length);

    for (const pt of waypoints) {
      if (token !== stopToken || !running) return false;
      const jitterX = pt.x + (Math.random() - 0.5) * 0.8;
      const jitterY = pt.y + (Math.random() - 0.5) * 0.8;
      if (overlay) {
        overlay.style.left = \`\${jitterX}px\`;
        overlay.style.top = \`\${jitterY}px\`;
      }
      const elUnder = document.elementFromPoint(jitterX, jitterY) || targetEl || document.body;
      dispatchPointer(elUnder, 'pointermove', jitterX, jitterY);
      dispatchPointer(elUnder, 'mousemove', jitterX, jitterY);
      lastPointer = { x: jitterX, y: jitterY };
      await sleep(frameMs * sampleRange(0.75, 1.35, false), token);
    }

    if (targetEl) {
      dispatchPointer(targetEl, 'pointerover', end.x, end.y);
      dispatchPointer(targetEl, 'pointerenter', end.x, end.y);
      dispatchPointer(targetEl, 'mouseover', end.x, end.y);
    }
    return true;
  }

  // Gentle idle drift between actions so the pointer does not stay frozen
  async function idleDriftDuring(totalMs, token) {
    if (!config || !config.simulateCursor || !config.idleCursorDrift) {
      return sleep(totalMs, token);
    }
    const end = Date.now() + totalMs;
    while (Date.now() < end) {
      if (token !== stopToken || !running) return false;
      const remaining = end - Date.now();
      const wait = Math.min(remaining, sampleRange(2400, 6500));
      const ok = await sleep(wait, token);
      if (!ok) return false;
      if (end - Date.now() > 1400) {
        const nextPt = {
          x: Math.min(window.innerWidth - 40, Math.max(40, lastPointer.x + sampleRange(-110, 110))),
          y: Math.min(window.innerHeight - 60, Math.max(80, lastPointer.y + sampleRange(-80, 80))),
        };
        await moveCursorTo(nextPt, token);
      }
    }
    return true;
  }

  function getClickPointInElement(el) {
    const rect = el.getBoundingClientRect();
    if (config && config.randomClickOffset) {
      return {
        x: rect.left + rect.width * sampleRange(0.26, 0.74),
        y: rect.top + rect.height * sampleRange(0.28, 0.72),
      };
    }
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  }

  async function humanClick(el, token, highlightOnly = false) {
    if (!el) return false;
    await variableScrollIntoView(el, token);
    const point = getClickPointInElement(el);

    if (config && config.simulateCursor) {
      const moved = await moveCursorTo(point, token, el);
      if (!moved) return false;
      const dwell = sampleRange(config.hoverDwellMinMs || 220, config.hoverDwellMaxMs || 680);
      const dwelled = await sleep(dwell, token);
      if (!dwelled) return false;
    }

    if (highlightOnly) {
      const prevOutline = el.style.outline;
      const prevOffset = el.style.outlineOffset;
      el.style.outline = '2px dashed #0F62FE';
      el.style.outlineOffset = '3px';
      showClickRipple(point.x, point.y, '#0F62FE');
      setTimeout(() => {
        el.style.outline = prevOutline;
        el.style.outlineOffset = prevOffset;
      }, 2200);
      return true;
    }

    dispatchPointer(el, 'pointerdown', point.x, point.y, { button: 0, buttons: 1 });
    dispatchPointer(el, 'mousedown', point.x, point.y, { button: 0, buttons: 1 });
    await sleep(sampleRange(55, 130), token);
    dispatchPointer(el, 'pointerup', point.x, point.y, { button: 0, buttons: 0 });
    dispatchPointer(el, 'mouseup', point.x, point.y, { button: 0, buttons: 0 });
    showClickRipple(point.x, point.y, '#15803D');
    el.click();
    return true;
  }

  // Segmented smooth scrolling with occasional scroll-back re-read
  async function variableScrollIntoView(el, token) {
    const rect = el.getBoundingClientRect();
    const targetDelta = rect.top - window.innerHeight * sampleRange(0.28, 0.48);

    if (!config || !config.variableScrollRhythm) {
      window.scrollBy({ top: targetDelta, behavior: 'smooth' });
      return sleep(sampleRange(450, 850), token);
    }

    const steps = Math.max(2, Math.min(6, Math.ceil(Math.abs(targetDelta) / 220)));
    let remaining = targetDelta;
    for (let i = 0; i < steps; i++) {
      if (token !== stopToken || !running) return false;
      const chunk = i === steps - 1 ? remaining : remaining * sampleRange(0.28, 0.52);
      remaining -= chunk;
      window.scrollBy({ top: chunk, behavior: 'smooth' });
      await sleep(sampleRange(220, 560), token);
    }

    if (Math.random() * 100 < (config.scrollBackChancePct || 0)) {
      window.scrollBy({ top: -sampleRange(65, 160), behavior: 'smooth' });
      await sleep(sampleRange(380, 900), token);
      window.scrollBy({ top: sampleRange(55, 140), behavior: 'smooth' });
      await sleep(sampleRange(280, 550), token);
    }
    return true;
  }

  // Dedicated auto-scroll step with variable bursts, scroll-back chance, and dwell pause
  async function autoScrollFeedStep(token) {
    const minPx = Math.max(120, (config && config.scrollStepMinPx) || 380);
    const maxPx = Math.max(minPx + 40, (config && config.scrollStepMaxPx) || 720);
    const distance = sampleRange(minPx, maxPx, config ? config.gaussianJitter : true);

    if (config && config.variableScrollRhythm) {
      const bursts = Math.max(2, Math.min(5, Math.round(distance / 190)));
      let remaining = distance;
      for (let i = 0; i < bursts; i++) {
        if (token !== stopToken || !running) return false;
        const step = i === bursts - 1 ? remaining : remaining * sampleRange(0.26, 0.52, false);
        remaining -= step;
        window.scrollBy({ top: step, behavior: 'smooth' });
        await sleep(sampleRange(180, 460, false), token);
      }
      if (Math.random() * 100 < (config.scrollBackChancePct || 0)) {
        window.scrollBy({ top: -sampleRange(60, 150, false), behavior: 'smooth' });
        await sleep(sampleRange(320, 760, false), token);
      }
    } else {
      window.scrollBy({ top: distance, behavior: 'smooth' });
    }

    const pauseMinMs = Math.max(300, ((config && config.scrollPauseMinSec) || 2.0) * 1000);
    const pauseMaxMs = Math.max(pauseMinMs, ((config && config.scrollPauseMaxSec) || 5.2) * 1000);
    return idleDriftDuring(sampleRange(pauseMinMs, pauseMaxMs, true), token);
  }

  // Action-block & challenge circuit breaker
  function detectActionBlock() {
    const dialogs = document.querySelectorAll('[role="dialog"], [role="alert"], main');
    for (const node of dialogs) {
      const text = (node.innerText || '').toLowerCase();
      for (const phrase of BLOCK_PHRASES) {
        if (text.includes(phrase)) {
          return phrase;
        }
      }
    }
    return null;
  }

  function extractHandle(article) {
    const link = article.querySelector('header a[href^="/"], a[role="link"][href^="/"]');
    if (!link) return '';
    const raw = (link.getAttribute('href') || '').replace(/^\\//, '').split('/')[0];
    return raw && !['p', 'reel', 'explore', 'stories'].includes(raw) ? raw.toLowerCase() : '';
  }

  function isVerified(article) {
    if (article.querySelector('svg[aria-label="Verified"]')) return true;
    const titles = article.querySelectorAll('svg title');
    for (const t of titles) {
      if ((t.textContent || '').trim().toLowerCase() === 'verified') return true;
    }
    return false;
  }

  function isPrivateProfile(article) {
    const text = (article.innerText || '').toLowerCase();
    return text.includes('this account is private');
  }

  function normalizeTag(raw) {
    return String(raw || '')
      .trim()
      .replace(/^#+/, '')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '');
  }

  function getActiveHashtags(cfg) {
    if (!cfg || !Array.isArray(cfg.targetHashtags)) return [];
    return Array.from(new Set(cfg.targetHashtags.map(normalizeTag).filter(Boolean)));
  }

  function captionMatchesHashtag(article, tags) {
    if (!tags || tags.length === 0) return true;
    const text = (article.innerText || '').toLowerCase();
    const links = Array.from(article.querySelectorAll('a[href*="/explore/tags/"]')).map((a) =>
      normalizeTag((a.getAttribute('href') || '').split('/explore/tags/')[1]?.split('/')[0] || '')
    );
    return tags.some((tag) => links.includes(tag) || new RegExp(\`#\${tag}\\\\b\`, 'i').test(text));
  }

  function getCurrentExploreTag() {
    const match = window.location.pathname.match(/^\\/explore\\/tags\\/([^/]+)/i);
    return match ? normalizeTag(decodeURIComponent(match[1])) : '';
  }

  async function navigateToHashtag(tags, nextIdx, detail) {
    const safeIdx = nextIdx % tags.length;
    const nextTag = tags[safeIdx];
    await ext.runtime.sendMessage({
      type: 'SET_HASHTAG_STATE',
      activeHashtagIndex: safeIdx,
      postsOnCurrentHashtag: 0,
    }).catch(() => {});
    await report('status', detail || \`Navigating to #\${nextTag}\`, '', { status: 'running' });
    window.location.href = \`https://www.instagram.com/explore/tags/\${encodeURIComponent(nextTag)}/\`;
  }

  function findCloseDialogButton() {
    const closeSvg = document.querySelector('[role="dialog"] svg[aria-label="Close"]');
    if (closeSvg) return closeSvg.closest('button, [role="button"]') || closeSvg;
    return null;
  }

  function findLikeButton(article) {
    if (config && config.customLikeSelector) {
      const custom = article.querySelector(config.customLikeSelector);
      if (custom) return custom;
    }
    const svgs = article.querySelectorAll('svg[aria-label="Like"], svg[aria-label="Unlike"]');
    for (const svg of svgs) {
      const label = svg.getAttribute('aria-label');
      if (label === 'Unlike' && config && config.skipAlreadyInteracted) return null;
      if (label === 'Like') {
        return svg.closest('button, [role="button"]') || svg;
      }
    }
    return null;
  }

  function findFollowButton(article) {
    if (config && config.customFollowSelector) {
      const custom = article.querySelector(config.customFollowSelector);
      if (custom) return custom;
    }
    const buttons = article.querySelectorAll('button, [role="button"]');
    for (const btn of buttons) {
      const txt = (btn.textContent || '').trim().toLowerCase();
      if (txt === 'follow') return btn;
    }
    return null;
  }

  async function report(kind, detail, handle = '', extra = {}) {
    try {
      return await ext.runtime.sendMessage({
        type: 'RECORD_EVENT',
        kind,
        handle,
        detail,
        dryRunEvent: dryRun,
        ...extra,
      });
    } catch {
      return null;
    }
  }

  function isCapped(stats, kind) {
    if (kind === 'like') {
      return stats.likesThisHour >= config.maxLikesPerHour || stats.likesToday >= config.maxLikesPerDay;
    }
    if (kind === 'follow') {
      return stats.followsThisHour >= config.maxFollowsPerHour || stats.followsToday >= config.maxFollowsPerDay;
    }
    return false;
  }

  async function runLoop() {
    if (loopActive) return;
    loopActive = true;
    const token = ++stopToken;
    let emptyScrollStreak = 0;

    while (running && token === stopToken) {
      const state = await ext.runtime.sendMessage({ type: 'GET_STATE' }).catch(() => null);
      if (!state || !state.running) break;
      config = state.config;
      dryRun = state.dryRun;

      // 1. Check circuit breaker
      if (config.pauseOnActionBlock) {
        const blockReason = detectActionBlock();
        if (blockReason) {
          running = false;
          await report('blocked', \`Circuit breaker paused automation: "\${blockReason}"\`);
          break;
        }
      }

      // 2. Check active hours window
      if (!isWithinActiveWindow(config)) {
        await report('status', 'Outside active schedule window — waiting', '', { status: 'outside_hours' });
        await sleep(60000, token);
        continue;
      }

      // 3. Hashtag-specific /explore/tags/<tag>/ discovery mode
      const targetTags = config.enableHashtagMode ? getActiveHashtags(config) : [];
      const currentTag = getCurrentExploreTag();

      if (config.enableHashtagMode && targetTags.length > 0 && !currentTag && !config.matchHashtagInCaptionOnly) {
        const idx = (state.stats.activeHashtagIndex || 0) % targetTags.length;
        await navigateToHashtag(targetTags, idx, \`Opening hashtag #\${targetTags[idx]}\`);
        break;
      }

      if (config.enableHashtagMode && targetTags.length > 0 && currentTag) {
        const maxPerTag = Math.max(1, config.maxPostsPerHashtag || 6);
        const postsDone = state.stats.postsOnCurrentHashtag || 0;
        if (postsDone >= maxPerTag) {
          const nextIdx = ((state.stats.activeHashtagIndex || 0) + 1) % targetTags.length;
          await navigateToHashtag(
            targetTags,
            nextIdx,
            \`Completed \${postsDone} posts on #\${currentTag} — switching to #\${targetTags[nextIdx]}\`
          );
          break;
        }

        const dialog = document.querySelector('[role="dialog"]');
        if (!dialog) {
          const postLinks = Array.from(document.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]'));
          const nextLink = postLinks.find((a) => {
            const href = a.getAttribute('href') || '';
            return href && !visitedPostLinks.has(href);
          });

          if (!nextLink) {
            if (!config.enableAutoScroll) {
              await report('status', \`Waiting for more posts under #\${currentTag}\`, '', { status: 'running' });
              await sleep(2500, token);
              continue;
            }
            emptyScrollStreak += 1;
            const limit = Math.max(1, config.maxScrollsWithoutNewPosts || 6);
            if (emptyScrollStreak > limit) {
              const nextIdx = ((state.stats.activeHashtagIndex || 0) + 1) % targetTags.length;
              await navigateToHashtag(
                targetTags,
                nextIdx,
                \`No new posts on #\${currentTag} — rotating to #\${targetTags[nextIdx]}\`
              );
              break;
            }
            await report('status', \`Scrolling #\${currentTag} (\${emptyScrollStreak}/\${limit})\`, '', { status: 'running' });
            await autoScrollFeedStep(token);
            continue;
          }

          emptyScrollStreak = 0;
          const href = nextLink.getAttribute('href') || '';
          visitedPostLinks.add(href);
          await report('status', \`Opening post on #\${currentTag}\`, '', { status: 'running' });
          const clicked = await humanClick(nextLink, token, false);
          if (!clicked) break;
          await sleep(sampleRange(900, 1800, true), token);
        }
      }

      // 4. Find next unvisited article (supports both feed articles and hashtag modal dialog)
      const activeDialog = document.querySelector('[role="dialog"]');
      const articles = activeDialog
        ? Array.from(activeDialog.querySelectorAll('article'))
        : Array.from(document.querySelectorAll('article'));
      const candidate =
        articles.find((a) => !visitedArticles.has(a)) ||
        (activeDialog && currentTag ? activeDialog : null);

      if (!candidate) {
        if (!config.enableAutoScroll) {
          await report('status', 'Auto-scroll off — waiting for visible posts', '', { status: 'running' });
          await sleep(2500, token);
          continue;
        }

        emptyScrollStreak += 1;
        const limit = Math.max(1, config.maxScrollsWithoutNewPosts || 6);
        if (emptyScrollStreak > limit) {
          if (config.autoScrollBackToTop) {
            emptyScrollStreak = 0;
            window.scrollTo({ top: 0, behavior: 'smooth' });
            await report('status', 'Reached feed end — scrolling back to top', '', { status: 'running' });
            await sleep(sampleRange(2200, 4200), token);
            continue;
          }
          running = false;
          await report('status', \`Paused after \${limit} scrolls without new posts\`, '', { status: 'paused' });
          await ext.storage.local.set({ running: false });
          break;
        }

        await report('status', \`Auto-scrolling feed (\${emptyScrollStreak}/\${limit})\`, '', { status: 'running' });
        await autoScrollFeedStep(token);
        continue;
      }

      emptyScrollStreak = 0;
      visitedArticles.add(candidate);
      const handle = extractHandle(candidate) || 'unknown';

      // 5. Filter checks (skip list, verified, private, hashtag caption match)
      if (handle && config.skipHandles.map((h) => h.toLowerCase()).includes(handle)) {
        await report('skip', \`Skipped @\${handle} (skip list)\`, handle);
        if (currentTag && activeDialog) {
          const closeBtn = findCloseDialogButton();
          if (closeBtn) closeBtn.click();
          else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await sleep(500, token);
        }
        continue;
      }
      if (config.enableHashtagMode && targetTags.length > 0 && config.matchHashtagInCaptionOnly && !captionMatchesHashtag(candidate, targetTags)) {
        await report('skip', \`Skipped @\${handle} (no target hashtag match)\`, handle);
        if (currentTag && activeDialog) {
          const closeBtn = findCloseDialogButton();
          if (closeBtn) closeBtn.click();
          else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await sleep(500, token);
        }
        continue;
      }
      if (config.skipVerified && isVerified(candidate)) {
        await report('skip', \`Skipped @\${handle} (verified)\`, handle);
        continue;
      }
      if (config.skipPrivate && isPrivateProfile(candidate)) {
        await report('skip', \`Skipped @\${handle} (private)\`, handle);
        continue;
      }

      // 5. Reading / browsing dwell before deciding
      await variableScrollIntoView(candidate, token);
      const dwellMs = sampleRange(config.readingDwellMinSec * 1000, config.readingDwellMaxSec * 1000, config.gaussianJitter);
      await idleDriftDuring(dwellMs, token);

      // 6. Natural skip-without-action chance
      if (Math.random() * 100 < (config.naturalSkipChancePct || 0)) {
        await report('skip', \`Viewed @\${handle} without engaging (natural skip)\`, handle);
        const gapMs = sampleRange(config.minDelaySec * 500, config.maxDelaySec * 650, config.gaussianJitter);
        await idleDriftDuring(gapMs, token);
        continue;
      }

      // 7. Execute Like / Follow according to mode and caps
      const shouldLike = config.mode === 'like_only' || config.mode === 'like_and_follow';
      const shouldFollow = config.mode === 'follow_only' || config.mode === 'like_and_follow';
      let didSomething = false;

      if (shouldLike && !isCapped(state.stats, 'like')) {
        const likeBtn = findLikeButton(candidate);
        if (likeBtn) {
          const ok = await humanClick(likeBtn, token, dryRun);
          if (ok) {
            didSomething = true;
            await report('like', dryRun ? \`Dry-run: would like @\${handle}\` : \`Liked post by @\${handle}\`, handle);
          }
        }
      }

      if (shouldFollow && !isCapped(state.stats, 'follow')) {
        if (didSomething) {
          const offsetMs = sampleRange(
            config.likeToFollowOffsetMinSec * 1000,
            config.likeToFollowOffsetMaxSec * 1000,
            config.gaussianJitter
          );
          await idleDriftDuring(offsetMs, token);
        }
        const followBtn = findFollowButton(candidate);
        if (followBtn) {
          const ok = await humanClick(followBtn, token, dryRun);
          if (ok) {
            didSomething = true;
            await report('follow', dryRun ? \`Dry-run: would follow @\${handle}\` : \`Followed @\${handle}\`, handle);
          }
        }
      }

      // 8. Check micro-break cadence
      const refreshed = await ext.runtime.sendMessage({ type: 'GET_STATE' }).catch(() => null);
      if (
        refreshed &&
        config.enableMicroBreaks &&
        refreshed.stats.sessionActions > 0 &&
        refreshed.stats.sessionActions % config.breakEveryActions === 0 &&
        didSomething &&
        !dryRun
      ) {
        const breakMin = sampleRange(config.breakMinMinutes, config.breakMaxMinutes, config.gaussianJitter);
        await report('status', \`Micro-break: pausing \${breakMin.toFixed(1)} min\`, '', { status: 'break' });
        await idleDriftDuring(breakMin * 60000, token);
        await report('status', 'Resumed after micro-break', '', { status: 'running' });
        continue;
      }

      // Close hashtag post modal and track rotation counter
      if (currentTag && targetTags.length > 0) {
        const closeBtn = findCloseDialogButton();
        if (closeBtn) {
          await humanClick(closeBtn, token, false);
        } else if (document.querySelector('[role="dialog"]')) {
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        }
        const nextPostsCount = (state.stats.postsOnCurrentHashtag || 0) + 1;
        await ext.runtime.sendMessage({
          type: 'SET_HASHTAG_STATE',
          postsOnCurrentHashtag: nextPostsCount,
        }).catch(() => {});
        await sleep(sampleRange(650, 1200, true), token);
      }

      // 9. Randomized delay between profiles with gentle idle pointer drift
      const delaySec = sampleRange(config.minDelaySec, config.maxDelaySec, config.gaussianJitter);
      await idleDriftDuring(delaySec * 1000, token);
    }

    loopActive = false;
    if (cursorEl) cursorEl.style.opacity = '0';
  }

  // Emergency Escape key stop
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && running) {
      running = false;
      stopToken += 1;
      if (cursorEl) cursorEl.style.opacity = '0';
      ext.runtime.sendMessage({ type: 'STOP_EMERGENCY' }).catch(() => {});
    }
  });

  ext.runtime.onMessage.addListener((message) => {
    if (message.type === 'CADENCE_STATE_SYNC') {
      config = message.config;
      dryRun = message.dryRun;
      const shouldRun = Boolean(message.running);
      if (shouldRun && !running) {
        running = true;
        runLoop();
      } else if (!shouldRun && running) {
        running = false;
        stopToken += 1;
        if (cursorEl) cursorEl.style.opacity = '0';
      }
    }
  });

  // Hydrate on load
  ext.runtime.sendMessage({ type: 'GET_STATE' }).then((state) => {
    if (!state) return;
    config = state.config;
    dryRun = state.dryRun;
    running = state.running;
    if (running) runLoop();
  }).catch(() => {});
})();
`;
}

function buildPopupHtml(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Cadence</title>
    <link rel="stylesheet" href="popup.css" />
  </head>
  <body>
    <header class="topbar">
      <div class="brand">Cadence</div>
      <a href="options.html" target="_blank" class="options-link">Options</a>
    </header>

    <section class="status-row">
      <span id="status-label" class="status-label">Idle</span>
      <span id="status-detail" class="status-detail">Ready on instagram.com</span>
    </section>

    <section class="controls">
      <label class="field-label" for="mode-select">Discovery Mode</label>
      <select id="mode-select" class="select">
        <option value="like_and_follow">Like &amp; Follow</option>
        <option value="like_only">Like Only</option>
        <option value="follow_only">Follow Only</option>
      </select>

      <div class="delay-grid">
        <div>
          <label class="field-label" for="min-delay">Min Delay (s)</label>
          <input id="min-delay" type="number" min="4" max="300" class="input mono" />
        </div>
        <div>
          <label class="field-label" for="max-delay">Max Delay (s)</label>
          <input id="max-delay" type="number" min="5" max="600" class="input mono" />
        </div>
      </div>

      <label class="toggle-row">
        <span>Dry-run mode (highlight only)</span>
        <input id="dry-run-toggle" type="checkbox" />
      </label>

      <label class="toggle-row">
        <span>Curved cursor &amp; hover dwell</span>
        <input id="cursor-toggle" type="checkbox" />
      </label>

      <label class="toggle-row">
        <span>Auto-scroll through feed</span>
        <input id="autoscroll-toggle" type="checkbox" />
      </label>

      <label class="toggle-row">
        <span>Hashtag discovery mode</span>
        <input id="hashtag-toggle" type="checkbox" />
      </label>

      <div>
        <label class="field-label" for="hashtag-input">Target Hashtags (comma-separated)</label>
        <input id="hashtag-input" type="text" placeholder="architecture, ceramics" class="input mono" />
      </div>

      <button id="toggle-btn" class="primary-btn">Start Discovery</button>
    </section>

    <section class="quotas">
      <div class="quota-item">
        <div class="quota-head">
          <span>Likes today</span>
          <span id="likes-count" class="mono">0 / 90</span>
        </div>
        <div class="bar"><div id="likes-bar" class="bar-fill"></div></div>
      </div>
      <div class="quota-item">
        <div class="quota-head">
          <span>Follows today</span>
          <span id="follows-count" class="mono">0 / 45</span>
        </div>
        <div class="bar"><div id="follows-bar" class="bar-fill"></div></div>
      </div>
    </section>

    <section class="log-section">
      <div class="log-head">Recent Activity</div>
      <ul id="log-list" class="log-list"></ul>
    </section>

    <footer class="footer-note">Press Esc on page to stop immediately.</footer>
    <script src="popup.js"></script>
  </body>
</html>
`;
}

function buildPopupCss(): string {
  return `* { box-sizing: border-box; }
body {
  width: 336px;
  margin: 0;
  padding: 16px;
  background: #F7F8FA;
  color: #111827;
  font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
  font-size: 13px;
  line-height: 1.45;
}
.mono { font-family: ui-monospace, SFMono-Regular, monospace; font-variant-numeric: tabular-nums; }
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 12px;
  border-bottom: 1px solid #E4E7EC;
}
.brand { font-size: 15px; font-weight: 700; letter-spacing: -0.02em; }
.options-link { color: #0F62FE; text-decoration: none; font-size: 12px; font-weight: 500; }
.options-link:hover { text-decoration: underline; }
.status-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 0;
  border-bottom: 1px solid #E4E7EC;
}
.status-label { font-weight: 600; font-size: 12px; color: #111827; }
.status-detail { font-size: 12px; color: #4B5563; }
.controls { display: flex; flex-direction: column; gap: 10px; padding: 12px 0; border-bottom: 1px solid #E4E7EC; }
.field-label { display: block; font-size: 11px; color: #4B5563; margin-bottom: 4px; font-weight: 500; }
.select, .input {
  width: 100%;
  padding: 7px 9px;
  border: 1px solid #D0D5DD;
  border-radius: 6px;
  background: #FFFFFF;
  color: #111827;
  font-size: 13px;
}
.delay-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: #374151;
  cursor: pointer;
}
.primary-btn {
  width: 100%;
  padding: 9px 14px;
  border: none;
  border-radius: 6px;
  background: #0F62FE;
  color: #FFFFFF;
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
  margin-top: 2px;
}
.primary-btn:hover { background: #0353E9; }
.primary-btn.stop { background: #B91C1C; }
.primary-btn.stop:hover { background: #991B1B; }
.quotas { display: flex; flex-direction: column; gap: 8px; padding: 12px 0; border-bottom: 1px solid #E4E7EC; }
.quota-head { display: flex; justify-content: space-between; font-size: 11px; color: #4B5563; margin-bottom: 4px; }
.bar { height: 5px; background: #E4E7EC; border-radius: 999px; overflow: hidden; }
.bar-fill { height: 100%; background: #0F62FE; width: 0%; transition: width 200ms ease; }
.log-section { padding: 10px 0 6px; }
.log-head { font-size: 11px; font-weight: 600; color: #4B5563; margin-bottom: 6px; }
.log-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 112px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.log-item { font-size: 11px; color: #374151; padding: 4px 6px; background: #FFFFFF; border: 1px solid #E4E7EC; border-radius: 4px; }
.footer-note { font-size: 11px; color: #6B7280; padding-top: 8px; border-top: 1px solid #E4E7EC; text-align: center; }
`;
}

function buildPopupJs(): string {
  return `const ext = typeof globalThis.browser !== 'undefined' ? globalThis.browser : globalThis.chrome;
const modeSelect = document.getElementById('mode-select');
const minDelayInput = document.getElementById('min-delay');
const maxDelayInput = document.getElementById('max-delay');
const dryRunToggle = document.getElementById('dry-run-toggle');
const cursorToggle = document.getElementById('cursor-toggle');
const autoscrollToggle = document.getElementById('autoscroll-toggle');
const hashtagToggle = document.getElementById('hashtag-toggle');
const hashtagInput = document.getElementById('hashtag-input');
const toggleBtn = document.getElementById('toggle-btn');
const statusLabel = document.getElementById('status-label');
const statusDetail = document.getElementById('status-detail');
const likesCount = document.getElementById('likes-count');
const likesBar = document.getElementById('likes-bar');
const followsCount = document.getElementById('follows-count');
const followsBar = document.getElementById('follows-bar');
const logList = document.getElementById('log-list');

let currentState = null;

function render(state) {
  currentState = state;
  const { config, stats, running, dryRun } = state;

  modeSelect.value = config.mode;
  minDelayInput.value = config.minDelaySec;
  maxDelayInput.value = config.maxDelaySec;
  dryRunToggle.checked = dryRun;
  cursorToggle.checked = Boolean(config.simulateCursor);
  autoscrollToggle.checked = Boolean(config.enableAutoScroll);
  hashtagToggle.checked = Boolean(config.enableHashtagMode);
  if (document.activeElement !== hashtagInput) {
    hashtagInput.value = (config.targetHashtags || []).join(', ');
  }

  statusLabel.textContent = running ? (dryRun ? 'Running (Dry-Run)' : 'Running') : stats.status === 'blocked' ? 'Action Block Pause' : 'Paused';
  statusDetail.textContent = stats.statusMessage || 'Ready on instagram.com';

  toggleBtn.textContent = running ? 'Pause Discovery' : 'Start Discovery';
  toggleBtn.className = running ? 'primary-btn stop' : 'primary-btn';

  likesCount.textContent = \`\${stats.likesToday} / \${config.maxLikesPerDay}\`;
  likesBar.style.width = \`\${Math.min(100, (stats.likesToday / Math.max(1, config.maxLikesPerDay)) * 100)}%\`;

  followsCount.textContent = \`\${stats.followsToday} / \${config.maxFollowsPerDay}\`;
  followsBar.style.width = \`\${Math.min(100, (stats.followsToday / Math.max(1, config.maxFollowsPerDay)) * 100)}%\`;

  logList.innerHTML = '';
  const entries = (stats.logs || []).slice(0, 8);
  if (entries.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'log-item';
    empty.textContent = 'No events recorded yet.';
    logList.appendChild(empty);
  } else {
    for (const item of entries) {
      const li = document.createElement('li');
      li.className = 'log-item';
      const time = new Date(item.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      li.textContent = \`\${time} · \${item.detail}\`;
      logList.appendChild(li);
    }
  }
}

async function refresh() {
  const state = await ext.runtime.sendMessage({ type: 'GET_STATE' });
  if (state) render(state);
}

toggleBtn.addEventListener('click', async () => {
  if (!currentState) return;
  const next = await ext.runtime.sendMessage({ type: 'SET_RUNNING', running: !currentState.running });
  if (next) render(next);
});

modeSelect.addEventListener('change', async () => {
  const next = await ext.runtime.sendMessage({ type: 'UPDATE_CONFIG', config: { mode: modeSelect.value } });
  if (next) render(next);
});

const pushDelays = async () => {
  const minDelaySec = Math.max(4, Number(minDelayInput.value) || 20);
  const maxDelaySec = Math.max(minDelaySec, Number(maxDelayInput.value) || 40);
  const next = await ext.runtime.sendMessage({ type: 'UPDATE_CONFIG', config: { minDelaySec, maxDelaySec } });
  if (next) render(next);
};
minDelayInput.addEventListener('change', pushDelays);
maxDelayInput.addEventListener('change', pushDelays);

dryRunToggle.addEventListener('change', async () => {
  const next = await ext.runtime.sendMessage({ type: 'SET_DRY_RUN', dryRun: dryRunToggle.checked });
  if (next) render(next);
});

cursorToggle.addEventListener('change', async () => {
  const next = await ext.runtime.sendMessage({ type: 'UPDATE_CONFIG', config: { simulateCursor: cursorToggle.checked } });
  if (next) render(next);
});

autoscrollToggle.addEventListener('change', async () => {
  const next = await ext.runtime.sendMessage({ type: 'UPDATE_CONFIG', config: { enableAutoScroll: autoscrollToggle.checked } });
  if (next) render(next);
});

hashtagToggle.addEventListener('change', async () => {
  const next = await ext.runtime.sendMessage({ type: 'UPDATE_CONFIG', config: { enableHashtagMode: hashtagToggle.checked } });
  if (next) render(next);
});

hashtagInput.addEventListener('change', async () => {
  const targetHashtags = hashtagInput.value
    .split(',')
    .map((s) => s.trim().replace(/^#+/, '').toLowerCase().replace(/[^a-z0-9_]/g, ''))
    .filter(Boolean);
  const next = await ext.runtime.sendMessage({ type: 'UPDATE_CONFIG', config: { targetHashtags } });
  if (next) render(next);
});

refresh();
setInterval(refresh, 1500);
`;
}

function buildOptionsHtml(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Cadence Options</title>
    <link rel="stylesheet" href="options.css" />
  </head>
  <body>
    <main class="container">
      <header class="header">
        <div>
          <h1>Cadence Settings</h1>
          <p>Every pacing, cursor, auto-scroll, hashtag, safety cap, and filter option is editable here and syncs live to open Instagram tabs.</p>
        </div>
        <div class="header-actions">
          <button id="export-btn" type="button" class="secondary">Export JSON</button>
          <button id="import-btn" type="button" class="secondary">Import JSON</button>
          <input id="import-file" type="file" accept=".json,application/json" style="display:none" />
        </div>
      </header>

      <section class="panel">
        <div class="panel-head">
          <h2>Safety Preset &amp; Mode</h2>
          <span id="preset-label" class="preset-label">Conservative</span>
        </div>
        <div class="preset-bar">
          <button type="button" class="preset-btn" data-preset="conservative">Conservative</button>
          <button type="button" class="preset-btn" data-preset="balanced">Balanced</button>
          <button type="button" class="preset-btn" data-preset="discovery">Faster Discovery</button>
        </div>
        <div class="grid-2" style="margin-top: 14px;">
          <label>Discovery Mode
            <select id="action-mode">
              <option value="like_and_follow">Like &amp; Follow</option>
              <option value="like_only">Like Only</option>
              <option value="follow_only">Follow Only</option>
            </select>
          </label>
          <div class="checks" style="justify-content: flex-end; padding-bottom: 6px;">
            <label><input id="dry-run-default" type="checkbox" /> Start in Dry-Run mode (highlight only)</label>
          </div>
        </div>
      </section>

      <section class="panel">
        <h2>Human-Like Interaction Behavior</h2>
        <div class="checks" style="margin-bottom: 14px;">
          <label><input id="simulate-cursor" type="checkbox" /> Curved Bézier mouse cursor movement</label>
          <label><input id="show-cursor" type="checkbox" /> Show visible virtual cursor overlay</label>
          <label><input id="overshoot" type="checkbox" /> Enable overshoot &amp; micro-correction</label>
          <label><input id="random-click-offset" type="checkbox" /> Randomized click offset inside buttons</label>
          <label><input id="idle-drift" type="checkbox" /> Idle pointer drift during wait intervals</label>
          <label><input id="variable-scroll" type="checkbox" /> Variable segmented scroll rhythm</label>
        </div>
        <div class="slider-row">
          <div class="slider-head">
            <span>Curve Arc Intensity</span>
            <span id="curve-intensity-val" class="mono">55%</span>
          </div>
          <input id="curve-intensity" type="range" min="10" max="100" step="1" />
        </div>
        <div class="grid-2" style="margin-top: 14px;">
          <label>Hover Dwell Min (ms)<input id="hover-min" type="number" min="60" max="2500" step="20" /></label>
          <label>Hover Dwell Max (ms)<input id="hover-max" type="number" min="80" max="4000" step="20" /></label>
          <label>Reading Dwell Min (s)<input id="read-min" type="number" step="0.2" min="0.4" max="15" /></label>
          <label>Reading Dwell Max (s)<input id="read-max" type="number" step="0.2" min="0.8" max="25" /></label>
          <label>Scroll-Back Chance (%)<input id="scroll-back" type="number" min="0" max="35" /></label>
          <label>Natural Skip Chance (%)<input id="skip-chance" type="number" min="0" max="40" /></label>
        </div>
      </section>

      <section class="panel">
        <h2>Auto-Scroll Through Feed</h2>
        <div class="checks" style="margin-bottom: 12px;">
          <label><input id="enable-autoscroll" type="checkbox" /> Auto-scroll through Instagram feed</label>
          <label><input id="scroll-top" type="checkbox" /> Loop smoothly back to top at feed end</label>
        </div>
        <div class="grid-2">
          <label>Scroll Step Min (px)<input id="scroll-min-px" type="number" min="120" max="1400" step="20" /></label>
          <label>Scroll Step Max (px)<input id="scroll-max-px" type="number" min="160" max="1800" step="20" /></label>
          <label>Scroll Pause Min (s)<input id="scroll-pause-min" type="number" step="0.2" min="0.4" max="20" /></label>
          <label>Scroll Pause Max (s)<input id="scroll-pause-max" type="number" step="0.2" min="0.6" max="30" /></label>
          <label>Max Empty Scrolls Before Pause<input id="scroll-empty-limit" type="number" min="1" max="30" /></label>
        </div>
      </section>

      <section class="panel">
        <h2>Delays, Cooldowns &amp; Safety Caps</h2>
        <div class="grid-2">
          <label>Min Delay Between Profiles (s)<input id="min-delay-sec" type="number" min="4" max="120" /></label>
          <label>Max Delay Between Profiles (s)<input id="max-delay-sec" type="number" min="6" max="180" /></label>
          <label>Like → Follow Offset Min (s)<input id="offset-min-sec" type="number" min="1" max="60" /></label>
          <label>Like → Follow Offset Max (s)<input id="offset-max-sec" type="number" min="1" max="90" /></label>
        </div>
        <div class="checks" style="margin-bottom: 12px;">
          <label><input id="gaussian-jitter" type="checkbox" /> Bell-weighted (Gaussian) jitter</label>
          <label><input id="enable-breaks" type="checkbox" /> Enable automatic micro-breaks</label>
        </div>
        <div class="grid-3">
          <label>Break Every (actions)<input id="break-every" type="number" min="1" max="100" /></label>
          <label>Break Min (min)<input id="break-min-min" type="number" min="1" max="60" /></label>
          <label>Break Max (min)<input id="break-max-min" type="number" min="1" max="120" /></label>
        </div>
        <div class="grid-4" style="margin-top: 12px;">
          <label>Likes / hr<input id="max-likes-hr" type="number" min="1" max="100" /></label>
          <label>Likes / day<input id="max-likes-day" type="number" min="1" max="500" /></label>
          <label>Follows / hr<input id="max-follows-hr" type="number" min="1" max="60" /></label>
          <label>Follows / day<input id="max-follows-day" type="number" min="1" max="300" /></label>
        </div>
        <div class="divider"></div>
        <div class="checks" style="margin-bottom: 10px;">
          <label><input id="enable-active-window" type="checkbox" /> Restrict to active hours window (local time)</label>
        </div>
        <div class="grid-2">
          <label>Active Start Hour (0–23)<input id="active-start-hour" type="number" min="0" max="23" /></label>
          <label>Active End Hour (0–23)<input id="active-end-hour" type="number" min="0" max="23" /></label>
        </div>
        <div class="divider"></div>
        <div class="checks" style="margin-bottom: 10px;">
          <label><input id="pause-on-block" type="checkbox" /> Enable action-block circuit breaker</label>
        </div>
        <div class="grid-2">
          <label>Circuit-Breaker Cooldown (min)<input id="cooldown-min" type="number" min="5" max="1440" /></label>
        </div>
      </section>

      <section class="panel">
        <h2>Hashtag Discovery</h2>
        <div class="checks" style="margin-bottom: 12px;">
          <label><input id="enable-hashtag" type="checkbox" /> Enable hashtag-specific search, like &amp; follow</label>
          <label><input id="hashtag-caption-only" type="checkbox" /> Only engage posts whose caption contains a target hashtag</label>
        </div>
        <div class="grid-2">
          <label>Target Hashtags (comma-separated)<input id="target-hashtags" type="text" placeholder="architecture, ceramics" /></label>
          <label>Max Posts per Hashtag<input id="max-posts-hashtag" type="number" min="1" max="50" /></label>
        </div>
      </section>

      <section class="panel">
        <h2>Filters, Skip List &amp; Selector Overrides</h2>
        <div class="checks-row" style="margin-bottom: 12px;">
          <label><input id="skip-private" type="checkbox" /> Skip private accounts</label>
          <label><input id="skip-verified" type="checkbox" /> Skip verified accounts</label>
          <label><input id="skip-liked" type="checkbox" /> Skip already-liked posts</label>
        </div>
        <label>Excluded Handles (comma-separated)<textarea id="skip-handles" rows="3" placeholder="instagram, creators"></textarea></label>
        <div class="grid-2" style="margin-top: 12px;">
          <label>Custom Like CSS Selector<input id="custom-like" type="text" placeholder="Optional override" /></label>
          <label>Custom Follow CSS Selector<input id="custom-follow" type="text" placeholder="Optional override" /></label>
        </div>
      </section>

      <div class="sticky-actions">
        <div class="actions">
          <button id="save-btn" type="button" class="primary">Save Settings</button>
          <button id="reset-btn" type="button" class="secondary">Reset Daily Counters</button>
        </div>
        <span id="saved-msg" class="saved-msg"></span>
      </div>
    </main>
    <script src="options.js"></script>
  </body>
</html>
`;
}

function buildOptionsCss(): string {
  return `* { box-sizing: border-box; }
body {
  margin: 0;
  background: #F7F8FA;
  color: #111827;
  font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
  font-size: 14px;
}
.container { max-width: 780px; margin: 36px auto 60px; padding: 0 20px; }
.header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 22px;
}
.header h1 { margin: 0 0 6px; font-size: 24px; letter-spacing: -0.02em; }
.header p { margin: 0; color: #4B5563; max-width: 500px; line-height: 1.45; }
.header-actions { display: flex; gap: 8px; }
.panel {
  background: #FFFFFF;
  border: 1px solid #E4E7EC;
  border-radius: 10px;
  padding: 20px;
  margin-bottom: 16px;
}
.panel-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.panel h2 { margin: 0 0 12px; font-size: 15px; }
.panel-head h2 { margin: 0; }
.preset-label { font-size: 12px; font-weight: 600; color: #0F62FE; }
.preset-bar {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  padding: 4px;
  background: #F2F4F7;
  border-radius: 8px;
}
.preset-btn {
  padding: 8px 10px;
  border: none;
  background: transparent;
  color: #4B5563;
  font-size: 12.5px;
  font-weight: 600;
  border-radius: 6px;
}
.preset-btn.active { background: #FFFFFF; color: #111827; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06); }
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
@media (max-width: 640px) {
  .grid-2, .grid-3, .grid-4 { grid-template-columns: 1fr 1fr; }
}
label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: #374151; font-weight: 500; }
input[type="number"], input[type="text"], select, textarea {
  padding: 8px 10px;
  border: 1px solid #D0D5DD;
  border-radius: 6px;
  font-size: 13px;
  color: #111827;
  background: #FFFFFF;
}
input[type="range"] { width: 100%; accent-color: #0F62FE; }
.slider-row { margin-top: 6px; }
.slider-head { display: flex; justify-content: space-between; font-size: 12px; font-weight: 500; color: #374151; margin-bottom: 4px; }
.mono { font-family: ui-monospace, SFMono-Regular, monospace; font-variant-numeric: tabular-nums; }
.checks { display: flex; flex-direction: column; gap: 8px; }
.checks-row { display: flex; flex-wrap: wrap; gap: 18px; }
.checks label, .checks-row label { flex-direction: row; align-items: center; gap: 8px; font-weight: 400; cursor: pointer; }
.divider { height: 1px; background: #ECEEF2; margin: 14px 0; }
.sticky-actions {
  position: sticky;
  bottom: 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  background: rgba(255, 255, 255, 0.96);
  border: 1px solid #E4E7EC;
  border-radius: 10px;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.06);
}
.actions { display: flex; align-items: center; gap: 10px; }
button {
  padding: 9px 16px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.primary { background: #0F62FE; color: #FFFFFF; border: none; }
.primary:hover { background: #0353E9; }
.secondary { background: #FFFFFF; color: #374151; border: 1px solid #D0D5DD; }
.secondary:hover { background: #F9FAFB; }
.saved-msg { font-size: 12px; color: #15803D; font-weight: 500; }
`;
}

function buildOptionsJs(): string {
  const serializedPresets = JSON.stringify(PRESET_CONFIGS, null, 2);
  return `const ext = typeof globalThis.browser !== 'undefined' ? globalThis.browser : globalThis.chrome;
const byId = (id) => document.getElementById(id);

const PRESETS = ${serializedPresets};
const PRESET_NAMES = {
  conservative: 'Conservative',
  balanced: 'Balanced',
  discovery: 'Faster Discovery',
  custom: 'Custom',
};

let currentPreset = 'conservative';

function showMessage(text) {
  const el = byId('saved-msg');
  el.textContent = text;
  setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 2600);
}

function setPresetUi(preset) {
  currentPreset = preset || 'custom';
  byId('preset-label').textContent = PRESET_NAMES[currentPreset] || 'Custom';
  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === currentPreset);
  });
}

function populateForm(c) {
  setPresetUi(c.preset || 'custom');
  byId('action-mode').value = c.mode || 'like_and_follow';
  byId('dry-run-default').checked = Boolean(c.dryRunByDefault);

  byId('simulate-cursor').checked = Boolean(c.simulateCursor);
  byId('show-cursor').checked = Boolean(c.showCursorOverlay);
  const intensityPct = Math.round((typeof c.cursorCurveIntensity === 'number' ? c.cursorCurveIntensity : 0.55) * 100);
  byId('curve-intensity').value = intensityPct;
  byId('curve-intensity-val').textContent = \`\${intensityPct}%\`;
  byId('overshoot').checked = Boolean(c.cursorOvershoot);
  byId('random-click-offset').checked = Boolean(c.randomClickOffset);
  byId('idle-drift').checked = Boolean(c.idleCursorDrift);
  byId('variable-scroll').checked = Boolean(c.variableScrollRhythm);

  byId('hover-min').value = c.hoverDwellMinMs;
  byId('hover-max').value = c.hoverDwellMaxMs;
  byId('read-min').value = c.readingDwellMinSec;
  byId('read-max').value = c.readingDwellMaxSec;
  byId('scroll-back').value = c.scrollBackChancePct;
  byId('skip-chance').value = c.naturalSkipChancePct;

  byId('enable-autoscroll').checked = Boolean(c.enableAutoScroll);
  byId('scroll-top').checked = Boolean(c.autoScrollBackToTop);
  byId('scroll-min-px').value = c.scrollStepMinPx;
  byId('scroll-max-px').value = c.scrollStepMaxPx;
  byId('scroll-pause-min').value = c.scrollPauseMinSec;
  byId('scroll-pause-max').value = c.scrollPauseMaxSec;
  byId('scroll-empty-limit').value = c.maxScrollsWithoutNewPosts;

  byId('min-delay-sec').value = c.minDelaySec;
  byId('max-delay-sec').value = c.maxDelaySec;
  byId('offset-min-sec').value = c.likeToFollowOffsetMinSec;
  byId('offset-max-sec').value = c.likeToFollowOffsetMaxSec;
  byId('gaussian-jitter').checked = Boolean(c.gaussianJitter);
  byId('enable-breaks').checked = Boolean(c.enableMicroBreaks);
  byId('break-every').value = c.breakEveryActions;
  byId('break-min-min').value = c.breakMinMinutes;
  byId('break-max-min').value = c.breakMaxMinutes;
  byId('max-likes-hr').value = c.maxLikesPerHour;
  byId('max-likes-day').value = c.maxLikesPerDay;
  byId('max-follows-hr').value = c.maxFollowsPerHour;
  byId('max-follows-day').value = c.maxFollowsPerDay;
  byId('enable-active-window').checked = Boolean(c.enableActiveWindow);
  byId('active-start-hour').value = c.activeStartHour;
  byId('active-end-hour').value = c.activeEndHour;
  byId('pause-on-block').checked = Boolean(c.pauseOnActionBlock);
  byId('cooldown-min').value = c.pauseCooldownMinutes;

  byId('enable-hashtag').checked = Boolean(c.enableHashtagMode);
  byId('hashtag-caption-only').checked = Boolean(c.matchHashtagInCaptionOnly);
  byId('target-hashtags').value = (c.targetHashtags || []).join(', ');
  byId('max-posts-hashtag').value = c.maxPostsPerHashtag || 6;

  byId('skip-private').checked = Boolean(c.skipPrivate);
  byId('skip-verified').checked = Boolean(c.skipVerified);
  byId('skip-liked').checked = Boolean(c.skipAlreadyInteracted);
  byId('skip-handles').value = (c.skipHandles || []).join(', ');
  byId('custom-like').value = c.customLikeSelector || '';
  byId('custom-follow').value = c.customFollowSelector || '';
}

function collectConfig() {
  const minDelaySec = Math.max(4, Number(byId('min-delay-sec').value) || 16);
  const maxDelaySec = Math.max(minDelaySec, Number(byId('max-delay-sec').value) || 34);
  const offsetMin = Math.max(1, Number(byId('offset-min-sec').value) || 3);
  const offsetMax = Math.max(offsetMin, Number(byId('offset-max-sec').value) || 9);
  const hoverMin = Math.max(60, Number(byId('hover-min').value) || 220);
  const hoverMax = Math.max(hoverMin, Number(byId('hover-max').value) || 600);
  const readMin = Math.max(0.4, Number(byId('read-min').value) || 1.5);
  const readMax = Math.max(readMin, Number(byId('read-max').value) || 4.5);
  const breakMin = Math.max(1, Number(byId('break-min-min').value) || 4);
  const breakMax = Math.max(breakMin, Number(byId('break-max-min').value) || 9);
  const scrollStepMinPx = Math.max(120, Number(byId('scroll-min-px').value) || 380);
  const scrollStepMaxPx = Math.max(scrollStepMinPx, Number(byId('scroll-max-px').value) || 720);
  const scrollPauseMinSec = Math.max(0.4, Number(byId('scroll-pause-min').value) || 2.0);
  const scrollPauseMaxSec = Math.max(scrollPauseMinSec, Number(byId('scroll-pause-max').value) || 5.2);

  return {
    preset: currentPreset,
    mode: byId('action-mode').value,
    dryRunByDefault: byId('dry-run-default').checked,

    minDelaySec,
    maxDelaySec,
    gaussianJitter: byId('gaussian-jitter').checked,
    likeToFollowOffsetMinSec: offsetMin,
    likeToFollowOffsetMaxSec: offsetMax,

    enableMicroBreaks: byId('enable-breaks').checked,
    breakEveryActions: Math.max(1, Number(byId('break-every').value) || 8),
    breakMinMinutes: breakMin,
    breakMaxMinutes: breakMax,

    maxLikesPerHour: Math.max(1, Number(byId('max-likes-hr').value) || 18),
    maxLikesPerDay: Math.max(1, Number(byId('max-likes-day').value) || 90),
    maxFollowsPerHour: Math.max(1, Number(byId('max-follows-hr').value) || 10),
    maxFollowsPerDay: Math.max(1, Number(byId('max-follows-day').value) || 45),

    enableActiveWindow: byId('enable-active-window').checked,
    activeStartHour: Math.min(23, Math.max(0, Number(byId('active-start-hour').value) || 0)),
    activeEndHour: Math.min(23, Math.max(0, Number(byId('active-end-hour').value) || 0)),

    skipPrivate: byId('skip-private').checked,
    skipVerified: byId('skip-verified').checked,
    skipAlreadyInteracted: byId('skip-liked').checked,
    skipHandles: byId('skip-handles').value
      .split(',')
      .map((s) => s.trim().replace(/^@+/, '').toLowerCase())
      .filter(Boolean),

    enableHashtagMode: byId('enable-hashtag').checked,
    matchHashtagInCaptionOnly: byId('hashtag-caption-only').checked,
    targetHashtags: byId('target-hashtags').value
      .split(',')
      .map((s) => s.trim().replace(/^#+/, '').toLowerCase().replace(/[^a-z0-9_]/g, ''))
      .filter(Boolean),
    maxPostsPerHashtag: Math.max(1, Math.min(50, Number(byId('max-posts-hashtag').value) || 6)),

    simulateCursor: byId('simulate-cursor').checked,
    showCursorOverlay: byId('show-cursor').checked,
    cursorCurveIntensity: Math.min(1, Math.max(0.1, (Number(byId('curve-intensity').value) || 55) / 100)),
    cursorOvershoot: byId('overshoot').checked,
    randomClickOffset: byId('random-click-offset').checked,
    hoverDwellMinMs: hoverMin,
    hoverDwellMaxMs: hoverMax,
    idleCursorDrift: byId('idle-drift').checked,
    readingDwellMinSec: readMin,
    readingDwellMaxSec: readMax,
    variableScrollRhythm: byId('variable-scroll').checked,
    scrollBackChancePct: Math.min(35, Math.max(0, Number(byId('scroll-back').value) || 0)),
    naturalSkipChancePct: Math.min(40, Math.max(0, Number(byId('skip-chance').value) || 0)),

    enableAutoScroll: byId('enable-autoscroll').checked,
    scrollStepMinPx,
    scrollStepMaxPx,
    scrollPauseMinSec,
    scrollPauseMaxSec,
    maxScrollsWithoutNewPosts: Math.max(1, Number(byId('scroll-empty-limit').value) || 6),
    autoScrollBackToTop: byId('scroll-top').checked,

    pauseOnActionBlock: byId('pause-on-block').checked,
    pauseCooldownMinutes: Math.max(5, Number(byId('cooldown-min').value) || 120),

    customLikeSelector: byId('custom-like').value.trim(),
    customFollowSelector: byId('custom-follow').value.trim(),
  };
}

async function load() {
  const state = await ext.runtime.sendMessage({ type: 'GET_STATE' });
  if (state && state.config) populateForm(state.config);
}

byId('curve-intensity').addEventListener('input', () => {
  byId('curve-intensity-val').textContent = \`\${byId('curve-intensity').value}%\`;
  setPresetUi('custom');
});

document.querySelectorAll('.preset-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.preset;
    const presetPatch = PRESETS[id];
    if (!presetPatch) return;
    populateForm({ ...collectConfig(), ...presetPatch, preset: id });
    showMessage(\`Preset loaded: \${PRESET_NAMES[id]} — click Save Settings to apply\`);
  });
});

document.querySelectorAll('input, select, textarea').forEach((el) => {
  if (el.id === 'import-file' || el.id === 'curve-intensity') return;
  el.addEventListener('change', () => setPresetUi('custom'));
});

byId('save-btn').addEventListener('click', async () => {
  const config = collectConfig();
  await ext.runtime.sendMessage({ type: 'UPDATE_CONFIG', config });
  showMessage('All settings saved and synced');
});

byId('reset-btn').addEventListener('click', async () => {
  await ext.runtime.sendMessage({ type: 'RESET_STATS' });
  showMessage('Daily counters reset');
});

byId('export-btn').addEventListener('click', () => {
  const config = collectConfig();
  const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cadence-config.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
});

byId('import-btn').addEventListener('click', () => byId('import-file').click());

byId('import-file').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const merged = { ...collectConfig(), ...parsed };
    populateForm(merged);
    await ext.runtime.sendMessage({ type: 'UPDATE_CONFIG', config: merged });
    showMessage('Config imported and saved');
  } catch {
    showMessage('Invalid JSON file');
  }
  e.target.value = '';
});

load();
`;
}

function buildReadme(cfg: ExtensionConfig, target: TargetBrowser): string {
  const meta = BROWSER_META[target];
  const installSteps =
    target === 'firefox'
      ? `## Install in Mozilla Firefox
1. Unzip this folder to a permanent location on your computer.
2. Open Firefox and navigate to \`about:debugging#/runtime/this-firefox\`.
3. Click **Load Temporary Add-on…**.
4. Select \`manifest.json\` inside the extracted \`${meta.folderName}\` folder.
5. Pin **Cadence** to the toolbar, open \`https://www.instagram.com\`, and keep **Dry-run mode** enabled for your first run.
6. Press \`Esc\` on the page at any time to stop automation immediately.

> Note: Temporary add-ons remain loaded until Firefox restarts. For permanent installation on Firefox Release, submit or self-sign the archive as an \`.xpi\` via addons.mozilla.org (AMO).`
      : `## Install in ${meta.label}
1. Unzip this folder to a permanent location on your computer.
2. Open ${meta.label} and navigate to \`${meta.extensionsUrl}\`.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the unzipped \`${meta.folderName}\` folder containing \`manifest.json\`.
5. Pin **Cadence** to the toolbar, open \`https://www.instagram.com\`, and keep **Dry-run mode** enabled for your first test run.
6. Press \`Esc\` on the page at any time to stop automation immediately.`;

  return `# Cadence — ${meta.label} Extension (${meta.engine})

Paced Instagram discovery helper built for ${meta.label} with customizable randomized delays, curved Bézier cursor simulation, hover/reading dwell, auto-scroll, hashtag-specific discovery, micro-breaks, hourly/daily safety caps, dry-run highlighting, and automatic action-block pause protection.

## Supported Browsers
| Browser | Engine | Background | Options | Min Version | Package |
| --- | --- | --- | --- | --- | --- |
| Microsoft Edge | Chromium MV3 | \`service_worker\` | \`options_page\` | Edge 99+ | \`cadence-edge-extension.zip\` |
| Google Chrome | Chromium MV3 | \`service_worker\` | \`options_page\` | Chrome 99+ | \`cadence-chrome-extension.zip\` |
| Mozilla Firefox | Gecko MV3 | \`background.scripts\` | \`options_ui\` | Firefox 121.0+ | \`cadence-firefox-addon.zip\` |

All three browser builds share a unified \`ext = globalThis.browser ?? globalThis.chrome\` shim with zero leaked browser-specific globals, dual Promise/callback message handling, and valid per-target Manifest V3 manifests.

## Baked Default Settings
- Target browser: \`${meta.label} (${meta.engine})\`
- Mode: \`${cfg.mode}\`
- Delay range: \`${cfg.minDelaySec}s – ${cfg.maxDelaySec}s\` (${cfg.gaussianJitter ? 'bell-weighted jitter' : 'uniform jitter'})
- Like → Follow offset: \`${cfg.likeToFollowOffsetMinSec}s – ${cfg.likeToFollowOffsetMaxSec}s\` (applies only after a Like in \`like_and_follow\` mode)
- Daily caps: \`${cfg.maxLikesPerDay} likes/day\`, \`${cfg.maxFollowsPerDay} follows/day\` (\`${cfg.maxLikesPerHour}/hr\` likes, \`${cfg.maxFollowsPerHour}/hr\` follows)
- Micro-breaks: \`${cfg.enableMicroBreaks ? `Every ${cfg.breakEveryActions} actions (${cfg.breakMinMinutes}–${cfg.breakMaxMinutes} min)` : 'Disabled'}\`
- Active hours window: \`${cfg.enableActiveWindow ? `${String(cfg.activeStartHour).padStart(2, '0')}:00 – ${String(cfg.activeEndHour).padStart(2, '0')}:00` : 'Always active'}\`
- Curved cursor simulation: \`${cfg.simulateCursor ? 'Enabled' : 'Disabled'}\` (intensity: \`${Math.round(cfg.cursorCurveIntensity * 100)}%\`, overshoot: \`${cfg.cursorOvershoot ? 'On' : 'Off'}\`, click offset: \`${cfg.randomClickOffset ? 'On' : 'Off'}\`, idle drift: \`${cfg.idleCursorDrift ? 'On' : 'Off'}\`, overlay: \`${cfg.showCursorOverlay ? 'Visible' : 'Hidden'}\`)
- Dwell timing: hover \`${cfg.hoverDwellMinMs}–${cfg.hoverDwellMaxMs} ms\`, reading \`${cfg.readingDwellMinSec}–${cfg.readingDwellMaxSec} s\`, natural skip \`${cfg.naturalSkipChancePct}%\`
- Auto-scroll feed: \`${cfg.enableAutoScroll ? 'Enabled' : 'Disabled'}\` (\`${cfg.scrollStepMinPx}–${cfg.scrollStepMaxPx} px\`, pause \`${cfg.scrollPauseMinSec}–${cfg.scrollPauseMaxSec} s\`, max empty scrolls \`${cfg.maxScrollsWithoutNewPosts}\`, loop to top: \`${cfg.autoScrollBackToTop ? 'Yes' : 'No'}\`)
- Hashtag discovery: \`${cfg.enableHashtagMode ? 'Enabled' : 'Disabled'}\` (${cfg.targetHashtags.length > 0 ? cfg.targetHashtags.map((t) => `\`#${t}\``).join(', ') : 'none'}, max \`${cfg.maxPostsPerHashtag}\` posts/tag, mode: \`${cfg.matchHashtagInCaptionOnly ? 'caption-only filter' : '/explore/tags/ rotation'}\`)
- Filters: skip private \`${cfg.skipPrivate ? 'Yes' : 'No'}\`, skip verified \`${cfg.skipVerified ? 'Yes' : 'No'}\`, skip already liked \`${cfg.skipAlreadyInteracted ? 'Yes' : 'No'}\`, excluded handles: ${cfg.skipHandles.length > 0 ? cfg.skipHandles.map((h) => `\`@${h}\``).join(', ') : 'none'}
- Circuit breaker: \`${cfg.pauseOnActionBlock ? `Enabled (${cfg.pauseCooldownMinutes} min cooldown)` : 'Disabled'}\`
- Dry-run by default: \`${cfg.dryRunByDefault ? 'Yes' : 'No'}\`

## Included Features
- **Human-like pointer paths**: Cubic Bézier trajectories, optional overshoot micro-correction, hover dwell, randomized click offsets, and subtle idle drift.
- **Auto-scroll pacing**: Segmented smooth scrolling bursts with scroll-back re-read probability and empty-scroll pause protection.
- **Hashtag-specific search, like & follow**: Navigates \`/explore/tags/<tag>/\`, opens post modals, engages up to the per-tag limit, closes dialogs, and rotates tags automatically (persisted via \`SET_HASHTAG_STATE\`), or filters home-feed captions directly.
- **Full in-extension settings**: Every option (presets, mode, delays, jitter, Like → Follow offset, micro-breaks, hourly/daily caps, active hours, circuit breaker, human-like cursor/dwell/scroll, auto-scroll, hashtag discovery, skip filters, excluded handles, custom CSS selectors, plus JSON export/import) is editable directly in the extension's Options page after installing.
- **Action-block circuit breaker & Esc stop**: Detects warning modals immediately, latches a cooldown timer, and supports instant \`Esc\` emergency stop.
- **Cross-browser MV3**: Tailored for Microsoft Edge, Google Chrome, and Mozilla Firefox using a unified \`ext\` WebExtension shim.

${installSteps}

## Recent Changes & Fixes
- Added full settings parity to the extension's Options page (all configuration fields, safety presets, and JSON config export/import).
- Added hashtag-specific discovery (\`/explore/tags/<tag>/\` rotation, caption-only filter, per-tag limits, normalization).
- Added live **Run Self-Test** diagnostics in the Cadence web simulator (scroll, cursor, like, follow/timings, hashtag match).
- Fixed regex escaping in \`content.js\` for handle extraction and explore-tag URL parsing.
- Fixed verified-badge SVG detection so Like/Comment SVGs are never falsely skipped.
- Fixed Like → Follow offset pause to run only after a Like in \`like_and_follow\` mode.

## Important note on browser automation
Automated liking and following can violate Instagram's Terms of Service and may still trigger temporary action blocks regardless of delay settings. Script-dispatched pointer and mouse events always report \`event.isTrusted === false\` in the browser. Use Dry-Run mode first, keep daily caps conservative, and pause immediately if prompted by Instagram.

## Account Safety & Platform Notice
- Automated liking and following may violate Instagram's Terms of Service and can result in temporary action blocks or account restrictions, even with conservative delays.
- Dispatched browser \`PointerEvent\` and \`MouseEvent\` objects always have \`event.isTrusted === false\`; curved cursor movement and natural pacing improve ergonomics and reduce bursty behavior, but do not guarantee invisibility or immunity from rate limits.
- Start with conservative caps and monitor your account actively.
`;
}

export function generateExtensionFiles(
  cfg: ExtensionConfig,
  target: TargetBrowser = 'edge'
): ExtensionFile[] {
  const meta = BROWSER_META[target];
  return [
    {
      path: 'manifest.json',
      language: 'json',
      description: `Manifest V3 declaration for ${meta.label} (${meta.engine}) permissions, background script, popup, and content script.`,
      content: buildManifest(cfg, target),
    },
    {
      path: 'background.js',
      language: 'javascript',
      description: `Cross-browser background script (${target === 'firefox' ? 'Gecko event page' : 'Chromium service worker'}) managing quotas, badge state, and cooldown latching.`,
      content: buildBackgroundJs(cfg, target),
    },
    {
      path: 'content.js',
      language: 'javascript',
      description: 'Page interaction engine with Bézier cursor paths, hover dwell, auto-scroll, dry-run highlight, and circuit breaker.',
      content: buildContentJs(),
    },
    {
      path: 'popup.html',
      language: 'html',
      description: 'Compact toolbar popup markup.',
      content: buildPopupHtml(),
    },
    {
      path: 'popup.css',
      language: 'css',
      description: 'Toolbar popup styling matching the Cadence light theme.',
      content: buildPopupCss(),
    },
    {
      path: 'popup.js',
      language: 'javascript',
      description: 'Popup state sync, delay edits, Dry-Run toggle, auto-scroll toggle, and recent activity feed.',
      content: buildPopupJs(),
    },
    {
      path: 'options.html',
      language: 'html',
      description: 'Full settings page for human-like interaction timing, auto-scroll pacing, skip lists, and CSS selector overrides.',
      content: buildOptionsHtml(),
    },
    {
      path: 'options.css',
      language: 'css',
      description: 'Options page styling.',
      content: buildOptionsCss(),
    },
    {
      path: 'options.js',
      language: 'javascript',
      description: 'Options persistence and daily counter reset.',
      content: buildOptionsJs(),
    },
    {
      path: 'README.md',
      language: 'markdown',
      description: `${meta.label} sideloading steps, baked defaults summary, and Terms of Service notice.`,
      content: buildReadme(cfg, target),
    },
  ];
}
