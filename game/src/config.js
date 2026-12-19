// Shared constants for Skyline Courier: world size, aircraft limits and the
// colours every renderer pass agrees on. Distances are metres, speeds are
// metres per second inside the model and knots on the instruments.

export const WORLD = {
  size: 5200,          // the archipelago spans this many metres square
  waterLevel: 0,
  ceiling: 900,        // soft service ceiling in metres
  gridCells: 64,       // terrain mesh resolution per side
};

export const PLANE = {
  stallSpeed: 24,      // m/s, about 47 knots
  cruiseSpeed: 58,
  maxSpeed: 96,
  maxThrottleRate: 0.55,
  pitchRate: 0.85,     // rad/s at full deflection
  rollRate: 1.9,
  yawRate: 0.55,
  fuelCapacity: 100,
  fuelBurnCruise: 0.42, // units per second at cruise throttle
};

export const CAMERA = {
  chaseDistance: 34,
  chaseHeight: 9,
  fieldOfView: 1.15,   // radians, vertical
  nearPlane: 1.2,
};

export const PALETTE = {
  skyTop: '#2e6fb7',
  skyHorizon: '#cfe8f7',
  sunCore: '#fff3c4',
  waterDeep: '#14507e',
  waterShallow: '#2b7fb8',
  sand: '#e8d29a',
  grass: '#5da24e',
  grassDry: '#8fb45a',
  rock: '#8a7f72',
  peak: '#eef3f6',
  runway: '#3a3f46',
  runwayLine: '#f4f6f8',
  ringNext: '#ffd94d',
  ringDone: '#59d98c',
  ringLater: '#9fd8ff',
  hudGreen: '#7dffb0',
  hudAmber: '#ffcf5c',
  hudRed: '#ff6b5c',
  panelDark: '#16202c',
  panelEdge: '#3d5a73',
};

export const MISSION_IDS = ['rings', 'cargo', 'landing', 'tour'];

export const SCORE = {
  ringPoints: 400,
  checkpointPoints: 350,
  cargoMaxPoints: 1200,
  landingMaxPoints: 1500,
  timeBonusPerSecond: 6,
  smoothBonus: 250,
};

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function wrapAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function headingDegrees(yaw) {
  let deg = (yaw * 180) / Math.PI;
  deg = ((deg % 360) + 360) % 360;
  return Math.round(deg);
}

export function knots(metresPerSecond) {
  return Math.round(metresPerSecond * 1.94384);
}

export function feet(metres) {
  return Math.round(metres * 3.28084);
}
