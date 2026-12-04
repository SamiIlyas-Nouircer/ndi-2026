// T-14: Pingu runner sprite and movement.
import { ASSET_BASE_URL, PLATFORMER, SPRITES } from './config';
import type { Input } from './input';
import type { Platform } from './spawner';

export class Pingu {
  width: number;
  height: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  platform: Platform | null;
  dropThroughPlatform: Platform | null;
  ducking: boolean;
  jumpBuffer: number;
  image: HTMLImageElement;

  constructor() {
    this.width = PLATFORMER.playerWidth;
    this.height = PLATFORMER.playerHeight;
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.grounded = false;
    this.platform = null;
    this.dropThroughPlatform = null;
    this.ducking = false;
    this.jumpBuffer = 0;
    this.image = new Image();
    this.image.src = `${ASSET_BASE_URL}${SPRITES.pingu}`;
  }

  getHitbox() {
    const height = this.height * (this.ducking ? PLATFORMER.duckHeightScale : 1 - PLATFORMER.hitboxInset);
    return {
      x: this.x + this.width * PLATFORMER.hitboxInset,
      y: this.y + this.height - height,
      width: this.width * (1 - PLATFORMER.hitboxInset * 2),
      height
    };
  }

  update(input: Input, deltaTime: number, viewportWidth: number) {
    if (input.wasPressed('Space', 'ArrowUp', 'KeyW', 'TouchJump')) {
      this.jumpBuffer = PLATFORMER.jumpBufferMs;
    }

    const horizontal = Number(input.isDown('ArrowRight', 'KeyD', 'TouchRight')) -
      Number(input.isDown('ArrowLeft', 'KeyA', 'TouchLeft'));
    this.vx = horizontal * PLATFORMER.moveSpeed;
    this.x = Math.max(0, Math.min(viewportWidth - this.width, this.x + this.vx * deltaTime));
    this.ducking = input.isDown('ArrowDown', 'KeyS', 'TouchDuck');

    if (this.grounded && this.platform &&
      input.wasPressed('ArrowDown', 'KeyS', 'TouchDuck')) {
      this.dropThroughPlatform = this.platform;
      this.grounded = false;
      this.platform = null;
    }

    if (this.jumpBuffer > 0) {
      this.jumpBuffer -= deltaTime * 1000;
      if (this.grounded) {
        this.vy = -PLATFORMER.jumpSpeed;
        this.grounded = false;
        this.platform = null;
        this.ducking = false;
        this.jumpBuffer = 0;
      }
    }

    if (this.grounded && this.platform &&
      (this.x + this.width <= this.platform.x || this.x >= this.platform.x + this.platform.width)) {
      this.grounded = false;
      this.platform = null;
    }

    if (!this.grounded) {
      const jumpHeld = input.isDown('Space', 'ArrowUp', 'KeyW', 'TouchJump');
      if (!jumpHeld && this.vy < 0) this.vy += PLATFORMER.variableJumpGravity * deltaTime;
      this.vy += PLATFORMER.gravity * deltaTime;
      if (this.ducking && this.vy > 0) this.vy += PLATFORMER.fastFallGravity * deltaTime;
      this.vy = Math.min(this.vy, PLATFORMER.terminalVelocity);
    } else {
      this.vy = 0;
    }

    this.y += this.vy * deltaTime;
  }

  draw(context: CanvasRenderingContext2D, cameraY = 0) {
    context.save();
    const magmaTint = this.grounded && this.platform?.isMagma;
    if (magmaTint) {
      context.filter = 'sepia(0.75) saturate(2.5) hue-rotate(-14deg)';
    }
    const drawHeight = this.ducking ? this.height * PLATFORMER.duckHeightScale : this.height;
    const drawY = this.y - cameraY + this.height - drawHeight;

    if (this.image.complete && this.image.naturalWidth) {
      context.drawImage(this.image, this.x, drawY, this.width, drawHeight);
    } else {
      context.fillStyle = '#17243a';
      context.beginPath();
      context.ellipse(this.x + 19, drawY + drawHeight * .54, 18, drawHeight * .46, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#fff';
      context.beginPath();
      context.ellipse(this.x + 19, drawY + drawHeight * .68, 11, drawHeight * .31, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#fff';
      context.beginPath();
      context.arc(this.x + 12, drawY + drawHeight * .27, 4, 0, Math.PI * 2);
      context.arc(this.x + 26, drawY + drawHeight * .27, 4, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#111';
      context.beginPath();
      context.arc(this.x + 13, drawY + drawHeight * .27, 1.8, 0, Math.PI * 2);
      context.arc(this.x + 25, drawY + drawHeight * .27, 1.8, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#f5a623';
      context.beginPath();
      context.moveTo(this.x + 14, drawY + drawHeight * .38);
      context.lineTo(this.x + 24, drawY + drawHeight * .38);
      context.lineTo(this.x + 19, drawY + drawHeight * .48);
      context.closePath();
      context.fill();
    }

    if (this.grounded && !this.ducking) {
      context.strokeStyle = '#17243a';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(this.x + 10, drawY + drawHeight);
      context.lineTo(this.x + 6, drawY + drawHeight + 5);
      context.moveTo(this.x + 28, drawY + drawHeight);
      context.lineTo(this.x + 32, drawY + drawHeight + 5);
      context.stroke();
    }
    context.filter = 'none';
    context.restore();
  }
}
