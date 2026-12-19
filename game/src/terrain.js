// The archipelago: five islands, two runways, a harbour town, a lighthouse,
// cargo pads and the ring course. Everything is placed from a fixed seed so
// every flight crosses the same recognisable country, and groundHeightAt()
// is the single source of truth the flight model and renderer both read.

import { WORLD, clamp } from './config.js';

function mulberry(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ISLANDS = [
  { name: 'Home Isle', x: -1500, z: -1400, radius: 950, height: 120 },
  { name: 'Palm Cay', x: 500, z: -900, radius: 620, height: 70 },
  { name: 'Twin Peaks', x: 1500, z: 300, radius: 800, height: 260 },
  { name: 'Harbour Isle', x: -700, z: 900, radius: 780, height: 90 },
  { name: 'Far Shoal', x: 900, z: 1700, radius: 520, height: 55 },
];

export const RUNWAYS = [
  {
    id: 'home', name: 'Home Strip 09', island: 'Home Isle',
    x: -1500, z: -1400, heading: Math.PI / 2, length: 620, width: 34, elevation: 14,
  },
  {
    id: 'harbour', name: 'Harbour Strip 27', island: 'Harbour Isle',
    x: -700, z: 900, heading: -Math.PI / 2, length: 540, width: 30, elevation: 10,
  },
];

export const RING_COURSE = [
  { x: -1050, y: 150, z: -1250, radius: 34 },
  { x: -350, y: 190, z: -1050, radius: 32 },
  { x: 350, y: 160, z: -820, radius: 30 },
  { x: 950, y: 230, z: -350, radius: 30 },
  { x: 1420, y: 320, z: 250, radius: 28 },
  { x: 950, y: 260, z: 950, radius: 28 },
  { x: 250, y: 200, z: 1250, radius: 30 },
  { x: -520, y: 170, z: 1000, radius: 32 },
];

export const CHECKPOINTS = [
  { name: 'Palm Cay', x: 500, y: 140, z: -900, radius: 120 },
  { name: 'Twin Peaks', x: 1500, y: 340, z: 300, radius: 140 },
  { name: 'Far Shoal', x: 900, y: 130, z: 1700, radius: 120 },
  { name: 'Harbour Isle', x: -700, y: 150, z: 900, radius: 130 },
  { name: 'Home Isle', x: -1500, y: 170, z: -1400, radius: 130 },
];

export const CARGO_TARGET = { x: 520, z: -880, radius: 55, name: 'Palm Cay clinic pad' };
export const CARGO_PICKUP = { x: -1500, z: -1400, radius: 90, name: 'Home Strip cargo apron' };

function islandHeight(island, x, z) {
  const dx = x - island.x;
  const dz = z - island.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const t = clamp(1 - dist / island.radius, 0, 1);
  if (t <= 0) return -14;
  const dome = Math.pow(t, 1.6) * island.height;
  const ridge = Math.sin((x + z) * 0.004 + island.x * 0.001) * 14 * t;
  const ripple = Math.sin(x * 0.011) * Math.cos(z * 0.009) * 6 * t;
  return dome + ridge + ripple - 6;
}

function flattenNearRunways(x, z, height) {
  let h = height;
  for (const strip of RUNWAYS) {
    const dx = x - strip.x;
    const dz = z - strip.z;
    const along = dx * Math.sin(strip.heading) + dz * Math.cos(strip.heading);
    const across = dx * Math.cos(strip.heading) - dz * Math.sin(strip.heading);
    // The flat area extends well past both thresholds so the approach and
    // climb-out paths are clear of the island dome: fully flat along the
    // strip and its approach corridor, feathering out to the sides and ends.
    const alongFactor = clamp(1 - Math.max(0, Math.abs(along) - strip.length / 2 - 300) / 420, 0, 1);
    const acrossFactor = clamp(1 - Math.max(0, Math.abs(across) - strip.width / 2 - 30) / 80, 0, 1);
    const blend = alongFactor * acrossFactor;
    if (blend > 0) {
      h = h * (1 - blend) + strip.elevation * blend;
    }
  }
  return h;
}

export function groundHeightAt(x, z) {
  let best = -16;
  for (const island of ISLANDS) {
    best = Math.max(best, islandHeight(island, x, z));
  }
  return flattenNearRunways(x, z, best);
}

export function isOverWater(x, z) {
  return groundHeightAt(x, z) <= WORLD.waterLevel + 0.5;
}

export function runwayLocal(strip, x, z) {
  const dx = x - strip.x;
  const dz = z - strip.z;
  return {
    along: dx * Math.sin(strip.heading) + dz * Math.cos(strip.heading),
    across: dx * Math.cos(strip.heading) - dz * Math.sin(strip.heading),
  };
}

export function onRunway(strip, x, z, margin = 0) {
  const local = runwayLocal(strip, x, z);
  return Math.abs(local.along) <= strip.length / 2 + margin
    && Math.abs(local.across) <= strip.width / 2 + margin;
}

function buildTown() {
  const rand = mulberry(20261219);
  const buildings = [];
  for (let i = 0; i < 46; i += 1) {
    const angle = rand() * Math.PI * 2;
    const dist = 120 + rand() * 330;
    const x = -700 + Math.cos(angle) * dist;
    const z = 900 + Math.sin(angle) * dist * 0.8;
    if (onRunway(RUNWAYS[1], x, z, 60)) continue;
    const ground = groundHeightAt(x, z);
    if (ground < 2) continue;
    buildings.push({
      x, z, ground,
      width: 16 + rand() * 22,
      depth: 16 + rand() * 22,
      height: 14 + rand() * 46,
      tone: 0.75 + rand() * 0.45,
    });
  }
  return buildings;
}

function buildTrees() {
  const rand = mulberry(778899);
  const trees = [];
  for (const island of ISLANDS) {
    for (let i = 0; i < 130; i += 1) {
      const angle = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * island.radius * 0.82;
      const x = island.x + Math.cos(angle) * dist;
      const z = island.z + Math.sin(angle) * dist;
      const ground = groundHeightAt(x, z);
      if (ground < 4 || ground > 150) continue;
      if (RUNWAYS.some((strip) => onRunway(strip, x, z, 55))) continue;
      trees.push({ x, z, ground, size: 7 + rand() * 9, tone: rand() });
    }
  }
  return trees;
}

function buildClouds() {
  const rand = mulberry(424242);
  const clouds = [];
  for (let i = 0; i < 42; i += 1) {
    clouds.push({
      x: (rand() - 0.5) * WORLD.size * 1.3,
      y: 380 + rand() * 260,
      z: (rand() - 0.5) * WORLD.size * 1.3,
      width: 220 + rand() * 420,
      drift: 1.5 + rand() * 2.5,
    });
  }
  return clouds;
}

export const TOWN_BUILDINGS = buildTown();
export const TREES = buildTrees();
export const CLOUDS = buildClouds();
export const LIGHTHOUSE = { x: 1050, z: 1550, height: 64 };
export const WINDSOCK = { x: -1420, z: -1330 };

export function terrainColour(height, slope) {
  if (height <= 1.5) return '#e8d29a';
  if (height < 55) return slope > 0.55 ? '#7fa653' : '#5da24e';
  if (height < 130) return slope > 0.6 ? '#8a7f72' : '#6f9a52';
  if (height < 210) return '#8a7f72';
  return '#eef3f6';
}

export function nearestRunway(x, z) {
  let best = null;
  let bestDist = Infinity;
  for (const strip of RUNWAYS) {
    const d = Math.hypot(x - strip.x, z - strip.z);
    if (d < bestDist) { bestDist = d; best = strip; }
  }
  return { strip: best, distance: bestDist };
}
