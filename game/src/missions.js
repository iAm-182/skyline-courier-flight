// The four courier sorties. Each mission owns its goal checks and scoring so
// the flight model stays a pure aeroplane and the HUD only reports what the
// mission decided. A sortie ends in a debrief with a score breakdown.

import { SCORE, clamp } from './config.js';
import { RING_COURSE, CHECKPOINTS, CARGO_PICKUP, CARGO_TARGET, RUNWAYS } from './terrain.js';
import { OUTCOME } from './flight-model.js';

export const MISSIONS = {
  rings: {
    id: 'rings',
    title: 'Ring Run',
    blurb: 'Thread all eight sky rings over the archipelago in order.',
    briefing: 'Take off from Home Strip, climb east and fly through each gold ring. '
      + 'Smooth, centred passes earn bonus points. Land anywhere safe to finish.',
    start: 'runway',
    parSeconds: 240,
  },
  cargo: {
    id: 'cargo',
    title: 'Cargo Courier',
    blurb: 'Collect the clinic crate at Home Strip and drop it on Palm Cay.',
    briefing: 'Roll over the cargo apron to load the crate, fly to Palm Cay and '
      + 'press Space over the clinic pad. Low and slow drops land closer. Then come home and land.',
    start: 'runway',
    parSeconds: 300,
  },
  landing: {
    id: 'landing',
    title: 'Precision Landing',
    blurb: 'You are on final for Home Strip 09. Grease it onto the centreline.',
    briefing: 'Gear is down and the strip is ahead. Hold a steady descent, mind the '
      + 'stall, and touch down gently on the centreline for full marks.',
    start: 'approach',
    parSeconds: 120,
  },
  tour: {
    id: 'tour',
    title: 'Archipelago Tour',
    blurb: 'Visit all five island checkpoints on one tank of fuel.',
    briefing: 'Fly the tour in order: Palm Cay, Twin Peaks, Far Shoal, Harbour Isle, '
      + 'then home. Watch the fuel gauge — landing at Harbour Strip refuels you.',
    start: 'runway',
    parSeconds: 420,
  },
};

export function createMissionState(missionId) {
  return {
    id: missionId,
    ringIndex: 0,
    ringsHit: 0,
    ringBonuses: 0,
    checkpointIndex: 0,
    checkpointsHit: 0,
    cargoLoaded: false,
    cargoDropped: false,
    cargoScore: 0,
    cargoMissMetres: null,
    refuelled: false,
    events: [],
    finished: false,
    score: 0,
    breakdown: [],
  };
}

function distance3d(plane, target) {
  return Math.hypot(plane.x - target.x, plane.y - target.y, plane.z - target.z);
}

function ringPassQuality(plane, ring) {
  const lateral = Math.hypot(plane.x - ring.x, plane.y - ring.y);
  const centred = clamp(1 - lateral / ring.radius, 0, 1);
  const smooth = Math.abs(plane.roll) < 0.3 ? 1 : 0.55;
  return { centred, smooth };
}

export function currentObjective(state, plane) {
  if (state.id === 'rings') {
    if (state.ringIndex < RING_COURSE.length) {
      const ring = RING_COURSE[state.ringIndex];
      return {
        label: `Ring ${state.ringIndex + 1} of ${RING_COURSE.length}`,
        x: ring.x, y: ring.y, z: ring.z,
        distance: Math.round(distance3d(plane, ring)),
      };
    }
    return { label: 'Course complete — land to finish', x: RUNWAYS[0].x, y: 40, z: RUNWAYS[0].z, distance: Math.round(distance3d(plane, RUNWAYS[0])) };
  }
  if (state.id === 'cargo') {
    if (!state.cargoLoaded && !state.cargoDropped) {
      return { label: 'Load cargo at the Home Strip apron', x: CARGO_PICKUP.x, y: 20, z: CARGO_PICKUP.z, distance: Math.round(distance3d(plane, { ...CARGO_PICKUP, y: 20 })) };
    }
    if (!state.cargoDropped) {
      return { label: `Drop on ${CARGO_TARGET.name} (Space)`, x: CARGO_TARGET.x, y: 60, z: CARGO_TARGET.z, distance: Math.round(distance3d(plane, { ...CARGO_TARGET, y: 60 })) };
    }
    return { label: 'Cargo away — land to finish', x: RUNWAYS[0].x, y: 40, z: RUNWAYS[0].z, distance: Math.round(distance3d(plane, RUNWAYS[0])) };
  }
  if (state.id === 'landing') {
    return { label: 'Land on Home Strip 09', x: RUNWAYS[0].x, y: 20, z: RUNWAYS[0].z, distance: Math.round(distance3d(plane, { ...RUNWAYS[0], y: 20 })) };
  }
  if (state.checkpointIndex < CHECKPOINTS.length) {
    const cp = CHECKPOINTS[state.checkpointIndex];
    return { label: `Checkpoint: ${cp.name}`, x: cp.x, y: cp.y, z: cp.z, distance: Math.round(distance3d(plane, cp)) };
  }
  return { label: 'Tour complete — land to finish', x: RUNWAYS[0].x, y: 40, z: RUNWAYS[0].z, distance: Math.round(distance3d(plane, RUNWAYS[0])) };
}

