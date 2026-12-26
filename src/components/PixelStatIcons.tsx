import React from 'react';

export type PixelStatId = 'hp' | 'food' | 'clout' | 'heat' | 'stress' | 'fresh' | 'gear';

export interface StatColorSpec {
  iconColor: string;
  barColor: string;
  critical: boolean;
}

/**
 * Resolves pure signature stat colors with dynamic warning/alert transitions.
 * - Heat icon is strictly 2 colors (red + blue), bar flips blue -> red at 45+.
 * - Stress icon and bar are strictly white (#f2f2f0).
 * - HP flashes when critical (<30%).
 */
export function getDynamicStatColors(
  stat: Exclude<PixelStatId, 'gear'>,
  value: number,
  max = 100,
  opts?: { gearStack?: number }
): StatColorSpec {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;

  switch (stat) {
    case 'hp': {
      const critical = pct < 30;
      const heavyStrain = (opts?.gearStack ?? 0) >= 2;
      if (critical) return { iconColor: '#ff3b4e', barColor: '#ff3b4e', critical: true };
      if (heavyStrain) return { iconColor: '#e0457b', barColor: '#e0457b', critical: false };
      if (pct < 60) return { iconColor: '#e0584c', barColor: '#e0584c', critical: false };
      return { iconColor: '#d93d4a', barColor: '#d93d4a', critical: false };
    }
    case 'food': {
      if (pct < 38) return { iconColor: '#e8663a', barColor: '#e8663a', critical: true };
      if (pct < 60) return { iconColor: '#d9a441', barColor: '#d9a441', critical: false };
      return { iconColor: '#e8b648', barColor: '#e8b648', critical: false };
    }
    case 'clout': {
      if (pct >= 62) return { iconColor: '#e5b84b', barColor: '#e5b84b', critical: false };
      return { iconColor: '#3bb273', barColor: '#3bb273', critical: false };
    }
    case 'heat': {
      const hot = value >= 45;
      return {
        iconColor: hot ? '#e04848' : '#3b82f6',
        barColor: hot ? '#e04848' : '#3b82f6',
        critical: value >= 75,
      };
    }
    case 'stress': {
      return {
        iconColor: '#f2f2f0',
        barColor: '#f2f2f0',
        critical: value >= 80,
      };
    }
    case 'fresh': {
      if (pct >= 75) return { iconColor: '#5cc8ff', barColor: '#5cc8ff', critical: false };
      if (pct < 30) return { iconColor: '#687485', barColor: '#687485', critical: false };
      return { iconColor: '#4d96d8', barColor: '#4d96d8', critical: false };
    }
  }
}

/**
 * Crisp 16x16 integer-grid pixel art SVG stat icons.
 * Strict rules:
 * - Single pure color per icon (no black outlines, no white highlights)
 * - Heat icon ONLY uses 2 colors: red (#e04848) and blue (#3b82f6)
 * - Stress uses pure white (#f2f2f0)
 */
