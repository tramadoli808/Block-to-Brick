import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  RADIO_STATIONS,
  type RadioSnapshot,
  radioEngine,
} from '../game/radioEngine';
import { formatTrackDuration } from '../game/radioLibrary';
import type { RadioSettings, RadioStationId } from '../game/types';

interface RadioMiniBarProps {
  radioSettings: RadioSettings;
  sfxMuted: boolean;
  ambientEnabled?: boolean;
  ambientVolume?: number;
  onUpdateRadio: (patch: Partial<RadioSettings>) => void;
  onUpdateAmbient?: (patch: { ambientEnabled?: boolean; ambientVolume?: number }) => void;
  onToggleSfxMute: () => void;
  onOpenRadioSettings: () => void;
}

const DUCK_LABELS: Record<RadioSnapshot['duckReason'], string> = {
  none: '',
  blood_war: 'WAR TENSION',
  blackout: 'GRID STATIC',
  crackdown: 'PATROL LOWPASS',
  armageddon: 'ARMAGEDDON',
  tsunami: 'SURGE WARNING',
  zombie: 'QUARANTINE',
  quake: 'AFTERSHOCK',
  solar_emp: 'SIGNAL FRY',
  asteroid: 'SKYFIRE ALERT',
  prison: 'COUNTY MUFFLED',
  combat: 'DUCKED · ACTION',
  trial: 'DUCKED · COURT',
  modal: 'DUCKED · EVENT',
  gameover: 'FADING OUT',
};

const POS_STORAGE_KEY = 'b2b_radio_float_pos_v1';

