// Vendored from pingu-takes-the-page@9deab38 (src/), converted to TypeScript (types only, same runtime behaviour). Excluded from Sonar via **/vendor/**.
import { Input } from './input';
import { Pingu } from './pingu';
import { Hud } from './hud';
import { Spawner } from './spawner';
import {
  HEAT,
  LEVEL_THRESHOLDS,
  LEVEL_TWO,
  MAGMA,
  OASIS,
  PLATFORMER,
  WATER_GLOBULES
} from './config';

type GameState = 'menu' | 'playing' | 'paused' | 'gameover' | 'won' | 'level-transition';

export class Game {
  seed: number;
  runNumber: number;
  state: GameState;
  accumulator: number;
  lastTime: number;
  fixedStep: number;
  frameId: number;
  input: Input | null;
  debug: boolean;
  heat: number;
  score: number;
  depth: number;
  progress: number;
  missesInRow: number;
  collected: number;
  bonusScore: number;
  level: number;
  footerCount: number;
  elapsed: number;
  lineSpeed: number;
  transitionRemaining: number;
  cameraY: number;
  crusherY: number;
  startY: number;
  footerY: number;
  savedScrollX: number;
  savedScrollY: number;
  deathLockedUntil: number;
  // Assigned in start()/createDom()/bindEvents()/resize(): `declare` keeps them out of the emitted class body.
  declare pingu: Pingu;
  declare hud: Hud;
  declare spawner: Spawner;
  declare root: HTMLElement;
  declare canvas: HTMLCanvasElement;
  declare overlay: HTMLDivElement;
  declare pauseLabel: HTMLDivElement;
  declare touchControls: HTMLDivElement;
  declare resizeTimer: ReturnType<typeof setTimeout> | undefined;
  declare onResize: () => void;
  declare onVisibility: () => void;
  declare onBlur: () => void;
  declare onLinkClick: (event: MouseEvent) => void;
  declare onWheel: (event: WheelEvent) => void;
  declare onTouchMove: (event: TouchEvent) => void;
  declare dpr: number;
  declare width: number;
  declare height: number;

  constructor(seed = Math.floor(Math.random() * 0x100000000)) {
    this.seed = seed >>> 0;
    this.runNumber = 0;
    this.state = 'menu';
    this.accumulator = 0;
    this.lastTime = 0;
    this.fixedStep = 1 / 60;
    this.frameId = 0;
    this.input = null;
    this.debug = false;
    this.heat = 0;
    this.score = 0;
    this.depth = 0;
    this.progress = 0;
    this.missesInRow = 0;
    this.collected = 0;
    this.bonusScore = 0;
    this.level = 1;
    this.footerCount = 0;
    this.elapsed = 0;
    this.lineSpeed = PLATFORMER.lineStartSpeed;
    this.transitionRemaining = 0;
    this.cameraY = 0;
    this.crusherY = -Infinity;
    this.startY = 0;
    this.footerY = 0;
    this.savedScrollX = window.scrollX;
    this.savedScrollY = window.scrollY;
    this.deathLockedUntil = 0;
  }

  start() {
    this.createDom();
    this.injectStyle();
    this.input = new Input();
    this.pingu = new Pingu();
    this.hud = new Hud(this.root, PLATFORMER.missesBeforeGameOver);
    this.spawner = new Spawner(this.root);
    this.bindEvents();
    this.resize();
    this.showMenu();
    this.frameId = requestAnimationFrame((time) => this.frame(time));
  }

