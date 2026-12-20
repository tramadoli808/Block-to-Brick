import assert from 'node:assert/strict';
import {
  advanceTurnState,
  buyVehicle,
  buyWeapon,
  createNewGameState,
  createPrisonState,
  createRng,
  executeLifeActivity,
  executePrisonAction,
  executeRelationshipAction,
  exportGangPoliticsJson,
  getGangPoliticsSummary,
  playGambling,
  reloadWeapon,
  repairWeapon,
  resolveCourtTrial,
  sellVehicle,
  sellWeapon,
  setCarryWeapon,
  createNpc,
} from '../src/game/engine';
import { foundPlayerGang, getPairTreaty, setPairTreaty } from '../src/game/gangPolitics';
import { runGangOperation } from '../src/game/gangOps';
import {
  bankTransferAction,
  barPourAction,
  gasStationAction,
  laborShiftAction,
  liquorScratchAction,
  moveHomeAction,
  pickupBallAction,
  stashCoolHeatAction,
  stripMallAction,
  taxCornerAction,
} from '../src/game/uiActions';
import { VEHICLE_CATALOG } from '../src/game/data';
import { cloneGameState, getTurnActionCount } from '../src/game/utils';
import { killNpc, tickNpcMortality, tickPlayerLethalRisks } from '../src/game/mortality';
import { buildTerritorySignature, computeTerritoryOverlay } from '../src/game/territoryOverlay';
import { rollAutoProgressionEvent, resolveWorldDramaChoice } from '../src/game/worldDrama';
import {
  exportCustomPacksJson,
  importCustomPacksJson,
  resetCustomPacks,
  saveCustomPacks,
} from '../src/game/customPacks';
import { applyCustomCityLabelsToState } from '../src/game/cityGenerator';
import { nameFromHeritage } from '../src/game/heritage';
import { buildTrialFromCrimes, getCellmateNpc, hasPrisonShank, recordPlayerCrime } from '../src/game/prisonAndCourt';
import { launderCash, practiceSkill, quashFugitiveWarrant, treatCondition } from '../src/game/lifeSim';
import { bodyActionState, computeStrength, trainMuscleState } from '../src/game/bodyAndEncounters';
import type { PendingEvent } from '../src/game/types';

function test(name: string, fn: () => void): void {
  const t0 = performance.now();
  fn();
  const ms = (performance.now() - t0).toFixed(1);
  console.log(`PASS  ${name} (${ms}ms)`);
}

// 1. City Determinism & Unique Layouts
test('city generation is deterministic per seed and diverse across seeds', () => {
  const a1 = createNewGameState(424242);
  const a2 = createNewGameState(424242);
  const b = createNewGameState(987654);

  assert.equal(a1.tiles.length, a2.tiles.length);
  assert.equal(a1.city.geographyType, a2.city.geographyType);
  assert.equal(a1.districts.length, a2.districts.length);
  for (let i = 0; i < a1.tiles.length; i += 17) {
    assert.equal(a1.tiles[i].zone, a2.tiles[i].zone);
    assert.equal(a1.tiles[i].isWater, a2.tiles[i].isWater);
    assert.equal(a1.tiles[i].isRoad, a2.tiles[i].isRoad);
  }
  // Distinct seeds must produce different layouts or water names/district names
  const diffCount = a1.tiles.filter((t, i) => t.zone !== b.tiles[i].zone || t.isWater !== b.tiles[i].isWater).length;
  assert.ok(diffCount > 20, `Expected distinct layouts across seeds, got diffCount=${diffCount}`);
});

// 2. Targeted cloneGameState Isolation & Performance
test('cloneGameState isolates mutable collections and shares static map when opts.tiles is false', () => {
  const s = createNewGameState(101);
  const cShallow = cloneGameState(s);
  assert.equal(cShallow.tiles, s.tiles, 'tiles should be shared by reference by default');
  assert.equal(cShallow.districts, s.districts, 'districts should be shared by reference by default');
  cShallow.player.cash += 999;
  cShallow.npcs[0].bond -= 50;
  cShallow.gangs[0].strength += 10;
  assert.notEqual(cShallow.player.cash, s.player.cash);
  assert.notEqual(cShallow.npcs[0].bond, s.npcs[0].bond);
  assert.notEqual(cShallow.gangs[0].strength, s.gangs[0].strength);

  const cTiles = cloneGameState(s, { tiles: true });
  assert.notEqual(cTiles.tiles, s.tiles, 'tiles must be cloned when opts.tiles=true');
  cTiles.tiles[0].owner = 'player';
  assert.notEqual(cTiles.tiles[0].owner, s.tiles[0].owner);
});

// 3. Dynamic Gang Politics & Multi-Turn Simulation
test('dynamic gang politics supports player founding, 18-turn sim, and valid JSON export', () => {
  let s = createNewGameState(2026);
  s.player.cash = 5000;
  s.player.clout = 80;
  const founded = foundPlayerGang(
    s,
    { name: 'Iron Nine', tag: 'IR9', primaryColor: '#2d6cdf', accentColor: '#f5b041' },
    createNpc
  );
  assert.equal(founded.ok, true, founded.msg);
  s = founded.state;
  assert.ok(s.gangs.some((g) => g.tag === 'IR9'));

  for (let i = 0; i < 18; i++) {
    s = advanceTurnState(s);
    assert.ok(Number.isFinite(s.player.cash), 'cash became non-finite');
    assert.ok(Number.isFinite(s.player.hp), 'hp became non-finite');
  }
  const summary = getGangPoliticsSummary(s);
  assert.ok(summary.totalActive >= 4);
  const exported = JSON.parse(exportGangPoliticsJson(s));
  assert.ok(Array.isArray(exported.gangs));
  assert.ok(exported.gangs.length >= 4);
});

