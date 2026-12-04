import { DomScanner, type RectType, type ScannedRect } from './dom-scanner';
import { overlaps, sweptAabb, type Rect } from './physics';
import {
  ASSET_BASE_URL,
  MAGMA,
  OBSTACLES,
  OASIS,
  PLATFORMER,
  SPRITES,
  WATER_GLOBULES
} from './config';

export type Envelope = { minX: number; maxX: number; minY: number; maxY: number };
type Random = () => number;

// Platforms start as scanned page rects; the spawner then gives them a route role and motion.
export type Platform = Rect & {
  type: RectType;
  tag: string;
  element?: Element | null;
  isCheckpoint: boolean;
  checkpointIndex: number;
  tierIndex: number;
  baseWidth: number;
  baseX: number;
  baseY: number;
  layoutFraction: number;
  moving: boolean;
  motionType: string | null;
  motionAmplitudeX: number;
  motionAmplitudeY: number;
  baseMotionAmplitudeX: number;
  motionFrequency: number;
  motionPhase: number;
  deltaX: number;
  deltaY: number;
  reachable: boolean;
  landed: boolean;
  missCounted: boolean;
  alpha: number;
  telegraphY: number;
  isMagma: boolean;
  warningStartedAt: number;
  previousX: number;
  previousY: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

export type Hazard = Rect & {
  type: RectType | string;
  tag: string;
  element?: Element | null;
  motion: string | null;
  moving: boolean;
  supportPlatform: Platform;
  landingPlatform: Platform;
  localX: number;
  localCenterX: number;
  wallAmplitude: number;
  baseLocalCenterX: number;
  baseWallAmplitude: number;
  baseHazardWidth: number;
  motionFrequency: number;
  motionPhase: number;
  motionAmplitude: number;
  alpha: number;
  telegraphY: number;
  triggerY: number;
  baseY: number;
  side: string;
  laneFraction: number;
  active: boolean;
  expired: boolean;
  envelope: Envelope;
};

export type Oasis = Rect & { endY: number; calmEndY: number; startTime: number; duration: number };

export type Pickup = Rect & {
  collected: boolean;
  supportPlatform: Platform | null;
  localX: number;
  localY: number;
  layoutFraction: number;
};

export type PickupEffect = { x: number; y: number; age: number; duration: number; particles: { vx: number; vy: number; radius: number }[] };

let oasisArt: HTMLImageElement | undefined;
let tumbleweedArt: HTMLImageElement | undefined;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const lineDistanceAt = (seconds: number) => {
  const acceleration = PLATFORMER.lineAcceleration;
  const timeToCap = (PLATFORMER.lineMaxSpeed - PLATFORMER.lineStartSpeed) / acceleration;
  if (seconds <= timeToCap) {
    return PLATFORMER.lineStartSpeed * seconds + acceleration * seconds * seconds / 2;
  }
  const distanceToCap = PLATFORMER.lineStartSpeed * timeToCap +
    acceleration * timeToCap * timeToCap / 2;
  return distanceToCap + PLATFORMER.lineMaxSpeed * (seconds - timeToCap);
};

const lineSpeedAt = (seconds: number) => Math.min(
  PLATFORMER.lineMaxSpeed,
  PLATFORMER.lineStartSpeed + PLATFORMER.lineAcceleration * seconds
);

const envelopeDistance = (first: Envelope, second: Envelope) => {
  const dx = Math.max(0, first.minX - second.maxX, second.minX - first.maxX);
  const dy = Math.max(0, first.minY - second.maxY, second.minY - first.maxY);
  return Math.hypot(dx, dy);
};

export class Spawner {
  root: HTMLElement;
  scanner: DomScanner;
  platforms: Platform[];
  hazards: Hazard[];
  checkpoints: Platform[];
  checkpointTiers: Platform[][];
  oases: Oasis[];
  pickups: Pickup[];
  pickupEffects: PickupEffect[];
  footerY: number | null;
  startPlatform: Platform | null;
  levelSpacer: HTMLDivElement | null;
  layoutReady: boolean;
  viewportWidth: number;
  layoutWidth: number;
  level: number;
  runSeed: number;
  obstacleGap: number;
  declare maxVerticalGap: number;
  elapsed: number;
  playerY: number;
  lineSpeed: number;

  constructor(root: HTMLElement) {
    this.root = root;
    this.scanner = new DomScanner();
    this.platforms = [];
    this.hazards = [];
    this.checkpoints = [];
    this.checkpointTiers = [];
    this.oases = [];
    this.pickups = [];
    this.pickupEffects = [];
    this.footerY = null;
    this.startPlatform = null;
    this.levelSpacer = null;
    this.layoutReady = false;
    this.viewportWidth = 0;
    this.layoutWidth = 0;
    this.level = 1;
    this.runSeed = 1;
    this.obstacleGap = 0;
    this.elapsed = 0;
    this.playerY = -Infinity;
    this.lineSpeed = PLATFORMER.lineStartSpeed;
  }

  rescan(width: number) {
    this.scanner.scan(width);
    this.platforms = this.scanner.platforms as Platform[];
    this.hazards = this.scanner.hazards as Hazard[];
    this.footerY = this.scanner.footerY;
    this.startPlatform = this.scanner.startPlatform as Platform | null;
    if (!this.platforms.length) {
      this.startPlatform = {
        x: Math.max(0, width / 2 - 120),
        y: 180,
        width: Math.min(240, width),
        height: 16,
        type: 'platform',
        tag: 'div'
      } as Platform;
      this.platforms.push(this.startPlatform);
    }
    if (this.footerY === null) {
      this.footerY = Math.max(900, document.documentElement.scrollHeight - 80);
      this.platforms.push({
        x: 0,
        y: this.footerY,
        width,
        height: 22,
        type: 'goal',
        tag: 'footer',
        element: null
      } as Platform);
    }
    this.viewportWidth = width;
  }

  prepareRun(width: number, seed: number, level = 1) {
    this.removeLevelSpacer();
    this.rescan(width);

    const sourcePlatforms = this.platforms.slice();
    const sourceHazards = this.hazards.slice();
    const startTemplate = this.startPlatform!;
    const footerTemplate = sourcePlatforms.find((platform) => platform.type === 'goal')!;
    const originalFooterY = this.footerY!;
    const runLength = Math.max(
      PLATFORMER.playerHeight * 8,
      originalFooterY - startTemplate.y + PLATFORMER.playerHeight
    );

    this.levelSpacer = document.createElement('div');
    this.levelSpacer.dataset.pinguLevelSpacer = '';
    this.levelSpacer.setAttribute('aria-hidden', 'true');
    this.levelSpacer.style.cssText =
      `height:${runLength}px;width:100%;visibility:hidden;pointer-events:none`;
    if (footerTemplate.element && footerTemplate.element.parentNode) {
      footerTemplate.element.parentNode.insertBefore(this.levelSpacer, footerTemplate.element);
    } else {
      document.body.appendChild(this.levelSpacer);
    }

    this.scanner.scan(width);
    const shiftedFooter = this.scanner.platforms.find((platform) => platform.type === 'goal');
    this.footerY = shiftedFooter ? shiftedFooter.y : originalFooterY + runLength;
    const start = {
      ...startTemplate,
      width: Math.min(startTemplate.width, width),
      x: clamp(startTemplate.x, 0, width - Math.min(startTemplate.width, width)),
      baseX: clamp(startTemplate.x, 0, width - Math.min(startTemplate.width, width)),
      baseWidth: Math.min(startTemplate.width, width),
      baseY: startTemplate.y,
      layoutFraction: clamp(startTemplate.x, 0, width - Math.min(startTemplate.width, width)) /
        Math.max(1, width - Math.min(startTemplate.width, width)),
      type: 'platform'
    } as Platform;
    const footer = {
      ...(shiftedFooter || footerTemplate),
      x: 0,
      y: this.footerY,
      width,
      type: 'goal',
      tag: 'footer',
      height: 22
    } as Platform;

    const templates = sourcePlatforms.filter((platform) =>
      platform !== startTemplate && platform.type !== 'goal'
    );
    if (!templates.length) templates.push(start);
    const random = this.createRandom(seed);
    const distance = this.footerY - start.y;
    const jumpHeight = PLATFORMER.jumpSpeed ** 2 / (2 * PLATFORMER.gravity);
    const maxVerticalGap = jumpHeight * PLATFORMER.routeVerticalGapRatio;
    const routeVerticalGap = maxVerticalGap -
      OBSTACLES.movingPlatformVerticalAmplitude * 2;
    const checkpointCount = Math.max(1, Math.ceil(distance / routeVerticalGap) - 1);
    const averageGap = distance / (checkpointCount + 1);
    const horizontalReach = this.getHorizontalReach(maxVerticalGap);
    const routeReach = Math.max(
      0,
      horizontalReach - OBSTACLES.movingPlatformHorizontalAmplitude * 2
    );
    const tiers: Platform[][] = [];
    let previous = start;
    let previousWidth = start.width;

    for (let tierIndex = 0; tierIndex < checkpointCount; tierIndex += 1) {
      const y = start.y + averageGap * (tierIndex + 1);
      const platformWidth = this.randomPlatformWidth(width, previousWidth, random);
      const centerLimit = (previous.width + platformWidth) / 2 + routeReach;
      const previousCenter = previous.x + previous.width / 2;
      const minCenter = Math.max(platformWidth / 2, previousCenter - centerLimit);
      const maxCenter = Math.min(width - platformWidth / 2, previousCenter + centerLimit);
      const center = minCenter + random() * Math.max(0, maxCenter - minCenter);
      const template = templates[Math.floor(random() * templates.length)];
      const platform = {
        x: center - platformWidth / 2,
        y,
        width: platformWidth,
        height: 16,
        type: template.type === 'spring' ? 'platform' : template.type,
        tag: template.tag,
        isCheckpoint: true,
        checkpointIndex: tierIndex,
        tierIndex,
        baseWidth: platformWidth,
        baseX: center - platformWidth / 2,
        baseY: y,
        layoutFraction: (center - platformWidth / 2) /
          Math.max(1, width - platformWidth),
        moving: false,
        motionType: null,
        motionAmplitudeX: 0,
        motionAmplitudeY: 0,
        motionFrequency: OBSTACLES.movingPlatformFrequency,
        motionPhase: random() * Math.PI * 2,
        deltaX: 0,
        deltaY: 0,
        reachable: false,
        landed: false,
        missCounted: false,
        alpha: 1,
        telegraphY: y - OBSTACLES.telegraphSeconds * PLATFORMER.lineStartSpeed
      } as Platform;
      tiers.push([platform]);
      previous = platform;
      previousWidth = platformWidth;
    }

    const route = tiers.flat();
    const oases = this.createOases(start.y, footer.y, width, random);
    if (route.length) {
      const movablePlatforms = this.shuffle(route.slice(), random);
      const movingFraction = level >= 2
        ? OBSTACLES.movingPlatformFractionLevel2
        : OBSTACLES.movingPlatformFractionLevel1;
      const movingCount = Math.max(
        1,
        Math.round(route.length * movingFraction)
      );
      movablePlatforms.slice(0, movingCount).forEach((platform) => {
        platform.moving = true;
        platform.motionType = ['horizontal', 'vertical', 'circle'][
          Math.floor(random() * 3)
        ];
        platform.motionAmplitudeX = platform.motionType === 'vertical'
          ? 0
          : Math.min(OBSTACLES.movingPlatformHorizontalAmplitude, routeReach / 2);
        platform.motionAmplitudeY = platform.motionType === 'horizontal'
          ? 0
          : OBSTACLES.movingPlatformVerticalAmplitude;
        platform.baseMotionAmplitudeX = platform.motionAmplitudeX;
        platform.alpha = 0;
      });
    }
    route.forEach((platform) => this.setPlatformMotionBounds(platform, width));
    this.assignMagmaPlatforms(route, random);
    this.markReachablePlatforms(start, route, maxVerticalGap);

    this.startPlatform = start;
    this.checkpointTiers = tiers;
    this.checkpoints = route;
    this.platforms = [start, ...route, footer].sort((a, b) => a.y - b.y);
    this.oases = oases;
    this.level = level;
    this.runSeed = seed;
    this.maxVerticalGap = maxVerticalGap;
    this.elapsed = 0;
    this.playerY = start.y;
    this.lineSpeed = PLATFORMER.lineStartSpeed;
    this.layoutWidth = width;
    this.obstacleGap = this.getObstacleGap();
    this.hazards = this.createRouteHazards(
      sourceHazards,
      tiers,
      footer,
      width,
      random,
      level
    );
    this.pickups = this.createPickups(tiers, this.hazards, width, random);
    this.pickupEffects = [];
    this.layoutReady = true;
    this.viewportWidth = width;
    this.syncScannerGeometry();
  }

  randomPlatformWidth(viewportWidth: number, previousWidth: number, random: Random) {
    const minWidth = Math.ceil(Math.min(PLATFORMER.platformMinWidth, viewportWidth));
    const maxWidth = Math.floor(Math.min(PLATFORMER.platformMaxWidth, viewportWidth));
    let width = minWidth + Math.floor(random() * (maxWidth - minWidth + 1));
    if (maxWidth > minWidth && width === previousWidth) {
      width = width === maxWidth ? width - 1 : width + 1;
    }
    return width;
  }

  markReachablePlatforms(start: Platform, route: Platform[], maxVerticalGap: number) {
    let previous = start;
    let routeIsReachable = true;
    for (const platform of route) {
      const verticalGap = platform.baseY - previous.baseY +
        (previous.motionAmplitudeY || 0) +
        (platform.motionAmplitudeY || 0);
      const centerGap = Math.max(
        0,
        Math.abs(
          platform.baseX + platform.width / 2 -
          previous.baseX - previous.width / 2
        ) - (platform.width + previous.width) / 2
      );
      const horizontalGap = centerGap +
        (previous.motionAmplitudeX || 0) +
        (platform.motionAmplitudeX || 0);
      platform.reachable = routeIsReachable &&
        verticalGap <= maxVerticalGap + 0.01 &&
        horizontalGap <= this.getHorizontalReach(verticalGap) + 0.01;
      routeIsReachable = platform.reachable;
      previous = platform;
    }
  }

  getHorizontalReach(verticalGap: number) {
    const discriminant = Math.max(
      0,
      PLATFORMER.jumpSpeed ** 2 - 2 * PLATFORMER.gravity * verticalGap
    );
    const timeToLand = (PLATFORMER.jumpSpeed + Math.sqrt(discriminant)) /
      PLATFORMER.gravity;
    return PLATFORMER.moveSpeed * timeToLand;
  }

  getDownwardHorizontalReach(verticalGap: number) {
    const timeToLand = (
      PLATFORMER.jumpSpeed +
      Math.sqrt(PLATFORMER.jumpSpeed ** 2 + 2 * PLATFORMER.gravity * verticalGap)
    ) / PLATFORMER.gravity;
    return PLATFORMER.moveSpeed * timeToLand;
  }

  assignMagmaPlatforms(route: Platform[], random: Random) {
    const candidates = route
      .map((_platform, index) => index)
      .filter((index) =>
        index > 0 &&
        index < route.length - 1 &&
        this.canSkipPlatform(route, index)
      );
    this.shuffle(candidates, random);

    const selected: number[] = [];
    const targetCount = Math.round(route.length * MAGMA.platformFraction);
    for (const index of candidates) {
      if (selected.length >= targetCount) break;
      if (selected.some((selectedIndex) => Math.abs(selectedIndex - index) === 1)) continue;
      selected.push(index);
    }

    route.forEach((platform, index) => {
      platform.isMagma = selected.includes(index);
    });
  }

  canSkipPlatform(route: Platform[], index: number) {
    const previous = route[index - 1];
    const next = route[index + 1];
    const verticalGap = next.baseY - previous.baseY +
      (previous.motionAmplitudeY || 0) +
      (next.motionAmplitudeY || 0);
    const centerGap = Math.max(
      0,
      Math.abs(
        next.baseX + next.width / 2 -
        previous.baseX - previous.width / 2
      ) - (next.width + previous.width) / 2
    );
    const horizontalGap = centerGap +
      (previous.motionAmplitudeX || 0) +
      (next.motionAmplitudeX || 0);
    return horizontalGap <= this.getDownwardHorizontalReach(verticalGap) + 0.01;
  }

  getObstacleGap() {
    const jumpAirtime = 2 * PLATFORMER.jumpSpeed / PLATFORMER.gravity;
    return jumpAirtime * PLATFORMER.lineMaxSpeed * OBSTACLES.minGapMultiplier;
  }

  createOases(startY: number, footerY: number, width: number, random: Random) {
    const oases = [];
    const randomInterval = () =>
      OASIS.intervalMinSeconds +
        random() * (OASIS.intervalMaxSeconds - OASIS.intervalMinSeconds);
    let startTime = randomInterval();

    while (startY + lineDistanceAt(startTime) < footerY) {
      const duration = OASIS.durationMinSeconds +
        random() * (OASIS.durationMaxSeconds - OASIS.durationMinSeconds);
      const y = startY + lineDistanceAt(startTime);
      const endY = startY + lineDistanceAt(startTime + duration);
      const calmEndY = endY +
        lineSpeedAt(startTime + duration) * OASIS.calmPeriodSeconds;
      oases.push({
        x: 0,
        y,
        width,
        height: endY - y,
        endY,
        calmEndY,
        startTime,
        duration
      });
      startTime += randomInterval();
    }
    return oases;
  }

  createPickups(tiers: Platform[][], hazards: Hazard[], width: number, random: Random) {
    const pickups: Pickup[] = [];
    const groupCenters: { x: number; y: number }[] = [];
    const groupSize = () => WATER_GLOBULES.groupSizeMin +
      Math.floor(random() * (
        WATER_GLOBULES.groupSizeMax - WATER_GLOBULES.groupSizeMin + 1
      ));

    const tryGroup = (centerX: number, baseY: number, platform: Platform | null, pattern: string) => {
      if (platform && platform.isMagma) return false;
      const count = groupSize();
      const spacing = Math.max(
        WATER_GLOBULES.pickupSpacing,
        WATER_GLOBULES.pickupWidth + 4
      );
      const group = Array.from({ length: count }, (_, index) => {
        const arc = pattern === 'arc'
          ? Math.sin(index / Math.max(1, count - 1) * Math.PI) *
            WATER_GLOBULES.arcHeight
          : 0;
        const x = centerX + (index - (count - 1) / 2) * spacing -
          WATER_GLOBULES.pickupWidth / 2;
        const y = baseY - arc;
        return {
          x,
          y,
          width: WATER_GLOBULES.pickupWidth,
          height: WATER_GLOBULES.pickupHeight,
          supportPlatform: platform,
          localX: platform ? x - platform.x : 0,
          localY: platform ? y - platform.y : 0,
          layoutFraction: x / Math.max(1, width - WATER_GLOBULES.pickupWidth),
          collected: false
        };
      });
      const groupCenterY = baseY - (
        pattern === 'arc' ? WATER_GLOBULES.arcHeight / 2 : 0
      );

      if (groupCenters.some((center) =>
        Math.hypot(centerX - center.x, groupCenterY - center.y) <
          WATER_GLOBULES.minimumGroupSeparation
      ) || group.some((pickup) =>
        pickup.x < 0 ||
        pickup.x + pickup.width > width ||
        this.isObstacleBlockedByOasis(pickup.y, pickup.y + pickup.height) ||
        this.platforms.some((item) =>
          item.isMagma && overlaps(pickup, item)
        ) ||
        hazards.some((hazard) => {
          const envelope = hazard.envelope;
          if (!envelope) return overlaps(pickup, hazard);
          const left = envelope.minX - hazard.width / 2;
          const right = envelope.maxX + hazard.width / 2;
          const top = envelope.minY - hazard.height / 2;
          const bottom = envelope.maxY + hazard.height / 2;
          return pickup.x < right &&
            pickup.x + pickup.width > left &&
            pickup.y < bottom &&
            pickup.y + pickup.height > top;
        }) ||
        pickups.some((other) =>
          pickup.x < other.x + other.width &&
          pickup.x + pickup.width > other.x &&
          pickup.y < other.y + other.height &&
          pickup.y + pickup.height > other.y
        )
      )) return false;

      pickups.push(...group);
      groupCenters.push({ x: centerX, y: groupCenterY });
      return true;
    };

    for (const [platform] of tiers) {
      if (platform.isMagma || random() >= WATER_GLOBULES.spawnRate) continue;
      const edgeMargin = platform.width * OBSTACLES.platformSafeEdgeFraction;
      const minCenter = platform.x + edgeMargin + 50;
      const maxCenter = platform.x + platform.width - edgeMargin - 50;
      if (maxCenter < minCenter) continue;
      const centerX = minCenter + random() * (maxCenter - minCenter);
      const pattern = random() < 0.5 ? 'line' : 'arc';
      const baseY = pattern === 'line'
        ? platform.y - WATER_GLOBULES.pickupHeight
        : platform.y - WATER_GLOBULES.pickupHeight - 5;
      tryGroup(centerX, baseY, platform, pattern);
    }

    for (const hazard of hazards) {
      if (random() >= WATER_GLOBULES.spawnRate) continue;
      const support = hazard.supportPlatform || null;
      tryGroup(
        hazard.x + hazard.width / 2,
        hazard.y - WATER_GLOBULES.pickupHeight - 5,
        support,
        'arc'
      );
    }

    const groundPlatforms = tiers.slice(0, WATER_GLOBULES.groundGroupCount)
      .flat()
      .filter((platform) => !platform.isMagma);
    if (!groundPlatforms.length) groundPlatforms.push(this.startPlatform!);
    for (let index = 0; index < WATER_GLOBULES.groundGroupCount; index += 1) {
      if (!groundPlatforms.length) break;
      const platform = groundPlatforms[index % groundPlatforms.length];
      const centerX = platform.x + platform.width / 2;
      tryGroup(
        centerX,
        platform.y - WATER_GLOBULES.pickupHeight,
        platform,
        'line'
      );
    }

    return pickups;
  }

  createRandom(seed: number): Random {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6D2B79F5) >>> 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  shuffle<T>(items: T[], random: Random) {
    for (let index = items.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
    }
    return items;
  }

  setPlatformMotionBounds(platform: Platform, width: number) {
    platform.motionAmplitudeX = Math.min(
      platform.baseMotionAmplitudeX || 0,
      platform.baseX,
      width - platform.width - platform.baseX
    );
    platform.minX = clamp(
      platform.baseX - platform.motionAmplitudeX,
      0,
      width - platform.width
    );
    platform.maxX = clamp(
      platform.baseX + platform.motionAmplitudeX,
      0,
      width - platform.width
    );
    platform.minY = platform.baseY - platform.motionAmplitudeY;
    platform.maxY = platform.baseY + platform.motionAmplitudeY;
  }

  isObstacleBlockedByOasis(top: number, bottom: number) {
    return this.oases.some((oasis) => bottom >= oasis.y && top <= oasis.calmEndY);
  }

  createRouteHazards(templates: Hazard[], tiers: Platform[][], _footer: Platform, width: number, random: Random, level: number) {
    const routePlatforms = tiers.flat();
    const usableTemplates = templates.filter((template) =>
      template.width > 0 && template.height > 0
    );
    if (!routePlatforms.length || !usableTemplates.length) return [];

    const hazards: Hazard[] = [];
    if (level >= 2) {
      this.addTumbleweeds(tiers, width, random, hazards);
      this.addFlyingHazards(usableTemplates, tiers, width, random, hazards);
    }
    const candidatePlatforms = this.shuffle(
      routePlatforms.filter((platform) =>
        !platform.isMagma &&
        !this.isObstacleBlockedByOasis(platform.y - PLATFORMER.playerHeight, platform.y)
      ),
      random
    );
    const platformTarget = Math.round(
      candidatePlatforms.length * OBSTACLES.platformCoverage
    );

    for (const platform of candidatePlatforms) {
      if (hazards.filter((hazard) => hazard.supportPlatform).length >= platformTarget) break;
      const template = usableTemplates[Math.floor(random() * usableTemplates.length)];
      const widthLimit =
        platform.width * (1 - 2 * OBSTACLES.platformSafeEdgeFraction) - 8;
      const hazardWidth = Math.min(template.width, widthLimit);
      if (hazardWidth <= 0) continue;
      const hazardHeight = Math.max(
        18,
        Math.min(template.height, PLATFORMER.playerHeight * 0.7)
      );
      const edgeMargin = platform.width * OBSTACLES.platformSafeEdgeFraction;
      const minLocalX = edgeMargin;
      const maxLocalX = platform.width - edgeMargin - hazardWidth;
      const isWall = level >= 2 && random() < OBSTACLES.movingWallFraction;
      const wallAmplitude = isWall
        ? Math.min(
          OBSTACLES.movingWallSpeed / OBSTACLES.movingWallFrequency,
          Math.max(0, (maxLocalX - minLocalX) / 2)
        )
        : 0;
      let placed = false;

      for (let attempt = 0; attempt < 5 && !placed; attempt += 1) {
        const minCenterX = minLocalX + hazardWidth / 2 + wallAmplitude;
        const maxCenterX = maxLocalX + hazardWidth / 2 - wallAmplitude;
        const localCenterX = minCenterX + random() * (maxCenterX - minCenterX);
        const localX = localCenterX - hazardWidth / 2;
        const hazard = {
          x: platform.x + localX,
          y: platform.y - hazardHeight,
          width: hazardWidth,
          height: hazardHeight,
          type: template.type,
          tag: template.tag,
          motion: isWall && wallAmplitude > 0 ? 'wall' : null,
          moving: isWall && wallAmplitude > 0,
          supportPlatform: platform,
          localX,
          localCenterX,
          wallAmplitude,
          baseLocalCenterX: localCenterX,
          baseWallAmplitude: wallAmplitude,
          baseHazardWidth: hazardWidth,
          motionFrequency: OBSTACLES.movingWallFrequency,
          motionPhase: random() * Math.PI * 2,
          alpha: 1,
          telegraphY: platform.y - OBSTACLES.telegraphSeconds * PLATFORMER.lineStartSpeed,
          envelope: this.getPlatformHazardEnvelope(
            platform,
            localX + hazardWidth / 2,
            wallAmplitude,
            hazardHeight
          )
        } as Hazard;
        if (!this.isFairHazard(hazard, hazards)) continue;
        hazards.push(hazard);
        placed = true;
      }
    }

    this.addGroundHazards(usableTemplates, tiers, width, random, hazards);
    return hazards;
  }

  addGroundHazards(templates: Hazard[], tiers: Platform[][], width: number, random: Random, hazards: Hazard[]) {
    const gapIndexes = this.shuffle(
      Array.from({ length: Math.max(0, tiers.length - 1) }, (_, index) => index)
        .filter((index) =>
          !tiers[index][0].isMagma && !tiers[index + 1][0].isMagma
        ),
      random
    );
    const targetCount = Math.max(1, Math.ceil(tiers.length * 0.18));
    let placedCount = 0;

    for (const tierIndex of gapIndexes) {
      if (placedCount >= targetCount) break;
      const upperTier = tiers[tierIndex];
      const lowerTier = tiers[tierIndex + 1];
      const platform = lowerTier[Math.floor(random() * lowerTier.length)];
      const template = templates[Math.floor(random() * templates.length)];
      const hazardWidth = Math.min(template.width, PLATFORMER.playerWidth * 1.5);
      const lane = this.getSideLane(platform, hazardWidth, width, random);
      if (!lane) continue;
      const hazardHeight = Math.max(
        18,
        Math.min(template.height, PLATFORMER.playerHeight * 0.65)
      );
      const y = (upperTier[0].y + lowerTier[0].y) / 2 - hazardHeight / 2;
      if (this.isObstacleBlockedByOasis(y, y + hazardHeight)) continue;
      const candidate = {
        x: lane.x,
        y,
        width: hazardWidth,
        height: hazardHeight,
        type: template.type,
        tag: template.tag,
        motion: null,
        moving: false,
        alpha: 1,
        landingPlatform: platform,
        side: lane.side,
        laneFraction: lane.laneFraction,
        envelope: {
          minX: lane.x + hazardWidth / 2,
          maxX: lane.x + hazardWidth / 2,
          minY: y + hazardHeight / 2,
          maxY: y + hazardHeight / 2
        }
      } as Hazard;
      if (!this.isFairHazard(candidate, hazards)) continue;
      hazards.push(candidate);
      placedCount += 1;
    }
  }

  getPlatformHazardEnvelope(platform: Platform, localCenterX: number, localAmplitude: number, hazardHeight: number): Envelope {
    const platformMinX = platform.minX ?? platform.x;
    const platformMaxX = platform.maxX ?? platform.x;
    return {
      minX: platformMinX + localCenterX - localAmplitude,
      maxX: platformMaxX + localCenterX + localAmplitude,
      minY: (platform.minY ?? platform.y) - hazardHeight / 2,
      maxY: (platform.maxY ?? platform.y) - hazardHeight / 2
    };
  }

  isFairHazard(candidate: { envelope: Envelope }, existing: Hazard[]) {
    return existing.every((hazard) =>
      envelopeDistance(candidate.envelope, hazard.envelope) >= this.obstacleGap
    );
  }

  getSideLane(platform: Platform, hazardWidth: number, viewportWidth: number, random: Random) {
    const clearance = PLATFORMER.playerWidth + 8;
    const lanes = [];
    const leftMax = platform.x - hazardWidth - clearance;
    const rightMin = platform.x + platform.width + clearance;
    if (leftMax >= 0) {
      lanes.push({ side: 'left', minX: 0, maxX: leftMax });
    }
    if (rightMin + hazardWidth <= viewportWidth) {
      lanes.push({ side: 'right', minX: rightMin, maxX: viewportWidth - hazardWidth });
    }
    if (!lanes.length) return null;
    const lane = lanes[Math.floor(random() * lanes.length)];
    const laneFraction = random();
    return {
      side: lane.side,
      laneFraction,
      x: lane.minX + laneFraction * (lane.maxX - lane.minX)
    };
  }

  addFlyingHazards(templates: Hazard[], tiers: Platform[][], width: number, random: Random, hazards: Hazard[]) {
    const targetCount = Math.max(
      1,
      Math.round(tiers.length * OBSTACLES.flyingFraction)
    );
    const gapIndexes = this.shuffle(
      Array.from({ length: Math.max(0, tiers.length - 1) }, (_, index) => index)
        .filter((index) =>
          !tiers[index][0].isMagma && !tiers[index + 1][0].isMagma
        ),
      random
    );
    let placedCount = 0;

    for (const tierIndex of gapIndexes) {
      if (placedCount >= targetCount) break;
      const lowerTier = tiers[tierIndex + 1];
      const upperTier = tiers[tierIndex];
      const platform = lowerTier.find((item) => !item.isMagma);
      if (!platform || upperTier.every((item) => item.isMagma)) continue;
      const template = templates[Math.floor(random() * templates.length)];
      const hazardWidth = Math.min(template.width, PLATFORMER.playerWidth * 1.5);
      const lane = this.getSideLane(platform, hazardWidth, width, random);
      if (!lane) continue;
      const hazardHeight = Math.max(
        18,
        Math.min(template.height, PLATFORMER.playerHeight * 0.65)
      );
      const baseY = (upperTier[0].y + lowerTier[0].y) / 2;
      const amplitude = Math.min(
        OBSTACLES.flyingAmplitude,
        Math.max(0, (lowerTier[0].y - upperTier[0].y - hazardHeight) / 4)
      );
      const envelope = {
        minX: lane.x + hazardWidth / 2,
        maxX: lane.x + hazardWidth / 2,
        minY: baseY - amplitude,
        maxY: baseY + amplitude
      };
      if (this.isObstacleBlockedByOasis(
        envelope.minY - hazardHeight / 2,
        envelope.maxY + hazardHeight / 2
      )) continue;
      const candidate = {
        x: lane.x,
        y: baseY - hazardHeight / 2,
        width: hazardWidth,
        height: hazardHeight,
        type: template.type,
        tag: template.tag,
        motion: 'flyer',
        moving: true,
        baseY: baseY - hazardHeight / 2,
        motionAmplitude: amplitude,
        motionFrequency: OBSTACLES.flyingFrequency,
        motionPhase: random() * Math.PI * 2,
        alpha: 0,
        telegraphY: baseY - OBSTACLES.telegraphSeconds * PLATFORMER.lineStartSpeed,
        landingPlatform: platform,
        side: lane.side,
        laneFraction: lane.laneFraction,
        envelope
      } as Hazard;
      if (!this.isFairHazard(candidate, hazards)) continue;
      hazards.push(candidate);
      placedCount += 1;
    }
  }

  addTumbleweeds(tiers: Platform[][], width: number, random: Random, hazards: Hazard[]) {
    const targetCount = Math.max(
      1,
      Math.round(tiers.length * OBSTACLES.tumbleweedFraction)
    );
    const templates = this.shuffle(
      tiers.map((tier) => tier.find((platform) => !platform.isMagma))
        .filter(Boolean) as Platform[],
      random
    );
    const lifetime = OBSTACLES.tumbleweedLifetimeSeconds;
    const travelDistance = PLATFORMER.lineMaxSpeed *
      OBSTACLES.tumbleweedSpeedMultiplier * lifetime;
    let placedCount = 0;

    for (const platform of templates) {
      if (placedCount >= targetCount) break;
      for (let attempt = 0; attempt < 5 && placedCount < targetCount; attempt += 1) {
        const lane = this.getSideLane(platform, 38, width, random);
        if (!lane) break;
        const baseY = platform.y - 28;
        const envelope = {
          minX: lane.x + 19,
          maxX: lane.x + 19,
          minY: baseY - travelDistance + 19,
          maxY: baseY + 19
        };
        if (this.isObstacleBlockedByOasis(
          envelope.minY - 19,
          envelope.maxY + 19
        )) continue;
        const candidate = {
          x: lane.x,
          y: baseY,
          width: 38,
          height: 38,
          type: 'tumbleweed',
          tag: 'tumbleweed',
          motion: 'tumbleweed',
          moving: true,
          baseY,
          triggerY: baseY - OBSTACLES.telegraphSeconds * PLATFORMER.lineStartSpeed,
          active: false,
          alpha: 0,
          telegraphY: baseY - OBSTACLES.telegraphSeconds * PLATFORMER.lineStartSpeed,
          landingPlatform: platform,
          side: lane.side,
          laneFraction: lane.laneFraction,
          envelope
        } as Hazard;
        if (!this.isFairHazard(candidate, hazards)) continue;
        hazards.push(candidate);
        placedCount += 1;
        break;
      }
    }
  }

  resize(width: number) {
    if (!this.layoutReady) {
      this.rescan(width);
      return;
    }

    this.viewportWidth = width;
    const start = this.startPlatform!;
    start.width = Math.min(start.baseWidth || start.width, width);
    start.baseX = clamp(
      start.layoutFraction * Math.max(0, width - start.width),
      0,
      width - start.width
    );
    start.x = start.baseX;
    let previous = start;

    this.checkpoints.forEach((platform) => {
      platform.width = Math.min(platform.baseWidth, width);
      const desiredX = platform.layoutFraction * Math.max(0, width - platform.width);
      const allowedCenterShift =
        (previous.width + platform.width) / 2 +
        this.getHorizontalReach(this.maxVerticalGap) -
        (previous.motionAmplitudeX || 0) -
        (platform.motionAmplitudeX || 0);
      const previousCenter = previous.x + previous.width / 2;
      const minCenter = Math.max(
        platform.width / 2,
        previousCenter - allowedCenterShift
      );
      const maxCenter = Math.min(
        width - platform.width / 2,
        previousCenter + allowedCenterShift
      );
      platform.baseX = clamp(
        desiredX + platform.width / 2,
        minCenter,
        maxCenter
      ) - platform.width / 2;
      this.setPlatformMotionBounds(platform, width);
      platform.x = platform.baseX;
      platform.y = platform.baseY;
      platform.deltaX = 0;
      platform.deltaY = 0;
      previous = platform;
    });

    const footer = this.platforms.find((platform) => platform.type === 'goal');
    if (footer) {
      footer.x = 0;
      footer.width = width;
    }
    this.oases.forEach((oasis) => {
      oasis.width = width;
    });
    this.pickups.forEach((pickup) => {
      if (!pickup.supportPlatform) {
        pickup.x = pickup.layoutFraction * Math.max(0, width - pickup.width);
      }
    });
    this.update(0, this.elapsed, this.playerY, this.lineSpeed);
    this.checkpoints.forEach((platform) => {
      platform.deltaX = 0;
      platform.deltaY = 0;
    });
    this.markReachablePlatforms(this.startPlatform!, this.checkpoints, this.maxVerticalGap);
    this.resizeHazards(width);
    this.syncScannerGeometry();
  }

  resizeHazards(width: number) {
    const resized = this.hazards.filter((hazard) => {
      if (hazard.supportPlatform) {
        const platform = hazard.supportPlatform;
        const edgeMargin = platform.width * OBSTACLES.platformSafeEdgeFraction;
        hazard.width = Math.min(
          hazard.baseHazardWidth,
          platform.width * (1 - 2 * OBSTACLES.platformSafeEdgeFraction) - 8
        );
        if (hazard.width <= 0) return false;
        const maxLocalX = platform.width - edgeMargin - hazard.width;
        hazard.wallAmplitude = hazard.motion === 'wall'
          ? Math.min(hazard.baseWallAmplitude, (maxLocalX - edgeMargin) / 2)
          : 0;
        const minCenterX = edgeMargin + hazard.width / 2 + hazard.wallAmplitude;
        const maxCenterX = maxLocalX + hazard.width / 2 - hazard.wallAmplitude;
        hazard.localCenterX = clamp(
          hazard.baseLocalCenterX / platform.baseWidth * platform.width,
          minCenterX,
          maxCenterX
        );
        hazard.localX = hazard.localCenterX - hazard.width / 2;
        if (hazard.wallAmplitude <= 0) {
          hazard.motion = null;
          hazard.moving = false;
        }
        hazard.x = platform.x + hazard.localX;
        hazard.y = platform.y - hazard.height;
        hazard.envelope = this.getPlatformHazardEnvelope(
          platform,
          hazard.localCenterX,
          hazard.wallAmplitude,
          hazard.height
        );
        return hazard.x + hazard.width <= width;
      }

      const platform = hazard.landingPlatform;
      const clearance = PLATFORMER.playerWidth + 8;
      const minX = hazard.side === 'left'
        ? 0
        : platform.x + platform.width + clearance;
      const maxX = hazard.side === 'left'
        ? platform.x - hazard.width - clearance
        : width - hazard.width;
      if (maxX < minX) return false;
      hazard.x = minX + hazard.laneFraction * (maxX - minX);
      hazard.envelope.minX = hazard.x + hazard.width / 2;
      hazard.envelope.maxX = hazard.x + hazard.width / 2;
      return true;
    });
    const fair = [];
    for (const hazard of resized) {
      if (this.isFairHazard(hazard, fair)) fair.push(hazard);
    }
    this.hazards = fair;
  }

  update(deltaTime: number, elapsed: number, playerY: number, lineSpeed: number) {
    this.elapsed = elapsed;
    this.playerY = playerY;
    this.lineSpeed = lineSpeed;
    for (const platform of this.checkpoints) {
      const previousX = platform.x;
      const previousY = platform.y;
      const phase = elapsed * platform.motionFrequency + platform.motionPhase;
      platform.x = platform.baseX + platform.motionAmplitudeX * Math.sin(phase);
      platform.y = platform.baseY + platform.motionAmplitudeY *
        (platform.motionType === 'circle' ? Math.cos(phase) : Math.sin(phase));
      platform.deltaX = platform.x - previousX;
      platform.deltaY = platform.y - previousY;
      platform.previousX = previousX;
      platform.previousY = previousY;
      platform.alpha = platform.moving && platform.telegraphY > playerY
        ? clamp(
          1 - (platform.telegraphY - playerY) /
            (PLATFORMER.lineStartSpeed * OBSTACLES.telegraphSeconds),
          0,
          1
        )
        : 1;
    }

    for (const hazard of this.hazards) {
      if (hazard.supportPlatform) {
        const platform = hazard.supportPlatform;
        const localMotion = hazard.motion === 'wall'
          ? hazard.wallAmplitude * Math.sin(
            elapsed * hazard.motionFrequency + hazard.motionPhase
          )
          : 0;
        hazard.x = platform.x + hazard.localX + localMotion;
        hazard.y = platform.y - hazard.height;
      } else if (hazard.motion === 'flyer') {
        hazard.y = hazard.baseY + hazard.motionAmplitude *
          Math.sin(elapsed * hazard.motionFrequency + hazard.motionPhase);
      } else if (hazard.motion === 'tumbleweed') {
        if (!hazard.active && playerY >= hazard.triggerY) hazard.active = true;
        if (hazard.active) {
          hazard.y -= lineSpeed * OBSTACLES.tumbleweedSpeedMultiplier * deltaTime;
        }
        if (hazard.y + hazard.height < playerY - PLATFORMER.playerHeight * 2) {
          hazard.expired = true;
        }
      }

      if (hazard.moving && hazard.telegraphY > playerY) {
        const revealDistance =
          PLATFORMER.lineStartSpeed * OBSTACLES.telegraphSeconds;
        hazard.alpha = clamp(1 - (hazard.telegraphY - playerY) / revealDistance, 0, 1);
      } else {
        hazard.alpha = 1;
      }
    }
    this.hazards = this.hazards.filter((hazard) => !hazard.expired);
    for (const pickup of this.pickups) {
      if (pickup.supportPlatform) {
        pickup.x = pickup.supportPlatform.x + pickup.localX;
        pickup.y = pickup.supportPlatform.y + pickup.localY;
      }
    }
    this.updatePickupEffects(deltaTime);
    this.syncScannerGeometry();
  }

  isInOasis(rect: Rect) {
    return this.oases.some((oasis) => overlaps(rect, oasis));
  }

  getNewMissedPlatforms(cameraY: number) {
    return this.checkpoints.filter((platform) => {
      if (!platform.reachable || platform.landed || platform.missCounted) return false;
      if (platform.y + platform.height >= cameraY) return false;
      platform.missCounted = true;
      return true;
    });
  }

  drawOasisWarning(context: CanvasRenderingContext2D, playerY: number, lineSpeed: number, viewportWidth: number, viewportHeight: number) {
    const oasis = this.oases.find((item) => item.y > playerY);
    if (!oasis) return;
    const secondsUntilOasis = (oasis.y - playerY) / lineSpeed;
    if (secondsUntilOasis > OASIS.warningSeconds) return;

    const fade = clamp(1 - secondsUntilOasis / OASIS.warningSeconds, 0.25, 1);
    const x = viewportWidth - 26;
    const y = viewportHeight * 0.55;
    context.save();
    context.globalAlpha = fade;
    context.fillStyle = '#eaffd8';
    context.strokeStyle = '#225a4e';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x, y + 10);
    context.lineTo(x - 9, y - 2);
    context.lineTo(x + 9, y - 2);
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
  }

  drawWorld(context: CanvasRenderingContext2D, cameraY: number, viewportHeight: number) {
    if (!oasisArt) {
      oasisArt = new Image();
      oasisArt.src = `${ASSET_BASE_URL}${SPRITES.oasis}`;
      tumbleweedArt = new Image();
      tumbleweedArt.src = `${ASSET_BASE_URL}${SPRITES.tumbleweed}`;
    }

    this.drawOases(context, cameraY, viewportHeight);
    for (const platform of this.platforms) {
      const y = platform.y - cameraY;
      if (y < -120 || y > viewportHeight + 40) continue;
      if (platform.isMagma &&
        platform.warningStartedAt === undefined &&
        y + platform.height > 0 &&
        y < viewportHeight) {
        platform.warningStartedAt = this.elapsed;
      }
      this.drawPlatform(context, platform, y);
    }
    for (const hazard of this.hazards) {
      if (hazard.alpha <= 0) continue;
      const y = hazard.y - cameraY;
      if (y < -80 || y > viewportHeight + 80) continue;
      this.drawHazard(context, hazard, y);
    }
    this.drawPickups(context, cameraY, viewportHeight);
    this.drawPickupEffects(context, cameraY);
  }

  drawPickups(context: CanvasRenderingContext2D, cameraY: number, viewportHeight: number) {
    for (const pickup of this.pickups) {
      if (pickup.collected) continue;
      const y = pickup.y - cameraY;
      if (y + pickup.height < 0 || y > viewportHeight) continue;
      context.save();
      context.translate(pickup.x + pickup.width / 2, y + pickup.height / 2);
      context.fillStyle = '#42bce8';
      context.strokeStyle = '#d8f8ff';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(0, -pickup.height / 2);
      context.bezierCurveTo(
        pickup.width * 0.18, -pickup.height * 0.12,
        pickup.width / 2, pickup.height * 0.12,
        pickup.width * 0.36, pickup.height * 0.34
      );
      context.arc(0, pickup.height * 0.2, pickup.width * 0.36, 0, Math.PI);
      context.bezierCurveTo(
        -pickup.width / 2, pickup.height * 0.12,
        -pickup.width * 0.18, -pickup.height * 0.12,
        0, -pickup.height / 2
      );
      context.fill();
      context.stroke();
      context.restore();
    }
  }

  drawPickupEffects(context: CanvasRenderingContext2D, cameraY: number) {
    for (const effect of this.pickupEffects) {
      const progress = effect.age / effect.duration;
      const alpha = 1 - progress;
      const y = effect.y - cameraY;
      context.save();
      context.globalAlpha = alpha;
      context.fillStyle = '#83e7ff';
      for (const particle of effect.particles) {
        const particleX = effect.x + particle.vx * effect.age;
        const particleY = y + particle.vy * effect.age;
        context.beginPath();
        context.arc(particleX, particleY, particle.radius * (1 - progress * 0.4), 0, Math.PI * 2);
        context.fill();
      }
      context.fillStyle = '#e9fbff';
      context.strokeStyle = '#147ca2';
      context.lineWidth = 2;
      context.font = '900 14px system-ui, sans-serif';
      context.textAlign = 'center';
      context.strokeText('+25', effect.x, y - 16 - progress * 18);
      context.fillText('+25', effect.x, y - 16 - progress * 18);
      context.restore();
    }
  }

  collectPickups(player: Rect) {
    let collected = 0;
    for (const pickup of this.pickups) {
      if (pickup.collected || !overlaps(player, pickup)) continue;
      pickup.collected = true;
      collected += 1;
      this.pickupEffects.push({
        x: pickup.x + pickup.width / 2,
        y: pickup.y + pickup.height / 2,
        age: 0,
        duration: 0.65,
        particles: Array.from({ length: 6 }, (_, index) => {
          const angle = index * Math.PI / 3;
          const speed = 42 + (index % 3) * 16;
          return {
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 16,
            radius: 2 + index % 2
          };
        })
      });
    }
    return collected;
  }

  updatePickupEffects(deltaTime: number) {
    for (const effect of this.pickupEffects) effect.age += deltaTime;
    this.pickupEffects = this.pickupEffects.filter((effect) =>
      effect.age < effect.duration
    );
  }

  drawOases(context: CanvasRenderingContext2D, cameraY: number, viewportHeight: number) {
    for (const oasis of this.oases) {
      const y = oasis.y - cameraY;
      if (y + oasis.height < 0 || y > viewportHeight) continue;
      context.save();
      context.fillStyle = 'rgba(80, 194, 169, .14)';
      context.fillRect(oasis.x, y, oasis.width, oasis.height);
      if (oasisArt!.complete && oasisArt!.naturalWidth) {
        const height = Math.min(oasis.height, 180);
        context.globalAlpha = 0.9;
        context.drawImage(
          oasisArt!,
          oasis.x + oasis.width * 0.1,
          y + (oasis.height - height) / 2,
          oasis.width * 0.8,
          height
        );
      } else {
        context.fillStyle = 'rgba(234, 255, 224, .8)';
        context.font = '900 14px system-ui, sans-serif';
        context.textAlign = 'center';
        context.fillText('OASIS', oasis.width / 2, y + oasis.height / 2);
      }
      context.restore();
    }
  }

  drawPlatform(context: CanvasRenderingContext2D, platform: Platform, y: number) {
    const colors: Record<string, string[]> = {
      platform: ['#315f49', '#5b9b66'],
      step: ['#98663b', '#e0ad5e'],
      spring: ['#a83254', '#ef6680'],
      goal: ['#145b53', '#43ad78']
    };
    const [side, top] = platform.isMagma
      ? ['#8d3026', '#ff7a28']
      : colors[platform.type] || colors.platform;
    const height = platform.type === 'goal' ? 22 : 16;
    const flicker = 0.78 + (Math.sin(
      this.elapsed * 13 + (platform.motionPhase || 0)
    ) + 1) * 0.11;
    context.save();
    if (platform.isMagma) {
      context.shadowColor = '#ff4b1f';
      context.shadowBlur = 10 + flicker * 9;
    }
    context.fillStyle = 'rgba(24,37,42,.22)';
    context.fillRect(platform.x + 4, y + height, platform.width - 8, 7);
    context.fillStyle = side;
    context.fillRect(platform.x, y + 5, platform.width, height - 5);
    if (platform.isMagma) {
      const surface = context.createLinearGradient(0, y, 0, y + 7);
      surface.addColorStop(0, `rgba(255, ${Math.round(104 + flicker * 60)}, 30, 1)`);
      surface.addColorStop(1, '#b72e1d');
      context.fillStyle = surface;
    } else {
      context.fillStyle = top;
    }
    context.fillRect(platform.x, y, platform.width, 7);
    context.shadowBlur = 0;

    if (platform.isMagma) {
      const warningProgress = platform.warningStartedAt === undefined
        ? 1
        : (this.elapsed - platform.warningStartedAt) / MAGMA.warningDurationSeconds;
      if (warningProgress < 1) {
        const warningStrength = 1 - Math.max(0, warningProgress);
        context.save();
        context.shadowColor = '#ffd36b';
        context.shadowBlur = 20 * warningStrength;
        context.strokeStyle = `rgba(255, 224, 123, ${warningStrength})`;
        context.lineWidth = 2;
        context.strokeRect(
          platform.x - 2,
          y - 2,
          platform.width + 4,
          height + 4
        );
        context.restore();
      }

      for (let index = 0; index < MAGMA.emberCount; index += 1) {
        const phase = this.elapsed * (1.1 + index * 0.08) +
          (platform.motionPhase || 0) + index * 2.4;
        const x = platform.x + 8 +
          (0.5 + Math.sin(phase * 0.43 + index) * 0.5) *
            Math.max(0, platform.width - 16);
        const emberY = y + 2 + Math.sin(phase * 1.7) * 3;
        context.globalAlpha = 0.3 + Math.abs(Math.sin(phase)) * 0.7;
        context.fillStyle = index % 2 ? '#ffe48c' : '#ffb13b';
        context.beginPath();
        context.arc(x, emberY, 1 + (index % 2), 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
    }

    if (platform.type === 'goal') {
      context.fillStyle = '#fff6d8';
      context.font = '900 12px system-ui, sans-serif';
      context.textAlign = 'center';
      context.fillText('FOOTER — FINISH', platform.x + platform.width / 2, y - 10);
      context.textAlign = 'start';
      context.restore();
      return;
    }

    if (platform.moving) {
      context.strokeStyle = '#fff0aa';
      context.lineWidth = 2;
      context.strokeRect(platform.x + 2, y + 2, platform.width - 4, height - 3);
    }
    context.fillStyle = '#fff8e6';
    context.font = '800 10px ui-monospace, monospace';
    context.textAlign = 'center';
    context.fillText(`<${platform.tag}>`, platform.x + platform.width / 2, y + 13);
    context.textAlign = 'start';
    context.restore();
  }

  drawHazard(context: CanvasRenderingContext2D, hazard: Hazard, y: number) {
    context.save();
    context.globalAlpha = hazard.alpha;
    if (hazard.motion === 'tumbleweed' && tumbleweedArt!.complete && tumbleweedArt!.naturalWidth) {
      context.drawImage(tumbleweedArt!, hazard.x, y, hazard.width, hazard.height);
      context.restore();
      return;
    }

    if (hazard.motion === 'flyer') {
      context.fillStyle = '#572e47';
      context.beginPath();
      context.ellipse(
        hazard.x + hazard.width / 2,
        y + hazard.height / 2,
        hazard.width / 2,
        hazard.height / 2,
        0,
        0,
        Math.PI * 2
      );
      context.fill();
      context.fillStyle = '#f59c65';
      context.fillRect(hazard.x + hazard.width * 0.2, y + hazard.height * 0.35, 4, 4);
      context.fillRect(hazard.x + hazard.width * 0.7, y + hazard.height * 0.35, 4, 4);
      context.restore();
      return;
    }

    const slab = hazard.type === 'slab' || hazard.motion === 'wall';
    context.fillStyle = slab ? '#48556b' : '#9d4c37';
    context.fillRect(hazard.x + 3, y + 5, hazard.width, hazard.height);
    context.fillStyle = slab ? '#8190a8' : '#e9874d';
    context.fillRect(hazard.x, y, hazard.width, hazard.height);
    context.strokeStyle = slab ? '#2f394b' : '#763728';
    context.lineWidth = 2;
    context.strokeRect(hazard.x, y, hazard.width, hazard.height);
    context.fillStyle = '#fff8e6';
    context.font = '800 9px ui-monospace, monospace';
    context.textAlign = 'center';
    context.fillText(
      `<${hazard.tag}>`,
      hazard.x + hazard.width / 2,
      y + hazard.height / 2 + 3
    );
    context.restore();
  }

  drawCrusher(context: CanvasRenderingContext2D, cameraY: number, viewportWidth: number, crusherY: number, viewportHeight: number, speed: number, elapsed: number) {
    const screenY = crusherY - cameraY;
    if (screenY < -24 || screenY > viewportHeight + 24) return;
    const progress = clamp(
      (speed - PLATFORMER.lineStartSpeed) /
        (PLATFORMER.lineMaxSpeed - PLATFORMER.lineStartSpeed),
      0,
      1
    );
    const pulse = 0.88 + Math.sin(elapsed * (2 + progress * 2)) * 0.12;
    context.save();
    context.shadowColor = `rgba(255, 65, 36, ${0.45 + progress * 0.4})`;
    context.shadowBlur = (
      PLATFORMER.lineGlowBase +
      progress * (PLATFORMER.lineGlowMax - PLATFORMER.lineGlowBase)
    ) * pulse;
    context.fillStyle = `rgba(198,45,54,${0.18 + progress * 0.12})`;
    context.fillRect(0, screenY - 12, viewportWidth, 24);
    context.fillStyle = progress > 0.65 ? '#ef5743' : '#c43e49';
    context.fillRect(0, screenY - 4, viewportWidth, 8);
    context.shadowBlur = 0;
    context.fillStyle = '#8f2532';
    context.font = '900 11px system-ui, sans-serif';
    context.fillText('THE PAGE IS CLOSING IN', 18, screenY - 17);
    context.restore();
  }

  findLanding(previous: Rect, current: Rect, verticalVelocity: number, ignoredPlatform: Platform | null = null) {
    if (verticalVelocity < 0) return null;
    const previousBottom = previous.y + previous.height;
    const currentBottom = current.y + current.height;
    return this.platforms.find((platform) =>
      platform !== ignoredPlatform &&
      previousBottom <= (platform.previousY ?? platform.y) + 0.01 &&
      currentBottom >= platform.y &&
      current.x < platform.x + platform.width &&
      current.x + current.width > platform.x
    ) || null;
  }

  hitHazard(previous: Rect, current: Rect) {
    for (const hazard of this.hazards) {
      if (hazard.active === false && hazard.motion === 'tumbleweed') continue;
      if (hazard.moving && hazard.alpha < 1) continue;
      if (overlaps(current, hazard) || sweptAabb(previous, current, hazard)) return hazard;
    }
    return null;
  }

  syncScannerGeometry() {
    this.scanner.platforms = this.platforms as ScannedRect[];
    this.scanner.rects = [...this.platforms, ...this.hazards] as ScannedRect[];
  }

  removeLevelSpacer() {
    if (this.levelSpacer) this.levelSpacer.remove();
    this.levelSpacer = null;
    this.layoutReady = false;
  }

  destroy() {
    this.removeLevelSpacer();
    this.scanner.destroy();
    this.platforms = [];
    this.hazards = [];
    this.checkpoints = [];
    this.checkpointTiers = [];
    this.oases = [];
  }
}
