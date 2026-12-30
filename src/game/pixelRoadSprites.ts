import type { RoadType } from './types';

/**
 * Crisp integer-pixel isometric road sprite bakery (exact 2:1 diamond ratio).
 * Uses two LOD tiers (64x32 near/detail, 32x16 far/overview) in integer lattice
 * coordinates (du, dv) so diagonal 2:1 lines, curbs, crosswalk bars, and center
 * dashes align cleanly with zero jagged stair-stepping or far-zoom static.
 *
 * Neighbor axis conventions matching IsoCityCanvas (col - row, col + row):
 * - leftR  (col - 1, row): top-left edge     (du < 0)
 * - rightR (col + 1, row): bottom-right edge (du > 0)
 * - upR    (col, row - 1): top-right edge    (dv < 0)
 * - downR  (col, row + 1): bottom-left edge  (dv > 0)
 */

export const PIXEL_ROAD_NEAR_W = 64;
export const PIXEL_ROAD_NEAR_H = 32;
export const PIXEL_ROAD_FAR_W = 32;
export const PIXEL_ROAD_FAR_H = 16;
export const PIXEL_BRIDGE_EXTRA_H = 8;
export const PIXEL_BRIDGE_FAR_EXTRA_H = 4;

export type PixelRoadLod = 'near' | 'far';

export interface PixelRoadMask {
  left: boolean;   // col - 1 (du < 0)
  right: boolean;  // col + 1 (du > 0)
  up: boolean;     // row - 1 (dv < 0)
  down: boolean;   // row + 1 (dv > 0)
}

export interface PixelRoadSpriteKey {
  roadType: RoadType;
  mask: PixelRoadMask;
  variant: number; // 0..7 deterministic visual variety
  bridge?: boolean;
  culDeSac?: boolean;
  lod?: PixelRoadLod;
}

interface RoadPalette {
  asphalt: string;
  asphaltAlt: string;
  asphaltWear: string;
  asphaltLight: string;
  crack: string;
  patch: string;
  sidewalk: string;
  sidewalkAlt: string;
  sidewalkJoint: string;
  curbLit: string;
  curbShade: string;
  center: string;
  centerDim: string;
  shoulder: string;
  crosswalk: string;
  crosswalkDim: string;
  parapetLit: string;
  parapetShade: string;
}

const spriteCache = new Map<string, HTMLCanvasElement>();

