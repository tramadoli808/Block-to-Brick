import JSZip from 'jszip';
import { getSharedAudioContext } from './audio';
import {
  type RadioTrackMeta,
  clearAllRadioTracks,
  deleteRadioTrack,
  getRadioTrackBlob,
  isUsingMemoryFallback,
  listRadioTracks,
  reorderRadioTracks,
  saveRadioTrack,
  updateRadioTrackMeta,
} from './radioLibrary';
import {
  fetchOnlineTrackMetadata,
  hasAudioMagicBytes,
  inferAudioMimeType,
  isSupportedAudioFile,
  isZipFile,
  parseAudioFileMetadata,
  sniffContainerMime,
} from './radioMetadata';
import type { CityCrisisKind, RadioSettings, RadioStationId } from './types';

export type RadioDuckReason =
  | 'none'
  | 'blood_war'
  | 'blackout'
  | 'crackdown'
  | 'armageddon'
  | 'tsunami'
  | 'zombie'
  | 'quake'
  | 'solar_emp'
  | 'asteroid'
  | 'prison'
  | 'combat'
  | 'trial'
  | 'modal'
  | 'gameover';

export interface StationMeta {
  id: RadioStationId;
  label: string;
  shortLabel: string;
  accent: string;
  tagline: string;
}

export const RADIO_STATIONS: StationMeta[] = [
  { id: 'street', label: 'Street FM', shortLabel: 'STREET', accent: '#d6a754', tagline: 'Boom-bap, rap & corner heat' },
  { id: 'night', label: 'Night Soul', shortLabel: 'NIGHT', accent: '#6fa2d4', tagline: 'Soul, R&B & late-night cruise' },
  { id: 'county', label: 'County Static', shortLabel: 'COUNTY', accent: '#c86b6b', tagline: 'Cold drones & cell-block loops' },
  { id: 'custom', label: 'Custom Mix', shortLabel: 'CUSTOM', accent: '#4fb477', tagline: 'Your hand-picked uploads' },
];

export interface BuiltInBeat {
  id: string;
  station: Exclude<RadioStationId, 'custom'>;
  title: string;
  artist: string;
  bpm: number;
  rootMidi: number;
  scale: number[];
  kickSteps: number[];
  snareSteps: number[];
  hatSteps: number[];
  bassPattern: Array<number | null>;
  chordProg: number[][];
  crackle: number;
  style: 'boom_bap' | 'soul' | 'county';
}

export const BUILT_IN_BEATS: BuiltInBeat[] = [
  {
    id: 'bi_street_1',
    station: 'street',
    title: '90s Boom-Bap',
    artist: 'Block Radio',
    bpm: 88,
    rootMidi: 45, // A2
    scale: [0, 3, 5, 7, 10],
    kickSteps: [0, 3, 8, 10],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14, 15],
    bassPattern: [0, null, null, 0, null, null, 3, null, 0, null, 2, null, 1, null, null, null],
    chordProg: [
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [55, 59, 62, 65],
      [52, 55, 59, 62],
    ],
    crackle: 0.018,
    style: 'boom_bap',
  },
  {
    id: 'bi_street_2',
    station: 'street',
    title: 'Corner Bounce',
    artist: 'Block Radio',
    bpm: 94,
    rootMidi: 41, // F2
    scale: [0, 2, 3, 5, 7, 10],
    kickSteps: [0, 6, 8, 14],
    snareSteps: [4, 12],
    hatSteps: [0, 1, 2, 4, 6, 7, 8, 10, 12, 14],
    bassPattern: [0, null, 0, null, null, 2, 3, null, 0, null, null, 4, 3, null, 1, null],
    chordProg: [
      [53, 56, 60, 63],
      [51, 55, 58, 62],
      [48, 51, 55, 58],
      [50, 53, 57, 60],
    ],
    crackle: 0.012,
    style: 'boom_bap',
  },
  {
    id: 'bi_street_3',
    station: 'street',
    title: 'Brass Ave',
    artist: 'Block Radio',
    bpm: 82,
    rootMidi: 43, // G2
    scale: [0, 3, 5, 7, 10],
    kickSteps: [0, 5, 8, 11],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    bassPattern: [0, null, null, null, null, 2, null, null, 3, null, 2, null, 0, null, null, null],
    chordProg: [
      [55, 58, 62, 65],
      [58, 62, 65, 69],
      [53, 56, 60, 63],
      [50, 55, 58, 62],
    ],
    crackle: 0.022,
    style: 'boom_bap',
  },
  {
    id: 'bi_night_1',
    station: 'night',
    title: 'Midnight Soul',
    artist: 'After Hours',
    bpm: 76,
    rootMidi: 48, // C3
    scale: [0, 3, 5, 7, 10],
    kickSteps: [0, 7, 10],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    bassPattern: [0, null, null, null, 2, null, null, 3, 1, null, null, null, 4, null, 2, null],
    chordProg: [
      [60, 63, 67, 70],
      [56, 60, 63, 67],
      [58, 62, 65, 69],
      [55, 58, 62, 65],
    ],
    crackle: 0.016,
    style: 'soul',
  },
  {
    id: 'bi_night_2',
    station: 'night',
    title: 'Rainy Keys',
    artist: 'After Hours',
    bpm: 72,
    rootMidi: 46, // Bb2
    scale: [0, 2, 3, 7, 10],
    kickSteps: [0, 10],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14],
    bassPattern: [0, null, null, null, null, null, 3, null, 2, null, null, null, 1, null, null, null],
    chordProg: [
      [58, 62, 65, 69],
      [55, 58, 62, 65],
      [51, 55, 58, 62],
      [53, 57, 60, 63],
    ],
    crackle: 0.02,
    style: 'soul',
  },
  {
    id: 'bi_night_3',
    station: 'night',
    title: 'Velvet Docks',
    artist: 'After Hours',
    bpm: 68,
    rootMidi: 44, // Ab2
    scale: [0, 3, 5, 7, 10],
    kickSteps: [0, 8],
    snareSteps: [4, 12],
    hatSteps: [0, 4, 6, 8, 12, 14],
    bassPattern: [0, null, null, null, 1, null, null, null, 2, null, null, 0, null, null, null, null],
    chordProg: [
      [56, 60, 63, 67],
      [53, 56, 60, 63],
      [51, 55, 58, 62],
      [55, 58, 62, 65],
    ],
    crackle: 0.015,
    style: 'soul',
  },
  {
    id: 'bi_county_1',
    station: 'county',
    title: 'Concrete Hum',
    artist: 'County Pod',
    bpm: 56,
    rootMidi: 38, // D2
    scale: [0, 3, 6, 7, 10],
    kickSteps: [0, 8],
    snareSteps: [12],
    hatSteps: [4, 10],
    bassPattern: [0, null, null, null, null, null, null, null, 2, null, null, null, 1, null, null, null],
    chordProg: [
      [50, 53, 57],
      [48, 51, 55],
      [46, 49, 53],
      [45, 50, 52],
    ],
    crackle: 0.025,
    style: 'county',
  },
  {
    id: 'bi_county_2',
    station: 'county',
    title: 'Yard Loop',
    artist: 'County Pod',
    bpm: 64,
    rootMidi: 40, // E2
    scale: [0, 2, 3, 7, 9],
    kickSteps: [0, 6, 10],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14],
    bassPattern: [0, null, null, 0, null, null, 2, null, 0, null, null, null, 3, null, null, null],
    chordProg: [
      [52, 55, 59],
      [48, 52, 55],
      [50, 53, 57],
      [47, 50, 54],
    ],
    crackle: 0.02,
    style: 'county',
  },
  {
    id: 'bi_county_3',
    station: 'county',
    title: 'Lights Out',
    artist: 'County Pod',
    bpm: 48,
    rootMidi: 36, // C2
    scale: [0, 1, 5, 7, 8],
    kickSteps: [0],
    snareSteps: [],
    hatSteps: [8],
    bassPattern: [0, null, null, null, null, null, null, null, 3, null, null, null, null, null, null, null],
    chordProg: [
      [48, 51, 55],
      [44, 48, 51],
    ],
    crackle: 0.028,
    style: 'county',
  },
];