// 4. Wholesome Events: Typed Payload + Legacy Fallback
test('auto_fam_gift resolves via structured payload and legacy string IDs cleanly', () => {
  const s = createNewGameState(303);
  const fam = s.npcs.find((n) => n.alive && n.group === 'family')!;
  assert.ok(fam);

  const evtPayload: PendingEvent = {
    id: 'auto_fam_gift_test',
    templateId: 'auto_fam_gift',
    title: 'Gift',
    location: 'Porch',
    category: 'social',
    body: 'Test',
    speakerNpcId: fam.id,
    speakerName: fam.name,
    choices: [
      { id: 'keep_gift', label: 'Keep', preview: '+18 fresh', payload: { fresh: 18, cash: 120 } },
      { id: 'cash_in', label: 'Cash', preview: '+$120', payload: { cash: 120 } },
    ],
  };

  const c1 = cloneGameState(s);
  c1.player.fresh = 50;
  const msg1 = resolveWorldDramaChoice(c1, evtPayload, 'keep_gift', createRng(1), []);
  assert.ok(msg1);
  assert.equal(c1.player.fresh, 68);

  const c2 = cloneGameState(s);
  const beforeCash = c2.player.cash;
  const msg2 = resolveWorldDramaChoice(c2, evtPayload, 'cash_in', createRng(2), []);
  assert.ok(msg2);
  assert.equal(c2.player.cash - beforeCash, 120);

  // Legacy saved event without payload
  const evtLegacy = {
    ...evtPayload,
    choices: [
      { id: 'keep_140_16', label: 'Keep', preview: '+16 fresh' },
      { id: 'cash_in_140', label: 'Cash', preview: '+$140' },
    ],
  };
  const c3 = cloneGameState(s);
  c3.player.fresh = 50;
  resolveWorldDramaChoice(c3, evtLegacy, 'keep_140_16', createRng(3), []);
  assert.equal(c3.player.fresh, 66);

  const c4 = cloneGameState(s);
  const beforeLegacyCash = c4.player.cash;
  resolveWorldDramaChoice(c4, evtLegacy, 'cash_in_140', createRng(4), []);
  assert.equal(c4.player.cash - beforeLegacyCash, 140);
});

// 5. Auto-progression event pool smoke test (free life + prison)
test('auto-progression events roll and resolve without errors', () => {
  const base = createNewGameState(555);
  base.npcs.forEach((n) => {
    if (n.alive) n.bond = Math.max(n.bond, 30);
  });
  const rng = createRng(888);
  let resolvedCount = 0;

  for (let i = 0; i < 150; i++) {
    const s = cloneGameState(base);
    s.turn = 10 + i;
    s.month = (i % 12) + 1;
    s.eventCooldowns = {};
    if (i >= 100) s.prison = createPrisonState(12, createRng(100 + i));
    const ev = rollAutoProgressionEvent(s, rng);
    if (!ev) continue;
    for (const c of ev.choices) {
      const s2 = cloneGameState(s);
      const msg = resolveWorldDramaChoice(s2, ev, c.id, createRng(500 + i), []);
      assert.ok(msg && msg.length > 0, `Empty resolver message for ${ev.templateId}:${c.id}`);
      resolvedCount++;
    }
  }
  assert.ok(resolvedCount > 40, `Expected >40 resolved event choices, got ${resolvedCount}`);
});

// 6. Economy, Relationships, Prison & UI Actions
test('economy, weapons, vehicles, relationships, prison, and uiActions stay pure and valid', () => {
  let s = createNewGameState(777);
  s.player.cash = 3000;
  s.player.bank = 2000;

  const wBuy = buyWeapon(s, 'bat');
  assert.equal(wBuy.ok, true, wBuy.msg);
  assert.equal(s.player.weapons.length, 0, 'prev state must stay immutable');
  s = wBuy.state;
  const wId = s.player.weapons[0].id;
  s = setCarryWeapon(s, wId);
  assert.equal(s.player.carryWeaponId, wId);
  s.player.weapons[0].durability = 60;
  assert.equal(repairWeapon(s, wId).ok, true);
  if (s.player.weapons[0].maxAmmo > 0) {
    s.player.weapons[0].ammo = 0;
    assert.equal(reloadWeapon(s, wId).ok, true);
  }
  s = sellWeapon(s, wId);
  assert.equal(s.player.weapons.length, 0);

  const vBuy = buyVehicle(s, VEHICLE_CATALOG[0].id);
  assert.equal(vBuy.ok, true, vBuy.msg);
  s = vBuy.state;
  const vId = s.player.vehicles[0].id;
  s = sellVehicle(s, vId);
  assert.equal(s.player.vehicles.length, 0);

  const friend = s.npcs.find((n) => n.alive)!;
  const afterHang = executeRelationshipAction(s, friend.id, 'hang_out');
  assert.ok(afterHang.feed.length >= s.feed.length);

  s = pickupBallAction(s);
  s = gasStationAction(s);
  s = laborShiftAction(s, 'factory', 'Steel Mill');
  s = bankTransferAction(s, 'deposit', 100);
  s = bankTransferAction(s, 'withdraw', 50);

  s.pendingTrial = {
    id: 'trial_test',
    charge: 'Possession',
    severity: 'misdemeanor',
    evidence: 55,
    baseMonths: 6,
    bailAmount: 200,
  };
  s = resolveCourtTrial(s, 'plead_guilty');
  assert.ok(s.prison, 'plead_guilty should enter prison');
  s = executePrisonAction(s, 'yard_gym');
  assert.ok(s.prison);
});

