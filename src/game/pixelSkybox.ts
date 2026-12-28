import type { CityCrisisKind } from './types';

export type TimeOfDay = 'day' | 'dusk' | 'night';

interface SkyPalette {
  /** Top-to-bottom stepped pixel sky bands. */
  bands: string[];
  horizonGlow: string;
  cloudTop: string;
  cloudMid: string;
  cloudShade: string;
  skylineFar: string;
  skylineNear: string;
  windowWarm: string;
  windowCool: string;
  windowChance: number;
  starAlpha: number;
  tintColor: string;
  vignetteColor: string;
}

const PALETTES: Record<TimeOfDay, SkyPalette> = {
  day: {
    bands: ['#1b4d82', '#2663a1', '#387ec0', '#5aa0d6', '#8ec2e6', '#c5e0f0'],
    horizonGlow: 'rgba(255, 244, 210, 0.24)',
    cloudTop: '#f7f9fc',
    cloudMid: '#dce7f2',
    cloudShade: '#9ab7d4',
    skylineFar: '#263a52',
    skylineNear: '#172334',
    windowWarm: '#dbefff',
    windowCool: '#8ec4e8',
    windowChance: 0.16,
    starAlpha: 0,
    tintColor: 'rgba(255, 248, 224, 0.03)',
    vignetteColor: 'rgba(18, 34, 56, 0.18)',
  },
  dusk: {
    bands: ['#1a1030', '#311a47', '#5d2652', '#9c3e4d', '#d46b42', '#f0a657'],
    horizonGlow: 'rgba(255, 198, 102, 0.30)',
    cloudTop: '#ffd194',
    cloudMid: '#d97654',
    cloudShade: '#54264a',
    skylineFar: '#26142e',
    skylineNear: '#140b1a',
    windowWarm: '#ffd275',
    windowCool: '#ff9666',
    windowChance: 0.42,
    starAlpha: 0.48,
    tintColor: 'rgba(232, 112, 54, 0.10)',
    vignetteColor: 'rgba(22, 8, 28, 0.34)',
  },
  night: {
    bands: ['#05060f', '#090b1a', '#0d1229', '#131a38', '#1b2247', '#26294f'],
    horizonGlow: 'rgba(116, 88, 168, 0.16)',
    cloudTop: '#262e54',
    cloudMid: '#181e3b',
    cloudShade: '#0d1124',
    skylineFar: '#0b0e1f',
    skylineNear: '#060710',
    windowWarm: '#ffd478',
    windowCool: '#6ed0f6',
    windowChance: 0.56,
    starAlpha: 0.95,
    tintColor: 'rgba(14, 24, 62, 0.22)',
    vignetteColor: 'rgba(4, 6, 16, 0.46)',
  },
};

const PIX = 4; // Logical pixel block size for crisp retro look

interface StarDef {
  nx: number;
  ny: number;
  big: boolean;
  phase: number;
  tint: string;
}

interface CloudDef {
  nx: number;
  ny: number;
  speed: number;
  pattern: string[];
}

interface BuildingDef {
  nx: number;
  wPx: number;
  hPx: number;
  spire: boolean;
  layer: 0 | 1;
  seed: number;
}

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

const STARS: StarDef[] = Array.from({ length: 68 }, (_, i) => ({
  nx: hash01(i * 3.1 + 1),
  ny: hash01(i * 7.3 + 2) * 0.58,
  big: hash01(i * 11.7 + 3) > 0.84,
  phase: hash01(i * 5.9 + 4) * Math.PI * 2,
  tint: i % 9 === 0 ? '#ffdca8' : i % 7 === 0 ? '#b8dcff' : '#ffffff',
}));

const CLOUDS: CloudDef[] = [
  {
    nx: 0.08,
    ny: 0.14,
    speed: 0.0000045,
    pattern: [
      '....111111......',
      '..11111111111...',
      '.11112222111111.',
      '1122222222222211',
      '.33333333333333.',
    ],
  },
  {
    nx: 0.42,
    ny: 0.22,
    speed: 0.0000032,
    pattern: [
      '......11111.....',
      '...1111111111...',
      '.11112222221111.',
      '1122222222222221',
      '..333333333333..',
    ],
  },
  {
    nx: 0.76,
    ny: 0.11,
    speed: 0.0000055,
    pattern: [
      '...11111....',
      '.111111111..',
      '11222222211.',
      '.333333333..',
    ],
  },
  {
    nx: 0.25,
    ny: 0.34,
    speed: 0.0000024,
    pattern: [
      '....11111111....',
      '.1111222222111..',
      '112222222222221.',
      '.3333333333333..',
    ],
  },
  {
    nx: 0.68,
    ny: 0.3,
    speed: 0.0000028,
    pattern: [
      '..11111111..',
      '111222222111',
      '.3333333333.',
    ],
  },
];

