import React from 'react';
import { PixelStatIcon } from './PixelStatIcons';
import { playSfx } from '../game/audio';
import { STEROID_SOURCE_SPEC, getPerceptionBonus } from '../game/bodyAndEncounters';
import { DRUG_TIER_CATALOG } from '../game/data';
import { CRISIS_META, getChaosScore, type LifeActivityId } from '../game/engine';
import { flipDrugStash, useFromDrugStash } from '../game/hoodCulture';
import { isRecordInActiveSector } from '../game/region';
import type { DrugTierId, GameState, VehicleRecord, WeaponInstance } from '../game/types';
import { canUseTurnAction, getTurnActionCount } from '../game/utils';

export type ActivityCategory = 'all' | 'pulse' | 'hustles' | 'underworld' | 'gambling' | 'crisis';

interface SelfActivitiesTabProps {
  state: GameState;
  category: ActivityCategory;
  onSelectCategory: (cat: ActivityCategory) => void;
  wager: number;
  onSelectWager: (amt: number) => void;
  carryWeapon: WeaponInstance | null;
  activeVehicle: VehicleRecord | null;
  onLifeActivity: (act: LifeActivityId) => void;
  onTriggerEncounter: () => void;
  onGambling: (game: 'dice' | 'blackjack' | 'lottery' | 'ceelo' | 'prop_bet', amt: number) => void;
  onSteroidDeal: (source: 'locker' | 'plug') => void;
  onOpenBodyTab: () => void;
  onJumpToTile: (col: number, row: number) => void;
  onSetState: React.Dispatch<React.SetStateAction<GameState>>;
  onToast: (msg: string) => void;
}

const PULSE_ACTIONS: Array<[LifeActivityId, string, string, (s: GameState) => boolean]> = [
  ['meditate', 'Meditate (Free)', '-22 stress · -4 heat · +karma', () => true],
  ['block_cookout', 'Block Cookout ($45)', '+35 food · +6 bond all · -4 chaos', (s) => s.player.cash >= 45],
  ['burner_swap', 'Burner Swap ($25)', '-10 heat · +2 tech · swap line', (s) => s.player.cash >= 25],
  ['soup_kitchen', 'Soup Kitchen Shift', '+10 karma · +14 food · -5 heat', () => true],
  ['spar_pit', 'Sparring Pit ($15)', '+4 combat · +4 maxHP · -6 hp', (s) => s.player.cash >= 15],
  ['club', 'Night Out ($40)', '-24 stress · +6 clout', (s) => s.player.cash >= 40],
  ['lay_low_clean', 'Lay Low Indoors ($35)', '-16 heat · -14 stress · +8 hp', (s) => s.player.cash >= 35],
  ['bribe_heat', 'Bribe Sergeant ($130)', '-28 heat · patrol eyes only', (s) => s.player.cash >= 130],
];

const QUICK_MAP_STOPS = [
  ['strip_club', 'Strip Club'],
  ['nightclub', 'Nightclub'],
  ['stash_house', 'Stash House'],
  ['autoshop', 'Auto Shop'],
  ['laundromat', 'Laundromat'],
  ['studio', 'Studio'],
  ['dock', 'Harbor Dock'],
  ['courthouse', 'Courthouse'],
  ['bank', 'Bank'],
  ['court', 'Park / Court'],
] as const;

