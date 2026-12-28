/**
 * Procedural spatial ambient soundscape synthesizer (100% Web Audio synthesis).
 * Generates living city acoustics—harbor waves & foghorns, industrial steam & hum,
 * streetball blacktop dribbles & rim rattles, avenue traffic wash, night crickets,
 * and distant sirens—dynamically ducked & high-passed whenever Music/Radio plays
 * so city ambiance enriches the world without clashing with tracks.
 */

import { getSharedAudioContext } from './audio';
import { radioEngine } from './radioEngine';
import type { CityCrisisKind } from './types';

export interface AmbientSceneSnapshot {
  waterWeight: number;      // 0..1 proximity to water tiles
  dockWeight: number;       // 0..1 proximity to piers/docks
  industrialWeight: number; // 0..1 proximity to warehouses/factories/containers
  courtWeight: number;      // 0..1 proximity to streetball courts
  roadWeight: number;       // 0..1 proximity to active roads/arterials
  parkWeight: number;       // 0..1 proximity to parks/hills/suburbs
  zoom: number;             // 0.3..2.0
  timeOfDay: 'day' | 'dusk' | 'night';
  crisisKind: CityCrisisKind | null;
  policeSweepActive: boolean;
  inPrison: boolean;
  dead: boolean;
  isMapVisible: boolean;
}

const DEFAULT_SCENE: AmbientSceneSnapshot = {
  waterWeight: 0,
  dockWeight: 0,
  industrialWeight: 0,
  courtWeight: 0,
  roadWeight: 0.35,
  parkWeight: 0.15,
  zoom: 1,
  timeOfDay: 'day',
  crisisKind: null,
  policeSweepActive: false,
  inPrison: false,
  dead: false,
  isMapVisible: true,
};

class AmbientAudioEngine {
  private initialized = false;
  private radioSubscribed = false;
  private radioPlaying = false;

  private ambientEnabled = true;
  private ambientVolume = 0.36;
  private sfxMuted = false;

  private scene: AmbientSceneSnapshot = { ...DEFAULT_SCENE };

  // Master & anti-clash mix bus
  private duckFilter: BiquadFilterNode | null = null;
  private radioDuckGain: GainNode | null = null;
  private masterGain: GainNode | null = null;

  // Continuous bed gain nodes
  private waterGain: GainNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;
  private cityWashGain: GainNode | null = null;
  private cityWashFilter: BiquadFilterNode | null = null;
  private indHumGain: GainNode | null = null;
  private prisonHvacGain: GainNode | null = null;
  private cricketGain: GainNode | null = null;

  // Reusable noise buffers
  private pinkNoiseBuf: AudioBuffer | null = null;
  private whiteNoiseBuf: AudioBuffer | null = null;

  // Event scheduler
  private schedulerTimer: number | null = null;
  private nextFoghornAt = 0;
  private nextSteamAt = 0;
  private nextDribbleAt = 0;
  private nextSirenAt = 0;

  private ensureRadioSubscription(): void {
    if (this.radioSubscribed || typeof window === 'undefined') return;
    this.radioSubscribed = true;
    radioEngine.subscribe((snap) => {
      const wasPlaying = this.radioPlaying;
      this.radioPlaying = snap.isPlaying;
      if (wasPlaying !== this.radioPlaying) {
        this.applyMixTargets();
      }
    });
  }

  applySettings(params: {
    ambientEnabled?: boolean;
    ambientVolume?: number;
    sfxMuted?: boolean;
  }): void {
    this.ensureRadioSubscription();
    if (typeof params.ambientEnabled === 'boolean') {
      this.ambientEnabled = params.ambientEnabled;
    }
    if (typeof params.ambientVolume === 'number' && Number.isFinite(params.ambientVolume)) {
      this.ambientVolume = Math.max(0, Math.min(1, params.ambientVolume));
    }
    if (typeof params.sfxMuted === 'boolean') {
      this.sfxMuted = params.sfxMuted;
    }
    this.applyMixTargets();
  }

  updateScene(next: Partial<AmbientSceneSnapshot>): void {
    this.ensureRadioSubscription();
    this.scene = { ...this.scene, ...next };
    if (!this.initialized && this.shouldRun()) {
      this.tryBootGraph();
    }
    this.applyMixTargets();
  }