// Deterministic skyline silhouette spanning 0..1.5 so parallax wrapping stays seamless
const SKYLINE: BuildingDef[] = (() => {
  const arr: BuildingDef[] = [];
  for (let layer: 0 | 1 = 0; layer <= 1; layer = (layer + 1) as 0 | 1) {
    let x = -0.15;
    let idx = layer * 100;
    while (x < 1.35) {
      const wPx = Math.round(5 + hash01(idx * 1.9) * (layer === 0 ? 11 : 8));
      const hPx = Math.round((layer === 0 ? 12 : 7) + hash01(idx * 4.3) * (layer === 0 ? 22 : 14));
      arr.push({
        nx: x,
        wPx,
        hPx,
        spire: hash01(idx * 8.1) > 0.78,
        layer,
        seed: idx,
      });
      x += (wPx * PIX) / 960 + 0.004 + hash01(idx * 2.7) * 0.012;
      idx++;
    }
  }
  return arr;
})();

const SKY_CACHE: {
  key: string;
  canvas: HTMLCanvasElement | null;
} = {
  key: '',
  canvas: null,
};

function resolveCrisisPalette(timeOfDay: TimeOfDay, crisisKind?: CityCrisisKind | null): { pal: SkyPalette; key: string } {
  const base = PALETTES[timeOfDay];
  const ck = crisisKind ?? 'none';
  if (ck === 'blackout') {
    return {
      key: `${timeOfDay}:blackout`,
      pal: {
        ...base,
        bands: ['#020308', '#04050d', '#060813', '#090b18', '#0c0f20', '#121428'],
        horizonGlow: 'rgba(18, 22, 42, 0.08)',
        cloudTop: '#181c2e',
        cloudMid: '#101322',
        cloudShade: '#080912',
        skylineFar: '#060710',
        skylineNear: '#030408',
        windowChance: 0,
        starAlpha: timeOfDay === 'day' ? 0.15 : 0.95,
        tintColor: 'rgba(4, 6, 16, 0.34)',
        vignetteColor: 'rgba(2, 3, 8, 0.62)',
      },
    };
  }
  if (ck === 'armageddon') {
    return {
      key: `${timeOfDay}:armageddon`,
      pal: {
        ...base,
        bands:
          timeOfDay === 'day'
            ? ['#3b2422', '#522c26', '#6e3629', '#8c442c', '#aa5834', '#c8713c']
            : ['#0d0507', '#1a080c', '#2e0d12', '#4a1618', '#6e231c', '#943522'],
        horizonGlow: 'rgba(232, 74, 38, 0.34)',
        cloudTop: '#7a4942',
        cloudMid: '#4f2826',
        cloudShade: '#261012',
        windowWarm: '#ff8a48',
        windowCool: '#d9534f',
        windowChance: base.windowChance * 0.65,
        tintColor: 'rgba(128, 28, 18, 0.16)',
        vignetteColor: 'rgba(24, 5, 6, 0.52)',
      },
    };
  }
  if (ck === 'riot') {
    return {
      key: `${timeOfDay}:riot`,
      pal: {
        ...base,
        horizonGlow: 'rgba(214, 88, 44, 0.25)',
        tintColor: 'rgba(110, 38, 20, 0.09)',
        vignetteColor: 'rgba(20, 8, 10, 0.44)',
      },
    };
  }
  if (ck === 'crackdown') {
    return {
      key: `${timeOfDay}:crackdown`,
      pal: {
        ...base,
        horizonGlow: 'rgba(74, 128, 194, 0.22)',
        tintColor: 'rgba(28, 62, 112, 0.14)',
        vignetteColor: 'rgba(6, 12, 26, 0.48)',
      },
    };
  }
  if (ck === 'tsunami') {
    return {
      key: `${timeOfDay}:tsunami`,
      pal: {
        ...base,
        bands:
          timeOfDay === 'day'
            ? ['#1a2f40', '#244154', '#2f5369', '#3d667d', '#4f7a91', '#6b94a8']
            : ['#07121b', '#0d1f2d', '#142e40', '#1c3e54', '#26506b', '#336580'],
        horizonGlow: 'rgba(62, 152, 196, 0.26)',
        cloudTop: '#4e6f82',
        cloudMid: '#2d4656',
        cloudShade: '#182834',
        skylineFar: '#122431',
        skylineNear: '#0b1822',
        windowWarm: '#9cd6f0',
        windowCool: '#68b0d6',
        windowChance: base.windowChance * 0.55,
        starAlpha: 0,
        tintColor: 'rgba(18, 56, 82, 0.22)',
        vignetteColor: 'rgba(5, 16, 28, 0.52)',
      },
    };
  }
  if (ck === 'zombie') {
    return {
      key: `${timeOfDay}:zombie`,
      pal: {
        ...base,
        bands:
          timeOfDay === 'day'
            ? ['#2b3321', '#3b452b', '#4d5837', '#616c44', '#768253', '#8c9665']
            : ['#0b1008', '#151d0e', '#202b15', '#2e3c1e', '#3e4f28', '#506335'],
        horizonGlow: 'rgba(132, 178, 72, 0.22)',
        cloudTop: '#647348',
        cloudMid: '#3f4a2b',
        cloudShade: '#212816',
        skylineFar: '#1c2414',
        skylineNear: '#10160b',
        windowWarm: '#b8d96e',
        windowCool: '#7fa148',
        windowChance: base.windowChance * 0.25,
        starAlpha: timeOfDay === 'day' ? 0 : 0.35,
        tintColor: 'rgba(42, 62, 22, 0.22)',
        vignetteColor: 'rgba(12, 18, 8, 0.56)',
      },
    };
  }
  if (ck === 'quake') {
    return {
      key: `${timeOfDay}:quake`,
      pal: {
        ...base,
        bands:
          timeOfDay === 'day'
            ? ['#4a3d2e', '#5e4d3a', '#746048', '#8c7457', '#a48967', '#bda27d']
            : ['#1a140f', '#292018', '#3a2d21', '#4f3d2c', '#66503a', '#7e6448'],
        horizonGlow: 'rgba(202, 152, 92, 0.24)',
        cloudTop: '#8f775c',
        cloudMid: '#63513e',
        cloudShade: '#362b21',
        skylineFar: '#2b221a',
        skylineNear: '#17120e',
        windowWarm: '#ffd285',
        windowCool: '#d4a668',
        windowChance: base.windowChance * 0.45,
        starAlpha: timeOfDay === 'day' ? 0 : 0.2,
        tintColor: 'rgba(92, 68, 42, 0.20)',
        vignetteColor: 'rgba(26, 18, 12, 0.52)',
      },
    };
  }
  if (ck === 'solar_emp') {
    return {
      key: `${timeOfDay}:solar_emp`,
      pal: {
        ...base,
        bands: ['#080414', '#120824', '#1d0d38', '#2a1550', '#3a2166', '#214266'],
        horizonGlow: 'rgba(116, 224, 198, 0.22)',
        cloudTop: '#362259',
        cloudMid: '#201336',
        cloudShade: '#10091c',
        skylineFar: '#0a0614',
        skylineNear: '#05030b',
        windowChance: 0,
        starAlpha: 0.9,
        tintColor: 'rgba(32, 16, 56, 0.26)',
        vignetteColor: 'rgba(8, 4, 18, 0.58)',
      },
    };
  }
  if (ck === 'asteroid') {
    return {
      key: `${timeOfDay}:asteroid`,
      pal: {
        ...base,
        bands: ['#140404', '#2a0707', '#4a100c', '#731e10', '#a63814', '#db6c1e'],
        horizonGlow: 'rgba(255, 134, 42, 0.42)',
        cloudTop: '#9c4e2e',
        cloudMid: '#612516',
        cloudShade: '#2e0d0a',
        skylineFar: '#240c0a',
        skylineNear: '#120505',
        windowWarm: '#ffae52',
        windowCool: '#ff5d38',
        windowChance: base.windowChance * 0.85,
        starAlpha: 0.55,
        tintColor: 'rgba(156, 44, 16, 0.24)',
        vignetteColor: 'rgba(32, 6, 4, 0.56)',
      },
    };
  }
  return { key: `${timeOfDay}:none`, pal: base };
}

