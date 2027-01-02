import React from 'react';
import { X } from 'lucide-react';
import { COVER_PALETTES, sanitizeCoverRecipe } from '../game/musicRedux';
import type {
  MusicCoverPaletteId,
  MusicCoverRecipe,
  MusicCoverTitleAlign,
  MusicCoverTitlePos,
  PlayerState,
} from '../game/types';
import { CoverArtCanvas } from './CoverArtCanvas';

interface CoverArtStudioModalProps {
  open: boolean;
  onClose: () => void;
  recipe: MusicCoverRecipe;
  onChange: (next: MusicCoverRecipe) => void;
  title: string;
  artistName: string;
  subgenre?: string;
  player: PlayerState;
}

export const CoverArtStudioModal: React.FC<CoverArtStudioModalProps> = ({
  open,
  onClose,
  recipe,
  onChange,
  title,
  artistName,
  subgenre,
  player,
}) => {
  if (!open) return null;
  const clean = sanitizeCoverRecipe(recipe);

  const patch = (partial: Partial<MusicCoverRecipe>) => {
    onChange(sanitizeCoverRecipe({ ...clean, ...partial }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label="Cover Art Studio">
      <div className="w-full max-w-md border border-[#262632] bg-[#111115] p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-[#262632] pb-2">
          <div>
            <h3 className="text-xs font-semibold text-[#ecebe4]">Cover Art Studio</h3>
            <p className="text-[10px] text-[#9896a3]">Pen &amp; Pixel classic or minimalist color-blocked jacket</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-[#262632] bg-[#141419] p-1 text-[#9896a3] hover:text-[#ecebe4]"
            aria-label="Close cover studio"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
          <CoverArtCanvas
            recipe={clean}
            title={title || 'Block Classic'}
            artistName={artistName}
            subgenre={subgenre}
            player={player}
            size={156}
          />

          <div className="w-full min-w-0 flex-1 space-y-2.5 text-[10px]">
            <div className="space-y-1">
              <div className="text-[#9896a3]">Template</div>
              <div className="grid grid-cols-2 border border-[#262632] bg-[#0a0a0c]">
                <button
                  type="button"
                  onClick={() => patch({ template: 'pen_and_pixel' })}
                  className={`h-7 font-medium ${clean.template === 'pen_and_pixel' ? 'bg-[#231b35] text-[#ecebe4]' : 'text-[#9896a3]'}`}
                >
                  Pen &amp; Pixel
                </button>
                <button
                  type="button"
                  onClick={() => patch({ template: 'abstract' })}
                  className={`h-7 border-l border-[#262632] font-medium ${clean.template === 'abstract' ? 'bg-[#231b35] text-[#ecebe4]' : 'text-[#9896a3]'}`}
                >
                  Abstract
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-[#9896a3]">Palette</div>
              <div className="grid grid-cols-3 gap-1">
                {COVER_PALETTES.map((pal) => (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => patch({ palette: pal.id as MusicCoverPaletteId })}
                    className={`flex items-center gap-1 border px-1.5 py-1 text-left ${
                      clean.palette === pal.id ? 'border-[#d6a754] bg-[#1d1810] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                    }`}
                  >
                    <span className="h-2.5 w-2.5 shrink-0 border border-black" style={{ backgroundColor: pal.accent }} />
                    <span className="truncate text-[9px]">{pal.label.split(' ')[0]}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-[#9896a3]">Motif</div>
              <div className="grid grid-cols-4 border border-[#262632] bg-[#0a0a0c]">
                {(clean.template === 'pen_and_pixel' ? ['Cash', 'Fire', 'Sky', 'Ice'] : ['Bar', 'Diag', 'Disc', 'Box']).map((lbl, idx) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => patch({ motif: idx })}
                    className={`h-6 text-[9px] ${idx > 0 ? 'border-l border-[#262632]' : ''} ${
                      clean.motif === idx ? 'bg-[#231b35] text-[#ecebe4]' : 'text-[#9896a3]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="text-[#9896a3]">Title Y</div>
                <div className="grid grid-cols-3 border border-[#262632] bg-[#0a0a0c]">
                  {(['top', 'center', 'bottom'] as MusicCoverTitlePos[]).map((pos, idx) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => patch({ titlePos: pos })}
                      className={`h-6 text-[9px] uppercase ${idx > 0 ? 'border-l border-[#262632]' : ''} ${
                        clean.titlePos === pos ? 'bg-[#231b35] text-[#ecebe4]' : 'text-[#9896a3]'
                      }`}
                    >
                      {pos[0]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-[#9896a3]">Align</div>
                <div className="grid grid-cols-3 border border-[#262632] bg-[#0a0a0c]">
                  {(['left', 'center', 'right'] as MusicCoverTitleAlign[]).map((al, idx) => (
                    <button
                      key={al}
                      type="button"
                      onClick={() => patch({ titleAlign: al })}
                      className={`h-6 text-[9px] uppercase ${idx > 0 ? 'border-l border-[#262632]' : ''} ${
                        clean.titleAlign === al ? 'bg-[#231b35] text-[#ecebe4]' : 'text-[#9896a3]'
                      }`}
                    >
                      {al[0]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => patch({ advisory: !clean.advisory })}
              className={`h-7 w-full border px-2 font-semibold ${
                clean.advisory ? 'border-[#ecebe4] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
              }`}
            >
              Parental Advisory: {clean.advisory ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="h-8 w-full border border-[#7c5cbf] bg-[#231b35] text-[11px] font-semibold text-[#ecebe4] hover:border-[#d5c6f2]"
        >
          Use This Cover
        </button>
      </div>
    </div>
  );
};
