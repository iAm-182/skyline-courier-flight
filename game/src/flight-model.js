// The flight model: throttle, pitch, roll and rudder feed a forgiving but
// honest aeroplane. Lift fades near the stall, turns need bank, fuel burns
// with throttle, and the ground answers back — a gentle touchdown rolls out,
// a hard one bends the airframe, and a fast one ends the sortie.

import { PLANE, WORLD, clamp, lerp, wrapAngle } from './config.js';
import { groundHeightAt, isOverWater, onRunway, RUNWAYS, nearestRunway } from './terrain.js';

export const OUTCOME = {
  FLYING: 'flying',
  LANDED: 'landed',
  CRASHED_TERRAIN: 'crashed-terrain',
  DITCHED: 'ditched',
  RUNWAY_EXCURSION: 'runway-excursion',
  OUT_OF_FUEL: 'out-of-fuel',
};

export function createAircraft() {
  return {
    x: -1500, y: 320, z: -2100,
    yaw: 0, pitch: 0, roll: 0,
    speed: 52, verticalSpeed: 0,
    throttle: 0.62,
    fuel: PLANE.fuelCapacity,
    damage: 0,
    gearDown: true,
    onGround: false,
    stalled: false,
    outcome: OUTCOME.FLYING,
    outcomeDetail: '',
    touchdown: null,
    propPhase: 0,
    flightTime: 0,
    distanceFlown: 0,
    maxAltitude: 0,
    smoothSeconds: 0,
  };
}

export function resetOnRunway(plane, strip = RUNWAYS[0]) {
  const back = strip.length / 2 - 60;
  plane.x = strip.x - Math.sin(strip.heading) * back;
  plane.z = strip.z - Math.cos(strip.heading) * back;
  plane.y = strip.elevation + 1.6;
  plane.yaw = strip.heading;
  plane.pitch = 0;
  plane.roll = 0;
  plane.speed = 0;
  plane.verticalSpeed = 0;
  plane.throttle = 0;
  plane.fuel = PLANE.fuelCapacity;
  plane.damage = 0;
  plane.gearDown = true;
  plane.onGround = true;
  plane.stalled = false;
  plane.outcome = OUTCOME.FLYING;
  plane.outcomeDetail = '';
  plane.touchdown = null;
  plane.flightTime = 0;
  plane.distanceFlown = 0;
  plane.maxAltitude = 0;
  plane.smoothSeconds = 0;
  return plane;
}

export function resetOnApproach(plane, strip = RUNWAYS[0]) {
  const back = strip.length / 2 + 1500;
  plane.x = strip.x - Math.sin(strip.heading) * back;
  plane.z = strip.z - Math.cos(strip.heading) * back;
  plane.y = strip.elevation + 150;
  plane.yaw = strip.heading;
  plane.pitch = -0.05;
  plane.roll = 0;
  plane.speed = 36;
  plane.verticalSpeed = -2.5;
  plane.throttle = 0.34;
  plane.fuel = 55;
  plane.damage = 0;
  plane.gearDown = true;
  plane.onGround = false;
  plane.stalled = false;
  plane.outcome = OUTCOME.FLYING;
  plane.outcomeDetail = '';
  plane.touchdown = null;
  plane.flightTime = 0;
  plane.distanceFlown = 0;
  plane.maxAltitude = plane.y;
  plane.smoothSeconds = 0;
  return plane;
}

function turnRate(plane) {
  // Coordinated turn: bank does the turning, rudder only tidies it.
  return Math.tan(clamp(plane.roll, -1.1, 1.1)) * 9.81 / Math.max(plane.speed, 14);
}

function judgeTouchdown(plane, sinkRate, strip) {
  const local = { along: 0, across: 0 };
  if (strip) {
    const dx = plane.x - strip.x;
    const dz = plane.z - strip.z;
    local.along = dx * Math.sin(strip.heading) + dz * Math.cos(strip.heading);
    local.across = dx * Math.cos(strip.heading) - dz * Math.sin(strip.heading);
  }
  const centreline = strip ? Math.abs(local.across) : 999;
  const headingError = strip ? Math.abs(wrapAngle(plane.yaw - strip.heading)) : 9;
  const gentle = sinkRate > -3.2;
  const firm = sinkRate > -6.5;
  let grade = 'rough';
  let points = 250;
  if (gentle && centreline < 6 && headingError < 0.12) { grade = 'greased'; points = 1500; }
  else if (gentle && centreline < 12) { grade = 'smooth'; points = 1150; }
  else if (firm && centreline < 16) { grade = 'firm'; points = 800; }
  else if (firm) { grade = 'off-centre'; points = 450; }
  return { grade, points, sinkRate, centreline, headingError, strip: strip ? strip.id : null };
}

