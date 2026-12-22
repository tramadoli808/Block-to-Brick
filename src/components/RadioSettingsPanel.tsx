import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  FolderOpen,
  Music,
  Pencil,
  Play,
  Radio,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BUILT_IN_BEATS,
  RADIO_STATIONS,
  type RadioSnapshot,
  radioEngine,
} from '../game/radioEngine';
import {
  type RadioTrackMeta,
  formatBytes,
  formatTrackDuration,
} from '../game/radioLibrary';
import type { RadioSettings, RadioStationId } from '../game/types';

interface RadioSettingsPanelProps {
  snap: RadioSnapshot;
  radioSettings: RadioSettings;
  sfxMuted: boolean;
  ambientEnabled?: boolean;
  ambientVolume?: number;
  onUpdateRadio: (patch: Partial<RadioSettings>) => void;
  onUpdateAmbient?: (patch: { ambientEnabled?: boolean; ambientVolume?: number }) => void;
  onToggleSfxMute: () => void;
}

export const RadioSettingsPanel: React.FC<RadioSettingsPanelProps> = ({
  snap,
  radioSettings,
  sfxMuted,
  ambientEnabled = true,
  ambientVolume = 0.38,
  onUpdateRadio,
  onUpdateAmbient,
  onToggleSfxMute,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [uploadTarget, setUploadTarget] = useState<RadioStationId>('custom');
  const [playlistLabel, setPlaylistLabel] = useState('');
  const [stationFilter, setStationFilter] = useState<'all' | RadioStationId>('all');
  const [playlistFilter, setPlaylistFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    artist: string;
    album: string;
    genre: string;
    playlistName: string;
    station: RadioStationId;
  } | null>(null);
  const [fetchingId, setFetchingId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNote, setBulkNote] = useState<string | null>(null);

  const handleFilesSelected = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    await radioEngine.importFiles(files, {
      targetStation: uploadTarget,
      autoSort: radioSettings.autoSortUploads,
      playlistNameOverride: playlistLabel.trim() || undefined,
      fetchOnlineMissing: radioSettings.autoFetchOnlineMeta,
    });
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const fallbackFiles = Array.from(e.dataTransfer.files ?? []);
    const items = e.dataTransfer.items;
    if (items && items.length > 0 && typeof items[0].webkitGetAsEntry === 'function') {
      const entries: FileSystemEntry[] = [];
      for (let i = 0; i < items.length; i++) {
        const entry = items[i].webkitGetAsEntry();
        if (entry) entries.push(entry);
      }
      const collected: File[] = [];
      const readEntry = async (entry: FileSystemEntry, parentPath: string): Promise<void> => {
        if (entry.isFile) {
          const fileEntry = entry as FileSystemFileEntry;
          const file = await new Promise<File | null>((resolve) => {
            fileEntry.file(
              (f) => resolve(f),
              () => resolve(null)
            );
          });
          if (file) {
            const rel = parentPath ? `${parentPath}/${file.name}` : file.name;
            if (!file.webkitRelativePath && rel.includes('/')) {
              try {
                Object.defineProperty(file, 'webkitRelativePath', {
                  value: rel,
                  configurable: true,
                });
              } catch {
                // ignore if non-configurable
              }
            }
            collected.push(file);
          }
        } else if (entry.isDirectory) {
          const dirReader = (entry as FileSystemDirectoryEntry).createReader();
          const nextPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
          let batch: FileSystemEntry[] = [];
          do {
            batch = await new Promise<FileSystemEntry[]>((resolve) => {
              dirReader.readEntries(
                (children) => resolve(children),
                () => resolve([])
              );
            });
            for (const child of batch) {
              await readEntry(child, nextPath);
            }
          } while (batch.length > 0);
        }
      };

      for (const entry of entries) {
        await readEntry(entry, '');
      }
      if (collected.length > 0) {
        await handleFilesSelected(collected);
        return;
      }
    }
    if (fallbackFiles.length > 0) {
      void handleFilesSelected(fallbackFiles);
    }
  };

  const startEdit = (t: RadioTrackMeta) => {
    setEditingId(t.id);
    setEditDraft({
      title: t.title,
      artist: t.artist,
      album: t.album,
      genre: t.genre,
      playlistName: t.playlistName,
      station: t.station,
    });
  };

  const commitEdit = async () => {
    if (!editingId || !editDraft) return;
    await radioEngine.updateTrack(editingId, {
      title: editDraft.title.trim() || 'Untitled Track',
      artist: editDraft.artist.trim(),
      album: editDraft.album.trim(),
      genre: editDraft.genre.trim(),
      playlistName: editDraft.playlistName.trim(),
      station: editDraft.station,
    });
    setEditingId(null);
    setEditDraft(null);
  };

  const handleFetchSingle = async (id: string) => {
    setFetchingId(id);
    const ok = await radioEngine.fetchInfoForTrack(id);
    setBulkNote(ok ? 'Fetched metadata & artwork.' : 'No online match found for that track.');
    setFetchingId(null);
  };

  const handleFetchBulk = async () => {
    setBulkBusy(true);
    setBulkNote('Looking up missing tags & cover art...');
    const updated = await radioEngine.fetchMissingInfoBulk();
    setBulkNote(`Updated ${updated} track${updated === 1 ? '' : 's'} with online metadata.`);
    setBulkBusy(false);
  };

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return snap.tracks.filter((t) => {
      if (stationFilter !== 'all' && t.station !== stationFilter) return false;
      if (playlistFilter !== 'all' && t.playlistName !== playlistFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.artist} ${t.album} ${t.genre} ${t.playlistName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [snap.tracks, stationFilter, playlistFilter, searchQuery]);

  const missingInfoCount = snap.tracks.filter((t) => !t.artist || !t.genre || !t.coverDataUrl).length;

  return (
    <div className="space-y-4">
      {/* Live Playback & Mixing */}
      <section className="border border-[#262632] bg-[#0a0a0c] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#ecebe4]">
            <Radio className="h-3.5 w-3.5 text-[#d6a754]" /> Playback &amp; Dynamic Fading
          </h3>
          <span className="text-[10px] tabular-nums text-[#6c6a76]">
            {snap.tracks.length} uploaded · {formatBytes(snap.storageUsedBytes)} in{' '}
            {snap.memoryFallback ? 'Session Memory' : 'IndexedDB'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#d8d4c8]">
              <span className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateRadio({ musicMuted: !radioSettings.musicMuted })}
                  className="text-[#9896a3] hover:text-[#ecebe4]"
                >
                  {radioSettings.musicMuted ? (
                    <VolumeX className="h-3.5 w-3.5 text-[#e08282]" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-[#d6a754]" />
                  )}
                </button>
                Music Volume
              </span>
              <span className="tabular-nums text-[#9896a3]">
                {radioSettings.musicMuted ? 'Muted' : `${Math.round(radioSettings.musicVolume * 100)}%`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={radioSettings.musicMuted ? 0 : Math.round(radioSettings.musicVolume * 100)}
              onChange={(e) =>
                onUpdateRadio({
                  musicVolume: Number(e.target.value) / 100,
                  musicMuted: Number(e.target.value) === 0,
                })
              }
              className="h-2 w-full cursor-pointer appearance-none bg-[#262632] accent-[#d6a754]"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#d8d4c8]">
              <span>Crossfade Duration</span>
              <span className="tabular-nums text-[#9896a3]">
                {radioSettings.crossfadeSeconds.toFixed(1)}s
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={50}
              value={Math.round(radioSettings.crossfadeSeconds * 10)}
              onChange={(e) => onUpdateRadio({ crossfadeSeconds: Number(e.target.value) / 10 })}
              className="h-2 w-full cursor-pointer appearance-none bg-[#262632] accent-[#6fa2d4]"
            />
          </div>

          {onUpdateAmbient && (
            <div className="space-y-1 sm:col-span-2 border-t border-[#262632] pt-2.5">
              <div className="flex items-center justify-between text-[11px] text-[#d8d4c8]">
                <span className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateAmbient({ ambientEnabled: !ambientEnabled })}
                    className="text-[#9896a3] hover:text-[#ecebe4]"
                  >
                    {!ambientEnabled || ambientVolume <= 0.01 ? (
                      <VolumeX className="h-3.5 w-3.5 text-[#e08282]" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-[#4fb477]" />
                    )}
                  </button>
                  City Soundscape (Docks, Courts, Industrial, Streets)
                </span>
                <span className="tabular-nums text-[#9896a3]">
                  {!ambientEnabled ? 'Muted' : `${Math.round(ambientVolume * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={!ambientEnabled ? 0 : Math.round(ambientVolume * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onUpdateAmbient({
                    ambientVolume: v / 100,
                    ambientEnabled: v > 0,
                  });
                }}
                className="h-2 w-full cursor-pointer appearance-none bg-[#262632] accent-[#4fb477]"
              />
              <p className="text-[10px] text-[#6c6a76]">
                Auto-ducks and trims low frequencies whenever radio beats are playing so ambiance never clashes with your music.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2 pt-1 text-[10px]">
          <label className="inline-flex cursor-pointer items-center gap-1.5 border border-[#262632] bg-[#111115] px-2.5 py-1.5 text-[#d8d4c8]">
            <input
              type="checkbox"
              checked={radioSettings.autoSwitchStation}
              onChange={(e) => onUpdateRadio({ autoSwitchStation: e.target.checked })}
            />
            Auto-switch to County in prison
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 border border-[#262632] bg-[#111115] px-2.5 py-1.5 text-[#d8d4c8]">
            <input
              type="checkbox"
              checked={radioSettings.includeBuiltInBeats}
              onChange={(e) => onUpdateRadio({ includeBuiltInBeats: e.target.checked })}
            />
            Mix in built-in beats
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 border border-[#262632] bg-[#111115] px-2.5 py-1.5 text-[#d8d4c8]">
            <input
              type="checkbox"
              checked={radioSettings.shuffle}
              onChange={(e) => onUpdateRadio({ shuffle: e.target.checked })}
            />
            Shuffle
          </label>
          <button
            type="button"
            onClick={onToggleSfxMute}
            className={`border px-2.5 py-1.5 font-semibold ${
              sfxMuted
                ? 'border-[#5a2828] bg-[#1f1313] text-[#e08282]'
                : 'border-[#262632] bg-[#111115] text-[#4fb477]'
            }`}
          >
            SFX: {sfxMuted ? 'Muted' : 'Active'}
          </button>
        </div>
      </section>

      {/* Dynamic Playlist / Folder Uploader */}
      <section className="border border-[#d6a754]/50 bg-[#12100d] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#d6a754]">
            <Upload className="h-3.5 w-3.5" /> Dynamic Playlist &amp; Folder Import
          </h3>
          <span className="text-[10px] text-[#9896a3]">
            Reads ID3 / MP4 / FLAC / OPUS / OGG tags &amp; album art locally
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-[10px] uppercase text-[#9896a3]">Playlist Tag (optional)</label>
            <input
              type="text"
              value={playlistLabel}
              onChange={(e) => setPlaylistLabel(e.target.value)}
              placeholder="e.g. Rap Playlist or Soul Classics (auto from folder)"
              className="h-8 w-full border border-[#262632] bg-[#0a0a0c] px-2.5 text-[11px] text-[#ecebe4] placeholder-[#595763]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] uppercase text-[#9896a3]">Fallback Station</label>
            <select
              value={uploadTarget}
              onChange={(e) => setUploadTarget(e.target.value as RadioStationId)}
              className="h-8 w-full border border-[#262632] bg-[#0a0a0c] px-2 text-[11px] text-[#ecebe4]"
            >
              {RADIO_STATIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} — {s.tagline}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 text-[10px] text-[#d8d4c8]">
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={radioSettings.autoSortUploads}
              onChange={(e) => onUpdateRadio({ autoSortUploads: e.target.checked })}
            />
            Auto-sort by genre / folder (Rap → Street, Soul → Night)
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={radioSettings.autoFetchOnlineMeta}
              onChange={(e) => onUpdateRadio({ autoFetchOnlineMeta: e.target.checked })}
            />
            Auto-fetch missing artist/cover art online
          </label>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center gap-2 border border-dashed p-4 text-center transition-colors ${
            dragActive
              ? 'border-[#d6a754] bg-[#211a10]'
              : 'border-[#383644] bg-[#0a0a0c]'
          }`}
        >
          <Music className="h-5 w-5 text-[#d6a754]" />
          <p className="text-[11px] text-[#d8d4c8]">
            Drag &amp; drop tracks, a whole playlist folder, or a <span className="text-[#ecebe4]">.zip</span> pack (MP3, M4A, OPUS, OGG, WAV, FLAC).
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 border border-[#d6a754] bg-[#211a10] px-3 text-[11px] font-semibold text-[#d6a754] hover:bg-[#2c2315]"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Tracks / .ZIP
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 border border-[#4a7ba7] bg-[#121c26] px-3 text-[11px] font-semibold text-[#6fa2d4] hover:bg-[#182633]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Upload Playlist Folder
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.wav,.ogg,.oga,.m4a,.m4b,.mp4,.aac,.flac,.webm,.weba,.mka,.opus,.zip"
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = '';
              if (picked.length > 0) void handleFilesSelected(picked);
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            webkitdirectory=""
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = '';
              if (picked.length > 0) void handleFilesSelected(picked);
            }}
          />
        </div>

        {snap.uploadProgress.active && (
          <div className="space-y-1 border border-[#262632] bg-[#0a0a0c] p-2.5">
            <div className="flex justify-between text-[10px] text-[#d8d4c8]">
              <span className="truncate pr-2">Reading: {snap.uploadProgress.currentFile}</span>
              <span className="tabular-nums text-[#d6a754]">
                {snap.uploadProgress.done}/{snap.uploadProgress.total}
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#262632]">
              <div
                className="h-full bg-[#d6a754] transition-all"
                style={{
                  width: `${Math.round(
                    (snap.uploadProgress.done / Math.max(1, snap.uploadProgress.total)) * 100
                  )}%`,
                }}
              />
            </div>
          </div>
        )}

        {snap.uploadProgress.summary && !snap.uploadProgress.active && (
          <div className="border border-[#2e8b57]/60 bg-[#132118] px-2.5 py-1.5 text-[11px] text-[#4fb477]">
            {snap.uploadProgress.summary}
          </div>
        )}

        {(snap.lastError || bulkNote) && (
          <div className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] px-2.5 py-1.5 text-[10px] text-[#d8d4c8]">
            <span>{snap.lastError ?? bulkNote}</span>
            <button type="button" onClick={() => setBulkNote(null)} className="text-[#6c6a76] hover:text-[#ecebe4]">
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </section>

      {/* Library & Playlist Manager */}
      <section className="border border-[#262632] bg-[#0a0a0c] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#ecebe4]">
            Uploaded Library ({snap.tracks.length})
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {missingInfoCount > 0 && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleFetchBulk()}
                className="inline-flex h-7 items-center gap-1 border border-[#4a7ba7] bg-[#121c26] px-2 text-[10px] text-[#6fa2d4] disabled:opacity-40"
              >
                <Sparkles className="h-3 w-3" />
                {bulkBusy ? 'Fetching...' : `Fetch Missing Info (${missingInfoCount})`}
              </button>
            )}
            {snap.tracks.length > 0 && (
              <button
                type="button"
                onClick={() => void radioEngine.clearUploads()}
                className="inline-flex h-7 items-center gap-1 border border-[#5a2828] bg-[#1f1313] px-2 text-[10px] text-[#e08282]"
              >
                <Trash2 className="h-3 w-3" />
                Clear All
              </button>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'street', 'night', 'county', 'custom'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStationFilter(st)}
              className={`border px-2 py-1 text-[10px] uppercase ${
                stationFilter === st
                  ? 'border-[#d6a754] bg-[#211a10] text-[#d6a754]'
                  : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:text-[#ecebe4]'
              }`}
            >
              {st}
            </button>
          ))}
          <div className="relative ml-auto min-w-[140px] flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-[#6c6a76]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, artist, genre..."
              className="h-7 w-full border border-[#262632] bg-[#111115] pl-6 pr-2 text-[10px] text-[#ecebe4] placeholder-[#595763]"
            />
          </div>
        </div>

        {snap.playlists.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[9px] uppercase text-[#6c6a76]">Playlists:</span>
            <button
              type="button"
              onClick={() => setPlaylistFilter('all')}
              className={`border px-2 py-0.5 text-[9px] ${
                playlistFilter === 'all'
                  ? 'border-[#4fb477] bg-[#132118] text-[#4fb477]'
                  : 'border-[#262632] bg-[#111115] text-[#9896a3]'
              }`}
            >
              All
            </button>
            {snap.playlists.map((pl) => (
              <button
                key={pl}
                type="button"
                onClick={() => setPlaylistFilter(pl)}
                className={`border px-2 py-0.5 text-[9px] ${
                  playlistFilter === pl
                    ? 'border-[#4fb477] bg-[#132118] text-[#4fb477]'
                    : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:text-[#ecebe4]'
                }`}
              >
                {pl}
              </button>
            ))}
          </div>
        )}

        {filteredTracks.length === 0 ? (
          <div className="border border-[#262632] bg-[#111115] p-4 text-center text-[11px] text-[#6c6a76]">
            {snap.tracks.length === 0
              ? 'No uploaded tracks yet. Drop your Rap or Soul playlists above — built-in procedural beats play anytime meanwhile.'
              : 'No tracks match that filter.'}
          </div>
        ) : (
          <div className="max-h-64 divide-y divide-[#262632] overflow-y-auto border border-[#262632] bg-[#111115]">
            {filteredTracks.map((t) => {
              const isCurrent = snap.activeTrackId === t.id && snap.isPlaying;
              const isEditing = editingId === t.id && editDraft;
              const stMeta = RADIO_STATIONS.find((s) => s.id === t.station);
              return (
                <div key={t.id} className="p-2 text-xs">
                  {isEditing ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <input
                          value={editDraft.title}
                          onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                          placeholder="Title"
                          className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[11px] text-[#ecebe4]"
                        />
                        <input
                          value={editDraft.artist}
                          onChange={(e) => setEditDraft({ ...editDraft, artist: e.target.value })}
                          placeholder="Artist"
                          className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[11px] text-[#ecebe4]"
                        />
                        <input
                          value={editDraft.genre}
                          onChange={(e) => setEditDraft({ ...editDraft, genre: e.target.value })}
                          placeholder="Genre (e.g. Rap, Soul)"
                          className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[11px] text-[#ecebe4]"
                        />
                        <input
                          value={editDraft.playlistName}
                          onChange={(e) => setEditDraft({ ...editDraft, playlistName: e.target.value })}
                          placeholder="Playlist label"
                          className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[11px] text-[#ecebe4]"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <select
                          value={editDraft.station}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, station: e.target.value as RadioStationId })
                          }
                          className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[11px] text-[#ecebe4]"
                        >
                          {RADIO_STATIONS.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void commitEdit()}
                            className="inline-flex h-7 items-center gap-1 border border-[#2e8b57] bg-[#132118] px-2 text-[10px] text-[#4fb477]"
                          >
                            <Check className="h-3 w-3" /> Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditDraft(null);
                            }}
                            className="h-7 border border-[#262632] bg-[#0a0a0c] px-2 text-[10px] text-[#9896a3]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void radioEngine.playTrackById(t.id)}
                        className="relative h-8 w-8 shrink-0 overflow-hidden border border-[#262632] bg-[#0a0a0c]"
                        title="Play track"
                      >
                        {t.coverDataUrl ? (
                          <img src={t.coverDataUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <Play className="mx-auto h-3 w-3 text-[#d8d4c8]" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className={`truncate text-[11px] font-semibold ${isCurrent ? 'text-[#d6a754]' : 'text-[#ecebe4]'}`}>
                          {t.title}
                        </div>
                        <div className="truncate text-[9px] text-[#9896a3]">
                          {t.artist || 'Unknown artist'}
                          {t.genre ? ` · ${t.genre}` : ''}
                          {t.playlistName ? ` · [${t.playlistName}]` : ''}
                          {` · ${formatTrackDuration(t.durationSec)}`}
                        </div>
                      </div>
                      <span
                        className="hidden shrink-0 border px-1.5 py-0.5 text-[8px] font-semibold uppercase sm:inline"
                        style={{
                          borderColor: stMeta?.accent ?? '#262632',
                          color: stMeta?.accent ?? '#9896a3',
                        }}
                      >
                        {stMeta?.shortLabel ?? t.station}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={fetchingId === t.id}
                          onClick={() => void handleFetchSingle(t.id)}
                          className="flex h-6 w-6 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#6fa2d4] hover:border-[#6fa2d4] disabled:opacity-40"
                          title="Fetch online metadata & cover art"
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(t)}
                          className="flex h-6 w-6 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#d8d4c8] hover:border-[#d6a754]"
                          title="Edit metadata"
                        >
                          <Pencil className="h-2.5 w-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void radioEngine.moveTrack(t.id, -1)}
                          className="flex h-6 w-6 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]"
                          title="Move up"
                        >
                          <ArrowUp className="h-2.5 w-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void radioEngine.moveTrack(t.id, 1)}
                          className="flex h-6 w-6 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]"
                          title="Move down"
                        >
                          <ArrowDown className="h-2.5 w-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void radioEngine.removeTrack(t.id)}
                          className="flex h-6 w-6 items-center justify-center border border-[#5a2828] bg-[#1f1313] text-[#e08282] hover:border-[#d96363]"
                          title="Delete track"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Built-in Procedural Beats Preview */}
      <section className="border border-[#262632] bg-[#0a0a0c] p-3.5 space-y-2">
        <h3 className="text-xs font-semibold text-[#ecebe4]">
          Built-In Procedural Beats ({BUILT_IN_BEATS.length})
        </h3>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          {BUILT_IN_BEATS.map((b) => {
            const stMeta = RADIO_STATIONS.find((s) => s.id === b.station);
            const active = snap.activeTrackId === b.id && snap.isPlaying;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => void radioEngine.playTrackById(b.id)}
                className={`flex items-center justify-between gap-2 border px-2.5 py-2 text-left text-[10px] ${
                  active
                    ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]'
                    : 'border-[#262632] bg-[#111115] text-[#d8d4c8] hover:border-[#9896a3]'
                }`}
              >
                <span className="truncate font-semibold">{b.title}</span>
                <span
                  className="shrink-0 text-[9px] tabular-nums uppercase"
                  style={{ color: stMeta?.accent ?? '#9896a3' }}
                >
                  {b.station} · {b.bpm}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
