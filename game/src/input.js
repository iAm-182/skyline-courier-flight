// Keyboard and mouse controls. The mouse steers by holding the button and
// moving, the wheel works the throttle, and every key the briefing promises
// is read here and nowhere else.

import { clamp } from './config.js';

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    mousePitch: 0,
    mouseRoll: 0,
    wheelThrottle: 0,
    pressedOnce: new Set(),
  };
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    keys.add(event.code);
    state.pressedOnce.add(event.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    state.mouseRoll = clamp(state.mouseRoll + (event.clientX - lastX) * 0.004, -1, 1);
    state.mousePitch = clamp(state.mousePitch - (event.clientY - lastY) * 0.004, -1, 1);
    lastX = event.clientX;
    lastY = event.clientY;
  });
  const release = () => { dragging = false; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    state.wheelThrottle += event.deltaY < 0 ? 0.08 : -0.08;
  }, { passive: false });

  function axis(negative, positive) {
    let value = 0;
    if (keys.has(negative)) value -= 1;
    if (keys.has(positive)) value += 1;
    return value;
  }

  return {
    readControls() {
      const pitchKeys = axis('ArrowDown', 'ArrowUp') + axis('KeyS', 'KeyW');
      const rollKeys = axis('ArrowLeft', 'ArrowRight') + axis('KeyA', 'KeyD');
      const throttleKeys = axis('ControlLeft', 'ShiftLeft') + axis('ControlRight', 'ShiftRight');
      const controls = {
        pitch: clamp(pitchKeys + state.mousePitch, -1, 1),
        roll: clamp(rollKeys + state.mouseRoll, -1, 1),
        rudder: axis('KeyQ', 'KeyE'),
        throttleDelta: clamp(throttleKeys + state.wheelThrottle * 4, -1.4, 1.4),
        brake: keys.has('KeyB') || keys.has('Space'),
      };
      state.wheelThrottle = 0;
      state.mousePitch *= 0.86;
      state.mouseRoll *= 0.86;
      return controls;
    },
    wasPressed(code) {
      return state.pressedOnce.has(code);
    },
    clearPressed() {
      state.pressedOnce.clear();
    },
    isDown(code) {
      return keys.has(code);
    },
  };
}

export const CONTROL_HELP = [
  ['W / S or ↑ / ↓', 'Pitch down / up (mouse drag also steers)'],
  ['A / D or ← / →', 'Bank left / right'],
  ['Q / E', 'Rudder'],
  ['Shift / Ctrl or wheel', 'Throttle up / down'],
  ['G', 'Landing gear'],
  ['C', 'Chase / cockpit camera'],
  ['Space', 'Drop cargo (Cargo Courier)'],
  ['B', 'Wheel brake on the ground'],
  ['P', 'Pause'],
  ['R', 'Restart the sortie'],
  ['Esc', 'Back to mission select'],
];
