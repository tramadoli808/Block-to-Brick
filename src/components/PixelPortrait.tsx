import React, { useEffect, useRef } from 'react';
import { getHairColorEntry } from '../game/data';
import {
  compressGridToSpans,
  createEmptyHairGrid,
  getBuiltInHairOverride,
  getCustomFacialHairById,
  getCustomHairStyleById,
  isCustomFacialHairId,
  isCustomHairStyleId,
  type HairPixelSpan,
  type HairToneRole,
} from '../game/customHairs';
import {
  compressOutfitGridToSpans,
  createEmptyOutfitGrid,
  getCustomOutfitById,
  isCustomOutfitId,
  type OutfitPixelSpan,
  type OutfitToneValue,
} from '../game/customOutfits';
import type {
  BrowStyle,
  EyeExpression,
  FacialHair,
  GangAccessory,
  Gender,
  GrudgeTag,
  HairStyle,
  IrisToneId,
  MouthExpression,
  NpcTrait,
  OutfitStyle,
} from '../game/types';

export type { BrowStyle, EyeExpression, IrisToneId, MouthExpression };

type HairPxFn = (x: number, y: number, w: number, h: number, tone?: HairToneRole) => void;
type RawPxFn = (x: number, y: number, w: number, h: number, col: string) => void;

function drawBuiltInBackHair(
  hairStyle: HairStyle,
  wearingCap: boolean,
  hpx: HairPxFn,
  px: RawPxFn,
  cuffCol: string,
  cuffHi: string
): void {
  if (hairStyle === 'afro' && !wearingCap) {
    hpx(10, 2, 28, 3, 'dark');
    hpx(7, 5, 34, 15, 'dark');
    hpx(5, 9, 38, 10, 'dark');
    hpx(6, 17, 36, 4, 'deep');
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
    hpx(8, 32, 3, 2, 'dark');
    hpx(37, 32, 3, 2, 'dark');
  } else if (hairStyle === 'ponytail' && !wearingCap) {
    hpx(19, 1, 10, 5, 'dark');
    hpx(21, 1, 6, 2, 'mid');
    px(20, 5, 8, 2, cuffCol);
    px(21, 5, 6, 1, cuffHi);
    hpx(29, 4, 7, 4, 'dark');
    hpx(32, 7, 6, 12, 'dark');
    hpx(33, 18, 5, 7, 'deep');
    hpx(33, 7, 2, 11, 'mid');
    hpx(34, 9, 1, 6, 'hi');
  } else if (hairStyle === 'puff' && !wearingCap) {
    hpx(11, 1, 12, 10, 'dark');
    hpx(25, 1, 12, 10, 'dark');
    hpx(10, 3, 14, 6, 'dark');
    hpx(24, 3, 14, 6, 'dark');
    hpx(13, 2, 5, 3, 'mid');
    hpx(28, 2, 5, 3, 'mid');
    hpx(14, 2, 2, 1, 'hi');
    hpx(29, 2, 2, 1, 'hi');
    px(17, 9, 4, 1, cuffCol);
    px(27, 9, 4, 1, cuffCol);
  } else if (hairStyle === 'buns' && !wearingCap) {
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
    hpx(12, 14, 5, 13, 'dark');
    hpx(31, 14, 5, 13, 'dark');
    hpx(14, 24, 20, 6, 'deep');
    hpx(11, 20, 3, 8, 'mid');
    hpx(34, 20, 3, 8, 'mid');
    hpx(15, 29, 4, 2, 'dark');
    hpx(29, 29, 4, 2, 'dark');
  }
}

function drawBuiltInFrontHair(
  hairStyle: HairStyle,
  wearingCap: boolean,
  hpx: HairPxFn,
  px: RawPxFn,
  sShade: string,
  sLight: string,
  cuffCol: string,
  cuffHi: string,
  shiftHexFn: (hex: string, amt: number) => string
): void {
  if (hairStyle === 'waves') {
    hpx(17, 5, 14, 3, 'dark');
    hpx(15, 7, 18, 6, 'dark');
    hpx(15, 13, 2, 4, 'deep');
    hpx(31, 13, 2, 4, 'deep');
    hpx(17, 6, 14, 1, 'hi');
    hpx(16, 8, 16, 1, 'mid');
    hpx(15, 10, 18, 1, 'mid');
    hpx(16, 12, 16, 1, 'mid');
    px(17, 13, 14, 1, sShade);
  } else if (hairStyle === 'fade') {
    hpx(17, 4, 14, 2, 'hi');
    hpx(15, 6, 18, 5, 'dark');
    hpx(16, 7, 16, 2, 'mid');
    hpx(15, 11, 2, 2, 'dark');
    hpx(31, 11, 2, 2, 'dark');
    hpx(15, 13, 2, 2, 'fade');
    hpx(31, 13, 2, 2, 'fade');
    px(15, 15, 1, 2, sShade);
    px(32, 15, 1, 2, sShade);
    hpx(17, 11, 14, 1, 'deep');
    px(17, 12, 14, 1, sShade);
  } else if (hairStyle === 'taper') {
    hpx(17, 5, 14, 2, 'mid');
    hpx(15, 6, 18, 6, 'dark');
    hpx(17, 6, 3, 2, 'hi');
    hpx(22, 5, 4, 2, 'hi');
    hpx(27, 6, 3, 2, 'mid');
    hpx(16, 9, 16, 1, 'mid');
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
    hpx(15, 11, 2, 2, 'fade');
    hpx(31, 11, 2, 2, 'fade');
    px(15, 13, 2, 2, sShade);
    px(31, 13, 2, 2, sShade);
  } else if (hairStyle === 'edgar') {
    hpx(16, 4, 16, 2, 'mid');
    hpx(14, 6, 20, 7, 'dark');
    hpx(16, 6, 3, 2, 'hi');
    hpx(21, 5, 3, 2, 'hi');
    hpx(27, 6, 4, 2, 'mid');
    hpx(15, 12, 18, 2, 'dark');
    hpx(16, 12, 16, 1, 'deep');
    px(15, 14, 18, 1, sShade);
    hpx(15, 14, 1, 2, 'fade');
    hpx(32, 14, 1, 2, 'fade');
  } else if (hairStyle === 'mohawk') {
    hpx(15, 10, 4, 3, 'fade');
    hpx(29, 10, 4, 3, 'fade');
    px(15, 13, 2, 2, sShade);
    px(31, 13, 2, 2, sShade);
    if (!wearingCap) {
      hpx(19, 4, 10, 9, 'dark');
      hpx(20, 1, 8, 4, 'dark');
      hpx(22, 0, 4, 2, 'hi');
      hpx(20, 3, 3, 2, 'mid');
      hpx(25, 3, 3, 2, 'mid');
      hpx(21, 7, 6, 2, 'mid');
      hpx(19, 11, 10, 1, 'deep');
    }
  } else if (hairStyle === 'mullet') {
    hpx(15, 6, 18, 6, 'dark');
    hpx(17, 5, 14, 2, 'mid');
    hpx(16, 8, 4, 2, 'hi');
    hpx(23, 7, 5, 2, 'hi');
    hpx(15, 12, 2, 2, 'fade');
    hpx(31, 12, 2, 2, 'fade');
  } else if (hairStyle === 'cornrows') {
    hpx(15, 6, 18, 7, 'dark');
    for (let cx = 17; cx <= 29; cx += 3) {
      px(cx, 7, 1, 6, sShade);
      hpx(cx + 1, 7, 1, 6, 'mid');
      hpx(cx + 1, 8, 1, 2, 'hi');
    }
    for (const bx of [12, 14, 32, 34]) {
      hpx(bx, 13, 2, 14, bx % 4 === 0 ? 'dark' : 'mid');
      px(bx, 25, 2, 1, cuffCol);
    }
  } else if (hairStyle === 'long') {
    hpx(13, 5, 22, 6, 'dark');
    hpx(15, 6, 18, 2, 'mid');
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
    for (const tx of [14, 32]) {
      for (let ty = 12; ty < 25; ty += 2) {
        hpx(tx, ty, 2, 1, ty % 4 === 0 ? 'hi' : 'dark');
        hpx(tx, ty + 1, 2, 1, 'mid');
      }
    }
  } else if (hairStyle === 'bald') {
    px(18, 8, 12, 2, sLight);
    px(20, 10, 8, 1, sLight);
    px(21, 9, 4, 1, shiftHexFn(sLight, 14));
  } else if (hairStyle === 'afro') {
    hpx(15, 8, 18, 4, 'dark');
    hpx(16, 11, 16, 1, 'mid');
    hpx(19, 9, 10, 1, 'hi');
  } else if (hairStyle === 'locs') {
    hpx(15, 7, 18, 5, 'dark');
    hpx(17, 9, 14, 1, 'hi');
    px(20, 7, 1, 4, sShade);
    px(27, 7, 1, 4, sShade);
    hpx(14, 11, 2, 15, 'mid');
    hpx(32, 11, 2, 15, 'mid');
    px(14, 24, 2, 1, cuffCol);
    px(32, 24, 2, 1, cuffCol);
  } else if (hairStyle === 'buzz') {
    hpx(17, 6, 14, 2, 'fade');
    hpx(15, 8, 18, 4, 'fade');
    hpx(18, 7, 12, 1, 'mid');
    hpx(16, 10, 16, 1, 'dark');
    hpx(15, 12, 1, 3, 'fade');
    hpx(32, 12, 1, 3, 'fade');
    px(17, 12, 14, 1, sShade);
  } else if (hairStyle === 'slick') {
    hpx(14, 6, 20, 6, 'dark');
    hpx(16, 5, 16, 2, 'hi');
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
    hpx(18, 11, 3, 1, 'mid');
    hpx(27, 11, 3, 1, 'mid');
  } else if (hairStyle === 'pixie') {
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
    hpx(14, 11, 3, 5, 'mid');
    hpx(31, 11, 3, 5, 'mid');
    hpx(16, 11, 2, 2, 'dark');
    hpx(30, 11, 2, 2, 'dark');
  } else if (hairStyle === 'shag') {
    hpx(14, 5, 20, 7, 'dark');
    hpx(16, 6, 16, 2, 'mid');
    hpx(14, 10, 3, 12, 'dark');
    hpx(31, 10, 3, 12, 'dark');
    hpx(15, 11, 7, 3, 'dark');
    hpx(26, 11, 7, 3, 'dark');
    hpx(17, 12, 3, 1, 'hi');
    hpx(28, 12, 3, 1, 'hi');
  }
}