export type PlayableRadioItem =
  | { kind: 'upload'; meta: RadioTrackMeta }
  | { kind: 'builtin'; beat: BuiltInBeat };

export interface RadioUploadProgress {
  active: boolean;
  total: number;
  done: number;
  currentFile: string;
  summary: string | null;
}

export interface RadioSnapshot {
  isPlaying: boolean;
  activeStation: RadioStationId;
  activePlaylistFilter: string | null;
  activeTrackId: string | null;
  activeTrackTitle: string;
  activeTrackArtist: string;
  activeTrackPlaylist: string;
  activeTrackCover?: string;
  isBuiltIn: boolean;
  currentTime: number;
  duration: number;
  duckReason: RadioDuckReason;
  tracks: RadioTrackMeta[];
  playlists: string[];
  storageUsedBytes: number;
  memoryFallback: boolean;
  lastError: string | null;
  uploadProgress: RadioUploadProgress;
}

export interface ImportTracksOptions {
  targetStation: RadioStationId;
  autoSort: boolean;
  playlistNameOverride?: string;
  fetchOnlineMissing?: boolean;
}

export const DEFAULT_RADIO_SETTINGS: RadioSettings = {
  musicVolume: 0.45,
  musicMuted: false,
  activeStation: 'street',
  autoSwitchStation: true,
  includeBuiltInBeats: true,
  crossfadeSeconds: 1.8,
  shuffle: false,
  repeatMode: 'station',
  autoSortUploads: true,
  autoFetchOnlineMeta: false,
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface ActiveDeck {
  slot: 'a' | 'b';
  kind: 'upload' | 'builtin';
  trackId: string;
  gainNode: GainNode;
  audioEl?: HTMLAudioElement;
  mediaNode?: MediaElementAudioSourceNode;
  objectUrl?: string;
  schedulerTimer?: number;
  teardownTimer?: number;
  noiseSource?: AudioBufferSourceNode;
  noiseGain?: GainNode;
  nextNoteTime?: number;
  stepIndex?: number;
  beat?: BuiltInBeat;
  endFadeStarted?: boolean;
  destroyed?: boolean;
}

class RadioEngine {
  private listeners = new Set<(snap: RadioSnapshot) => void>();
  private settings: RadioSettings = { ...DEFAULT_RADIO_SETTINGS };
  private tracks: RadioTrackMeta[] = [];
  private loaded = false;
  private isPlaying = false;
  private playSeq = 0;
  private liveDecks = new Set<ActiveDeck>();
  private activePlaylistFilter: string | null = null;
  private activeItem: PlayableRadioItem | null = null;
  private activeDeck: ActiveDeck | null = null;
  private fadingDeck: ActiveDeck | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private duckGainNode: GainNode | null = null;
  private masterGainNode: GainNode | null = null;
  private crackleBuffer: AudioBuffer | null = null;
  private tickTimer: number | null = null;
  private duckReason: RadioDuckReason = 'none';
  private prePrisonStation: RadioStationId | null = null;
  private lastAppliedStation: RadioStationId | null = null;
  private lastError: string | null = null;
  private currentTime = 0;
  private duration = 0;
  private uploadProgress: RadioUploadProgress = {
    active: false,
    total: 0,
    done: 0,
    currentFile: '',
    summary: null,
  };

  subscribe(fn: (snap: RadioSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    if (!this.loaded && typeof window !== 'undefined') {
      void this.ensureLibraryLoaded();
    }
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  getSnapshot(): RadioSnapshot {
    const playlists = Array.from(
      new Set(
        this.tracks
          .map((t) => t.playlistName?.trim())
          .filter((x): x is string => Boolean(x))
      )
    ).sort((a, b) => a.localeCompare(b));
    const storageUsedBytes = this.tracks.reduce((sum, t) => sum + (t.sizeBytes || 0), 0);
    let title = 'Radio Ready';
    let artist = '';
    let playlist = '';
    let cover: string | undefined;
    let trackId: string | null = null;
    let isBuiltIn = false;

    if (this.activeItem) {
      if (this.activeItem.kind === 'upload') {
        title = this.activeItem.meta.title;
        artist = this.activeItem.meta.artist;
        playlist = this.activeItem.meta.playlistName;
        cover = this.activeItem.meta.coverDataUrl;
        trackId = this.activeItem.meta.id;
      } else {
        title = this.activeItem.beat.title;
        artist = this.activeItem.beat.artist;
        trackId = this.activeItem.beat.id;
        isBuiltIn = true;
      }
    }

    return {
      isPlaying: this.isPlaying,
      activeStation: this.settings.activeStation,
      activePlaylistFilter: this.activePlaylistFilter,
      activeTrackId: trackId,
      activeTrackTitle: title,
      activeTrackArtist: artist,
      activeTrackPlaylist: playlist,
      activeTrackCover: cover,
      isBuiltIn,
      currentTime: this.currentTime,
      duration: this.duration,
      duckReason: this.duckReason,
      tracks: [...this.tracks],
      playlists,
      storageUsedBytes,
      memoryFallback: isUsingMemoryFallback(),
      lastError: this.lastError,
      uploadProgress: { ...this.uploadProgress },
    };
  }

  async ensureLibraryLoaded(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    this.tracks = await listRadioTracks();
    this.emit();
  }

  applySettings(next?: RadioSettings): void {
    const merged: RadioSettings = { ...DEFAULT_RADIO_SETTINGS, ...(next ?? {}) };
    const isInitial = this.lastAppliedStation === null;
    const externalStationChanged =
      !isInitial &&
      merged.activeStation !== this.lastAppliedStation &&
      merged.activeStation !== this.settings.activeStation;
    this.lastAppliedStation = merged.activeStation;
    this.settings =
      isInitial || externalStationChanged
        ? merged
        : { ...merged, activeStation: this.settings.activeStation };
    this.applyBusTargets();
    if (externalStationChanged && this.isPlaying) {
      void this.playStationQueue(this.settings.activeStation, { resetFilter: false });
    } else {
      this.emit();
    }
  }

  setMoodState(params: {
    dead: boolean;
    inPrison: boolean;
    hasCombat: boolean;
    hasTrial: boolean;
    hasModal: boolean;
    inBloodWar: boolean;
    crisisKind?: CityCrisisKind | null;
    onAutoStationChange?: (station: RadioStationId) => void;
  }): void {
    let reason: RadioDuckReason = 'none';
    if (params.dead) reason = 'gameover';
    else if (params.hasCombat) reason = 'combat';
    else if (params.hasTrial) reason = 'trial';
    else if (params.inPrison) reason = 'prison';
    else if (params.hasModal) reason = 'modal';
    else if (params.crisisKind === 'asteroid') reason = 'asteroid';
    else if (params.crisisKind === 'solar_emp') reason = 'solar_emp';
    else if (params.crisisKind === 'zombie') reason = 'zombie';
    else if (params.crisisKind === 'tsunami') reason = 'tsunami';
    else if (params.crisisKind === 'quake') reason = 'quake';
    else if (params.crisisKind === 'armageddon') reason = 'armageddon';
    else if (params.crisisKind === 'blackout') reason = 'blackout';
    else if (params.crisisKind === 'crackdown') reason = 'crackdown';
    else if (params.inBloodWar || params.crisisKind === 'riot') reason = 'blood_war';

    const reasonChanged = reason !== this.duckReason;
    this.duckReason = reason;

    if (params.dead && this.isPlaying) {
      this.applyBusTargets(2.4);
      this.emit();
      return;
    }

    // Optional auto-switch into/out of County station
    if (this.settings.autoSwitchStation && !params.dead) {
      if (params.inPrison && this.settings.activeStation !== 'county') {
        this.prePrisonStation = this.settings.activeStation;
        this.settings = { ...this.settings, activeStation: 'county' };
        params.onAutoStationChange?.('county');
        if (this.isPlaying) {
          void this.playStationQueue('county', { resetFilter: true });
        }
      } else if (!params.inPrison && this.prePrisonStation) {
        const back = this.prePrisonStation;
        this.prePrisonStation = null;
        if (this.settings.activeStation === 'county') {
          this.settings = { ...this.settings, activeStation: back };
          params.onAutoStationChange?.(back);
          if (this.isPlaying) {
            void this.playStationQueue(back, { resetFilter: false });
          }
        }
      }
    }

    if (reasonChanged) {
      this.applyBusTargets();
      this.emit();
    }
  }

  private ensureAudioGraph(): AudioContext | null {
    const ctx = getSharedAudioContext();
    if (!ctx) return null;
    if (!this.filterNode || !this.duckGainNode || !this.masterGainNode) {
      this.filterNode = ctx.createBiquadFilter();
      this.filterNode.type = 'lowpass';
      this.filterNode.frequency.value = 18000;
      this.filterNode.Q.value = 0.7;

      this.duckGainNode = ctx.createGain();
      this.duckGainNode.gain.value = 1;

      this.masterGainNode = ctx.createGain();
      this.masterGainNode.gain.value = this.settings.musicMuted ? 0.0001 : Math.max(0.0001, this.settings.musicVolume);

      this.filterNode.connect(this.duckGainNode);
      this.duckGainNode.connect(this.masterGainNode);
      this.masterGainNode.connect(ctx.destination);
    }
    if (!this.crackleBuffer) {
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const pop = Math.random() < 0.0005 ? (Math.random() * 2 - 1) * 0.55 : 0;
        data[i] = (Math.random() * 2 - 1) * 0.04 + pop;
      }
      this.crackleBuffer = buf;
    }
    return ctx;
  }

  private applyBusTargets(overrideFadeSec?: number): void {
    const ctx = getSharedAudioContext();
    if (!ctx || !this.masterGainNode || !this.duckGainNode || !this.filterNode) return;
    const now = ctx.currentTime;
    const targetVol = this.settings.musicMuted ? 0.0001 : Math.max(0.0001, this.settings.musicVolume);
    this.masterGainNode.gain.setTargetAtTime(targetVol, now, 0.08);

    let duck = 1;
    let freq = 18500;
    let tc = overrideFadeSec ? Math.max(0.15, overrideFadeSec / 3) : 0.25;

    switch (this.duckReason) {
      case 'gameover':
        duck = 0.0001;
        freq = 900;
        tc = 0.85;
        break;
      case 'combat':
      case 'trial':
        duck = 0.5;
        freq = 3200;
        tc = 0.16;
        break;
      case 'prison': {
        const playingCustom = this.activeItem?.kind === 'upload';
        duck = 0.62;
        freq = playingCustom ? 1700 : 5200;
        tc = 0.3;
        break;
      }
      case 'modal':
        duck = 0.68;
        freq = 6800;
        tc = 0.22;
        break;
      case 'asteroid':
        duck = 0.78;
        freq = 5400;
        tc = 0.2;
        break;
      case 'solar_emp':
        duck = 0.42;
        freq = 1600;
        tc = 0.22;
        break;
      case 'zombie':
        duck = 0.76;
        freq = 3600;
        tc = 0.3;
        break;
      case 'tsunami':
        duck = 0.78;
        freq = 2900;
        tc = 0.32;
        break;
      case 'quake':
        duck = 0.8;
        freq = 3800;
        tc = 0.22;
        break;
      case 'armageddon':
        duck = 0.84;
        freq = 7200;
        tc = 0.22;
        break;
      case 'blackout':
        duck = 0.72;
        freq = 2400;
        tc = 0.35;
        break;
      case 'crackdown':
        duck = 0.82;
        freq = 4400;
        tc = 0.26;
        break;
      case 'blood_war':
        duck = 0.88;
        freq = 9500;
        tc = 0.3;
        break;
      default:
        duck = 1;
        freq = 18500;
        tc = 0.35;
        break;
    }

    this.duckGainNode.gain.setTargetAtTime(duck, now, tc);
    this.filterNode.frequency.setTargetAtTime(freq, now, tc);
  }

  getQueueForStation(station: RadioStationId, playlistFilter: string | null = this.activePlaylistFilter): PlayableRadioItem[] {
    let uploads = this.tracks.filter((t) => t.station === station);
    if (playlistFilter) {
      uploads = this.tracks.filter((t) => t.playlistName === playlistFilter);
    }
    const items: PlayableRadioItem[] = uploads.map((meta) => ({ kind: 'upload', meta }));

    const allowBuiltIn =
      !playlistFilter &&
      (station === 'custom'
        ? items.length === 0 && this.settings.includeBuiltInBeats
        : this.settings.includeBuiltInBeats || items.length === 0);

    if (allowBuiltIn) {
      const targetMood: Exclude<RadioStationId, 'custom'> = station === 'custom' ? 'street' : station;
      const beats = BUILT_IN_BEATS.filter((b) => b.station === targetMood);
      beats.forEach((beat) => items.push({ kind: 'builtin', beat }));
    }
    return items;
  }

  private getItemId(item: PlayableRadioItem): string {
    return item.kind === 'upload' ? item.meta.id : item.beat.id;
  }

  async togglePlay(): Promise<void> {
    if (this.isPlaying) {
      this.pause();
      return;
    }
    const toggleSeq = ++this.playSeq;
    await this.ensureLibraryLoaded();
    if (toggleSeq !== this.playSeq) return;
    if (this.activeItem) {
      await this.playItem(this.activeItem);
    } else {
      await this.playStationQueue(this.settings.activeStation);
    }
  }

  pause(): void {
    this.playSeq += 1;
    this.isPlaying = false;
    this.stopTick();
    // Immediately detach event handlers and fade out EVERY live deck (never leave an orphan)
    const decks = Array.from(this.liveDecks);
    this.activeDeck = null;
    this.fadingDeck = null;
    for (const d of decks) {
      this.teardownDeck(d, 0.16);
    }
    this.emit();
  }

  setPlaylistFilter(playlistName: string | null): void {
    this.activePlaylistFilter = playlistName;
    if (this.isPlaying) {
      void this.playStationQueue(this.settings.activeStation, { resetFilter: false });
    } else {
      this.emit();
    }
  }

  async playStationQueue(station: RadioStationId, opts?: { resetFilter?: boolean }): Promise<void> {
    // Update station synchronously BEFORE any await so concurrent applySettings calls never double-fire
    const reqSeq = ++this.playSeq;
    if (opts?.resetFilter) this.activePlaylistFilter = null;
    this.settings = { ...this.settings, activeStation: station };
    await this.ensureLibraryLoaded();
    if (reqSeq !== this.playSeq) return;
    const queue = this.getQueueForStation(station, this.activePlaylistFilter);
    if (queue.length === 0) {
      this.pause();
      return;
    }
    const startItem = this.settings.shuffle
      ? queue[Math.floor(Math.random() * queue.length)]
      : queue[0];
    await this.playItem(startItem);
  }

  async playTrackById(trackId: string): Promise<void> {
    const reqSeq = ++this.playSeq;
    await this.ensureLibraryLoaded();
    if (reqSeq !== this.playSeq) return;
    const meta = this.tracks.find((t) => t.id === trackId);
    if (meta) {
      this.settings = { ...this.settings, activeStation: meta.station };
      await this.playItem({ kind: 'upload', meta });
      return;
    }
    const beat = BUILT_IN_BEATS.find((b) => b.id === trackId);
    if (beat) {
      this.settings = { ...this.settings, activeStation: beat.station };
      await this.playItem({ kind: 'builtin', beat });
    }
  }

  async nextTrack(autoAdvance = false): Promise<void> {
    const reqSeq = ++this.playSeq;
    await this.ensureLibraryLoaded();
    if (reqSeq !== this.playSeq) return;
    const queue = this.getQueueForStation(this.settings.activeStation, this.activePlaylistFilter);
    if (queue.length === 0) return;

    if (autoAdvance && this.settings.repeatMode === 'one' && this.activeItem) {
      await this.playItem(this.activeItem);
      return;
    }

    const curId = this.activeItem ? this.getItemId(this.activeItem) : null;
    if (this.settings.shuffle && queue.length > 1) {
      const others = queue.filter((item) => this.getItemId(item) !== curId);
      const next = others[Math.floor(Math.random() * others.length)];
      await this.playItem(next);
      return;
    }

    const idx = curId ? queue.findIndex((item) => this.getItemId(item) === curId) : -1;
    const nextIdx = (idx + 1) % queue.length;
    await this.playItem(queue[nextIdx]);
  }

  async prevTrack(): Promise<void> {
    const reqSeq = ++this.playSeq;
    await this.ensureLibraryLoaded();
    if (reqSeq !== this.playSeq) return;
    if (this.activeDeck?.kind === 'upload' && this.activeDeck.audioEl && this.activeDeck.audioEl.currentTime > 4) {
      this.activeDeck.audioEl.currentTime = 0;
      this.currentTime = 0;
      this.emit();
      return;
    }
    const queue = this.getQueueForStation(this.settings.activeStation, this.activePlaylistFilter);
    if (queue.length === 0) return;
    const curId = this.activeItem ? this.getItemId(this.activeItem) : null;
    const idx = curId ? queue.findIndex((item) => this.getItemId(item) === curId) : 0;
    const prevIdx = (idx - 1 + queue.length) % queue.length;
    await this.playItem(queue[prevIdx]);
  }

  seekTo(seconds: number): void {
    if (!this.activeDeck || this.activeDeck.kind !== 'upload' || !this.activeDeck.audioEl) return;
    const el = this.activeDeck.audioEl;
    if (!Number.isFinite(el.duration) || el.duration <= 0) return;
    el.currentTime = Math.max(0, Math.min(el.duration - 0.1, seconds));
    this.currentTime = el.currentTime;
    this.emit();
  }

  private async playItem(item: PlayableRadioItem): Promise<void> {
    const reqSeq = ++this.playSeq;
    const ctx = this.ensureAudioGraph();
    if (!ctx || !this.filterNode) return;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
      if (reqSeq !== this.playSeq) return;
    }

    const fadeSec = Math.max(0.08, Math.min(5, this.settings.crossfadeSeconds || 1.8));
    this.lastError = null;

    let newDeck: ActiveDeck | null = null;
    const provisionalSlot: 'a' | 'b' = this.activeDeck?.slot === 'a' ? 'b' : 'a';

    if (item.kind === 'upload') {
      const blob = await getRadioTrackBlob(item.meta.id);
      if (reqSeq !== this.playSeq) return;
      if (!blob) {
        this.lastError = `Could not load "${item.meta.title}" from browser storage.`;
        this.emit();
        return;
      }
      const deckGain = ctx.createGain();
      deckGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      deckGain.connect(this.filterNode);

      const objectUrl = URL.createObjectURL(blob);
      const audioEl = new Audio();
      audioEl.src = objectUrl;
      audioEl.preload = 'auto';
      let mediaNode: MediaElementAudioSourceNode | undefined;
      try {
        mediaNode = ctx.createMediaElementSource(audioEl);
        mediaNode.connect(deckGain);
      } catch {
        deckGain.disconnect();
        URL.revokeObjectURL(objectUrl);
        if (reqSeq !== this.playSeq) return;
        this.lastError = `Unsupported audio stream for "${item.meta.title}".`;
        this.emit();
        return;
      }

      const uploadDeck: ActiveDeck = {
        slot: provisionalSlot,
        kind: 'upload',
        trackId: item.meta.id,
        gainNode: deckGain,
        audioEl,
        mediaNode,
        objectUrl,
        endFadeStarted: false,
        destroyed: false,
      };
      this.liveDecks.add(uploadDeck);
      newDeck = uploadDeck;

      audioEl.onended = () => {
        if (!uploadDeck.destroyed && this.activeDeck === uploadDeck && !uploadDeck.endFadeStarted) {
          uploadDeck.endFadeStarted = true;
          void this.nextTrack(true);
        }
      };

      audioEl.onerror = () => {
        if (!uploadDeck.destroyed && this.activeDeck === uploadDeck) {
          this.lastError = `Skipped unplayable file: "${item.meta.title}".`;
          this.emit();
          void this.nextTrack(true);
        }
      };

      try {
        await audioEl.play();
      } catch {
        this.hardStopDeck(uploadDeck);
        if (reqSeq !== this.playSeq) return;
        this.lastError = `Tap Play again to start "${item.meta.title}".`;
        this.isPlaying = false;
        this.emit();
        return;
      }

      // If another play/pause fired while audioEl.play() was pending, kill this deck immediately!
      if (reqSeq !== this.playSeq) {
        this.hardStopDeck(uploadDeck);
        return;
      }

      this.duration = Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : item.meta.durationSec;
      this.currentTime = 0;
    } else {
      const deckGain = ctx.createGain();
      deckGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      deckGain.connect(this.filterNode);

      const builtInDeck: ActiveDeck = {
        slot: provisionalSlot,
        kind: 'builtin',
        trackId: item.beat.id,
        gainNode: deckGain,
        beat: item.beat,
        nextNoteTime: ctx.currentTime + 0.05,
        stepIndex: 0,
        destroyed: false,
      };
      this.liveDecks.add(builtInDeck);
      newDeck = builtInDeck;
      this.startProceduralDeck(ctx, builtInDeck, item.beat);
      this.duration = 0;
      this.currentTime = 0;
    }

    // Re-snapshot outgoing right before commit so two concurrent calls can NEVER orphan a deck
    const outgoing = this.activeDeck && !this.activeDeck.destroyed ? this.activeDeck : null;
    for (const d of Array.from(this.liveDecks)) {
      if (d !== newDeck && d !== outgoing) {
        this.hardStopDeck(d);
      }
    }

    const now = ctx.currentTime;
    newDeck.gainNode.gain.cancelScheduledValues(now);
    newDeck.gainNode.gain.setValueAtTime(0.0001, now);
    newDeck.gainNode.gain.linearRampToValueAtTime(1, now + fadeSec);

    if (outgoing && outgoing !== newDeck) {
      this.fadingDeck = outgoing;
      this.teardownDeck(outgoing, fadeSec);
    } else {
      this.fadingDeck = null;
    }

    this.activeDeck = newDeck;
    this.activeItem = item;
    this.isPlaying = true;
    this.applyBusTargets();
    this.startTick();
    this.emit();
  }

  private startProceduralDeck(ctx: AudioContext, deck: ActiveDeck, beat: BuiltInBeat): void {
    // Subtle vinyl crackle bed
    if (this.crackleBuffer && beat.crackle > 0) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.crackleBuffer;
      noise.loop = true;
      const ng = ctx.createGain();
      ng.gain.value = beat.crackle;
      noise.connect(ng);
      ng.connect(deck.gainNode);
      noise.start();
      deck.noiseSource = noise;
      deck.noiseGain = ng;
    }

    const secPer16th = 60 / beat.bpm / 4;
    const lookAhead = 0.14;

    const schedule = () => {
      if (deck.destroyed || (this.activeDeck !== deck && this.fadingDeck !== deck)) return;
      if (!deck.nextNoteTime) deck.nextNoteTime = ctx.currentTime + 0.05;
      while (deck.nextNoteTime < ctx.currentTime + lookAhead) {
        const step = deck.stepIndex ?? 0;
        this.scheduleBeatStep(ctx, deck.gainNode, beat, step, deck.nextNoteTime, secPer16th);
        deck.nextNoteTime += secPer16th;
        deck.stepIndex = (step + 1) % 64;
      }
    };

    schedule();
    deck.schedulerTimer = window.setInterval(schedule, 35);
  }

  private scheduleBeatStep(
    ctx: AudioContext,
    dest: AudioNode,
    beat: BuiltInBeat,
    step: number,
    time: number,
    secPer16th: number
  ): void {
    const barStep = step % 16;
    const barIdx = Math.floor(step / 16) % beat.chordProg.length;

    // Kick
    if (beat.kickSteps.includes(barStep)) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const startFreq = beat.style === 'county' ? 92 : 128;
      osc.frequency.setValueAtTime(startFreq, time);
      osc.frequency.exponentialRampToValueAtTime(38, time + 0.13);
      g.gain.setValueAtTime(beat.style === 'county' ? 0.24 : 0.34, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
      osc.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + 0.24);
    }

    // Snare
    if (beat.snareSteps.includes(barStep) && this.crackleBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.crackleBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = beat.style === 'soul' ? 1600 : 1200;
      bp.Q.value = 1.1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(beat.style === 'county' ? 0.18 : 0.32, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
      src.connect(bp);
      bp.connect(g);
      g.connect(dest);
      src.start(time);
      src.stop(time + 0.16);
    }

    // Hi-hat
    if (beat.hatSteps.includes(barStep) && this.crackleBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.crackleBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6500;
      const g = ctx.createGain();
      const accent = barStep % 2 === 0 ? 0.08 : 0.045;
      g.gain.setValueAtTime(accent, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
      src.connect(hp);
      hp.connect(g);
      g.connect(dest);
      src.start(time);
      src.stop(time + 0.055);
    }

    // Bassline
    const bassDeg = beat.bassPattern[barStep];
    if (bassDeg !== null && bassDeg !== undefined) {
      const semi = beat.scale[bassDeg % beat.scale.length] ?? 0;
      const freq = midiToFreq(beat.rootMidi - 12 + semi);
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = beat.style === 'county' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      lp.type = 'lowpass';
      lp.frequency.value = beat.style === 'soul' ? 420 : 320;
      g.gain.setValueAtTime(beat.style === 'county' ? 0.11 : 0.19, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + secPer16th * 3.2);
      osc.connect(lp);
      lp.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + secPer16th * 3.5);
    }

    // Warm chord pad / Rhodes stab on downbeat
    if (barStep === 0 || (beat.style === 'soul' && barStep === 8)) {
      const chord = beat.chordProg[barIdx];
      const dur = beat.style === 'soul' ? secPer16th * 7.8 : secPer16th * 14.5;
      chord.forEach((midi, ci) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = beat.style === 'county' ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(midi), time);
        osc.detune.value = (ci - 1) * 4;
        lp.type = 'lowpass';
        lp.frequency.value = beat.style === 'soul' ? 1400 : beat.style === 'county' ? 680 : 1050;
        const peak = beat.style === 'soul' ? 0.05 : beat.style === 'county' ? 0.045 : 0.036;
        g.gain.setValueAtTime(0.0001, time);
        g.gain.linearRampToValueAtTime(peak, time + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
        osc.connect(lp);
        lp.connect(g);
        g.connect(dest);
        osc.start(time);
        osc.stop(time + dur + 0.05);
      });
    }
  }

  private hardStopDeck(deck: ActiveDeck): void {
    if (deck.destroyed) return;
    deck.destroyed = true;
    deck.endFadeStarted = true;
    if (deck.teardownTimer !== undefined) {
      window.clearTimeout(deck.teardownTimer);
      deck.teardownTimer = undefined;
    }
    if (deck.schedulerTimer !== undefined) {
      window.clearInterval(deck.schedulerTimer);
      deck.schedulerTimer = undefined;
    }
    if (deck.noiseSource) {
      try {
        deck.noiseSource.stop();
      } catch {
        // ignore
      }
      try {
        deck.noiseSource.disconnect();
      } catch {
        // ignore
      }
      deck.noiseSource = undefined;
    }
    if (deck.audioEl) {
      try {
        deck.audioEl.onended = null;
        deck.audioEl.onerror = null;
        deck.audioEl.pause();
        deck.audioEl.removeAttribute('src');
        deck.audioEl.load();
      } catch {
        // ignore
      }
      deck.audioEl = undefined;
    }
    if (deck.mediaNode) {
      try {
        deck.mediaNode.disconnect();
      } catch {
        // ignore
      }
      deck.mediaNode = undefined;
    }
    if (deck.objectUrl) {
      try {
        URL.revokeObjectURL(deck.objectUrl);
      } catch {
        // ignore
      }
      deck.objectUrl = undefined;
    }
    try {
      deck.gainNode.disconnect();
    } catch {
      // ignore
    }
    this.liveDecks.delete(deck);
    if (this.activeDeck === deck) this.activeDeck = null;
    if (this.fadingDeck === deck) this.fadingDeck = null;
  }

  private teardownDeck(deck: ActiveDeck, fadeSec: number): void {
    if (deck.destroyed) return;
    // Immediately detach event callbacks so a fading deck can never advance the queue
    deck.endFadeStarted = true;
    if (deck.audioEl) {
      deck.audioEl.onended = null;
      deck.audioEl.onerror = null;
    }
    if (deck.teardownTimer !== undefined) {
      window.clearTimeout(deck.teardownTimer);
      deck.teardownTimer = undefined;
    }

    const ctx = getSharedAudioContext();
    const safeFade = Math.max(0.05, fadeSec);
    if (ctx) {
      const now = ctx.currentTime;
      try {
        deck.gainNode.gain.cancelScheduledValues(now);
        deck.gainNode.gain.setValueAtTime(Math.max(0.0001, deck.gainNode.gain.value), now);
        deck.gainNode.gain.linearRampToValueAtTime(0.0001, now + safeFade);
      } catch {
        // ignore
      }
    }

    deck.teardownTimer = window.setTimeout(() => {
      this.hardStopDeck(deck);
    }, Math.round(safeFade * 1000) + 50);
  }

  private startTick(): void {
    if (this.tickTimer !== null || typeof window === 'undefined') return;
    this.tickTimer = window.setInterval(() => {
      if (!this.isPlaying || !this.activeDeck) return;
      if (this.activeDeck.kind === 'upload' && this.activeDeck.audioEl) {
        const el = this.activeDeck.audioEl;
        this.currentTime = el.currentTime || 0;
        if (Number.isFinite(el.duration) && el.duration > 0) {
          this.duration = el.duration;
          const fadeSec = Math.max(0.5, Math.min(5, this.settings.crossfadeSeconds || 1.8));
          const remaining = el.duration - el.currentTime;
          if (remaining > 0 && remaining <= fadeSec && !this.activeDeck.endFadeStarted) {
            this.activeDeck.endFadeStarted = true;
            void this.nextTrack(true);
            return;
          }
        }
      }
      this.emit();
    }, 500);
  }

  private stopTick(): void {
    if (this.tickTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  async importFiles(fileList: File[] | FileList, opts: ImportTracksOptions): Promise<void> {
    const rawFiles = Array.from(fileList);
    await this.ensureLibraryLoaded();
    const files: File[] = [];
    const skippedExts = new Set<string>();
    const junkNameRe = /(^|\/)(__MACOSX\/|\._|\.DS_Store$|desktop\.ini$|thumbs\.db$)/i;
    const ignoredAssetRe = /\.(jpg|jpeg|png|webp|gif|bmp|txt|nfo|json|csv|m3u|m3u8|pls|lrc|srt|pdf|md|ini|db|log)$/i;

    const recordSkippedExt = (name: string) => {
      if (junkNameRe.test(name) || ignoredAssetRe.test(name)) return;
      const dot = name.lastIndexOf('.');
      const ext = dot >= 0 && dot < name.length - 1 ? name.slice(dot).toLowerCase() : '(no ext)';
      skippedExts.add(ext);
    };

    const considerCandidate = async (candidate: File): Promise<boolean> => {
      const relPath = (candidate as File & { webkitRelativePath?: string }).webkitRelativePath || candidate.name;
      if (junkNameRe.test(relPath) || junkNameRe.test(candidate.name)) return false;
      if (isSupportedAudioFile(candidate)) {
        files.push(candidate);
        return true;
      }
      if (!ignoredAssetRe.test(candidate.name) && candidate.size >= 1024) {
        try {
          const head = await candidate.slice(0, 64).arrayBuffer();
          if (hasAudioMagicBytes(head)) {
            const mime = sniffContainerMime(head, 'audio/ogg; codecs=opus');
            const wrapped = new File([candidate], candidate.name, {
              type: mime,
              lastModified: candidate.lastModified,
            });
            if (relPath && relPath !== candidate.name) {
              Object.defineProperty(wrapped, 'webkitRelativePath', { value: relPath, configurable: true });
            }
            files.push(wrapped);
            return true;
          }
        } catch {
          // ignore unreadable entry
        }
      }
      recordSkippedExt(candidate.name);
      return false;
    };

    const hasZip = rawFiles.some(isZipFile);
    if (hasZip) {
      this.lastError = null;
      this.uploadProgress = {
        active: true,
        total: rawFiles.length,
        done: 0,
        currentFile: 'Unpacking ZIP archive...',
        summary: null,
      };
      this.emit();
    }

    for (const raw of rawFiles) {
      if (isZipFile(raw)) {
        try {
          const zip = await JSZip.loadAsync(raw);
          const entries = Object.values(zip.files).filter((entry) => !entry.dir && !junkNameRe.test(entry.name));
          let doneZip = 0;
          for (const entry of entries) {
            doneZip += 1;
            const cleanName = entry.name.split('/').pop() || entry.name;
            if (!isSupportedAudioFile({ name: cleanName }) && ignoredAssetRe.test(cleanName)) {
              continue;
            }
            this.uploadProgress = {
              active: true,
              total: entries.length,
              done: doneZip,
              currentFile: `Unpacking: ${cleanName}`,
              summary: null,
            };
            if (doneZip % 4 === 1 || doneZip === entries.length) this.emit();
            const blob = await entry.async('blob');
            const mime = inferAudioMimeType({ name: cleanName, type: blob.type });
            const extracted = new File([blob], cleanName, { type: mime });
            Object.defineProperty(extracted, 'webkitRelativePath', {
              value: entry.name.replace(/^\/+/, ''),
              configurable: true,
            });
            await considerCandidate(extracted);
          }
        } catch {
          this.lastError = `Could not unpack "${raw.name}". Make sure it is a valid .zip file (not .rar/.7z).`;
          this.uploadProgress = { active: false, total: 0, done: 0, currentFile: '', summary: null };
          this.emit();
          return;
        }
      } else {
        await considerCandidate(raw);
      }
    }

    if (files.length === 0) {
      const seenList = Array.from(skippedExts).slice(0, 5).join(', ');
      this.lastError = seenList
        ? `No supported audio files found (saw: ${seenList}). Supported: OPUS, OGG, MP3, M4A, FLAC, WAV, AAC, WebM, ZIP.`
        : 'No supported audio files found. Supported: OPUS, OGG, MP3, M4A, FLAC, WAV, AAC, WebM, ZIP.';
      this.uploadProgress = { active: false, total: 0, done: 0, currentFile: '', summary: null };
      this.emit();
      return;
    }

    this.lastError = null;
    this.uploadProgress = {
      active: true,
      total: files.length,
      done: 0,
      currentFile: files[0].name,
      summary: null,
    };
    this.emit();

    const counts: Record<RadioStationId, number> = { street: 0, night: 0, county: 0, custom: 0 };
    let maxOrder = this.tracks.reduce((m, t) => Math.max(m, t.sortOrder), 0);
    let warning: string | null = null;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      this.uploadProgress = {
        active: true,
        total: files.length,
        done: i,
        currentFile: file.name,
        summary: null,
      };
      this.emit();

      try {
        const parsed = await parseAudioFileMetadata(file, {
          playlistNameOverride: opts.playlistNameOverride,
          fallbackStation: opts.targetStation,
        });

        let title = parsed.title;
        let artist = parsed.artist;
        let album = parsed.album;
        let genre = parsed.genre;
        let coverDataUrl = parsed.coverDataUrl;
        let durationSec = parsed.durationSec;

        if (opts.fetchOnlineMissing && (!artist || !genre || !coverDataUrl)) {
          const online = await fetchOnlineTrackMetadata({ title, artist });
          if (online) {
            if (!artist && online.artist) artist = online.artist;
            if (!album && online.album) album = online.album;
            if (!genre && online.genre) genre = online.genre;
            if (!coverDataUrl && online.coverDataUrl) coverDataUrl = online.coverDataUrl;
            if (durationSec <= 0 && online.durationSec) durationSec = online.durationSec;
          }
        }

        const station: RadioStationId = opts.autoSort
          ? parsed.suggestedStation
          : opts.targetStation;

        maxOrder += 1;
        const id = `trk_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`;
        const headBuf = await file.slice(0, 128).arrayBuffer().catch(() => new ArrayBuffer(0));
        const fallbackMime = inferAudioMimeType(file);
        const resolvedMime = sniffContainerMime(headBuf, fallbackMime);
        const storedBlob =
          file.type && file.type.startsWith('audio/') && file.type !== 'audio/x-unknown'
            ? file
            : file.slice(0, file.size, resolvedMime);
        const stored = await saveRadioTrack({
          id,
          title,
          artist,
          album,
          genre,
          playlistName: parsed.playlistName,
          coverDataUrl,
          station,
          mimeType: resolvedMime,
          sizeBytes: file.size,
          durationSec,
          sortOrder: maxOrder,
          createdAt: Date.now() + i,
          blob: storedBlob,
        });
        if (stored.error) warning = stored.error;
        counts[station] += 1;
      } catch {
        warning = `Skipped "${file.name}" — could not read file.`;
      }
    }

    this.tracks = await listRadioTracks();
    const parts = (Object.entries(counts) as Array<[RadioStationId, number]>)
      .filter(([, n]) => n > 0)
      .map(([st, n]) => `${n} → ${st[0].toUpperCase()}${st.slice(1)}`);
    this.uploadProgress = {
      active: false,
      total: files.length,
      done: files.length,
      currentFile: '',
      summary: `Imported ${files.length} track${files.length === 1 ? '' : 's'}${parts.length ? ` (${parts.join(', ')})` : ''}.`,
    };
    if (warning) this.lastError = warning;
    this.emit();
  }

  async updateTrack(
    id: string,
    patch: Partial<Omit<RadioTrackMeta, 'id' | 'sizeBytes' | 'mimeType' | 'createdAt'>>
  ): Promise<void> {
    const updated = await updateRadioTrackMeta(id, patch);
    if (!updated) return;
    this.tracks = this.tracks.map((t) => (t.id === id ? updated : t));
    if (this.activeItem?.kind === 'upload' && this.activeItem.meta.id === id) {
      this.activeItem = { kind: 'upload', meta: updated };
    }
    this.emit();
  }

  async fetchInfoForTrack(id: string): Promise<boolean> {
    const meta = this.tracks.find((t) => t.id === id);
    if (!meta) return false;
    const online = await fetchOnlineTrackMetadata({ title: meta.title, artist: meta.artist });
    if (!online) {
      this.lastError = `No online match found for "${meta.title}".`;
      this.emit();
      return false;
    }
    await this.updateTrack(id, {
      title: online.title || meta.title,
      artist: online.artist || meta.artist,
      album: online.album || meta.album,
      genre: online.genre || meta.genre,
      coverDataUrl: online.coverDataUrl || meta.coverDataUrl,
      durationSec: meta.durationSec > 0 ? meta.durationSec : online.durationSec || 0,
    });
    this.lastError = null;
    return true;
  }

  async fetchMissingInfoBulk(): Promise<number> {
    const candidates = this.tracks.filter((t) => !t.artist || !t.genre || !t.coverDataUrl);
    let updated = 0;
    for (const c of candidates) {
      const ok = await this.fetchInfoForTrack(c.id);
      if (ok) updated += 1;
    }
    return updated;
  }

  async moveTrack(id: string, direction: -1 | 1): Promise<void> {
    const idx = this.tracks.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= this.tracks.length) return;
    const copy = [...this.tracks];
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    this.tracks = copy.map((t, i) => ({ ...t, sortOrder: i }));
    await reorderRadioTracks(this.tracks.map((t) => t.id));
    this.emit();
  }

  async removeTrack(id: string): Promise<void> {
    const wasPlayingThis = this.activeItem?.kind === 'upload' && this.activeItem.meta.id === id;
    await deleteRadioTrack(id);
    this.tracks = this.tracks.filter((t) => t.id !== id);
    if (wasPlayingThis) {
      this.activeItem = null;
      await this.playStationQueue(this.settings.activeStation);
    } else {
      this.emit();
    }
  }

  async clearUploads(): Promise<void> {
    await clearAllRadioTracks();
    this.tracks = [];
    this.activePlaylistFilter = null;
    if (this.activeItem?.kind === 'upload') {
      this.activeItem = null;
      if (this.isPlaying) {
        await this.playStationQueue(this.settings.activeStation);
      }
    }
    this.emit();
  }
}

export const radioEngine = new RadioEngine();
