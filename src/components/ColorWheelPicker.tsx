import React, { useEffect, useRef, useState } from 'react';
import { Shuffle } from 'lucide-react';

interface ColorWheelPickerProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  size?: number;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function normalizeHex(hex: string): string | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = cleaned[0];
    const g = cleaned[1];
    const b = cleaned[2];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return null;
}

function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = v - c;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  const toHex = (n: number) => Math.round(clamp01(n + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const norm = normalizeHex(hex) ?? '#7c5cbf';
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

export const ColorWheelPicker: React.FC<ColorWheelPickerProps> = ({
  label,
  value,
  onChange,
  size = 116,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);
  const [hsv, setHsv] = useState<{ h: number; s: number; v: number }>(() => hexToHsv(value));
  const [hexDraft, setHexDraft] = useState<string>(value.toLowerCase());

  // Sync external color updates (e.g., reset or randomize)
  useEffect(() => {
    const norm = normalizeHex(value);
    if (!norm) return;
    setHexDraft(norm);
    const currentHex = hsvToHex(hsv.h, hsv.s, hsv.v);
    if (currentHex !== norm) {
      setHsv(hexToHsv(norm));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Paint HSV wheel canvas whenever size or brightness (value) changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const r = size / 2;
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const v = hsv.v;

    for (let y = 0; y < size; y++) {
      const dy = y - r + 0.5;
      for (let x = 0; x < size; x++) {
        const dx = x - r + 0.5;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const idx = (y * size + x) * 4;
        if (dist > r) {
          data[idx + 3] = 0;
          continue;
        }
        const s = clamp01(dist / r);
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        const hue = (angle + 360) % 360;

        const c = v * s;
        const xVal = c * (1 - Math.abs(((hue / 60) % 2) - 1));
        const m = v - c;
        let r1 = 0;
        let g1 = 0;
        let b1 = 0;
        if (hue < 60) [r1, g1, b1] = [c, xVal, 0];
        else if (hue < 120) [r1, g1, b1] = [xVal, c, 0];
        else if (hue < 180) [r1, g1, b1] = [0, c, xVal];
        else if (hue < 240) [r1, g1, b1] = [0, xVal, c];
        else if (hue < 300) [r1, g1, b1] = [xVal, 0, c];
        else [r1, g1, b1] = [c, 0, xVal];

        data[idx] = Math.round((r1 + m) * 255);
        data[idx + 1] = Math.round((g1 + m) * 255);
        data[idx + 2] = Math.round((b1 + m) * 255);
        // Smooth outer edge antialiasing
        data[idx + 3] = dist > r - 1 ? Math.round((r - dist) * 255) : 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [size, hsv.v]);

  const emitHsv = (next: { h: number; s: number; v: number }) => {
    setHsv(next);
    const hex = hsvToHex(next.h, next.s, next.v);
    setHexDraft(hex);
    onChange(hex);
  };

  const pickFromClientPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const r = rect.width / 2;
    const dx = clientX - rect.left - r;
    const dy = clientY - rect.top - r;
    const dist = Math.min(r, Math.sqrt(dx * dx + dy * dy));
    const s = clamp01(dist / r);
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    const h = (angle + 360) % 360;
    emitHsv({ h, s, v: hsv.v });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    pickFromClientPoint(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return;
    pickFromClientPoint(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleHexChange = (raw: string) => {
    setHexDraft(raw);
    const norm = normalizeHex(raw);
    if (norm) {
      setHsv(hexToHsv(norm));
      onChange(norm);
    }
  };

  const handleRandom = () => {
    const h = Math.floor(Math.random() * 360);
    const s = 0.35 + Math.random() * 0.65;
    const v = 0.45 + Math.random() * 0.55;
    emitHsv({ h, s, v });
  };

  const rad = (hsv.h * Math.PI) / 180;
  const radius = size / 2;
  const dotX = radius + Math.cos(rad) * hsv.s * (radius - 2);
  const dotY = radius + Math.sin(rad) * hsv.s * (radius - 2);
  const fullBrightHex = hsvToHex(hsv.h, hsv.s, 1);

  return (
    <div className="border border-[#262632] bg-[#0a0a0c] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="h-4 w-4 shrink-0 border border-[#ecebe4]/50"
            style={{ backgroundColor: hsvToHex(hsv.h, hsv.s, hsv.v) }}
          />
          <span className="truncate text-[10px] font-semibold uppercase tracking-wide text-[#9896a3]">
            {label}
          </span>
        </div>
        <button
          type="button"
          onClick={handleRandom}
          className="inline-flex h-6 items-center gap-1 border border-[#262632] bg-[#16161c] px-1.5 text-[9px] font-medium text-[#d8d4c8] hover:border-[#d6a754] hover:text-[#d6a754]"
          title="Randomize color"
        >
          <Shuffle className="h-2.5 w-2.5" />
          Rand
        </button>
      </div>

      <div className="flex items-center gap-3">
        <div
          className="relative shrink-0 rounded-full border border-[#262632] select-none touch-none"
          style={{ width: size, height: size }}
        >
          <canvas
            ref={canvasRef}
            width={size}
            height={size}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="block h-full w-full cursor-crosshair rounded-full"
            aria-label={`${label} color wheel`}
          />
          <span
            className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.85)]"
            style={{
              left: `${dotX}px`,
              top: `${dotY}px`,
              backgroundColor: hsvToHex(hsv.h, hsv.s, hsv.v),
            }}
          />
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <div className="mb-1 flex items-center justify-between text-[9px] uppercase text-[#6c6a76]">
              <span>Shade</span>
              <span className="tabular-nums text-[#9896a3]">{Math.round(hsv.v * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(hsv.v * 100)}
              onChange={(e) => emitHsv({ ...hsv, v: Number(e.target.value) / 100 })}
              className="h-2.5 w-full cursor-pointer appearance-none rounded-none border border-[#262632]"
              style={{
                background: `linear-gradient(to right, #000000, ${fullBrightHex})`,
              }}
              aria-label={`${label} brightness`}
            />
          </div>

          <div>
            <div className="mb-1 text-[9px] uppercase text-[#6c6a76]">Hex Code</div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={hexDraft}
                onChange={(e) => handleHexChange(e.target.value)}
                maxLength={7}
                spellCheck={false}
                placeholder="#7c5cbf"
                className="h-7 min-w-0 flex-1 border border-[#262632] bg-[#111115] px-2 font-mono text-[11px] uppercase text-[#ecebe4] focus:border-[#d6a754] focus:outline-none"
                aria-label={`${label} hex value`}
              />
              <input
                type="color"
                value={hsvToHex(hsv.h, hsv.s, hsv.v)}
                onChange={(e) => handleHexChange(e.target.value)}
                className="h-7 w-7 shrink-0 cursor-pointer border border-[#262632] bg-[#111115] p-0"
                title={`System color picker for ${label}`}
                aria-label={`${label} system color picker`}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
