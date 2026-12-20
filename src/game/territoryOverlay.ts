import { getTile } from './cityGenerator';
import { getGangTurfVisualTokens } from './assetRegistry';
import { getPairTreaty } from './gangPolitics';
import type { Gang, GangId, Tile } from './types';

export type TerritoryEdgeSide = 'top_right' | 'bottom_right' | 'bottom_left' | 'top_left';
export type TerritoryBorderKind = 'outer' | 'contested' | 'blood';

export interface TerritoryEdge {
  col: number;
  row: number;
  side: TerritoryEdgeSide;
  ownerId: GangId;
  neighborOwnerId: GangId | null;
  borderKind: TerritoryBorderKind;
  primaryColor: string;
  trimColor: string;
  isSplinter: boolean;
  isFlippedBetrayal: boolean;
}

export interface TerritoryClusterLabel {
  gangId: GangId;
  name: string;
  tag: string;
  centerCol: number;
  centerRow: number;
  tileCount: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  isSplinter: boolean;
  isFlippedBetrayal: boolean;
}

export interface TerritoryOverlayData {
  signature: string;
  edges: TerritoryEdge[];
  labels: TerritoryClusterLabel[];
  ownedTileCount: number;
}

function getTileOwnerId(tile: Tile | null | undefined): GangId | null {
  if (!tile || tile.isRoad || (tile.isWater && !tile.bridgeOverWater)) return null;
  return tile.turfOwnerId ?? tile.gangId ?? null;
}

/**
 * Compact signature that only changes when tile turf ownership, gang active status,
 * palette lineage colors, or inter-gang diplomacy statuses change.
 */
export function buildTerritorySignature(tiles: Tile[], gangs: Gang[], gridSize: number): string {
  const turfParts: string[] = [];
  for (let i = 0; i < tiles.length; i++) {
    const owner = getTileOwnerId(tiles[i]);
    if (owner) turfParts.push(`${i}:${owner}`);
  }
  const gangParts: string[] = [];
  for (const g of gangs) {
    if (!g.isActive) continue;
    const treatyBits = Object.entries(g.treaties ?? {})
      .filter(([, tr]) => tr && (tr.status === 'blood' || tr.status === 'war' || tr.status === 'beef'))
      .map(([id, tr]) => `${id}=${tr.status}`)
      .sort()
      .join(',');
    const pal = g.palette;
    gangParts.push(
      `${g.id}|${g.tag}|${g.kind ?? ''}|${g.parentGangId ?? ''}|${g.betrayedParent ? 1 : 0}|${pal?.primary ?? g.color}|${pal?.secondary ?? ''}|${pal?.accent ?? ''}|${treatyBits}`
    );
  }
  return `${gridSize}#${turfParts.join(';')}#${gangParts.join(';')}`;
}

/**
 * Precomputes clean outer territory perimeter edges (no internal lines between
 * blocks owned by the same set), contested/blood border flags, and floating
 * label centroids anchored over each active gang/set's largest contiguous cluster.
 */
export function computeTerritoryOverlay(
  tiles: Tile[],
  gangs: Gang[],
  gridSize: number,
  signature?: string
): TerritoryOverlayData {
  const gangMap = new Map<GangId, Gang>();
  for (const g of gangs) {
    if (g.isActive) gangMap.set(g.id, g);
  }

  const edges: TerritoryEdge[] = [];
  const ownedByGang = new Map<GangId, Tile[]>();
  let ownedTileCount = 0;

  const sideDefs: Array<{ dc: number; dr: number; side: TerritoryEdgeSide }> = [
    { dc: 0, dr: -1, side: 'top_right' },
    { dc: 1, dr: 0, side: 'bottom_right' },
    { dc: 0, dr: 1, side: 'bottom_left' },
    { dc: -1, dr: 0, side: 'top_left' },
  ];

  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const ownerId = getTileOwnerId(tile);
    if (!ownerId) continue;
    const gang = gangMap.get(ownerId);
    if (!gang) continue;

    ownedTileCount += 1;
    let bucket = ownedByGang.get(ownerId);
    if (!bucket) {
      bucket = [];
      ownedByGang.set(ownerId, bucket);
    }
    bucket.push(tile);

    const tokens = getGangTurfVisualTokens(gang);
    const isSplinter = Boolean(gang.kind === 'set' || gang.parentGangId || tokens.isFlippedBetrayal);
    const trimColor = tokens.isFlippedBetrayal ? tokens.accent : tokens.secondary;

    for (const def of sideDefs) {
      const nbr = getTile(tiles, tile.col + def.dc, tile.row + def.dr, gridSize);
      const nbrOwnerId = getTileOwnerId(nbr);
      // Skip internal edges shared with a block owned by the exact same set
      if (nbrOwnerId === ownerId) continue;

      let borderKind: TerritoryBorderKind = 'outer';
      if (nbrOwnerId && gangMap.has(nbrOwnerId)) {
        const treaty = getPairTreaty(gang, nbrOwnerId).status;
        if (treaty === 'blood') borderKind = 'blood';
        else if (treaty === 'beef') borderKind = 'contested';
      }

      edges.push({
        col: tile.col,
        row: tile.row,
        side: def.side,
        ownerId,
        neighborOwnerId: nbrOwnerId,
        borderKind,
        primaryColor: tokens.primary,
        trimColor,
        isSplinter,
        isFlippedBetrayal: tokens.isFlippedBetrayal,
      });
    }
  }

  // Compute largest contiguous cluster centroid for each gang/set label
  const labels: TerritoryClusterLabel[] = [];
  for (const [gangId, gangTiles] of ownedByGang.entries()) {
    const gang = gangMap.get(gangId);
    if (!gang || gangTiles.length === 0) continue;

    const tileLookup = new Map<string, Tile>();
    for (const t of gangTiles) tileLookup.set(`${t.col},${t.row}`, t);

    const visited = new Set<string>();
    let bestCluster: Tile[] = [];

    for (const start of gangTiles) {
      const startKey = `${start.col},${start.row}`;
      if (visited.has(startKey)) continue;

      const queue: Tile[] = [start];
      const cluster: Tile[] = [];
      visited.add(startKey);

      while (queue.length > 0) {
        const cur = queue.shift()!;
        cluster.push(cur);
        for (const [dc, dr] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nk = `${cur.col + dc},${cur.row + dr}`;
          if (visited.has(nk)) continue;
          const nt = tileLookup.get(nk);
          if (nt) {
            visited.add(nk);
            queue.push(nt);
          }
        }
      }

      if (cluster.length > bestCluster.length) bestCluster = cluster;
    }

    if (bestCluster.length === 0) continue;
    let sumC = 0;
    let sumR = 0;
    for (const t of bestCluster) {
      sumC += t.col;
      sumR += t.row;
    }

    const tokens = getGangTurfVisualTokens(gang);
    labels.push({
      gangId,
      name: gang.name,
      tag: gang.tag,
      centerCol: sumC / bestCluster.length,
      centerRow: sumR / bestCluster.length,
      tileCount: bestCluster.length,
      primaryColor: tokens.primary,
      secondaryColor: tokens.secondary,
      accentColor: tokens.accent,
      isSplinter: Boolean(gang.kind === 'set' || gang.parentGangId || tokens.isFlippedBetrayal),
      isFlippedBetrayal: tokens.isFlippedBetrayal,
    });
  }

  return {
    signature: signature ?? buildTerritorySignature(tiles, gangs, gridSize),
    edges,
    labels,
    ownedTileCount,
  };
}