function getOrBuildSkyBackdrop(w: number, h: number, timeOfDay: TimeOfDay, crisisKind?: CityCrisisKind | null): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cw = Math.max(1, Math.ceil(w / PIX));
  const ch = Math.max(1, Math.ceil(h / PIX));
  const resolved = resolveCrisisPalette(timeOfDay, crisisKind);
  const key = `${resolved.key}:${cw}:${ch}`;
  if (SKY_CACHE.key === key && SKY_CACHE.canvas) return SKY_CACHE.canvas;

  const off = document.createElement('canvas');
  off.width = cw;
  off.height = ch;
  const octx = off.getContext('2d');
  if (!octx) return null;

  const pal = resolved.pal;
  const bands = pal.bands;
  const skyHeight = Math.ceil(ch * 0.88);
  const bandH = skyHeight / bands.length;

  // Draw crisp stepped bands with 2px Bayer checkerboard dither borders
  for (let y = 0; y < ch; y++) {
    const f = Math.min(bands.length - 0.001, y / Math.max(1, bandH));
    const idx = Math.floor(f);
    const nextIdx = Math.min(bands.length - 1, idx + 1);
    const frac = f - idx;

    octx.fillStyle = bands[idx];
    octx.fillRect(0, y, cw, 1);

    if (nextIdx !== idx && frac > 0.72) {
      octx.fillStyle = bands[nextIdx];
      const dense = frac > 0.86;
      for (let x = 0; x < cw; x++) {
        if (dense ? (x + y) % 2 === 0 : x % 2 === 0 && y % 2 === 0) {
          octx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  // Subtle dark lower ground base under the isometric city diamond
  octx.fillStyle =
    crisisKind === 'blackout' || crisisKind === 'solar_emp'
      ? '#04050a'
      : crisisKind === 'asteroid'
        ? '#120605'
        : crisisKind === 'zombie'
          ? '#0c1208'
          : timeOfDay === 'day'
            ? '#172334'
            : timeOfDay === 'dusk'
              ? '#140b1a'
              : '#060710';
  octx.fillRect(0, skyHeight, cw, ch - skyHeight);

  SKY_CACHE.key = key;
  SKY_CACHE.canvas = off;
  return off;
}

function drawPixelDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rPx: number,
  color: string,
  stripeBottom?: string
): void {
  const gx = Math.round(cx / PIX) * PIX;
  const gy = Math.round(cy / PIX) * PIX;
  for (let dy = -rPx; dy <= rPx; dy++) {
    for (let dx = -rPx; dx <= rPx; dx++) {
      if (dx * dx + dy * dy <= rPx * rPx + rPx * 0.3) {
        if (stripeBottom && dy >= 1 && dy % 2 === 0) continue; // Classic pixel sunset cutout stripes
        ctx.fillStyle = stripeBottom && dy >= 0 ? stripeBottom : color;
        ctx.fillRect(gx + dx * PIX, gy + dy * PIX, PIX, PIX);
      }
    }
  }
}

interface CloudCacheEntry {
  key: string;
  sprites: HTMLCanvasElement[];
}

interface SkylineCacheEntry {
  key: string;
  farCanvas: HTMLCanvasElement;
  nearCanvas: HTMLCanvasElement;
  spanW: number;
  baseH: number;
}

interface VignetteCacheEntry {
  key: string;
  canvas: HTMLCanvasElement;
}

let cloudCache: CloudCacheEntry | null = null;
let skylineCache: SkylineCacheEntry | null = null;
let vignetteCache: VignetteCacheEntry | null = null;

function getCloudSprites(cacheKey: string, pal: SkyPalette): HTMLCanvasElement[] {
  if (cloudCache && cloudCache.key === cacheKey) return cloudCache.sprites;
  const sprites: HTMLCanvasElement[] = [];
  for (const c of CLOUDS) {
    const rows = c.pattern;
    const w = rows[0].length * PIX;
    const h = rows.length * PIX;
    const cvs = document.createElement('canvas');
    cvs.width = w;
    cvs.height = h;
    const cctx = cvs.getContext('2d');
    if (cctx) {
      for (let ry = 0; ry < rows.length; ry++) {
        const line = rows[ry];
        for (let rx = 0; rx < line.length; rx++) {
          const ch = line[rx];
          if (ch === '.') continue;
          cctx.fillStyle = ch === '1' ? pal.cloudTop : ch === '2' ? pal.cloudMid : pal.cloudShade;
          cctx.fillRect(rx * PIX, ry * PIX, PIX, PIX);
        }
      }
    }
    sprites.push(cvs);
  }
  cloudCache = { key: cacheKey, sprites };
  return sprites;
}

function getSkylineLayerCache(
  cacheKey: string,
  pal: SkyPalette,
  width: number,
  height: number
): SkylineCacheEntry {
  const spanW = Math.max(width, 960);
  const farExtra = Math.round(height * 0.06);
  const nearExtra = Math.round(height * 0.02);
  const maxBh = SKYLINE.reduce((m, b) => Math.max(m, b.hPx * PIX), 120);
  const baseH = maxBh + farExtra + 48;
  const padX = 160;
  const key = `${cacheKey}:${Math.round(spanW / 64)}:${Math.round(height / 64)}`;
  if (skylineCache && skylineCache.key === key) return skylineCache;

  const makeLayer = (layerIdx: 0 | 1, extraH: number): HTMLCanvasElement => {
    const cvs = document.createElement('canvas');
    cvs.width = spanW + padX * 2;
    cvs.height = baseH;
    const lctx = cvs.getContext('2d');
    if (!lctx) return cvs;
    const bottomY = baseH;
    for (const b of SKYLINE) {
      if (b.layer !== layerIdx) continue;
      const bx = Math.round((b.nx * spanW) / PIX) * PIX + padX;
      const bw = b.wPx * PIX;
      const bh = b.hPx * PIX + extraH;
      const by = bottomY - bh;
      lctx.fillStyle = layerIdx === 0 ? pal.skylineFar : pal.skylineNear;
      lctx.fillRect(bx, by, bw, bh);
      if (b.spire) {
        lctx.fillRect(bx + Math.floor(b.wPx / 2) * PIX, by - 4 * PIX, PIX, 4 * PIX);
      }
      const cols = Math.floor((b.wPx - 2) / 2);
      const rows = Math.floor((bh / PIX - 2) / 2);
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          const roll = hash01(b.seed * 13.7 + r * 31.1 + col * 7.9);
          if (roll > pal.windowChance) continue;
          lctx.fillStyle = roll < pal.windowChance * 0.65 ? pal.windowWarm : pal.windowCool;
          lctx.fillRect(bx + (1 + col * 2) * PIX, by + (2 + r * 2) * PIX, PIX, PIX);
        }
      }
    }
    return cvs;
  };

  skylineCache = {
    key,
    farCanvas: makeLayer(0, farExtra),
    nearCanvas: makeLayer(1, nearExtra),
    spanW,
    baseH,
  };
  return skylineCache;
}

