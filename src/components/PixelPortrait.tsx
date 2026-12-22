import React, { useEffect, useRef } from 'react';
import { getHairColorEntry } from '../game/data';
import type { FacialHair, Gender, HairStyle } from '../game/types';

function parseHex(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : '';
  if (clean.length !== 6) return [20, 18, 19];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [20, 18, 19];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return `#${((1 << 24) + (cr << 16) + (cg << 8) + cb).toString(16).slice(1)}`;
}

function shiftHex(hex: string, amt: number): string {
  const [r, g, b] = parseHex(hex);
  return rgbToHex(r + amt, g + amt, b + amt);
}

function lerpHex(a: string, b: string, t: number): string {
  const ct = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHex(a);
  const [r2, g2, b2] = parseHex(b);
  return rgbToHex(r1 + (r2 - r1) * ct, g1 + (g2 - g1) * ct, b1 + (b2 - b1) * ct);
}

interface PixelPortraitProps {
  skinTone: string;
  gender?: Gender;
  hairStyle: HairStyle;
  hairColor?: string;
  hairDyed?: boolean;
  facialHair?: FacialHair;
  bandanaColor?: string | null;
  scars?: number;
  bruises?: number;
  age?: number;
  inPrison?: boolean;
  suit?: boolean;
  glasses?: boolean;
  earrings?: boolean;
  goldChain?: boolean;
  tattoo?: boolean;
  solitary?: boolean;
  shirtColor?: string;
  dead?: boolean;
  size?: number;
  seed?: string;
  className?: string;
}