// 7. Expanded Mortality (NPC + Player)
test('expanded mortality kills NPCs cleanly, triggers player lethal risks, and resolves lethal events', () => {
  const s = createNewGameState(909);
  const partner = s.npcs.find((n) => n.alive && n.group === 'family')!;
  partner.married = true;
  s.player.partnerNpcId = partner.id;
  const startStress = s.player.stress;
  const startMems = s.memorials.length;

  killNpc(
    s,
    partner,
    { cause: 'Test accident.', paintMemorial: true, deltaLabel: 'test', deltaTone: 'neg' },
    () => {},
    () => {}
  );
  assert.equal(partner.alive, false);
  assert.equal(partner.married, false);
  assert.equal(s.player.partnerNpcId, null);
  assert.ok(s.player.stress >= startStress);
  assert.equal(s.memorials.length, startMems + 1);

  // Passive NPC mortality across 200 turns with a blood war
  const warState = cloneGameState(s);
  const [g0, g1] = warState.gangs.filter((g) => g.isActive);
  if (g0 && g1) {
    g0.treaties = { ...(g0.treaties ?? {}), [g1.id]: { status: 'blood', score: -85, disrespect: 90 } };
    g1.treaties = { ...(g1.treaties ?? {}), [g0.id]: { status: 'blood', score: -85, disrespect: 90 } };
  }
  const beforeAlive = warState.npcs.filter((n) => n.alive).length;
  const mrng = createRng(12345);
  for (let i = 0; i < 80; i++) {
    warState.turn = 10 + i;
    warState.player.ageMonths = i % 12;
    tickNpcMortality(warState, mrng, () => {}, () => {});
  }
  const afterAlive = warState.npcs.filter((n) => n.alive).length;
  assert.ok(afterAlive < beforeAlive, 'Expected passive mortality to kill at least 1 NPC across 80 blood-war turns');

  // Player lethal cardiac risk at 99 stress
  const cardiacState = cloneGameState(s);
  cardiacState.player.stress = 99;
  cardiacState.player.conditions = [
    {
      id: 'hypertension',
      label: 'High Blood Pressure',
      kind: 'physical',
      severity: 'severe',
      treated: false,
      monthsActive: 2,
      effect: 'High stress drains HP & risks heart attack',
    },
  ];
  const prng = createRng(7);
  for (let i = 0; i < 60 && !cardiacState.player.dead; i++) {
    tickPlayerLethalRisks(cardiacState, prng, () => {}, () => {});
  }
  assert.equal(cardiacState.player.dead, true, 'Extreme stress + untreated hypertension should be able to kill player');
  assert.ok(cardiacState.player.causeOfDeath.length > 0);

  // New lethal event templates resolve every choice cleanly
  const lethalTemplates: Array<{ templateId: string; choices: string[] }> = [
    { templateId: 'auto_car_wreck', choices: ['brake_hard', 'swerve_shoulder', 'gun_past'] },
    { templateId: 'auto_stray_crossfire', choices: ['hit_floor', 'bolt_back', 'peek_shoot'] },
    { templateId: 'auto_armed_robbery', choices: ['hand_over', 'fight_off', 'sprint_away'] },
    { templateId: 'auto_botched_batch', choices: ['walk_away', 'half_dose', 'full_send'] },
  ];
  for (const tpl of lethalTemplates) {
    for (const cid of tpl.choices) {
      const evState = cloneGameState(s);
      const evt: PendingEvent = {
        id: `${tpl.templateId}_t`,
        templateId: tpl.templateId,
        title: tpl.templateId,
        location: 'Test',
        category: 'conflict',
        body: 'Test',
        choices: [{ id: cid, label: cid, preview: '' }],
      };
      const res = resolveWorldDramaChoice(evState, evt, cid, createRng(42), []);
      assert.ok(res && res.length > 0, `Empty resolver for ${tpl.templateId}:${cid}`);
    }
  }
});

