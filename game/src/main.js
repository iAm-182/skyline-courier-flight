// Skyline Courier: Archipelago Run — game shell. Owns the screens (title,
// briefing, flight, pause, debrief), the fixed-step simulation loop, mission
// wiring and the screenshot mode. The aeroplane, missions, renderer and
// instruments each live in their own module.

import { createAircraft, resetOnApproach, resetOnRunway, stepFlight, OUTCOME } from './flight-model.js';
import { MISSIONS, createMissionState, stepMission, starsFor } from './missions.js';
import { createInput, CONTROL_HELP } from './input.js';
import { drawWorld, burstAt, dustAt } from './renderer.js';
import { drawHud, drawCockpitGauges } from './hud.js';
import { stageShot } from './shots.js';
import { startAudio, updateEngine, stopEngine, chimeGoal, chimeLoaded, thudTouchdown, fanfareFinish } from './audio.js';
import { RING_COURSE, RUNWAYS } from './terrain.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const input = createInput(canvas);

const SCREEN = { TITLE: 'title', BRIEFING: 'briefing', FLYING: 'flying', PAUSED: 'paused', DEBRIEF: 'debrief' };

const plane = createAircraft();
let missionState = createMissionState('rings');
let selectedMission = 'rings';
let screen = SCREEN.TITLE;
let cameraMode = 'chase';
let banner = null;
let simTime = 0;
let lastFrame = performance.now();
let titlePlaneAngle = 0;
const buttons = [];

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

function announce(message) {
  statusEl.textContent = message;
}

function showBanner(text, seconds = 3.4) {
  banner = { text, until: simTime + seconds };
}

function bestScores() {
  try {
    return JSON.parse(window.localStorage.getItem('skyline-courier-best') ?? '{}');
  } catch {
    return {};
  }
}

function saveBest(missionId, score) {
  try {
    const best = bestScores();
    if (!best[missionId] || score > best[missionId]) {
      best[missionId] = score;
      window.localStorage.setItem('skyline-courier-best', JSON.stringify(best));
    }
  } catch {
    // Storage is a nicety, never a requirement to fly.
  }
}

function startSortie(missionId) {
  selectedMission = missionId;
  missionState = createMissionState(missionId);
  if (MISSIONS[missionId].start === 'approach') resetOnApproach(plane);
  else resetOnRunway(plane);
  cameraMode = 'chase';
  screen = SCREEN.FLYING;
  startAudio();
  showBanner(`${MISSIONS[missionId].title} — ${MISSIONS[missionId].blurb}`, 4.2);
  announce(`${MISSIONS[missionId].title} started. ${MISSIONS[missionId].briefing}`);
}

function finishSortie() {
  screen = SCREEN.DEBRIEF;
  stopEngine();
  saveBest(missionState.id, missionState.score);
  if (plane.outcome === OUTCOME.LANDED) fanfareFinish();
  announce(`Sortie over. Score ${missionState.score}. ${plane.outcomeDetail}`);
}

function handleFlightActions() {
  if (input.wasPressed('KeyG')) {
    plane.gearDown = !plane.gearDown;
    showBanner(plane.gearDown ? 'Gear down' : 'Gear up', 1.6);
  }
  if (input.wasPressed('KeyC')) {
    cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
    showBanner(cameraMode === 'cockpit' ? 'Cockpit camera' : 'Chase camera', 1.6);
  }
  if (input.wasPressed('KeyP') || input.wasPressed('Escape')) {
    screen = screen === SCREEN.FLYING ? SCREEN.PAUSED : SCREEN.FLYING;
    if (screen === SCREEN.PAUSED) stopEngine();
  }
  if (input.wasPressed('KeyR')) startSortie(selectedMission);
}