export function stepMission(state, plane, actions) {
  const fresh = [];
  if (state.finished) return fresh;

  if (state.id === 'rings' && state.ringIndex < RING_COURSE.length) {
    const ring = RING_COURSE[state.ringIndex];
    if (distance3d(plane, ring) < ring.radius) {
      const quality = ringPassQuality(plane, ring);
      const bonus = Math.round(150 * quality.centred * quality.smooth);
      state.ringsHit += 1;
      state.ringBonuses += bonus;
      state.ringIndex += 1;
      fresh.push(`Ring ${state.ringsHit} threaded (+${SCORE.ringPoints + bonus})`);
      state.events.push({ kind: 'ring', at: plane.flightTime });
    }
  }

  if (state.id === 'tour' && state.checkpointIndex < CHECKPOINTS.length) {
    const cp = CHECKPOINTS[state.checkpointIndex];
    if (distance3d(plane, cp) < cp.radius) {
      state.checkpointsHit += 1;
      state.checkpointIndex += 1;
      fresh.push(`${cp.name} checkpoint reached (+${SCORE.checkpointPoints})`);
      state.events.push({ kind: 'checkpoint', at: plane.flightTime });
    }
  }

  if (state.id === 'cargo') {
    if (!state.cargoLoaded && !state.cargoDropped && plane.onGround) {
      const d = Math.hypot(plane.x - CARGO_PICKUP.x, plane.z - CARGO_PICKUP.z);
      if (d < CARGO_PICKUP.radius && plane.speed < 8) {
        state.cargoLoaded = true;
        fresh.push('Clinic crate loaded. Palm Cay is east.');
        state.events.push({ kind: 'loaded', at: plane.flightTime });
      }
    }
    if (actions.dropCargo && state.cargoLoaded && !state.cargoDropped && !plane.onGround) {
      // The crate keeps the aeroplane's forward throw, then falls.
      const throwMetres = plane.speed * Math.sqrt(Math.max(plane.y, 4) / 4.9) * 0.55;
      const landX = plane.x + Math.sin(plane.yaw) * throwMetres;
      const landZ = plane.z + Math.cos(plane.yaw) * throwMetres;
      const miss = Math.hypot(landX - CARGO_TARGET.x, landZ - CARGO_TARGET.z);
      state.cargoDropped = true;
      state.cargoMissMetres = Math.round(miss);
      state.cargoScore = Math.max(0, Math.round(SCORE.cargoMaxPoints * clamp(1 - miss / 420, 0, 1)));
      fresh.push(miss < CARGO_TARGET.radius
        ? `Direct hit on the clinic pad (+${state.cargoScore})`
        : `Crate down ${Math.round(miss)} m from the pad (+${state.cargoScore})`);
      state.events.push({ kind: 'dropped', at: plane.flightTime });
    }
  }

  if (plane.onGround && plane.speed < 2 && plane.fuel < 97) {
    const nearHarbour = Math.hypot(plane.x - RUNWAYS[1].x, plane.z - RUNWAYS[1].z) < 320;
    if (nearHarbour && !state.refuelled) {
      plane.fuel = 100;
      state.refuelled = true;
      fresh.push('Refuelled at Harbour Strip.');
    }
  }

  if (plane.outcome !== OUTCOME.FLYING) {
    finishMission(state, plane);
  }
  return fresh;
}

export function missionComplete(state) {
  if (state.id === 'rings') return state.ringsHit === RING_COURSE.length;
  if (state.id === 'cargo') return state.cargoDropped;
  if (state.id === 'landing') return true;
  return state.checkpointsHit === CHECKPOINTS.length;
}

export function finishMission(state, plane) {
  if (state.finished) return state;
  state.finished = true;
  const mission = MISSIONS[state.id];
  const lines = [];
  let total = 0;

  if (state.id === 'rings') {
    const ringPoints = state.ringsHit * SCORE.ringPoints;
    lines.push([`Rings threaded ${state.ringsHit}/${RING_COURSE.length}`, ringPoints]);
    lines.push(['Centred, smooth passes', state.ringBonuses]);
    total += ringPoints + state.ringBonuses;
  }
  if (state.id === 'tour') {
    const cpPoints = state.checkpointsHit * SCORE.checkpointPoints;
    lines.push([`Checkpoints ${state.checkpointsHit}/${CHECKPOINTS.length}`, cpPoints]);
    total += cpPoints;
  }
  if (state.id === 'cargo') {
    lines.push([state.cargoDropped ? `Cargo drop (${state.cargoMissMetres} m miss)` : 'Cargo never dropped', state.cargoScore]);
    total += state.cargoScore;
  }
  if (plane.touchdown) {
    lines.push([`Landing: ${plane.touchdown.grade}`, plane.touchdown.points]);
    total += plane.touchdown.points;
  }
  const timeLeft = Math.max(0, mission.parSeconds - plane.flightTime);
  const timeBonus = missionComplete(state) ? Math.round(timeLeft * SCORE.timeBonusPerSecond) : 0;
  if (timeBonus > 0) {
    lines.push(['Under par time', timeBonus]);
    total += timeBonus;
  }
  const smoothBonus = Math.round(clamp(plane.smoothSeconds, 0, 90) * 2);
  if (smoothBonus > 0) {
    lines.push(['Steady hands', smoothBonus]);
    total += smoothBonus;
  }
  const damagePenalty = Math.round(plane.damage * 6);
  if (damagePenalty > 0) {
    lines.push(['Airframe damage', -damagePenalty]);
    total -= damagePenalty;
  }
  if (plane.outcome === OUTCOME.CRASHED_TERRAIN || plane.outcome === OUTCOME.RUNWAY_EXCURSION) {
    lines.push(['Sortie lost', -400]);
    total -= 400;
  }
  state.score = Math.max(0, total);
  state.breakdown = lines;
  return state;
}

export function starsFor(state, plane) {
  if (!missionComplete(state) || plane.outcome === OUTCOME.CRASHED_TERRAIN) return 0;
  if (state.score >= 2600) return 3;
  if (state.score >= 1500) return 2;
  return 1;
}