export function captureBuiltInHairSpans(hairStyle: HairStyle): {
  backSpans: HairPixelSpan[];
  frontSpans: HairPixelSpan[];
} {
  if (isCustomHairStyleId(hairStyle)) {
    const saved = getCustomHairStyleById(hairStyle);
    if (saved) return { backSpans: saved.backSpans, frontSpans: saved.frontSpans };
  }
  const backGrid = createEmptyHairGrid();
  const frontGrid = createEmptyHairGrid();
  const paintTo =
    (grid: (HairToneRole | null)[][]): HairPxFn =>
    (x, y, w, h, tone = 'dark') => {
      for (let py = y; py < y + h; py++) {
        if (py < 0 || py >= 48) continue;
        for (let px = x; px < x + w; px++) {
          if (px < 0 || px >= 48) continue;
          grid[py][px] = tone;
        }
      }
    };
  const paintAccTo =
    (grid: (HairToneRole | null)[][]): RawPxFn =>
    (x, y, w, h, color) => {
      const role: HairToneRole | null =
        color === '#c9a959' ? 'gold' : color === '#f0d98c' ? 'goldHi' : null;
      if (!role) return;
      for (let py = y; py < y + h; py++) {
        if (py < 0 || py >= 48) continue;
        for (let px = x; px < x + w; px++) {
          if (px < 0 || px >= 48) continue;
          grid[py][px] = role;
        }
      }
    };
  drawBuiltInBackHair(hairStyle, false, paintTo(backGrid), paintAccTo(backGrid), '#c9a959', '#f0d98c');
  drawBuiltInFrontHair(hairStyle, false, paintTo(frontGrid), paintAccTo(frontGrid), '#000', '#000', '#c9a959', '#f0d98c', (s) => s);
  return {
    backSpans: compressGridToSpans(backGrid),
    frontSpans: compressGridToSpans(frontGrid),
  };
}

function drawBuiltInFacialHair(
  facialHair: FacialHair,
  fHairCol: string,
  sMain: string,
  sShade: string,
  dead: boolean,
  px: RawPxFn,
  fpx: HairPxFn,
  shiftHexFn: (hex: string, amt: number) => string,
  lerpHexFn: (a: string, b: string, t: number) => string,
  isCapture = false
): void {
  if (facialHair === 'stubble') {
    const stWash = dead ? '#595760' : lerpHexFn(sMain, fHairCol, 0.2);
    const stDot = dead ? '#413f47' : lerpHexFn(sShade, fHairCol, 0.42);
    const stSoft = dead ? '#4c4a53' : lerpHexFn(sShade, fHairCol, 0.26);

    const plotWash = (x: number, y: number, w: number, h: number) => {
      if (isCapture) fpx(x, y, w, h, 'fade');
      else px(x, y, w, h, stWash);
    };
    const plotSoft = (x: number, y: number, w: number, h: number) => {
      if (isCapture) fpx(x, y, w, h, 'fade');
      else px(x, y, w, h, stSoft);
    };
    const plotDot = (x: number, y: number) => {
      if (isCapture) fpx(x, y, 1, 1, 'deep');
      else px(x, y, 1, 1, stDot);
    };

    plotSoft(16, 24, 1, 2);
    plotSoft(31, 24, 1, 2);
    plotWash(16, 25, 3, 2);
    plotWash(29, 25, 3, 2);
    plotWash(20, 25, 8, 1);
    plotWash(17, 27, 14, 2);
    plotWash(20, 29, 8, 1);

    const flecks: Array<[number, number]> = [
      [16, 23], [31, 23],
      [16, 25], [18, 25], [29, 25], [31, 25],
      [20, 25], [22, 25], [25, 25], [27, 25],
      [17, 26], [19, 26], [28, 26], [30, 26],
      [18, 27], [20, 27], [22, 27], [25, 27], [27, 27], [29, 27],
      [17, 28], [19, 28], [21, 28], [23, 28], [24, 28], [26, 28], [28, 28], [30, 28],
      [20, 29], [22, 29], [25, 29], [27, 29],
    ];
    for (const [fx, fy] of flecks) {
      plotDot(fx, fy);
    }
  } else if (facialHair === 'mustache') {
    fpx(20, 25, 8, 1, 'dark');
    fpx(19, 26, 2, 1, 'dark');
    fpx(27, 26, 2, 1, 'dark');
  } else if (facialHair === 'goatee') {
    fpx(20, 25, 8, 1, 'dark');
    fpx(21, 28, 6, 2, 'dark');
  } else if (facialHair === 'beard') {
    fpx(16, 24, 2, 3, 'dark');
    fpx(30, 24, 2, 3, 'dark');
    fpx(17, 27, 14, 2, 'dark');
    fpx(18, 29, 12, 1, 'dark');
    fpx(20, 25, 8, 1, 'dark');
    if (isCapture) fpx(19, 28, 10, 1, 'mid');
    else px(19, 28, 10, 1, shiftHexFn(fHairCol, 18));
  }
}