// 8. Territory Overlay Geometry & Caching
test('territory overlay emits outer-only edges, detects blood borders, and memoizes by signature', () => {
  const s = createNewGameState(1212);
  const sig1 = buildTerritorySignature(s.tiles, s.gangs, s.city.gridSize ?? 24);
  const ov1 = computeTerritoryOverlay(s.tiles, s.gangs, s.city.gridSize ?? 24, sig1);
  assert.ok(ov1.ownedTileCount > 0, 'Expected owned gang tiles on new city');
  assert.ok(ov1.edges.length > 0, 'Expected outer territory perimeter edges');
  assert.ok(ov1.labels.length > 0, 'Expected floating cluster labels');

  // Unrelated player stat mutation must NOT alter territory signature
  const c = cloneGameState(s);
  c.player.cash += 500;
  const sigSame = buildTerritorySignature(c.tiles, c.gangs, c.city.gridSize ?? 24);
  assert.equal(sigSame, sig1, 'Signature should stay identical when only cash changes');

  // Flipping one owned tile to another active gang MUST change signature and detect blood border
  const [gA, gB] = c.gangs.filter((g) => g.isActive);
  if (gA && gB) {
    const ownedA = c.tiles.find((t) => !t.isRoad && !t.isWater && (t.turfOwnerId ?? t.gangId) === gA.id)!;
    const nbr = c.tiles.find(
      (t) =>
        !t.isRoad &&
        !t.isWater &&
        Math.abs(t.col - ownedA.col) + Math.abs(t.row - ownedA.row) === 1
    );
    if (nbr) {
      gA.treaties = { ...(gA.treaties ?? {}), [gB.id]: { status: 'blood', score: -80, disrespect: 90 } };
      gB.treaties = { ...(gB.treaties ?? {}), [gA.id]: { status: 'blood', score: -80, disrespect: 90 } };
      nbr.turfOwnerId = gB.id;
      nbr.gangId = gB.id;
      const sigChanged = buildTerritorySignature(c.tiles, c.gangs, c.city.gridSize ?? 24);
      assert.notEqual(sigChanged, sig1, 'Signature must change when turf ownership/treaty changes');
      const ov2 = computeTerritoryOverlay(c.tiles, c.gangs, c.city.gridSize ?? 24, sigChanged);
      assert.ok(
        ov2.edges.some((e) => e.borderKind === 'blood'),
        'Expected blood border edge where hostile sets directly touch'
      );
    }
  }

  // No edge should ever separate two adjacent tiles owned by the same set
  for (const e of ov1.edges) {
    assert.notEqual(e.ownerId, e.neighborOwnerId, 'Internal same-owner edge should never be emitted');
  }
});

// 9. Custom Gangs, Name Pools, City Pools, and Custom Tings Export/Import
test('custom packs support export/import JSON round-trip, pool overrides, 7+ gang turf, and live city re-skin', () => {
  resetCustomPacks();

  const customBundle = saveCustomPacks({
    version: 1,
    packName: 'Iron Harbor Pack',
    updatedAt: null,
    namePools: {
      mode: 'override',
      maleFirst: ['Kaelen', 'Onyx'],
      femaleFirst: ['Zora', 'Sable'],
      neutralFirst: ['Rory'],
      lastNames: ['Vance', 'Mercer'],
      nicknames: ['Chrome'],
      scarNicknames: ['Notch'],
    },
    cityPools: {
      mode: 'override',
      cityNames: ['Veridia Bay'],
      waterNames: ['Obsidian Reach'],
      districtNames: ['Foundry Row', 'South Quay', 'Neon Ward', 'Harbor Strip', 'Glass Row', 'Bramwell'],
      streetNames: ['Cobalt Ave'],
      aptLabels: ['Skyline Loft 9A'],
    },
    gangPools: {
      mode: 'merge',
      rosterMode: 'fixed',
      minCount: 4,
      maxCount: 9,
      fullNames: ['Veridia Syndicate'],
      prefixes: ['Neon'],
      suffixes: ['Vipers'],
      vibes: ['Dockside runners'],
    },
    customGangs: Array.from({ length: 7 }, (_, i) => ({
      id: `cg${i + 1}`,
      name: `Custom Syndicate ${i + 1}`,
      tag: `CS${i + 1}`,
      vibe: 'Pack test crew.',
      color: '#4488cc',
      accentColor: '#eedd55',
      pattern: 'diag' as const,
      initiationType: 'vouch' as const,
      aggression: 0.72,
      leaderName: `Boss ${i + 1}`,
    })),
  });

  const exportedJson = exportCustomPacksJson(customBundle);
  resetCustomPacks();
  const imported = importCustomPacksJson(exportedJson);
  assert.equal(imported.ok, true, 'Expected exported custom pack JSON to import cleanly');
  if (imported.ok) {
    assert.equal(imported.bundle.packName, 'Iron Harbor Pack');
    assert.equal(imported.bundle.customGangs?.length, 7);
    assert.equal(imported.bundle.gangPools.rosterMode, 'fixed');
  }

  // Name pool override produces exact configured names
  const nrng = createRng(99);
  const rolledName = nameFromHeritage([{ code: 'blk_us', pct: 100 }], nrng, 'man').name;
  const [rFirst, rLast] = rolledName.split(' ');
  assert.ok(['Kaelen', 'Onyx'].includes(rFirst), `Expected custom override first name, got ${rFirst}`);
  assert.ok(['Vance', 'Mercer'].includes(rLast), `Expected custom override last name, got ${rLast}`);

  // New game uses custom city pools + 7 fixed custom gangs with real turf on map
  const s = createNewGameState(5555);
  assert.equal(s.city.name, 'Veridia Bay');
  assert.equal(s.city.waterName, 'Obsidian Reach');
  assert.equal(s.gangs.length, 7);
  assert.equal(s.gangs[0].palette?.accent, '#eedd55');
  assert.ok(s.tiles.some((t) => t.turfOwnerId === 'cg7'), 'Expected 7th custom gang to receive map turf');

  // Re-skin existing city labels cleanly
  const reskinned = applyCustomCityLabelsToState(s, true);
  assert.equal(reskinned.city.name, 'Veridia Bay');
  assert.ok(reskinned.tiles.some((t) => t.label.startsWith('Cobalt Ave')));

  resetCustomPacks();
});

