import assert from 'node:assert/strict';
import {
  advanceTurnState,
  buyVehicle,
  buyWeapon,
  createNewGameState,
  createPrisonState,
  createRng,
  executePrisonAction,
  executeRelationshipAction,
  exportGangPoliticsJson,
  getGangPoliticsSummary,
  reloadWeapon,
  repairWeapon,
  resolveCourtTrial,
  sellVehicle,
  sellWeapon,
  setCarryWeapon,
  createNpc,
} from '../src/game/engine';
import { foundPlayerGang } from '../src/game/gangPolitics';
import { pickupBallAction, bankTransferAction, gasStationAction, laborShiftAction } from '../src/game/uiActions';
import { VEHICLE_CATALOG } from '../src/game/data';
import { cloneGameState } from '../src/game/utils';
import { killNpc, tickNpcMortality, tickPlayerLethalRisks } from '../src/game/mortality';
import { rollAutoProgressionEvent, resolveWorldDramaChoice } from '../src/game/worldDrama';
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

console.log('\nAll simulation tests passed!');