export function captureBuiltInFacialSpans(facialHair: FacialHair): HairPixelSpan[] {
  if (isCustomFacialHairId(facialHair)) {
    const saved = getCustomFacialHairById(facialHair);
    if (saved) return saved.spans;
  }
  const grid = createEmptyHairGrid();
  const fpx: HairPxFn = (x, y, w, h, tone = 'dark') => {
    for (let py = y; py < y + h; py++) {
      if (py < 0 || py >= 48) continue;
      for (let px = x; px < x + w; px++) {
        if (px < 0 || px >= 48) continue;
        grid[py][px] = tone;
      }
    }
  };
  const noopPx: RawPxFn = () => {};
  drawBuiltInFacialHair(facialHair, '#141213', '#c4926a', '#9c6f44', false, noopPx, fpx, (s) => s, (s) => s, true);
  return compressGridToSpans(grid);
}

type OutfitPxFn = (x: number, y: number, w: number, h: number, tone: OutfitToneValue) => void;

function drawBuiltInOutfit(
  effOutfit: OutfitStyle,
  setAccent: string | null,
  opx: OutfitPxFn
): void {
  if (effOutfit === 'tee') {
    opx(7, 36, 34, 12, 'base');
    opx(10, 33, 28, 3, 'base');
    opx(7, 39, 6, 9, 'shade');
    opx(35, 39, 6, 9, 'shade');
    opx(17, 33, 14, 2, 'deep');
    opx(18, 35, 12, 2, 'hi');
    opx(19, 34, 10, 2, 'skinShade');
    opx(20, 33, 8, 2, 'skin');
    if (setAccent) {
      opx(29, 40, 4, 1, 'accent');
      opx(18, 36, 12, 1, 'trim');
    }
  } else if (effOutfit === 'tank') {
    opx(7, 36, 34, 12, 'skin');
    opx(10, 33, 28, 3, 'skin');
    opx(7, 39, 4, 9, 'skinShade');
    opx(37, 39, 4, 9, 'skinShade');
    opx(13, 33, 4, 6, 'base');
    opx(31, 33, 4, 6, 'base');
    opx(13, 38, 22, 10, 'base');
    opx(13, 39, 2, 9, 'shade');
    opx(33, 39, 2, 9, 'shade');
    opx(19, 40, 1, 8, 'shade');
    opx(24, 40, 1, 8, 'shade');
    opx(29, 40, 1, 8, 'shade');
    opx(17, 37, 14, 1, 'trim');
    opx(13, 33, 1, 6, 'trim');
    opx(34, 33, 1, 6, 'trim');
  } else if (effOutfit === 'flannel') {
    opx(7, 36, 34, 12, 'base');
    opx(10, 33, 28, 3, 'base');
    opx(19, 34, 10, 14, 'inner');
    opx(19, 34, 10, 2, 'hardware');
    for (const pxCol of [10, 14, 33, 37]) {
      opx(pxCol, 34, 1, 14, 'deep');
    }
    for (const pyRow of [37, 42, 46]) {
      opx(7, pyRow, 12, 1, 'trim');
      opx(29, pyRow, 12, 1, 'trim');
    }
    opx(16, 33, 3, 4, 'hi');
    opx(29, 33, 3, 4, 'hi');
    opx(7, 39, 5, 9, 'shade');
    opx(36, 39, 5, 9, 'shade');
  } else if (effOutfit === 'bomber') {
    opx(7, 36, 34, 12, 'base');
    opx(10, 33, 28, 3, 'base');
    opx(7, 39, 6, 9, 'shade');
    opx(35, 39, 6, 9, 'shade');
    opx(22, 34, 4, 14, 'inner');
    opx(23, 34, 1, 14, 'hardware');
    opx(24, 34, 1, 14, 'deep');
    opx(16, 33, 16, 3, 'deep');
    opx(16, 34, 16, 1, 'trim');
    if (setAccent) {
      opx(29, 39, 4, 4, 'deep');
      opx(30, 40, 2, 2, 'accent');
    }
    opx(11, 34, 5, 1, 'hi');
    opx(32, 34, 5, 1, 'hi');
  } else if (effOutfit === 'track') {
    opx(7, 36, 34, 12, 'base');
    opx(10, 33, 28, 3, 'base');
    opx(7, 39, 6, 9, 'shade');
    opx(35, 39, 6, 9, 'shade');
    opx(17, 32, 14, 3, 'deep');
    opx(17, 33, 14, 1, 'trim');
    opx(23, 35, 2, 13, 'deep');
    opx(23, 35, 1, 13, 'hardware');
    opx(10, 34, 2, 14, 'accent');
    opx(13, 34, 1, 14, 'trim');
    opx(36, 34, 2, 14, 'accent');
    opx(34, 34, 1, 14, 'trim');
    opx(14, 41, 9, 1, 'hi');
    opx(25, 41, 9, 1, 'hi');
  } else {
    opx(7, 36, 34, 12, 'base');
    opx(10, 33, 28, 3, 'base');
    opx(7, 39, 6, 9, 'shade');
    opx(35, 39, 6, 9, 'shade');
    opx(16, 33, 16, 3, 'hi');
    opx(18, 34, 12, 2, 'deep');
    opx(19, 36, 1, 6, 'inner');
    opx(28, 36, 1, 6, 'inner');
    if (setAccent) {
      opx(19, 41, 1, 2, 'accent');
      opx(28, 41, 1, 2, 'accent');
    }
  }
}