function handleGroundContact(plane, ground) {
  const sinkRate = plane.verticalSpeed;
  const strip = RUNWAYS.find((s) => onRunway(s, plane.x, plane.z, 4)) ?? null;
  const onStrip = strip !== null;
  const water = isOverWater(plane.x, plane.z);
  const speedKnots = plane.speed * 1.94384;

  if (!plane.gearDown && onStrip) {
    plane.damage = Math.min(100, plane.damage + 55);
    plane.outcome = OUTCOME.CRASHED_TERRAIN;
    plane.outcomeDetail = 'Gear-up arrival: the belly struck the strip and the sortie ended there.';
    return;
  }
  if (water) {
    plane.outcome = sinkRate > -4 && speedKnots < 85 ? OUTCOME.DITCHED : OUTCOME.CRASHED_TERRAIN;
    plane.outcomeDetail = plane.outcome === OUTCOME.DITCHED
      ? 'A controlled ditching: the courier floats, the cargo does not.'
      : 'The sea took the aeroplane at speed.';
    plane.damage = 100;
    return;
  }
  if (!onStrip) {
    if (sinkRate > -2.2 && plane.speed < 30 && ground < 40) {
      plane.outcome = OUTCOME.LANDED;
      plane.outcomeDetail = 'A rough-field landing on open grass. The courier walks away.';
      plane.damage = Math.min(100, plane.damage + 18);
      plane.touchdown = judgeTouchdown(plane, sinkRate, null);
    } else {
      plane.outcome = OUTCOME.CRASHED_TERRAIN;
      plane.outcomeDetail = 'Terrain strike away from any strip.';
      plane.damage = 100;
    }
    return;
  }
  if (sinkRate <= -9.5) {
    plane.outcome = OUTCOME.CRASHED_TERRAIN;
    plane.outcomeDetail = 'The arrival was too hard for the undercarriage.';
    plane.damage = 100;
    return;
  }
  if (sinkRate <= -6.5) plane.damage = Math.min(100, plane.damage + 34);
  else if (sinkRate <= -4.5) plane.damage = Math.min(100, plane.damage + 14);
  plane.touchdown = judgeTouchdown(plane, sinkRate, strip);
  plane.onGround = true;
  plane.y = ground + 1.6;
  plane.verticalSpeed = 0;
  plane.pitch = Math.max(plane.pitch, -0.02);
}

