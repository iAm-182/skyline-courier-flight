// Screenshot staging behind ?shot=cover|rings|landing|cockpit. Each scene
// places the real aeroplane in a real moment of the real game — on final,
// banked through the ring course, in the cockpit — then lets the ordinary
// simulation and renderer produce the frame. Nothing here draws pixels.

import { resetOnApproach, resetOnRunway } from './flight-model.js';
import { RING_COURSE } from './terrain.js';

export function stageShot(name, plane, missionState) {
  if (name === 'landing') {
    missionState.id = 'landing';
    resetOnApproach(plane);
    plane.x += Math.sin(plane.yaw) * 1240;
    plane.z += Math.cos(plane.yaw) * 1240;
    plane.y -= 96;
    plane.speed = 34;
    plane.verticalSpeed = -2.8;
    plane.throttle = 0.3;
    plane.flightTime = 38;
    return { camera: 'chase', banner: 'Final for Home Strip 09 — gear down, steady descent' };
  }
  if (name === 'rings') {
    missionState.id = 'rings';
    missionState.ringIndex = 2;
    missionState.ringsHit = 2;
    missionState.ringBonuses = 240;
    resetOnRunway(plane);
    const ring = RING_COURSE[2];
    plane.x = ring.x - 190;
    plane.y = ring.y + 14;
    plane.z = ring.z - 210;
    plane.yaw = Math.atan2(ring.x - plane.x, ring.z - plane.z);
    plane.pitch = 0.02;
    plane.roll = -0.42;
    plane.speed = 57;
    plane.throttle = 0.66;
    plane.onGround = false;
    plane.gearDown = false;
    plane.flightTime = 74;
    plane.fuel = 82;
    return { camera: 'chase', banner: 'Ring 3 ahead — bank left, keep her smooth' };
  }
  if (name === 'cockpit') {
    missionState.id = 'rings';
    missionState.ringIndex = 3;
    missionState.ringsHit = 3;
    missionState.ringBonuses = 380;
    resetOnRunway(plane);
    const ring = RING_COURSE[3];
    plane.x = ring.x - 210;
    plane.y = ring.y + 12;
    plane.z = ring.z - 170;
    plane.yaw = Math.atan2(ring.x - plane.x, ring.z - plane.z);
    plane.pitch = 0.03;
    plane.roll = 0.18;
    plane.speed = 61;
    plane.throttle = 0.7;
    plane.onGround = false;
    plane.gearDown = false;
    plane.flightTime = 96;
    plane.fuel = 76;
    return { camera: 'cockpit', banner: 'Cockpit view — instruments lit, ring four on the nose' };
  }
  // Cover: the whole promise in one frame — chase view over the coast, the
  // first ring ahead, Home Strip below-left, full HUD.
  missionState.id = 'rings';
  missionState.ringIndex = 0;
  missionState.ringsHit = 0;
  resetOnRunway(plane);
  const ring = RING_COURSE[0];
  plane.x = ring.x - 330;
  plane.y = ring.y + 26;
  plane.z = ring.z - 250;
  plane.yaw = Math.atan2(ring.x - plane.x, ring.z - plane.z);
  plane.pitch = 0.04;
  plane.roll = 0.12;
  plane.speed = 59;
  plane.throttle = 0.68;
  plane.onGround = false;
  plane.gearDown = true;
  plane.flightTime = 41;
  plane.fuel = 91;
  return { camera: 'chase', banner: 'Skyline Courier — Ring Run over Home Isle' };
}
