// The renderer: a small software 3D pipeline on Canvas 2D. World points are
// projected through the chase or cockpit camera, terrain quads and objects
// are painted far-to-near, and the courier aeroplane is drawn as a built
// machine — wings, tail, canopy, gear and blinking nav lights — never a dot.

import { CAMERA, PALETTE, WORLD, clamp, lerp } from './config.js';
import {
  groundHeightAt, terrainColour, RUNWAYS, RING_COURSE, CHECKPOINTS,
  TOWN_BUILDINGS, TREES, CLOUDS, LIGHTHOUSE, CARGO_TARGET, CARGO_PICKUP, runwayLocal,
} from './terrain.js';

const particles = [];
let terrainMesh = null;

export function burstAt(x, y, z, colour, count = 26) {
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    particles.push({
      x, y, z,
      vx: Math.cos(a) * (6 + Math.random() * 10),
      vy: Math.random() * 9 - 2,
      vz: Math.sin(a) * (6 + Math.random() * 10),
      life: 0.9 + Math.random() * 0.7,
      age: 0, colour, size: 2.2,
    });
  }
}

export function dustAt(x, y, z, count = 18) {
  for (let i = 0; i < count; i += 1) {
    particles.push({
      x: x + (Math.random() - 0.5) * 8, y: y + 1, z: z + (Math.random() - 0.5) * 8,
      vx: (Math.random() - 0.5) * 7, vy: 2 + Math.random() * 4, vz: (Math.random() - 0.5) * 7,
      life: 1.1 + Math.random() * 0.8, age: 0, colour: '#d9c9a3', size: 3.4,
    });
  }
}

function buildTerrainMesh() {
  const cells = WORLD.gridCells;
  const half = WORLD.size / 2 + 700;
  const step = (half * 2) / cells;
  const heights = [];
  for (let j = 0; j <= cells; j += 1) {
    heights.push([]);
    for (let i = 0; i <= cells; i += 1) {
      heights[j].push(groundHeightAt(-half + i * step, -half + j * step));
    }
  }
  const quads = [];
  for (let j = 0; j < cells; j += 1) {
    for (let i = 0; i < cells; i += 1) {
      const h00 = heights[j][i]; const h10 = heights[j][i + 1];
      const h01 = heights[j + 1][i]; const h11 = heights[j + 1][i + 1];
      const avg = (h00 + h10 + h01 + h11) / 4;
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
      quads.push({
        x0: -half + i * step, z0: -half + j * step, step,
        h00, h10, h01, h11, avg, slope,
        colour: avg <= 0.5 ? null : terrainColour(avg, slope),
      });
    }
  }
  return { quads, half, step };
}

function cameraBasis(plane, mode, width, height) {
  const yaw = plane.yaw;
  const pitch = plane.pitch * (mode === 'cockpit' ? 1 : 0.72);
  const roll = plane.roll * (mode === 'cockpit' ? 0.92 : 0.55);
  const fwd = {
    x: Math.sin(yaw) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: Math.cos(yaw) * Math.cos(pitch),
  };
  let right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  // Up is fwd × right in this Y-up world; right × fwd points at the ground.
  let up = {
    x: fwd.y * right.z - fwd.z * right.y,
    y: fwd.z * right.x - fwd.x * right.z,
    z: fwd.x * right.y - fwd.y * right.x,
  };
  const cr = Math.cos(roll); const sr = Math.sin(roll);
  const rolledRight = {
    x: right.x * cr + up.x * sr, y: right.y * cr + up.y * sr, z: right.z * cr + up.z * sr,
  };
  const rolledUp = {
    x: up.x * cr - right.x * sr, y: up.y * cr - right.y * sr, z: up.z * cr - right.z * sr,
  };
  right = rolledRight; up = rolledUp;
  let pos;
  if (mode === 'cockpit') {
    pos = { x: plane.x + fwd.x * 2.4, y: plane.y + 2.1, z: plane.z + fwd.z * 2.4 };
  } else {
    pos = {
      x: plane.x - fwd.x * CAMERA.chaseDistance,
      y: plane.y - fwd.y * CAMERA.chaseDistance + CAMERA.chaseHeight,
      z: plane.z - fwd.z * CAMERA.chaseDistance,
    };
    const camGround = groundHeightAt(pos.x, pos.z) + 3.2;
    if (pos.y < camGround) pos.y = camGround;
  }
  const focal = (height / 2) / Math.tan(CAMERA.fieldOfView / 2);
  return { pos, fwd, right, up, focal, cx: width / 2, cy: height / 2 };
}