// 10. Procedural World Gang Count, Attributes, Gang Name Pool & Starting Year
test('new worlds randomly generate gang counts, names from gangPools, attributes, and honor customStartYear', () => {
  resetCustomPacks();

  const counts = new Set<number>();
  for (let seed = 100; seed < 115; seed++) {
    const w = createNewGameState(seed, undefined, undefined, 1994);
    assert.equal(w.timeline_year, 1994);
    assert.equal(w.newsWire[0]?.year, 1994);
    assert.ok(w.gangs.length >= 4 && w.gangs.length <= 9, `Expected 4..9 random gangs, got ${w.gangs.length}`);
    counts.add(w.gangs.length);
  }
  assert.ok(counts.size > 1, 'Expected varying gang counts across seeds');

  // Custom Gang Pool override controls procedural gang names & count range
  saveCustomPacks({
    version: 1,
    packName: 'Custom Gang Pool Test',
    updatedAt: null,
    namePools: { mode: 'merge', maleFirst: [], femaleFirst: [], neutralFirst: [], lastNames: [], nicknames: [], scarNicknames: [] },
    cityPools: { mode: 'merge', cityNames: [], waterNames: [], districtNames: [], streetNames: [], aptLabels: [] },
    gangPools: {
      mode: 'override',
      rosterMode: 'random',
      minCount: 5,
      maxCount: 5,
      fullNames: [],
      prefixes: ['Chrome', 'Night'],
      suffixes: ['Jaguars', 'Sharks', 'Ravens'],
      vibes: ['Neon alley racers'],
    },
    customGangs: null,
  });

  const customWorld = createNewGameState(7788, undefined, undefined, 1988);
  assert.equal(customWorld.timeline_year, 1988);
  assert.equal(customWorld.gangs.length, 5);
  for (const g of customWorld.gangs) {
    assert.ok(
      /^(Chrome|Night) (Jaguars|Sharks|Ravens)$/.test(g.name),
      `Expected gang name from override pool, got "${g.name}"`
    );
    assert.equal(g.vibe, 'Neon alley racers');
  }

  resetCustomPacks();
});