  injectStyle() {
    let style = document.getElementById('pingu-game-style');
    if (!style) {
      style = document.createElement('style');
      style.id = 'pingu-game-style';
      document.head.appendChild(style);
    }
    style.textContent = `
      .pingu-root{position:fixed;inset:0;z-index:2147483000;pointer-events:none;overflow:hidden;font-family:system-ui,sans-serif}
      .pingu-canvas{display:block;width:100%;height:100%;pointer-events:none}
      .pingu-overlay{position:absolute;inset:0;z-index:4;display:grid;align-items:safe center;justify-items:center;overflow-y:auto;padding:24px;background:rgba(20,32,41,.48);pointer-events:auto}
      .pingu-overlay[hidden],.pingu-touch-controls[hidden]{display:none!important}
      .pingu-menu-card{position:relative;width:min(600px,100%);overflow:hidden;padding:clamp(28px,6vw,48px);text-align:left;color:#f8f2df;background:linear-gradient(145deg,#173b4a,#102a37);border:1px solid rgba(255,255,255,.2);border-radius:24px;box-shadow:0 24px 80px rgba(5,18,26,.42)}
      .pingu-menu-card:before{position:absolute;top:-95px;right:-55px;width:230px;height:230px;border-radius:50%;background:radial-gradient(circle,#f9c95b 0 28%,rgba(249,201,91,.18) 29% 56%,transparent 57%);content:"";pointer-events:none}
      .pingu-menu-eyebrow{position:relative;margin:0 0 14px;color:#f5ca62;font:800 11px/1.4 system-ui,sans-serif;letter-spacing:.2em}
      .pingu-menu-title{position:relative;margin:0;color:#fff;font:900 clamp(34px,8vw,56px)/.95 system-ui,sans-serif;letter-spacing:.06em}
      .pingu-menu-title span{display:block;margin-top:10px;color:#f5ca62;font-size:clamp(15px,3vw,20px);letter-spacing:.19em}
      .pingu-menu-copy{position:relative;max-width:440px;margin:22px 0 26px;color:#d4e0df;font:15px/1.65 system-ui,sans-serif}
      .pingu-menu-controls{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
      .pingu-menu-control{display:grid;gap:8px;justify-items:center;padding:12px 6px;border:1px solid rgba(255,255,255,.13);border-radius:12px;background:rgba(255,255,255,.06);color:#d4e0df;font:700 11px/1.3 system-ui,sans-serif;text-align:center}
      .pingu-menu-control kbd{color:#fff;font:800 11px/1.2 ui-monospace,monospace}
      .pingu-menu-actions{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:26px}
      .pingu-menu-best{color:#9db7b7;font:800 10px/1.4 system-ui,sans-serif;letter-spacing:.14em}
      .pingu-menu-best strong{display:block;margin-top:4px;color:#fff;font:800 16px/1.2 ui-monospace,monospace;letter-spacing:.04em}
      .pingu-menu-card button{padding:14px 22px;border:0;border-radius:10px;background:#f5ca62;color:#173b4a;font:900 14px/1 system-ui,sans-serif;cursor:pointer;transition:transform .15s,background .15s}
      .pingu-menu-card button:hover{transform:translateY(-2px);background:#ffda7a}
      .pingu-menu-card button:focus-visible{outline:3px solid white;outline-offset:3px}
      .pingu-menu-hint{margin:16px 0 0;color:#9db7b7;font:12px/1.4 system-ui,sans-serif;text-align:center}
      .pingu-pause{position:absolute;left:50%;top:42%;z-index:5;transform:translate(-50%,-50%);padding:10px 16px;border:2px solid #263238;border-radius:8px;background:white;font-weight:900;color:#263238}
      .pingu-touch-controls{position:absolute;right:16px;bottom:16px;left:16px;z-index:3;display:none;align-items:center;justify-content:space-between;gap:8px;pointer-events:none}
      .pingu-touch-controls button{min-width:58px;min-height:54px;padding:8px 12px;border:1px solid rgba(255,255,255,.7);border-radius:14px;background:rgba(23,59,74,.86);color:#fff;font:900 11px/1 system-ui,sans-serif;touch-action:none;pointer-events:auto}
      .pingu-touch-controls button:active{background:#e5ad4a;color:#173b4a}
      @media (pointer:coarse){.pingu-touch-controls{display:flex}}
      @media(max-width:520px){.pingu-overlay{padding:16px}.pingu-menu-controls{grid-template-columns:repeat(2,minmax(0,1fr))}.pingu-menu-actions{align-items:flex-start;flex-direction:column}.pingu-menu-card button{width:100%}}
      @media(max-height:520px){.pingu-overlay{padding:8px 16px}.pingu-menu-card{padding:16px 22px}.pingu-menu-eyebrow{margin-bottom:8px}.pingu-menu-copy{margin:10px 0 12px;line-height:1.4}.pingu-menu-control{gap:5px;padding:8px 5px}.pingu-menu-actions{margin-top:14px}.pingu-menu-hint{margin-top:10px}}
    `;
  }