function stepSimulation(dt) {
  simTime += dt;
  if (screen !== SCREEN.FLYING) return;
  handleFlightActions();
  const controls = input.readControls();
  const wasAirborne = !plane.onGround;
  const previousOutcome = plane.outcome;
  stepFlight(plane, controls, dt);
  if (wasAirborne && plane.onGround) {
    thudTouchdown(plane.damage > 20);
    dustAt(plane.x, plane.y, plane.z, 22);
    if (plane.touchdown) showBanner(`Touchdown: ${plane.touchdown.grade} (+${plane.touchdown.points})`, 3);
  }
  const events = stepMission(missionState, plane, { dropCargo: input.wasPressed('Space') });
  for (const eventText of events) {
    showBanner(eventText, 3.2);
    announce(eventText);
    if (eventText.includes('loaded')) chimeLoaded();
    else chimeGoal();
    if (missionState.id === 'rings' && missionState.ringIndex > 0) {
      const ring = RING_COURSE[missionState.ringIndex - 1];
      burstAt(ring.x, ring.y, ring.z, '#ffd94d', 30);
    }
  }
  updateEngine(plane.throttle, plane.speed, plane.stalled);
  if (previousOutcome === OUTCOME.FLYING && plane.outcome !== OUTCOME.FLYING) {
    finishSortie();
  }
  input.clearPressed();
}

// ---- Title, briefing and debrief screens ----

function roundedPanel(x, y, w, h, fill = 'rgba(8,20,34,0.82)') {
  ctx.fillStyle = fill;
  ctx.strokeStyle = 'rgba(125,255,176,0.4)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();
}

function drawText(value, x, y, size, colour = '#ffffff', align = 'center', weight = 'bold') {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function wrapText(value, x, y, maxWidth, size, colour, lineHeight) {
  ctx.font = `${size}px "Segoe UI", system-ui, sans-serif`;
  const words = value.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      drawText(line, x, yy, size, colour, 'left', 'normal');
      line = word;
      yy += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) drawText(line, x, yy, size, colour, 'left', 'normal');
  return yy;
}

function addButton(id, x, y, w, h, label, sublabel, active) {
  buttons.push({ id, x, y, w, h });
  roundedPanel(x, y, w, h, active ? 'rgba(24,74,52,0.92)' : 'rgba(8,20,34,0.82)');
  drawText(label, x + w / 2, y + h * 0.36, 21, active ? '#7dffb0' : '#ffffff');
  if (sublabel) drawText(sublabel, x + w / 2, y + h * 0.68, 13, '#bfe9ff', 'center', 'normal');
}

function drawTitleBackdrop() {
  // The title screen flies a slow orbit over Home Isle behind the menu, so
  // the first thing a pilot sees is the country they are about to cross.
  titlePlaneAngle += 0.0006;
  const orbit = {
    ...plane,
    x: RUNWAYS[0].x + Math.cos(titlePlaneAngle) * 700,
    y: 260,
    z: RUNWAYS[0].z + Math.sin(titlePlaneAngle) * 700,
    yaw: -titlePlaneAngle + Math.PI / 2,
    pitch: 0.02,
    roll: 0.22,
    speed: 55,
    throttle: 0.6,
    gearDown: false,
    flightTime: simTime,
    propPhase: simTime * 20,
  };
  drawWorld(ctx, orbit, missionState, 'chase', simTime, 0.016);
}

function drawTitle() {
  buttons.length = 0;
  drawTitleBackdrop();
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = 'rgba(4,12,22,0.34)';
  ctx.fillRect(0, 0, w, h);
  drawText('SKYLINE COURIER', w / 2, h * 0.12, Math.min(64, w * 0.062), '#ffffff');
  drawText('Archipelago Run — rings, cargo and island strips', w / 2, h * 0.12 + 44, 19, '#ffd94d', 'center', 'normal');
  const best = bestScores();
  const cardW = Math.min(300, w * 0.21);
  const cardH = 118;
  const totalW = cardW * 4 + 54;
  let x = w / 2 - totalW / 2;
  const y = h * 0.3;
  for (const id of ['rings', 'cargo', 'landing', 'tour']) {
    const mission = MISSIONS[id];
    const bestText = best[id] ? `Best ${best[id]}` : 'Not flown yet';
    addButton(`mission:${id}`, x, y, cardW, cardH, mission.title, `${bestText} · key ${['rings', 'cargo', 'landing', 'tour'].indexOf(id) + 1}`, selectedMission === id);
    wrapText(mission.blurb, x + 14, y + cardH + 18, cardW - 28, 13, '#dff2ff', 17);
    x += cardW + 18;
  }
  const helpY = y + cardH + 92;
  roundedPanel(w / 2 - 330, helpY, 660, 178);
  drawText('HOW TO FLY', w / 2, helpY + 22, 15, '#7dffb0');
  CONTROL_HELP.slice(0, 6).forEach(([key, what], i) => {
    const colX = w / 2 - 310 + (i % 2) * 320;
    const rowY = helpY + 52 + Math.floor(i / 2) * 30;
    drawText(key, colX, rowY, 13, '#ffd94d', 'left');
    drawText(what, colX, rowY + 15, 11.5, '#dff2ff', 'left', 'normal');
  });
  addButton('fly', w / 2 - 140, helpY + 192, 280, 54, `FLY — ${MISSIONS[selectedMission].title}`, 'or press Enter', true);
}