export function drawPixelSkybox(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeOfDay: TimeOfDay,
  now: number,
  camX: number,
  camY: number,
  crisisKind?: CityCrisisKind | null
): void {
  const { pal, key: palKey } = resolveCrisisPalette(timeOfDay, crisisKind);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // 1. Cached stepped & Bayer-dithered pixel sky bands
  const backdrop = getOrBuildSkyBackdrop(width, height, timeOfDay, crisisKind);
  if (backdrop) {
    ctx.drawImage(backdrop, 0, 0, width, height);
  } else {
    ctx.fillStyle = pal.bands[0];
    ctx.fillRect(0, 0, width, height);
  }

  // 2. Twinkling pixel stars (night & high dusk sky)
  if (pal.starAlpha > 0) {
    for (const s of STARS) {
      const twinkle = 0.45 + 0.55 * Math.sin(now * 0.0022 + s.phase);
      const alpha = pal.starAlpha * twinkle;
      if (alpha < 0.14) continue;
      const sx = Math.round(((s.nx * width + (camX * 0.015) % width) + width) % width / PIX) * PIX;
      const sy = Math.round((s.ny * height) / PIX) * PIX;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.tint;
      ctx.fillRect(sx, sy, PIX, PIX);
      if (s.big && twinkle > 0.72) {
        // Cross sparkle pixels
        ctx.globalAlpha = alpha * 0.5;
        ctx.fillRect(sx - PIX, sy, PIX, PIX);
        ctx.fillRect(sx + PIX, sy, PIX, PIX);
        ctx.fillRect(sx, sy - PIX, PIX, PIX);
        ctx.fillRect(sx, sy + PIX, PIX, PIX);
      }
    }
    ctx.globalAlpha = 1;

    // Occasional pixel shooting star at night
    if (timeOfDay === 'night') {
      const cycle = (now * 0.00018) % 1;
      if (cycle < 0.12) {
        const t = cycle / 0.12;
        const sx = Math.round((width * (0.18 + t * 0.42)) / PIX) * PIX;
        const sy = Math.round((height * (0.08 + t * 0.2)) / PIX) * PIX;
        for (let k = 0; k < 5; k++) {
          ctx.globalAlpha = (1 - k / 5) * (1 - t * 0.85);
          ctx.fillStyle = k === 0 ? '#ffffff' : '#9ad0ff';
          ctx.fillRect(sx - k * PIX * 2, sy - k * PIX, PIX, PIX);
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  // 3. Celestial body (stepped pixel sun / striped sunset sun / crescent pixel moon)
  const bodyX = timeOfDay === 'day' ? width * 0.82 : timeOfDay === 'dusk' ? width * 0.52 : width * 0.79;
  const bodyY = timeOfDay === 'day' ? height * 0.19 : timeOfDay === 'dusk' ? height * 0.62 : height * 0.17;

  // Stepped pixel glow halo around celestial body
  const haloR = timeOfDay === 'dusk' ? 12 : 9;
  ctx.fillStyle =
    timeOfDay === 'day'
      ? 'rgba(255, 246, 186, 0.16)'
      : timeOfDay === 'dusk'
        ? 'rgba(255, 168, 76, 0.18)'
        : 'rgba(182, 204, 255, 0.10)';
  drawPixelDisc(ctx, bodyX, bodyY, haloR, ctx.fillStyle as string);

  if (timeOfDay === 'day') {
    drawPixelDisc(ctx, bodyX, bodyY, 6, '#fff3b0');
    drawPixelDisc(ctx, bodyX, bodyY, 4, '#fffce0');
    const rayOffset = Math.sin(now * 0.002) > 0 ? 8 : 9;
    const gx = Math.round(bodyX / PIX) * PIX;
    const gy = Math.round(bodyY / PIX) * PIX;
    ctx.fillStyle = '#fff3b0';
    ctx.fillRect(gx - rayOffset * PIX, gy, PIX, PIX);
    ctx.fillRect(gx + rayOffset * PIX, gy, PIX, PIX);
    ctx.fillRect(gx, gy - rayOffset * PIX, PIX, PIX);
    ctx.fillRect(gx, gy + rayOffset * PIX, PIX, PIX);
  } else if (timeOfDay === 'dusk') {
    drawPixelDisc(ctx, bodyX, bodyY, 8, '#ffe082', '#ff8547');
  } else {
    drawPixelDisc(ctx, bodyX, bodyY, 6, '#e8eefc');
    drawPixelDisc(ctx, bodyX + 3 * PIX, bodyY - 2 * PIX, 5, '#090b1a');
    ctx.fillStyle = '#b4c2e0';
    const mx = Math.round(bodyX / PIX) * PIX;
    const my = Math.round(bodyY / PIX) * PIX;
    ctx.fillRect(mx - 3 * PIX, my + 2 * PIX, PIX, PIX);
    ctx.fillRect(mx - 2 * PIX, my - 2 * PIX, PIX, PIX);
  }

  // 4. Slow-drifting cached pixel cloud sprites (1 drawImage per cloud)
  const cloudSprites = getCloudSprites(palKey, pal);
  for (let i = 0; i < CLOUDS.length; i++) {
    const c = CLOUDS[i];
    const sprite = cloudSprites[i];
    const rawX = ((c.nx + now * c.speed) % 1.28) - 0.14;
    const baseX = Math.round((rawX * width + camX * 0.03) / PIX) * PIX;
    const baseY = Math.round((c.ny * height) / PIX) * PIX;
    ctx.drawImage(sprite, baseX, baseY);
  }

  // 5. Stepped horizon light haze (city glow at night, sunset band at dusk)
  const horizonY = Math.round((height * 0.84) / PIX) * PIX;
  ctx.fillStyle = pal.horizonGlow;
  ctx.fillRect(0, horizonY - 12 * PIX, width, 14 * PIX);
  ctx.fillRect(0, horizonY - 5 * PIX, width, 8 * PIX);

  // 6. Cached parallax pixel skyline layers (2 drawImages + blinking spire beacons)
  const slCache = getSkylineLayerCache(palKey, pal, width, height);
  const parallaxBase = Math.max(-16, Math.min(16, Math.round((camY * 0.015) / PIX) * PIX));
  const baseBottom = Math.round(height / PIX) * PIX;
  const farX = Math.round((camX * 0.035) / PIX) * PIX - 160;
  const nearX = Math.round((camX * 0.065) / PIX) * PIX - 160;
  const layerY = baseBottom - slCache.baseH + parallaxBase;
  ctx.drawImage(slCache.farCanvas, farX, layerY);
  ctx.drawImage(slCache.nearCanvas, nearX, layerY);

  if (timeOfDay !== 'day' && crisisKind !== 'blackout' && crisisKind !== 'solar_emp') {
    ctx.fillStyle = '#ff5757';
    for (const b of SKYLINE) {
      if (!b.spire) continue;
      if (Math.sin(now * 0.004 + b.seed) <= 0.25) continue;
      const parallaxX = b.layer === 0 ? camX * 0.035 : camX * 0.065;
      const bx = Math.round((b.nx * slCache.spanW + parallaxX) / PIX) * PIX;
      const bh = b.hPx * PIX + (b.layer === 0 ? Math.round(height * 0.06) : Math.round(height * 0.02));
      const by = baseBottom - bh + parallaxBase;
      ctx.fillRect(bx + Math.floor(b.wPx / 2) * PIX, by - 5 * PIX, PIX, PIX);
    }
  }

  // Geomagnetic aurora ribbons during Solar Flare / EMP Storm
  if (crisisKind === 'solar_emp') {
    const ribbonCols = Math.ceil(width / (PIX * 2));
    for (let i = 0; i < ribbonCols; i++) {
      const rx = i * PIX * 2;
      const wave1 = Math.sin(i * 0.19 + now * 0.0014) * 18 + Math.cos(i * 0.07 - now * 0.0009) * 12;
      const ry = Math.round((height * 0.22 + wave1) / PIX) * PIX;
      const hBlocks = 3 + Math.round(2 + Math.sin(i * 0.31 + now * 0.0021) * 2);
      ctx.globalAlpha = 0.18 + 0.12 * Math.sin(i * 0.25 + now * 0.0018);
      ctx.fillStyle = i % 3 === 0 ? '#a87dff' : i % 3 === 1 ? '#4de8b8' : '#63b6ff';
      ctx.fillRect(rx, ry, PIX * 2, hBlocks * PIX);
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = '#d4ffea';
      ctx.fillRect(rx, ry + hBlocks * PIX, PIX * 2, PIX * 2);
    }
    ctx.globalAlpha = 1;
  }

  // Slanting rain squalls during Mega-Tsunami Flood
  if (crisisKind === 'tsunami') {
    ctx.fillStyle = 'rgba(170, 220, 245, 0.36)';
    for (let i = 0; i < 42; i++) {
      const t = (now * (0.00095 + (i % 5) * 0.00012) + hash01(i * 11.7)) % 1;
      const rx = Math.round((((hash01(i * 4.3) - t * 0.28 + 2) % 1) * width) / PIX) * PIX;
      const ry = Math.round((t * height) / PIX) * PIX;
      ctx.fillRect(rx, ry, PIX, PIX * 2);
      ctx.fillRect(rx - PIX, ry + PIX * 2, PIX, PIX * 2);
    }
  }

  // Drifting olive bio-spores during Zombie Outbreak
  if (crisisKind === 'zombie') {
    for (let i = 0; i < 24; i++) {
      const p = (now * (0.00009 + (i % 4) * 0.00003) + hash01(i * 23.1)) % 1;
      const sx = Math.round(((hash01(i * 9.7) + Math.sin(now * 0.001 + i) * 0.04 + 1) % 1 * width) / PIX) * PIX;
      const sy = Math.round((height * (0.12 + p * 0.78)) / PIX) * PIX;
      ctx.globalAlpha = 0.25 + 0.3 * Math.sin(now * 0.003 + i * 2.1);
      ctx.fillStyle = i % 3 === 0 ? '#c4e66b' : '#7ea844';
      ctx.fillRect(sx, sy, PIX, PIX);
    }
    ctx.globalAlpha = 1;
  }

  // Rising seismic dust motes during Major Earthquake
  if (crisisKind === 'quake') {
    for (let i = 0; i < 22; i++) {
      const life = (now * (0.00014 + (i % 3) * 0.00004) + hash01(i * 17.9)) % 1;
      const dx = Math.round((width * hash01(i * 6.3) + Math.sin(now * 0.0018 + i) * 16) / PIX) * PIX;
      const dy = Math.round((height * (0.94 - life * 0.65)) / PIX) * PIX;
      ctx.globalAlpha = (1 - life) * 0.38;
      ctx.fillStyle = i % 2 === 0 ? '#d9be94' : '#a38762';
      ctx.fillRect(dx, dy, PIX, PIX);
    }
    ctx.globalAlpha = 1;
  }

  // Blazing pixel comet & jagged fire tail during Extinction Asteroid
  if (crisisKind === 'asteroid') {
    const cx = Math.round((width * 0.72 + Math.sin(now * 0.0005) * 6) / PIX) * PIX;
    const cy = Math.round((height * 0.22 + Math.cos(now * 0.0006) * 4) / PIX) * PIX;
    // Jagged fire tail angled down-left toward the city
    for (let step = 28; step >= 1; step--) {
      const tx = cx + step * PIX * 1.4;
      const ty = cy - step * PIX * 0.75;
      const wobble = Math.round(Math.sin(now * 0.012 + step * 0.8)) * PIX;
      const spread = Math.max(1, Math.round(step / 5)) * PIX;
      ctx.globalAlpha = Math.max(0.12, 1 - step / 30) * 0.68;
      ctx.fillStyle = step < 7 ? '#fff3a8' : step < 15 ? '#ff9d2e' : '#cc3818';
      ctx.fillRect(tx, ty + wobble, spread + PIX, spread);
    }
    ctx.globalAlpha = 1;
    // Comet glowing halo & rocky burning core
    drawPixelDisc(ctx, cx, cy, 8, 'rgba(255, 118, 36, 0.25)');
    drawPixelDisc(ctx, cx, cy, 5, '#ff7326');
    drawPixelDisc(ctx, cx, cy, 3, '#fff0b3');
  }

  // Rising embers during Riots / Armageddon / Asteroid
  if (crisisKind === 'armageddon' || crisisKind === 'riot' || crisisKind === 'asteroid') {
    const count = crisisKind === 'asteroid' ? 28 : crisisKind === 'armageddon' ? 18 : 8;
    for (let i = 0; i < count; i++) {
      const life = ((now * (0.00018 + (i % 4) * 0.00004) + hash01(i * 19.3)) % 1);
      const ex = Math.round((width * hash01(i * 7.1) + Math.sin(now * 0.002 + i) * 14) / PIX) * PIX;
      const ey = Math.round((height * (0.95 - life * 0.72)) / PIX) * PIX;
      ctx.globalAlpha = (1 - life) * (crisisKind === 'asteroid' ? 0.92 : crisisKind === 'armageddon' ? 0.8 : 0.55);
      ctx.fillStyle = i % 3 === 0 ? '#ffd257' : '#ff6a2b';
      ctx.fillRect(ex, ey, PIX, PIX);
    }
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

export function drawTimeOfDayTint(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeOfDay: TimeOfDay,
  crisisKind?: CityCrisisKind | null
): void {
  const { pal, key: palKey } = resolveCrisisPalette(timeOfDay, crisisKind);
  const rw = Math.max(1, Math.round(width));
  const rh = Math.max(1, Math.round(height));
  const key = `${palKey}:${rw}x${rh}`;

  if (!vignetteCache || vignetteCache.key !== key) {
    const cvs = document.createElement('canvas');
    cvs.width = rw;
    cvs.height = rh;
    const vctx = cvs.getContext('2d');
    if (vctx) {
      vctx.fillStyle = pal.tintColor;
      vctx.fillRect(0, 0, rw, rh);
      const rad = vctx.createRadialGradient(
        rw * 0.5,
        rh * 0.5,
        Math.min(rw, rh) * 0.28,
        rw * 0.5,
        rh * 0.5,
        Math.max(rw, rh) * 0.72
      );
      rad.addColorStop(0, 'rgba(0,0,0,0)');
      rad.addColorStop(1, pal.vignetteColor);
      vctx.fillStyle = rad;
      vctx.fillRect(0, 0, rw, rh);
    }
    vignetteCache = { key, canvas: cvs };
  }

  ctx.drawImage(vignetteCache.canvas, 0, 0, width, height);
}
