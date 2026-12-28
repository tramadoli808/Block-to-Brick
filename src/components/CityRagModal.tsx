import React, { useEffect, useMemo } from 'react';
import { Flame, MapPin, Newspaper, X } from 'lucide-react';
import { buildCityRagEdition, type RagPhotoTheme } from '../game/cityRag';
import type { GameState } from '../game/types';

interface CityRagModalProps {
  open: boolean;
  state: GameState;
  onClose: () => void;
  onJumpToTile: (col: number, row: number) => void;
  onOpenWorldWire: () => void;
}

const RagEditorialIllustration: React.FC<{ theme: RagPhotoTheme }> = ({ theme }) => {
  const sky =
    theme === 'riot' || theme === 'armageddon'
      ? '#4a231c'
      : theme === 'asteroid'
        ? '#59140e'
        : theme === 'solar_emp'
          ? '#1e1038'
          : theme === 'tsunami'
            ? '#17384d'
            : theme === 'zombie'
              ? '#242e18'
              : theme === 'quake'
                ? '#4f3f2f'
                : theme === 'blackout'
                  ? '#121318'
                  : theme === 'crackdown'
                    ? '#1e2736'
                    : '#d6cdb8';
  const darkSky =
    theme === 'blackout' ||
    theme === 'riot' ||
    theme === 'armageddon' ||
    theme === 'crackdown' ||
    theme === 'tsunami' ||
    theme === 'zombie' ||
    theme === 'quake' ||
    theme === 'solar_emp' ||
    theme === 'asteroid';
  const ink = darkSky ? '#e8e0ce' : '#1b1916';
  const accent =
    theme === 'riot' || theme === 'armageddon' || theme === 'asteroid'
      ? '#c94c38'
      : theme === 'tsunami'
        ? '#5cb0d9'
        : theme === 'zombie'
          ? '#9bc456'
          : theme === 'quake'
            ? '#c8a16b'
            : theme === 'solar_emp'
              ? '#4de8b8'
              : theme === 'crackdown'
                ? '#4a7ba7'
                : theme === 'memorial'
                  ? '#c8963e'
                  : '#8b2424';

  return (
    <svg
      viewBox="0 0 280 112"
      className="h-28 w-full border border-[#1a1815] object-cover"
      aria-hidden="true"
    >
      <rect width="280" height="112" fill={sky} />
      {/* Halftone newspaper horizontal scanlines */}
      {Array.from({ length: 18 }).map((_, i) => (
        <line
          key={i}
          x1="0"
          y1={i * 6 + 3}
          x2="280"
          y2={i * 6 + 3}
          stroke={ink}
          strokeOpacity="0.08"
          strokeWidth="1"
        />
      ))}

      {/* Pixel city skyline silhouette */}
      <rect x="12" y="54" width="28" height="58" fill="#1b1916" />
      <rect x="44" y="34" width="34" height="78" fill="#23201c" />
      <rect x="84" y="62" width="26" height="50" fill="#1b1916" />
      <rect x="116" y="24" width="42" height="88" fill="#23201c" />
      <rect x="164" y="44" width="32" height="68" fill="#1b1916" />
      <rect x="202" y="58" width="28" height="54" fill="#23201c" />
      <rect x="234" y="38" width="34" height="74" fill="#1b1916" />

      {/* Window lights (dark in blackout & solar_emp!) */}
      {theme !== 'blackout' && theme !== 'solar_emp' && (
        <g fill={theme === 'riot' || theme === 'asteroid' ? '#e89b48' : theme === 'zombie' ? '#a6c95b' : '#d6a754'} fillOpacity="0.72">
          <rect x="52" y="44" width="5" height="6" />
          <rect x="64" y="44" width="5" height="6" />
          <rect x="52" y="58" width="5" height="6" />
          <rect x="126" y="34" width="6" height="7" />
          <rect x="142" y="34" width="6" height="7" />
          <rect x="126" y="50" width="6" height="7" />
          <rect x="142" y="50" width="6" height="7" />
          <rect x="174" y="54" width="5" height="6" />
          <rect x="244" y="48" width="6" height="6" />
        </g>
      )}

      {/* Theme focal motif */}
      {theme === 'riot' || theme === 'armageddon' ? (
        <g>
          <polygon points="88,62 96,40 104,58 112,32 120,62" fill={accent} />
          <polygon points="204,58 213,38 222,58" fill="#e6ba65" />
        </g>
      ) : theme === 'asteroid' ? (
        <g>
          <polygon points="205,22 276,4 276,18 214,32" fill="#e87a2c" fillOpacity="0.75" />
          <circle cx="206" cy="28" r="10" fill="#ff9e3d" />
          <circle cx="206" cy="28" r="5" fill="#fff2b8" />
          <polygon points="88,62 98,42 108,62" fill="#d94e2c" />
        </g>
      ) : theme === 'solar_emp' ? (
        <g>
          <path d="M0,26 Q70,8 140,28 T280,20" fill="none" stroke="#4de8b8" strokeWidth="5" strokeOpacity="0.5" />
          <path d="M0,36 Q85,18 165,36 T280,28" fill="none" stroke="#a87dff" strokeWidth="4" strokeOpacity="0.5" />
        </g>
      ) : theme === 'tsunami' ? (
        <g>
          <path d="M0,78 Q35,58 70,76 T140,74 T210,72 T280,78 L280,112 L0,112 Z" fill={accent} fillOpacity="0.72" />
          <path d="M0,90 Q45,76 90,90 T180,88 T280,92 L280,112 L0,112 Z" fill="#2c6f91" fillOpacity="0.85" />
        </g>
      ) : theme === 'zombie' ? (
        <g>
          <circle cx="72" cy="28" r="3" fill={accent} fillOpacity="0.7" />
          <circle cx="182" cy="22" r="2.5" fill={accent} fillOpacity="0.65" />
          <circle cx="222" cy="36" r="3.5" fill={accent} fillOpacity="0.55" />
          <path d="M40,98 L68,84 L82,92 L112,78 L142,96 L186,86 L240,98" fill="none" stroke="#9bc456" strokeWidth="2" strokeOpacity="0.65" />
        </g>
      ) : theme === 'quake' ? (
        <g>
          <polyline points="122,42 132,60 124,78 136,104" fill="none" stroke="#f0d9b0" strokeWidth="2.5" />
          <polyline points="178,52 170,70 184,88 176,108" fill="none" stroke="#c8a16b" strokeWidth="2" />
          <polygon points="88,112 104,90 124,112" fill="#63513e" />
        </g>
      ) : theme === 'crackdown' ? (
        <g>
          <rect x="124" y="84" width="12" height="5" fill="#d9534f" />
          <rect x="136" y="84" width="12" height="5" fill="#58a6ff" />
          <polygon points="130,84 106,40 134,40" fill="#58a6ff" fillOpacity="0.22" />
          <polygon points="142,84 166,40 138,40" fill="#d9534f" fillOpacity="0.22" />
        </g>
      ) : theme === 'memorial' ? (
        <g>
          <rect x="116" y="66" width="42" height="34" fill="#dfd7c5" stroke={accent} strokeWidth="2" />
          <circle cx="137" cy="79" r="6" fill="#23201c" />
          <rect x="128" y="86" width="18" height="10" fill="#23201c" />
          <rect x="122" y="102" width="4" height="7" fill="#e6ba65" />
          <rect x="135" y="102" width="4" height="7" fill="#e6ba65" />
          <rect x="148" y="102" width="4" height="7" fill="#c94c5b" />
        </g>
      ) : theme === 'economy' ? (
        <g stroke={accent} strokeWidth="2.5" fill="none">
          <polyline points="20,90 70,78 122,82 172,56 226,48 260,30" />
        </g>
      ) : null}
    </svg>
  );
};