function drawBriefing() {
  buttons.length = 0;
  drawTitleBackdrop();
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = 'rgba(4,12,22,0.45)';
  ctx.fillRect(0, 0, w, h);
  const mission = MISSIONS[selectedMission];
  const boxW = Math.min(720, w * 0.8);
  roundedPanel(w / 2 - boxW / 2, h * 0.22, boxW, 300);
  drawText(mission.title.toUpperCase(), w / 2, h * 0.22 + 42, 34, '#ffffff');
  wrapText(mission.briefing, w / 2 - boxW / 2 + 34, h * 0.22 + 92, boxW - 68, 17, '#dff2ff', 25);
  drawText(`Par time ${Math.floor(mission.parSeconds / 60)}:${String(mission.parSeconds % 60).padStart(2, '0')} · fuel and damage matter`, w / 2, h * 0.22 + 196, 15, '#ffd94d', 'center', 'normal');
  addButton('start', w / 2 - 130, h * 0.22 + 222, 260, 52, 'TAKE OFF', 'Enter', true);
  addButton('back', w / 2 - 80, h * 0.22 + 286, 160, 38, 'Back', 'Esc', false);
}

function drawDebrief() {
  buttons.length = 0;
  const cam = drawWorld(ctx, plane, missionState, cameraMode, simTime, 0.016);
  void cam;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = 'rgba(4,12,22,0.52)';
  ctx.fillRect(0, 0, w, h);
  const stars = starsFor(missionState, plane);
  const boxW = Math.min(640, w * 0.78);
  const boxH = 380;
  const boxX = w / 2 - boxW / 2;
  const boxY = h / 2 - boxH / 2;
  roundedPanel(boxX, boxY, boxW, boxH, 'rgba(8,20,34,0.92)');
  drawText(`${MISSIONS[missionState.id].title} — Debrief`, w / 2, boxY + 36, 27, '#ffffff');
  drawText('★'.repeat(stars) + '☆'.repeat(3 - stars), w / 2, boxY + 72, 30, '#ffd94d');
  wrapText(plane.outcomeDetail || 'Sortie complete.', boxX + 34, boxY + 104, boxW - 68, 15, '#dff2ff', 21);
  let y = boxY + 142;
  for (const [label, points] of missionState.breakdown) {
    drawText(label, boxX + 40, y, 15, '#dff2ff', 'left', 'normal');
    drawText(`${points > 0 ? '+' : ''}${points}`, boxX + boxW - 40, y, 15, points >= 0 ? '#7dffb0' : '#ff6b5c', 'right');
    y += 24;
  }
  drawText(`SCORE ${missionState.score}`, w / 2, y + 12, 30, '#ffd94d');
  const mins = Math.floor(plane.flightTime / 60);
  const secs = Math.floor(plane.flightTime % 60);
  drawText(`Airborne ${mins}:${String(secs).padStart(2, '0')} · ${(plane.distanceFlown / 1000).toFixed(1)} km · top ${Math.round(plane.maxAltitude * 3.28)} ft`, w / 2, y + 44, 14, '#bfe9ff', 'center', 'normal');
  addButton('again', w / 2 - 250, boxY + boxH - 66, 220, 48, 'FLY AGAIN', 'R', true);
  addButton('menu', w / 2 + 30, boxY + boxH - 66, 220, 48, 'MISSION SELECT', 'Esc', false);
}