export const RadioMiniBar: React.FC<RadioMiniBarProps> = ({
  radioSettings,
  sfxMuted,
  ambientEnabled = true,
  ambientVolume = 0.38,
  onUpdateRadio,
  onUpdateAmbient,
  onToggleSfxMute,
  onOpenRadioSettings,
}) => {
  const [snap, setSnap] = useState<RadioSnapshot>(() => radioEngine.getSnapshot());
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [floatPos, setFloatPos] = useState<{ x: number; y: number } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(POS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { x?: number; y?: number };
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return { x: parsed.x, y: parsed.y };
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });

  const barRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  }>({ active: false, moved: false, startClientX: 0, startClientY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    void radioEngine.ensureLibraryLoaded();
    return radioEngine.subscribe(setSnap);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      const mobile = window.innerWidth < 640;
      setIsMobile(mobile);
      if (mobile && floatPos) {
        const w = barRef.current?.offsetWidth ?? 116;
        const h = barRef.current?.offsetHeight ?? 34;
        setFloatPos({
          x: Math.max(8, Math.min(window.innerWidth - w - 8, floatPos.x)),
          y: Math.max(8, Math.min(window.innerHeight - h - 8, floatPos.y)),
        });
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [floatPos]);

  const stationMeta =
    RADIO_STATIONS.find((s) => s.id === snap.activeStation) ?? RADIO_STATIONS[0];

  const handleStationClick = (id: RadioStationId) => {
    void radioEngine.playStationQueue(id, { resetFilter: true });
    onUpdateRadio({ activeStation: id });
  };

  const progressPct =
    !snap.isBuiltIn && snap.duration > 0
      ? Math.min(100, Math.max(0, (snap.currentTime / snap.duration) * 100))
      : 0;

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isMobile || typeof window === 'undefined') return;
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = {
      active: true,
      moved: false,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: rect.left,
      origY: rect.top,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !isMobile || typeof window === 'undefined') return;
    const dx = e.clientX - dragRef.current.startClientX;
    const dy = e.clientY - dragRef.current.startClientY;
    if (!dragRef.current.moved && Math.hypot(dx, dy) > 6) {
      dragRef.current.moved = true;
    }
    if (!dragRef.current.moved) return;
    const w = barRef.current?.offsetWidth ?? 116;
    const h = barRef.current?.offsetHeight ?? 34;
    const nextX = Math.max(8, Math.min(window.innerWidth - w - 8, dragRef.current.origX + dx));
    const nextY = Math.max(8, Math.min(window.innerHeight - h - 8, dragRef.current.origY + dy));
    setFloatPos({ x: nextX, y: nextY });
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (wasMoved && floatPos && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(floatPos));
      } catch {
        // ignore storage errors
      }
    }
  };

  // Decide whether mobile drawer opens above or below the floating bar
  const openUpwards =
    isMobile &&
    (floatPos
      ? typeof window !== 'undefined' && floatPos.y > window.innerHeight * 0.48
      : true);

  const openLeftSide =
    isMobile &&
    floatPos !== null &&
    typeof window !== 'undefined' &&
    floatPos.x < window.innerWidth * 0.45;

  const mobileFloatStyle: React.CSSProperties | undefined =
    isMobile && floatPos
      ? { left: `${floatPos.x}px`, top: `${floatPos.y}px`, right: 'auto', bottom: 'auto' }
      : undefined;

  return (
    <div
      ref={barRef}
      style={mobileFloatStyle}
      className={
        isMobile
          ? 'fixed right-3 bottom-[calc(env(safe-area-inset-bottom,0px)+7.35rem)] z-40 flex items-center shrink-0 shadow-[0_6px_20px_rgba(0,0,0,0.7)]'
          : 'relative flex items-center shrink-0'
      }
    >
      <div className="flex h-8 items-center border border-[#262632] bg-[#0a0a0c]/95 backdrop-blur-sm">
        {isMobile && (
          <div
            onPointerDown={handleDragStart}
            onPointerMove={handleDragMove}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragEnd}
            role="presentation"
            title="Drag radio bar"
            className="flex h-full w-5 cursor-grab touch-none items-center justify-center border-r border-[#262632] text-[#6c6a76] active:cursor-grabbing active:text-[#d8d4c8]"
          >
            <GripVertical className="h-3 w-3" />
          </div>
        )}

        <button
          type="button"
          onClick={() => void radioEngine.togglePlay()}
          aria-label={snap.isPlaying ? 'Pause radio' : 'Play radio'}
          className="flex h-full w-7 items-center justify-center border-r border-[#262632] text-[#d8d4c8] hover:bg-[#16161c] hover:text-[#ecebe4]"
          title={snap.isPlaying ? 'Pause Radio' : 'Play Radio'}
        >
          {snap.isPlaying ? (
            <Pause className="h-3 w-3 text-[#d6a754]" />
          ) : (
            <Play className="h-3 w-3" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex h-full items-center gap-1.5 px-2 text-[10px] hover:bg-[#16161c]"
          aria-label="Open radio controls"
        >
          {snap.activeTrackCover ? (
            <img
              src={snap.activeTrackCover}
              alt=""
              className="h-4 w-4 shrink-0 object-cover border border-[#262632]"
            />
          ) : (
            <Radio className="h-3 w-3 shrink-0" style={{ color: stationMeta.accent }} />
          )}
          <span
            className="font-semibold tracking-wide"
            style={{ color: stationMeta.accent }}
          >
            {stationMeta.shortLabel}
          </span>
          {snap.isPlaying && (
            <span className="hidden sm:inline-flex items-end gap-[2px] h-2.5">
              <span className="w-[2px] h-2 animate-pulse" style={{ backgroundColor: stationMeta.accent }} />
              <span className="w-[2px] h-2.5 animate-pulse [animation-delay:150ms]" style={{ backgroundColor: stationMeta.accent }} />
              <span className="w-[2px] h-1.5 animate-pulse [animation-delay:300ms]" style={{ backgroundColor: stationMeta.accent }} />
            </span>
          )}
          {openUpwards ? (
            <ChevronUp className="h-3 w-3 text-[#6c6a76]" />
          ) : (
            <ChevronDown className="h-3 w-3 text-[#6c6a76]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => void radioEngine.nextTrack(false)}
          aria-label="Next track"
          className="hidden h-full w-6 items-center justify-center border-l border-[#262632] text-[#9896a3] hover:bg-[#16161c] hover:text-[#ecebe4] sm:flex"
          title="Next track"
        >
          <SkipForward className="h-3 w-3" />
        </button>
      </div>

      {open && (
        <div
          className={`absolute z-50 w-80 max-w-[92vw] border border-[#d8d4c8]/80 bg-[#111115] shadow-2xl ${
            openUpwards ? 'bottom-full mb-1.5' : 'top-full mt-1'
          } ${openLeftSide ? 'left-0' : 'right-0'}`}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#262632] px-3 py-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ecebe4]">
              <Radio className="h-3.5 w-3.5" style={{ color: stationMeta.accent }} />
              <span>{stationMeta.label}</span>
              {snap.duckReason !== 'none' && (
                <span className="border border-[#c8963e]/60 bg-[#211a10] px-1.5 py-0.5 text-[8px] font-semibold text-[#d6a754]">
                  {DUCK_LABELS[snap.duckReason]}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-[#9896a3] hover:text-[#ecebe4]"
              aria-label="Close radio drawer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Now Playing */}
          <div className="border-b border-[#262632] bg-[#0a0a0c] px-3 py-2.5 space-y-2">
            <div className="flex items-center gap-2.5">
              {snap.activeTrackCover ? (
                <img
                  src={snap.activeTrackCover}
                  alt=""
                  className="h-10 w-10 shrink-0 border border-[#262632] object-cover"
                />
              ) : (
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center border border-[#262632] bg-[#16161c]"
                >
                  <Radio className="h-4 w-4" style={{ color: stationMeta.accent }} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-[#ecebe4]">
                  {snap.activeTrackTitle}
                </div>
                <div className="truncate text-[10px] text-[#9896a3]">
                  {snap.activeTrackArtist || (snap.isBuiltIn ? 'Procedural Beat' : 'Local Upload')}
                  {snap.activeTrackPlaylist ? ` · ${snap.activeTrackPlaylist}` : ''}
                </div>
              </div>
            </div>

            {!snap.isBuiltIn && snap.duration > 0 ? (
              <div className="space-y-1">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, snap.duration)}
                  step={0.5}
                  value={Math.min(snap.duration, snap.currentTime)}
                  onChange={(e) => radioEngine.seekTo(Number(e.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none bg-[#262632] accent-[#d6a754]"
                  aria-label="Track progress"
                />
                <div className="flex justify-between text-[9px] tabular-nums text-[#6c6a76]">
                  <span>{formatTrackDuration(snap.currentTime)}</span>
                  <span>{progressPct.toFixed(0)}%</span>
                  <span>{formatTrackDuration(snap.duration)}</span>
                </div>
              </div>
            ) : (
              <div className="text-[9px] uppercase tracking-wide text-[#6c6a76]">
                {snap.isBuiltIn ? 'Live Procedural Loop · Continuous' : 'Press Play to tune in'}
              </div>
            )}

            {/* Transport Controls */}
            <div className="flex items-center justify-between pt-0.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onUpdateRadio({ shuffle: !radioSettings.shuffle })}
                  className={`flex h-7 w-7 items-center justify-center border ${
                    radioSettings.shuffle
                      ? 'border-[#d6a754] bg-[#211a10] text-[#d6a754]'
                      : 'border-[#262632] bg-[#111115] text-[#6c6a76] hover:text-[#d8d4c8]'
                  }`}
                  title="Shuffle"
                >
                  <Shuffle className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateRadio({
                      repeatMode: radioSettings.repeatMode === 'one' ? 'station' : 'one',
                    })
                  }
                  className={`flex h-7 w-7 items-center justify-center border ${
                    radioSettings.repeatMode === 'one'
                      ? 'border-[#d6a754] bg-[#211a10] text-[#d6a754]'
                      : 'border-[#262632] bg-[#111115] text-[#6c6a76] hover:text-[#d8d4c8]'
                  }`}
                  title={radioSettings.repeatMode === 'one' ? 'Repeat one' : 'Repeat station'}
                >
                  {radioSettings.repeatMode === 'one' ? (
                    <Repeat1 className="h-3 w-3" />
                  ) : (
                    <Repeat className="h-3 w-3" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void radioEngine.prevTrack()}
                  className="flex h-7 w-7 items-center justify-center border border-[#262632] bg-[#111115] text-[#d8d4c8] hover:border-[#d8d4c8]"
                  aria-label="Previous track"
                >
                  <SkipBack className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => void radioEngine.togglePlay()}
                  className="flex h-7 w-9 items-center justify-center border border-[#d6a754] bg-[#211a10] text-[#d6a754] hover:bg-[#2c2315]"
                  aria-label={snap.isPlaying ? 'Pause' : 'Play'}
                >
                  {snap.isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void radioEngine.nextTrack(false)}
                  className="flex h-7 w-7 items-center justify-center border border-[#262632] bg-[#111115] text-[#d8d4c8] hover:border-[#d8d4c8]"
                  aria-label="Next track"
                >
                  <SkipForward className="h-3 w-3" />
                </button>
              </div>

              <button
                type="button"
                onClick={onToggleSfxMute}
                className={`h-7 border px-2 text-[9px] font-semibold uppercase ${
                  sfxMuted
                    ? 'border-[#5a2828] bg-[#1f1313] text-[#e08282]'
                    : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:text-[#ecebe4]'
                }`}
                title="Toggle game sound effects"
              >
                SFX {sfxMuted ? 'OFF' : 'ON'}
              </button>
            </div>
          </div>

          {/* Station Selector */}
          <div className="grid grid-cols-4 gap-1 border-b border-[#262632] p-2">
            {RADIO_STATIONS.map((st) => {
              const active = snap.activeStation === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleStationClick(st.id)}
                  className={`border py-1.5 text-[9px] font-semibold tracking-wide transition-colors ${
                    active
                      ? 'bg-[#1a1a22] text-[#ecebe4]'
                      : 'border-[#262632] bg-[#0a0a0c] text-[#6c6a76] hover:text-[#d8d4c8]'
                  }`}
                  style={active ? { borderColor: st.accent, color: st.accent } : undefined}
                >
                  {st.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Playlist Filter (if playlists exist) */}
          {snap.playlists.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 border-b border-[#262632] px-2.5 py-2">
              <span className="mr-1 text-[9px] uppercase text-[#6c6a76]">List:</span>
              <button
                type="button"
                onClick={() => radioEngine.setPlaylistFilter(null)}
                className={`border px-1.5 py-0.5 text-[9px] ${
                  !snap.activePlaylistFilter
                    ? 'border-[#d6a754] bg-[#211a10] text-[#d6a754]'
                    : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                }`}
              >
                Station
              </button>
              {snap.playlists.map((pl) => (
                <button
                  key={pl}
                  type="button"
                  onClick={() => radioEngine.setPlaylistFilter(pl)}
                  className={`border px-1.5 py-0.5 text-[9px] truncate max-w-[110px] ${
                    snap.activePlaylistFilter === pl
                      ? 'border-[#4fb477] bg-[#132118] text-[#4fb477]'
                      : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
                  }`}
                >
                  {pl}
                </button>
              ))}
            </div>
          )}

          {/* Volume + Manage */}
          <div className="space-y-2 p-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onUpdateRadio({ musicMuted: !radioSettings.musicMuted })}
                className="text-[#9896a3] hover:text-[#ecebe4]"
                aria-label={radioSettings.musicMuted ? 'Unmute music' : 'Mute music'}
                title="Music Volume"
              >
                {radioSettings.musicMuted || radioSettings.musicVolume <= 0.01 ? (
                  <VolumeX className="h-3.5 w-3.5 text-[#e08282]" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[#d6a754]" />
                )}
              </button>
              <span className="w-7 text-[9px] font-semibold uppercase text-[#6c6a76]">Mus</span>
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
                className="h-1.5 flex-1 cursor-pointer appearance-none bg-[#262632] accent-[#d6a754]"
                aria-label="Music volume"
              />
              <span className="w-8 text-right text-[10px] tabular-nums text-[#9896a3]">
                {radioSettings.musicMuted ? '0%' : `${Math.round(radioSettings.musicVolume * 100)}%`}
              </span>
            </div>

            {onUpdateAmbient && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateAmbient({ ambientEnabled: !ambientEnabled })}
                  className="text-[#9896a3] hover:text-[#ecebe4]"
                  aria-label={ambientEnabled ? 'Mute city ambiance' : 'Unmute city ambiance'}
                  title="City Ambiance (water, courts, industrial, streets)"
                >
                  {!ambientEnabled || ambientVolume <= 0.01 ? (
                    <VolumeX className="h-3.5 w-3.5 text-[#e08282]" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-[#4fb477]" />
                  )}
                </button>
                <span className="w-7 text-[9px] font-semibold uppercase text-[#6c6a76]">City</span>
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
                  className="h-1.5 flex-1 cursor-pointer appearance-none bg-[#262632] accent-[#4fb477]"
                  aria-label="City ambiance volume"
                />
                <span className="w-8 text-right text-[10px] tabular-nums text-[#9896a3]">
                  {!ambientEnabled ? '0%' : `${Math.round(ambientVolume * 100)}%`}
                </span>
              </div>
            )}

            {snap.lastError && (
              <p className="border border-[#5a2828] bg-[#1f1313] px-2 py-1 text-[10px] text-[#f0a3a3]">
                {snap.lastError}
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenRadioSettings();
              }}
              className="flex h-8 w-full items-center justify-center gap-1.5 border border-[#262632] bg-[#0a0a0c] text-[10px] font-semibold text-[#ecebe4] hover:border-[#d6a754] hover:text-[#d6a754]"
            >
              <Settings className="h-3 w-3" />
              Manage Playlists &amp; Upload ({snap.tracks.length})
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