export const CityRagModal: React.FC<CityRagModalProps> = ({
  open,
  state,
  onClose,
  onJumpToTile,
  onOpenWorldWire,
}) => {
  const edition = useMemo(() => buildCityRagEdition(state), [state]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={edition.paperTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col border-2 border-[#1a1815] bg-[#ebe4d3] text-[#171614] shadow-2xl">
        {/* Top Printer Controls Bar */}
        <div className="flex items-center justify-between border-b border-[#b9ae97] bg-[#dfd6c2] px-4 py-2 text-[11px]">
          <div className="flex items-center gap-2 font-mono text-[#544e44]">
            <Newspaper className="h-3.5 w-3.5 text-[#8b2424]" />
            <span>CITY PRESS DISPATCH</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{edition.editionPrice}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenWorldWire();
              }}
              className="border border-[#1a1815]/40 bg-[#ebe4d3] px-2.5 py-1 text-[10px] font-semibold text-[#171614] hover:border-[#1a1815] whitespace-nowrap"
            >
              Archive Wire ({state.newsWire.length})
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close newspaper"
              className="flex h-7 w-7 items-center justify-center border border-[#1a1815]/40 bg-[#ebe4d3] text-[#171614] hover:bg-[#1a1815] hover:text-[#ebe4d3]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Aged Broadsheet */}
        <div className="touch-scroll overflow-y-auto px-4 py-4 sm:px-7 sm:py-5">
          {/* Masthead */}
          <header className="border-b-2 border-[#171614] pb-3 text-center">
            <div className="flex items-center justify-between border-b border-[#9e947f] pb-1.5 font-mono text-[10px] text-[#544e44]">
              <span>{edition.motto}</span>
              <span className="tabular-nums">{edition.issueLine}</span>
            </div>
            <h1
              className="mt-2 text-3xl font-black tracking-tight text-[#141210] sm:text-5xl"
              style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
            >
              {edition.paperTitle}
            </h1>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-[#9e947f] pt-1.5 font-mono text-[10px] text-[#474239] tabular-nums">
              <span>CITY ECON: {edition.marketTicker.economy}%</span>
              <span aria-hidden="true">/</span>
              <span>POLICE HEAT: {edition.marketTicker.heat}%</span>
              <span aria-hidden="true">/</span>
              <span>BANK YIELD: {edition.marketTicker.apyPct}% MO</span>
            </div>
          </header>

          {/* Main 2-Column Editorial Grid */}
          <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-[1.45fr_1fr]">
            {/* Left: Lead Story */}
            <article className="space-y-2.5 md:border-r md:border-[#b9ae97] md:pr-5">
              <div className="text-[10px] font-bold tracking-widest text-[#8b2424] uppercase">
                {edition.lead.kicker}
              </div>
              <h2
                className="text-xl leading-tight font-extrabold text-[#141210] sm:text-2xl"
                style={{ fontFamily: 'Georgia, "Times New Roman", serif', textWrap: 'balance' }}
              >
                {edition.lead.headline}
              </h2>
              <p className="text-xs font-medium leading-snug text-[#474239]">{edition.lead.subhead}</p>

              <figure className="space-y-1 pt-0.5">
                <RagEditorialIllustration theme={edition.lead.photoTheme} />
                <figcaption className="font-mono text-[9px] text-[#5c5549]">{edition.lead.caption}</figcaption>
              </figure>

              <div
                className="space-y-2 text-[13px] leading-relaxed text-[#22201c]"
                style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
              >
                {edition.lead.paragraphs.map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
              </div>

              {edition.lead.effectNote && (
                <div className="border border-[#1a1815] bg-[#dfd6c2] px-3 py-1.5 font-mono text-[10px] font-semibold text-[#171614]">
                  STREET BULLETIN: {edition.lead.effectNote}
                </div>
              )}
            </article>

            {/* Right: Blotter, Street Standings & Memorial Wall */}
            <aside className="space-y-4">
              {/* Precinct & Corner Blotter */}
              <section className="space-y-2 border-b border-[#b9ae97] pb-3">
                <h3
                  className="border-b border-[#1a1815] pb-1 text-xs font-bold tracking-wider uppercase"
                  style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
                >
                  Corner Blotter
                </h3>
                <ul className="space-y-1.5 text-[11px] leading-snug text-[#292622]">
                  {edition.blotter.map((b, i) => (
                    <li key={i}>
                      <span className="font-mono text-[9px] font-bold text-[#8b2424]">{b.tag}</span>
                      <span className="mx-1 text-[#787061]">·</span>
                      <span>{b.text}</span>
                    </li>
                  ))}
                </ul>
              </section>

              {/* Street Memorials & Obituaries */}
              <section className="space-y-2 border-b border-[#b9ae97] pb-3">
                <div className="flex items-center justify-between border-b border-[#1a1815] pb-1">
                  <h3
                    className="flex items-center gap-1 text-xs font-bold tracking-wider uppercase"
                    style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
                  >
                    <Flame className="h-3 w-3 text-[#8b2424]" /> Street Memorials
                  </h3>
                  <span className="font-mono text-[9px] text-[#5c5549] tabular-nums">
                    {state.memorials.length} murals
                  </span>
                </div>
                {edition.obituaries.length === 0 ? (
                  <p className="text-[11px] italic text-[#5c5549]">
                    No brick murals painted yet across the blocks.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {edition.obituaries.map(({ memorial, tileLabel }) => (
                      <div key={memorial.id} className="border border-[#c5bba5] bg-[#e3dac6] p-2 text-[11px]">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-bold text-[#141210]">{memorial.name}</span>
                          <span className="font-mono text-[9px] text-[#5c5549] tabular-nums">
                            {memorial.yearDied}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#544e44]">
                          {memorial.rank}
                          {memorial.gangTag ? ` · ${memorial.gangTag}` : ''}
                        </div>
                        <div className="mt-0.5 text-[10px] italic text-[#3a362f]">{memorial.cause}</div>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onJumpToTile(memorial.col, memorial.row);
                          }}
                          className="mt-1.5 inline-flex items-center gap-1 font-mono text-[9px] font-semibold text-[#8b2424] hover:underline"
                        >
                          <MapPin className="h-2.5 w-2.5" />
                          Visit Mural at {tileLabel} ({memorial.col},{memorial.row})
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Block Power Index */}
              <section className="space-y-1.5">
                <h3
                  className="border-b border-[#1a1815] pb-1 text-xs font-bold tracking-wider uppercase"
                  style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
                >
                  Block Control Index
                </h3>
                <div className="divide-y divide-[#c9bfaa] font-mono text-[10px]">
                  {edition.turfStandings.map((g) => (
                    <div key={g.id} className="flex items-center justify-between py-1">
                      <span className="flex items-center gap-1.5 truncate font-semibold text-[#171614]">
                        <span className="inline-block h-2.5 w-2.5 shrink-0 border border-[#1a1815]" style={{ backgroundColor: g.color }} />
                        {g.tag} · {g.name}
                      </span>
                      <span className="shrink-0 text-[#474239] tabular-nums">
                        {g.blocks} blk · {g.strength} str
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </aside>
          </div>

          {/* Local Classifieds Strip */}
          <footer className="mt-5 border-t-2 border-[#171614] pt-3">
            <div className="mb-2 font-mono text-[9px] font-bold tracking-widest text-[#544e44] uppercase">
              Neighborhood Classifieds &amp; Notices
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {edition.classifieds.map((ad, i) => (
                <div key={i} className="border border-dashed border-[#6e6656] bg-[#e5ddc9] p-2">
                  <div className="font-mono text-[9px] font-bold text-[#171614]">{ad.title}</div>
                  <p className="mt-0.5 text-[10px] leading-snug text-[#474239]">{ad.body}</p>
                </div>
              ))}
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
};
