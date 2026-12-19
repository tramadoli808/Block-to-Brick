import React, { useEffect, useRef } from 'react';
import type { FacialHair, Gender, HairStyle } from '../game/types';

function shiftHex(hex: string, amt: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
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
  hairColor = '#171414',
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
      // Subtle pixel corner sheen
      px(2, 2, 10, 1, shiftHex(bg, 14));
      px(2, 2, 1, 8, shiftHex(bg, 14));
    }

    const sMain = dead ? '#706e76' : skinTone;
    const sLight = dead ? '#83818a' : shiftHex(skinTone, 20);
    const sShade = dead ? '#525058' : shiftHex(skinTone, -24);
    const sDeep = dead ? '#3d3b42' : shiftHex(skinTone, -44);

    const baseHair = !hairDyed && age >= 60 ? '#7f8088' : hairColor || '#171414';
    const hDark = dead ? '#29292f' : baseHair;
    const hMid = dead ? '#3c3c44' : shiftHex(baseHair, 24);
    const hGray = !hairDyed && age >= 46 && age < 60 ? '#7b7c84' : shiftHex(baseHair, 42);
    const fHairCol = !hairDyed && age >= 60 ? '#7f8088' : hairDyed ? '#1b1818' : baseHair;

    // Outfit / Torso (jumpsuit vs suit vs hoodie)
    if (inPrison) {
      px(7, 36, 34, 12, '#c86a2b');
      px(10, 33, 28, 3, '#c86a2b');
      px(7, 39, 6, 9, '#9f521e');
      px(35, 39, 6, 9, '#9f521e');
      // V-neck collar & white tee underneath
      px(18, 33, 12, 4, '#d8d4c8');
      px(20, 37, 8, 2, '#d8d4c8');
      // Subtle county stripes
      px(9, 43, 30, 1, '#8c4417');
      px(29, 39, 5, 2, '#1f1b18');
    } else if (suit) {
      px(7, 36, 34, 12, '#1c2029');
      px(10, 33, 28, 3, '#1c2029');
      // White dress shirt & tie
      px(19, 33, 10, 15, '#dad7cf');
      px(22, 35, 4, 13, bandanaColor ?? '#4a7ba7');
      px(23, 35, 2, 13, shiftHex(bandanaColor ?? '#4a7ba7', 16));
      // Lapels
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
      // Drawstring detail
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

    // Back hair volume
    if (hairStyle === 'afro') {
      px(8, 5, 32, 16, hDark);
      px(6, 9, 36, 10, hDark);
      px(10, 3, 28, 4, hDark);
      px(12, 6, 22, 6, hMid);
      px(15, 4, 6, 2, hGray);
    } else if (hairStyle === 'locs') {
      for (const lx of [10, 12, 34, 36]) {
        px(lx, 12, 2, 19, lx % 4 === 0 ? hDark : hMid);
        px(lx, 30, 2, 1, '#8d7a55');
      }
      px(12, 5, 24, 7, hDark);
    } else if (hairStyle === 'bob') {
      px(10, 8, 28, 19, hDark);
      px(11, 10, 3, 18, hMid);
      px(34, 10, 3, 18, hMid);
    } else if (hairStyle === 'long') {
      px(9, 7, 30, 27, hDark);
      px(10, 10, 4, 24, hMid);
      px(34, 10, 4, 24, hMid);
      px(12, 32, 24, 3, hDark);
    } else if (hairStyle === 'ponytail') {
      px(20, 1, 8, 5, hDark);
      px(21, 5, 6, 2, '#9c8b68');
      px(32, 4, 5, 16, hDark);
      px(33, 6, 2, 12, hMid);
    } else if (hairStyle === 'puff') {
      px(12, 1, 12, 10, hDark);
      px(24, 1, 12, 10, hDark);
      px(14, 3, 4, 4, hMid);
      px(28, 3, 4, 4, hMid);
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
    // Depth shading
    px(15, 17, 2, 11, sShade);
    px(31, 19, 2, 9, sShade);
    px(18, 12, 12, 3, sLight);
    px(17, 22, 3, 2, sLight);
    px(28, 22, 3, 2, sLight);
    px(20, 28, 8, 1, sDeep);

    // Hair styles
    if (hairStyle === 'waves') {
      px(15, 8, 18, 5, hDark);
      px(17, 6, 14, 3, hDark);
      px(15, 13, 2, 4, hDark);
      px(31, 13, 2, 4, hDark);
      px(17, 8, 14, 1, hMid);
      px(16, 10, 16, 1, hMid);
      px(18, 12, 12, 1, hMid);
    } else if (hairStyle === 'fade') {
      px(15, 6, 18, 5, hDark);
      px(17, 5, 14, 2, hGray);
      px(15, 11, 2, 3, shiftHex(hDark, 28));
      px(31, 11, 2, 3, shiftHex(hDark, 28));
      px(15, 14, 1, 2, sShade);
      px(32, 14, 1, 2, sShade);
      px(16, 8, 16, 1, hMid);
    } else if (hairStyle === 'taper') {
      px(15, 7, 18, 5, hDark);
      px(16, 6, 16, 2, hMid);
      px(15, 12, 1, 4, shiftHex(hDark, 28));
      px(32, 12, 1, 4, shiftHex(hDark, 28));
      px(18, 9, 12, 1, hGray);
    } else if (hairStyle === 'hightop') {
      px(15, 2, 18, 9, hDark);
      px(16, 1, 16, 2, hMid);
      px(15, 11, 2, 3, sShade);
      px(31, 11, 2, 3, sShade);
      px(17, 4, 14, 1, hGray);
    } else if (hairStyle === 'cornrows') {
      px(15, 7, 18, 6, hDark);
      for (let cx = 17; cx <= 29; cx += 3) {
        px(cx, 7, 1, 6, sShade);
        px(cx + 1, 7, 1, 5, hMid);
      }
      for (const bx of [13, 33]) {
        px(bx, 13, 2, 13, hDark);
      }
    } else if (hairStyle === 'long') {
      px(13, 6, 22, 6, hDark);
      px(15, 7, 18, 2, hMid);
      px(13, 11, 3, 18, hDark);
      px(32, 11, 3, 18, hDark);
      px(16, 10, 16, 2, hDark);
      px(14, 12, 1, 14, hGray);
      px(33, 12, 1, 14, hGray);
    } else if (hairStyle === 'braids') {
      px(15, 7, 18, 5, hDark);
      px(17, 6, 14, 2, hMid);
      for (const bx of [12, 14, 32, 34]) {
        px(bx, 13, 2, 16, bx % 4 === 0 ? hDark : hMid);
        px(bx, 28, 2, 1, dead ? '#5b5862' : '#9c8b68');
      }
      px(18, 7, 1, 5, sShade);
      px(23, 7, 1, 5, sShade);
      px(28, 7, 1, 5, sShade);
    } else if (hairStyle === 'bald') {
      px(19, 8, 10, 2, sLight);
      px(21, 10, 6, 1, sLight);
    } else if (hairStyle === 'afro') {
      px(15, 8, 18, 4, hDark);
      px(16, 11, 16, 1, hMid);
    } else if (hairStyle === 'locs') {
      px(15, 8, 18, 4, hDark);
      px(17, 10, 14, 1, hGray);
    } else if (hairStyle === 'buzz') {
      px(15, 8, 18, 4, hMid);
      px(17, 7, 14, 2, hDark);
      px(15, 12, 1, 3, hMid);
      px(32, 12, 1, 3, hMid);
    } else if (hairStyle === 'slick') {
      px(14, 7, 20, 5, hDark);
      px(16, 6, 16, 2, hGray);
      px(15, 12, 17, 1, hMid);
      px(14, 12, 2, 4, hDark);
      px(32, 12, 2, 4, hDark);
    } else if (hairStyle === 'bob') {
      px(13, 6, 22, 6, hDark);
      px(15, 7, 18, 2, hMid);
      px(13, 11, 4, 14, hDark);
      px(31, 11, 4, 14, hDark);
      px(14, 11, 1, 10, hGray);
      px(33, 11, 1, 10, hGray);
      px(15, 11, 18, 2, hDark);
    } else if (hairStyle === 'ponytail') {
      px(15, 7, 18, 5, hDark);
      px(17, 6, 14, 2, hMid);
      px(15, 11, 2, 3, hDark);
      px(31, 11, 2, 3, hDark);
      px(16, 9, 16, 1, hGray);
    } else if (hairStyle === 'puff') {
      px(15, 7, 18, 5, hDark);
      px(16, 8, 16, 2, hMid);
      px(15, 12, 2, 2, hDark);
      px(31, 12, 2, 2, hDark);
    }

    // Gang forehead bandana
    if (bandanaColor && !inPrison) {
      const bc = dead ? '#4d4a54' : bandanaColor;
      px(14, 13, 20, 3, bc);
      px(15, 13, 18, 1, shiftHex(bc, 22));
      px(18, 14, 2, 1, '#ebe9e1');
      px(24, 13, 2, 1, '#ebe9e1');
      px(29, 14, 2, 1, '#ebe9e1');
      // Knot tail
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
      px(17, 17, 4, 1, hDark);
      px(27, 17, 4, 1, hDark);
    } else {
      px(17, 17, 5, 1, hDark);
      px(26, 17, 5, 1, hDark);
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

    // Fresh bruises (from recent fights)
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
