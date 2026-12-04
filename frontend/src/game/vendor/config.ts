// One place for assets and runner tuning.
export const ASSET_BASE_URL = '/game/sprites/';

export const SPRITES = {
  pingu: 'pinguuuuuuu-Photoroom.png',
  cactus: 'cactus.svg',
  scorpion: 'scorpion.svg',
  tumbleweed: 'tumbleweed.svg',
  sun: 'sun.svg',
  iceCube: 'ice-cube.svg',
  oasis: 'oasis.svg',
  sandTile: 'sand-tile.svg',
  cooling: 'shade-icon.svg'
};

export const RUNNER = {
  startSpeed: 260,
  maxSpeed: 620,
  speedPerScore: 0.15,
  speedAcceleration: 5,
  scoreScale: 0.1,
  scorpionUnlockScore: 300,
  scorpionScore: 50,
  stompBounceSpeed: 420,
  jumpSpeed: 660,
  gravity: 1700,
  jumpBufferMs: 100,
  groundHeight: 84,
  pinguX: 96,
  variableJumpGravity: 1800,
  fastFallGravity: 2100,
  hitboxes: {
    pinguShrink: 0.1,
    pinguDuckHeightScale: 0.55,
    obstacleInset: 0.12,
    flyingInset: 0.15
  }
};

export const PLATFORMER = {
  moveSpeed: 340,
  jumpSpeed: 520,
  springBounceSpeed: 650,
  gravity: 1450,
  variableJumpGravity: 1900,
  fastFallGravity: 1500,
  terminalVelocity: 420,
  jumpBufferMs: 110,
  cameraFollowRatio: 0.56,
  crusherHeadStart: 300,
  lineStartSpeed: 105,
  lineAcceleration: 2,
  lineMaxSpeed: 150,
  lineGlowBase: 8,
  lineGlowMax: 28,
  routeVerticalGapRatio: 0.85,
  platformMinWidth: 180,
  platformMaxWidth: 280,
  platformShiftMax: 36,
  missesBeforeGameOver: 3,
  playerWidth: 38,
  playerHeight: 52,
  hitboxInset: 0.1,
  duckHeightScale: 0.55
};

export const HEAT = {
  sunRisePerSecond: 100 / 28,
  speedRiseScale: 0.18,
  iceReduction: 20,
  iceScore: 10,
  meltThreshold: 100
};

export const OASIS = {
  intervalMinSeconds: 20,
  intervalMaxSeconds: 25,
  durationMinSeconds: 3,
  durationMaxSeconds: 4,
  warningSeconds: 2,
  coolingMultiplier: 2.5,
  calmPeriodSeconds: 3
};

export const MAGMA = {
  platformFraction: 0.15,
  heatMultiplier: 3,
  landingHeat: 10,
  warningDurationSeconds: 1.2,
  emberCount: 5
};

export const OBSTACLES = {
  platformCoverage: 0.4,
  platformSafeEdgeFraction: 0.2,
  minGapMultiplier: 1.3,
  telegraphSeconds: 0.8,
  movingPlatformFractionLevel1: 0.2,
  movingPlatformFractionLevel2: 0.4,
  movingPlatformHorizontalAmplitude: 22,
  movingPlatformVerticalAmplitude: 8,
  movingWallFraction: 0.18,
  flyingFraction: 0.03,
  tumbleweedFraction: 0.03,
  movingPlatformFrequency: 0.55,
  movingWallSpeed: 64,
  movingWallFrequency: 0.9,
  flyingAmplitude: 18,
  flyingFrequency: 1.2,
  tumbleweedSpeedMultiplier: 1.5,
  tumbleweedLifetimeSeconds: 0.6
};

export const WATER_GLOBULES = {
  spawnRate: 0.09,
  scoreValue: 25,
  heatReduction: 2.5,
  groupSizeMin: 2,
  groupSizeMax: 3,
  pickupWidth: 12,
  pickupHeight: 16,
  pickupSpacing: 26,
  minimumGroupSeparation: 130,
  arcHeight: 42,
  groundGroupCount: 2
};

export const LEVEL_THRESHOLDS = {
  level2FooterCount: 1
};

export const LEVEL_TWO = {
  transitionDurationMs: 2000,
  skyTop: '#a63b37',
  skyMiddle: '#e5653f',
  skyBottom: '#7d2939'
};