  /** Must be called on user interaction or when audio context unlocks */
  wake(): void {
    this.ensureRadioSubscription();
    if (!this.initialized && this.shouldRun()) {
      this.tryBootGraph();
    }
    this.applyMixTargets();
  }

  private shouldRun(): boolean {
    return this.ambientEnabled && !this.sfxMuted && this.ambientVolume > 0.01 && !this.scene.dead;
  }

  private tryBootGraph(): void {
    if (this.initialized || typeof window === 'undefined') return;
    const ctx = getSharedAudioContext();
    if (!ctx || ctx.state === 'suspended') return;

    try {
      // Build 3-second pink-ish noise buffer & white noise buffer
      const sr = ctx.sampleRate;
      const len = sr * 3;
      const pink = ctx.createBuffer(1, len, sr);
      const pData = pink.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        pData[i] = (b0 + b1 + b2 + b3 + white * 0.1848) * 0.08;
        b3 = white * 0.115926;
      }
      this.pinkNoiseBuf = pink;

      const whiteBuf = ctx.createBuffer(1, sr * 2, sr);
      const wData = whiteBuf.getChannelData(0);
      for (let i = 0; i < wData.length; i++) {
        wData[i] = (Math.random() * 2 - 1) * 0.35;
      }
      this.whiteNoiseBuf = whiteBuf;

      // Master Anti-Clash Output Chain:
      // beds -> duckFilter (highpass when music plays) -> radioDuckGain -> masterGain -> destination
      this.duckFilter = ctx.createBiquadFilter();
      this.duckFilter.type = 'highpass';
      this.duckFilter.frequency.value = 35;
      this.duckFilter.Q.value = 0.6;

      this.radioDuckGain = ctx.createGain();
      this.radioDuckGain.gain.value = 1;

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = 0.0001;

      this.duckFilter.connect(this.radioDuckGain);
      this.radioDuckGain.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      // 1) Harbor / River Surf Bed (LFO-modulated lowpass noise)
      const waterSrc = ctx.createBufferSource();
      waterSrc.buffer = this.pinkNoiseBuf;
      waterSrc.loop = true;
      this.waterFilter = ctx.createBiquadFilter();
      this.waterFilter.type = 'lowpass';
      this.waterFilter.frequency.value = 340;
      this.waterFilter.Q.value = 0.9;
      this.waterGain = ctx.createGain();
      this.waterGain.gain.value = 0.0001;

      const waveLfo = ctx.createOscillator();
      waveLfo.type = 'sine';
      waveLfo.frequency.value = 0.14; // ~7-second tide swell cycle
      const waveLfoDepth = ctx.createGain();
      waveLfoDepth.gain.value = 165;
      waveLfo.connect(waveLfoDepth);
      waveLfoDepth.connect(this.waterFilter.frequency);
      waveLfo.start();

      waterSrc.connect(this.waterFilter);
      this.waterFilter.connect(this.waterGain);
      this.waterGain.connect(this.duckFilter);
      waterSrc.start();

      // 2) City Avenue & Distant Tire Wash Bed
      const citySrc = ctx.createBufferSource();
      citySrc.buffer = this.pinkNoiseBuf;
      citySrc.loop = true;
      this.cityWashFilter = ctx.createBiquadFilter();
      this.cityWashFilter.type = 'bandpass';
      this.cityWashFilter.frequency.value = 390;
      this.cityWashFilter.Q.value = 0.65;
      this.cityWashGain = ctx.createGain();
      this.cityWashGain.gain.value = 0.0001;
      citySrc.connect(this.cityWashFilter);
      this.cityWashFilter.connect(this.cityWashGain);
      this.cityWashGain.connect(this.duckFilter);
      citySrc.start();

      // 3) Industrial Transformer Low Hum (58Hz + 116Hz soft pair)
      const indOsc1 = ctx.createOscillator();
      indOsc1.type = 'sine';
      indOsc1.frequency.value = 58;
      const indOsc2 = ctx.createOscillator();
      indOsc2.type = 'triangle';
      indOsc2.frequency.value = 116;
      const indLp = ctx.createBiquadFilter();
      indLp.type = 'lowpass';
      indLp.frequency.value = 210;
      this.indHumGain = ctx.createGain();
      this.indHumGain.gain.value = 0.0001;
      const osc2Trim = ctx.createGain();
      osc2Trim.gain.value = 0.25;
      indOsc1.connect(indLp);
      indOsc2.connect(osc2Trim);
      osc2Trim.connect(indLp);
      indLp.connect(this.indHumGain);
      this.indHumGain.connect(this.duckFilter);
      indOsc1.start();
      indOsc2.start();

      // 4) County Prison HVAC Air Vent Bed
      const hvacSrc = ctx.createBufferSource();
      hvacSrc.buffer = this.pinkNoiseBuf;
      hvacSrc.loop = true;
      const hvacBp = ctx.createBiquadFilter();
      hvacBp.type = 'bandpass';
      hvacBp.frequency.value = 148;
      hvacBp.Q.value = 1.4;
      this.prisonHvacGain = ctx.createGain();
      this.prisonHvacGain.gain.value = 0.0001;
      hvacSrc.connect(hvacBp);
      hvacBp.connect(this.prisonHvacGain);
      this.prisonHvacGain.connect(this.duckFilter);
      hvacSrc.start();

      // 5) Nighttime Park / Suburbs Cricket Shimmer
      const crickOsc = ctx.createOscillator();
      crickOsc.type = 'sine';
      crickOsc.frequency.value = 3950;
      const crickLfo = ctx.createOscillator();
      crickLfo.type = 'square';
      crickLfo.frequency.value = 16;
      const crickGate = ctx.createGain();
      crickGate.gain.value = 0.5;
      const crickLfoDepth = ctx.createGain();
      crickLfoDepth.gain.value = 0.5;
      crickLfo.connect(crickLfoDepth);
      crickLfoDepth.connect(crickGate.gain);

      this.cricketGain = ctx.createGain();
      this.cricketGain.gain.value = 0.0001;
      crickOsc.connect(crickGate);
      crickGate.connect(this.cricketGain);
      this.cricketGain.connect(this.duckFilter);
      crickOsc.start();
      crickLfo.start();

      const nowMs = performance.now();
      this.nextFoghornAt = nowMs + 4000;
      this.nextSteamAt = nowMs + 2800;
      this.nextDribbleAt = nowMs + 1400;
      this.nextSirenAt = nowMs + 6000;

      this.schedulerTimer = window.setInterval(() => this.tickEvents(), 380);
      this.initialized = true;
    } catch {
      // Ignore locked context errors gracefully
    }
  }

  private applyMixTargets(): void {
    const ctx = getSharedAudioContext();
    if (!ctx || !this.initialized || !this.masterGain || !this.radioDuckGain || !this.duckFilter) return;

    const now = ctx.currentTime;
    const sc = this.scene;
    const active = this.shouldRun();
    const mapFocus = sc.isMapVisible ? 1.0 : 0.4;
    const zoomPresence = Math.max(0.45, Math.min(1.15, 0.5 + sc.zoom * 0.48));

    // Master output target
    const masterTarget = active ? Math.max(0.0001, this.ambientVolume * mapFocus) : 0.0001;
    this.masterGain.gain.setTargetAtTime(masterTarget, now, 0.18);

    // Non-clash radio ducking + sub-bass high-pass sculpting
    if (this.radioPlaying) {
      this.radioDuckGain.gain.setTargetAtTime(0.28, now, 0.25);
      this.duckFilter.frequency.setTargetAtTime(310, now, 0.25);
    } else {
      this.radioDuckGain.gain.setTargetAtTime(1.0, now, 0.35);
      this.duckFilter.frequency.setTargetAtTime(35, now, 0.35);
    }

    if (!active) return;

    const isBlackout = sc.crisisKind === 'blackout' || sc.crisisKind === 'solar_emp';
    const isNight = sc.timeOfDay === 'night';
    const isDusk = sc.timeOfDay === 'dusk';

    if (sc.inPrison) {
      this.waterGain?.gain.setTargetAtTime(0.0001, now, 0.25);
      this.cityWashGain?.gain.setTargetAtTime(0.0001, now, 0.25);
      this.indHumGain?.gain.setTargetAtTime(0.0001, now, 0.25);
      this.cricketGain?.gain.setTargetAtTime(0.0001, now, 0.25);
      this.prisonHvacGain?.gain.setTargetAtTime(0.16, now, 0.25);
      return;
    }

    this.prisonHvacGain?.gain.setTargetAtTime(0.0001, now, 0.25);

    const waterLevel = Math.min(1, sc.waterWeight * 0.85 + sc.dockWeight * 0.9) * zoomPresence;
    this.waterGain?.gain.setTargetAtTime(0.0001 + waterLevel * 0.26, now, 0.28);

    const roadBase = isBlackout ? 0.03 : isNight ? 0.08 : isDusk ? 0.13 : 0.16;
    const cityLevel = Math.min(1, 0.2 + sc.roadWeight * 0.8) * zoomPresence;
    this.cityWashGain?.gain.setTargetAtTime(0.0001 + roadBase * cityLevel, now, 0.28);

    const indLevel = isBlackout ? 0 : Math.min(1, sc.industrialWeight) * zoomPresence;
    this.indHumGain?.gain.setTargetAtTime(0.0001 + indLevel * 0.045, now, 0.28);

    const cricketLevel =
      !isBlackout && (isNight || isDusk) ? Math.min(1, sc.parkWeight) * (isNight ? 0.011 : 0.005) * zoomPresence : 0;
    this.cricketGain?.gain.setTargetAtTime(Math.max(0.0001, cricketLevel), now, 0.35);
  }

  private tickEvents(): void {
    if (!this.initialized || !this.shouldRun() || this.scene.inPrison) return;
    const ctx = getSharedAudioContext();
    if (!ctx || ctx.state !== 'running' || !this.duckFilter) return;

    const nowMs = performance.now();
    const sc = this.scene;
    const isBlackout = sc.crisisKind === 'blackout' || sc.crisisKind === 'solar_emp';

    // 1) Harbor Foghorn & Dock Timber Creak
    if ((sc.dockWeight > 0.14 || sc.waterWeight > 0.35) && nowMs >= this.nextFoghornAt) {
      this.nextFoghornAt = nowMs + 13000 + Math.random() * 14000;
      if (!isBlackout) {
        this.triggerFoghorn(ctx, Math.min(1, sc.dockWeight * 0.9 + sc.waterWeight * 0.5));
      }
    }

    // 2) Industrial Steam Valve Release & Distant Steel Clank
    if (!isBlackout && sc.industrialWeight > 0.14 && nowMs >= this.nextSteamAt) {
      this.nextSteamAt = nowMs + 5500 + Math.random() * 7500;
      this.triggerIndustrialSteam(ctx, Math.min(1, sc.industrialWeight));
    }

    // 3) Streetball Pickup Dribbles & Rim Clank (day/dusk only, zooms up close)
    if (!isBlackout && sc.timeOfDay !== 'night' && sc.courtWeight > 0.12 && sc.zoom >= 0.55 && nowMs >= this.nextDribbleAt) {
      this.nextDribbleAt = nowMs + 2800 + Math.random() * 4200;
      this.triggerCourtBounceCluster(ctx, Math.min(1, sc.courtWeight));
    }

    // 4) Distant City Siren Echo (night, crackdown, riot, armageddon, or cataclysms)
    const highAlert =
      sc.timeOfDay === 'night' ||
      sc.policeSweepActive ||
      sc.crisisKind === 'crackdown' ||
      sc.crisisKind === 'riot' ||
      sc.crisisKind === 'armageddon' ||
      sc.crisisKind === 'tsunami' ||
      sc.crisisKind === 'zombie' ||
      sc.crisisKind === 'quake' ||
      sc.crisisKind === 'asteroid';
    if (highAlert && nowMs >= this.nextSirenAt) {
      const intense =
        sc.crisisKind === 'riot' ||
        sc.crisisKind === 'armageddon' ||
        sc.crisisKind === 'asteroid' ||
        sc.crisisKind === 'zombie' ||
        sc.crisisKind === 'tsunami' ||
        sc.crisisKind === 'quake' ||
        sc.policeSweepActive;
      const freqWait = intense
        ? 8500 + Math.random() * 7500
        : 18000 + Math.random() * 16000;
      this.nextSirenAt = nowMs + freqWait;
      this.triggerDistantSiren(ctx, intense ? 1.0 : 0.6);
    }
  }

  private triggerFoghorn(ctx: AudioContext, intensity: number): void {
    if (!this.duckFilter) return;
    const t = ctx.currentTime + 0.04;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 230;

    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(73.4, t); // D2 harbor horn
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(110.1, t);

    const peak = 0.045 * intensity;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.55);
    g.gain.setValueAtTime(peak * 0.9, t + 1.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.65);

    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(this.duckFilter);

    o1.start(t);
    o2.start(t);
    o1.stop(t + 2.75);
    o2.stop(t + 2.75);
  }

  private triggerIndustrialSteam(ctx: AudioContext, intensity: number): void {
    if (!this.duckFilter || !this.whiteNoiseBuf) return;
    const t = ctx.currentTime + 0.04;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.4;
    bp.frequency.setValueAtTime(2200, t);
    bp.frequency.exponentialRampToValueAtTime(880, t + 0.58);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.065 * intensity, t + 0.045);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.duckFilter);
    src.start(t);
    src.stop(t + 0.65);

    // Occasional distant metal clang
    if (Math.random() < 0.5) {
      const ct = t + 0.28 + Math.random() * 0.4;
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(295 + Math.random() * 65, ct);
      o.frequency.exponentialRampToValueAtTime(210, ct + 0.18);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.028 * intensity, ct);
      cg.gain.exponentialRampToValueAtTime(0.0001, ct + 0.24);
      o.connect(cg);
      cg.connect(this.duckFilter);
      o.start(ct);
      o.stop(ct + 0.26);
    }
  }

  private triggerCourtBounceCluster(ctx: AudioContext, intensity: number): void {
    if (!this.duckFilter) return;
    const bounces = 2 + Math.floor(Math.random() * 3);
    let offset = 0.04;
    for (let i = 0; i < bounces; i++) {
      const t = ctx.currentTime + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(132 + Math.random() * 14, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.075);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.085 * intensity, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

      osc.connect(g);
      g.connect(this.duckFilter);
      osc.start(t);
      osc.stop(t + 0.11);

      offset += 0.26 + Math.random() * 0.14;
    }

    // Occasional shot swish / chain-link rim rattle
    if (Math.random() < 0.42 && this.whiteNoiseBuf) {
      const rt = ctx.currentTime + offset + 0.12;
      const rim = ctx.createOscillator();
      rim.type = 'triangle';
      rim.frequency.setValueAtTime(465, rt);
      rim.frequency.exponentialRampToValueAtTime(380, rt + 0.07);
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.024 * intensity, rt);
      rg.gain.exponentialRampToValueAtTime(0.0001, rt + 0.09);
      rim.connect(rg);
      rg.connect(this.duckFilter);
      rim.start(rt);
      rim.stop(rt + 0.1);

      const net = ctx.createBufferSource();
      net.buffer = this.whiteNoiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 1850;
      hp.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.03 * intensity, rt + 0.05);
      ng.gain.exponentialRampToValueAtTime(0.0001, rt + 0.22);
      net.connect(hp);
      hp.connect(ng);
      ng.connect(this.duckFilter);
      net.start(rt + 0.05);
      net.stop(rt + 0.24);
    }
  }

  private triggerDistantSiren(ctx: AudioContext, intensity: number): void {
    if (!this.duckFilter) return;
    const t = ctx.currentTime + 0.05;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 780;

    // Slow wail across 2.2s
    osc.frequency.setValueAtTime(540, t);
    osc.frequency.linearRampToValueAtTime(760, t + 0.9);
    osc.frequency.linearRampToValueAtTime(520, t + 2.1);

    const g = ctx.createGain();
    const peak = 0.016 * intensity;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.45);
    g.gain.setValueAtTime(peak * 0.75, t + 1.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.25);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.duckFilter);
    osc.start(t);
    osc.stop(t + 2.3);
  }
}

export const ambientAudio = new AmbientAudioEngine();