export function stepFlight(plane, controls, dt) {
  if (plane.outcome !== OUTCOME.FLYING) return plane;
  plane.flightTime += dt;
  plane.propPhase = (plane.propPhase + dt * (4 + plane.throttle * 30)) % (Math.PI * 2);

  // Throttle and fuel: power is a decision, not a default.
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * PLANE.maxThrottleRate * dt, 0, 1);
  if (plane.fuel > 0) {
    const burn = PLANE.fuelBurnCruise * (0.25 + plane.throttle * 1.5) * dt;
    plane.fuel = Math.max(0, plane.fuel - burn);
  }
  const power = plane.fuel > 0 ? plane.throttle : 0;

  // Attitude: controls bite harder with airspeed, and soften near the stall.
  const authority = clamp(plane.speed / 46, 0.25, 1.25);
  plane.pitch = clamp(plane.pitch + controls.pitch * PLANE.pitchRate * authority * dt, -0.85, 0.75);
  plane.roll = clamp(plane.roll + controls.roll * PLANE.rollRate * authority * dt, -1.25, 1.25);
  if (Math.abs(controls.roll) < 0.05) plane.roll = lerp(plane.roll, 0, dt * 0.7);
  plane.yaw = wrapAngle(plane.yaw + (turnRate(plane) + controls.rudder * PLANE.yawRate * authority) * dt);

  // Speed: thrust against drag, helped or hindered by the flight path angle.
  const drag = 0.00042 * plane.speed * plane.speed + (plane.gearDown ? 0.35 : 0);
  const thrust = power * 11.5;
  const gravityAlongPath = -Math.sin(plane.pitch) * 7.4;
  plane.speed = clamp(plane.speed + (thrust - drag + gravityAlongPath) * dt, 0, PLANE.maxSpeed + 18);

  // Lift and the stall: below stall speed the nose drops and the wing buffets.
  plane.stalled = !plane.onGround && plane.speed < PLANE.stallSpeed;
  let climb = Math.sin(plane.pitch) * plane.speed * 0.92;
  if (plane.stalled) {
    climb -= (PLANE.stallSpeed - plane.speed) * 0.55 + 2.2;
    plane.pitch = lerp(plane.pitch, -0.28, dt * 1.6);
  }
  plane.verticalSpeed = lerp(plane.verticalSpeed, climb, clamp(dt * 3.2, 0, 1));

  if (plane.onGround) {
    // Ground roll: steer with rudder, lift off when the wing is ready.
    plane.yaw = wrapAngle(plane.yaw + controls.rudder * 0.35 * dt * clamp(plane.speed / 20, 0, 1));
    plane.roll = lerp(plane.roll, 0, dt * 4);
    plane.verticalSpeed = 0;
    if (controls.brake) plane.speed = Math.max(0, plane.speed - 9 * dt);
    if (plane.speed > PLANE.stallSpeed + 3 && controls.pitch > 0.25) {
      plane.onGround = false;
      plane.verticalSpeed = 2.4;
      plane.pitch = 0.16;
    }
  }

  const ground = groundHeightAt(plane.x, plane.z);
  const forwardX = Math.sin(plane.yaw) * Math.cos(plane.pitch);
  const forwardZ = Math.cos(plane.yaw) * Math.cos(plane.pitch);
  const stepX = forwardX * plane.speed * dt;
  const stepZ = forwardZ * plane.speed * dt;
  plane.x += stepX;
  plane.z += stepZ;
  plane.distanceFlown += Math.hypot(stepX, stepZ);
  if (!plane.onGround) plane.y += plane.verticalSpeed * dt;
  else plane.y = ground + 1.6;

  // Soft world edge and ceiling: turn the courier back rather than lose it.
  const half = WORLD.size / 2 + 900;
  plane.x = clamp(plane.x, -half, half);
  plane.z = clamp(plane.z, -half, half);
  if (plane.y > WORLD.ceiling) {
    plane.y = WORLD.ceiling;
    plane.verticalSpeed = Math.min(plane.verticalSpeed, 0);
  }
  plane.maxAltitude = Math.max(plane.maxAltitude, plane.y);

  // Smooth flying is rewarded: steady hands near the rings earn a bonus.
  if (!plane.onGround && Math.abs(plane.roll) < 0.35 && !plane.stalled) {
    plane.smoothSeconds += dt;
  }

  if (!plane.onGround && plane.y <= ground + 1.6) {
    plane.y = ground + 1.6;
    handleGroundContact(plane, ground);
  }
  if (plane.onGround) {
    const strip = RUNWAYS.find((s) => onRunway(s, plane.x, plane.z, 2));
    if (!strip && plane.speed > 26) {
      plane.outcome = OUTCOME.RUNWAY_EXCURSION;
      plane.outcomeDetail = 'The roll-out ran off the strip into the rough.';
      plane.damage = Math.min(100, plane.damage + 45);
    }
    if (plane.speed < 0.6 && plane.touchdown) {
      plane.outcome = OUTCOME.LANDED;
      plane.outcomeDetail = `Stopped on ${nearestRunway(plane.x, plane.z).strip.name}.`;
    }
    if (plane.speed < 0.6 && plane.fuel <= 0) {
      plane.outcome = OUTCOME.OUT_OF_FUEL;
      plane.outcomeDetail = 'The tanks ran dry on the ground.';
    }
  }
  return plane;
}

export function altitudeAboveGround(plane) {
  return Math.max(0, plane.y - groundHeightAt(plane.x, plane.z));
}

export function flightPathAngle(plane) {
  return Math.atan2(plane.verticalSpeed, Math.max(plane.speed, 1));
}

export function warningsFor(plane) {
  const warnings = [];
  if (plane.stalled) warnings.push({ level: 'red', text: 'STALL' });
  if (plane.fuel <= 12 && plane.fuel > 0) warnings.push({ level: 'amber', text: 'LOW FUEL' });
  if (plane.fuel <= 0) warnings.push({ level: 'red', text: 'FUEL EMPTY' });
  if (plane.damage >= 60) warnings.push({ level: 'red', text: 'AIRFRAME DAMAGE' });
  else if (plane.damage >= 25) warnings.push({ level: 'amber', text: 'DAMAGE' });
  if (!plane.gearDown && altitudeAboveGround(plane) < 120 && plane.verticalSpeed < 0) {
    warnings.push({ level: 'amber', text: 'GEAR UP' });
  }
  if (plane.speed > PLANE.maxSpeed) warnings.push({ level: 'amber', text: 'OVERSPEED' });
  return warnings;
}
