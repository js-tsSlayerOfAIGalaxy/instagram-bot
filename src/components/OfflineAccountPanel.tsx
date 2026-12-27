import { useRef, useState } from 'react';
import { Download, Trash2, Upload, User } from 'lucide-react';

export interface OfflineProfile {
  handle: string;
  followingSet: string[];
  customQueueHandles: string[];
}

interface OfflineAccountPanelProps {
  profile: OfflineProfile;
  onUpdateProfile: (next: OfflineProfile) => void;
  stats: { likes: number; follows: number; skipped: number; queued: number };
  onExportLog: () => void;
  onClearAll: () => void;
}

/**
 * Parses common Instagram "Download Your Information" JSON formats as well as
 * simple arrays of strings/handles. Everything runs 100% locally in memory.
 */
function extractHandlesFromJson(raw: unknown): string[] {
  const found = new Set<string>();

  const push = (val: unknown) => {
    if (typeof val !== 'string') return;
    const cleaned = val
      .trim()
      .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
      .replace(/^@/, '')
      .split(/[/?#]/)[0]
      .trim()
      .toLowerCase();
    if (cleaned && /^[a-z0-9._]{1,30}$/.test(cleaned) && !['p', 'reel', 'explore', 'stories'].includes(cleaned)) {
      found.add(cleaned);
    }
  };

  const walk = (node: unknown) => {
    if (typeof node === 'string') {
      push(node);
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (node && typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      if (typeof obj.title === 'string' && obj.title) push(obj.title);
      if (typeof obj.username === 'string') push(obj.username);
      if (typeof obj.handle === 'string') push(obj.handle);
      if (Array.isArray(obj.string_list_data)) {
        for (const entry of obj.string_list_data) {
          if (entry && typeof entry === 'object') {
            const e = entry as Record<string, unknown>;
            if (typeof e.value === 'string') push(e.value);
            else if (typeof e.href === 'string') push(e.href);
          }
        }
      }
      if (Array.isArray(obj.relationships_following)) walk(obj.relationships_following);
      if (Array.isArray(obj.relationships_followers)) walk(obj.relationships_followers);
      if (Array.isArray(obj.handles)) walk(obj.handles);
    }
  };

  walk(raw);
  return Array.from(found).slice(0, 200);
}

export function OfflineAccountPanel({
  profile,
  onUpdateProfile,
  stats,
  onExportLog,
  onClearAll,
}: OfflineAccountPanelProps) {
  const [draftHandle, setDraftHandle] = useState(profile.handle);
  const [pasteInput, setPasteInput] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const queueFileRef = useRef<HTMLInputElement | null>(null);
  const followingFileRef = useRef<HTMLInputElement | null>(null);

  const saveHandle = () => {
    const cleaned = draftHandle.trim().replace(/^@/, '').toLowerCase();
    onUpdateProfile({ ...profile, handle: cleaned });
    setNotice(cleaned ? `Active offline profile set to @${cleaned}` : 'Cleared local profile handle');
    setTimeout(() => setNotice(null), 2600);
  };

  const handleImportQueueFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      let handles: string[] = [];
      if (file.name.toLowerCase().endsWith('.json')) {
        handles = extractHandlesFromJson(JSON.parse(text));
      } else {
        handles = text
          .split(/[\r\n,;]+/)
          .map((s) => s.trim().replace(/^@/, '').toLowerCase())
          .filter((s) => /^[a-z0-9._]{1,30}$/.test(s));
      }
      if (handles.length === 0) {
        setNotice('No valid handles found in that file.');
      } else {
        const merged = Array.from(new Set([...profile.customQueueHandles, ...handles])).slice(0, 100);
        onUpdateProfile({ ...profile, customQueueHandles: merged });
        setNotice(`Imported ${handles.length} handles into your offline queue.`);
      }
    } catch {
      setNotice('Could not read file — please use a valid JSON or plain-text list.');
    } finally {
      if (queueFileRef.current) queueFileRef.current.value = '';
    }
  };

  const handleImportFollowingFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const handles = extractHandlesFromJson(JSON.parse(await file.text()));
      if (handles.length === 0) {
        setNotice('No handles found in following JSON.');
      } else {
        const merged = Array.from(new Set([...profile.followingSet, ...handles]));
        onUpdateProfile({ ...profile, followingSet: merged });
        setNotice(`Loaded ${handles.length} already-followed accounts (auto-skip enabled).`);
      }
    } catch {
      setNotice('Could not parse JSON — use Instagram’s following.json export.');
    } finally {
      if (followingFileRef.current) followingFileRef.current.value = '';
    }
  };

  const handleAddPasted = () => {
    const parsed = pasteInput
      .split(/[\r\n,;\s]+/)
      .map((s) => s.trim().replace(/^@/, '').toLowerCase())
      .filter((s) => /^[a-z0-9._]{1,30}$/.test(s));
    if (parsed.length === 0) {
      setNotice('Enter one or more @handles separated by commas or newlines.');
      return;
    }
    const merged = Array.from(new Set([...profile.customQueueHandles, ...parsed])).slice(0, 100);
    onUpdateProfile({ ...profile, customQueueHandles: merged });
    setPasteInput('');
    setNotice(`Added ${parsed.length} handle${parsed.length === 1 ? '' : 's'} to offline queue.`);
    setTimeout(() => setNotice(null), 2600);
  };

  return (
    <section className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-[#ECEEF2] pb-4">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-[#0F62FE] shrink-0" />
            <h2 className="text-[15px] font-semibold text-[#111827]">Offline Account Sandbox</h2>
          </div>
          <p className="text-xs text-[#4B5563] mt-1 leading-relaxed">
            Runs 100% locally in your browser using <code className="text-[#111827]">localStorage</code> — no login,
            password, or session cookie is ever asked for or sent anywhere. Because browsers block web apps from
            controlling <code className="text-[#111827]">instagram.com</code> directly, real likes and follows require
            loading the downloaded <strong>.zip</strong> at <code className="text-[#111827]">edge://extensions</code>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onExportLog}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Log
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] rounded-md hover:bg-[#FEF2F2] transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Reset Offline Data
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Local Handle + Stats */}
        <div className="lg:col-span-4 space-y-3">
          <div>
            <label htmlFor="offline-handle" className="block text-xs font-medium text-[#374151] mb-1">
              Your Instagram Handle (local label only)
            </label>
            <div className="flex gap-2">
              <input
                id="offline-handle"
                type="text"
                value={draftHandle}
                onChange={(e) => setDraftHandle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveHandle();
                }}
                placeholder="@yourhandle"
                className="flex-1 min-w-0 h-9 px-3 text-sm font-mono bg-white border border-[#D0D5DD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25 focus:border-[#0F62FE]"
              />
              <button
                type="button"
                onClick={saveHandle}
                className="px-3 h-9 text-xs font-medium text-white bg-[#0F62FE] rounded-md hover:bg-[#0353E9] transition-colors whitespace-nowrap"
              >
                Save
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4B5563] font-mono tabular-nums pt-1">
            <span>{stats.queued} queued</span>
            <span aria-hidden="true">·</span>
            <span>{profile.followingSet.length} auto-skip</span>
            <span aria-hidden="true">·</span>
            <span>{stats.likes} liked</span>
            <span aria-hidden="true">·</span>
            <span>{stats.follows} followed</span>
          </div>
        </div>

        {/* Paste handles */}
        <div className="lg:col-span-5 space-y-1.5">
          <label htmlFor="paste-handles" className="block text-xs font-medium text-[#374151]">
            Add Handles to Offline Discovery Queue
          </label>
          <div className="flex gap-2">
            <input
              id="paste-handles"
              type="text"
              value={pasteInput}
              onChange={(e) => setPasteInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddPasted();
              }}
              placeholder="@creator_one, @creator_two"
              className="flex-1 min-w-0 h-9 px-3 text-sm font-mono bg-white border border-[#D0D5DD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25 focus:border-[#0F62FE]"
            />
            <button
              type="button"
              onClick={handleAddPasted}
              className="px-3 h-9 text-xs font-medium text-[#111827] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
            >
              Add to Queue
            </button>
          </div>
        </div>

        {/* Import Instagram Export JSON */}
        <div className="lg:col-span-3 space-y-2">
          <div className="text-xs font-medium text-[#374151]">Import Local Export</div>
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => queueFileRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-medium text-[#374151] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Queue (.json/.txt)
            </button>
            <button
              type="button"
              onClick={() => followingFileRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-medium text-[#374151] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Import following.json
            </button>
          </div>
          <input
            ref={queueFileRef}
            type="file"
            accept=".json,.txt,.csv,application/json,text/plain"
            onChange={handleImportQueueFile}
            className="hidden"
          />
          <input
            ref={followingFileRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFollowingFile}
            className="hidden"
          />
        </div>
      </div>

      {notice && (
        <div className="text-xs text-[#0F62FE] pt-1 font-medium">{notice}</div>
      )}
    </section>
  );
}