function project(cam, x, y, z) {
  const dx = x - cam.pos.x; const dy = y - cam.pos.y; const dz = z - cam.pos.z;
  const cz = dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z;
  if (cz < CAMERA.nearPlane) return null;
  const cx = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
  const cy = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z;
  return { x: cam.cx + (cx / cz) * cam.focal, y: cam.cy - (cy / cz) * cam.focal, depth: cz, scale: cam.focal / cz };
}

function poly(ctx, points, fill, stroke) {
  if (points.some((p) => p === null)) return false;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  return true;
}

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * factor), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.round((n & 255) * factor), 0, 255);
  return `rgb(${r},${g},${b})`;
}

function drawSky(ctx, cam, width, height, now) {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(0.55, '#7db6e2');
  grad.addColorStop(1, PALETTE.skyHorizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  const sun = project(cam, cam.pos.x + 2600, 1500, cam.pos.z + 4200);
  if (sun) {
    const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 190);
    glow.addColorStop(0, 'rgba(255,243,196,0.95)');
    glow.addColorStop(0.25, 'rgba(255,243,196,0.35)');
    glow.addColorStop(1, 'rgba(255,243,196,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sun.x - 190, sun.y - 190, 380, 380);
    ctx.fillStyle = PALETTE.sunCore;
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 26, 0, Math.PI * 2); ctx.fill();
  }
  // Sea base below the true horizon so the mesh edge never shows a seam.
  const horizonPoint = project(cam, cam.pos.x + cam.fwd.x * 5000, 0, cam.pos.z + cam.fwd.z * 5000);
  const horizonY = horizonPoint ? horizonPoint.y : height * 0.5;
  ctx.fillStyle = PALETTE.waterDeep;
  ctx.fillRect(0, Math.max(0, Math.min(horizonY, height)), width, height);
  for (const cloud of CLOUDS) {
    const driftX = ((cloud.x + now * cloud.drift + 4000) % 8000) - 4000;
    const p = project(cam, driftX, cloud.y, cloud.z);
    if (!p || p.depth > 6500 || p.depth < 420) continue;
    const w = cloud.width * p.scale * 0.5;
    const h = w * 0.24;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, w, h, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x - w * 0.45, p.y + h * 0.25, w * 0.6, h * 0.8, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x + w * 0.45, p.y + h * 0.2, w * 0.65, h * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTerrain(ctx, cam) {
  if (!terrainMesh) terrainMesh = buildTerrainMesh();
  const drawable = [];
  for (const q of terrainMesh.quads) {
    const cx = q.x0 + q.step / 2; const cz = q.z0 + q.step / 2;
    const dx = cx - cam.pos.x; const dz = cz - cam.pos.z;
    const depth = dx * cam.fwd.x + dz * cam.fwd.z;
    if (depth < -q.step * 2) continue;
    if (Math.hypot(dx, dz) > 5200) continue;
    drawable.push({ q, depth });
  }
  drawable.sort((a, b) => b.depth - a.depth);
  for (const { q } of drawable) {
    const p00 = project(cam, q.x0, Math.max(q.h00, 0), q.z0);
    const p10 = project(cam, q.x0 + q.step, Math.max(q.h10, 0), q.z0);
    const p11 = project(cam, q.x0 + q.step, Math.max(q.h11, 0), q.z0 + q.step);
    const p01 = project(cam, q.x0, Math.max(q.h01, 0), q.z0 + q.step);
    if (!p00 || !p10 || !p11 || !p01) continue;
    let fill;
    if (q.avg <= 0.5) {
      fill = q.avg > -4 ? PALETTE.waterShallow : PALETTE.waterDeep;
    } else {
      const light = clamp(1.06 - q.slope * 0.5, 0.62, 1.12);
      fill = shade(q.colour, light);
    }
    poly(ctx, [p00, p10, p11, p01], fill, fill);
  }
}

function runwayCorners(strip, inset = 0) {
  const sx = Math.sin(strip.heading); const cz = Math.cos(strip.heading);
  const rx = cz; const rz = -sx;
  const hl = strip.length / 2 - inset; const hw = strip.width / 2 - inset * 0.4;
  const y = strip.elevation + 0.4;
  return [
    { x: strip.x - sx * hl - rx * hw, y, z: strip.z - cz * hl - rz * hw },
    { x: strip.x - sx * hl + rx * hw, y, z: strip.z - cz * hl + rz * hw },
    { x: strip.x + sx * hl + rx * hw, y, z: strip.z + cz * hl + rz * hw },
    { x: strip.x + sx * hl - rx * hw, y, z: strip.z + cz * hl - rz * hw },
  ];
}

function drawRunways(ctx, cam, now) {
  for (const strip of RUNWAYS) {
    const corners = runwayCorners(strip).map((c) => project(cam, c.x, c.y, c.z));
    poly(ctx, corners, PALETTE.runway);
    const sx = Math.sin(strip.heading); const cz = Math.cos(strip.heading);
    const rx = cz; const rz = -sx;
    // Centreline dashes and threshold bars.
    ctx.fillStyle = PALETTE.runwayLine;
    for (let d = -strip.length / 2 + 24; d < strip.length / 2 - 12; d += 34) {
      const a = project(cam, strip.x + sx * d - rx * 0.7, strip.elevation + 0.5, strip.z + cz * d - rz * 0.7);
      const b = project(cam, strip.x + sx * (d + 16) + rx * 0.7, strip.elevation + 0.5, strip.z + cz * (d + 16) + rz * 0.7);
      if (a && b) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.lineWidth = Math.max(1, a.scale * 1.4);
        ctx.strokeStyle = PALETTE.runwayLine; ctx.stroke();
      }
    }
    for (const endSign of [-1, 1]) {
      for (let bar = -2; bar <= 2; bar += 1) {
        const base = endSign * (strip.length / 2 - 16);
        const p1 = project(cam, strip.x + sx * base + rx * bar * 5.4, strip.elevation + 0.5, strip.z + cz * base + rz * bar * 5.4);
        const p2 = project(cam, strip.x + sx * (base - endSign * 22) + rx * bar * 5.4, strip.elevation + 0.5, strip.z + cz * (base - endSign * 22) + rz * bar * 5.4);
        if (p1 && p2) {
          ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
          ctx.lineWidth = Math.max(1, p1.scale * 2.2);
          ctx.strokeStyle = PALETTE.runwayLine; ctx.stroke();
        }
      }
    }
    // Edge lights and PAPI-style approach lights: lit means flyable.
    const blink = 0.75 + 0.25 * Math.sin(now * 2.4);
    for (let d = -strip.length / 2; d <= strip.length / 2; d += 52) {
      for (const side of [-1, 1]) {
        const p = project(cam, strip.x + sx * d + rx * side * (strip.width / 2 + 2), strip.elevation + 1, strip.z + cz * d + rz * side * (strip.width / 2 + 2));
        if (p) {
          ctx.fillStyle = `rgba(255,214,110,${blink})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.2, p.scale * 1.5), 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    const labelPoint = project(cam, strip.x - sx * (strip.length / 2 - 52), strip.elevation + 1, strip.z - cz * (strip.length / 2 - 52));
    if (labelPoint && labelPoint.depth < 2400) {
      ctx.fillStyle = PALETTE.runwayLine;
      ctx.font = `bold ${Math.max(9, labelPoint.scale * 11)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(strip.id === 'home' ? '09' : '27', labelPoint.x, labelPoint.y);
    }
  }
}

function drawRings(ctx, cam, missionState, now) {
  const nextIndex = missionState && missionState.id === 'rings' ? missionState.ringIndex : -1;
  RING_COURSE.forEach((ring, index) => {
    const centre = project(cam, ring.x, ring.y, ring.z);
    if (!centre || centre.depth > 4200) return;
    const isNext = index === nextIndex;
    const done = nextIndex >= 0 && index < nextIndex;
    const colour = done ? PALETTE.ringDone : isNext ? PALETTE.ringNext : PALETTE.ringLater;
    const prev = RING_COURSE[Math.max(0, index - 1)];
    const next = RING_COURSE[Math.min(RING_COURSE.length - 1, index + 1)];
    let nx = next.x - prev.x; let nz = next.z - prev.z;
    const len = Math.hypot(nx, nz) || 1; nx /= len; nz /= len;
    const rx = nz; const rz = -nx;
    ctx.beginPath();
    let started = false;
    for (let s = 0; s <= 28; s += 1) {
      const a = (s / 28) * Math.PI * 2;
      const px = ring.x + rx * Math.cos(a) * ring.radius;
      const py = ring.y + Math.sin(a) * ring.radius;
      const pz = ring.z + rz * Math.cos(a) * ring.radius;
      const p = project(cam, px, py, pz);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    const pulse = isNext ? 1 + 0.25 * Math.sin(now * 4) : 1;
    ctx.strokeStyle = colour;
    ctx.lineWidth = clamp(centre.scale * 3.1 * pulse, 2.4, 10);
    ctx.globalAlpha = done ? 0.55 : 0.95;
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (isNext) {
      ctx.fillStyle = colour;
      ctx.font = `bold ${clamp(centre.scale * 12, 11, 30)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`${index + 1}`, centre.x, centre.y - ring.radius * centre.scale - 8);
    }
  });
}

function drawObjects(ctx, cam, now) {
  const items = [];
  for (const b of TOWN_BUILDINGS) {
    const p = project(cam, b.x, b.ground + b.height, b.z);
    if (p && p.depth < 3600) items.push({ kind: 'building', depth: p.depth, b });
  }
  for (const t of TREES) {
    const p = project(cam, t.x, t.ground + t.size, t.z);
    if (p && p.depth < 2200) items.push({ kind: 'tree', depth: p.depth, t });
  }
  items.sort((a, b) => b.depth - a.depth);
  for (const item of items) {
    if (item.kind === 'tree') {
      const t = item.t;
      const base = project(cam, t.x, t.ground, t.z);
      const top = project(cam, t.x, t.ground + t.size, t.z);
      if (!base || !top) continue;
      const w = t.size * 0.42 * base.scale;
      ctx.fillStyle = t.tone > 0.5 ? '#2f7a3d' : '#3c8a46';
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(base.x - w, base.y);
      ctx.lineTo(base.x + w, base.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6b4a2f';
      ctx.fillRect(base.x - w * 0.09, base.y - (base.y - top.y) * 0.18, w * 0.18, (base.y - top.y) * 0.18);
    } else {
      const b = item.b;
      const hw = b.width / 2; const hd = b.depth / 2;
      const y0 = b.ground; const y1 = b.ground + b.height;
      const c = [
        project(cam, b.x - hw, y1, b.z - hd), project(cam, b.x + hw, y1, b.z - hd),
        project(cam, b.x + hw, y1, b.z + hd), project(cam, b.x - hw, y1, b.z + hd),
      ];
      const base = [
        project(cam, b.x - hw, y0, b.z - hd), project(cam, b.x + hw, y0, b.z - hd),
        project(cam, b.x + hw, y0, b.z + hd), project(cam, b.x - hw, y0, b.z + hd),
      ];
      if (c.some((p) => !p) || base.some((p) => !p)) continue;
      poly(ctx, [base[0], base[1], c[1], c[0]], shade('#c9b8a3', b.tone * 0.8));
      poly(ctx, [base[1], base[2], c[2], c[1]], shade('#b7a58e', b.tone * 0.66));
      poly(ctx, c, shade('#8a4f3a', b.tone));
      ctx.fillStyle = 'rgba(255,226,140,0.85)';
      const win = project(cam, b.x, y0 + b.height * 0.62, b.z - hd - 0.2);
      if (win) ctx.fillRect(win.x - 2, win.y - 2, 4, 4);
    }
  }
  // Lighthouse with a sweeping beam.
  const lhBase = project(cam, LIGHTHOUSE.x, groundHeightAt(LIGHTHOUSE.x, LIGHTHOUSE.z), LIGHTHOUSE.z);
  const lhTop = project(cam, LIGHTHOUSE.x, groundHeightAt(LIGHTHOUSE.x, LIGHTHOUSE.z) + LIGHTHOUSE.height, LIGHTHOUSE.z);
  if (lhBase && lhTop) {
    const w = Math.max(3, lhBase.scale * 7);
    ctx.fillStyle = '#e8e2d4';
    ctx.beginPath();
    ctx.moveTo(lhBase.x - w, lhBase.y); ctx.lineTo(lhTop.x - w * 0.55, lhTop.y);
    ctx.lineTo(lhTop.x + w * 0.55, lhTop.y); ctx.lineTo(lhBase.x + w, lhBase.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c23b2e';
    const midY = lerp(lhBase.y, lhTop.y, 0.55);
    ctx.fillRect(lhTop.x - w * 0.72, midY, w * 1.44, (lhBase.y - lhTop.y) * 0.16);
    const beamAngle = now * 0.7;
    ctx.strokeStyle = 'rgba(255,244,180,0.5)';
    ctx.lineWidth = Math.max(1, lhTop.scale * 3);
    ctx.beginPath();
    ctx.moveTo(lhTop.x, lhTop.y);
    ctx.lineTo(lhTop.x + Math.cos(beamAngle) * 220 * lhTop.scale, lhTop.y + Math.sin(beamAngle) * 40 * lhTop.scale);
    ctx.stroke();
  }
  // Cargo pad and pickup apron markers.
  const pad = project(cam, CARGO_TARGET.x, groundHeightAt(CARGO_TARGET.x, CARGO_TARGET.z) + 1, CARGO_TARGET.z);
  if (pad) {
    ctx.strokeStyle = '#ff8c42';
    ctx.lineWidth = Math.max(1.5, pad.scale * 2);
    ctx.beginPath(); ctx.arc(pad.x, pad.y, CARGO_TARGET.radius * pad.scale * 0.32, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pad.x - 8 * pad.scale, pad.y); ctx.lineTo(pad.x + 8 * pad.scale, pad.y);
    ctx.moveTo(pad.x, pad.y - 8 * pad.scale); ctx.lineTo(pad.x, pad.y + 8 * pad.scale);
    ctx.stroke();
  }
  const apron = project(cam, CARGO_PICKUP.x + 46, RUNWAYS[0].elevation + 1, CARGO_PICKUP.z + 40);
  if (apron) {
    ctx.fillStyle = '#ffb347';
    ctx.font = `bold ${clamp(apron.scale * 10, 9, 22)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('CARGO', apron.x, apron.y);
  }
}

function drawCheckpoints(ctx, cam, missionState, now) {
  if (!missionState || missionState.id !== 'tour') return;
  CHECKPOINTS.forEach((cp, index) => {
    const p = project(cam, cp.x, cp.y, cp.z);
    if (!p) return;
    const active = index === missionState.checkpointIndex;
    const done = index < missionState.checkpointIndex;
    ctx.strokeStyle = done ? PALETTE.ringDone : active ? PALETTE.ringNext : PALETTE.ringLater;
    ctx.lineWidth = active ? 3 : 1.6;
    ctx.globalAlpha = done ? 0.5 : 0.9;
    ctx.beginPath(); ctx.arc(p.x, p.y, cp.radius * p.scale * 0.5, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${clamp(p.scale * 11, 10, 24)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(cp.name, p.x, p.y - cp.radius * p.scale * 0.5 - 6);
  });
}

function drawAircraftShadow(ctx, cam, plane) {
  const ground = Math.max(groundHeightAt(plane.x, plane.z), 0);
  const p = project(cam, plane.x, ground + 0.6, plane.z);
  if (!p) return;
  const heightAbove = clamp(plane.y - ground, 0, 400);
  const alpha = clamp(0.4 - heightAbove / 900, 0.06, 0.4);
  ctx.fillStyle = `rgba(10,20,30,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, 9 * p.scale, 3.4 * p.scale, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawChaseAircraft(ctx, cam, plane, now) {
  const centre = project(cam, plane.x, plane.y, plane.z);
  if (!centre) return;
  const s = centre.scale;
  ctx.save();
  ctx.translate(centre.x, centre.y);
  ctx.rotate(-plane.roll * 0.35);
  const wing = 9.5 * s; const bodyW = 1.9 * s; const bodyL = 7.5 * s;
  // Main wing with aileron hints and orange tips.
  ctx.fillStyle = '#dfe7ee';
  ctx.beginPath();
  ctx.moveTo(-wing, bodyL * 0.05); ctx.lineTo(-bodyW, -bodyL * 0.18);
  ctx.lineTo(bodyW, -bodyL * 0.18); ctx.lineTo(wing, bodyL * 0.05);
  ctx.lineTo(wing * 0.92, bodyL * 0.3); ctx.lineTo(-wing * 0.92, bodyL * 0.3);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff8c42';
  ctx.fillRect(-wing, bodyL * 0.02, wing * 0.16, bodyL * 0.24);
  ctx.fillRect(wing * 0.84, bodyL * 0.02, wing * 0.16, bodyL * 0.24);
  // Fuselage, canopy and tail.
  ctx.fillStyle = '#f2f6fa';
  ctx.beginPath();
  ctx.ellipse(0, 0, bodyW, bodyL * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7fb8d8';
  ctx.beginPath();
  ctx.ellipse(0, -bodyL * 0.18, bodyW * 0.62, bodyL * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff8c42';
  ctx.beginPath();
  ctx.moveTo(-bodyW * 0.35, bodyL * 0.42); ctx.lineTo(0, bodyL * 0.08);
  ctx.lineTo(bodyW * 0.35, bodyL * 0.42); ctx.lineTo(bodyW * 0.3, bodyL * 0.62);
  ctx.lineTo(-bodyW * 0.3, bodyL * 0.62); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#dfe7ee';
  ctx.fillRect(-wing * 0.42, bodyL * 0.5, wing * 0.84, bodyL * 0.13);
  // Propeller blur at the nose, mostly hidden behind the fuselage from here.
  ctx.strokeStyle = 'rgba(40,50,60,0.35)';
  ctx.lineWidth = Math.max(1, s * 0.6);
  ctx.beginPath();
  ctx.ellipse(0, -bodyL * 0.58, wing * 0.2, bodyL * 0.055, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Landing gear.
  if (plane.gearDown) {
    ctx.strokeStyle = '#39434e';
    ctx.lineWidth = Math.max(1, s * 0.7);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * bodyW * 0.8, bodyL * 0.18);
      ctx.lineTo(side * bodyW * 1.5, bodyL * 0.52);
      ctx.stroke();
      ctx.fillStyle = '#222a33';
      ctx.beginPath(); ctx.arc(side * bodyW * 1.5, bodyL * 0.56, s * 0.72, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Nav lights: red port, green starboard, white tail strobe.
  const strobe = (now % 1.1) < 0.12;
  ctx.fillStyle = '#ff4d4d';
  ctx.beginPath(); ctx.arc(-wing, bodyL * 0.12, Math.max(1.4, s * 0.9), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4dff88';
  ctx.beginPath(); ctx.arc(wing, bodyL * 0.12, Math.max(1.4, s * 0.9), 0, Math.PI * 2); ctx.fill();
  if (strobe) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, bodyL * 0.64, Math.max(1.4, s * 1.1), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawCockpitFrame(ctx, width, height, plane, now) {
  const panelTop = height * 0.78;
  // Nose and propeller arc ahead of the windscreen.
  ctx.fillStyle = '#e8eef4';
  ctx.beginPath();
  ctx.moveTo(width * 0.44, panelTop);
  ctx.lineTo(width * 0.5, height * 0.68);
  ctx.lineTo(width * 0.56, panelTop);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff8c42';
  ctx.fillRect(width * 0.485, height * 0.7, width * 0.03, height * 0.05);
  ctx.strokeStyle = 'rgba(30,40,50,0.4)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(width / 2, height * 0.69, width * 0.09, height * 0.035, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Windscreen pillars and glareshield.
  ctx.fillStyle = PALETTE.panelDark;
  ctx.fillRect(0, panelTop, width, height - panelTop);
  ctx.fillRect(0, 0, width * 0.035, height);
  ctx.fillRect(width * 0.965, 0, width * 0.035, height);
  ctx.fillRect(0, 0, width, height * 0.03);
  ctx.fillStyle = PALETTE.panelEdge;
  ctx.fillRect(0, panelTop, width, 3);
  // Yoke that moves with the controls.
  const yokeX = width / 2 + plane.roll * width * 0.03;
  const yokeY = height * 0.9 - plane.pitch * height * 0.04;
  ctx.strokeStyle = '#0d141d';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(width / 2, height);
  ctx.lineTo(yokeX, yokeY);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(yokeX, yokeY, width * 0.035, Math.PI * 0.15, Math.PI * 0.85, true);
  ctx.stroke();
}

function updateParticles(ctx, cam, dt) {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= 3.5 * dt;
    const s = project(cam, p.x, p.y, p.z);
    if (!s) continue;
    ctx.globalAlpha = clamp(1 - p.age / p.life, 0, 1);
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(1, p.size * s.scale * 0.4), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawWorld(ctx, plane, missionState, cameraMode, now, dt) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const cam = cameraBasis(plane, cameraMode, width, height);
  drawSky(ctx, cam, width, height, now);
  drawTerrain(ctx, cam);
  drawRunways(ctx, cam, now);
  drawObjects(ctx, cam, now);
  drawRings(ctx, cam, missionState, now);
  drawCheckpoints(ctx, cam, missionState, now);
  drawAircraftShadow(ctx, cam, plane);
  updateParticles(ctx, cam, dt);
  if (cameraMode === 'cockpit') {
    drawCockpitFrame(ctx, width, height, plane, now);
  } else {
    drawChaseAircraft(ctx, cam, plane, now);
  }
  return cam;
}

export function projectObjective(cam, objective, width, height) {
  const p = project(cam, objective.x, objective.y, objective.z);
  if (p && p.x > -60 && p.x < width + 60 && p.y > -60 && p.y < height + 60) {
    return { x: p.x, y: p.y, onScreen: true, depth: p.depth };
  }
  // Off-screen: clamp to the edge so the pilot always has a direction.
  const dx = objective.x - cam.pos.x;
  const dz = objective.z - cam.pos.z;
  const dy = objective.y - cam.pos.y;
  const cz = dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z;
  const cx = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
  const cy = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z;
  const denom = Math.max(Math.abs(cz), 40);
  let sx = cam.cx + (cx / denom) * cam.focal * (cz < 0 ? -1 : 1);
  let sy = cam.cy - (cy / denom) * cam.focal;
  sx = clamp(sx, 46, width - 46);
  sy = clamp(sy, 70, height - 90);
  return { x: sx, y: sy, onScreen: false, depth: Math.max(cz, 0) };
}