// 11. Prison Overhaul: Charges, Stacked Records, Sentence Sync, Cellmate NPC, Warrant Quash & Unified Workouts
test('prison overhaul handles new charges, stacked records, sentence sync, cellmate NPC lifecycle, warrant quash, and unified workouts', () => {
  const s0 = createNewGameState(31337);
  s0.player.cash = 4000;
  s0.player.food = 90;
  s0.player.hp = 100;

  // Give player an illegal firearm + legal bat to verify only illegal weapons are confiscated on conviction
  const batRes = buyWeapon(s0, 'bat');
  assert.equal(batRes.ok, true);
  let s = batRes.state;
  const gunRes = buyWeapon(s, 'pistol9');
  assert.equal(gunRes.ok, true);
  s = gunRes.state;
  const gunId = s.player.weapons.find((w) => w.illegal)!.id;
  s = setCarryWeapon(s, gunId);

  // Build trials for misdemeanor, gta, robbery, drugs, and murder using recentCrimes
  const rng = createRng(9911);

  const misdState = cloneGameState(s0);
  misdState.player.heat = 25;
  misdState.player.recentCrimes = { misdemeanor: 2 };
  const misdTrial = buildTrialFromCrimes(misdState, rng);
  assert.equal(misdTrial.severity, 'misdemeanor');
  assert.ok(/Petty Larceny|Misdemeanor|Disorderly/.test(misdTrial.charge), `Unexpected misdemeanor charge: ${misdTrial.charge}`);

  const gtaState = cloneGameState(s0);
  gtaState.player.heat = 45;
  gtaState.player.recentCrimes = { gta: 1 };
  const gtaTrial = buildTrialFromCrimes(gtaState, rng);
  assert.ok(/Grand Theft Auto/.test(gtaTrial.charge), `Unexpected GTA charge: ${gtaTrial.charge}`);

  const robState = cloneGameState(s0);
  robState.player.heat = 55;
  robState.player.recentCrimes = { robbery: 1 };
  const robTrial = buildTrialFromCrimes(robState, rng);
  assert.ok(/Robbery/.test(robTrial.charge), `Unexpected robbery charge: ${robTrial.charge}`);

  const drugState = cloneGameState(s0);
  drugState.player.heat = 50;
  drugState.player.recentCrimes = { drugs: 1 };
  const drugTrial = buildTrialFromCrimes(drugState, rng);
  assert.ok(/Narcotics|Possession/.test(drugTrial.charge), `Unexpected drugs charge: ${drugTrial.charge}`);

  const murderState = cloneGameState(s0);
  murderState.player.heat = 85;
  murderState.player.recentCrimes = { murder: 1 };
  const murderTrial = buildTrialFromCrimes(murderState, rng);
  assert.equal(murderTrial.severity, 'violent');
  assert.ok(/Homicide|Murder|Manslaughter/.test(murderTrial.charge), `Unexpected murder charge: ${murderTrial.charge}`);

  // Stackable criminal record: plead guilty twice to identical charges -> length increases by 2
  const recTrial1 = { id: 'tr1', charge: 'Armed Robbery & Aggravated Hold-Up', severity: 'violent' as const, evidence: 70, baseMonths: 14, bailAmount: 600 };
  s.pendingTrial = recTrial1;
  s = resolveCourtTrial(s, 'plead_guilty');
  assert.ok(s.prison, 'First conviction should incarcerate player');
  assert.equal((s.player.criminalRecord ?? []).length, 1);
  assert.equal(s.player.weapons.some((w) => w.illegal), false, 'Illegal weapons must be confiscated on conviction');
  assert.equal(s.player.weapons.some((w) => !w.illegal), true, 'Legal melee weapons should stay');

  // Verify real NPC cellmate spawned and linked
  const mate1 = getCellmateNpc(s);
  assert.ok(mate1, 'Prison should spawn a real NPC cellmate');
  assert.equal(mate1.inPrison, true);
  assert.equal(mate1.role, 'Cellmate');
  assert.equal(mate1.name, s.prison.cellmateName);

  // Force short bid on cellmate so they get released while player stays inside
  mate1.prisonMonths = 1;
  s.prison.monthsLeft = 10;
  s.prison.totalSentence = 10;
  s.player.prisonMonths = 10;
  s = advanceTurnState(s);
  assert.ok(s.prison, 'Player should still be inside after 1 month of 10m bid');
  const mateAfterRelease = s.npcs.find((n) => n.id === mate1.id)!;
  assert.equal(mateAfterRelease.inPrison, false, 'Short-bid cellmate should leave prison before player');
  assert.equal(mateAfterRelease.role, 'Ex-Cellmate');
  assert.ok(s.prison.cellmateNpcId !== mate1.id, 'Player should receive a new cellmate after prior bunkie leaves');

  // Verify sentence sync on shank bust & escape failure (monthsLeft must stay <= totalSentence)
  for (let i = 0; i < 6 && s.prison; i++) {
    s.player.food = 80;
    s = executePrisonAction(s, 'craft_shank');
    if (s.prison && hasPrisonShank(s.player, s.prison)) {
      const shanks = s.player.weapons.filter((w) => w.defId === 'shank');
      assert.ok(shanks.length <= 1, 'Shank should never stack multiple copies in weapons');
    }
    if (s.prison) {
      assert.ok(
        s.prison.monthsLeft <= s.prison.totalSentence,
        `monthsLeft (${s.prison.monthsLeft}) exceeded totalSentence (${s.prison.totalSentence})`
      );
    }
  }

  // Test yard muscle workout in prison
  assert.ok(s.prison, 'Player should still be in prison for yard workout test');
  const chestPendingBefore = s.player.body.pending.chest;
  s.player.food = 85;
  s.player.body.fatigue = 0;
  s.prison.solitaryMonths = 0;
  s = executePrisonAction(s, 'yard_chest');
  assert.ok(s.player.body.pending.chest > chestPendingBefore, 'Yard Iron chest workout should queue chest hypertrophy');

  // Test escape -> wantedFugitive -> bribe_heat does NOT clear warrant -> quashFugitiveWarrant DOES clear warrant
  const escState = cloneGameState(s);
  escState.prison = null;
  escState.player.prisonMonths = 0;
  escState.player.wantedFugitive = true;
  escState.player.heat = 40;
  escState.player.cash = 2000;
  const afterBribe = executeLifeActivity(escState, 'bribe_heat');
  assert.equal(afterBribe.player.wantedFugitive, true, 'Patrol sergeant bribe must NOT clear a prison escape warrant');

  afterBribe.player.heat = 20;
  const quashRes = quashFugitiveWarrant(afterBribe);
  assert.equal(quashRes.ok, true, quashRes.msg);
  assert.equal(quashRes.state.player.wantedFugitive, false, 'Legal quashFugitiveWarrant should clear escape warrant when heat < 35');

  // Verify outside hang_out works with released Ex-Cellmate
  const afterQuash = quashRes.state;
  const outsideMate = afterQuash.npcs.find((n) => n.id === mate1.id)!;
  outsideMate.inPrison = false;
  const bondBefore = outsideMate.bond;
  const afterHangOutside = executeRelationshipAction(afterQuash, outsideMate.id, 'hang_out');
  const mateAfterHang = afterHangOutside.npcs.find((n) => n.id === mate1.id)!;
  assert.ok(mateAfterHang.bond >= bondBefore, 'Ex-cellmate should support outside relationship actions');

  // Verify identical 2nd conviction stacks rather than deduplicating
  afterHangOutside.pendingTrial = recTrial1;
  const afterSecond = resolveCourtTrial(afterHangOutside, 'plead_guilty');
  assert.equal(
    (afterSecond.player.criminalRecord ?? []).filter((r) => r === recTrial1.charge).length,
    2,
    'Repeat identical convictions must stack in criminalRecord'
  );

  // Verify Body cardio_bag & quick_meal + recordPlayerCrime helper
  let bodyState = createNewGameState(4444);
  bodyState.player.cash = 500;
  bodyState.player.food = 40;
  const maxHpBefore = bodyState.player.maxHp;
  const cardioRes = bodyActionState(bodyState, 'cardio_bag');
  assert.equal(cardioRes.ok, true, cardioRes.msg);
  bodyState = cardioRes.state;
  assert.ok(bodyState.player.maxHp > maxHpBefore);
  assert.ok(computeStrength(bodyState.player.body, bodyState.player.injuries ?? []) > 0);
  const mealRes = bodyActionState(bodyState, 'quick_meal');
  assert.equal(mealRes.ok, true, mealRes.msg);
  bodyState = mealRes.state;
  assert.ok(bodyState.player.food > 40);
  recordPlayerCrime(bodyState.player, 'murder');
  assert.equal(bodyState.player.recentCrimes?.murder, 1);

  resetCustomPacks();
});