function hash2(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return (h ^ (h >> 16)) >>> 0;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function setPx(data: Uint8ClampedArray, w: number, h: number, x: number, y: number, hex: string, alpha = 255): void {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const [r, g, b] = parseHex(hex);
  const idx = (y * w + x) * 4;
  data[idx] = r;
  data[idx + 1] = g;
  data[idx + 2] = b;
  data[idx + 3] = alpha;
}

function getPalette(rt: RoadType): RoadPalette {
  if (rt === 'arterial') {
    return {
      asphalt: '#191c23',
      asphaltAlt: '#161920',
      asphaltWear: '#13161c',
      asphaltLight: '#1f232c',
      crack: '#0e1015',
      patch: '#232732',
      sidewalk: '#2f323c',
      sidewalkAlt: '#2a2d36',
      sidewalkJoint: '#22252d',
      curbLit: '#484d5b',
      curbShade: '#20232c',
      center: '#b3873a',
      centerDim: '#86642b',
      shoulder: '#313643',
      crosswalk: '#8e8c84',
      crosswalkDim: '#6e6d68',
      parapetLit: '#5b6172',
      parapetShade: '#2b2f3a',
    };
  }
  if (rt === 'alley') {
    return {
      asphalt: '#17171c',
      asphaltAlt: '#141419',
      asphaltWear: '#111116',
      asphaltLight: '#1d1d24',
      crack: '#0b0b0f',
      patch: '#202028',
      sidewalk: '#26252c',
      sidewalkAlt: '#222128',
      sidewalkJoint: '#1b1a20',
      curbLit: '#34333d',
      curbShade: '#19181e',
      center: '#3a3942',
      centerDim: '#2d2c34',
      shoulder: '#22222a',
      crosswalk: '#55545c',
      crosswalkDim: '#434249',
      parapetLit: '#434550',
      parapetShade: '#22232a',
    };
  }
  if (rt === 'footpath') {
    return {
      asphalt: '#3b3e42',
      asphaltAlt: '#34373b',
      asphaltWear: '#2f3236',
      asphaltLight: '#45494e',
      crack: '#222528',
      patch: '#404449',
      sidewalk: '#19291f',
      sidewalkAlt: '#16241b',
      sidewalkJoint: '#203327',
      curbLit: '#2b4233',
      curbShade: '#121e16',
      center: '#4b4f54',
      centerDim: '#3e4246',
      shoulder: '#292d30',
      crosswalk: '#575b60',
      crosswalkDim: '#464a4f',
      parapetLit: '#3b4a40',
      parapetShade: '#1c2620',
    };
  }
  // Standard neighborhood street
  return {
    asphalt: '#1c1f27',
    asphaltAlt: '#191c23',
    asphaltWear: '#161920',
    asphaltLight: '#222630',
    crack: '#101217',
    patch: '#262a34',
    sidewalk: '#32343e',
    sidewalkAlt: '#2d2f38',
    sidewalkJoint: '#24262e',
    curbLit: '#4c505e',
    curbShade: '#23252e',
    center: '#6d707a',
    centerDim: '#52555e',
    shoulder: '#2a2e38',
    crosswalk: '#7c7b75',
    crosswalkDim: '#5f5f5b',
    parapetLit: '#545968',
    parapetShade: '#272a34',
  };
}

export function getPixelRoadSprite(key: PixelRoadSpriteKey): HTMLCanvasElement {
  const { roadType, mask, variant, bridge = false, culDeSac = false, lod = 'near' } = key;
  const armCountRaw = (mask.left ? 1 : 0) + (mask.right ? 1 : 0) + (mask.up ? 1 : 0) + (mask.down ? 1 : 0);
  const useCulDeSac = Boolean(culDeSac && armCountRaw === 1 && !bridge && roadType !== 'footpath' && roadType !== 'alley');
  const maskBits = (mask.left ? 1 : 0) | (mask.right ? 2 : 0) | (mask.up ? 4 : 0) | (mask.down ? 8 : 0);
  const v = variant & 7;
  const cacheId = `${lod}:${roadType}:${maskBits}:${v}:${bridge ? 1 : 0}:${useCulDeSac ? 1 : 0}`;
  const existing = spriteCache.get(cacheId);
  if (existing) return existing;

  const isNear = lod === 'near';
  const w = isNear ? PIXEL_ROAD_NEAR_W : PIXEL_ROAD_FAR_W;
  const baseH = isNear ? PIXEL_ROAD_NEAR_H : PIXEL_ROAD_FAR_H;
  const extraH = bridge ? (isNear ? PIXEL_BRIDGE_EXTRA_H : PIXEL_BRIDGE_FAR_EXTRA_H) : 0;
  const h = baseH + extraH;

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const pal = getPalette(roadType);

  const hasCol = mask.left || mask.right;
  const hasRow = mask.up || mask.down;
  const armCount = (mask.left ? 1 : 0) + (mask.right ? 1 : 0) + (mask.up ? 1 : 0) + (mask.down ? 1 : 0);
  const isIntersection = hasCol && hasRow;

  // Doubled integer lattice bounds:
  // For 64x32: maxSpan = 64 -> |du| <= 63, |dv| <= 63
  // For 32x16: maxSpan = 32 -> |du| <= 31, |dv| <= 31
  const scale = isNear ? 2 : 1;
  const maxSpan = w; // 64 (near) or 32 (far)
  const centerBiasX = w - 1;  // 63 or 31
  const centerBiasY = baseH - 1; // 31 or 15

  // Thresholds in du/dv space (scaled cleanly by 2 for 64x32 vs 32x16)
  // Minimum 4 units in near = guaranteed solid unbroken 1px diagonal band!
  const sidewalkStart = (roadType === 'arterial' ? 26 : roadType === 'alley' ? 27 : roadType === 'footpath' ? 21 : 25) * scale;
  const curbStart = (roadType === 'footpath' ? 19 : (roadType === 'arterial' ? 24 : roadType === 'alley' ? 25 : 23)) * scale;
  const cornerRadius = 8 * scale;

  for (let py = 0; py < baseH; py++) {
    for (let px = 0; px < w; px++) {
      // Exact doubled isometric lattice coordinates
      const cx2 = 2 * px - centerBiasX; // odd ints in [-(w-1), +(w-1)]
      const cy2 = 2 * py - centerBiasY; // odd ints in [-(baseH-1), +(baseH-1)]
      const du = cx2 + 2 * cy2;
      const dv = 2 * cy2 - cx2;
      const adu = Math.abs(du);
      const adv = Math.abs(dv);

      // Exact crisp 2:1 isometric diamond clip
      if (adu > maxSpan || adv > maxSpan) continue;

      const hval = hash2(px, py, v * 19 + maskBits * 37 + (isNear ? 7 : 3));

      // Check closed (non-road) edges
      let closedEdge = -1;
      let litEdge = false;
      let onLeft = false;
      let onRight = false;
      let onUp = false;
      let onDown = false;

      if (useCulDeSac) {
        const openU = mask.left ? -1 : mask.right ? 1 : 0;
        const openV = mask.up ? -1 : mask.down ? 1 : 0;
        const s = du * openU + dv * openV; // + toward open street tile, - toward closed tip
        const perp = openU !== 0 ? dv : du;
        const dStem = s >= 0 ? Math.abs(perp) : Math.hypot(s, Math.abs(perp));
        const bU = du - (-1 * scale * openU);
        const bV = dv - (-1 * scale * openV);
        const dBulb = Math.hypot(bU, bV) - 3.5 * scale;
        const distField = Math.min(dStem, dBulb);
        if (distField >= curbStart) {
          closedEdge = distField;
          if (dBulb < dStem) {
            const len = Math.hypot(bU, bV) || 1;
            litEdge = bU / len < -0.22 || bV / len < -0.22;
            onLeft = bU < 0;
            onRight = bU > 0;
            onUp = bV < 0;
            onDown = bV > 0;
          } else {
            if (openU !== 0) {
              if (perp < 0) {
                onUp = true;
                litEdge = true;
              } else {
                onDown = true;
              }
            } else {
              if (perp < 0) {
                onLeft = true;
                litEdge = true;
              } else {
                onRight = true;
              }
            }
          }
        }
      } else {
        if (!mask.left && du < -curbStart) {
          onLeft = true;
          closedEdge = Math.max(closedEdge, -du);
          litEdge = true;
        }
        if (!mask.right && du > curbStart) {
          onRight = true;
          closedEdge = Math.max(closedEdge, du);
        }
        if (!mask.up && dv < -curbStart) {
          onUp = true;
          closedEdge = Math.max(closedEdge, -dv);
          litEdge = true;
        }
        if (!mask.down && dv > curbStart) {
          onDown = true;
          closedEdge = Math.max(closedEdge, dv);
        }
      }

      // Clean rounded inner corner curbs at intersections
      const cornerVal = (aOpen: boolean, bOpen: boolean, valA: number, valB: number) =>
        aOpen && bOpen && valA > curbStart && valB > curbStart
          ? Math.hypot(valA - curbStart, valB - curbStart)
          : 0;
      const icTL = cornerVal(mask.left, mask.up, -du, -dv);
      const icTR = cornerVal(mask.right, mask.up, du, -dv);
      const icBR = cornerVal(mask.right, mask.down, du, dv);
      const icBL = cornerVal(mask.left, mask.down, -du, dv);
      const maxCorner = Math.max(icTL, icTR, icBR, icBL);
      const inCorner = isIntersection && maxCorner >= cornerRadius * 0.55;

      // 1) Sidewalks, curbs, park grass borders & bridge parapets
      if (closedEdge >= curbStart || inCorner) {
        const edgeDist = Math.max(closedEdge, inCorner ? curbStart + (maxCorner - cornerRadius * 0.55) : 0);
        if (bridge) {
          if (edgeDist >= sidewalkStart) {
            setPx(data, w, h, px, py, litEdge ? pal.parapetLit : pal.parapetShade);
          } else {
            setPx(data, w, h, px, py, litEdge ? pal.curbLit : pal.curbShade);
          }
          continue;
        }
        if (edgeDist >= sidewalkStart) {
          if (roadType === 'footpath') {
            setPx(data, w, h, px, py, (hval & 7) === 0 ? pal.sidewalkAlt : pal.sidewalk);
          } else if (isNear) {
            // Subtle sidewalk paving joints
            const joint =
              ((onLeft || onRight) && (adv < 2 || Math.abs(adv - 32) < 2)) ||
              ((onUp || onDown) && (adu < 2 || Math.abs(adu - 32) < 2));
            if (joint) {
              setPx(data, w, h, px, py, pal.sidewalkJoint);
            } else {
              setPx(data, w, h, px, py, (hval & 7) === 0 ? pal.sidewalkAlt : pal.sidewalk);
            }
          } else {
            setPx(data, w, h, px, py, pal.sidewalk);
          }
        } else {
          // Single unbroken curb edge (lit NW vs shaded SE)
          const lit = litEdge || icTL >= cornerRadius * 0.55 || icTR >= cornerRadius * 0.55;
          setPx(data, w, h, px, py, lit ? pal.curbLit : pal.curbShade);
        }
        continue;
      }

      // 2) Park Footpath stone pavers
      if (roadType === 'footpath') {
        if (isNear) {
          const su = Math.floor((du + maxSpan) / 14);
          const sv = Math.floor((dv + maxSpan) / 14);
          const mu = (du + maxSpan) % 14;
          const mv = (dv + maxSpan) % 14;
          if (mu < 2 || mv < 2) {
            setPx(data, w, h, px, py, pal.crack);
          } else {
            const alt = ((su + sv) & 1) === 0;
            setPx(data, w, h, px, py, alt ? pal.asphalt : pal.asphaltAlt);
          }
        } else {
          setPx(data, w, h, px, py, (hval & 3) === 0 ? pal.asphaltAlt : pal.asphalt);
        }
        continue;
      }

      // 3) Calm, cohesive asphalt surface (no high-frequency checkerboard!)
      let col = pal.asphalt;

      // Subtle tire wear along straight driving lanes
      if (!isIntersection) {
        const laneAxis = hasCol ? adv : adu;
        if (laneAxis >= 10 * scale && laneAxis <= 17 * scale) {
          col = pal.asphaltWear;
        }
      }

      // Gentle low-contrast asphalt micro-variation (near LOD only)
      if (isNear) {
        if ((hval & 31) === 0) col = pal.asphaltAlt;
        else if ((hval & 63) === 1) col = pal.asphaltLight;

        // Occasional tar patch on 2 variants
        if ((v === 2 || v === 6) && du >= -20 && du <= 4 && dv >= 4 && dv <= 20) {
          col = du > 1 || dv > 17 ? pal.asphaltWear : pal.patch;
        }

        // Occasional hairline crack on 2 variants
        if ((v === 1 || v === 5) && !isIntersection) {
          const off = v === 1 ? -10 : 12;
          if (Math.abs(du - off - Math.round(Math.sin(dv * 0.14) * 3)) <= 1 && adv <= 24) {
            col = pal.crack;
          }
        }

        // Subtle small manhole cover on straight streets/arterials (variant 0 only)
        if (roadType !== 'alley' && !isIntersection && v === 0) {
          const md = Math.hypot(du - 14, dv + 14);
          if (md <= 5.5) {
            col = md > 3.6 ? pal.crack : pal.patch;
          }
        }

        // Alley oil stain
        if (roadType === 'alley' && (v & 1) === 0 && Math.hypot(du - 4, dv + 6) < 12) {
          col = pal.asphaltWear;
        }
      }

      // 4) Road Markings — crisp integer-locked bars, zero noisy broken lines!
      if (isIntersection) {
        // Only draw crosswalk bars on arterial or 3+/4-way street junctions (not L-bends or alleys!)
        const showCrosswalks =
          roadType === 'arterial' || (roadType === 'street' && armCount >= 3);

        if (showCrosswalks) {
          if (isNear) {
            // 3 chunky, evenly spaced 2:1 isometric bars per open intersection mouth
            // Positioned cleanly near mouth (43..55 in 64x32), leaving intersection center uncluttered
            const barBand = (coord: number) => {
              const ac = Math.abs(coord);
              return ac <= 6 || (ac >= 18 && ac <= 30);
            };
            const mouthLeft = mask.left && du <= -43 && du >= -55 && adv <= 32 && barBand(dv);
            const mouthRight = mask.right && du >= 43 && du <= 55 && adv <= 32 && barBand(dv);
            const mouthUp = mask.up && dv <= -43 && dv >= -55 && adu <= 32 && barBand(du);
            const mouthDown = mask.down && dv >= 43 && dv <= 55 && adu <= 32 && barBand(du);

            if (mouthLeft || mouthRight || mouthUp || mouthDown) {
              col = (hval & 7) === 0 ? pal.crosswalkDim : pal.crosswalk;
            }
          } else if (roadType === 'arterial') {
            // Far LOD: clean subtle stop bars on arterials only — zero white static!
            const stopLeft = mask.left && du <= -22 && du >= -25 && adv <= 15;
            const stopRight = mask.right && du >= 22 && du <= 25 && adv <= 15;
            const stopUp = mask.up && dv <= -22 && dv >= -25 && adu <= 15;
            const stopDown = mask.down && dv >= 22 && dv <= 25 && adu <= 15;
            if (stopLeft || stopRight || stopUp || stopDown) {
              col = pal.crosswalkDim;
            }
          }
        }
      } else if (roadType === 'arterial' || roadType === 'street') {
        const along = hasCol ? du : dv;
        const across = hasCol ? adv : adu;
        const halfThick = (roadType === 'arterial' ? 2 : 1.5) * scale;
        const aAlong = Math.abs(along);
        const openU = mask.left ? -1 : mask.right ? 1 : 0;
        const openV = mask.up ? -1 : mask.down ? 1 : 0;
        const stemCoord = useCulDeSac ? du * openU + dv * openV : aAlong;
        const dashOn = useCulDeSac
          ? stemCoord >= 14 * scale && stemCoord <= 28 * scale
          : aAlong >= 10 * scale && aAlong <= 26 * scale;

        if (dashOn && across <= halfThick) {
          col = isNear && (hval & 7) === 0 ? pal.centerDim : pal.center;
        } else if (isNear && roadType === 'arterial' && across >= 38 && across <= 41 && aAlong <= 58) {
          col = pal.shoulder;
        }
      }

      setPx(data, w, h, px, py, col);
    }
  }

  // 5) Elevated bridge underside concrete girder & support piers
  if (bridge) {
    const halfW = w / 2;
    const halfH = baseH / 2;
    const pierStep = isNear ? 12 : 6;
    for (let px = 1; px < w - 1; px++) {
      const nx = (px + 0.5 - halfW) / halfW;
      const rimY = Math.round(halfH + (1 - Math.abs(nx)) * halfH) - 1;
      for (let d = 1; d <= extraH; d++) {
        const by = rimY + d;
        if (by >= h) break;
        let shade: string | null = null;
        if (d <= Math.ceil(extraH * 0.45)) {
          shade = d === 1 ? pal.parapetLit : pal.parapetShade;
        } else if (px % pierStep <= 1) {
          shade = pal.curbShade;
        }
        if (shade) {
          setPx(data, w, h, px, by, shade);
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  spriteCache.set(cacheId, canvas);
  return canvas;
}