  createDom() {
    this.root = document.querySelector<HTMLElement>('.pingu-root') || document.createElement('div');
    this.root.className = 'pingu-root';
    this.root.innerHTML = '';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'pingu-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');

    this.overlay = document.createElement('div');
    this.overlay.className = 'pingu-overlay';

    this.pauseLabel = document.createElement('div');
    this.pauseLabel.className = 'pingu-pause';
    this.pauseLabel.hidden = true;
    this.pauseLabel.textContent = 'P A U S E';

    this.touchControls = document.createElement('div');
    this.touchControls.className = 'pingu-touch-controls';
    this.touchControls.setAttribute('aria-label', 'Touch game controls');
    this.touchControls.hidden = true;
    this.touchControls.innerHTML = `
      <button type="button" data-control="TouchLeft" aria-label="Move left">LEFT</button>
      <button type="button" data-control="TouchRight" aria-label="Move right">RIGHT</button>
      <button type="button" data-control="TouchJump" aria-label="Jump">JUMP</button>
      <button type="button" data-control="TouchDuck" aria-label="Duck">DUCK</button>
    `;

    this.root.append(this.canvas, this.touchControls, this.overlay, this.pauseLabel);
    if (!this.root.isConnected) document.body.appendChild(this.root);
  }

  bindEvents() {
    this.onResize = () => {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => this.resize(), 120);
    };
    this.onVisibility = () => {
      if (document.hidden && this.state === 'playing') this.pause();
    };
    this.onBlur = () => {
      if (this.state === 'playing') this.pause();
    };
    this.onLinkClick = (event) => {
      if (this.state === 'playing' && event.target instanceof Element && event.target.closest('a:not([data-pingu-exit])')) {
        event.preventDefault();
      }
    };
    this.onWheel = (event) => {
      if (this.state === 'playing') event.preventDefault();
    };
    this.onTouchMove = (event) => {
      if (this.state === 'playing' && (event.target as Element).closest('.pingu-touch-controls')) event.preventDefault();
    };
    this.touchControls.querySelectorAll<HTMLElement>('[data-control]').forEach((button) => {
      const code = button.dataset.control!;
      const release = () => this.input!.release(code);
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        this.input!.press(code);
      });
      button.addEventListener('pointerup', release);
      button.addEventListener('pointercancel', release);
      button.addEventListener('lostpointercapture', release);
    });
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('wheel', this.onWheel, { passive: false });
    document.addEventListener('touchmove', this.onTouchMove, { passive: false });
    document.addEventListener('visibilitychange', this.onVisibility);
    document.addEventListener('click', this.onLinkClick, true);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    if (this.spawner) this.spawner.resize(this.width);
    if (this.pingu) this.pingu.x = Math.min(this.pingu.x, this.width - this.pingu.width);
  }

  showMenu() {
    this.overlay.hidden = false;
    this.hud.hide();
    this.touchControls.hidden = true;
    this.overlay.innerHTML = `
      <section class="pingu-menu-card" role="dialog" aria-modal="true" aria-labelledby="pingu-menu-title">
        <p class="pingu-menu-eyebrow">A PAGE-SIZED PLATFORMER</p>
        <h1 class="pingu-menu-title" id="pingu-menu-title">DESCEND<span>THE PAGE</span></h1>
        <p class="pingu-menu-copy">Platforms and hazards shuffle every run. Avoid glowing magma ledges, which add heat on landing and while Pingu stands on them. Cool off in oases, collect water globules for bonus points and a little cooling, and reach the footer before the page catches Pingu. Miss three reachable platforms in a row and the route is lost.</p>
        <div class="pingu-menu-controls" aria-label="Game controls">
          <div class="pingu-menu-control"><kbd>← → / A D</kbd><span>Move</span></div>
          <div class="pingu-menu-control"><kbd>SPACE / ↑ / W</kbd><span>Jump</span></div>
          <div class="pingu-menu-control"><kbd>↓ / S</kbd><span>Duck / fast-fall</span></div>
          <div class="pingu-menu-control"><kbd>P / ESC</kbd><span>Pause</span></div>
        </div>
        <div class="pingu-menu-actions">
          <div class="pingu-menu-best">BEST SCORE<strong class="pingu-menu-best-score">00000 pts</strong></div>
          <button type="button">Start descending</button>
        </div>
        <p class="pingu-menu-hint">Reach the footer to win. Press Space to start.</p>
      </section>
    `;
    const best = this.overlay.querySelector('.pingu-menu-best-score');
    best!.textContent = `${String(this.hud.highValue).padStart(5, '0').slice(-5)} pts`;
    this.overlay.querySelector('button')!.addEventListener('click', () => this.startRun());
  }

  startRun(level = this.level) {
    window.scrollTo(0, 0);
    const runSeed = (this.seed + Math.imul(++this.runNumber, 0x9e3779b9)) >>> 0;
    this.level = level;
    this.spawner.prepareRun(this.width, runSeed, level);
    this.state = 'playing';
    this.overlay.hidden = true;
    this.hud.show();
    this.touchControls.hidden = false;
    this.pauseLabel.hidden = true;
    this.heat = 0;
    this.score = 0;
    this.depth = 0;
    this.progress = 0;
    this.missesInRow = 0;
    this.collected = 0;
    this.bonusScore = 0;
    this.elapsed = 0;
    this.lineSpeed = PLATFORMER.lineStartSpeed;
    this.transitionRemaining = 0;
    const start = this.spawner.startPlatform!;
    this.pingu.platform = start;
    this.pingu.x = Math.max(0, Math.min(this.width - this.pingu.width, start.x + (start.width - this.pingu.width) / 2));
    this.pingu.y = start.y - this.pingu.height;
    this.pingu.vx = 0;
    this.pingu.vy = 0;
    this.pingu.grounded = true;
    this.pingu.dropThroughPlatform = null;
    this.pingu.ducking = false;
    this.pingu.jumpBuffer = 0;
    this.startY = this.pingu.y;
    this.footerY = this.spawner.footerY!;
    this.cameraY = start.y - this.height * 0.32;
    this.crusherY = this.pingu.y - PLATFORMER.crusherHeadStart;
    this.deathLockedUntil = performance.now() + 300;
    this.accumulator = 0;
    this.lastTime = performance.now();
    this.spawner.update(0, 0, this.pingu.y, this.lineSpeed);
    this.syncPageScroll();
  }

  pause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.pauseLabel.hidden = false;
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.pauseLabel.hidden = true;
      this.lastTime = performance.now();
    }
  }

  gameOver(reason: string, sourceTag = '') {
    if (this.state !== 'playing') return;
    this.state = 'gameover';
    this.overlay.hidden = false;
    this.hud.hide();
    this.touchControls.hidden = true;
    const hazardCopy: Record<string, string> = {
      a: 'Pingu clipped a link. Steer around the floating page hazards.',
      form: 'Pingu hit a form block. Use left and right to find a clear route.',
      h1: 'Pingu hit a heading slab. Steer around the tag-made hazards.',
      h2: 'Pingu hit a heading slab. Steer around the tag-made hazards.',
      img: 'Pingu hit an image hazard. Steer around the floating page elements.',
      input: 'Pingu hit an input block. Use left and right to find a clear route.'
    };
    const title = reason === 'crushed' ? 'PAGE CRUSHED' :
      reason === 'heat' ? 'TOO HOT!' :
        reason === 'fallen' ? 'LOST THE PAGE' : 'PAGE BLOCKED';
    const copy = reason === 'crushed'
      ? 'The page caught Pingu. Keep descending to stay ahead of the closing edge.'
      : reason === 'heat'
        ? 'Pingu overheated. Watch for an oasis and cool down inside it.'
        : reason === 'fallen'
          ? 'Pingu missed the page. Steer toward the next HTML platform.'
          : reason === 'route'
              ? `Pingu missed ${PLATFORMER.missesBeforeGameOver} reachable platforms in a row.`
            : hazardCopy[sourceTag] || 'Pingu hit a page obstacle. Use left and right to steer around it.';
    const endTitle = reason === 'route' ? 'ROUTE LOST' : title;
    this.showEndCard('RUN ENDED', endTitle, copy, 'Try again');
  }

  showWin() {
    if (this.state !== 'playing') return;
    this.state = 'won';
    this.hud.hide();
    this.touchControls.hidden = true;
    this.showEndCard('FOOTER REACHED', 'PAGE CLEARED!', 'Pingu made it all the way down. The footer is the finish line!', 'Play again');
  }

  startLevelTwo() {
    this.level = 2;
    this.state = 'level-transition';
    this.transitionRemaining = LEVEL_TWO.transitionDurationMs / 1000;
    this.hud.hide();
    this.touchControls.hidden = true;
    this.overlay.hidden = true;
    this.pauseLabel.hidden = true;
    this.cameraY = Math.max(
      this.cameraY,
      this.pingu.y - this.height * PLATFORMER.cameraFollowRatio
    );
    this.syncPageScroll();
  }

  showEndCard(eyebrow: string, title: string, copy: string, buttonText: string) {
    this.overlay.hidden = false;
    this.overlay.innerHTML = `
      <section class="pingu-menu-card" role="dialog" aria-modal="true" aria-labelledby="pingu-end-title">
        <p class="pingu-menu-eyebrow">${eyebrow}</p>
        <h1 class="pingu-menu-title" id="pingu-end-title">${title}</h1>
        <p class="pingu-menu-copy">${copy}</p>
        <div class="pingu-menu-actions">
          <div class="pingu-menu-best">DESCENT<strong>${String(Math.floor(this.depth)).padStart(5, '0')} m</strong></div>
          <button type="button">${buttonText}</button>
        </div>
        <p class="pingu-menu-hint">Press Space to start again</p>
      </section>
    `;
    this.overlay.querySelector('button')!.addEventListener('click', () => this.startRun());
    this.deathLockedUntil = performance.now() + 300;
  }

  frame(now: number) {
    const elapsed = Math.min((now - this.lastTime) / 1000, 0.25);
    this.lastTime = now;
    this.accumulator += elapsed;

    while (this.accumulator >= this.fixedStep) {
      this.update(this.fixedStep);
      this.input!.endFrame();
      this.accumulator -= this.fixedStep;
    }

    this.render();
    this.frameId = requestAnimationFrame((time) => this.frame(time));
  }

  update(deltaTime: number) {
    if (this.input!.wasPressed('F2')) this.debug = !this.debug;
    if (this.input!.wasPressed('KeyP', 'Escape')) this.pause();
    if (this.input!.wasPressed('KeyR') && this.state !== 'menu') {
      this.startRun();
      return;
    }
    if ((this.state === 'menu' || this.state === 'gameover' || this.state === 'won') &&
      this.input!.wasPressed('Space', 'ArrowUp', 'KeyW') && performance.now() >= this.deathLockedUntil) {
      this.startRun();
    }
    if (this.state === 'level-transition') {
      this.transitionRemaining -= deltaTime;
      if (this.transitionRemaining <= 0) this.startRun(2);
      return;
    }
    if (this.state !== 'playing') return;

    this.elapsed += deltaTime;
    this.lineSpeed = Math.min(
      PLATFORMER.lineMaxSpeed,
      PLATFORMER.lineStartSpeed + PLATFORMER.lineAcceleration * this.elapsed
    );
    this.crusherY += this.lineSpeed * deltaTime;
    this.spawner.update(deltaTime, this.elapsed, this.pingu.y, this.lineSpeed);
    if (this.pingu.grounded && this.pingu.platform) {
      this.pingu.x = Math.max(
        0,
        Math.min(
          this.width - this.pingu.width,
          this.pingu.x + (this.pingu.platform.deltaX || 0)
        )
      );
      this.pingu.y += this.pingu.platform.deltaY || 0;
    }
    const wasGrounded = this.pingu.grounded;
    const previous = { ...this.pingu.getHitbox() };
    this.pingu.update(this.input!, deltaTime, this.width);
    let current = this.pingu.getHitbox();
    const landing = this.spawner.findLanding(
      previous,
      current,
      this.pingu.vy,
      this.pingu.dropThroughPlatform
    );
    if (this.pingu.dropThroughPlatform &&
      current.y >= this.pingu.dropThroughPlatform.y + this.pingu.dropThroughPlatform.height) {
      this.pingu.dropThroughPlatform = null;
    }
    if (landing) {
      if (landing.isCheckpoint) landing.landed = true;
      this.missesInRow = 0;
      if (!wasGrounded && landing.isMagma) {
        this.heat = Math.min(
          HEAT.meltThreshold,
          this.heat + MAGMA.landingHeat
        );
      }
      this.pingu.y += landing.y - (current.y + current.height);
      this.pingu.vy = 0;
      this.pingu.grounded = true;
      this.pingu.platform = landing;
      current = this.pingu.getHitbox();
      if (landing.type === 'spring') {
        this.pingu.vy = -PLATFORMER.springBounceSpeed;
        this.pingu.grounded = false;
        this.pingu.platform = null;
      } else if (landing.type === 'goal') {
        this.recordDepth();
        this.footerCount += 1;
        if (this.level === 1 &&
          this.footerCount >= LEVEL_THRESHOLDS.level2FooterCount) {
          this.startLevelTwo();
        } else {
          this.showWin();
        }
        return;
      }
    }

    this.recordDepth();
    const pickups = this.spawner.collectPickups(current);
    if (pickups) {
      this.collected += pickups;
      this.bonusScore += pickups * WATER_GLOBULES.scoreValue;
      this.score = Math.floor(this.depth) + this.bonusScore;
      this.hud.flashCooling();
    }
    const hazard = this.spawner.hitHazard(previous, current);
    if (hazard) {
      this.gameOver('hazard', hazard.tag);
      return;
    }
    if (this.pingu.y <= this.crusherY + 10) {
      this.gameOver('crushed');
      return;
    }

    const cooling = this.spawner.isInOasis(current);
    const standingOnMagma = this.pingu.grounded && this.pingu.platform?.isMagma;
    if (standingOnMagma) {
      this.heat += HEAT.sunRisePerSecond * MAGMA.heatMultiplier * deltaTime;
    } else if (cooling) {
      this.heat -= HEAT.sunRisePerSecond * OASIS.coolingMultiplier * deltaTime;
    } else {
      this.heat += HEAT.sunRisePerSecond * deltaTime;
    }
    if (pickups) {
      this.heat -= pickups * WATER_GLOBULES.heatReduction;
    }
    this.heat = Math.max(0, Math.min(HEAT.meltThreshold, this.heat));
    if (this.heat >= HEAT.meltThreshold) {
      this.gameOver('heat');
      return;
    }
    if (this.pingu.y > this.footerY + this.height) {
      this.gameOver('fallen');
      return;
    }

    const targetCameraY = this.pingu.y - this.height * PLATFORMER.cameraFollowRatio;
    this.cameraY = Math.max(this.cameraY, targetCameraY);
    this.progress = Math.max(0, Math.min(1, (this.pingu.y - this.startY) / Math.max(1, this.footerY - this.startY)));
    for (const _missed of this.spawner.getNewMissedPlatforms(this.cameraY)) {
      this.missesInRow += 1;
      if (this.missesInRow >= PLATFORMER.missesBeforeGameOver) {
        this.gameOver('route');
        return;
      }
    }
    this.syncPageScroll();
  }

  recordDepth() {
    this.depth = Math.max(this.depth, this.pingu.y - this.startY);
    this.score = Math.max(0, Math.floor(this.depth)) + this.bonusScore;
  }

  syncPageScroll() {
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - this.height);
    const scrollY = Math.max(0, Math.min(this.cameraY, maxScroll));
    if (Math.abs(window.scrollY - scrollY) > 1) window.scrollTo(0, scrollY);
  }

  render() {
    const context = this.canvas.getContext('2d')!;
    context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    context.clearRect(0, 0, this.width, this.height);
    this.drawDesertBackground(context);

    this.spawner.drawWorld(context, this.cameraY, this.height);
    if (this.state === 'playing' || this.state === 'paused') {
      this.spawner.drawCrusher(
        context,
        this.cameraY,
        this.width,
        this.crusherY,
        this.height,
        this.lineSpeed,
        this.elapsed
      );
      this.spawner.drawOasisWarning(
        context,
        this.pingu.y,
        this.lineSpeed,
        this.width,
        this.height
      );
    }
    this.pingu.draw(context, this.cameraY);

    if (this.state === 'level-transition') this.drawLevelBanner(context);
    if (this.debug) {
      const hitbox = this.pingu.getHitbox();
      context.strokeStyle = '#e74c3c';
      context.lineWidth = 2;
      context.strokeRect(hitbox.x, hitbox.y - this.cameraY, hitbox.width, hitbox.height);
      this.spawner.scanner.drawDebug(context, this.cameraY);
      context.fillStyle = '#263238';
      context.font = '12px monospace';
      context.fillText(`depth ${Math.floor(this.depth)}  heat ${this.heat.toFixed(0)}  page ${Math.floor(this.progress * 100)}%`, 16, 18);
    }

    const cooling = this.spawner.isInOasis(this.pingu.getHitbox());
    this.hud.update(
      this.heat,
      this.score,
      cooling,
      this.progress,
      this.missesInRow,
      this.collected
    );
  }

  drawLevelBanner(context: CanvasRenderingContext2D) {
    const fade = Math.min(
      1,
      this.transitionRemaining * 2,
      (LEVEL_TWO.transitionDurationMs / 1000 - this.transitionRemaining) * 2 + 0.2
    );
    context.save();
    context.globalAlpha = Math.max(0.35, fade);
    context.fillStyle = 'rgba(45, 16, 29, .72)';
    context.fillRect(0, this.height * 0.38, this.width, 120);
    context.fillStyle = '#fff1c4';
    context.textAlign = 'center';
    context.font = '900 38px system-ui, sans-serif';
    context.fillText('LEVEL 2', this.width / 2, this.height * 0.38 + 54);
    context.font = '700 13px system-ui, sans-serif';
    context.fillText('THE PAGE GETS HOTTER', this.width / 2, this.height * 0.38 + 82);
    context.restore();
  }

  drawDesertBackground(context: CanvasRenderingContext2D) {
    const sky = context.createLinearGradient(0, 0, 0, this.height);
    if (this.level >= 2) {
      sky.addColorStop(0, LEVEL_TWO.skyTop);
      sky.addColorStop(0.55, LEVEL_TWO.skyMiddle);
      sky.addColorStop(1, LEVEL_TWO.skyBottom);
    } else {
      sky.addColorStop(0, '#f7d99a');
      sky.addColorStop(0.55, '#e99a61');
      sky.addColorStop(1, '#bb6045');
    }
    context.fillStyle = sky;
    context.fillRect(0, 0, this.width, this.height);

    const sunX = this.width / 2;
    const sunY = this.height * 0.48;
    const sunRadius = Math.min(this.width * 0.36, this.height * 0.38, 360);
    const glow = context.createRadialGradient(sunX, sunY, sunRadius * 0.3, sunX, sunY, sunRadius * 1.65);
    glow.addColorStop(0, 'rgba(255,239,178,.56)');
    glow.addColorStop(1, 'rgba(255,218,132,0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, this.width, this.height);

    const sun = context.createLinearGradient(sunX, sunY - sunRadius, sunX, sunY + sunRadius);
    sun.addColorStop(0, '#fff2b0');
    sun.addColorStop(1, '#f8ae55');
    context.fillStyle = sun;
    context.beginPath();
    context.arc(sunX, sunY, sunRadius, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = 'rgba(190,86,58,.42)';
    context.beginPath();
    context.moveTo(0, this.height * 0.78);
    context.quadraticCurveTo(this.width * 0.25, this.height * 0.66, this.width * 0.5, this.height * 0.79);
    context.quadraticCurveTo(this.width * 0.76, this.height * 0.9, this.width, this.height * 0.73);
    context.lineTo(this.width, this.height);
    context.lineTo(0, this.height);
    context.closePath();
    context.fill();

    context.fillStyle = 'rgba(135,57,47,.3)';
    context.beginPath();
    context.moveTo(0, this.height * 0.9);
    context.quadraticCurveTo(this.width * 0.3, this.height * 0.78, this.width * 0.58, this.height * 0.91);
    context.quadraticCurveTo(this.width * 0.82, this.height * 1.02, this.width, this.height * 0.86);
    context.lineTo(this.width, this.height);
    context.lineTo(0, this.height);
    context.closePath();
    context.fill();
  }

  destroy() {
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.resizeTimer);
    if (this.input) this.input.destroy();
    if (this.spawner) this.spawner.destroy();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('touchmove', this.onTouchMove);
    document.removeEventListener('visibilitychange', this.onVisibility);
    document.removeEventListener('click', this.onLinkClick, true);
    this.root.remove();
    window.scrollTo(this.savedScrollX, this.savedScrollY);
  }
}