export const PixelPortrait: React.FC<PixelPortraitProps> = ({
  skinTone,
  gender = 'man',
  hairStyle,
  hairColor = '#141213',
  hairDyed = false,
  facialHair = 'none',
  bandanaColor = null,
  scars = 0,
  bruises = 0,
  age = 20,
  inPrison = false,
  suit = false,
  glasses = false,
  earrings = false,
  goldChain = false,
  tattoo = false,
  solitary = false,
  shirtColor = '#2d3240',
  dead = false,
  size = 64,
  seed = 'char',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const S = 48;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, S, S);

    const px = (x: number, y: number, w: number, h: number, c: string) => {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, w, h);
    };

    const hash = seed.split('').reduce((a, ch) => a + ch.charCodeAt(0), 0);

    // OLED frame & subtle atmospheric tint backdrop
    const bg = dead
      ? '#111114'
      : inPrison
        ? '#1b1512'
        : bandanaColor
          ? shiftHex(bandanaColor, -78)
          : suit
            ? '#151922'
            : '#141419';
    px(0, 0, S, S, '#0a0a0c');
    px(1, 1, S - 2, S - 2, bg);
    if (!dead) {
      px(2, 2, 10, 1, shiftHex(bg, 14));
      px(2, 2, 1, 8, shiftHex(bg, 14));
    }

    const sMain = dead ? '#706e76' : skinTone;
    const sLight = dead ? '#83818a' : shiftHex(skinTone, 20);
    const sShade = dead ? '#525058' : shiftHex(skinTone, -24);
    const sDeep = dead ? '#3d3b42' : shiftHex(skinTone, -44);

    // Resolve solid or special 3-stop gradient hair palette
    const hairEntry = getHairColorEntry(hairColor);
    const isGradient = !dead && !(!hairDyed && age >= 60) && Boolean(hairEntry?.gradient);
    const gradStops = hairEntry?.gradient ?? null;
    const effectiveHairDyed = hairDyed || Boolean(hairEntry?.dyed);

    const baseHairSolid = !effectiveHairDyed && age >= 60
      ? '#7f8088'
      : gradStops
        ? gradStops[0]
        : hairColor.startsWith('#')
          ? hairColor
          : hairEntry?.hex ?? '#141213';

    const hDark = dead ? '#29292f' : baseHairSolid;
    const hMid = dead ? '#3c3c44' : shiftHex(baseHairSolid, 26);
    const hGray = dead
      ? '#4b4b54'
      : !effectiveHairDyed && age >= 46 && age < 60
        ? '#7b7c84'
        : shiftHex(baseHairSolid, 44);
    const fHairCol = !effectiveHairDyed && age >= 60
      ? '#7f8088'
      : effectiveHairDyed
        ? '#1b1818'
        : baseHairSolid;
    const browCol = dead ? '#29292f' : effectiveHairDyed && isGradient ? '#1b1818' : hDark;

    // Sample hair color at vertical range [yStart..yEnd] for smooth gradient & solid shading
    let gTop = 3;
    let gBot = 14;
    if (
      hairStyle === 'long' ||
      hairStyle === 'locs' ||
      hairStyle === 'braids' ||
      hairStyle === 'twists' ||
      hairStyle === 'curly'
    ) {
      gTop = 3;
      gBot = 33;
    } else if (hairStyle === 'bob' || hairStyle === 'shag' || hairStyle === 'mullet' || hairStyle === 'cornrows') {
      gTop = 4;
      gBot = 26;
    } else if (hairStyle === 'ponytail') {
      gTop = 2;
      gBot = 24;
    } else if (hairStyle === 'afro' || hairStyle === 'puff' || hairStyle === 'buns') {
      gTop = 1;
      gBot = 19;
    } else if (hairStyle === 'hightop' || hairStyle === 'mohawk') {
      gTop = 1;
      gBot = 14;
    } else {
      gTop = 5;
      gBot = 15;
    }

    const sampleGrad = (y: number): string => {
      if (!gradStops) return baseHairSolid;
      const t = Math.max(0, Math.min(1, (y - gTop) / Math.max(1, gBot - gTop)));
      if (t <= 0.5) return lerpHex(gradStops[0], gradStops[1], t * 2);
      return lerpHex(gradStops[1], gradStops[2], (t - 0.5) * 2);
    };

    const hpx = (
      x: number,
      y: number,
      w: number,
      h: number,
      tone: 'dark' | 'mid' | 'hi' | 'deep' | 'fade' = 'dark'
    ) => {
      if (dead) {
        ctx.fillStyle = tone === 'hi' ? '#4b4b54' : tone === 'mid' ? '#3c3c44' : '#29292f';
        ctx.fillRect(x, y, w, h);
        return;
      }
      if (!isGradient) {
        const solid =
          tone === 'hi'
            ? hGray
            : tone === 'mid'
              ? hMid
              : tone === 'deep'
                ? shiftHex(hDark, -18)
                : tone === 'fade'
                  ? lerpHex(sShade, hDark, 0.55)
                  : hDark;
        ctx.fillStyle = solid;
        ctx.fillRect(x, y, w, h);
        return;
      }
      for (let row = 0; row < h; row++) {
        const ry = y + row;
        const c = sampleGrad(ry);
        ctx.fillStyle =
          tone === 'hi'
            ? shiftHex(c, 32)
            : tone === 'mid'
              ? shiftHex(c, 14)
              : tone === 'deep'
                ? shiftHex(c, -22)
                : tone === 'fade'
                  ? lerpHex(sShade, c, 0.55)
                  : c;
        ctx.fillRect(x, ry, w, 1);
      }
    };

    // Outfit / Torso (jumpsuit vs suit vs hoodie)
    if (inPrison) {
      px(7, 36, 34, 12, '#c86a2b');
      px(10, 33, 28, 3, '#c86a2b');
      px(7, 39, 6, 9, '#9f521e');
      px(35, 39, 6, 9, '#9f521e');
      px(18, 33, 12, 4, '#d8d4c8');
      px(20, 37, 8, 2, '#d8d4c8');
      px(9, 43, 30, 1, '#8c4417');
      px(29, 39, 5, 2, '#1f1b18');
    } else if (suit) {
      px(7, 36, 34, 12, '#1c2029');
      px(10, 33, 28, 3, '#1c2029');
      px(19, 33, 10, 15, '#dad7cf');
      px(22, 35, 4, 13, bandanaColor ?? '#4a7ba7');
      px(23, 35, 2, 13, shiftHex(bandanaColor ?? '#4a7ba7', 16));
      px(15, 33, 4, 10, '#2a303d');
      px(29, 33, 4, 10, '#2a303d');
    } else {
      const top = dead ? '#2a2a30' : shirtColor;
      const topShade = shiftHex(top, -22);
      px(7, 36, 34, 12, top);
      px(10, 33, 28, 3, top);
      px(7, 39, 6, 9, topShade);
      px(35, 39, 6, 9, topShade);
      px(17, 33, 14, 3, shiftHex(top, 14));
      px(19, 37, 1, 6, '#9896a3');
      px(28, 37, 1, 6, '#9896a3');
    }

    // Neck
    px(19, 29, 10, 6, sShade);
    px(20, 29, 8, 5, sMain);

    // Optional neck bandana
    if (bandanaColor && !inPrison) {
      const bc = dead ? '#4d4a54' : bandanaColor;
      px(16, 32, 16, 3, bc);
      px(18, 35, 12, 2, bc);
      px(21, 37, 6, 2, bc);
      px(23, 39, 2, 1, bc);
      px(18, 33, 2, 1, '#e8e6de');
      px(26, 34, 2, 1, '#e8e6de');
      px(22, 36, 2, 1, '#e8e6de');
    }

    // Optional gold chain
    if (goldChain && !inPrison && !dead) {
      px(17, 33, 2, 3, '#c8963e');
      px(29, 33, 2, 3, '#c8963e');
      px(19, 36, 10, 2, '#d6a754');
      px(22, 38, 4, 2, '#f0d28c');
      px(23, 38, 2, 1, '#fff3c4');
    }

    // ---------------- BACK HAIR VOLUME ----------------
    const cuffCol = dead ? '#5b5862' : '#c9a959';
    const cuffHi = dead ? '#706c78' : '#f0d98c';

    if (hairStyle === 'afro') {
      hpx(10, 2, 28, 3, 'dark');
      hpx(7, 5, 34, 15, 'dark');
      hpx(5, 9, 38, 10, 'dark');
      hpx(6, 17, 36, 4, 'deep');
      // Coiled texture clusters
      hpx(11, 5, 5, 3, 'mid');
      hpx(20, 3, 6, 3, 'mid');
      hpx(29, 6, 5, 3, 'mid');
      hpx(8, 11, 4, 4, 'mid');
      hpx(35, 11, 4, 4, 'mid');
      hpx(14, 4, 4, 2, 'hi');
      hpx(23, 4, 3, 1, 'hi');
    } else if (hairStyle === 'locs') {
      hpx(11, 4, 26, 8, 'dark');
      hpx(13, 3, 22, 2, 'mid');
      const locsBack = [
        { x: 9, h: 20 },
        { x: 11, h: 22 },
        { x: 13, h: 21 },
        { x: 33, h: 21 },
        { x: 35, h: 22 },
        { x: 37, h: 19 },
      ];
      for (const l of locsBack) {
        hpx(l.x, 11, 2, l.h, l.x % 4 === 1 ? 'dark' : 'mid');
        hpx(l.x, 11 + l.h - 2, 2, 2, 'deep');
        if (l.x === 11 || l.x === 35) {
          px(l.x, 11 + l.h - 4, 2, 1, cuffCol);
          px(l.x, 11 + l.h - 4, 1, 1, cuffHi);
        }
      }
    } else if (hairStyle === 'twists') {
      hpx(12, 5, 24, 7, 'dark');
      hpx(14, 4, 20, 2, 'mid');
      for (const tx of [10, 12, 14, 32, 34, 36]) {
        const len = tx === 10 || tx === 36 ? 17 : 20;
        for (let ty = 12; ty < 12 + len; ty += 2) {
          hpx(tx, ty, 2, 1, (ty + tx) % 4 === 0 ? 'mid' : 'dark');
          hpx(tx, ty + 1, 2, 1, (ty + tx) % 4 === 0 ? 'deep' : 'mid');
        }
        px(tx, 12 + len - 2, 2, 1, cuffCol);
      }
    } else if (hairStyle === 'bob') {
      hpx(11, 6, 26, 20, 'dark');
      hpx(9, 10, 30, 14, 'dark');
      hpx(10, 22, 28, 4, 'deep');
      hpx(11, 9, 3, 15, 'mid');
      hpx(34, 9, 3, 15, 'mid');
      hpx(12, 13, 1, 7, 'hi');
      hpx(35, 13, 1, 7, 'hi');
    } else if (hairStyle === 'long') {
      hpx(9, 6, 30, 28, 'dark');
      hpx(8, 12, 32, 20, 'dark');
      hpx(10, 29, 28, 6, 'deep');
      hpx(10, 9, 4, 23, 'mid');
      hpx(34, 9, 4, 23, 'mid');
      hpx(11, 14, 2, 12, 'hi');
      hpx(35, 14, 2, 12, 'hi');
      // Layered tips
      hpx(8, 32, 3, 2, 'dark');
      hpx(37, 32, 3, 2, 'dark');
    } else if (hairStyle === 'ponytail') {
      hpx(19, 1, 10, 5, 'dark');
      hpx(21, 1, 6, 2, 'mid');
      px(20, 5, 8, 2, cuffCol);
      px(21, 5, 6, 1, cuffHi);
      // Curved flowing tail
      hpx(29, 4, 7, 4, 'dark');
      hpx(32, 7, 6, 12, 'dark');
      hpx(33, 18, 5, 7, 'deep');
      hpx(33, 7, 2, 11, 'mid');
      hpx(34, 9, 1, 6, 'hi');
    } else if (hairStyle === 'puff') {
      hpx(11, 1, 12, 10, 'dark');
      hpx(25, 1, 12, 10, 'dark');
      hpx(10, 3, 14, 6, 'dark');
      hpx(24, 3, 14, 6, 'dark');
      hpx(13, 2, 5, 3, 'mid');
      hpx(28, 2, 5, 3, 'mid');
      hpx(14, 2, 2, 1, 'hi');
      hpx(29, 2, 2, 1, 'hi');
      // Twin ties
      px(17, 9, 4, 1, cuffCol);
      px(27, 9, 4, 1, cuffCol);
    } else if (hairStyle === 'buns') {
      hpx(10, 2, 9, 8, 'dark');
      hpx(9, 4, 11, 4, 'dark');
      hpx(29, 2, 9, 8, 'dark');
      hpx(28, 4, 11, 4, 'dark');
      hpx(12, 3, 4, 2, 'mid');
      hpx(31, 3, 4, 2, 'mid');
      hpx(13, 3, 2, 1, 'hi');
      hpx(32, 3, 2, 1, 'hi');
      px(13, 9, 5, 1, cuffCol);
      px(30, 9, 5, 1, cuffCol);
    } else if (hairStyle === 'curly') {
      hpx(9, 3, 30, 12, 'dark');
      hpx(6, 7, 36, 18, 'dark');
      hpx(7, 23, 34, 8, 'deep');
      // Defined ringlet clusters framing sides
      const ringlets: Array<[number, number]> = [
        [7, 9], [6, 14], [7, 19], [8, 24], [10, 28],
        [37, 9], [38, 14], [37, 19], [36, 24], [34, 28],
        [14, 3], [22, 2], [30, 3],
      ];
      for (const [rx, ry] of ringlets) {
        hpx(rx, ry, 4, 4, 'mid');
        hpx(rx + 1, ry, 2, 1, 'hi');
        hpx(rx + 1, ry + 3, 2, 1, 'deep');
      }
    } else if (hairStyle === 'shag') {
      hpx(11, 4, 26, 10, 'dark');
      hpx(9, 10, 30, 16, 'dark');
      hpx(10, 23, 5, 5, 'deep');
      hpx(33, 23, 5, 5, 'deep');
      hpx(11, 13, 3, 10, 'mid');
      hpx(34, 13, 3, 10, 'mid');
      hpx(12, 26, 3, 2, 'mid');
      hpx(33, 26, 3, 2, 'mid');
    } else if (hairStyle === 'mullet') {
      // Shaggy back party flowing past ears & neck
      hpx(12, 14, 5, 13, 'dark');
      hpx(31, 14, 5, 13, 'dark');
      hpx(14, 24, 20, 6, 'deep');
      hpx(11, 20, 3, 8, 'mid');
      hpx(34, 20, 3, 8, 'mid');
      hpx(15, 29, 4, 2, 'dark');
      hpx(29, 29, 4, 2, 'dark');
    }

    // Ears
    px(12, 18, 3, 6, sShade);
    px(33, 18, 3, 6, sShade);
    px(13, 19, 1, 4, sMain);
    px(34, 19, 1, 4, sMain);

    // Subtle gold/silver earrings
    if (earrings && !dead) {
      const eCol = inPrison ? '#7f8088' : '#d6a754';
      const eHi = inPrison ? '#a8aab2' : '#f0d28c';
      px(12, 23, 2, 2, eCol);
      px(34, 23, 2, 2, eCol);
      px(12, 23, 1, 1, eHi);
      px(34, 23, 1, 1, eHi);
    }

    // Head base
    px(15, 10, 18, 19, sMain);
    px(17, 29, 14, 2, sShade);
    px(18, 8, 12, 2, sMain);
    px(15, 17, 2, 11, sShade);
    px(31, 19, 2, 9, sShade);
    px(18, 12, 12, 3, sLight);
    px(17, 22, 3, 2, sLight);
    px(28, 22, 3, 2, sLight);
    px(20, 28, 8, 1, sDeep);

    // ---------------- FRONT HAIR STYLES ----------------
    if (hairStyle === 'waves') {
      hpx(17, 5, 14, 3, 'dark');
      hpx(15, 7, 18, 6, 'dark');
      hpx(15, 13, 2, 4, 'deep');
      hpx(31, 13, 2, 4, 'deep');
      // Crisp 360 wave ridges
      hpx(17, 6, 14, 1, 'hi');
      hpx(16, 8, 16, 1, 'mid');
      hpx(15, 10, 18, 1, 'mid');
      hpx(16, 12, 16, 1, 'mid');
      // Sharp lineup border
      px(17, 13, 14, 1, sShade);
    } else if (hairStyle === 'fade') {
      hpx(17, 4, 14, 2, 'hi');
      hpx(15, 6, 18, 5, 'dark');
      hpx(16, 7, 16, 2, 'mid');
      // Multi-step skin fade gradient on temples
      hpx(15, 11, 2, 2, 'dark');
      hpx(31, 11, 2, 2, 'dark');
      hpx(15, 13, 2, 2, 'fade');
      hpx(31, 13, 2, 2, 'fade');
      px(15, 15, 1, 2, sShade);
      px(32, 15, 1, 2, sShade);
      // Razor forehead lineup
      hpx(17, 11, 14, 1, 'deep');
      px(17, 12, 14, 1, sShade);
    } else if (hairStyle === 'taper') {
      hpx(17, 5, 14, 2, 'mid');
      hpx(15, 6, 18, 6, 'dark');
      // Textured curly crown top
      hpx(17, 6, 3, 2, 'hi');
      hpx(22, 5, 4, 2, 'hi');
      hpx(27, 6, 3, 2, 'mid');
      hpx(16, 9, 16, 1, 'mid');
      // Temple taper & clean sideburns
      hpx(15, 12, 2, 3, 'fade');
      hpx(31, 12, 2, 3, 'fade');
      hpx(15, 15, 1, 2, 'dark');
      hpx(32, 15, 1, 2, 'dark');
    } else if (hairStyle === 'hightop') {
      hpx(16, 1, 16, 2, 'mid');
      hpx(15, 2, 18, 9, 'dark');
      hpx(17, 3, 14, 1, 'hi');
      hpx(16, 6, 16, 1, 'mid');
      hpx(15, 10, 18, 1, 'deep');
      // Faded box sides
      hpx(15, 11, 2, 2, 'fade');
      hpx(31, 11, 2, 2, 'fade');
      px(15, 13, 2, 2, sShade);
      px(31, 13, 2, 2, sShade);
    } else if (hairStyle === 'edgar') {
      // Sculpted straight-across textured fringe crop (Edgar cut)
      hpx(16, 4, 16, 2, 'mid');
      hpx(14, 6, 20, 7, 'dark');
      // Choppy crown texture
      hpx(16, 6, 3, 2, 'hi');
      hpx(21, 5, 3, 2, 'hi');
      hpx(27, 6, 4, 2, 'mid');
      // Signature razor-straight blunt bangs
      hpx(15, 12, 18, 2, 'dark');
      hpx(16, 12, 16, 1, 'deep');
      px(15, 14, 18, 1, sShade);
      // High skin-fade sides
      hpx(15, 14, 1, 2, 'fade');
      hpx(32, 14, 1, 2, 'fade');
    } else if (hairStyle === 'mohawk') {
      // Faded sides with sculpted burst-hawk center strip
      hpx(15, 10, 4, 3, 'fade');
      hpx(29, 10, 4, 3, 'fade');
      px(15, 13, 2, 2, sShade);
      px(31, 13, 2, 2, sShade);
      // Center crest spikes
      hpx(19, 4, 10, 9, 'dark');
      hpx(20, 1, 8, 4, 'dark');
      hpx(22, 0, 4, 2, 'hi');
      hpx(20, 3, 3, 2, 'mid');
      hpx(25, 3, 3, 2, 'mid');
      hpx(21, 7, 6, 2, 'mid');
      hpx(19, 11, 10, 1, 'deep');
    } else if (hairStyle === 'mullet') {
      // Textured short crop on top + clean sides
      hpx(15, 6, 18, 6, 'dark');
      hpx(17, 5, 14, 2, 'mid');
      hpx(16, 8, 4, 2, 'hi');
      hpx(23, 7, 5, 2, 'hi');
      // Tapered temples above back flow
      hpx(15, 12, 2, 2, 'fade');
      hpx(31, 12, 2, 2, 'fade');
    } else if (hairStyle === 'cornrows') {
      hpx(15, 6, 18, 7, 'dark');
      // Sculpted parallel stitch rows
      for (let cx = 17; cx <= 29; cx += 3) {
        px(cx, 7, 1, 6, sShade);
        hpx(cx + 1, 7, 1, 6, 'mid');
        hpx(cx + 1, 8, 1, 2, 'hi');
      }
      // Hanging back braids with cuffs
      for (const bx of [12, 14, 32, 34]) {
        hpx(bx, 13, 2, 14, bx % 4 === 0 ? 'dark' : 'mid');
        px(bx, 25, 2, 1, cuffCol);
      }
    } else if (hairStyle === 'long') {
      hpx(13, 5, 22, 6, 'dark');
      hpx(15, 6, 18, 2, 'mid');
      // Center part highlight
      px(23, 6, 2, 4, sShade);
      hpx(16, 9, 7, 3, 'dark');
      hpx(25, 9, 7, 3, 'dark');
      hpx(13, 10, 3, 20, 'dark');
      hpx(32, 10, 3, 20, 'dark');
      hpx(14, 12, 1, 15, 'hi');
      hpx(33, 12, 1, 15, 'hi');
    } else if (hairStyle === 'braids') {
      hpx(15, 6, 18, 6, 'dark');
      hpx(17, 5, 14, 2, 'mid');
      // Box part lines
      px(19, 7, 1, 5, sShade);
      px(24, 7, 1, 5, sShade);
      px(28, 7, 1, 5, sShade);
      for (const bx of [12, 14, 32, 34]) {
        hpx(bx, 12, 2, 17, bx % 4 === 0 ? 'dark' : 'mid');
        for (let py = 14; py < 28; py += 3) {
          hpx(bx, py, 2, 1, 'deep');
        }
        px(bx, 27, 2, 2, cuffCol);
        px(bx, 27, 1, 1, cuffHi);
      }
    } else if (hairStyle === 'twists') {
      hpx(15, 6, 18, 6, 'dark');
      hpx(17, 5, 14, 2, 'mid');
      px(19, 7, 1, 4, sShade);
      px(24, 7, 1, 4, sShade);
      px(29, 7, 1, 4, sShade);
      // Front face-framing twist strands
      for (const tx of [14, 32]) {
        for (let ty = 12; ty < 25; ty += 2) {
          hpx(tx, ty, 2, 1, ty % 4 === 0 ? 'hi' : 'dark');
          hpx(tx, ty + 1, 2, 1, 'mid');
        }
      }
    } else if (hairStyle === 'bald') {
      px(18, 8, 12, 2, sLight);
      px(20, 10, 8, 1, sLight);
      px(21, 9, 4, 1, shiftHex(sLight, 14));
    } else if (hairStyle === 'afro') {
      hpx(15, 8, 18, 4, 'dark');
      hpx(16, 11, 16, 1, 'mid');
      hpx(19, 9, 10, 1, 'hi');
    } else if (hairStyle === 'locs') {
      hpx(15, 7, 18, 5, 'dark');
      hpx(17, 9, 14, 1, 'hi');
      px(20, 7, 1, 4, sShade);
      px(27, 7, 1, 4, sShade);
      // Two front-side locs framing cheekbones
      hpx(14, 11, 2, 15, 'mid');
      hpx(32, 11, 2, 15, 'mid');
      px(14, 24, 2, 1, cuffCol);
      px(32, 24, 2, 1, cuffCol);
    } else if (hairStyle === 'buzz') {
      hpx(17, 6, 14, 2, 'fade');
      hpx(15, 8, 18, 4, 'fade');
      // Subtle stipple crown sheen
      hpx(18, 7, 12, 1, 'mid');
      hpx(16, 10, 16, 1, 'dark');
      hpx(15, 12, 1, 3, 'fade');
      hpx(32, 12, 1, 3, 'fade');
      px(17, 12, 14, 1, sShade);
    } else if (hairStyle === 'slick') {
      hpx(14, 6, 20, 6, 'dark');
      hpx(16, 5, 16, 2, 'hi');
      // Sharp side part
      px(20, 6, 1, 4, sShade);
      hpx(21, 7, 12, 1, 'mid');
      hpx(15, 11, 18, 1, 'mid');
      hpx(14, 12, 2, 4, 'deep');
      hpx(32, 12, 2, 4, 'deep');
    } else if (hairStyle === 'bob') {
      hpx(13, 5, 22, 6, 'dark');
      hpx(15, 6, 18, 2, 'mid');
      hpx(13, 10, 4, 15, 'dark');
      hpx(31, 10, 4, 15, 'dark');
      hpx(14, 11, 1, 10, 'hi');
      hpx(33, 11, 1, 10, 'hi');
      // Soft side-swept bangs
      hpx(15, 10, 18, 2, 'dark');
      hpx(16, 12, 6, 1, 'mid');
      hpx(27, 12, 5, 1, 'dark');
    } else if (hairStyle === 'ponytail') {
      hpx(15, 6, 18, 5, 'dark');
      hpx(17, 5, 14, 2, 'mid');
      hpx(16, 8, 16, 1, 'hi');
      hpx(15, 11, 2, 3, 'dark');
      hpx(31, 11, 2, 3, 'dark');
    } else if (hairStyle === 'puff') {
      hpx(15, 6, 18, 6, 'dark');
      hpx(16, 7, 16, 2, 'mid');
      px(23, 7, 2, 4, sShade);
      hpx(15, 11, 2, 3, 'dark');
      hpx(31, 11, 2, 3, 'dark');
    } else if (hairStyle === 'buns') {
      hpx(15, 6, 18, 6, 'dark');
      hpx(16, 7, 16, 2, 'mid');
      px(23, 6, 2, 5, sShade);
      hpx(15, 11, 2, 3, 'dark');
      hpx(31, 11, 2, 3, 'dark');
      // Glossy crown baby hairs
      hpx(18, 11, 3, 1, 'mid');
      hpx(27, 11, 3, 1, 'mid');
    } else if (hairStyle === 'pixie') {
      // Chic short crop with swept feathered bangs
      hpx(16, 5, 16, 3, 'dark');
      hpx(14, 7, 20, 6, 'dark');
      hpx(17, 6, 14, 2, 'mid');
      hpx(15, 11, 12, 2, 'dark');
      hpx(15, 13, 6, 1, 'mid');
      hpx(14, 12, 2, 6, 'deep');
      hpx(32, 12, 2, 4, 'deep');
      hpx(18, 8, 6, 1, 'hi');
    } else if (hairStyle === 'curly') {
      hpx(14, 6, 20, 6, 'dark');
      hpx(15, 7, 18, 2, 'mid');
      hpx(17, 6, 5, 2, 'hi');
      hpx(26, 6, 5, 2, 'hi');
      // Curly tendrils framing forehead corners
      hpx(14, 11, 3, 5, 'mid');
      hpx(31, 11, 3, 5, 'mid');
      hpx(16, 11, 2, 2, 'dark');
      hpx(30, 11, 2, 2, 'dark');
    } else if (hairStyle === 'shag') {
      // Wolf/shag layered bangs & feathered cheek framing
      hpx(14, 5, 20, 7, 'dark');
      hpx(16, 6, 16, 2, 'mid');
      hpx(14, 10, 3, 12, 'dark');
      hpx(31, 10, 3, 12, 'dark');
      // Curtain bangs split in middle
      hpx(15, 11, 7, 3, 'dark');
      hpx(26, 11, 7, 3, 'dark');
      hpx(17, 12, 3, 1, 'hi');
      hpx(28, 12, 3, 1, 'hi');
    }

    // Gang forehead bandana
    if (bandanaColor && !inPrison) {
      const bc = dead ? '#4d4a54' : bandanaColor;
      px(14, 13, 20, 3, bc);
      px(15, 13, 18, 1, shiftHex(bc, 22));
      px(18, 14, 2, 1, '#ebe9e1');
      px(24, 13, 2, 1, '#ebe9e1');
      px(29, 14, 2, 1, '#ebe9e1');
      px(34, 14, 3, 2, shiftHex(bc, -18));
      px(36, 16, 2, 3, shiftHex(bc, -34));
    }

    // Aging forehead / eye lines
    if (age >= 38) {
      px(19, 16, 10, 1, sShade);
    }
    if (age >= 50) {
      px(18, 22, 1, 3, sDeep);
      px(29, 22, 1, 3, sDeep);
    }

    // Eyebrows (slightly sleeker for women)
    if (gender === 'woman') {
      px(17, 17, 4, 1, browCol);
      px(27, 17, 4, 1, browCol);
    } else {
      px(17, 17, 5, 1, browCol);
      px(26, 17, 5, 1, browCol);
    }

    // Eyes
    if (dead) {
      px(18, 19, 1, 1, '#a09ea8');
      px(20, 19, 1, 1, '#a09ea8');
      px(19, 20, 1, 1, '#a09ea8');
      px(18, 21, 1, 1, '#a09ea8');
      px(20, 21, 1, 1, '#a09ea8');

      px(27, 19, 1, 1, '#a09ea8');
      px(29, 19, 1, 1, '#a09ea8');
      px(28, 20, 1, 1, '#a09ea8');
      px(27, 21, 1, 1, '#a09ea8');
      px(29, 21, 1, 1, '#a09ea8');
    } else {
      px(17, 19, 5, 3, '#e8e6e0');
      px(26, 19, 5, 3, '#e8e6e0');
      const eyeShift = hash % 2 === 0 ? 2 : 1;
      px(17 + eyeShift, 19, 2, 3, '#141216');
      px(26 + eyeShift, 19, 2, 3, '#141216');
      px(17 + eyeShift, 19, 1, 1, '#ffffff');
      px(26 + eyeShift, 19, 1, 1, '#ffffff');
      if (gender === 'woman') {
        px(16, 19, 1, 1, '#171414');
        px(31, 19, 1, 1, '#171414');
      }
    }

    // Glasses overlay
    if (glasses && !dead) {
      px(16, 18, 7, 1, '#111115');
      px(16, 22, 7, 1, '#111115');
      px(16, 18, 1, 5, '#111115');
      px(22, 18, 1, 5, '#111115');
      px(25, 18, 7, 1, '#111115');
      px(25, 22, 7, 1, '#111115');
      px(25, 18, 1, 5, '#111115');
      px(31, 18, 1, 5, '#111115');
      px(23, 19, 2, 1, '#111115');
      px(17, 19, 1, 1, '#79a8d6');
      px(26, 19, 1, 1, '#79a8d6');
    }

    // Nose
    px(23, 20, 2, 4, sShade);
    px(22, 23, 4, 1, sDeep);

    // Optional minimal neck/cheek street tattoo
    if (tattoo && !dead) {
      px(21, 30, 2, 3, '#222b38');
      px(22, 31, 2, 1, '#2b384a');
      px(17, 23, 1, 2, '#1f2836');
    }

    // Facial Hair — strictly NEVER render on women
    if (gender !== 'woman') {
      if (facialHair === 'stubble') {
        px(17, 26, 14, 3, sDeep);
        px(18, 28, 12, 1, fHairCol);
      } else if (facialHair === 'mustache') {
        px(20, 25, 8, 1, fHairCol);
        px(19, 26, 2, 1, fHairCol);
        px(27, 26, 2, 1, fHairCol);
      } else if (facialHair === 'goatee') {
        px(20, 25, 8, 1, fHairCol);
        px(21, 28, 6, 2, fHairCol);
      } else if (facialHair === 'beard') {
        px(16, 24, 2, 5, fHairCol);
        px(30, 24, 2, 5, fHairCol);
        px(17, 27, 14, 3, fHairCol);
        px(20, 25, 8, 1, fHairCol);
        px(19, 28, 10, 1, shiftHex(fHairCol, 18));
      }
    }

    // Mouth
    if (dead) {
      px(21, 26, 6, 1, '#3d3b42');
    } else if (gender === 'woman') {
      px(21, 26, 6, 1, '#8c4b4b');
      px(22, 27, 4, 1, '#b56e6e');
    } else {
      px(20, 26, 8, 1, sDeep);
      if (hash % 3 === 0) px(22, 26, 4, 1, '#b8ab9e');
    }

    // Fresh bruises
    if (bruises > 0 && !dead) {
      px(16, 22, 4, 2, 'rgba(96, 62, 130, 0.72)');
      if (bruises >= 2) px(28, 23, 3, 2, 'rgba(96, 62, 130, 0.72)');
    }

    // Permanent scars
    if (scars > 0) {
      px(28, 16, 1, 2, '#b23a3a');
      px(29, 22, 1, 3, '#c87777');
      if (scars >= 2) {
        px(17, 22, 3, 1, '#b23a3a');
        px(18, 23, 1, 3, '#c87777');
      }
      if (scars >= 3) {
        px(21, 14, 1, 3, '#b23a3a');
      }
    }

    // Solitary confinement dim steel cell bars overlay
    if (solitary && !dead) {
      ctx.fillStyle = 'rgba(8, 8, 12, 0.42)';
      ctx.fillRect(1, 1, S - 2, S - 2);
      for (const bx of [6, 15, 24, 33, 41]) {
        px(bx, 1, 2, S - 2, '#1f232c');
        px(bx, 1, 1, S - 2, '#3a4152');
      }
      px(1, 11, S - 2, 2, '#222630');
      px(1, 35, S - 2, 2, '#222630');
    }
  }, [skinTone, gender, hairStyle, hairColor, hairDyed, facialHair, bandanaColor, scars, bruises, age, inPrison, suit, glasses, earrings, goldChain, tattoo, solitary, shirtColor, dead, seed]);

  return (
    <canvas
      ref={canvasRef}
      width={48}
      height={48}
      style={{ width: size, height: size }}
      className={`pixelated shrink-0 border border-[#262632] bg-[#111115] ${className}`}
      aria-label="Character pixel portrait"
    />
  );
};
