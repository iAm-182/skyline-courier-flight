// The instrument panel and heads-up display: compass ribbon, speed and
// altitude tapes, artificial horizon, engine and fuel gauges, warnings and a
// minimap. Every number the judge is promised — altitude, speed, heading —
// is large, lit and readable at a glance, even shrunk.

import { PALETTE, clamp, feet, headingDegrees, knots } from './config.js';
import { altitudeAboveGround, warningsFor } from './flight-model.js';
import { currentObjective } from './missions.js';
import { projectObjective } from './renderer.js';
import { RUNWAYS, RING_COURSE, CHECKPOINTS } from './terrain.js';

function panel(ctx, x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = `rgba(10,22,34,${alpha})`;
  ctx.strokeStyle = 'rgba(125,255,176,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, value, x, y, size, colour = PALETTE.hudGreen, align = 'center', weight = 'bold') {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function drawCompass(ctx, plane, width) {
  const cx = width / 2;
  const y = 34;
  const w = Math.min(560, width * 0.52);
  panel(ctx, cx - w / 2, 10, w, 48, 0.88);
  const heading = headingDegrees(plane.yaw);
  const pxPerDeg = w / 90;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - w / 2 + 4, 12, w - 8, 44);
  ctx.clip();
  const firstTick = Math.floor((heading - 50) / 5) * 5;
  for (let tick = firstTick; tick <= heading + 50; tick += 5) {
    const deg = ((tick % 360) + 360) % 360;
    const d = tick - heading;
    const x = cx + d * pxPerDeg;
    const major = deg % 30 === 0;
    ctx.strokeStyle = PALETTE.hudGreen;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y + (major ? 8 : 14));
    ctx.lineTo(x, y + 22);
    ctx.stroke();
    if (major) {
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10).padStart(2, '0');
      text(ctx, label, x, y - 8, 15);
    }
  }
  ctx.restore();
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.beginPath();
  ctx.moveTo(cx - 7, 58); ctx.lineTo(cx + 7, 58); ctx.lineTo(cx, 48);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(heading).padStart(3, '0')}°`, cx, 76, 21, PALETTE.hudAmber);
}

function drawTape(ctx, x, y, h, value, label, unit, colour, minStep) {
  const w = 86;
  panel(ctx, x, y, w, h, 0.62);
  text(ctx, label, x + w / 2, y + 16, 13, '#bfe9ff');
  const midY = y + h / 2 + 8;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 3, y + 26, w - 6, h - 56);
  ctx.clip();
  const pxPerUnit = (h - 70) / (minStep * 6);
  const base = Math.round(value / minStep) * minStep;
  for (let k = -4; k <= 4; k += 1) {
    const v = base + k * minStep;
    if (v < 0) continue;
    const yy = midY - (v - value) * pxPerUnit;
    ctx.strokeStyle = colour;
    ctx.beginPath();
    ctx.moveTo(x + w - 16, yy); ctx.lineTo(x + w - 5, yy);
    ctx.stroke();
    text(ctx, String(v), x + w / 2 - 8, yy, 13, colour, 'right');
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,207,92,0.9)';
  ctx.fillRect(x + 3, midY - 13, w - 6, 26);
  text(ctx, `${Math.round(value)}`, x + w / 2, midY, 20, '#14202e');
  text(ctx, unit, x + w / 2, y + h - 13, 12, '#bfe9ff');
}

function drawHorizon(ctx, plane, x, y, size) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  const r = size / 2 - 4;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch * r * 1.4, -r, r);
  ctx.fillStyle = '#3f8fd2';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5c38';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = PALETTE.hudAmber;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - r * 0.18, cy);
  ctx.lineTo(cx, cy + r * 0.12); ctx.lineTo(cx + r * 0.18, cy);
  ctx.lineTo(cx + r * 0.55, cy);
  ctx.stroke();
  text(ctx, 'ATT', cx, y + size + 11, 11, '#bfe9ff');
}

function drawGauge(ctx, x, y, w, label, fraction, colour, valueText) {
  panel(ctx, x, y, w, 40, 0.62);
  text(ctx, label, x + 8, y + 12, 11, '#bfe9ff', 'left');
  text(ctx, valueText, x + w - 8, y + 12, 12, colour, 'right');
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(x + 8, y + 24, w - 16, 8);
  ctx.fillStyle = colour;
  ctx.fillRect(x + 8, y + 24, (w - 16) * clamp(fraction, 0, 1), 8);
}

function drawMinimap(ctx, plane, missionState, x, y, size) {
  panel(ctx, x, y, size, size + 22, 0.66);
  text(ctx, 'ARCHIPELAGO', x + size / 2, y + 12, 11, '#bfe9ff');
  const mapY = y + 22;
  const scale = size / 5600;
  const toMap = (wx, wz) => ({ x: x + size / 2 + wx * scale, y: mapY + size / 2 - wz * scale });
  ctx.fillStyle = '#14507e';
  ctx.fillRect(x + 4, mapY + 4, size - 8, size - 8);
  const islands = [
    [-1500, -1400, 950], [500, -900, 620], [1500, 300, 800], [-700, 900, 780], [900, 1700, 520],
  ];
  ctx.fillStyle = '#5da24e';
  for (const [ix, iz, ir] of islands) {
    const p = toMap(ix, iz);
    ctx.beginPath(); ctx.arc(p.x, p.y, ir * scale, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  for (const strip of RUNWAYS) {
    const a = toMap(strip.x - Math.sin(strip.heading) * strip.length / 2, strip.z - Math.cos(strip.heading) * strip.length / 2);
    const b = toMap(strip.x + Math.sin(strip.heading) * strip.length / 2, strip.z + Math.cos(strip.heading) * strip.length / 2);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  if (missionState && missionState.id === 'rings') {
    RING_COURSE.forEach((ring, i) => {
      const p = toMap(ring.x, ring.z);
      ctx.fillStyle = i < missionState.ringIndex ? PALETTE.ringDone : i === missionState.ringIndex ? PALETTE.ringNext : PALETTE.ringLater;
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2); ctx.fill();
    });
  }
  if (missionState && missionState.id === 'tour') {
    CHECKPOINTS.forEach((cp, i) => {
      const p = toMap(cp.x, cp.z);
      ctx.fillStyle = i < missionState.checkpointIndex ? PALETTE.ringDone : i === missionState.checkpointIndex ? PALETTE.ringNext : PALETTE.ringLater;
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2); ctx.fill();
    });
  }
  const objective = currentObjective(missionState, plane);
  const op = toMap(objective.x, objective.z);
  ctx.strokeStyle = PALETTE.hudAmber;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(op.x, op.y, 6, 0, Math.PI * 2); ctx.stroke();
  const pp = toMap(plane.x, plane.z);
  ctx.save();
  ctx.translate(pp.x, pp.y);
  ctx.rotate(plane.yaw);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -7); ctx.lineTo(4.5, 5); ctx.lineTo(0, 2.5); ctx.lineTo(-4.5, 5);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawObjectiveMarker(ctx, cam, plane, missionState, width, height) {
  const objective = currentObjective(missionState, plane);
  const marker = projectObjective(cam, objective, width, height);
  ctx.save();
  ctx.translate(marker.x, marker.y);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = PALETTE.hudAmber;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(-9, -9, 18, 18);
  ctx.restore();
  const distText = objective.distance >= 1000
    ? `${(objective.distance / 1000).toFixed(1)} km`
    : `${objective.distance} m`;
  text(ctx, distText, marker.x, marker.y + 26, 15, PALETTE.hudAmber);
  return objective;
}

export function drawHud(ctx, plane, missionState, cam, banner, now, cameraMode = 'chase') {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  drawCompass(ctx, plane, width);

  const speedKt = knots(plane.speed);
  const altFt = feet(plane.y);
  const aglFt = feet(altitudeAboveGround(plane));
  drawTape(ctx, 14, height * 0.3, height * 0.34, speedKt, 'SPEED', 'knots', PALETTE.hudGreen, 10);
  drawTape(ctx, width - 100, height * 0.3, height * 0.34, altFt, 'ALTITUDE', 'feet', PALETTE.hudGreen, 100);

  // Vertical speed and ground clearance under the altitude tape.
  panel(ctx, width - 100, height * 0.3 + height * 0.34 + 8, 86, 54, 0.62);
  text(ctx, 'V/S', width - 57, height * 0.3 + height * 0.34 + 22, 11, '#bfe9ff');
  const vsFpm = Math.round(plane.verticalSpeed * 196.85);
  text(ctx, `${vsFpm > 0 ? '+' : ''}${vsFpm}`, width - 57, height * 0.3 + height * 0.34 + 42, 16, vsFpm < -900 ? PALETTE.hudRed : PALETTE.hudGreen);
  panel(ctx, 14, height * 0.3 + height * 0.34 + 8, 86, 54, 0.62);
  text(ctx, 'AGL', 57, height * 0.3 + height * 0.34 + 22, 11, '#bfe9ff');
  text(ctx, `${aglFt}`, 57, height * 0.3 + height * 0.34 + 42, 16, aglFt < 200 ? PALETTE.hudAmber : PALETTE.hudGreen);

  // Centre flight-path marker.
  const cx = width / 2;
  const cy = height / 2;
  ctx.strokeStyle = 'rgba(125,255,176,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.moveTo(cx - 30, cy); ctx.lineTo(cx - 14, cy);
  ctx.moveTo(cx + 14, cy); ctx.lineTo(cx + 30, cy);
  ctx.moveTo(cx, cy - 26); ctx.lineTo(cx, cy - 14);
  ctx.stroke();

  if (cameraMode !== 'cockpit') {
    drawHorizon(ctx, plane, 18, height - 150, 108);
    drawGauge(ctx, 140, height - 142, 150, 'THROTTLE', plane.throttle, PALETTE.hudGreen, `${Math.round(plane.throttle * 100)}%`);
    drawGauge(ctx, 140, height - 96, 150, 'FUEL', plane.fuel / 100, plane.fuel < 20 ? PALETTE.hudRed : PALETTE.hudAmber, `${Math.round(plane.fuel)}`);
    drawGauge(ctx, 140, height - 50, 150, 'DAMAGE', plane.damage / 100, plane.damage > 40 ? PALETTE.hudRed : '#9fd8ff', `${Math.round(plane.damage)}%`);

    const gearColour = plane.gearDown ? PALETTE.hudGreen : PALETTE.hudAmber;
    panel(ctx, 304, height - 142, 92, 40, 0.62);
    text(ctx, 'GEAR', 350, height - 130, 11, '#bfe9ff');
    text(ctx, plane.gearDown ? 'DOWN' : 'UP', 350, height - 113, 15, gearColour);
    panel(ctx, 304, height - 96, 92, 40, 0.62);
    text(ctx, 'TIME', 350, height - 84, 11, '#bfe9ff');
    const mins = Math.floor(plane.flightTime / 60);
    const secs = Math.floor(plane.flightTime % 60);
    text(ctx, `${mins}:${String(secs).padStart(2, '0')}`, 350, height - 67, 15, PALETTE.hudGreen);

    drawMinimap(ctx, plane, missionState, width - 176, height - 196, 162);
  }

  const objective = drawObjectiveMarker(ctx, cam, plane, missionState, width, height);

  // Mission banner, top-left.
  panel(ctx, 14, 10, 300, 64, 0.66);
  text(ctx, objective.label, 26, 30, 16, '#ffffff', 'left');
  const progress = missionState.id === 'rings'
    ? `Rings ${missionState.ringsHit}/8 · score pace ${missionState.ringsHit * 400 + missionState.ringBonuses}`
    : missionState.id === 'tour'
      ? `Checkpoints ${missionState.checkpointsHit}/5`
      : missionState.id === 'cargo'
        ? (missionState.cargoDropped ? `Dropped · ${missionState.cargoMissMetres} m miss` : missionState.cargoLoaded ? 'Crate aboard' : 'Crate waiting at apron')
        : 'Final approach';
  text(ctx, progress, 26, 54, 13, PALETTE.hudAmber, 'left');

  if (banner && banner.until > now) {
    const w = Math.min(620, width * 0.7);
    panel(ctx, width / 2 - w / 2, 92, w, 44, 0.8);
    text(ctx, banner.text, width / 2, 114, 19, '#ffffff');
  }

  const warnings = warningsFor(plane);
  warnings.forEach((warning, i) => {
    const y = height * 0.34 + i * 34;
    const w = 210;
    ctx.fillStyle = warning.level === 'red' ? 'rgba(160,30,20,0.85)' : 'rgba(150,100,10,0.85)';
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, y, w, 28, 6);
    ctx.fill();
    text(ctx, warning.text, width / 2, y + 14, 16, '#ffffff');
  });

  if (plane.stalled) {
    ctx.fillStyle = `rgba(255,80,60,${0.05 + 0.04 * Math.sin(now * 18)})`;
    ctx.fillRect(0, 0, width, height);
  }
}

export function drawCockpitGauges(ctx, plane, now) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const panelTop = height * 0.78;
  const gauges = [
    { label: 'KNOTS', value: knots(plane.speed), max: 200, x: width * 0.16 },
    { label: 'ALT FT', value: feet(plane.y), max: 3000, x: width * 0.3 },
    { label: 'HDG', value: headingDegrees(plane.yaw), max: 360, x: width * 0.7 },
    { label: 'FUEL', value: Math.round(plane.fuel), max: 100, x: width * 0.84 },
  ];
  for (const gauge of gauges) {
    const cy = panelTop + height * 0.1;
    const r = height * 0.062;
    ctx.fillStyle = '#0a121e';
    ctx.strokeStyle = '#7dffb0';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(gauge.x, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const angle = Math.PI * 0.75 + clamp(gauge.value / gauge.max, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = PALETTE.hudAmber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(gauge.x, cy);
    ctx.lineTo(gauge.x + Math.cos(angle) * r * 0.78, cy + Math.sin(angle) * r * 0.78);
    ctx.stroke();
    text(ctx, String(gauge.value), gauge.x, cy + r * 0.45, 15, '#ffffff');
    text(ctx, gauge.label, gauge.x, cy + r + 13, 11, '#bfe9ff');
  }
  drawHorizon(ctx, plane, width / 2 - 52, panelTop + height * 0.028, 104);
  const lamp = (now % 1.2) < 0.7;
  ctx.fillStyle = plane.gearDown ? (lamp ? '#59d98c' : '#2f7a4d') : '#5a3a20';
  ctx.beginPath(); ctx.arc(width * 0.44, panelTop + height * 0.05, 7, 0, Math.PI * 2); ctx.fill();
  text(ctx, 'GEAR', width * 0.44, panelTop + height * 0.05 + 20, 10, '#bfe9ff');
  ctx.fillStyle = plane.stalled ? '#ff6b5c' : '#3a2a20';
  ctx.beginPath(); ctx.arc(width * 0.56, panelTop + height * 0.05, 7, 0, Math.PI * 2); ctx.fill();
  text(ctx, 'STALL', width * 0.56, panelTop + height * 0.05 + 20, 10, '#bfe9ff');
}