export const PixelStatIcon: React.FC<{
  id: PixelStatId;
  color?: string;
  size?: number;
  flash?: boolean;
  className?: string;
}> = ({ id, color, size = 14, flash = false, className = '' }) => {
  const fill = color ?? (id === 'stress' ? '#f2f2f0' : id === 'hp' ? '#d93d4a' : '#d8d4c8');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`shrink-0 ${flash ? 'animate-pulse' : ''} ${className}`}
    >
      {id === 'hp' && (
        // Pure single-color 16x16 pixel heart
        <g fill={fill}>
          <rect x="3" y="3" width="3" height="1" />
          <rect x="10" y="3" width="3" height="1" />
          <rect x="2" y="4" width="5" height="1" />
          <rect x="9" y="4" width="5" height="1" />
          <rect x="1" y="5" width="14" height="3" />
          <rect x="2" y="8" width="12" height="1" />
          <rect x="3" y="9" width="10" height="1" />
          <rect x="4" y="10" width="8" height="1" />
          <rect x="5" y="11" width="6" height="1" />
          <rect x="6" y="12" width="4" height="1" />
          <rect x="7" y="13" width="2" height="1" />
        </g>
      )}

      {id === 'food' && (
        // Pure single-color 16x16 pixel burger
        <g fill={fill}>
          <rect x="4" y="3" width="8" height="1" />
          <rect x="3" y="4" width="10" height="1" />
          <rect x="2" y="5" width="12" height="2" />
          <rect x="1" y="8" width="14" height="2" />
          <rect x="2" y="11" width="12" height="2" />
          <rect x="3" y="13" width="10" height="1" />
        </g>
      )}

      {id === 'clout' && (
        // Pure single-color 16x16 pixel crown
        <g fill={fill}>
          <rect x="7" y="2" width="2" height="2" />
          <rect x="1" y="4" width="2" height="2" />
          <rect x="13" y="4" width="2" height="2" />
          <rect x="6" y="4" width="4" height="2" />
          <rect x="2" y="6" width="3" height="2" />
          <rect x="5" y="6" width="6" height="2" />
          <rect x="11" y="6" width="3" height="2" />
          <rect x="2" y="8" width="12" height="4" />
          <rect x="2" y="13" width="12" height="1" />
        </g>
      )}

      {id === 'heat' && (
        // STRICTLY 2 colors ONLY: red (#e04848) and blue (#3b82f6) police siren lightbar
        <g>
          {/* Left siren dome: RED */}
          <rect x="2" y="4" width="5" height="2" fill="#e04848" />
          <rect x="1" y="6" width="7" height="5" fill="#e04848" />
          {/* Right siren dome: BLUE */}
          <rect x="9" y="4" width="5" height="2" fill="#3b82f6" />
          <rect x="8" y="6" width="7" height="5" fill="#3b82f6" />
          {/* Lightbar rays: left RED, right BLUE */}
          <rect x="3" y="1" width="2" height="2" fill="#e04848" />
          <rect x="11" y="1" width="2" height="2" fill="#3b82f6" />
          {/* Base rail split cleanly RED / BLUE */}
          <rect x="1" y="12" width="7" height="2" fill="#e04848" />
          <rect x="8" y="12" width="7" height="2" fill="#3b82f6" />
        </g>
      )}

      {id === 'stress' && (
        // Pure single-color WHITE (#f2f2f0) 16x16 pixel lightning bolt
        <g fill="#f2f2f0">
          <rect x="8" y="1" width="4" height="2" />
          <rect x="6" y="3" width="5" height="2" />
          <rect x="4" y="5" width="6" height="2" />
          <rect x="2" y="7" width="11" height="2" />
          <rect x="6" y="9" width="6" height="2" />
          <rect x="5" y="11" width="5" height="2" />
          <rect x="4" y="13" width="4" height="2" />
        </g>
      )}

      {id === 'fresh' && (
        // Pure single-color 16x16 pixel diamond sparkle
        <g fill={fill}>
          <rect x="4" y="3" width="8" height="1" />
          <rect x="3" y="4" width="10" height="1" />
          <rect x="2" y="5" width="12" height="2" />
          <rect x="3" y="7" width="10" height="1" />
          <rect x="4" y="8" width="8" height="1" />
          <rect x="5" y="9" width="6" height="1" />
          <rect x="6" y="10" width="4" height="1" />
          <rect x="7" y="11" width="2" height="2" />
        </g>
      )}

      {id === 'gear' && (
        // Pure single-color 16x16 pixel vial/syringe glyph
        <g fill={fill}>
          <rect x="6" y="1" width="4" height="1" />
          <rect x="7" y="2" width="2" height="2" />
          <rect x="5" y="4" width="6" height="2" />
          <rect x="4" y="6" width="8" height="6" />
          <rect x="5" y="12" width="6" height="2" />
          <rect x="7" y="14" width="2" height="1" />
        </g>
      )}
    </svg>
  );
};