// 12. Per-Turn Action Caps, Exploit Guards & Turn Reset Verification
test('per-turn limits block infinite action spam and reset cleanly next month', () => {
  let s = createNewGameState(7771);
  s.player.cash = 5000;
  s.player.bank = 2000;
  s.player.heat = 65;
  s.player.food = 45;
  s.player.stress = 80;
  s.player.skills = { tech: 10, business: 40, music: 10, law: 10, street: 10 };

  // 1) Life activities (front_skim, doctor, therapy) capped 1/turn
  const afterSkim1 = executeLifeActivity(s, 'front_skim');
  assert.ok(afterSkim1 !== s, 'First front_skim should succeed with biz >= 25');
  const afterSkim2 = executeLifeActivity(afterSkim1, 'front_skim');
  assert.equal(afterSkim2, afterSkim1, 'Second front_skim in same turn must be blocked');

  const afterDoc1 = executeLifeActivity(afterSkim1, 'doctor');
  assert.ok(afterDoc1 !== afterSkim1);
  assert.equal(executeLifeActivity(afterDoc1, 'doctor'), afterDoc1, 'Second doctor visit same turn must be blocked');

  const afterTher1 = executeLifeActivity(afterDoc1, 'therapy');
  assert.ok(afterTher1 !== afterDoc1);
  assert.equal(executeLifeActivity(afterTher1, 'therapy'), afterTher1, 'Second therapy same turn must be blocked');

  // 2) Body training max 2/turn + rest/cardio_bag 1/turn
  let bState = afterTher1;
  const tr1 = trainMuscleState(bState, 'chest', 'form');
  assert.ok(tr1.state !== bState);
  bState = tr1.state;
  const tr2 = trainMuscleState(bState, 'arms', 'form');
  assert.ok(tr2.state !== bState);
  bState = tr2.state;
  const tr3 = trainMuscleState(bState, 'legs', 'form');
  assert.equal(tr3.state, bState, 'Third muscle set in same turn must be blocked');

  const bag1 = bodyActionState(bState, 'cardio_bag');
  assert.equal(bag1.ok, true);
  assert.equal(bodyActionState(bag1.state, 'cardio_bag').ok, false, 'Second cardio_bag same turn must be blocked');
  bState = bag1.state;

  const rest1 = bodyActionState(bState, 'rest');
  assert.equal(rest1.ok, true);
  assert.equal(bodyActionState(rest1.state, 'rest').ok, false, 'Second rest day same turn must be blocked');
  bState = rest1.state;

  // 3) Skills max 1 per skill & 2 total/turn
  const sk1 = practiceSkill(bState, 'tech');
  assert.equal(sk1.ok, true);
  assert.equal(practiceSkill(sk1.state, 'tech').ok, false, 'Cannot repeat same skill twice in same turn');
  const sk2 = practiceSkill(sk1.state, 'street');
  assert.equal(sk2.ok, true);
  assert.equal(practiceSkill(sk2.state, 'law').ok, false, 'Cannot exceed 2 skill trainings per turn');
  bState = sk2.state;

  // 4) Laundering capped 2/turn + business skill max 1/turn
  bState.player.cash = 1000;
  const l1 = launderCash(bState, 40, true);
  assert.equal(l1.ok, true);
  const bizAfterL1 = l1.state.player.skills?.business ?? 0;
  const l2 = launderCash(l1.state, 40, true);
  assert.equal(l2.ok, true);
  assert.equal(l2.state.player.skills?.business ?? 0, bizAfterL1, 'Business skill only grows once per month from laundering');
  assert.equal(launderCash(l2.state, 40, true).ok, false, 'Third launder in same turn must be blocked');
  bState = l2.state;

  // 5) Mental condition cannot be instant-cleared on same turn
  bState.player.conditions = [{ id: 'ptsd', label: 'Hypervigilance', kind: 'mental', effect: 'Stress spikes faster', severity: 'moderate', monthsActive: 1, treated: false }];
  const tc1 = treatCondition(bState, 'ptsd');
  assert.equal(tc1.ok, true);
  assert.equal((tc1.state.player.conditions ?? []).some((c) => c.id === 'ptsd'), true);
  const tc2 = treatCondition(tc1.state, 'ptsd');
  assert.equal(tc2.ok, false, 'Second condition care in same turn must be blocked');
  bState = tc1.state;

  // 6) Gambling: table 3/turn, lottery 1/turn
  bState.player.cash = 2000;
  for (let i = 0; i < 3; i++) {
    const nxt = playGambling(bState, 'dice', 25);
    assert.ok(nxt !== bState, `Dice hand ${i + 1} should succeed`);
    bState = nxt;
  }
  assert.equal(playGambling(bState, 'blackjack', 25), bState, '4th table hand in same turn must be blocked');
  const afterLotto = playGambling(bState, 'lottery', 10);
  assert.ok(afterLotto !== bState);
  assert.equal(playGambling(afterLotto, 'lottery', 10), afterLotto, '2nd lottery in same turn must be blocked');
  bState = afterLotto;

  // 7) Gang ops & treaty sync
  const founding = foundPlayerGang(bState, {
    name: 'Test Block Boys',
    tag: 'TBB',
    primaryColor: '#7c5cbf',
    accentColor: '#d6a754',
    kind: 'umbrella',
  }, createNpc);
  assert.equal(founding.ok, true, founding.msg);
  let gState = founding.state;
  const cut1 = runGangOperation(gState, 'collect_cut');
  assert.equal(cut1.ok, true, cut1.msg);
  assert.equal(runGangOperation(cut1.state, 'collect_cut').ok, false, 'Second collect_cut must be blocked');
  gState = cut1.state;

  const rivalGang = gState.gangs.find((g) => g.isActive && g.id !== gState.player.gangId)!;
  const pGang = gState.gangs.find((g) => g.id === gState.player.gangId)!;
  // Lock every other active gang behind truce except rivalGang so hit_turf hits rivalGang cleanly
  gState.gangs.forEach((og) => {
    if (og.isActive && og.id !== pGang.id && og.id !== rivalGang.id) {
      setPairTreaty(pGang, og, 'truce', gState.turn, { durationTurns: 3 });
    }
  });
  const hit1 = runGangOperation(gState, 'hit_turf');
  assert.equal(hit1.ok, true, hit1.msg);
  assert.equal(runGangOperation(hit1.state, 'hit_turf').ok, false, 'Second hit_turf same turn must be blocked');
  const pGangAfter = hit1.state.gangs.find((g) => g.id === pGang.id)!;
  const treatyAfterHit = getPairTreaty(pGangAfter, rivalGang.id);
  assert.equal(treatyAfterHit.status, 'beef', 'Hitting non-truce rival block should set treaty to beef');

  // Diplomacy toggle blocked in same turn
  const dip1 = runGangOperation(hit1.state, 'truce', rivalGang.id);
  assert.equal(dip1.ok, true, dip1.msg);
  assert.equal(runGangOperation(dip1.state, 'declare_beef', rivalGang.id).ok, false, 'Same-turn diplomacy toggle must be blocked');

  // 8) Map tile & POI limits
  let poiState = dip1.state;
  poiState.player.cash = 1000;
  poiState.player.food = 50;
  const gangTile = poiState.tiles.find((t) => t.gangId === rivalGang.id) ?? poiState.tiles.find((t) => t.gangId)!;
  const tx1 = taxCornerAction(poiState, gangTile, false, rivalGang.name);
  assert.ok(tx1 !== poiState);
  assert.equal(taxCornerAction(tx1, gangTile, false, rivalGang.name), tx1, 'Same tile cannot be taxed twice in 1 turn');

  const liq1 = liquorScratchAction(tx1);
  assert.equal(liq1.ok, true);
  assert.equal(liquorScratchAction(liq1.state).ok, false, 'Second liquor scratcher in same turn blocked');
  const bar1 = barPourAction(liq1.state);
  assert.equal(bar1.ok, true);
  assert.equal(barPourAction(bar1.state).ok, false, 'Second lounge pour in same turn blocked');
  const st1 = stashCoolHeatAction(bar1.state);
  assert.equal(st1.ok, true);
  assert.equal(stashCoolHeatAction(st1.state).ok, false, 'Second stash cool heat in same turn blocked');
  const sm1 = stripMallAction(st1.state);
  assert.equal(sm1.ok, true);
  assert.equal(stripMallAction(sm1.state).ok, false, 'Second strip mall shopping in same turn blocked');
  const ls1 = laborShiftAction(sm1.state, 'factory', 'Foundry');
  assert.ok(ls1 !== sm1.state);
  assert.equal(laborShiftAction(ls1, 'dock', 'Docks'), ls1, 'Second labor shift in same turn blocked');

  // MoveHome same tile or infinite stress loop blocked
  const homeTile = ls1.tiles.find((t) => t.id === ls1.player.homeTileId)!;
  assert.equal(moveHomeAction(ls1, homeTile), ls1, 'Moving to already-active home must no-op');

  // 9) Prison guards: gang_south once per turn, same gang no-op, no extra clout on switches, yard cap enforced
  let pState = createNewGameState(7772);
  pState.prison = createPrisonState(12, createRng(88), pState.player.gender);
  pState.player.prisonMonths = 12;
  pState.player.food = 90;
  const cloutBeforeJoin = pState.player.clout;
  const afterJoinP = executePrisonAction(pState, 'gang_south');
  assert.equal(afterJoinP.player.clout, cloutBeforeJoin + 8, 'First prison gang join awards +8 clout');
  assert.equal(executePrisonAction(afterJoinP, 'gang_iron'), afterJoinP, 'Switching prison gang twice in same turn blocked');
  const afterTurnPrison = advanceTurnState(afterJoinP);
  if (afterTurnPrison.prison) {
    const cloutBeforeSwitch = afterTurnPrison.player.clout;
    const afterSwitchNextMonth = executePrisonAction(afterTurnPrison, 'gang_iron');
    assert.equal(afterSwitchNextMonth.player.clout, cloutBeforeSwitch, 'Switching gangs after already being in one should not farm +8 clout');
  }

  // Yard cap: 3rd set must not grant +maxHp/+clout
  let yState = createNewGameState(7773);
  yState.prison = createPrisonState(8, createRng(99), yState.player.gender);
  yState.player.prisonMonths = 8;
  yState.player.food = 90;
  yState = executePrisonAction(yState, 'yard_chest');
  yState = executePrisonAction(yState, 'yard_arms');
  const maxHpAt2 = yState.player.maxHp;
  const cloutAt2 = yState.player.clout;
  const after3rdYard = executePrisonAction(yState, 'yard_legs');
  assert.equal(after3rdYard.player.maxHp, maxHpAt2, '3rd yard workout must not award +maxHp bypass');
  assert.equal(after3rdYard.player.clout, cloutAt2, '3rd yard workout must not award +clout bypass');

  // 10) advanceTurnState resets turnActions cleanly
  assert.ok(getTurnActionCount(afterSkim1, 'life:front_skim') === 1);
  const nextMonthState = advanceTurnState(afterSkim1);
  assert.equal(getTurnActionCount(nextMonthState, 'life:front_skim'), 0, 'turnActions must reset on month advance');

  resetCustomPacks();
});

console.log('\nAll simulation tests passed!');