export const SelfActivitiesTab: React.FC<SelfActivitiesTabProps> = ({
  state,
  category,
  onSelectCategory,
  wager,
  onSelectWager,
  carryWeapon,
  activeVehicle,
  onLifeActivity,
  onTriggerEncounter,
  onGambling,
  onSteroidDeal,
  onOpenBodyTab,
  onJumpToTile,
  onSetState,
  onToast,
}) => {
  const ck = state.city.activeCrisis?.kind ?? null;
  const chaosPct = getChaosScore(state);
  const pSkills = state.player.skills;

  const canCutPower = (pSkills?.tech ?? 0) >= 15 || (pSkills?.street ?? 0) >= 22;
  const canFence = (pSkills?.street ?? 0) >= 12 || Boolean(state.player.gangId);
  const canExtort = Boolean(carryWeapon || state.player.gangId || getPerceptionBonus(state.player).intimidateBonus >= 10);
  const canHeist = Boolean(
    carryWeapon &&
    carryWeapon.maxAmmo > 0 &&
    (state.player.streetRankIndex >= 2 || state.player.clout >= 75 || (pSkills?.street ?? 0) >= 35)
  );
  const canBrokerCalm = Boolean(ck && ck !== 'asteroid' && (state.player.clout >= 35 || (state.player.karma ?? 0) >= 15));
  const canArmoredLoot = ck === 'riot' || ck === 'blackout' || ck === 'armageddon' || ck === 'solar_emp' || ck === 'asteroid';
  const canGenFlip = (ck === 'blackout' || ck === 'armageddon' || ck === 'solar_emp') && state.player.cash >= 70;
  const canRunChk = ck === 'crackdown' || ck === 'armageddon';

  const walkReady = canUseTurnAction(state, 'encounter:walk', 1);
  const tableUsed = getTurnActionCount(state, 'gamble:table');
  const tableLeft = Math.max(0, 3 - tableUsed);
  const canLotto = canUseTurnAction(state, 'gamble:lottery', 1);

  const showSection = (cat: Exclude<ActivityCategory, 'all'>) => {
    if (category === 'all') {
      return cat === 'crisis' ? Boolean(ck) : true;
    }
    return category === cat;
  };

  const renderCrisisSection = () => {
    const activeProps = state.properties.filter((pr) => isRecordInActiveSector(state, pr.sectorKey));
    const fortifyCost = Math.min(180, Math.max(65, activeProps.length * 65));
    const ops: Array<[LifeActivityId, string, string, boolean]> = [
      [
        'fortify_block',
        `Fortify Owned Blocks ($${fortifyCost})`,
        activeProps.length > 0 ? '3m loot immunity across all blocks here' : 'Own at least 1 property in this city first',
        activeProps.length > 0 && state.player.cash + state.player.bank >= fortifyCost,
      ],
    ];
    if (ck !== 'asteroid') {
      ops.push([
        'broker_calm',
        'Broker Street Calm',
        canBrokerCalm ? '-22 chaos · -1m active crisis' : 'Active crisis + Clout 35/Karma 15',
        canBrokerCalm,
      ]);
    }
    if (ck === 'tsunami') {
      ops.push(
        ['sandbag_block', 'Sandbag Waterfront ($45)', 'Shields flooded blocks · +karma', state.player.cash >= 45],
        ['salvage_flood', 'Salvage Flooded Freight', 'Pull cargo & cash from surge', true],
        ['rescue_locals', 'Rescue Stranded Locals', '+karma · +clout · fatigue risk', true]
      );
    } else if (ck === 'zombie') {
      ops.push(
        ['clear_infected', 'Clear Infected Block', Boolean(carryWeapon) ? 'Armed sweep · cash & clout' : 'Risky unarmed · bring carry iron', true],
        ['scavenge_meds', 'Scavenge Med Supplies', 'Loot trauma kits & sell surplus', true]
      );
    } else if (ck === 'quake') {
      ops.push(
        ['excavate_shop', 'Excavate Collapsed Shop', 'Pull cash & gear from rubble', true],
        ['aid_rubble', 'Pull Survivors From Rubble', '+karma · +clout · strain risk', true]
      );
    } else if (ck === 'solar_emp') {
      ops.push(
        ['crack_atm', 'Crack Dead ATM', 'Pry cash from offline vault · +heat', true],
        ['flip_radios', 'Flip Hand-Crank Radios ($50)', 'High demand during blackout', state.player.cash >= 50],
        ['sell_generators', 'Flip Generators ($70)', canGenFlip ? '+$110–190 net profit' : 'Requires $70 cash', canGenFlip]
      );
    } else if (ck === 'asteroid') {
      ops.push(
        ['end_days_party', 'Throw Last-Night Block Party', 'Burn stress · max clout & karma', true],
        ['settle_scores', 'Settle Final Scores', 'Confront rivals before impact', true],
        ['loot_store', 'Loot Shuttered Store', 'Last-days haul · zero consequence', canArmoredLoot]
      );
    } else {
      ops.push(
        ['loot_store', 'Loot Shuttered Store', canArmoredLoot ? '+$140–330 · +18 heat · +8 chaos' : 'Requires Blackout/Riot/Armageddon', canArmoredLoot],
        ['sell_generators', 'Flip Generators ($70)', canGenFlip ? '+$110–190 net profit' : 'Requires Blackout/Armageddon + $70', canGenFlip],
        ['run_checkpoint', 'Run Barricade Smuggle', canRunChk ? '+$210–400 · extreme heat' : 'Requires Crackdown/Armageddon', canRunChk]
      );
    }

    return (
      <section
        className="space-y-2.5 border bg-[#111115] p-4 md:col-span-2"
        style={{ borderColor: ck ? CRISIS_META[ck].accent : '#262632' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#ecebe4]">Crisis Survival &amp; Block Defense</h3>
          <span
            className="text-[10px] font-medium tabular-nums"
            style={{ color: ck ? CRISIS_META[ck].accent : '#9896a3' }}
          >
            {ck ? `${CRISIS_META[ck].title} · ${state.city.activeCrisis?.monthsLeft}m` : 'No active crisis'}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          {ops.map(([id, title, sub, avail]) => {
            const canDo = avail && canUseTurnAction(state, `life:${id}`, 1);
            const done = !canUseTurnAction(state, `life:${id}`, 1);
            return (
              <button
                key={id}
                type="button"
                disabled={!canDo}
                onClick={() => onLifeActivity(id)}
                className="flex flex-col items-start border border-[#c8963e]/50 bg-[#1a1610] p-2.5 text-left hover:border-[#d6a754] disabled:opacity-40"
              >
                <span className="text-xs font-semibold text-[#ecebe4]">
                  {title}{done && ' · Done'}
                </span>
                <span className="text-[10px] text-[#9896a3]">{sub}</span>
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  const underworldGroups: Array<{ label: string; items: Array<[LifeActivityId, string, string, boolean]> }> = [
    {
      label: 'Petty & Recon',
      items: [
        ['pickpocket', 'Pickpocket', 'Low risk · +8 heat', true],
        ['shoplift', 'Shoplift Merch', 'Quick flip · +6 heat', true],
        ['porch_pirate', 'Porch Pirate', 'Suburbs parcels · +10 heat', true],
        ['fence_goods', 'Fence Hot Tech', canFence ? '+$95–150 · +10 heat' : 'Need Street 12+ or gang', canFence],
        ['scanner_sweep', 'Police Scanner ($40)', '-10 heat · ambush shield 1m', state.player.cash >= 40],
      ],
    },
    {
      label: 'Tech & Racket',
      items: [
        ['card_skimming', 'Clone ATM Cards', 'Tech skill · +$80+ · +12 heat', true],
        [
          'front_skim',
          'Skim Front Books',
          state.properties.some((pr) => pr.isFront) || (pSkills?.business ?? 0) >= 25
            ? '+$110+ · Business/Front'
            : 'Need Front or Biz 25+',
          state.properties.some((pr) => pr.isFront) || (pSkills?.business ?? 0) >= 25,
        ],
        ['drug_corner', 'Trap Corner', '$95+ · +Street Smarts', true],
        ['extortion', 'Shake Down Store', canExtort ? '$120+ · +18 heat' : 'Need weapon/crew/muscle', canExtort],
        [
          'frame_rival',
          'Frame Rival ($50)',
          'Sparks beef · +12 chaos',
          state.player.cash >= 50 && state.gangs.filter((g) => g.isActive && g.id !== state.player.gangId).length >= 2,
        ],
      ],
    },
    {
      label: 'Heavy Scores',
      items: [
        ['burglary', 'Burglary', 'Tech & weapon help haul', true],
        ['boost_car', 'Boost a Whip', 'Tech helps · high heat', true],
        ['chop_shop', 'Strip Whip for Parts', activeVehicle ? '68% value cash · strips car' : 'Requires active whip', Boolean(activeVehicle)],
        ['cut_power', 'Cut Substation Power', canCutPower ? '+28 chaos · can ignite BLACKOUT' : 'Need Tech 15+ or Street 22+', canCutPower],
        ['armored_heist', 'Armored Van Score', canHeist ? '$460–$850 · extreme heat' : 'Need gun + R2/75 clout', canHeist],
      ],
    },
  ];

  const st = state.player.drugStash ?? { herb: 0, pills: 0, hard: 0 };
  const cornerLeft = Math.max(0, 2 - getTurnActionCount(state, 'drug:corner'));
  const bulkReady = canUseTurnAction(state, 'drug:bulk', 1);
  const useLeft = Math.max(0, 2 - getTurnActionCount(state, 'drug:use'));

  return (
    <div className="space-y-4">
      {/* Top Filter Bar & Turn Capacity Strip */}
      <div className="flex flex-col gap-2.5 border border-[#262632] bg-[#111115] p-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid grid-cols-3 border border-[#262632] bg-[#0a0a0c] sm:grid-cols-6">
          {(
            [
              ['all', 'All'],
              ['pulse', 'Pulse'],
              ['hustles', 'Hustles'],
              ['underworld', 'Crime & Stash'],
              ['gambling', 'Gambling'],
              ['crisis', 'Crisis'],
            ] as const
          ).map(([id, lbl], idx) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectCategory(id)}
              className={`relative h-8 border-[#262632] px-2 text-[11px] font-medium whitespace-nowrap ${
                idx % 3 !== 0 ? 'border-l' : ''
              } ${idx >= 3 ? 'border-t sm:border-t-0 sm:border-l' : ''} ${
                category === id ? 'bg-[#18181f] text-[#ecebe4]' : 'text-[#9896a3] hover:text-[#ecebe4]'
              }`}
            >
              {lbl}
              {id === 'crisis' && ck && (
                <span
                  className="ml-1 inline-block h-1.5 w-1.5 align-middle"
                  style={{ backgroundColor: CRISIS_META[ck].accent }}
                />
              )}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums">
          <span className="text-[#9896a3]">
            Chaos:{' '}
            <span className={chaosPct >= 70 ? 'font-semibold text-[#d96363]' : chaosPct >= 45 ? 'font-semibold text-[#d6a754]' : 'text-[#4fb477]'}>
              {chaosPct}%
            </span>
          </span>
          <span className="text-[#9896a3]">
            Walk:{' '}
            <span className={walkReady ? 'font-semibold text-[#d6a754]' : 'text-[#6c6a76]'}>
              {walkReady ? 'Ready' : 'Done'}
            </span>
          </span>
          <span className="text-[#9896a3]">
            Hands:{' '}
            <span className={tableLeft > 0 ? 'font-semibold text-[#ecebe4]' : 'text-[#6c6a76]'}>
              {tableLeft}/3
            </span>
          </span>
          {(state.player.nextPropDiscountPct ?? 0) > 0 && (
            <span className="font-medium text-[#4fb477]">Deed Tip: -{state.player.nextPropDiscountPct}%</span>
          )}
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Auto-pinned Active Crisis Survival Ops at Top */}
        {showSection('crisis') && renderCrisisSection()}

        {/* PULSE & COMMUNITY */}
        {showSection('pulse') && (
          <section className="space-y-2.5 border border-[#262632] bg-[#111115] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#ecebe4]">Pulse, Crew &amp; Community</h3>
              <button
                type="button"
                onClick={onOpenBodyTab}
                className="text-[10px] text-[#4fb477] underline"
              >
                Workouts &amp; Doctor → Body
              </button>
            </div>
            <button
              type="button"
              disabled={!walkReady}
              onClick={onTriggerEncounter}
              className="flex w-full items-center justify-between border border-[#c8963e]/70 bg-[#1e1810] px-3 py-2.5 text-left hover:border-[#d6a754] disabled:opacity-40"
            >
              <div>
                <div className="text-xs font-semibold text-[#d6a754]">
                  Walk the Block{!walkReady && ' · Done'}
                </div>
                <div className="text-[10px] text-[#9896a3]">Trigger live street encounter</div>
              </div>
              <span className="text-[10px] font-semibold text-[#d6a754] tabular-nums">
                {walkReady ? '1/1' : '0/1'}
              </span>
            </button>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {PULSE_ACTIONS.map(([id, title, sub, availFn]) => {
                const avail = availFn(state);
                const canDo = avail && canUseTurnAction(state, `life:${id}`, 1);
                const done = !canUseTurnAction(state, `life:${id}`, 1);
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!canDo}
                    onClick={() => onLifeActivity(id)}
                    className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477] disabled:opacity-40"
                  >
                    <span className="text-xs font-semibold text-[#ecebe4]">
                      {title}{done && ' · Done'}
                    </span>
                    <span className="text-[10px] text-[#9896a3]">{sub}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* STREET HUSTLES */}
        {showSection('hustles') && (
          <section className="space-y-2.5 border border-[#262632] bg-[#111115] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#4fb477]">Street Hustles &amp; Flips</h3>
              <span className="text-[10px] text-[#9896a3]">Legit &amp; gray-market paper</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {(
                [
                  ['delivery', 'Delivery Run', activeVehicle ? '+$95+ (car)' : '+$55 courier', true],
                  ['mixtape', 'Sell Mixtape', 'Music skill · cash + 9 clout', true],
                  ['sneaker_resell', 'Resell Sneakers ($80)', '+$55–120 net · +8 fresh (Biz)', state.player.cash >= 80],
                  ['backyard_cuts', 'Porch Clippers & Cuts', '+$45+ · +5 clout · +4 fresh', true],
                  ['scrap_salvage', 'Scrap Copper Haul', '+$48–110 · physical labor', true],
                  ['finder_tip', 'Deed Bird-Dog Tip', '+$60–95 · 15% off next deed', true],
                  ['street_race', 'Underground Race ($40)', activeVehicle ? 'Win $160+ · -12% car' : 'Requires active car', Boolean(activeVehicle) && state.player.cash >= 40],
                  ['crypto_flip', 'Crypto Flip ($60)', 'Tech & Biz · volatile swing', state.player.cash + state.player.bank >= 60],
                ] as Array<[LifeActivityId, string, string, boolean]>
              ).map(([id, title, sub, avail]) => {
                const canDo = avail && canUseTurnAction(state, `life:${id}`, 1);
                const done = !canUseTurnAction(state, `life:${id}`, 1);
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!canDo}
                    onClick={() => onLifeActivity(id)}
                    className="flex flex-col items-start border border-[#262632] bg-[#0a0a0c] p-2.5 text-left hover:border-[#4fb477] disabled:opacity-40"
                  >
                    <span className="text-xs font-semibold text-[#ecebe4]">
                      {title}{done && ' · Done'}
                    </span>
                    <span className="text-[10px] text-[#9896a3]">{sub}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* UNDERWORLD OPS & STASH */}
        {showSection('underworld') && (
          <section className="space-y-3 border border-[#262632] bg-[#111115] p-4 md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#d6a754]">Underworld Ops, Stash &amp; Heavy Crime</h3>
              {(state.player.karma ?? 0) <= -25 && (
                <span className="text-[10px] text-[#d96363]">Dark Karma: -15% Plug Guns</span>
              )}
            </div>

            {/* Tiered Drug Stash Ledger */}
            <div className="space-y-2 border border-[#262632] bg-[#0a0a0c] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] tabular-nums">
                <span className="font-semibold text-[#ecebe4]">
                  Street Stash Ledger · Tol {state.player.drugTolerance ?? 0}% · Trap Heat {state.player.trapHeat ?? 0}%
                </span>
                <span className="text-[#9896a3]">
                  Flips {cornerLeft}/2 · Bulk {bulkReady ? '1/1' : '0/1'} · Use {useLeft}/2
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(['herb', 'pills', 'hard'] as DrugTierId[]).map((tier) => {
                  const spec = DRUG_TIER_CATALOG[tier];
                  const qty = st[tier] ?? 0;
                  return (
                    <div key={tier} className="space-y-1.5 border border-[#262632] bg-[#111115] p-2.5 text-[11px]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-[#ecebe4]">{spec.name}</span>
                        <span className="font-semibold text-[#d6a754] tabular-nums">{qty}u</span>
                      </div>
                      <p className="text-[10px] text-[#9896a3] tabular-nums">
                        ${spec.streetPriceMin}–${spec.streetPriceMax}/u · +{spec.flipHeat} heat
                      </p>
                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          disabled={qty < 1 || cornerLeft <= 0}
                          onClick={() => {
                            const r = flipDrugStash(state, tier, 'corner');
                            onSetState(r.state);
                            onToast(r.msg);
                            playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                          }}
                          className="h-7 border border-[#c8963e] bg-[#211a10] text-[10px] text-[#ecebe4] disabled:opacity-40"
                        >
                          Flip 1
                        </button>
                        <button
                          type="button"
                          disabled={qty < 2 || !bulkReady}
                          onClick={() => {
                            const r = flipDrugStash(state, tier, 'bulk');
                            onSetState(r.state);
                            onToast(r.msg);
                            playSfx(r.ok ? 'coin' : 'click', state.settings.muted);
                          }}
                          className="h-7 border border-[#b23a3a] bg-[#1f1313] text-[10px] text-[#e08282] disabled:opacity-40"
                        >
                          Bulk
                        </button>
                        <button
                          type="button"
                          disabled={qty < 1 || useLeft <= 0}
                          onClick={() => {
                            const r = useFromDrugStash(state, tier);
                            onSetState(r.state);
                            onToast(r.msg);
                            playSfx('click', state.settings.muted);
                          }}
                          className="h-7 border border-[#7c5cbf] bg-[#1e182b] text-[10px] text-[#d5c6f2] disabled:opacity-40"
                        >
                          Use
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={!canUseTurnAction(state, 'body:gear', 2)}
                onClick={() => onSteroidDeal('plug')}
                className="flex w-full items-center justify-between gap-2 border border-[#c8963e]/60 bg-[#1a1410] px-2.5 py-2 text-left hover:border-[#e5b84b] disabled:opacity-40"
              >
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#e5be73]">
                    <PixelStatIcon id="gear" color="#e5be73" size={12} />
                    Plug Grade Gear (${STEROID_SOURCE_SPEC.plug.cost})
                  </div>
                  <div className="text-[10px] text-[#9896a3]">
                    Cleaner {STEROID_SOURCE_SPEC.plug.durationMonths}m boost · -4 HP, +6 stress, +5 heat · lower OD risk
                  </div>
                </div>
                <span className="shrink-0 text-[10px] font-semibold text-[#d6a754] tabular-nums">
                  Stack {state.player.body?.gearStack ?? 0}
                </span>
              </button>
              <p className="text-[10px] text-[#6c6a76]">
                Re-up wholesale at Alley Plug &amp; Stash on the Map. Heavy flipping can pull homies or family into spirals.
              </p>
            </div>

            {/* Grouped 15 Underworld Crimes */}
            <div className="space-y-3">
              {underworldGroups.map((group) => (
                <div key={group.label} className="space-y-1.5">
                  <div className="text-[10px] font-semibold tracking-wider text-[#8c8a96] uppercase">{group.label}</div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    {group.items.map(([id, title, sub, avail]) => {
                      const canDo = avail && canUseTurnAction(state, `life:${id}`, 1);
                      const done = !canUseTurnAction(state, `life:${id}`, 1);
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={!canDo}
                          onClick={() => onLifeActivity(id)}
                          className={`flex flex-col items-start border p-2.5 text-left disabled:opacity-40 ${
                            id === 'scanner_sweep'
                              ? 'border-[#4a7ba7]/60 bg-[#121922] hover:border-[#6fa2d4]'
                              : 'border-[#5a2828] bg-[#1a1111] hover:border-[#b23a3a]'
                          }`}
                        >
                          <span className="text-xs font-semibold text-[#ecebe4]">
                            {title}{done && ' · Done'}
                          </span>
                          <span className="text-[10px] text-[#9896a3]">{sub}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* BACKROOM GAMBLING */}
        {showSection('gambling') && (
          <section className="space-y-2.5 border border-[#262632] bg-[#111115] p-4 md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#ecebe4]">
                Backroom Gambling <span className="font-normal text-[#9896a3]">({tableLeft}/3 hands left)</span>
              </h3>
              <div className="flex flex-wrap items-center gap-1">
                {[25, 50, 100, 250, 500].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => onSelectWager(amt)}
                    className={`h-7 border px-2 text-[10px] tabular-nums ${
                      wager === amt ? 'border-[#d6a754] bg-[#211a10] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                    }`}
                  >
                    ${amt}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
              <button
                type="button"
                disabled={tableLeft <= 0}
                onClick={() => onGambling('dice', wager)}
                className="border border-[#262632] bg-[#18181f] p-2.5 text-left hover:border-[#d6a754] disabled:opacity-40"
              >
                <div className="text-xs font-semibold text-[#ecebe4]">Street Dice (${wager})</div>
                <div className="text-[10px] text-[#9896a3]">Roll 7/11 for 2×</div>
              </button>
              <button
                type="button"
                disabled={tableLeft <= 0}
                onClick={() => onGambling('ceelo', wager)}
                className="border border-[#c8963e]/60 bg-[#1c1710] p-2.5 text-left hover:border-[#d6a754] disabled:opacity-40"
              >
                <div className="text-xs font-semibold text-[#d6a754]">Cee-Lo Ring (${wager})</div>
                <div className="text-[10px] text-[#9896a3]">4-5-6 2.4× · Trips 3×</div>
              </button>
              <button
                type="button"
                disabled={tableLeft <= 0}
                onClick={() => onGambling('blackjack', wager)}
                className="border border-[#262632] bg-[#18181f] p-2.5 text-left hover:border-[#d6a754] disabled:opacity-40"
              >
                <div className="text-xs font-semibold text-[#ecebe4]">Blackjack (${wager})</div>
                <div className="text-[10px] text-[#9896a3]">Beat dealer (2×)</div>
              </button>
              <button
                type="button"
                disabled={tableLeft <= 0}
                onClick={() => onGambling('prop_bet', wager)}
                className="border border-[#262632] bg-[#18181f] p-2.5 text-left hover:border-[#6fa2d4] disabled:opacity-40"
              >
                <div className="text-xs font-semibold text-[#ecebe4]">Turf Prop Bet (${wager})</div>
                <div className="text-[10px] text-[#9896a3]">1.85× + 4 clout</div>
              </button>
              <button
                type="button"
                disabled={!canLotto}
                onClick={() => onGambling('lottery', 10)}
                className="border border-[#262632] bg-[#18181f] p-2.5 text-left hover:border-[#4fb477] disabled:opacity-40"
              >
                <div className="text-xs font-semibold text-[#ecebe4]">Lottery ($10){!canLotto && ' · Done'}</div>
                <div className="text-[10px] text-[#9896a3]">25× jackpot ($250)</div>
              </button>
            </div>
          </section>
        )}
      </div>

      {/* QUICK MAP STOPS */}
      <section className="border border-[#262632] bg-[#111115] p-3">
        <div className="mb-2 flex items-center justify-between text-[11px]">
          <span className="font-semibold text-[#ecebe4]">Quick Map Stops</span>
          <span className="text-[10px] text-[#9896a3]">Go on-block to transact</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_MAP_STOPS.map(([lm, label]) => {
            const t = state.tiles.find((x) => x.poiType === lm || x.landmark === lm);
            if (!t) return null;
            return (
              <button
                key={lm}
                type="button"
                onClick={() => onJumpToTile(t.col, t.row)}
                className="border border-[#262632] bg-[#0a0a0c] px-2.5 py-1 text-[10px] font-medium text-[#ecebe4] hover:border-[#d6a754]"
              >
                {label} →
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
