import React, { useEffect, useRef } from 'react';
import { COVER_PALETTES, sanitizeCoverRecipe } from '../game/musicRedux';
import type { MusicCoverRecipe, PlayerState } from '../game/types';
import { PixelPortrait } from './PixelPortrait';

interface CoverArtCanvasProps {
  recipe: MusicCoverRecipe;
  title: string;
  artistName: string;
  subgenre?: string;
  player: PlayerState;
  size?: number;
  className?: string;
}

/**
 * Procedural pixel album / mixtape cover art rendered cleanly on canvas.
 * Composites the player's actual PixelPortrait canvas into either:
 *  - Pen & Pixel Classic (starbursts, flames/cash/ice/skyline motifs, chrome bevel title)
 *  - Abstract / Minimalist (duo-tone color blocking, geometric frames, raw tape jacket)
 */
export const CoverArtCanvas: React.FC<CoverArtCanvasProps> = ({
  recipe,
  title,
  artistName,
  subgenre,
  player,
  size = 128,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const portraitWrapRef = useRef<HTMLDivElement | null>(null);
  const clean = sanitizeCoverRecipe(recipe);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const S = 160;
    ctx.imageSmoothingEnabled = false;
    const pal = COVER_PALETTES.find((p) => p.id === clean.palette) ?? COVER_PALETTES[0];

    // Background
    if (clean.template === 'pen_and_pixel') {
      const grad = ctx.createLinearGradient(0, 0, 0, S);
      grad.addColorStop(0, pal.bg1);
      grad.addColorStop(0.55, pal.bg2);
      grad.addColorStop(1, '#09090d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, S, S);

      // Radial starburst rays
      ctx.save();
      ctx.translate(S / 2, S * 0.44);
      const rays = 14;
      for (let i = 0; i < rays; i++) {
        const a0 = (i / rays) * Math.PI * 2;
        const a1 = a0 + (Math.PI / rays) * 0.65;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a0) * S, Math.sin(a0) * S);
        ctx.lineTo(Math.cos(a1) * S, Math.sin(a1) * S);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
        ctx.fill();
      }
      ctx.restore();

      // Motif overlays (0: cash/bars, 1: flames, 2: chrome skyline, 3: diamond glints)
      if (clean.motif === 0) {
        ctx.fillStyle = '#2d7a4c';
        for (let i = 0; i < 6; i++) {
          const bx = 10 + i * 25;
          const by = 104 + (i % 2) * 10;
          ctx.fillRect(bx, by, 18, 9);
          ctx.strokeStyle = '#9fe3b7';
          ctx.lineWidth = 1;
          ctx.strokeRect(bx + 0.5, by + 0.5, 17, 8);
          ctx.fillStyle = '#153d24';
          ctx.fillRect(bx + 7, by + 2, 4, 5);
          ctx.fillStyle = '#2d7a4c';
        }
      } else if (clean.motif === 1) {
        for (let x = 0; x < S; x += 6) {
          const h = 18 + Math.abs(Math.sin(x * 0.14)) * 28;
          ctx.fillStyle = x % 12 === 0 ? '#d94826' : '#f29e2e';
          ctx.fillRect(x, S - h, 6, h);
          ctx.fillStyle = '#ffd66b';
          ctx.fillRect(x + 1, S - h * 0.55, 4, h * 0.55);
        }
      } else if (clean.motif === 2) {
        const heights = [42, 68, 36, 80, 52, 64, 34, 72, 48];
        heights.forEach((h, i) => {
          const x = i * 18;
          ctx.fillStyle = '#0e0e14';
          ctx.fillRect(x, S - h - 10, 17, h + 10);
          ctx.fillStyle = pal.accent;
          for (let wy = S - h - 4; wy < S - 22; wy += 8) {
            ctx.fillRect(x + 4, wy, 3, 4);
            ctx.fillRect(x + 10, wy, 3, 4);
          }
        });
      } else {
        const stars = [
          [18, 24], [140, 26], [30, 88], [134, 92], [22, 54], [146, 62],
        ];
        ctx.fillStyle = '#ffffff';
        for (const [sx, sy] of stars) {
          ctx.fillRect(sx - 5, sy, 11, 2);
          ctx.fillRect(sx, sy - 5, 2, 11);
          ctx.fillStyle = pal.accent;
          ctx.fillRect(sx - 1, sy - 1, 4, 4);
          ctx.fillStyle = '#ffffff';
        }
      }

      // Composite player portrait centered with dramatic border glow
      const portraitCanvas = portraitWrapRef.current?.querySelector('canvas');
      if (portraitCanvas) {
        const pSize = 76;
        const px = Math.round((S - pSize) / 2);
        const py = clean.titlePos === 'top' ? 50 : clean.titlePos === 'center' ? 18 : 26;
        ctx.fillStyle = pal.accent;
        ctx.fillRect(px - 3, py - 3, pSize + 6, pSize + 6);
        ctx.fillStyle = '#09090d';
        ctx.fillRect(px - 1, py - 1, pSize + 2, pSize + 2);
        ctx.drawImage(portraitCanvas, px, py, pSize, pSize);
      }

      // Subtle chrome frame
      ctx.strokeStyle = pal.chrome;
      ctx.lineWidth = 2;
      ctx.strokeRect(3, 3, S - 6, S - 6);
    } else {
      // ABSTRACT / MINIMALIST DUO-TONE TAPE JACKET
      ctx.fillStyle = pal.bg1;
      ctx.fillRect(0, 0, S, S);

      // Color-block geometry based on motif
      ctx.fillStyle = pal.bg2;
      if (clean.motif === 0) {
        ctx.fillRect(0, 0, S, Math.round(S * 0.62));
        ctx.fillStyle = pal.accent;
        ctx.fillRect(14, 14, S - 28, 6);
      } else if (clean.motif === 1) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(S, 0);
        ctx.lineTo(0, S);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = pal.accent;
        ctx.fillRect(S - 28, 18, 12, S - 36);
      } else if (clean.motif === 2) {
        ctx.beginPath();
        ctx.arc(S / 2, S / 2 - 6, 54, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 4;
        ctx.stroke();
      } else {
        ctx.fillRect(16, 16, S - 32, S - 32);
        ctx.fillStyle = pal.accent;
        ctx.fillRect(16, Math.round(S * 0.5), S - 32, 3);
      }

      // Crisp inset portrait
      const portraitCanvas = portraitWrapRef.current?.querySelector('canvas');
      if (portraitCanvas) {
        const pSize = 62;
        const px = clean.titleAlign === 'left' ? S - pSize - 16 : clean.titleAlign === 'right' ? 16 : Math.round((S - pSize) / 2);
        const py = clean.titlePos === 'top' ? 58 : clean.titlePos === 'center' ? 16 : 24;
        ctx.drawImage(portraitCanvas, px, py, pSize, pSize);
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 2;
        ctx.strokeRect(px - 1, py - 1, pSize + 2, pSize + 2);
      }

      // Subtle paper/tape scanlines
      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      for (let y = 0; y < S; y += 4) ctx.fillRect(0, y, S, 1);
    }

    // Typography placement & alignment
    const displayTitle = (title.trim() || 'UNTITLED').toUpperCase().slice(0, 22);
    const displayArtist = (artistName.trim() || player.name).toUpperCase().slice(0, 20);
    const xPos = clean.titleAlign === 'left' ? 12 : clean.titleAlign === 'right' ? S - 12 : S / 2;
    const yBase = clean.titlePos === 'top' ? 24 : clean.titlePos === 'center' ? 92 : 126;

    ctx.textAlign = clean.titleAlign;
    ctx.textBaseline = 'middle';

    // Backing strip for legibility on busy Pen & Pixel backgrounds
    ctx.fillStyle = clean.template === 'pen_and_pixel' ? 'rgba(8,8,12,0.72)' : 'rgba(0,0,0,0.35)';
    ctx.fillRect(6, yBase - 14, S - 12, 34);

    // Artist tag
    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = pal.accent;
    ctx.fillText(displayArtist, xPos, yBase - 6);

    // Chrome/bold main title
    ctx.font = clean.template === 'pen_and_pixel' ? 'bold 14px monospace' : 'bold 13px sans-serif';
    if (clean.template === 'pen_and_pixel') {
      ctx.fillStyle = '#050507';
      ctx.fillText(displayTitle, xPos + 2, yBase + 10);
      const tGrad = ctx.createLinearGradient(0, yBase, 0, yBase + 16);
      tGrad.addColorStop(0, '#ffffff');
      tGrad.addColorStop(0.5, pal.chrome);
      tGrad.addColorStop(1, pal.accent);
      ctx.fillStyle = tGrad;
    } else {
      ctx.fillStyle = pal.ink;
    }
    ctx.fillText(displayTitle, xPos, yBase + 9);

    // Tiny subgenre footer
    if (subgenre) {
      ctx.font = 'bold 7px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillText(subgenre.toUpperCase().slice(0, 22), 10, S - 10);
    }

    // Parental Advisory explicit content stamp
    if (clean.advisory) {
      const ax = S - 42;
      const ay = S - 24;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ax, ay, 36, 18);
      ctx.fillStyle = '#09090b';
      ctx.fillRect(ax + 1, ay + 1, 34, 16);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PARENTAL', ax + 18, ay + 5);
      ctx.font = 'bold 6px sans-serif';
      ctx.fillText('ADVISORY', ax + 18, ay + 10);
      ctx.font = 'bold 4px sans-serif';
      ctx.fillText('EXPLICIT CONTENT', ax + 18, ay + 15);
    }
  }, [clean.template, clean.palette, clean.titlePos, clean.titleAlign, clean.advisory, clean.motif, title, artistName, subgenre, player]);

  return (
    <div className={`relative inline-block shrink-0 ${className}`} style={{ width: size, height: size }}>
      {/* Offscreen pixel portrait used strictly as a drawImage source */}
      <div ref={portraitWrapRef} className="pointer-events-none absolute -left-[9999px] top-0 h-12 w-12 overflow-hidden opacity-0" aria-hidden="true">
        <PixelPortrait
          skinTone={player.skinTone}
          gender={player.gender}
          hairStyle={player.hairStyle}
          hairColor={player.hairColor}
          hairDyed={player.hairDyed}
          facialHair={player.facialHair}
          scars={player.scars}
          bruises={player.bruises}
          age={player.ageYears}
          glasses={player.glasses}
          earrings={player.earrings}
          goldChain={player.goldChain}
          tattoo={player.tattoo}
          shirtColor={player.shirtColor}
          outfitStyle={player.outfitStyle}
          gangAccessory={player.gangAccessory}
          eyeColor={player.eyeColor}
          eyeExpr={player.eyeExpr}
          browStyle={player.browStyle}
          mouthExpr={player.mouthExpr}
          size={48}
        />
      </div>
      <canvas
        ref={canvasRef}
        width={160}
        height={160}
        style={{ width: size, height: size }}
        className="pixelated block border border-[#262632] bg-[#0a0a0c]"
        aria-label={`${title || 'Album'} cover art`}
      />
    </div>
  );
};