export function captureBuiltInOutfitSpans(outfitStyle: OutfitStyle): OutfitPixelSpan[] {
  if (isCustomOutfitId(outfitStyle)) {
    const saved = getCustomOutfitById(outfitStyle);
    if (saved) return saved.spans;
  }
  const grid = createEmptyOutfitGrid();
  const opx: OutfitPxFn = (x, y, w, h, tone) => {
    for (let py = y; py < y + h; py++) {
      if (py < 0 || py >= 48) continue;
      for (let px = x; px < x + w; px++) {
        if (px < 0 || px >= 48) continue;
        grid[py][px] = tone;
      }
    }
  };
  drawBuiltInOutfit(outfitStyle, '#c8963e', opx);
  return compressOutfitGridToSpans(grid);
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const DEFAULT_OUTFITS: OutfitStyle[] = ['tee', 'hoodie', 'bomber', 'flannel', 'track', 'tank'];

function resolveOutfitStyle(
  explicit: OutfitStyle | undefined,
  seed: string,
  age: number,
  gender: Gender
): OutfitStyle {
  if (explicit) return explicit;
  const h = hashStr(`${seed}:outfit`);
  if (age >= 46) {
    const olderPool: OutfitStyle[] = ['flannel', 'tee', 'bomber', 'hoodie', 'track'];
    return olderPool[h % olderPool.length];
  }
  if (gender === 'woman' && h % 5 === 0) return 'tank';
  return DEFAULT_OUTFITS[h % DEFAULT_OUTFITS.length];
}

function resolveGangAccessory(
  explicit: GangAccessory | undefined,
  bandanaColor: string | null,
  seed: string
): GangAccessory {
  if (!bandanaColor) return 'none';
  if (explicit) return explicit;
  const roll = hashStr(`${seed}:gacc`) % 100;
  // Grounded mix: mostly bare-head, cap, or durag so hairstyles & faces breathe
  if (roll < 32) return 'none';
  if (roll < 56) return 'cap';
  if (roll < 74) return 'durag';
  if (roll < 89) return 'neck_bandana';
  return 'head_bandana';
}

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

export interface IrisPalette {
  id: IrisToneId;
  iris: string;
  irisHi: string;
  pupil: string;
}

export const IRIS_PALETTES: IrisPalette[] = [
  { id: 'espresso', iris: '#2c1d16', irisHi: '#4a3226', pupil: '#0f0c0b' },
  { id: 'warm_brown', iris: '#523420', irisHi: '#744c30', pupil: '#120d0b' },
  { id: 'hazel', iris: '#604e27', irisHi: '#85703b', pupil: '#12100b' },
  { id: 'amber', iris: '#704b20', irisHi: '#96682f', pupil: '#14100b' },
  { id: 'steel_blue', iris: '#3c5a70', irisHi: '#5e84a0', pupil: '#0f1318' },
  { id: 'moss_green', iris: '#3d5c45', irisHi: '#5b8563', pupil: '#0f1410' },
];

const IRIS_WEIGHTS: Array<{ id: IrisToneId; threshold: number }> = [
  { id: 'espresso', threshold: 32 },
  { id: 'warm_brown', threshold: 60 },
  { id: 'hazel', threshold: 76 },
  { id: 'amber', threshold: 85 },
  { id: 'steel_blue', threshold: 93 },
  { id: 'moss_green', threshold: 100 },
];

const BASE_EYE_EXPRS: EyeExpression[] = ['steady', 'focused', 'sharp', 'steady', 'wide', 'focused'];
const BASE_BROWS: BrowStyle[] = ['flat', 'arched', 'angled_stern', 'thick_steady', 'raised_skeptic'];
const BASE_MOUTHS: MouthExpression[] = ['calm', 'firm_set', 'smirk', 'slight_smile', 'calm', 'tense'];

export function resolvePortraitTraits(opts: {
  seed: string;
  age?: number;
  gender?: Gender;
  traits?: NpcTrait[];
  grudge?: GrudgeTag;
  stress?: number;
  lowHp?: boolean;
  solitary?: boolean;
  mood?: EyeExpression;
  npcMood?: number;
  eyeColor?: IrisToneId;
  eyeExpr?: EyeExpression;
  browStyle?: BrowStyle;
  mouthExpr?: MouthExpression;
}): {
  iris: IrisPalette;
  gaze: -1 | 0 | 1;
  eyeExpr: EyeExpression;
  browStyle: BrowStyle;
  mouthExpr: MouthExpression;
} {
  const {
    seed,
    age = 20,
    gender = 'man',
    traits,
    grudge,
    stress = 0,
    lowHp = false,
    solitary = false,
    mood,
    npcMood,
    eyeColor,
    eyeExpr: explicitEyeExpr,
    browStyle: explicitBrowStyle,
    mouthExpr: explicitMouthExpr,
  } = opts;

  const hIris = hashStr(`${seed}:iris`) % 100;
  const irisEntry = IRIS_WEIGHTS.find((w) => hIris < w.threshold) ?? IRIS_WEIGHTS[0];
  const iris =
    (eyeColor ? IRIS_PALETTES.find((p) => p.id === eyeColor) : undefined) ??
    IRIS_PALETTES.find((p) => p.id === irisEntry.id) ??
    IRIS_PALETTES[0];

  const hExpr = hashStr(`${seed}:expr`);
  const gazeRoll = hExpr % 5;
  const gaze: -1 | 0 | 1 = gazeRoll === 0 ? -1 : gazeRoll === 4 ? 1 : 0;

  let eyeExpr: EyeExpression = explicitEyeExpr ?? BASE_EYE_EXPRS[(hExpr >>> 3) % BASE_EYE_EXPRS.length];
  let browStyle: BrowStyle = explicitBrowStyle ?? BASE_BROWS[(hExpr >>> 7) % BASE_BROWS.length];
  if (!explicitBrowStyle && gender === 'woman' && browStyle === 'thick_steady') {
    browStyle = 'arched';
  }
  let mouthExpr: MouthExpression = explicitMouthExpr ?? BASE_MOUTHS[(hExpr >>> 11) % BASE_MOUTHS.length];

  // Live context and trait cues refine baseline temperament
  if (mood) {
    eyeExpr = mood;
  } else if (solitary || lowHp || stress >= 68) {
    eyeExpr = 'weary';
    if (mouthExpr === 'slight_smile' || mouthExpr === 'smirk') mouthExpr = 'tense';
  } else if (grudge === 'blood') {
    eyeExpr = 'sharp';
    browStyle = 'angled_stern';
    mouthExpr = 'tense';
  } else if (grudge === 'beef') {
    eyeExpr = 'sharp';
    if (mouthExpr === 'slight_smile') mouthExpr = 'firm_set';
  } else if (npcMood !== undefined && npcMood <= 28) {
    eyeExpr = 'weary';
    if (mouthExpr === 'slight_smile' || mouthExpr === 'smirk') mouthExpr = 'tense';
  } else if (traits?.includes('hothead')) {
    if (!explicitEyeExpr) eyeExpr = 'sharp';
    if (!explicitBrowStyle) browStyle = 'angled_stern';
  } else if (traits?.includes('greedy')) {
    if (!explicitEyeExpr) eyeExpr = 'focused';
    if (!explicitMouthExpr) mouthExpr = 'smirk';
  } else if (traits?.includes('paranoid')) {
    if (!explicitEyeExpr) eyeExpr = 'wide';
    if (!explicitMouthExpr && mouthExpr === 'slight_smile') mouthExpr = 'tense';
  } else if (traits?.includes('straight-edge')) {
    if (!explicitEyeExpr) eyeExpr = 'focused';
    if (!explicitMouthExpr && mouthExpr === 'smirk') mouthExpr = 'firm_set';
  } else if (traits?.includes('loyal')) {
    if (!explicitEyeExpr) eyeExpr = 'steady';
  } else if (!explicitEyeExpr && age >= 58 && (hExpr & 1) === 0 && eyeExpr === 'wide') {
    eyeExpr = 'weary';
  }

  if (
    !mood &&
    !explicitEyeExpr &&
    !explicitMouthExpr &&
    !(solitary || lowHp || stress >= 68) &&
    grudge !== 'blood' &&
    grudge !== 'beef'
  ) {
    if (npcMood !== undefined && npcMood >= 74 && stress < 42) {
      if (eyeExpr === 'weary') eyeExpr = 'steady';
      if (mouthExpr === 'tense') mouthExpr = 'calm';
      else if (mouthExpr === 'calm' || mouthExpr === 'firm_set') mouthExpr = 'slight_smile';
    }
  }

  return { iris, gaze, eyeExpr, browStyle, mouthExpr };
}

export function deriveLipColors(
  skinTone: string,
  gender: Gender,
  dead: boolean
): { base: string; hi: string } {
  if (dead) return { base: '#4d4b52', hi: '#5e5c64' };
  const sDeep = shiftHex(skinTone, -44);
  if (gender === 'woman') {
    const base = shiftHex(lerpHex(skinTone, '#8f464c', 0.44), -12);
    return { base, hi: shiftHex(base, 22) };
  }
  const base = lerpHex(sDeep, '#724442', 0.34);
  return { base, hi: shiftHex(base, 14) };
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
  outfitStyle?: OutfitStyle;
  gangAccessory?: GangAccessory;
  traits?: NpcTrait[];
  grudge?: GrudgeTag;
  stress?: number;
  lowHp?: boolean;
  mood?: EyeExpression;
  npcMood?: number;
  eyeColor?: IrisToneId;
  eyeExpr?: EyeExpression;
  browStyle?: BrowStyle;
  mouthExpr?: MouthExpression;
  dead?: boolean;
  size?: number;
  seed?: string;
  className?: string;
  hideHair?: boolean;
  customHairOverride?: {
    backSpans: HairPixelSpan[];
    frontSpans: HairPixelSpan[];
    capBehavior?: 'hide_top' | 'keep';
  };
  customFacialOverride?: {
    spans: HairPixelSpan[];
  };
  customOutfitOverride?: {
    spans: OutfitPixelSpan[];
  };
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
  outfitStyle,
  gangAccessory,
  traits,
  grudge,
  stress = 0,
  lowHp = false,
  mood,
  npcMood,
  eyeColor,
  eyeExpr: eyeExprProp,
  browStyle: browStyleProp,
  mouthExpr: mouthExprProp,
  dead = false,
  size = 64,
  seed = 'char',
  className = '',
  hideHair = false,
  customHairOverride,
  customFacialOverride,
  customOutfitOverride,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const traitsKey = traits?.join(',') ?? '';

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

    const resolved = resolvePortraitTraits({
      seed,
      age,
      gender,
      traits,
      grudge,
      stress,
      lowHp,
      solitary,
      mood,
      npcMood,
      eyeColor,
      eyeExpr: eyeExprProp,
      browStyle: browStyleProp,
      mouthExpr: mouthExprProp,
    });
    const activeGang = Boolean(bandanaColor && !inPrison);
    const effOutfit = resolveOutfitStyle(outfitStyle, seed, age, gender);
    const effGangAcc = resolveGangAccessory(gangAccessory, activeGang ? bandanaColor : null, seed);
    const wearingCap = activeGang && (effGangAcc === 'cap' || effGangAcc === 'durag');
    const setAccent = activeGang && bandanaColor ? (dead ? '#56545f' : bandanaColor) : null;

    // OLED frame & restrained gang backdrop tint (stronger when accessory is 'none')
    const bg = dead
      ? '#111114'
      : inPrison
        ? '#1b1512'
        : setAccent
          ? effGangAcc === 'none'
            ? shiftHex(setAccent, -62)
            : shiftHex(setAccent, -88)
          : suit
            ? '#151922'
            : '#141419';
    px(0, 0, S, S, '#0a0a0c');
    px(1, 1, S - 2, S - 2, bg);
    if (!dead) {
      const rim = setAccent && effGangAcc === 'none' ? shiftHex(setAccent, -30) : shiftHex(bg, 14);
      px(2, 2, 12, 1, rim);
      px(2, 2, 1, 10, rim);
      if (setAccent && effGangAcc === 'none') {
        px(44, 2, 2, 10, setAccent);
        px(36, 2, 10, 2, setAccent);
        px(2, 44, 2, 2, shiftHex(setAccent, -18));
      }
    }

    const sMain = dead ? '#706e76' : skinTone;
    const sLight = dead ? '#83818a' : shiftHex(skinTone, 18);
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
    const browSoft = dead ? '#3a3a42' : lerpHex(sShade, browCol, 0.58);

    const activeCustomHair =
      customHairOverride ??
      (isCustomHairStyleId(hairStyle)
        ? getCustomHairStyleById(hairStyle)
        : getBuiltInHairOverride(hairStyle));

    // Sample hair color at vertical range [yStart..yEnd] for smooth gradient & solid shading
    let gTop = 3;
    let gBot = 14;
    if (activeCustomHair) {
      let minY = 47;
      let maxY = 0;
      for (const sp of [...activeCustomHair.backSpans, ...activeCustomHair.frontSpans]) {
        if (sp.tone === 'gold' || sp.tone === 'goldHi' || sp.tone === 'tie' || sp.tone === 'tieHi') continue;
        minY = Math.min(minY, sp.y);
        maxY = Math.max(maxY, sp.y + sp.h - 1);
      }
      if (maxY >= minY) {
        gTop = minY;
        gBot = Math.max(minY + 4, maxY);
      }
    } else if (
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

    const hairTieCol = dead ? '#56545f' : setAccent ?? (inPrison ? '#9ca0aa' : '#d8d4c8');
    const hairTieHi = dead ? '#6e6c78' : shiftHex(hairTieCol, 28);
    const hpx = (
      x: number,
      y: number,
      w: number,
      h: number,
      tone: HairToneRole = 'dark'
    ) => {
      if (tone === 'gold' || tone === 'goldHi') {
        ctx.fillStyle = dead
          ? tone === 'goldHi' ? '#706c78' : '#5b5862'
          : tone === 'goldHi' ? '#f0d98c' : '#c9a959';
        ctx.fillRect(x, y, w, h);
        return;
      }
      if (tone === 'tie' || tone === 'tieHi') {
        ctx.fillStyle = tone === 'tieHi' ? hairTieHi : hairTieCol;
        ctx.fillRect(x, y, w, h);
        return;
      }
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

    // Outfit / Torso (jumpsuit vs suit vs 6 streetwear silhouettes)
    const sMainTop = dead ? '#706e76' : skinTone;
    const sShadeTop = dead ? '#525058' : shiftHex(skinTone, -24);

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
      const tieCol = setAccent ?? '#4a7ba7';
      px(22, 35, 4, 13, tieCol);
      px(23, 35, 2, 13, shiftHex(tieCol, 16));
      px(15, 33, 4, 10, '#2a303d');
      px(29, 33, 4, 10, '#2a303d');
      if (setAccent) {
        px(31, 41, 3, 1, setAccent);
        px(32, 40, 2, 1, shiftHex(setAccent, 24));
      }
    } else {
      const top = dead ? '#2a2a30' : shirtColor;
      const topHi = shiftHex(top, 16);
      const topShade = shiftHex(top, -22);
      const topDeep = shiftHex(top, -36);
      const trim = setAccent ?? shiftHex(top, 26);

      const resolveOutfitTone = (tone: OutfitToneValue): string => {
        if (tone.startsWith('#')) {
          if (!dead) return tone;
          const [r, g, b] = parseHex(tone);
          const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
          return rgbToHex(lum * 0.65, lum * 0.65, lum * 0.68);
        }
        if (tone === 'base') return top;
        if (tone === 'hi') return topHi;
        if (tone === 'shade') return topShade;
        if (tone === 'deep') return topDeep;
        if (tone === 'trim') return setAccent ? shiftHex(setAccent, -16) : trim;
        if (tone === 'accent') return setAccent ?? '#d8d4c8';
        if (tone === 'inner') return dead ? '#4d4d55' : '#d8d4c8';
        if (tone === 'hardware') return dead ? '#52525c' : '#989ba6';
        if (tone === 'skin') return sMainTop;
        if (tone === 'skinShade') return sShadeTop;
        return top;
      };

      const opx: OutfitPxFn = (x, y, w, h, tone) => {
        px(x, y, w, h, resolveOutfitTone(tone));
      };

      const activeCustomOutfit =
        customOutfitOverride ?? (isCustomOutfitId(effOutfit) ? getCustomOutfitById(effOutfit) : null);

      if (activeCustomOutfit) {
        for (const sp of activeCustomOutfit.spans) {
          opx(sp.x, sp.y, sp.w, sp.h, sp.tone);
        }
      } else if (effOutfit === 'tee') {
        px(7, 36, 34, 12, top);
        px(10, 33, 28, 3, top);
        px(7, 39, 6, 9, topShade);
        px(35, 39, 6, 9, topShade);
        px(17, 33, 14, 2, topDeep);
        px(18, 35, 12, 2, topHi);
        px(19, 34, 10, 2, sShadeTop);
        px(20, 33, 8, 2, sMainTop);
        if (setAccent) {
          px(29, 40, 4, 1, setAccent);
          px(18, 36, 12, 1, shiftHex(setAccent, -8));
        }
      } else if (effOutfit === 'tank') {
        px(7, 36, 34, 12, sMainTop);
        px(10, 33, 28, 3, sMainTop);
        px(7, 39, 4, 9, sShadeTop);
        px(37, 39, 4, 9, sShadeTop);
        px(13, 33, 4, 6, top);
        px(31, 33, 4, 6, top);
        px(13, 38, 22, 10, top);
        px(13, 39, 2, 9, topShade);
        px(33, 39, 2, 9, topShade);
        px(19, 40, 1, 8, topShade);
        px(24, 40, 1, 8, topShade);
        px(29, 40, 1, 8, topShade);
        px(17, 37, 14, 1, trim);
        px(13, 33, 1, 6, trim);
        px(34, 33, 1, 6, trim);
      } else if (effOutfit === 'flannel') {
        const innerTee = dead ? '#4d4d55' : '#d8d4c8';
        px(7, 36, 34, 12, top);
        px(10, 33, 28, 3, top);
        px(19, 34, 10, 14, innerTee);
        px(19, 34, 10, 2, shiftHex(innerTee, -16));
        const plaidDark = topDeep;
        const plaidCross = setAccent ? shiftHex(setAccent, -16) : shiftHex(top, 28);
        for (const pxCol of [10, 14, 33, 37]) {
          px(pxCol, 34, 1, 14, plaidDark);
        }
        for (const pyRow of [37, 42, 46]) {
          px(7, pyRow, 12, 1, plaidCross);
          px(29, pyRow, 12, 1, plaidCross);
        }
        px(16, 33, 3, 4, topHi);
        px(29, 33, 3, 4, topHi);
        px(7, 39, 5, 9, topShade);
        px(36, 39, 5, 9, topShade);
      } else if (effOutfit === 'bomber') {
        const inner = dead ? '#3d3d45' : setAccent ? '#1a1c22' : '#c8c3b6';
        px(7, 36, 34, 12, top);
        px(10, 33, 28, 3, top);
        px(7, 39, 6, 9, topShade);
        px(35, 39, 6, 9, topShade);
        px(22, 34, 4, 14, inner);
        px(23, 34, 1, 14, '#7d808c');
        px(24, 34, 1, 14, topDeep);
        px(16, 33, 16, 3, topDeep);
        px(16, 34, 16, 1, trim);
        if (setAccent) {
          px(29, 39, 4, 4, topDeep);
          px(30, 40, 2, 2, setAccent);
        }
        px(11, 34, 5, 1, topHi);
        px(32, 34, 5, 1, topHi);
      } else if (effOutfit === 'track') {
        px(7, 36, 34, 12, top);
        px(10, 33, 28, 3, top);
        px(7, 39, 6, 9, topShade);
        px(35, 39, 6, 9, topShade);
        px(17, 32, 14, 3, topDeep);
        px(17, 33, 14, 1, trim);
        px(23, 35, 2, 13, topDeep);
        px(23, 35, 1, 13, '#989ba6');
        const stripeCol = setAccent ?? '#d8d4c8';
        px(10, 34, 2, 14, stripeCol);
        px(13, 34, 1, 14, shiftHex(stripeCol, -20));
        px(36, 34, 2, 14, stripeCol);
        px(34, 34, 1, 14, shiftHex(stripeCol, -20));
        px(14, 41, 9, 1, topHi);
        px(25, 41, 9, 1, topHi);
      } else {
        px(7, 36, 34, 12, top);
        px(10, 33, 28, 3, top);
        px(7, 39, 6, 9, topShade);
        px(35, 39, 6, 9, topShade);
        px(16, 33, 16, 3, topHi);
        px(18, 34, 12, 2, topDeep);
        const cordCol = dead ? '#52525c' : '#a8a6b2';
        px(19, 36, 1, 6, cordCol);
        px(28, 36, 1, 6, cordCol);
        if (setAccent) {
          px(19, 41, 1, 2, setAccent);
          px(28, 41, 1, 2, setAccent);
        }
      }
    }

    // Neck with chin shadow gradient
    px(19, 29, 10, 6, sShade);
    px(20, 30, 8, 4, sMain);
    px(20, 29, 8, 2, sDeep);

    // Optional refined neck bandana
    if (setAccent && effGangAcc === 'neck_bandana') {
      px(17, 32, 14, 2, setAccent);
      px(18, 32, 12, 1, shiftHex(setAccent, 18));
      px(20, 34, 8, 2, setAccent);
      px(22, 36, 4, 1, shiftHex(setAccent, -18));
      px(23, 37, 2, 1, shiftHex(setAccent, -30));
      px(21, 33, 1, 1, '#ebe9e1');
      px(26, 34, 1, 1, '#ebe9e1');
    }

    // Optional gold chain
    if (goldChain && age >= 15 && !inPrison && !dead) {
      px(17, 33, 2, 3, '#c8963e');
      px(29, 33, 2, 3, '#c8963e');
      px(19, 36, 10, 2, '#d6a754');
      px(22, 38, 4, 2, '#f0d28c');
      px(23, 38, 2, 1, '#fff3c4');
    }

    // ---------------- BACK HAIR VOLUME ----------------
    const cuffCol = dead ? '#5b5862' : '#c9a959';
    const cuffHi = dead ? '#706c78' : '#f0d98c';
    const drawCustomSpans = (spans: HairPixelSpan[]) => {
      const clipTop = wearingCap && activeCustomHair?.capBehavior !== 'keep';
      for (const sp of spans) {
        if (clipTop && sp.y + sp.h <= 13) continue;
        const drawY = clipTop && sp.y < 13 ? 13 : sp.y;
        const drawH = clipTop && sp.y < 13 ? sp.y + sp.h - 13 : sp.h;
        if (drawH <= 0) continue;
        if (sp.tone === 'gold') {
          px(sp.x, drawY, sp.w, drawH, cuffCol);
        } else if (sp.tone === 'goldHi') {
          px(sp.x, drawY, sp.w, drawH, cuffHi);
        } else if (sp.tone === 'tie') {
          px(sp.x, drawY, sp.w, drawH, hairTieCol);
        } else if (sp.tone === 'tieHi') {
          px(sp.x, drawY, sp.w, drawH, hairTieHi);
        } else {
          hpx(sp.x, drawY, sp.w, drawH, sp.tone);
        }
      }
    };

    if (!hideHair) {
      if (activeCustomHair) {
        drawCustomSpans(activeCustomHair.backSpans);
      } else {
        drawBuiltInBackHair(hairStyle, wearingCap, hpx, px, cuffCol, cuffHi);
      }
    }

    // Ears with inner fold depth
    px(12, 19, 3, 4, sShade);
    px(13, 18, 2, 1, sShade);
    px(13, 19, 1, 4, sMain);
    px(14, 20, 1, 2, sDeep);
    px(33, 19, 3, 4, sShade);
    px(33, 18, 2, 1, sShade);
    px(34, 19, 1, 4, sMain);
    px(33, 20, 1, 2, sDeep);

    // Subtle gold/silver earrings
    if (earrings && !dead) {
      const eCol = inPrison ? '#7f8088' : '#d6a754';
      const eHi = inPrison ? '#a8aab2' : '#f0d28c';
      px(12, 23, 2, 2, eCol);
      px(34, 23, 2, 2, eCol);
      px(12, 23, 1, 1, eHi);
      px(34, 23, 1, 1, eHi);
    }

    // Sculpted head silhouette (beveled temples, tapered jaw, rounded chin)
    px(18, 8, 12, 2, sMain);
    px(16, 10, 16, 1, sMain);
    px(15, 11, 18, 14, sMain);
    px(16, 25, 16, 2, sMain);
    px(17, 27, 14, 2, sMain);
    px(18, 29, 12, 1, sShade);
    px(20, 29, 8, 1, sMain);
    px(20, 30, 8, 1, sDeep);

    // Cheek, temple, & jawline contour shading
    px(15, 17, 2, 8, sShade);
    px(16, 25, 2, 2, sShade);
    px(17, 27, 2, 2, sShade);
    px(31, 18, 2, 7, sShade);
    px(30, 25, 2, 2, sShade);
    px(29, 27, 2, 2, sShade);

    // Forehead, brow-bone, & cheekbone highlights
    px(19, 12, 10, 2, sLight);
    px(17, 16, 4, 1, sLight);
    px(27, 16, 4, 1, sLight);
    px(17, 22, 3, 2, sLight);
    px(28, 22, 3, 2, sLight);
    if (gender === 'woman' && !dead) {
      const cheekWarm = lerpHex(sLight, '#c96f72', 0.16);
      px(17, 23, 2, 1, cheekWarm);
      px(29, 23, 2, 1, cheekWarm);
    }

    // ---------------- FRONT HAIR STYLES ----------------
    if (!hideHair) {
      if (activeCustomHair) {
        drawCustomSpans(activeCustomHair.frontSpans);
      } else {
        drawBuiltInFrontHair(hairStyle, wearingCap, hpx, px, sShade, sLight, cuffCol, cuffHi, shiftHex);
      }
    }

    // Gang headwear accessory: structured baseball cap, durag, or slim head bandana
    if (setAccent && effGangAcc === 'cap') {
      px(13, 1, 22, 5, bg);
      const capMain = setAccent;
      const capHi = shiftHex(capMain, 24);
      const capShade = shiftHex(capMain, -24);
      const capDeep = shiftHex(capMain, -44);
      px(17, 5, 14, 1, capShade);
      px(15, 6, 18, 2, capMain);
      px(14, 8, 20, 5, capMain);
      px(17, 6, 14, 2, capHi);
      px(23, 5, 2, 1, capDeep);
      px(20, 6, 1, 6, capShade);
      px(27, 6, 1, 6, capShade);
      px(22, 8, 4, 2, '#e8e6de');
      px(23, 8, 2, 2, capDeep);
      px(13, 12, 22, 2, capShade);
      px(12, 13, 24, 1, capDeep);
      px(15, 14, 18, 1, sShade);
    } else if (setAccent && effGangAcc === 'durag') {
      px(13, 1, 22, 6, bg);
      const dgMain = setAccent;
      const dgSilky = shiftHex(dgMain, 32);
      const dgHi = shiftHex(dgMain, 18);
      const dgShade = shiftHex(dgMain, -22);
      const dgDeep = shiftHex(dgMain, -42);
      px(17, 6, 14, 1, dgShade);
      px(15, 7, 18, 2, dgMain);
      px(14, 9, 20, 4, dgMain);
      px(23, 6, 2, 7, dgDeep);
      px(17, 8, 5, 1, dgSilky);
      px(16, 9, 6, 1, dgHi);
      px(26, 8, 5, 1, dgSilky);
      px(26, 9, 6, 1, dgHi);
      px(13, 10, 2, 7, dgShade);
      px(33, 10, 2, 7, dgShade);
      px(14, 12, 20, 2, dgShade);
      px(15, 12, 18, 1, dgHi);
      px(15, 14, 18, 1, sShade);
      px(34, 13, 3, 2, dgDeep);
      px(35, 15, 3, 5, dgMain);
      px(36, 15, 1, 12, dgSilky);
      px(35, 20, 4, 6, dgShade);
      px(34, 24, 5, 3, dgDeep);
      px(36, 27, 2, 2, dgDeep);
    } else if (setAccent && effGangAcc === 'head_bandana') {
      px(14, 12, 20, 2, setAccent);
      px(15, 12, 18, 1, shiftHex(setAccent, 20));
      px(19, 13, 1, 1, '#ebe9e1');
      px(27, 13, 1, 1, '#ebe9e1');
      px(34, 13, 2, 2, shiftHex(setAccent, -18));
      px(35, 15, 1, 2, shiftHex(setAccent, -32));
    }

    // Aging forehead & nasolabial lines
    if (age >= 38) {
      px(19, 15, 10, 1, sShade);
    }
    if (age >= 50) {
      px(18, 23, 1, 3, sDeep);
      px(29, 23, 1, 3, sDeep);
    }

    // ---------------- SCULPTED EYEBROWS ----------------
    const { iris, gaze, eyeExpr, browStyle, mouthExpr } = resolved;
    const isWoman = gender === 'woman';
    if (browStyle === 'arched') {
      if (!isWoman) px(17, 17, 1, 1, browSoft);
      px(18, 16, 3, 1, browCol);
      px(21, 17, 1, 1, browCol);
      px(26, 17, 1, 1, browCol);
      px(27, 16, 3, 1, browCol);
      if (!isWoman) px(30, 17, 1, 1, browSoft);
    } else if (browStyle === 'angled_stern') {
      px(17, 16, 2, 1, browCol);
      px(19, 17, 3, 1, browCol);
      px(26, 17, 3, 1, browCol);
      px(29, 16, 2, 1, browCol);
    } else if (browStyle === 'thick_steady') {
      px(17, 17, 5, 1, browCol);
      px(18, 16, 3, 1, isWoman ? browSoft : browCol);
      px(26, 17, 5, 1, browCol);
      px(27, 16, 3, 1, isWoman ? browSoft : browCol);
    } else if (browStyle === 'raised_skeptic') {
      px(17, 17, isWoman ? 4 : 5, 1, browCol);
      px(26, 17, 1, 1, browCol);
      px(27, 16, 3, 1, browCol);
      if (!isWoman) px(30, 16, 1, 1, browSoft);
    } else {
      // flat steady
      if (isWoman) {
        px(17, 17, 4, 1, browCol);
        px(27, 17, 4, 1, browCol);
      } else {
        px(17, 17, 5, 1, browCol);
        px(26, 17, 5, 1, browCol);
      }
    }

    // ---------------- EXPRESSIVE EYES WITH IRIS & DEPTH ----------------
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
      const lidCol = lerpHex(sDeep, '#141114', 0.5);
      const sclera = eyeExpr === 'weary' ? '#cbc7be' : '#dcd9d0';
      const scleraShade = eyeExpr === 'weary' ? '#b7b3aa' : '#c4c1b7';
      const glintCol = lerpHex(iris.irisHi, '#f4f2ec', 0.68);

      const drawIrisOnOpenRows = (ex: number, rows: number[], showGlint: boolean) => {
        if (gaze === 0) {
          const cx = ex + 2;
          for (const ry of rows) {
            px(cx - 1, ry, 3, 1, iris.iris);
            px(cx, ry, 1, 1, iris.pupil);
          }
          const topY = rows[0];
          const botY = rows[rows.length - 1];
          if (showGlint) px(cx - 1, topY, 1, 1, glintCol);
          px(cx + 1, botY, 1, 1, iris.irisHi);
        } else {
          const ix = gaze < 0 ? ex + 1 : ex + 2;
          const pupilX = gaze < 0 ? ix : ix + 1;
          const hiX = gaze < 0 ? ix + 1 : ix;
          for (const ry of rows) {
            px(ix, ry, 2, 1, iris.iris);
            px(pupilX, ry, 1, 1, iris.pupil);
          }
          const topY = rows[0];
          const botY = rows[rows.length - 1];
          if (showGlint) px(ix, topY, 1, 1, glintCol);
          px(hiX, botY, 1, 1, iris.irisHi);
        }
      };

      const drawEye = (ex: number, isLeft: boolean) => {
        if (eyeExpr === 'focused') {
          px(ex, 18, 5, 1, sShade);
          px(ex, 19, 5, 1, lidCol);
          px(ex, 20, 5, 1, sclera);
          drawIrisOnOpenRows(ex, [20], false);
          px(ex + 2, 20, 1, 1, iris.pupil);
          px(gaze === 0 ? ex + 1 : gaze < 0 ? ex + 2 : ex + 2, 20, 1, 1, iris.irisHi);
          px(ex + 1, 21, 3, 1, sShade);
        } else if (eyeExpr === 'sharp') {
          px(ex, 18, 5, 1, sShade);
          px(isLeft ? ex : ex + 3, 18, 2, 1, lidCol);
          px(ex, 19, 5, 1, scleraShade);
          px(isLeft ? ex + 2 : ex, 19, 3, 1, lidCol);
          px(ex, 20, 5, 1, sclera);
          drawIrisOnOpenRows(ex, [20], true);
          px(ex + 1, 21, 3, 1, sShade);
        } else if (eyeExpr === 'wide') {
          px(ex + 1, 18, 3, 1, lidCol);
          px(ex, 19, 5, 1, scleraShade);
          px(ex, 20, 5, 1, sclera);
          px(ex + 1, 21, 3, 1, sclera);
          drawIrisOnOpenRows(ex, [19, 20], true);
          px(ex + 2, 21, 1, 1, iris.iris);
        } else if (eyeExpr === 'weary') {
          px(ex, 18, 5, 1, sShade);
          px(ex, 19, 5, 1, lidCol);
          px(ex, 20, 5, 1, sclera);
          drawIrisOnOpenRows(ex, [20], false);
          px(ex + 1, 21, 4, 1, age >= 42 || stress >= 68 ? sDeep : sShade);
        } else {
          // steady
          px(ex, 18, 5, 1, lidCol);
          px(ex, 19, 5, 1, scleraShade);
          px(ex, 20, 5, 1, sclera);
          drawIrisOnOpenRows(ex, [19, 20], true);
        }
      };

      drawEye(17, true);
      drawEye(26, false);

      // Subtle outer lash accent for women
      if (isWoman) {
        px(16, 19, 1, 1, lidCol);
        px(31, 19, 1, 1, lidCol);
      }

      // Subtle stress / age under-eye fatigue hint if not already weary
      if (eyeExpr !== 'weary' && (age >= 48 || stress >= 50 || lowHp)) {
        px(18, 21, 3, 1, sShade);
        px(27, 21, 3, 1, sShade);
      }
    }

    // Eye-readable slim glasses overlay (keeps upgraded iris & expression visible)
    if (glasses && !dead) {
      ctx.fillStyle = 'rgba(18, 24, 34, 0.22)';
      ctx.fillRect(17, 19, 5, 2);
      ctx.fillRect(26, 19, 5, 2);

      const frameCol = '#181a22';
      const rimHi = 'rgba(165, 205, 242, 0.42)';
      // Left lens slim frame
      px(16, 18, 7, 1, frameCol);
      px(16, 21, 7, 1, frameCol);
      px(16, 18, 1, 4, frameCol);
      px(22, 18, 1, 4, frameCol);
      // Right lens slim frame
      px(25, 18, 7, 1, frameCol);
      px(25, 21, 7, 1, frameCol);
      px(25, 18, 1, 4, frameCol);
      px(31, 18, 1, 4, frameCol);
      // Bridge & subtle corner sheen (never blocks iris)
      px(23, 19, 2, 1, frameCol);
      px(17, 18, 1, 1, rimHi);
      px(26, 18, 1, 1, rimHi);
    }

    // Sculpted Nose (bridge highlight + contoured nostrils & tip)
    px(23, 20, 1, 3, sLight);
    px(24, 20, 1, 3, sShade);
    px(23, 23, 2, 1, sShade);
    px(22, 23, 1, 1, sDeep);
    px(25, 23, 1, 1, sDeep);
    px(23, 24, 2, 1, sDeep);

    // Optional minimal neck/cheek street tattoo
    if (tattoo && age >= 16 && !dead) {
      px(21, 30, 2, 3, '#222b38');
      px(22, 31, 2, 1, '#2b384a');
      px(17, 23, 1, 2, '#1f2836');
    }

    // Facial Hair — strictly NEVER render on women or minors under 16 (unless previewing customFacialOverride)
    const activeCustomFacial =
      customFacialOverride ?? (isCustomFacialHairId(facialHair) ? getCustomFacialHairById(facialHair) : null);
    if (customFacialOverride || (gender !== 'woman' && age >= 16)) {
      const fpx: HairPxFn = (x, y, w, h, tone = 'dark') => {
        if (dead) {
          const dCol = tone === 'hi' ? '#4b4b54' : tone === 'mid' ? '#3c3c44' : '#29292f';
          px(x, y, w, h, dCol);
          return;
        }
        const fCol =
          tone === 'hi'
            ? shiftHex(fHairCol, 34)
            : tone === 'mid'
              ? shiftHex(fHairCol, 18)
              : tone === 'deep'
                ? shiftHex(fHairCol, -18)
                : tone === 'fade'
                  ? lerpHex(sShade, fHairCol, 0.35)
                  : fHairCol;
        px(x, y, w, h, fCol);
      };

      if (activeCustomFacial) {
        for (const sp of activeCustomFacial.spans) {
          fpx(sp.x, sp.y, sp.w, sp.h, sp.tone);
        }
      } else {
        drawBuiltInFacialHair(facialHair, fHairCol, sMain, sShade, dead, px, fpx, shiftHex, lerpHex, false);
      }
    }

    // ---------------- SKIN-MATCHED MOUTH & EXPRESSIONS ----------------
    const lip = deriveLipColors(skinTone, gender, dead);
    if (dead) {
      px(21, 26, 6, 1, '#3d3b42');
    } else if (mouthExpr === 'smirk') {
      px(21, 26, 5, 1, lip.base);
      px(26, 25, 2, 1, lip.base);
      px(22, 27, 3, 1, lip.hi);
    } else if (mouthExpr === 'slight_smile') {
      px(20, 25, 1, 1, sDeep);
      px(27, 25, 1, 1, sDeep);
      px(21, 26, 6, 1, lip.base);
      px(22, 26, 4, 1, isWoman ? lip.hi : '#cbc3b6');
      px(22, 27, 4, 1, isWoman ? lip.base : lip.hi);
    } else if (mouthExpr === 'tense') {
      px(22, 26, 4, 1, sDeep);
      px(21, 27, 1, 1, sShade);
      px(26, 27, 1, 1, sShade);
    } else if (mouthExpr === 'firm_set') {
      px(21, 26, 6, 1, lip.base);
      px(22, 26, 4, 1, sDeep);
      px(23, 28, 2, 1, sShade);
    } else {
      // calm
      px(21, 26, 6, 1, lip.base);
      px(22, 27, 4, 1, isWoman ? lip.hi : sShade);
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
  }, [
    skinTone,
    gender,
    hairStyle,
    hairColor,
    hairDyed,
    facialHair,
    bandanaColor,
    scars,
    bruises,
    age,
    inPrison,
    suit,
    glasses,
    earrings,
    goldChain,
    tattoo,
    solitary,
    shirtColor,
    outfitStyle,
    gangAccessory,
    traitsKey,
    grudge,
    stress,
    lowHp,
    mood,
    npcMood,
    eyeColor,
    eyeExprProp,
    browStyleProp,
    mouthExprProp,
    dead,
    seed,
    hideHair,
    customHairOverride,
    customFacialOverride,
    customOutfitOverride,
  ]);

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
