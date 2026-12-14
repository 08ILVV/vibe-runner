/**
 * config.ts — global tuning for Vibe Runner (endless runner).
 */

export const LANES = [-2.2, 0, 2.2] as const;

/** Mouse/touch look sensitivity (unused by the runner itself, kept for the Input base class). */
export const INPUT_CONFIG = {
  MOUSE_SENS_X: 0.0026,
  MOUSE_SENS_Y: 0.0022,
  INVERT_X: false,
  INVERT_Y: false,
} as const;

export const RUN = {
  SPEED_START: 8,
  SPEED_MAX: 24,
  SPEED_RAMP: 0.22, // units/s gained per second of play
  LANE_LERP: 14, // lane-change responsiveness (higher = snappier)
  GRAVITY: 30,
  JUMP_VELOCITY: 9.8, // apex ≈ 1.6 units — clears low barriers (0.85)
  CHUNK_MIN: 15, // distance between obstacle chunks
  CHUNK_MAX: 21,
  SPAWN_AHEAD: 110, // how far ahead (in units) chunks are generated
  CULL_BEHIND: 12, // obstacles behind the player by this much are recycled
  PLAYER_HALF_W: 0.34,
  PLAYER_HEIGHT: 1.72,
} as const;

export const SCORE = {
  MACBOOK: 150,
  BEST_KEY: "vibeRunner.best",
  MACS_KEY: "vibeRunner.totalMacs",
} as const;

export const QUALITY = {
  SNOW_HIGH: 1400,
  SNOW_LOW: 500,
  DEGRADE_FPS: 45,
} as const;

/** Stylized vibrant New Year palette (Fortnite-ish: saturated, high-key). */
export const COLORS = {
  sky: 0x1c2a63,
  fog: 0x2c3f7d,
  snowGround: 0xf2f7ff,
  track: 0x23315e,
  laneLine: 0x4df0ff,
  hoodie: 0x3554c4,
  beanie: 0xff4d5e,
  scarf: 0xffa53d,
  skin: 0xf2cfae,
  gold: 0xffd93b,
  cyan: 0x7ee787,
  red: 0xff5b7f,
} as const;