function drawPaused() {
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = 'rgba(4,12,22,0.55)';
  ctx.fillRect(0, 0, w, h);
  drawText('PAUSED', w / 2, h * 0.36, 42, '#ffffff');
  drawText('P resumes · R restarts · Esc for mission select', w / 2, h * 0.36 + 44, 17, '#bfe9ff', 'center', 'normal');
  CONTROL_HELP.forEach(([key, what], i) => {
    drawText(key, w / 2 - 190, h * 0.48 + i * 24, 14, '#ffd94d', 'left');
    drawText(what, w / 2 - 40, h * 0.48 + i * 24, 14, '#dff2ff', 'left', 'normal');
  });
}

function handleMenuKeys() {
  if (screen === SCREEN.TITLE) {
    const ids = ['rings', 'cargo', 'landing', 'tour'];
    ids.forEach((id, i) => {
      if (input.wasPressed(`Digit${i + 1}`)) selectedMission = id;
    });
    if (input.wasPressed('Enter')) screen = SCREEN.BRIEFING;
  } else if (screen === SCREEN.BRIEFING) {
    if (input.wasPressed('Enter')) startSortie(selectedMission);
    if (input.wasPressed('Escape')) screen = SCREEN.TITLE;
  } else if (screen === SCREEN.PAUSED) {
    if (input.wasPressed('KeyP') || input.wasPressed('Escape')) screen = SCREEN.FLYING;
    if (input.wasPressed('KeyR')) startSortie(selectedMission);
  } else if (screen === SCREEN.DEBRIEF) {
    if (input.wasPressed('KeyR') || input.wasPressed('Enter')) startSortie(selectedMission);
    if (input.wasPressed('Escape')) screen = SCREEN.TITLE;
  }
  if (screen !== SCREEN.FLYING) input.clearPressed();
}

canvas.addEventListener('pointerdown', (event) => {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const mx = (event.clientX - rect.left) * scaleX;
  const my = (event.clientY - rect.top) * scaleY;
  for (const button of buttons) {
    if (mx >= button.x && mx <= button.x + button.w && my >= button.y && my <= button.y + button.h) {
      if (button.id.startsWith('mission:')) {
        selectedMission = button.id.split(':')[1];
        screen = SCREEN.BRIEFING;
      } else if (button.id === 'fly') screen = SCREEN.BRIEFING;
      else if (button.id === 'start') startSortie(selectedMission);
      else if (button.id === 'back' || button.id === 'menu') screen = SCREEN.TITLE;
      else if (button.id === 'again') startSortie(selectedMission);
      return;
    }
  }
});

function frame(nowMs) {
  const dt = Math.min((nowMs - lastFrame) / 1000, 0.05);
  lastFrame = nowMs;
  handleMenuKeys();
  const steps = Math.max(1, Math.round(dt / (1 / 60)));
  for (let i = 0; i < steps; i += 1) stepSimulation(dt / steps);

  if (screen === SCREEN.TITLE) drawTitle();
  else if (screen === SCREEN.BRIEFING) drawBriefing();
  else if (screen === SCREEN.DEBRIEF) drawDebrief();
  else {
    const cam = drawWorld(ctx, plane, missionState, cameraMode, simTime, dt);
    drawHud(ctx, plane, missionState, cam, banner, simTime, cameraMode);
    if (cameraMode === 'cockpit') drawCockpitGauges(ctx, plane, simTime);
    if (screen === SCREEN.PAUSED) drawPaused();
  }
  requestAnimationFrame(frame);
}

// Screenshot mode: stage one deterministic frame of the real game, draw it,
// and flag readiness for the capture tool. Normal play never takes this path.
const params = new URLSearchParams(window.location.search);
if (params.has('shot')) {
  const staged = stageShot(params.get('shot') ?? 'cover', plane, missionState);
  cameraMode = staged.camera;
  screen = SCREEN.FLYING;
  simTime = 12.5;
  showBanner(staged.banner, 60);
  for (let i = 0; i < 90; i += 1) {
    stepFlight(plane, { pitch: 0, roll: 0, rudder: 0, throttleDelta: 0, brake: false }, 1 / 60);
  }
  const cam = drawWorld(ctx, plane, missionState, cameraMode, simTime, 1 / 60);
  drawHud(ctx, plane, missionState, cam, banner, simTime, cameraMode);
  if (cameraMode === 'cockpit') drawCockpitGauges(ctx, plane, simTime);
  window.__shotReady = true;
  announce('Screenshot frame ready.');
} else {
  requestAnimationFrame(frame);
}
